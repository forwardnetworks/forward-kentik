// The hexagonal layout. Every source and tooling file belongs to a layer, each layer imports only
// what it may, adapters never import each other, and ports are contracts with nothing that runs.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

const root = path.resolve(import.meta.dirname, "..");
const SOURCE = /\.(ts|mts|cts|js|mjs|cjs|jsx|tsx)$/;
const SKIPPED = new Set(["node_modules", "dist"]);

// Every file under the repository, skipping dependencies, build output and dot-directories.
const repositoryFiles = (dir = ""): string[] =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith(".") || SKIPPED.has(entry.name)) return [];
    const rel = dir ? dir + "/" + entry.name : entry.name;
    if (entry.isDirectory()) return repositoryFiles(rel);
    return entry.isFile() ? [rel] : [];
  });

const layerOf = (file: string): string | null => {
  for (const layer of ["src/domain/", "src/ports/", "src/usecases/", "src/adapters/primary/", "src/adapters/secondary/"]) {
    if (file.startsWith(layer)) return layer.slice(4, -1);
  }
  if (/^scripts\/[^/]+\.ts$/.test(file)) return "entry point";
  if (/^tests?\//.test(file)) return "test";
  return null;
};

const sourceFiles = (): string[] => repositoryFiles().filter((file) => SOURCE.test(file) && file !== "eslint.config.mjs");

const MAY_IMPORT: Record<string, string[]> = {
  domain: ["domain"],
  ports: ["domain"],
  usecases: ["domain", "ports", "usecases"],
  "adapters/primary": ["usecases", "ports"],
  "adapters/secondary": ["ports"],
  "entry point": ["usecases", "ports", "adapters/primary", "adapters/secondary"],
  test: ["domain", "ports", "usecases", "adapters/primary", "adapters/secondary", "entry point", "test"],
};

// Every module specifier in a file: static, type-only, side-effect, re-exported and dynamic.
const specifiers = (file: string): string[] => {
  const source = ts.createSourceFile(file, readFileSync(path.join(root, file), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      found.push(node.moduleSpecifier.text);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference) && ts.isStringLiteral(node.moduleReference.expression)) {
      found.push(node.moduleReference.expression.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      found.push(node.arguments[0].text);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      found.push(node.argument.literal.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
};

const resolved = (file: string, specifier: string): string =>
  path.relative(root, path.resolve(root, path.dirname(file), specifier)).split(path.sep).join("/");

test("every source and tooling file is TypeScript in a layer", () => {
  const files = sourceFiles();
  assert.ok(files.some((file) => file.startsWith("src/domain/")), "no files under src/domain/");
  assert.deepEqual(files.filter((file) => !file.endsWith(".ts") || layerOf(file) === null), []);
});

test("layers import only what they may, and adapters never import each other", () => {
  const problems: string[] = [];
  let edges = 0;
  for (const file of sourceFiles()) {
    const from = layerOf(file);
    if (!from) continue;
    for (const specifier of specifiers(file)) {
      if (!specifier.startsWith(".")) continue;
      edges += 1;
      const target = resolved(file, specifier);
      const to = layerOf(target);
      const crossAdapter = from.startsWith("adapters/") && to !== null && to.startsWith("adapters/") && target !== file;
      if (to === null || !MAY_IMPORT[from].includes(to) || crossAdapter) {
        problems.push(file + " (" + from + ") imports " + target + " (" + (to ?? "no layer") + ")");
      }
    }
  }
  assert.ok(edges > 0, "no imports between repository files were found");
  assert.deepEqual(problems, []);
});

test("ports are contracts: types from the domain only, and nothing that runs", () => {
  const ports = sourceFiles().filter((file) => file.startsWith("src/ports/"));
  assert.ok(ports.length > 0, "no files under src/ports/");
  const problems: string[] = [];
  for (const file of ports) {
    for (const specifier of specifiers(file)) {
      if (!specifier.startsWith(".") || !resolved(file, specifier).startsWith("src/domain/")) {
        problems.push(file + ": import of " + specifier + " (a port may import only src/domain/)");
      }
    }
    const stripped = ts.transpileModule(readFileSync(path.join(root, file), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext, verbatimModuleSyntax: true, removeComments: true },
    }).outputText;
    const runtime = ts.createSourceFile(file, stripped, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const code = runtime.statements.filter(
      (statement) =>
        !ts.isEmptyStatement(statement) &&
        !(ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause) && statement.exportClause.elements.length === 0),
    );
    for (const statement of code) {
      problems.push(file + ": code that runs after type stripping: " + statement.getText(runtime).split("\n")[0]);
    }
  }
  assert.deepEqual(problems, []);
});

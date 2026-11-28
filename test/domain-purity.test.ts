// The domain is pure. Files under src/domain import only other src/domain files, node:crypto
// (hashing and verifying) and node:zlib (compressing the screenshot images in memory), and they read
// no clock, timer, environment, process, network or randomness. Time, run IDs and file contents are
// arguments. The analyzer's deny list cannot see globals, so this test reads the syntax tree itself.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

const root = path.resolve(import.meta.dirname, "..");
const DOMAIN = "src/domain";
const PERMITTED_MODULES = new Set(["node:crypto", "node:zlib"]);
// Globals that reach the process, its environment, the network or a timer.
const FORBIDDEN_GLOBALS = new Set(["process", "globalThis", "global", "fetch", "setTimeout", "setInterval", "setImmediate", "queueMicrotask", "performance", "require"]);
// node:crypto and Web Crypto functions that produce randomness or keys.
const RANDOM_NAMES = /^(random|getRandomValues|generateKey|pseudoRandomBytes)/;

const domainFiles = (dir = DOMAIN): string[] =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = dir + "/" + entry.name;
    if (entry.isDirectory()) return domainFiles(rel);
    return entry.isFile() && /\.(ts|mts|cts|js|mjs|cjs)$/.test(entry.name) ? [rel] : [];
  });

const isReference = (node: ts.Identifier): boolean => {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
  if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent) || ts.isMethodDeclaration(parent) || ts.isMethodSignature(parent)) && parent.name === node) return false;
  if (ts.isQualifiedName(parent) && parent.right === node) return false;
  return true;
};

const findings = (file: string): string[] => {
  const text = readFileSync(path.join(root, file), "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: string[] = [];
  const at = (node: ts.Node): string => file + ":" + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
  const checkModule = (node: ts.Node, specifier: string): void => {
    if (specifier.startsWith(".")) {
      const target = path.relative(root, path.resolve(root, path.dirname(file), specifier)).split(path.sep).join("/");
      if (!target.startsWith(DOMAIN + "/")) found.push(at(node) + ": import of " + specifier + " leaves " + DOMAIN);
    } else if (!PERMITTED_MODULES.has(specifier)) {
      found.push(at(node) + ": import of " + specifier);
    }
  };
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      checkModule(node, node.moduleSpecifier.text);
      const specifier = node.moduleSpecifier.text;
      const bindings = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : undefined;
      if (specifier === "node:crypto" && bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          const imported = (element.propertyName ?? element.name).text;
          if (RANDOM_NAMES.test(imported)) found.push(at(element) + ": node:crypto " + imported);
        }
      }
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const expression = node.moduleReference.expression;
      found.push(at(node) + ": import of " + (ts.isStringLiteral(expression) ? expression.text : "a computed module"));
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteralLike(argument)) checkModule(node, argument.text);
      else found.push(at(node) + ": dynamic import of a computed module");
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      checkModule(node, node.argument.literal.text);
    } else if (ts.isIdentifier(node) && FORBIDDEN_GLOBALS.has(node.text) && isReference(node)) {
      found.push(at(node) + ": " + node.text);
    } else if (ts.isPropertyAccessExpression(node)) {
      const owner = ts.isIdentifier(node.expression) ? node.expression.text : "";
      const name = node.name.text;
      if ((owner === "Date" && name === "now") || (owner === "Math" && name === "random") || RANDOM_NAMES.test(name)) {
        found.push(at(node) + ": " + (owner ? owner + "." : "") + name);
      }
    } else if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "Date" && (node.arguments?.length ?? 0) === 0) {
      found.push(at(node) + ": new Date() reads the clock");
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "Date") {
      found.push(at(node) + ": Date() reads the clock");
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
};

test("domain modules import only the domain, node:crypto and node:zlib", () => {
  const files = domainFiles();
  assert.ok(files.length > 0, "no files under " + DOMAIN);
  const found = files.flatMap(findings).filter((line) => / import of | dynamic import /.test(line));
  assert.deepEqual(found, []);
});

test("domain modules read no clock, timer, environment, process, network or randomness", () => {
  const files = domainFiles();
  assert.ok(files.length > 0, "no files under " + DOMAIN);
  const found = files.flatMap(findings).filter((line) => !/ import of | dynamic import /.test(line));
  assert.deepEqual(found, []);
});

test("domain files are TypeScript", () => {
  assert.deepEqual(domainFiles().filter((file) => !file.endsWith(".ts")), []);
});

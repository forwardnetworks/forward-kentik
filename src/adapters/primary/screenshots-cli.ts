// The demo screenshot command: render the boards, or check the committed ones.
import type { ArtifactStore } from "../../ports/artifact-store.ts";
import { renderDemoScreenshots } from "../../usecases/screenshots.ts";
import { parseArgs } from "../../usecases/command-line.ts";

const usage = `
Render demo screenshots

Usage:
  node scripts/render-demo-screenshots.ts --out docs/assets/screenshots [--check]

Creates static PNG assets from generated package artifacts. These are demo
evidence boards for public docs, not captured Forward product screenshots.

Options:
  --check  Compare decoded pixels with existing files instead of rewriting PNGs.
`;

const main = async (argv: string[], deps: { store: ArtifactStore }): Promise<void> => {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage);
    return;
  }
  const result = await renderDemoScreenshots({ out: args.out || "docs/assets/screenshots", check: Boolean(args.check) }, deps.store);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

export const runScreenshotsCli = (deps: { store: ArtifactStore }, argv: string[] = process.argv.slice(2)): Promise<void> =>
  main(argv, deps).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });

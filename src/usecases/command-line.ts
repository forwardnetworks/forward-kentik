// The command-line grammar the scripts share: --flag value pairs, a fixed set of boolean flags,
// and positional arguments. Unknown options are accepted. The importer has its own stricter parser.
export interface ParsedArgs {
  _: string[];
  [key: string]: any;
}

const BOOLEAN_FLAGS = new Set([
  "apply",
  "check",
  "collect",
  "help",
  "include-low-confidence",
  "skip-checksums",
  "validate-only",
  "verify",
]);

export const parseArgs = (argv: string[]): ParsedArgs => {
  const args: ParsedArgs = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    if (!current.startsWith("--")) {
      args._.push(current);
      continue;
    }
    const key = current.slice(2);
    if (BOOLEAN_FLAGS.has(key)) {
      args[key] = true;
      continue;
    }
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }
    args[key] = next;
    index += 1;
  }
  return args;
};

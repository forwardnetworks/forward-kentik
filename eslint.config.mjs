import js from "@eslint/js";
import n from "eslint-plugin-n";
import noSecrets from "eslint-plugin-no-secrets";
import security from "eslint-plugin-security";
import tseslint from "typescript-eslint";

const globals = {
  AbortSignal: "readonly",
  Buffer: "readonly",
  fetch: "readonly",
  process: "readonly",
  setTimeout: "readonly",
  structuredClone: "readonly",
  URL: "readonly",
};

const plugins = {
  n,
  "no-secrets": noSecrets,
  security,
};

// The security and secret rules every source file gets, whatever its extension.
const rules = {
  "n/no-missing-import": "error",
  "security/detect-bidi-characters": "error",
  "security/detect-eval-with-expression": "error",
  "security/detect-new-buffer": "error",
  "security/detect-unsafe-regex": "error",
  "no-secrets/no-secrets": [
    "error",
    {
      tolerance: 4.8,
      ignoreContent: [
        "forward-kentik",
        "kentik-key",
        "sha256",
        "NewNetworkCheck",
        "topXdata"
      ],
    },
  ],
};

export default [
  {
    ignores: ["dist/**", "node_modules/**", "docs/assets/screenshots/**"],
  },
  js.configs.recommended,
  {
    files: ["**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals,
    },
    plugins,
    rules,
  },
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: "latest",
      sourceType: "module",
      globals,
    },
    plugins: {
      ...plugins,
      "@typescript-eslint": tseslint.plugin,
    },
    rules: {
      // The core rules TypeScript replaces: the type check reports undefined names, and the
      // TypeScript-aware unused-variable rule understands parameter names in type signatures.
      ...tseslint.configs.eslintRecommended.rules,
      "no-unused-vars": "off",
      // The type check does not fail on unreachable code, so the core rule stays on.
      "no-unreachable": "error",
      "@typescript-eslint/no-unused-vars": "error",
      ...rules,
    },
  },
];

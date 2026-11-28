// The process environment and the user's home directory.
import os from "node:os";
import path from "node:path";
import type { Environment } from "../../ports/environment.ts";

export const processEnvironment = (): Environment => ({
  get: (name) => process.env[name],
  expandHome: (value) => {
    if (!value) {
      return value;
    }
    if (value === "~") {
      return os.homedir();
    }
    if (value.startsWith("~/")) {
      return path.join(os.homedir(), value.slice(2));
    }
    return value;
  },
});

// The system clock, timers and random run IDs.
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { Runtime } from "../../ports/runtime.ts";

export const nodeRuntime = (): Runtime => ({
  now: () => new Date(),
  delay: async (ms) => {
    await sleep(ms);
  },
  runId: () => randomUUID(),
});

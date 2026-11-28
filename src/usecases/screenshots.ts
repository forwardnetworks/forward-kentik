// The demo screenshot boards: rendered to PNG files, or checked against the committed ones.
import path from "node:path";
import { demoScreenshotBoards, encodePng, renderBoard, verifyPngPixels } from "../domain/screenshot-view.ts";
import type { ArtifactStore } from "../ports/artifact-store.ts";

export const renderDemoScreenshots = async ({ out, check }: { out: string; check: boolean }, store: ArtifactStore) => {
  await store.makeDirectory(out);

  const report = await store.readJson("dist/forward-kentik-report.json");
  const manifest = await store.readJson("dist/forward-kentik-manifest.json");
  const checks = await store.readJson("dist/forward-intent-checks.json");
  const flows = await store.readJson("dist/observed-flows.json");

  const screenshots = demoScreenshotBoards({ report, manifest, checks, flows });
  for (const screenshot of screenshots) {
    const filePath = path.join(out, screenshot.file);
    const canvas = renderBoard(screenshot);
    if (check) {
      verifyPngPixels(await store.readBytes(filePath), canvas, filePath);
    } else {
      const png = encodePng(canvas);
      await store.makeDirectory(path.dirname(filePath));
      await store.writeBytes(filePath, png);
    }
  }

  return { out, count: screenshots.length, mode: check ? "check" : "render" };
};

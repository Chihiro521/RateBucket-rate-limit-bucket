import path from "node:path";
import { copyFile } from "node:fs/promises";

// Keep all three builds on the same URLs covered by the existing PNG rule.
export const gestureAssets = ["hat", "read", "wave"].map(name => ({
  source: "assets/little-chihiro/motion/" + name + ".png",
  file: "motion-" + name + ".png"
}));

export async function copyGestures(root, destination) {
  for (const { source, file } of gestureAssets) {
    await copyFile(path.join(root, source), path.join(destination, file));
  }
}

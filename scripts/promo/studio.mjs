import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { build } from "esbuild";

export const root = fileURLToPath(new URL("../..", import.meta.url));
export const output = resolve(root, "output");
export const work = resolve(output, "playwright/pv");
export const graphics = resolve(root, "assets/little-chihiro");
mkdirSync(work, { recursive: true });

const require = createRequire(import.meta.url);
function browserDriver() {
  try {
    return require("playwright");
  } catch {
    // The Python distribution also ships the JS Playwright driver.
    const driver = execFileSync("python", ["-c", "import pathlib,playwright; print(pathlib.Path(playwright.__file__).parent/'driver'/'package')"],
      { encoding: "utf8", windowsHide: true }).trim();
    return require(driver);
  }
}

export function launch({channel} = {}) {
  const local = resolve(homedir(), "AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe");
  return browserDriver().chromium.launch({
    channel,
    executablePath: !channel && existsSync(local) ? local : undefined,
    headless: true,
    args: ["--mute-audio", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows", "--force-color-profile=srgb", "--disable-dev-shm-usage",
      "--allow-file-access-from-files"]
  });
}
export function artData(name) {
  return "data:image/png;base64," + readFileSync(resolve(graphics, name + ".png")).toString("base64");
}

export async function bundle(contents, globalName) {
  const result = await build({ stdin: { contents, resolveDir: root }, write: false, bundle: true,
    format: "iife", globalName, target: "chrome116", logLevel: "silent" });
  return result.outputFiles[0].text;
}

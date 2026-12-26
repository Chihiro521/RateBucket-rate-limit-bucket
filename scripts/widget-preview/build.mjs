import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { gestureAssets } from "../companion-assets.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "../..");
const output = resolve(process.argv[2] || resolve(root, "output/playwright/panel/preview.html"));
const result = await build({
  root, configFile: false, publicDir: false, logLevel: "warn",
  build: {
    write: false, target: "chrome116", minify: true,
    lib: { entry: resolve(here, "preview.js"), name: "WidgetPreview", formats: ["iife"] }
  }
});
const bundle = (Array.isArray(result) ? result[0] : result).output.find((part) => part.type === "chunk");
const art = {};
const inline = async (filename, type) => "data:image/" + type + ";base64," + (await readFile(resolve(root, filename))).toString("base64");
for (const name of ["capsule-mascot", "clover-medallion", "corner-bottom-left", "corner-bottom-right",
  "corner-top-left", "corner-top-right", "divider-vine", "gem-square", "leaf-emblem", "leaf-small", "shield"]) {
  const path = "assets/little-chihiro/" + name + ".png";
  art[path] = await inline(path, "png");
}
const logos = {};
for (const { source, file } of gestureAssets) {
  art["assets/little-chihiro/" + file] = await inline(source, "png");
}
for (const name of ["chatgpt", "claude", "grok", "gemini", "kimi", "perplexity", "muse"]) {
  const png = name === "kimi";
  logos[name] = await inline("site/artwork/logos/" + name + (png ? ".png" : ".svg"), png ? "png" : "svg+xml");
}
// Bind only the resource resolver in the isolated example. No extension storage,
// access to a live platform, or test server is required to open the HTML.
const script = `((chrome, logos) => { window.logos = logos; ${bundle.code}\n})(
  {runtime:{getURL: path => (${JSON.stringify(art)})[path]}}, ${JSON.stringify(logos)});`;
const page = (await readFile(resolve(here, "index.html"), "utf8"))
  .replace("/* WIDGET */", () => script.replaceAll("</script", "<\\/script"));
await mkdir(dirname(output), { recursive: true });
await writeFile(output, page);
console.log(output);

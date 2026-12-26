import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "../..");
const args = process.argv.slice(2);
const modes = { butterfly: "追蝴蝶", sleeves: "衣袖补画", palms: "手掌与手指", shoulders: "双臂与衣领", joins: "兔兔与抬头", kaomoji: "颜文字表情", sway: "捧书与晃腿", states: "三种状态", faces: "表情预览", cheer: "开心庆祝", hands: "手部优化版", all: "人物动画" };
const mode = Object.keys(modes).find(key => args.includes("--" + key)) ?? "all";
const filename = "小千寻-" + modes[mode] + ".html";
const target = resolve(args.find(arg => !arg.startsWith("--")) || resolve(root, "output/playwright/mascot", filename));
const built = await build({
  root, configFile: false, publicDir: false, logLevel: "warn",
  build: {
    write: false,
    minify: true,
    target: "chrome116",
    lib: { entry: resolve(here, "preview.js"), name: "ChihiroPreview", formats: ["iife"] }
  }
});
const chunk = (Array.isArray(built) ? built[0] : built).output.find(part => part.type === "chunk");
const [markup, css] = await Promise.all(["index.html", "preview.css"].map(name => readFile(resolve(here, name), "utf8")));
let html = markup.replace("/* STYLES */", () => css).replace("/* SCRIPT */", () => chunk.code.replaceAll("</script", "<\\/script"));
for (const [token, file] of Object.entries({ ART: "capsule-mascot", WAVE: "motion/wave", HAT: "motion/hat", READ: "motion/read" })) {
  const data = await readFile(resolve(root, "assets/little-chihiro", file + ".png"));
  html = html.replace("__" + token + "__", () => "data:image/png;base64," + data.toString("base64"));
}
if (mode !== "all") {
  html = html.replace('<html lang="zh-CN">', `<html lang="zh-CN" data-${mode}>`);
  html = html.replace("小千寻 · 动作预览", "小千寻 · " + modes[mode]);
}
await mkdir(dirname(target), { recursive: true });
await writeFile(target, html);
console.log(target);

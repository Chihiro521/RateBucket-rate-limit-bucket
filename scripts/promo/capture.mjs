// Capture the real component in isolation. Store the elements' actual CSS-space
// coordinates alongside their plates so the film never guesses a hit position.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import { root } from "./studio.mjs";

// Read the reference build straight from the Git object database, without
// checking anything out or writing to dist/.
const old = (await build({
  absWorkingDir: root, entryPoints: ["src/content/widget.ts"], write: false, bundle: true,
  format: "iife", globalName: "original", target: "chrome116", logLevel: "silent",
  plugins: [{ name: "reference", setup(b) {
    b.onLoad({ filter: /\.ts$/ }, ({ path }) => ({
      contents: execFileSync("git", ["show", "c05b17f:" + relative(root, path).replaceAll("\\", "/")],
        { cwd: root, encoding: "utf8", windowsHide: true }),
      loader: "ts"
    }));
  } }]
})).outputFiles[0].text;
import { artData, bundle, launch, work } from "./studio.mjs";

const script = await bundle([
  "src/content/widget", "src/storage/panelLayout", "src/storage/companion", "site/demo-data"
].map(x => 'export * from "./' + x + '.ts";').join("\n"), "ui");
const assets = {};
for (const name of ["capsule-mascot", "clover-medallion", "corner-bottom-left", "corner-bottom-right",
  "corner-top-left", "corner-top-right", "divider-vine", "gem-square", "leaf-emblem", "leaf-small", "shield",
  "motion/wave", "motion/hat", "motion/read"]) {
  assets["assets/little-chihiro/" + name.replace("/", "-") + ".png"] = artData(name);
}
const browser = await launch();
const dpr = Number(process.argv[2] || 3);
async function shoot(lang) {
  const dir = resolve(work, lang);
  mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 950 }, offline: true, locale: lang,
    timezoneId: "Asia/Shanghai", deviceScaleFactor: dpr, reducedMotion: "no-preference" });
  page.on("pageerror", e => console.error(e.message.slice(0, 300)));
  await page.setContent('<!doctype html><html lang="' + lang + '"><meta charset="utf-8"><body style="margin:0"></body></html>');
  await page.clock.setFixedTime(new Date("2026-12-26T06:30:00Z"));
  await page.evaluate(art => {
    window.chrome ??= {};
    window.chrome.runtime = { getURL: key => art[key] };
  }, assets);
  await page.addScriptTag({ content: script });
  await page.evaluate(lang => {
    const companionStore = ui.memoryCompanionStore({ day: ui.localDay(Date.now()), days: 25, points: 50, open: true, touch: true });
    const widget = new ui.UsageWidget("chatgpt", () => {}, { layoutStore: ui.memoryLayoutStore(), companionStore });
    widget.setLanguageMode(lang);
    widget.mount();
    const model = ui.demoSnapshot("chatgpt", lang, false);
    const [five, week, library] = ["wham:primary_window", "wham:secondary_window", "chatgpt:libraryStorage"]
      .map(key => model.meters.find(m => m.key === key));
    if (!five || !week || !library) throw new Error("Missing shared usage or Library example");
    five.remainingPercent = 82;
    week.remainingPercent = 64;
    five.resetAt = Date.now() + 2 * 3600000 + 35 * 60000;
    week.resetAt = Date.now() + 3 * 86400000 + 5 * 3600000;
    for (const m of [five, week]) {
      m.chatGptPlan = "Plus";
      m.usedPercent = 100 - m.remainingPercent;
    }
    // Show only the shared plan windows and storage, even if the site demo
    // later adds account-specific counters.
    model.meters = [five, week, library];
    window.model = model;
    widget.setSnapshot(model);
    const host = document.getElementById("ai-usage-floating-monitor");
    const shadow = host.shadowRoot;
    const css = document.createElement("style");
    shadow.append(css);
    const q = (s) => shadow.querySelector(s);
    const action = id => q('[data-action="' + id + '"]');
    const paint = (rule = "") => {
      css.textContent = [
        "* { animation: none !important; transition: none !important; outline: 0 !important }",
        ".friend-stage,.friend-bubble,.capsule-mascot,.friend-fallback { opacity:0!important }",
        ".gpt-panel,.quick-note,.gpt-restore-chip,.collapsed,.settings-popover { box-shadow:none!important }",
        rule
      ].join("\n");
    };
    paint();
    window.set = { widget, host, shadow, q, action, paint };
  }, lang);
  const idle = async (wait = 0) => {
    if (wait) await page.waitForTimeout(wait);
    await page.evaluate(async () => {
      await document.fonts.ready;
      const imgs = [...set.shadow.querySelectorAll("img")];
      await Promise.all(imgs.map(el => el.decode()));
      await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)));
    });
  };
  const capture = async (name, selector, rule = "", pad = 0) => {
    await page.evaluate(css => set.paint(css), rule);
    await idle();
    const info = await page.evaluate(selector => {
      const { q, shadow } = set;
      const el = q(selector);
      if (!el) throw new Error("No element " + selector);
      const origin = el.getBoundingClientRect();
      function relative(node) {
        if (!node) return null;
        const { x, y, width: w, height: h } = node.getBoundingClientRect();
        return { x: x - origin.x, y: y - origin.y, w, h };
      }
      const buttons = {};
      for (const b of el.querySelectorAll("[data-action]")) buttons[b.dataset.action] = relative(b);
      const cards = [...el.querySelectorAll(".meter-section")].map(card => ({
        ...relative(card), id: card.dataset.nodeKey, text: card.innerText, pin: relative(card.querySelector(".pin")),
        fold: relative(card.querySelector(".fold")), arrow: relative(card.querySelector(".fold svg:last-child"))
      }));
      const bits = {};
      for (const s of ["friend-stage", "friend-canvas", "friend-stage-slot", "friend-cue", "friend-controls",
        "friend-list", "header", "content", "settings-header", "settings-content", "primary", "capsule-mascot"]) {
        if (q("." + s)) bits[s] = relative(q("." + s));
      }
      const text = el.innerText;
      return { x: origin.x, y: origin.y, w: origin.width, h: origin.height, form: q(".friend-stage")?.dataset.form,
        bits, buttons, cards, text, side: el.dataset.side };
    }, selector);
    const clip = { x: Math.floor(info.x) - pad, y: Math.floor(info.y) - pad,
      width: Math.ceil(info.x + info.w) - Math.floor(info.x) + pad * 2, height: Math.ceil(info.y + info.h) - Math.floor(info.y) + pad * 2 };
    if (lang === "en" && /[\u4e00-\u9fff]/u.test(info.text)) throw new Error("Unexpected Chinese in " + name);
    if (clip.width <= 0 || clip.y < 0 || clip.x < 0 || clip.x + clip.width > 1000) throw new Error(JSON.stringify(clip));
    await page.screenshot({ path: resolve(dir, name + ".png"), omitBackground: true, clip, scale: "device" });
    console.log(lang, name, info.w, info.h, info.form, info.cards.map(c => c.id || c.text.slice(0, 6)).join(" "));
    return { ...info, clip, dpr };
  };
  const data = {};
  const chip = '[data-action="open"]';
  await idle(400);
  data.chip = await capture("chip", chip);
  await page.evaluate(() => set.action("open").focus());
  await idle(300);
  data.note = await capture("note", ".quick-note", ".gpt-restore-chip,.collapsed {opacity:0}", 8);
  await page.evaluate(() => { set.paint(); set.action("open").click(); });
  await idle(620);
  data.panel = await capture("panel", ".gpt-panel");
  const block = ".meter-section { opacity:0!important }";
  data.paper = await capture("paper", ".gpt-panel", block);
  const library = "section:chatgpt:libraryStorage";
  const checkOrder = (plate, ...ids) => {
    const actual = plate.cards.map(c => c.id);
    if (actual.join("|") !== ids.join("|")) throw new Error("Unexpected promo cards " + actual.join(", "));
  };
  checkOrder(data.panel, "section:plan", library);
  data.pinnedIndex = data.panel.cards.findIndex(item => item.id === library);
  await page.evaluate(i => { set.paint(); set.shadow.querySelectorAll(".meter-section .pin")[i].click(); }, data.pinnedIndex);
  await idle(380);
  data.pinned = await capture("pinned", ".gpt-panel");
  checkOrder(data.pinned, library, "section:plan");
  await page.evaluate(() => set.q(".plan-section .fold").click());
  await idle(330);
  data.folded = await capture("folded", ".gpt-panel");
  checkOrder(data.folded, library, "section:plan");
  data.paper2 = await capture("paper2", ".gpt-panel", block);
  const overlay = ".gpt-panel {opacity:0!important}";
  await page.evaluate(() => {set.paint(); set.action("settings").click()});
  await idle(340);
  data.settings = await capture("settings", ".settings-popover", overlay);
  await page.evaluate(() => set.action("friend-journal").click());
  await idle(360);
  data.journal = await capture("journal", ".settings-popover", overlay);
  await page.evaluate(() => set.action("friend-play-five").click());
  await idle(290);
  data.ask = await capture("ask", ".settings-popover", overlay);
  await page.evaluate(() => set.action("friend-answer").click());
  await idle(180);
  data.reply = await capture("reply", ".settings-popover", overlay);
  await page.addScriptTag({ content: old });
  await page.evaluate(lang => {
    set.widget.destroy();
    const widget = new original.UsageWidget("chatgpt", () => {});
    widget.setLanguageMode(lang);
    widget.mount();
    widget.setSnapshot(window.model);
    const host = document.getElementById("ai-usage-floating-monitor");
    const shadow = host.shadowRoot;
    const css = document.createElement("style");
    shadow.append(css);
    const q = s => shadow.querySelector(s);
    const paint = () => { css.textContent = "* {animation:none!important;transition:none!important} .capsule-mascot{opacity:0!important} .gpt-restore-chip{box-shadow:none!important}"; };
    window.set = {widget, host, shadow, q, paint};
  }, lang);
  await idle(220);
  data.old = await capture("old", ".gpt-restore-chip");
  writeFileSync(resolve(dir, "layout.json"), JSON.stringify(data, null, 2));
  await page.close();
}
try {
  for (const lang of ["zh-CN", "en"]) await shoot(lang);
} finally { await browser.close(); }

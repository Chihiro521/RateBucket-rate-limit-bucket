// Test the files a viewer actually opens, with the network turned off.
import { strict as assert } from "node:assert";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { output, work, launch } from "./studio.mjs";

const player = resolve(output, "RateBucket-PV/index.html");
assert.deepEqual(readFileSync(player), readFileSync(new URL("./index.html", import.meta.url)));
const url = pathToFileURL(player).href;
const browser = await launch({ channel: "chrome" });
const errors = [];
const results = { screens: [], playback: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  page.on("pageerror", error => errors.push(String(error)));
  page.on("request", request => {
    if (request.url().startsWith("http")) errors.push(request.url());
  });
  const video = page.locator("video");
  async function state(lang, paused) {
    await page.waitForFunction(([lang, paused]) => {
      const v = document.querySelector("video");
      return v.currentSrc.endsWith("RateBucket-" + lang + ".mp4") && v.duration > 0 &&
        !v.seeking && v.readyState >= (paused ? 1 : 2) && v.paused === paused;
    }, [lang, paused]);
    const info = await video.evaluate(v => ({
      lang: document.documentElement.lang, title: document.title,
      width: v.videoWidth, height: v.videoHeight, time: v.currentTime, rate: v.playbackRate,
      paused: v.paused, seconds: v.duration, error: v.error?.message || document.querySelector("#error").textContent
    }));
    assert.equal(info.error, "");
    assert.equal(info.lang, lang);
    assert.equal(info.title, lang === "en" ? "RateBucket · A new look. A familiar friend." : "RateBucket · 新界面，老朋友。");
    assert.deepEqual([info.width, info.height, info.seconds], [1920, 1080, 50]);
    assert.equal(await page.locator("[aria-pressed=true]").getAttribute("data-lang"), lang);
    assert.equal(await page.locator("#save").getAttribute("href"), "RateBucket-" + lang + ".mp4");
    assert.equal(await page.locator("nav button").count(), 9);
    results.playback.push(info);
    return info;
  }
  async function layout(width, height, name) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    const metrics = await page.evaluate(() => ({
      width: innerWidth, docWidth: document.documentElement.scrollWidth,
      overflows: Array.from(document.querySelectorAll("nav button,header,.tools"))
        .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)
    }));
    assert(metrics.width >= metrics.docWidth);
    assert.deepEqual(metrics.overflows, []);
    results.screens.push(metrics);
    if (name) await page.screenshot({ path: resolve(work, "player-" + name + ".png"), fullPage: true });
  }
  const jump = name => page.locator("nav button").filter({ hasText:name }).click();
  const change = lang => page.locator('[data-lang="' + lang + '"]').click();
  await page.goto(url);
  await state("zh-CN", true);
  await layout(1440, 900, "zh");
  await jump("隔空击掌");
  const hit = await state("zh-CN", false);
  assert(hit.time >= 39 && hit.time < 40.5);
  await video.evaluate(v => { v.pause(); v.currentTime = 2500 / 60; v.playbackRate = 1.25; });
  await state("zh-CN", true);
  await change("en");
  const switched = await state("en", true);
  assert(Math.abs(switched.time - 2500 / 60) < 1 / 60);
  assert.equal(switched.rate, 1.25);
  await page.waitForFunction(() => document.querySelector("video").readyState >= 2);
  assert.match(await page.locator("nav [aria-current=true]").textContent(), /High five/);
  await layout(1366, 768, "en");
  for (const width of [1120, 941, 820, 641, 640, 390, 320]) await layout(width, 844, width === 390 ? "phone-en" : null);
  await jump("Quick view");
  const preview = await state("en", false);
  assert(preview.time >= 7 && preview.time < 8.5);
  await change("zh-CN");
  const resuming = await state("zh-CN", false);
  assert(resuming.time >= preview.time - 1 / 60 && resuming.time < preview.time + 2);
  assert.equal(resuming.rate, 1.25);
  await page.waitForFunction(t => document.querySelector("video").currentTime > t + .25, resuming.time);
  await video.evaluate(v => v.pause());
  await layout(390, 844, "phone-zh");
  await page.goto("about:blank");
  await page.goto(url + "#en");
  await state("en", true);
  await jump("Expressions");
  const expressions = await state("en", false);
  assert(expressions.time >= 30 && expressions.time < 31.5);
  await jump("Finale");
  await page.waitForFunction(() => document.querySelector("video").ended);
  await state("en", true);
  assert.deepEqual(errors, []);
  writeFileSync(resolve(work, "player-check.json"), JSON.stringify(results, null, 2));
  console.log("PASS  Offline playback, seeking, language switching while playing and paused, English entry, responsive layouts and ending.");
} finally {
  await browser.close();
}

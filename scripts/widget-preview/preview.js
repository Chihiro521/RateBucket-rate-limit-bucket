import { UsageWidget } from "../../src/content/widget";
import { memoryLayoutStore } from "../../src/storage/panelLayout";
import { localDay, memoryCompanionStore } from "../../src/storage/companion";
import { sideEdge, topEdge } from "../../src/content/mascot/panelMotion";
import { actionNames, phrase } from "../../src/content/mascot/companionText";
import { resolveLanguage } from "../../src/utils/i18n";
import { demoSnapshot, platforms } from "../../site/demo-data";

const ui = window.parent.document;
const $ = (id) => ui.getElementById(id);
const jobs = {
  restored: "双窗口正常", low: "5 小时偏低", empty: "周额度用尽", both: "两项用尽",
  recovery: "仅 5 小时恢复", weekly: "仅周额度", partial: "部分失败", error: "查询失败", none: "暂无读数"
};
let language = "zh-CN";
let platform = "chatgpt";
let scene = "restored";
let store = memoryLayoutStore();
let companion;
let unsubscribe;
let dayOffset = 0;
let form = "side";
let frameRules;
let refreshed = false;
let widget;
let shadow;
let watcher;
let timer;
let navigation = 0;
const frame = $("stage");
const area = $("display");
const canvas = $("closeup");
const pen = canvas.getContext("2d");
const zoom = $("zoom");
function zoomIn(enabled) {
  if (area.classList.contains("zoomed") === enabled) return;
  area.classList.toggle("zoomed", enabled);
  zoom.setAttribute("aria-pressed", String(enabled));
  zoom.textContent = enabled ? "回到面板" : "放大看";
}
zoom.onclick = () => zoomIn(!area.classList.contains("zoomed"));
canvas.onclick = () => zoomIn(false);
const names = {
  side: ["侧边偷看", "小千寻扶着边框探出身，兔兔也悄悄跟上。"],
  peek: ["双手扒框", "两只手先搭上来，帽檐、眼睛和小脸依次冒出来。"],
  badge: ["追星眨眼", "星光从眼前掠过，她偷偷眨了下眼。点头像再来一次。"],
  chip: ["坐在胶囊上", "在胶囊上摸摸头，点脸颊、鞋尖和兔兔，看看她的反应。"],
  stage: ["陪伴手账", "在右边选动作或点金色光圈，和小千寻一起玩。"]
};
const stories = {
  five: "看，她把手举起来了。轻点掌心，和她击个掌。",
  hide: "找找肩膀后面的兔耳，轻轻碰一下。",
  letter: "打开纸条，读完了再帮她收起来。",
  pet: "等她摘下帽子，按住头顶轻轻抚摸。",
  hug: "回应她张开的双臂，和她一起抱抱兔兔。"
};

function now() {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  return +date;
}

function progress(state) {
  $("progress").textContent = state.days + " 天  ·  ♥ " + state.points;
}

function newJourney() {
  unsubscribe?.();
  dayOffset = 0;
  const unlocked = $("journey").value === "all";
  companion = memoryCompanionStore(unlocked
    ? { day: localDay(now()), days: 25, points: 50, open: true, touch: true } : {}, now);
  unsubscribe = companion.listen(progress);
  companion.send({ type: "read" }).then(({ state }) => progress(state));
  $("day").disabled = unlocked;
  $("day").textContent = "下一天";
}

// Change the space available to the real panel. The production placement
// function still chooses which performance to play.
function fit() {
  const w = area.clientWidth, h = area.clientHeight;
  if (!w || !h) return;
  const width = form === "side" ? Math.max(w, 448) : form === "peek" || form === "badge" ? Math.min(w, 408) : w;
  const scale = Math.min(1, w / width);
  Object.assign(frame.style, { width: width + "px", height: Math.floor(h / scale) + "px", transform: "scale(" + scale + ")" });
  if (frameRules) frameRules.textContent = form === "peek" ? ".panel,.gpt-panel { max-height: calc(100dvh - 106px) }" :
    form === "side" && width < 536 ? ".panel,.gpt-panel { width: calc(100vw - 144px) }" : "";
}

const resize = new ResizeObserver(fit);
resize.observe(area);

function dock() {
  if (form === "peek" || form === "badge") {
    return { edge: form === "peek" ? "bottom" : "top", offset: 115 };
  }
  return { edge: "right", offset: 184 };
}

// Use the very same frame as the widget, including its clipping and facing.
// The close-up is purely decorative and never covers clickable content.
function magnify() {
  const actor = shadow?.querySelector(".friend-stage:not([hidden])");
  const bubble = shadow?.querySelector(".friend-bubble:not([hidden])")?.getBoundingClientRect();
  const hide = () => { $("loupe").hidden = true; };
  if (!actor || !actor.clientWidth || view() === "quick") {
    zoom.hidden = true;
    return hide();
  }
  const { form: kind, performing } = actor.dataset;
  const left = frame.offsetLeft + Math.min(actor.getBoundingClientRect().left,
    shadow.querySelector(".settings-popover,.panel,.gpt-panel,.collapsed,.gpt-restore-chip")?.getBoundingClientRect().left ?? Infinity,
    bubble && bubble.bottom > area.clientHeight * 0.19 ? bubble.left : Infinity);
  const space = Math.min(left, area.clientWidth);
  const compact = space < 174 || frame.offsetWidth > area.clientWidth;
  const enlarged = area.classList.contains("zoomed");
  zoom.hidden = !enlarged && !compact;
  if (compact && !enlarged) return hide();
  const w = enlarged ? Math.min(420, area.clientWidth - 14, area.clientHeight - 100) : Math.min(335, space - 15);
  $("loupe").style.width = w + "px";
  $("loupe").style.left = ((enlarged ? area.clientWidth : space) - w) / 2 + "px";
  $("loupe").hidden = false;
  const [title, hint] = names[kind];
  const cue = shadow.querySelector(".friend-cue");
  const explanation = stories[performing] && find("friend-answer")?.getAttribute("aria-disabled") === "true"
    ? cue?.textContent : stories[performing] ?? hint;
  const label = performing === kind ? title : actionNames[performing]?.[0] ??
    (kind === "stage" && performing !== "idle" ? phrase("zh-CN", performing) : title);
  if ($("caption").textContent !== label + " · 特写") $("caption").textContent = label + " · 特写";
  const detail = enlarged && kind === "stage" ? "轻点特写，回到手账和她互动。" : explanation;
  if ($("detail").textContent !== detail) $("detail").textContent = detail;
  const c = actor.querySelector("canvas");
  pen.clearRect(0, 0, 560, 560);
  pen.save();
  if (actor.dataset.facing === "left") {
    pen.translate(560, 0);
    pen.scale(-1, 1);
  }
  if (kind === "badge") {
    const rect = actor.getBoundingClientRect(), bounds = c.getBoundingClientRect();
    const ratio = c.width / bounds.width;
    pen.drawImage(c, (rect.left - bounds.left) * ratio, (rect.top - bounds.top) * ratio,
      rect.width * ratio, rect.height * ratio, 0, 0, 560, 560);
  } else if (kind === "peek" || kind === "side") {
    // The frame sits behind the fingertips. Use the same contact plane as
    // the widget, so the close-up never paints over the front of the hands.
    const side = kind === "side";
    const scale = 560 / (side ? 496 : 424);
    pen.translate(280, 280);
    pen.scale(scale, scale);
    pen.translate(side ? -369 : -380, side ? -252 : -183);
    const edge = side ? [sideEdge, -80, 300, 660] : [0, topEdge, 800, 220];
    pen.fillStyle = "#f1e3c9";
    pen.fillRect(...edge);
    pen.strokeStyle = "#be955a";
    pen.lineWidth = 2.5;
    pen.strokeRect(...edge);
    pen.drawImage(c, -64, -64, 896, 896);
  } else {
    pen.fillStyle = "#304962"; pen.beginPath(); pen.roundRect(87, 334, 386, 18, 9); pen.fill();
    pen.fillStyle = "#d8ad5d"; pen.fillRect(98, 346, 364, 2);
    pen.drawImage(c, -24, -28, 608, 608);
  }
  pen.restore();
}
let capture;
let captured = 0;
function animate(t) {
  if (t - captured > 30) { magnify(); captured = t; }
  capture = requestAnimationFrame(animate);
}

function snapshot() {
  const data = demoSnapshot(platform, resolveLanguage(language), refreshed);
  if (platform === "chatgpt") {
    const [subscription, five, week] = data.meters;
    data.scopeKey = $("workspace").value;
    const team = data.scopeKey.startsWith("team");
    subscription.workspace = team ? { kind: "workspace", name: "设计部", plan: "Business" }
      : { kind: "personal", plan: "Plus" };
    if (team) {
      data.meters.push(
        { ...subscription, key: "chatgpt:subscription:personal", workspace: { kind: "personal", plan: "Plus" } },
        { ...subscription, key: "chatgpt:subscription:peer", workspace: { kind: "workspace", name: "设计部", plan: "Business" } },
        { key: "chatgpt:creditBalance", label: "Credits", rawKind: "credits", metricKind: "balance", remaining: 2869,
          unit: "credits", source: "api", confidence: "high", observedAt: data.updatedAt },
        { key: "wham:memberLimit", label: "My monthly limit", rawKind: "chatgpt.member_limit", metricKind: "balance",
          remaining: 625, total: 1000, unit: "credits", source: "api", confidence: "high", observedAt: data.updatedAt }
      );
    }
    five.remainingPercent = scene === "low" ? 4 : scene === "both" ? 0 : refreshed ? 94 : 97;
    five.resetAt = data.updatedAt + 24 * 60_000 + 54_000;
    if (scene === "recovery") five.remainingPercent = 32;
    week.remainingPercent = ["empty", "both", "recovery"].includes(scene) ? 0 : refreshed ? 67 : 68;
    week.resetAt = data.updatedAt + 3 * 86_400_000 + 320_000;
    for (const meter of [five, week]) {
      meter.chatGptPlan = subscription.workspace.plan;
      meter.usedPercent = 100 - meter.remainingPercent;
    }
    if (scene === "weekly") {
      data.meters.splice(1, 1);
      week.key = "wham:primary_window";
    }
  }
  if (scene === "none" || scene === "error") {
    data.meters = [];
    data.status = scene === "none" ? "unknown" : "error";
  }
  if (scene === "partial") {
    data.status = "partial";
    for (const meter of previousReadings(data)) meter.observedAt -= 90_000;
  }
  if (scene === "partial" || scene === "error") data.errorMessage = "Sample query failed";
  return data;
}

function previousReadings(data) {
  if (scene !== "partial") return [];
  if (platform === "grok") return data.meters.slice(0, 1);
  if (platform === "chatgpt") return data.meters.filter((meter) => meter.key === "chatgpt:libraryStorage");
  return data.meters.slice(-1);
}

function renderOptions() {
  const gpt = platform === "chatgpt";
  $("identity").hidden = !gpt;
  $("name").textContent = platforms[platform].name;
  $("domain").textContent = platforms[platform].domain;
  for (const button of $("platforms").children) button.setAttribute("aria-pressed", button.dataset.id === platform);
  $("samples").replaceChildren();
  for (const key of gpt ? Object.keys(jobs).filter(k => k !== "none") : ["restored", "none", "partial", "error"]) {
    const button = ui.createElement("button");
    button.dataset.scene = key;
    button.textContent = !gpt && key === "restored" ? "正常读数" : jobs[key];
    button.setAttribute("aria-pressed", scene === key);
    button.onclick = () => { window.focus(); scene = key; refreshed = false; showData(); };
    $("samples").append(button);
  }
}

function stopRefresh() {
  clearTimeout(timer);
  timer = undefined;
  $("refresh").disabled = false;
}

function updateReadings() {
  const data = snapshot();
  const previous = previousReadings(data).map((item) => item.key);
  widget.setSnapshot(data, previous);
}

function showData() {
  stopRefresh();
  renderOptions();
  widget.setLoading(false);
  updateReadings();
}

function refresh() {
  if (timer !== undefined) return;
  window.focus();
  $("refresh").disabled = true;
  widget.setLoading(true);
  timer = setTimeout(() => {
    refreshed = !refreshed;
    if (["none", "partial", "error"].includes(scene)) scene = "restored";
    showData();
  }, 640);
}

const find = (action) => shadow.querySelector('[data-action="' + action + '"]');
function view() {
  return find("friend-back") ? "stage" : find("back") ? "settings" : find("close") ? "panel" : shadow.querySelector(".quick-note") ? "quick" : "chip";
}

function syncView() {
  const current = view();
  for (const button of $("views").children) button.setAttribute("aria-pressed", button.dataset.view === current);
  const kind = current === "stage" ? current : current === "panel" ? shadow.querySelector(".friend-stage")?.dataset.form : "";
  for (const button of $("forms").children) button.setAttribute("aria-pressed", button.dataset.form === kind);
}

async function switchTo(next) {
  window.focus();
  const ticket = ++navigation;
  if (next === "panel") {
    // Re-enter at the new dock in one frame, without collapsing the chip or
    // simulating a user click that could affect the day-one demonstration.
    widget.openPanel(dock());
    return;
  }
  const ready = () => new Promise((resolve) => requestAnimationFrame(() => resolve(ticket === navigation)));
  if (!await ready()) return;
  if (find("friend-back")) {
    if (next === "stage") return;
    find("friend-back").click();
    if (!await ready()) return;
  }
  if (next === "chip" || next === "quick") {
    if (find("back")) {
      find("back").click();
      if (!await ready()) return;
    }
    if (find("close")) {
      find("close").click();
      if (!await ready()) return;
    }
    const chip = find("open");
    chip.blur();
    if (next === "quick") chip.focus({ preventScroll: true });
    else chip.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return;
  }
  // Move off the top-left avatar dock so the journal leaves space for its
  // live close-up. Preserve any settings that are already on screen.
  if (!find("back")) {
    widget.openPanel(dock());
    if (!await ready()) return;
    find("refresh")?.blur();
  }
  if (next === "settings" || next === "stage") {
    if (!find("back")) find("settings")?.click();
    if (next === "stage" && await ready()) find("friend-journal")?.click();
  }
}

function mount(start = "panel") {
  zoomIn(false);
  watcher?.disconnect();
  widget?.destroy();
  widget = new UsageWidget(platform, refresh, {
    layoutStore: store,
    companionStore: companion,
    onLanguageModeSave: (mode) => {
      language = mode;
      updateReadings();
    }
  });
  widget.setLanguageMode(language);
  widget.mount();
  showData();
  shadow = document.getElementById("ai-usage-floating-monitor").shadowRoot;
  const art = shadow.querySelector(".friend-canvas");
  art.width = art.height = 896;
  frameRules = document.createElement("style");
  shadow.append(frameRules);
  fit();
  watcher = new MutationObserver(syncView);
  watcher.observe(shadow, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-form"] });
  void switchTo(start);
}

for (const [id, info] of Object.entries(platforms)) {
  const button = ui.createElement("button");
  const image = ui.createElement("img");
  image.alt = "";
  image.src = window.logos[id];
  button.dataset.id = id;
  button.append(image, info.name);
  button.onclick = () => {
    if (id === platform) return;
    platform = id;
    scene = "restored";
    refreshed = false;
    mount(view());
  };
  $("platforms").append(button);
}
for (const button of $("views").children) button.onclick = () => {
  zoomIn(false);
  form = "auto";
  fit();
  switchTo(button.dataset.view);
};
for (const button of $("forms").children) button.onclick = () => {
  form = button.dataset.form;
  if (form === "stage") zoomIn(false);
  fit();
  switchTo(form === "stage" ? "stage" : "panel");
};
$("journey").onchange = () => { newJourney(); mount($("day").disabled ? "stage" : "chip"); };
$("day").onclick = () => {
  dayOffset++;
  $("day").textContent = "第 " + (dayOffset + 1) + " 天 ›";
  switchTo("chip");
};
$("workspace").onchange = showData;
$("refresh").onclick = refresh;
$("night").onclick = () => $("night").setAttribute("aria-pressed", ui.body.classList.toggle("night"));
$("reset").onclick = () => {
  platform = "chatgpt";
  scene = "restored";
  form = "side";
  $("journey").selectedIndex = 0;
  newJourney();
  language = "zh-CN";
  refreshed = false;
  store = memoryLayoutStore();
  $("workspace").selectedIndex = 0;
  ui.body.classList.remove("night");
  $("night").setAttribute("aria-pressed", "false");
  mount();
};
ui.addEventListener("keydown", e => {
  if (e.key === "Escape") zoomIn(false);
});
window.addEventListener("pagehide", () => {
  ++navigation;
  stopRefresh();
  watcher.disconnect();
  unsubscribe();
  resize.disconnect();
  cancelAnimationFrame(capture);
  widget.destroy();
});
newJourney();
mount();
capture = requestAnimationFrame(animate);

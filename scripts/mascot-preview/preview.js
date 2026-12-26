import { WIDGET_CSS } from "../../src/content/styles";
import { IdleSequence, routines } from "../../src/content/mascot/activity";
import { durations, IDLE_PERIOD, samplePose } from "../../src/content/mascot/motion";
import { MascotPlayer, mascotHit } from "../../src/content/mascot/player";
import { MascotRenderer, FRAME_SIZE, PADDING } from "../../src/content/mascot/renderer";

const interactions = [
  ["idle", "静静坐着", "M4 13a8 8 0 0 1 16 0M3 14h18v3H3zM7 18v2m10-2v2M12 4V2"],
  ["butterfly", "追蝴蝶", "M12 11C-1-6-1 13 5 13c-6 6 3 12 7 1 4 11 13 5 7-1 6 0 6-19-7-2ZM12 11v4m0-5L10 6m2 4 2-4"],
  ["pat", "摸摸头", "M12 21S2 15 2 8a5 5 0 0 1 10-1A5 5 0 0 1 22 8c0 7-10 13-10 13Z"],
  ["bunny", "戳兔兔", "M6 11C-1-2 9-2 10 10h4c1-12 11-12 4 1a6 5 0 0 1-2 10H8a6 5 0 0 1-2-10ZM9 15v1m6-1v1"],
  ["read", "翻翻书", "M12 7Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 2Zm0 0v13"],
  ["hat", "护帽子", "M3 14C1 4 18 2 21 13l-4 2H5Zm3 1v3h11v-3M11 6V3m6 14 3 3"],
  ["wave", "招招手", "M4 13q-3-3-1-4t4 3L5 5q2-3 4 0l2 5-1-7q2-3 3 0l2 6 1-4q2-2 3 1l-1 5q4-3 3 1l-3 6c-3 5-10 4-14-5Z"],
  ["blink", "眨眨眼", "M2 10q10 11 20 0M5 13l-2 3m6-1-1 3m7-3 1 3m3-5 2 3"],
  ["swing", "晃晃腿", "M3 8q9 8 18 0M3 13q9 9 18 0M2 4v4h4m12 0h4V4"],
  ["watch", "看读数", "M2 12C7 3 17 3 22 12 17 21 7 21 2 12ZM15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0"],
  ["sneeze", "打喷嚏", "M3 11h9a4 4 0 1 0-4-4M4 15h13a3 3 0 1 1-3 3M16 6h3m-1.5-1.5v3M2 5l3 2"],
  ["sleep", "打瞌睡", "M21 14A9.5 9.5 0 1 1 10 3a8 8 0 0 0 11 11ZM16 3h5l-5 5h5"],
  ["stretch", "伸懒腰", "M9 6a3 3 0 1 1 6 0 3 3 0 1 1-6 0M2 7l5 6h10l5-6M9 13v8m6-8v8"],
  ["worry", "有点担心", "M12 2C6 10 5 12 5 15a7 7 0 0 0 14 0c0-3-2-6-7-13ZM9 15q0 3 3 3"],
  ["empty", "小乌云", "M6 15a4 4 0 0 1 0-8 6 6 0 0 1 12 0 4 4 0 0 1 0 8M8 17l-1 3m6-3-1 3m6-3-1 3"],
  ["cheer", "开心庆祝", "M10 3q0 8 8 9-8 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6m-2 11v4m-2-2h4"]
];
// The last value is a representative instant, shared between the
// thumbnails, reduced-motion opening pose and preview timeline.
const expressions = [
  ["stargaze", "星星眼", 1580],
  ["puff", "鼓鼓脸", 1070],
  ["giggle", "笑出声", 675],
  ["curious", "歪头听", 900],
  ["shy", "害羞点头", 2100],
  ["peek", "捧书偷瞄", 2780],
  ["hum", "和兔兔哼歌", 1240],
  ["greet", "眨眼招手", 1010]
];
const kaomoji = [
  ["kitty", "猫里猫气", 1130, "<|> <|> · :3"],
  ["raspberry", "调皮", 990, "> o · :p"],
  ["dizzy", "混乱", 1280, "@ @ · :o"],
  ["excited", "迫不及待", 940, "+ + · :d"],
  ["seethe", "强压怒火", 1210, "^ ^ · :d"],
  ["puzzled", "疑惑不解", 1260, "= = · :<"],
  ["bawl", "大哭", 1180, "> < · d:"],
  ["siesta", "休憩", 1720, "u u · :o"]
];
const groups = { actions: interactions, faces: expressions, kaomoji };
const items = Object.values(groups).flat();
const sectionFor = index => index < interactions.length ? "actions"
  : index < interactions.length + expressions.length ? "faces" : "kaomoji";
const $ = id => document.getElementById(id);
const pressed = (button, value) => button.setAttribute("aria-pressed", String(value));
const showIcon = (btn, icon) => $(btn).querySelector("use").setAttribute("href", "#" + icon);
const mode = matchMedia("(prefers-reduced-motion: reduce)");
const chip = $("chip");
const shadow = chip.attachShadow({ mode: "open" });
// Only a non-interactive sample of the existing capsule. None of the live
// extension, storage or network endpoints are loaded by this standalone demo.
const style = document.createElement("style");
style.textContent = WIDGET_CSS + `
  :host { position:relative; inset:auto; transform:none; max-width:none; padding: 105px 0 30px; z-index:auto; }
  .gpt-restore-chip.has-plan { max-width:none; margin:0 auto; touch-action:manipulation; }
  .gpt-restore-chip:hover { transform:none }
  .capsule-mascot { width:193.6667px; bottom:-35.8333px; aspect-ratio:1; pointer-events:none; }
  @media (max-width:480px) {
    :host { padding: 97px 0 28px }
    .capsule-mascot { width:179.6667px; bottom:-32.8333px; }
  }`;
shadow.append(style);
const demo = document.createElement("button");
demo.className = "gpt-restore-chip has-plan";
demo.type = "button";
demo.setAttribute("aria-label", "看向额度示例");
demo.innerHTML = `<canvas class="capsule-mascot" width="896" height="896"></canvas>
  <span class="status-dot status-ok"></span><span class="collapsed-main">
  <span class="platform">GPT<span class="plan-left">剩余</span></span>
  <span class="primary"><span>5h 97%</span><span>周 68%</span></span></span>`;
shadow.append(demo);
const canvas = demo.querySelector("canvas");
const sleevePreview = document.documentElement.hasAttribute("data-sleeves");
const butterflyPreview = document.documentElement.hasAttribute("data-butterfly");
const portrait = $("portrait");
if (butterflyPreview) {
  portrait.width = 354;
  portrait.height = 329;
}
if (sleevePreview) {
  // Frame the entire sweep, including the cuffs as her hands come to rest.
  portrait.width = 632;
  portrait.height = 552;
  portrait.setAttribute("aria-label", "小千寻双臂特写");
  $("closeup").textContent = "看衣袖";
}
const portraitContext = portrait.getContext("2d");
const windowX = 381 - portrait.width / 2;
const windowY = -8;
const original = $("original");
const sources = { wave: $("wave-art"), read: $("read-art"), hat: $("hat-art") };
let renderer;
let frameId;
let previous = 0;
let current = 0;
let paused = mode.matches;
let small = false;
let slow = sleevePreview || butterflyPreview;
let loop = false;
let tour = null;
let reference = false;
let displayedPose;
let lastPat = -Infinity;
let contact = null;
let touchedHead = false;
let idlePhase = 0;
const handPreview = document.documentElement.hasAttribute("data-hands");
const facePreview = document.documentElement.hasAttribute("data-faces");
const swayPreview = document.documentElement.hasAttribute("data-sway");
const joinsPreview = document.documentElement.hasAttribute("data-joins");
const shouldersPreview = document.documentElement.hasAttribute("data-shoulders");
const palmPreview = document.documentElement.hasAttribute("data-palms");
const kaomojiPreview = document.documentElement.hasAttribute("data-kaomoji");
let closeup = facePreview || kaomojiPreview || shouldersPreview || sleevePreview || butterflyPreview;
let section = kaomojiPreview ? "kaomoji" :
  swayPreview || facePreview || document.documentElement.hasAttribute("data-states") ? "faces" : "actions";
const faceOrder = expressions.map(([key]) => key);
const kaomojiOrder = kaomoji.map(([key]) => key);
const tourOrder = sleevePreview ? ["stretch", "wave", "hat", "cheer", "peek", "read", "greet", "butterfly"]
  : palmPreview ? ["stretch", "wave", "greet", "butterfly"]
  : shouldersPreview ? ["read", "peek", "stretch", "hat", "cheer", "greet", "wave", "butterfly"]
  : joinsPreview ? ["bunny", "excited", "hum", "cheer", "peek", "sneeze"]
  : swayPreview ? ["peek", "hum", "greet", "swing", "read"] : handPreview
  ? ["hat", "read", "stretch", "wave", "butterfly", "cheer"]
  : ["butterfly", "pat", "bunny", "blink", "sneeze", "hat", "wave", "read", "swing", "watch",
    "worry", "empty", "cheer", ...faceOrder, ...kaomojiOrder, "stretch", "sleep"];
const personalities = {
  quiet: { pat: "害羞低头", encore: ["pat", "shy", "sleep"] },
  normal: { pat: "蹭蹭手", encore: ["pat", "bunny", "curious"] },
  lively: { pat: "开心踢腿", encore: ["pat", "giggle", "cheer"] }
};
const activityKey = "ratebucket-mascot-preview-activity";
let activity = "normal";
try {
  const saved = localStorage.getItem(activityKey);
  if (saved === "quiet" || saved === "lively") activity = saved;
} catch {
  // Embedded previews may disable storage for file URLs.
}
const player = new MascotPlayer(activity);
let sequence = new IdleSequence(activity);
const buttons = items.map(([id, name, path, formula], index) => {
  const button = document.createElement("button");
  button.dataset.action = id;
  const thumbnail = index >= interactions.length;
  const icon = thumbnail
    ? '<canvas aria-hidden="true" width="204" height="162"></canvas>'
    : `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
  button.innerHTML = icon + name;
  if (formula) button.title = name + "　" + formula;
  button.onclick = () => select(index);
  $(sectionFor(index)).appendChild(button);
  return button;
});
function thumbnails() {
  for (const [id, , t, formula] of [...expressions, ...kaomoji]) {
    const tile = buttons[byName(id)].querySelector("canvas");
    const c = tile.getContext("2d");
    c.imageSmoothingQuality = "high";
    renderer.draw(samplePose(t, id, t), id, t);
    // Keep the tilted beret in frame, plus room on the side of the
    // face where the heart, paw print or question mark will appear.
    const width = formula && id !== "excited" ? 354 : 394;
    const center = id === "raspberry" ? 348 : id === "puzzled" ? 401 : 378;
    c.drawImage(canvas, PADDING + center - width / 2, PADDING + (formula ? 13 : 8),
      width, Math.round(width * tile.height / tile.width), 0, 0, tile.width, tile.height);
  }
}
let levelOrder;
function updateSignature() {
  const { pat, encore } = personalities[activity];
  const name = items[byName(routines[activity].signature)][1];
  levelOrder = [routines[activity].signature, ...encore];
  $("levelTour").title = levelOrder.map(id => id === "pat" ? pat : items[byName(id)][1]).join(" → ");
  $("habit").textContent = name + "　·　摸头时" + pat;
}
updateSignature();

function resize() {
  const scene = $("scene").getBoundingClientRect();
  const size = Math.min((scene.width - 52) / chip.offsetWidth, (scene.height - 93) / chip.offsetHeight, 2.8);
  chip.style.transform = "scale(" + (small ? 1 : Math.max(1, size)) + ")";
}
function labels() {
  for (const id of Object.keys(groups)) {
    $(id).hidden = section !== id;
    pressed($(id + "Tab"), section === id);
  }
  const symbols = section === "kaomoji";
  $("cheekHint").textContent = symbols ? "戳左脸变猫猫，戳右脸会吐舌。" : "戳左边脸颊会鼓脸，戳右边会笑。";
  buttons.forEach((b, i) => pressed(b, !reference && i === current));
  const playing = tour !== null && tour !== levelOrder;
  pressed($("tour"), playing);
  pressed($("levelTour"), tour === levelOrder);
  pressed($("repeat"), loop);
  pressed($("reference"), reference);
  pressed($("closeup"), closeup);
  pressed($("large"), !small && !closeup);
  pressed($("actual"), small);
  portrait.hidden = !closeup;
  scene.toggleAttribute("data-closeup", closeup);
  const [key, name, , formula] = items[current];
  $("current").textContent = reference ? "原画对照" : key === "pat" ? personalities[activity].pat : name;
  $("formula").hidden = reference || !formula;
  $("formula").textContent = formula ?? "";
  $("activity").querySelectorAll("button").forEach(b => pressed(b, b.dataset.level === activity));
  const actionTourName = joinsPreview || shouldersPreview || sleevePreview ? "连播本组" : palmPreview || handPreview ? "连播手部" : "连播全部";
  const label = symbols ? "连播颜文字" : swayPreview ? "连播本组" : section === "faces" ? "连播表情" : actionTourName;
  $("tour").querySelector("span").textContent = playing ? "结束连播" : label;
  $("tour").title = (playing ? tour : currentOrder()).map(id => items[byName(id)][1]).join(" → ");
  const level = $("activity").querySelector('[data-level="' + activity + '"]').textContent;
  $("levelTour").querySelector("span").textContent = tour === levelOrder ? "结束连播" : "连播" + level + "档";
  $("toggle").setAttribute("aria-label", paused || reference ? "播放" : "暂停");
  showIcon("toggle", paused || reference ? "play" : "pause");
}

function draw(frame) {
  displayedPose = reference ? undefined : frame.pose;
  if (reference) {
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, FRAME_SIZE, FRAME_SIZE);
    c.drawImage(original, PADDING, PADDING);
  } else renderer.draw(frame.pose, frame.action, frame.elapsed);
  if (closeup) {
    portraitContext.clearRect(0, 0, portrait.width, portrait.height);
    portraitContext.drawImage(canvas, -PADDING - windowX, -PADDING - windowY);
  }
  const length = frame.action ? durations[frame.action] : IDLE_PERIOD;
  const t = frame.action ? frame.elapsed : idlePhase;
  const frac = Math.min(1, t / length);
  $("seek").value = String(Math.round(frac * 1000));
  $("seek").style.setProperty("--played", (frac * 100) + "%");
  $("duration").value = (t / 1000).toFixed(1) + " s";
}

function byName(id) {
  return items.findIndex(([key]) => key === id);
}
function select(index, keepTour = false, still = false) {
  if (!renderer) return;
  if (!keepTour) tour = null;
  sequence.defer();
  previous = 0;
  current = (index + items.length) % items.length;
  if (keepTour && tour !== levelOrder) section = sectionFor(current);
  reference = false;
  paused = still;
  idlePhase = 0;
  const action = current ? items[current][0] : null;
  player.play(action, activity);
  if (still) player.seek(action, routines[activity].still);
  labels();
  draw(player.frame());
  schedule();
}
function tick(now) {
  frameId = undefined;
  if (document.hidden || paused || reference) return;
  const dt = previous ? now - previous : 0;
  if (!previous || dt >= 1000 / 60 - 1.1) {
    previous = now;
    const elapsed = Math.min(dt, 75) * (slow ? 0.5 : 1);
    const frame = player.advance(elapsed);
    if (!frame.action && current) {
      if (tour) {
        const next = tour.indexOf(items[current][0]) + 1;
        if (next < tour.length) return select(byName(tour[next]), true);
        tour = null;
      }
      if (loop) return select(current);
      current = 0;
      sequence.defer();
      labels();
    }
    if (!frame.action) {
      idlePhase = frame.time % IDLE_PERIOD;
      if (!mode.matches && contact === null) {
        const next = sequence.advance(elapsed);
        if (next) return select(byName(next));
      }
    }
    draw(frame);
  }
  schedule();
}
function schedule() {
  if (frameId === undefined && renderer && !paused && !reference && !document.hidden) frameId = requestAnimationFrame(tick);
}

function pause(value) {
  paused = value;
  previous = 0;
  labels();
  schedule();
}
function compare(value) {
  reference = value;
  previous = 0;
  labels();
  draw(player.frame());
  schedule();
}
function point(event) {
  const target = closeup ? portrait : canvas;
  const rect = target.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * target.width / rect.width + (closeup ? windowX : -PADDING),
    y: (event.clientY - rect.top) * target.height / rect.height + (closeup ? windowY : -PADDING)
  };
}
const scene = $("scene");
scene.addEventListener("pointermove", event => {
  if (!renderer || event.target.closest(".zoom")) return;
  const pos = point(event);
  if (contact === event.pointerId) {
    player.pet(pos);
    return;
  }
  if (event.pointerType === "touch") return;
  scene.style.cursor = mascotHit(pos, displayedPose) ? "pointer" : "";
  player.lookAt(pos);
});
scene.addEventListener("pointerleave", () => {
  player.lookAt();
  scene.style.cursor = "";
});
scene.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0 || !renderer || event.target.closest(".zoom")) return;
  const pos = point(event);
  const hit = mascotHit(pos, displayedPose);
  touchedHead = hit === "head" || hit === "leftCheek" || hit === "rightCheek";
  if (!touchedHead) return;
  if (hit !== "head") {
    lastPat = -Infinity;
    const cheeks = section === "kaomoji" ? ["kitty", "raspberry"] : ["puff", "giggle"];
    select(byName(cheeks[hit === "leftCheek" ? 0 : 1]));
    return;
  }
  const now = performance.now();
  const again = now - lastPat < 1550;
  lastPat = again ? -Infinity : now;
  select(byName(again ? "hat" : "pat"));
  contact = event.pointerId;
  scene.setPointerCapture(event.pointerId);
  if (!again) player.pet(pos);
});
function releaseContact(event) {
  if (contact === null || (event?.pointerId !== undefined && event.pointerId !== contact)) return;
  player.pet();
  contact = null;
  if (event?.pointerType !== "mouse") player.lookAt();
}
for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) scene.addEventListener(name, releaseContact);
window.addEventListener("blur", releaseContact);
scene.addEventListener("click", event => {
  if (event.target.closest(".zoom") || !renderer) return;
  if (touchedHead && event.detail) {
    touchedHead = false;
    return;
  }
  const where = mascotHit(point(event), displayedPose);
  if (where === "head") return;
  lastPat = -Infinity;
  if (where === "bunny") select(byName("bunny"));
  else if (where === "shoes") select(byName("swing"));
  else if (where === "sleeve") select(byName(activity === "normal" ? "wave" : routines[activity].signature));
  else if (event.composedPath().includes(demo)) select(byName("watch"));
});
$("activity").onclick = event => {
  const button = event.target.closest("[data-level]");
  if (!button || !renderer) return;
  activity = button.dataset.level;
  try {
    localStorage.setItem(activityKey, activity);
  } catch {
    // The selected activity still works for this session.
  }
  lastPat = -Infinity;
  loop = false;
  sequence = new IdleSequence(activity);
  updateSignature();
  select(byName(routines[activity].signature), false, paused || mode.matches);
};
$("reference").onclick = () => compare(!reference);
for (const id of Object.keys(groups)) {
  $(id + "Tab").onclick = () => {
    if (section !== id && tour !== levelOrder) tour = null;
    section = id;
    labels();
  };
}
for (const id of ["large", "actual", "closeup"]) {
  $(id).onclick = () => {
    small = id === "actual";
    closeup = id === "closeup";
    labels();
    resize();
    draw(player.frame());
  };
}
$("night").onclick = () => {
  const night = document.documentElement.toggleAttribute("data-night");
  pressed($("night"), night);
  $("night").setAttribute("aria-label", night ? "切换浅色背景" : "切换深色背景");
  showIcon("night", night ? "sun" : "moon");
};
$("toggle").onclick = () => {
  if (reference) {
    compare(false);
    pause(false);
  } else pause(!paused);
};
function showSpeed() {
  $("speed").textContent = slow ? "0.5×" : "1×";
  pressed($("speed"), slow);
}
showSpeed();
$("speed").onclick = () => {
  slow = !slow;
  showSpeed();
};
function toggleTour(order) {
  tour = tour === order ? null : order;
  loop = false;
  if (tour) select(byName(tour[0]), true);
  else select(0);
}
function currentOrder() {
  if (section === "kaomoji") return kaomojiOrder;
  return section === "faces" && !swayPreview ? faceOrder : tourOrder;
}
$("tour").onclick = () => {
  toggleTour(tour && tour !== levelOrder ? tour : currentOrder());
};
$("levelTour").onclick = () => toggleTour(levelOrder);
$("repeat").onclick = () => {
  tour = null;
  loop = !loop;
  if (loop && current === 0) select(byName(section === "kaomoji" ? kaomojiOrder[0] : "pat"));
  else labels();
};
$("seek").oninput = () => {
  if (!renderer) return;
  reference = false;
  pause(true);
  const action = current ? items[current][0] : null;
  const t = (action ? durations[action] : IDLE_PERIOD) * Number($("seek").value) / 1000;
  idlePhase = t;
  draw(player.seek(action, t));
};
document.addEventListener("visibilitychange", () => {
  previous = 0;
  if (document.hidden) {
    releaseContact();
    cancelAnimationFrame(frameId);
    frameId = undefined;
  } else schedule();
});
mode.addEventListener("change", () => { if (mode.matches) pause(true); });
// A button clicked by mouse keeps focus. Space still pauses playback after
// that click, while Tab users can activate a focused button with Space.
let tabFocus = false;
document.addEventListener("pointerdown", () => { tabFocus = false; });
document.addEventListener("keydown", event => {
  if (event.key === "Tab") tabFocus = true;
  if (event.altKey || event.shiftKey || event.metaKey || event.ctrlKey) return;
  if (event.code === "Space" && !(tabFocus && event.composedPath()[0] instanceof HTMLButtonElement)) {
    event.preventDefault();
    if (!event.repeat) $("toggle").click();
  }
  if (event.target.matches("input")) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    tabFocus = false;
    const offset = items.indexOf(groups[section][0]);
    const count = groups[section].length;
    const i = current - offset;
    const next = event.key === "ArrowRight" ? 1 : -1;
    const start = next === 1 ? 0 : count - 1;
    select(offset + (i < 0 || i >= count ? start : (i + next + count) % count));
  }
});

async function start() {
  await Promise.all([original, ...Object.values(sources)].map(image => image.decode()));
  renderer = new MascotRenderer(canvas, original, sources);
  thumbnails();
  resize();
  new ResizeObserver(resize).observe(scene);
  if (document.documentElement.hasAttribute("data-states")) {
    current = byName(routines[activity].signature);
    player.seek(routines[activity].signature, paused ? routines[activity].still : 0);
  } else if (butterflyPreview) {
    current = byName("butterfly");
    loop = true;
    player.seek("butterfly", paused ? 1830 : 0);
  } else if (document.documentElement.hasAttribute("data-cheer")) {
    current = byName("cheer");
    loop = true;
    player.seek("cheer", paused ? 712 : 0);
  } else if (kaomojiPreview) {
    tour = kaomojiOrder;
    current = byName(tour[0]);
    player.seek(tour[0], paused ? kaomoji[0][2] : 0);
  } else if (swayPreview || joinsPreview || shouldersPreview || palmPreview || sleevePreview) {
    tour = tourOrder;
    current = byName(tour[0]);
    const still = sleevePreview ? 540 : palmPreview ? 870 : shouldersPreview ? 882 : joinsPreview ? 249 : 2010;
    player.seek(tour[0], paused ? still : 0);
  } else if (handPreview || facePreview) {
    tour = facePreview ? faceOrder : tourOrder;
    current = byName(tour[0]);
    player.seek(tour[0], paused ? (facePreview ? expressions[0][2] : 1310) : 0);
  }
  labels();
  draw(player.frame());
  document.documentElement.dataset.ready = "true";
  schedule();
}
start().catch(error => {
  console.error(error);
  $("current").textContent = "角色素材加载失败";
});

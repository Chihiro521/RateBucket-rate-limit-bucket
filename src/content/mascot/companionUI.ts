import { milestones, type CompanionState, type Reward } from "../../storage/companion";
import type { ResolvedLanguage } from "../../utils/i18n";
import { actionButton, decorativeAsset, el, node, textEl } from "../widgetParts";
import { actionNames, phrase, progressText, storyText, unlockText } from "./companionText";
import { isKaomoji } from "./kaomoji";
import type { Action } from "./motion";
import type { Story } from "./stories";

export type Room = { action: Action; story?: Story };

function button(id: string, label: string, style: string) {
  const b = actionButton("friend-" + id, label, style);
  b.textContent = label;
  return b;
}

function progress(lang: ResolvedLanguage, state: CompanionState, journal: boolean, recent?: Reward): HTMLElement {
  const zh = lang === "zh-CN";
  const next = milestones.find(m => !state.unlocked.includes(m.id));
  const bar = el("div", "friend-track");
  const fill = el("span", "");
  fill.style.width = (next ? Math.min(100, state.points / next.points * 100) : 100) + "%";
  bar.append(fill);
  const status = textEl("span", "friend-progress", progressText(lang, state));
  const line = node("div", "friend-head", [
    node("span", "friend-portrait", [decorativeAsset("capsule-mascot.png", "")]),
    node("div", "friend-name", [textEl("strong", "", phrase(lang, "name")), status])
  ]);
  if (!journal) line.append(button("journal", phrase(lang, "visit") + " ›", "friend-primary"));
  else line.append(textEl("span", "friend-bond", "♥ " + state.unlocked.length + " / " + milestones.length));
  const hint = next ? (zh ? `再得 ${next.points - state.points} 点 · ` :
    `${next.points - state.points} more · `) + phrase(lang, next.id) : phrase(lang, "all");
  const statusLine = textEl("div", "friend-next", recent ? "✦ " + unlockText(lang, recent) : hint);
  statusLine.setAttribute("role", "status");
  return node("div", "friend-overview", [line, bar, statusLine]);
}

export function companionSettings(lang: ResolvedLanguage, state: CompanionState, failed: boolean, recent?: Reward): HTMLElement {
  const box = node("div", "layout-box friend-box", [progress(lang, state, false, recent)]);
  box.dataset.nodeKey = "friend-settings";
  const choices = el("div", "friend-levels");
  choices.setAttribute("role", "group");
  choices.setAttribute("aria-label", lang === "zh-CN" ? "活跃程度" : "Activity");
  for (const level of ["quiet", "normal", "lively"] as const) {
    const item = button(level, phrase(lang, level), "friend-level");
    item.setAttribute("aria-pressed", String(state.activity === level));
    choices.append(item);
  }
  box.append(choices, textEl("div", "settings-help", phrase(lang, `${state.activity}Hint`)));
  for (const key of ["motion", "speech"] as const) {
    const item = actionButton("friend-" + key, phrase(lang, key), "settings-line toggle-option");
    item.setAttribute("role", "switch");
    item.setAttribute("aria-checked", String(state[key]));
    item.append(textEl("span", "settings-label", phrase(lang, key)), el("span", "toggle-track"));
    box.append(item);
  }
  if (failed) box.append(textEl("div", "layout-warning", phrase(lang, "saveFailed")));
  return box;
}

export function companionJournal(lang: ResolvedLanguage, state: CompanionState, room: Room,
  select: (action: Action) => void, recent?: Reward): HTMLElement {
  const zh = lang === "zh-CN";
  const story = room.story;
  const container = el("section", "settings-popover friend-journal");
  container.dataset.nodeKey = "journal";
  container.setAttribute("role", "dialog");
  container.setAttribute("aria-label", phrase(lang, "room"));
  const back = button("back", "‹ " + phrase(lang, "back"), "text-button");
  container.append(node("div", "settings-header", [textEl("strong", "settings-title", phrase(lang, "room")), back]));
  const content = node("div", "settings-content", [progress(lang, state, true, recent)]);
  const stage = el("div", "friend-stage-slot");
  stage.dataset.nodeKey = "friend-slot";
  stage.dataset.ownedChildren = "";
  stage.append(decorativeAsset("capsule-mascot.png", "friend-fallback"));
  const caption = story ? storyText(lang, story) : phrase(lang, isKaomoji(room.action) ? "kaomojiTip" : "tip");
  const cue = textEl("div", "friend-cue", caption);
  cue.setAttribute("role", "status");
  if (story?.opened && story.response === null) cue.classList.add("friend-letter");
  content.append(stage, cue);
  if (story) {
    const label = story.id === "letter" ? (story.opened ? "fold" : "unfold") : "respond";
    const reply = button("answer", phrase(lang, label), "friend-primary");
    reply.setAttribute("aria-disabled", String(story.response !== null));
    const leave = button("end", phrase(lang, "done"), "text-button");
    content.append(node("div", "friend-controls", [reply, leave]));
  } else {
    const actions = el("select", "settings-input friend-picker");
    actions.dataset.nodeKey = "friend-select";
    actions.setAttribute("aria-label", phrase(lang, "gestures"));
    for (const name of Object.keys(actionNames) as Action[]) {
      const title = actionNames[name][zh ? 0 : 1];
      const option = textEl("option", "", isKaomoji(name) ? phrase(lang, "iconic") + " · " + title : title);
      option.value = name;
      actions.append(option);
    }
    actions.value = room.action;
    actions.addEventListener("change", () => select(actions.value as Action));
    const replay = button("replay", phrase(lang, "replay"), "friend-primary");
    content.append(node("div", "friend-controls", [actions, replay]));
  }
  const list = el("div", "friend-list");
  for (const entry of milestones) {
    const open = state.unlocked.includes(entry.id);
    const tile = button("play-" + entry.id, phrase(lang, entry.id), "friend-tile");
    tile.disabled = !open;
    tile.setAttribute("aria-pressed", String(story?.id === entry.id));
    const cost = textEl("small", "", open ? "✦" : "♡ " + entry.points);
    tile.append(cost);
    if (!open) tile.setAttribute("aria-label", phrase(lang, entry.id) + (zh ? "，解锁好感 " : ", bond ") + entry.points);
    list.append(tile);
  }
  content.append(textEl("div", "friend-subtitle", phrase(lang, "surprise")), list,
    textEl("div", "settings-help", phrase(lang, "rules")));
  container.append(content);
  return container;
}

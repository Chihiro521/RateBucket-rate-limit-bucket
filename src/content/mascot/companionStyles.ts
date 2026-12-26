export const COMPANION_CSS = `
.friend-ready .capsule-mascot, .friend-ready.friend-badge .header .title-icon { opacity: 0; }
.friend-stage, .friend-bubble {
  position: absolute; z-index: 1; pointer-events: none;
}
.friend-stage { user-select: none; -webkit-user-select: none; overflow: hidden; isolation: isolate; }
.friend-stage[hidden], .friend-bubble[hidden] { display: none; }
.friend-canvas, .friend-touch { position: absolute; display: block; }
.friend-canvas {
  pointer-events: none; max-width: none; max-height: none;
  filter: drop-shadow(0 4px 4px #2b213423);
}
.friend-stage[data-form=chip] { overflow: visible; }
.friend-stage[data-form=chip] .friend-canvas { filter: drop-shadow(0 6px 9px #18212c3d); }
.friend-touch {
  inset: 0; width: 100%; height: 100%; pointer-events: auto; touch-action: none;
  cursor: pointer; border-radius: 0;
}
.friend-touch:focus-visible { outline: none; background: #ffcd6638; }
.friend-stage:has(.friend-touch:focus-visible) .friend-canvas {
  filter: drop-shadow(0 0 2px #bd8124) drop-shadow(0 0 3px #f2ce88);
}
.friend-stage[data-form=badge] {
  background: #fff9e9; border-radius: 50%; box-shadow: 0 0 0 1px #b99760, 0 0 0 3px #fffbf0;
}
.friend-bubble {
  max-width: min(228px,calc(100vw - 24px)); width: max-content; border: 1px solid #c6ab7e;
  padding: 9px 13px; border-radius: 15px 15px 15px 5px; background: #fffaf0;
  box-shadow: 0 6px 18px #3627131c; font-size: 13px; line-height: 1.55; color: #493c30;
  overflow-wrap: anywhere; text-wrap: pretty;
}
.friend-inline .meta > :not(.friend-bubble) { display: none; }
.friend-inline .meta .friend-bubble.inline {
  position: static; max-width: none; width: 100%; padding: 0; font-size: inherit; line-height: inherit;
  border: none; box-shadow: none; color: #765024; background: transparent;
}
.friend-box { background: linear-gradient(135deg,#fffdf8,#f7efe0); padding: 11px 12px 6px; }
.friend-head, .friend-levels, .friend-controls, .friend-tile {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.friend-portrait {
  background: #eee3cf; border-radius: 50%; position: relative; flex: none;
  width: 38px; height: 38px; overflow: hidden; box-shadow: 0 0 0 1px #c5ac84, 0 0 0 3px #fffaf2;
}
.friend-portrait img { position: absolute; width: 118px; top: -4px; left: -40px; max-width: none; }
.friend-name { flex: 1; display: grid; gap: 2px; font-size: 14px; }
.friend-progress { font-size: 12px; color: #675443; }
.friend-primary, .friend-level, .friend-tile {
  padding: 6px 10px; border-radius: 9px; font-size: 12px; line-height: 1.4; font-weight: 650;
}
.friend-primary {
  background: linear-gradient(160deg,#3e5872,#23374d); color: #fffbef; min-height: 32px;
  border: 1px solid #223850; box-shadow: inset 0 0 0 1px #ffffff25, 0 2px 4px #16233310;
}
.friend-primary:hover { background: #3f5975; }
.friend-primary[aria-disabled=true] { opacity: .6; cursor: default; }
.friend-track { height: 5px; background: #ded6c9; border-radius: 4px; margin: 12px 0 5px; overflow: hidden; }
.friend-track span { display: block; height: 100%; background: linear-gradient(90deg,#bc8335,#e8bb60); border-radius: 4px; }
.friend-next, .friend-bond { color: #895c22; font-size: 12px; font-weight: 620; }
.friend-levels {
  padding: 3px; margin: 10px 0 7px; background: #ebe4d7; border-radius: 19px; gap: 2px;
  box-shadow: inset 0 1px 3px #82624018;
}
.friend-level { flex: 1; color: #615348; border-radius: inherit; padding: 6px 3px; }
.friend-level:hover { background: #ffffff55; }
.friend-level[aria-pressed=true] { background: #fffdf7; color: var(--rb-blue-deep); box-shadow: 0 1px 4px #52442932; }
.friend-level[aria-pressed=true]::before { content: "✦"; color: #b47829; font-size: 10px; margin-right: 4px; }
.friend-box .toggle-option { min-height: 34px; padding: 3px 0; }
.friend-journal { width: min(354px,calc(100vw - 16px)); }
.friend-journal .settings-header .text-button { white-space: nowrap; }
.friend-journal .settings-content { padding-top: 11px; }
.friend-stage-slot {
  position: relative; height: clamp(138px,30vh,235px); flex: none; margin: 10px 0 0; overflow: hidden;
  border: 1px solid #d6c6ac; border-radius: 13px 13px 0 0;
  background: radial-gradient(#d4b58566 .7px,transparent .9px) 0 0 / 15px 15px, radial-gradient(ellipse at 50% 46%,#fffefa,#f7ecd8);
}
.friend-stage-slot::after {
  content: ""; position: absolute; top: 59%; left: 50%; transform: translateX(-50%); width: 49%;
  height: 7px; border-radius: 7px; background: linear-gradient(#47617b,#253c52);
  box-shadow: 0 4px 6px #22344826; border-bottom: 2px solid #ae8646;
}
.friend-fallback { position: absolute; z-index: 1; height: 100%; left: 50%; transform: translateX(-50%); }
.friend-ready .friend-fallback { display: none; }
.friend-cue {
  color: #684f30; text-align: center; font-size: 12.5px; line-height: 1.55;
  padding: 8px 10px; background: #f4e9d5; border: 1px solid #d6c6ac; border-top: 0; border-radius: 0 0 13px 13px;
}
.friend-letter { font: 15px/1.7 KaiTi, STKaiti, Georgia, serif; color: #5d3614; }
.friend-controls { margin-top: 10px; }
.friend-controls .friend-picker { height: 34px; max-width: none; width: 0; flex: 1; }
.friend-subtitle { font-size: 13px; font-weight: 700; margin: 14px 0 7px; }
.friend-list { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 6px; }
.friend-tile { border: 1px solid #ccb389; background: #fffaf1; font-size: 12px; padding: 7px; gap: 3px; }
.friend-tile small { color: #9a661d; white-space: nowrap; font-size: 11px; }
.friend-tile:disabled { cursor: default; color: #756a5c; background: #f3ecdf; border-color: #d9cdbb; }
.friend-tile:not(:disabled):hover, .friend-tile[aria-pressed=true] { border-color: #ad7326; background: #fdeac3; }
.friend-journal .settings-help { margin: 10px 0 0; }
@media(max-width:360px) {
  .friend-journal .settings-header { gap: 5px; padding-inline: 10px; }
  .friend-journal .settings-title { font-size: 14px; }
  .friend-journal .settings-header .text-button { padding-inline: 5px; }
  .friend-portrait { display: none; }
  .friend-tile { font-size: 11px; }
  .friend-journal .settings-content { padding-inline: 10px; }
}
`;

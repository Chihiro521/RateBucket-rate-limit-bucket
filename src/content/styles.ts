export const WIDGET_CSS = `
:host {
  all: initial;
  position: fixed;
  display: block;
  width: max-content;
  max-width: calc(100vw - 16px);
  z-index: 2147483000;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  line-height: 1.35;
  direction: ltr;
  text-align: left;
  color-scheme: light;
  --rb-ink: #253244;
  --rb-ink-soft: #405063;
  --rb-blue: #25364d;
  --rb-blue-deep: #1d2b3f;
  --rb-blue-soft: #3f5874;
  --rb-blue-pale: #8fa8c4;
  --rb-paper: #fbf5eb;
  --rb-paper-soft: #f4ebdd;
  --rb-paper-warm: #fffaf1;
  --rb-brown: #70675d;
  --rb-brown-soft: #b7aa99;
  --rb-line: rgba(111, 101, 89, 0.38);
  --rb-line-strong: rgba(35, 50, 70, 0.72);
  --rb-mustard: #d4a644;
  --rb-mustard-deep: #b98225;
  --rb-red: #b85a4a;
  --rb-shadow: 0 18px 42px rgba(25, 34, 46, 0.24);
  --rb-soft-shadow: 0 9px 22px rgba(37, 45, 56, 0.16);
  --rb-inner: inset 0 0 0 1px rgba(255, 255, 255, 0.76);
  color: var(--rb-ink);
}
*, *::before, *::after { box-sizing: border-box; }
button, select { font: inherit; color: inherit; }
button {
  appearance: none; border: 0; padding: 0; margin: 0; background: transparent;
  text-align: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent;
}
button:focus-visible, select:focus-visible {
  outline: 2px solid var(--rb-blue-soft); outline-offset: 1px;
}
.glyph {
  flex: none; width: 16px; height: 16px; display: block; fill: none; stroke: currentColor;
  stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; pointer-events: none;
}

/* The artwork and the chip keep their own dimensions when the text changes. */
.collapsed,
.gpt-restore-chip {
  position: relative;
  display: grid;
  width: max-content;
  max-width: calc(100vw - 16px);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  transition: border-color .16s, box-shadow .16s;
  min-width: min(172px, calc(100vw - 16px));
  height: 44px;
  min-height: 44px;
  grid-template-columns: 78px 7px minmax(0, auto);
  gap: 3px;
  align-items: center;
  overflow: visible;
  border: 1.5px solid var(--rb-line-strong);
  border-radius: 999px;
  background:
    linear-gradient(90deg, var(--rb-blue) 0 46px, transparent 46px),
    linear-gradient(180deg, var(--rb-paper-warm), var(--rb-paper-soft));
  color: var(--rb-ink);
  box-shadow: var(--rb-soft-shadow), var(--rb-inner);
  padding: 0 7px 0 6px;
}

.collapsed::before,
.gpt-restore-chip::before {
  content: "";
  position: absolute;
  top: 5px;
  bottom: 5px;
  left: 5px;
  width: 36px;
  border-radius: 999px 7px 7px 999px;
  background: linear-gradient(145deg, #344963, var(--rb-blue-deep));
  box-shadow:
    inset 0 0 0 1px rgba(255, 249, 237, 0.28),
    inset -8px 0 14px rgba(8, 17, 30, 0.18);
  pointer-events: none;
}

.collapsed::after,
.gpt-restore-chip::after {
  content: "";
  position: absolute;
  top: 8px;
  left: 11px;
  z-index: 1;
  width: 30px;
  height: 28px;
  border-radius: 999px;
  background:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpolygon fill='%23fffaf1' points='8,0 10.3,5.3 16,6 11.7,9.8 12.9,16 8,12.8 3.1,16 4.3,9.8 0,6 5.7,5.3'/%3E%3C/svg%3E") 3px 18px / 9px 9px no-repeat,
    radial-gradient(circle at 8px 7px, var(--rb-paper-warm) 0 4px, transparent 5px),
    radial-gradient(circle at 19px 20px, var(--rb-mustard) 0 3px, transparent 4px),
    radial-gradient(circle at 27px 8px, #c5cbd0 0 3px, transparent 4px);
  pointer-events: none;
}

.collapsed:hover,
.gpt-restore-chip:hover {
  border-color: rgba(35, 50, 70, 0.86);
  background:
    linear-gradient(90deg, #2d405a 0 46px, transparent 46px),
    linear-gradient(180deg, #fffdf7, #f1e9db);
  box-shadow: 0 9px 24px #25364d38, var(--rb-inner);
}

.chip-icon {
  position: absolute;
  top: 50%;
  left: 32px;
  z-index: 2;
  width: 14px;
  height: 14px;
  opacity: 0;
  transform: translateY(-50%);
  filter: drop-shadow(0 1px 2px rgba(10, 18, 30, 0.34));
}

.status-dot {
  border-radius: 50%;
  background: #959da4;
  position: relative;
  z-index: 3;
  grid-column: 2;
  justify-self: center;
  width: 7px;
  height: 7px;
  box-shadow: 0 0 0 1.5px rgba(255, 250, 241, 0.88);
}

.status-ok {
  background: var(--rb-blue-soft);
}

.status-partial {
  background: var(--rb-mustard);
}

.status-error {
  background: var(--rb-red);
}

.collapsed-main {
  position: relative;
  z-index: 2;
  display: grid;
  grid-column: 3;
  grid-template-columns: max-content 1px minmax(0, 1fr);
  column-gap: 4px;
  align-items: center;
  min-width: 0;
  padding-left: 0;
}

.collapsed-main::before {
  content: "";
  grid-column: 2;
  grid-row: 1;
  position: relative;
  z-index: 3;
  width: 1px;
  height: 22px;
  background: rgba(125, 114, 99, 0.34);
}

.platform {
  grid-column: 1;
  grid-row: 1;
  min-width: 0;
  color: var(--rb-ink-soft);
  overflow: hidden;
  font-size: 10px;
  font-weight: 760;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.primary {
  grid-column: 3;
  grid-row: 1;
  position: relative;
  z-index: 4;
  color: var(--rb-ink);
  font-size: 11px;
  font-weight: 780;
  line-height: 1;
  padding-left: 5px;
  background: linear-gradient(90deg, rgba(255, 250, 241, 0.08), var(--rb-paper-warm) 7px);
  text-align: right;
}

.capsule-mascot {
  position: absolute;
  left: 72px;
  bottom: -22px;
  z-index: 5;
  width: 166px;
  height: auto;
  aspect-ratio: 1;
  max-height: calc(100dvh - 16px);
  max-width: none;
  object-fit: contain;
  object-position: center bottom;
  pointer-events: none;
  transform: translateX(-50%);
  filter: drop-shadow(0 6px 9px rgba(24, 33, 44, 0.24));
}

.dragging button { cursor: grabbing; }
.primary {
  display: grid; gap: 3px; min-width: 0; white-space: nowrap;
  font-variant-numeric: tabular-nums; padding-left: 0; border-radius: 4px;
}
.primary > span { max-width: 140px; overflow: hidden; text-overflow: ellipsis; border-radius: 3px; }
.primary .pending { color: var(--rb-brown); }
.has-plan .primary { min-width: 48px; }
.plan-left { display: block; margin-top: 4px; font-weight: 600; }
.primary .plan-low, .plan-low .meter-value, .summary-low { color: #a34232; }
[aria-busy=true] .status-dot { animation: pulse 1s ease-in-out infinite alternate; }

@media (max-width: 480px) {
  .collapsed, .gpt-restore-chip {
    min-width: min(160px, calc(100vw - 16px)); height: 42px; min-height: 42px;
    grid-template-columns: 72px 7px minmax(0, auto); padding: 0 6px 0 5px;
    background:
      linear-gradient(90deg, var(--rb-blue) 0 42px, transparent 42px),
      linear-gradient(180deg, var(--rb-paper-warm), var(--rb-paper-soft));
  }

  .collapsed::before,
  .gpt-restore-chip::before {
    width: 32px;
  }

  .collapsed::after,
  .gpt-restore-chip::after {
    left: 10px;
    transform: scale(0.76);
    transform-origin: left center;
  }

  .collapsed:hover,
  .gpt-restore-chip:hover {
    background:
      linear-gradient(90deg, #2d405a 0 42px, transparent 42px),
      linear-gradient(180deg, #fffdf7, #f1e9db);
  }

  .collapsed-main {
    column-gap: 3px;
  }

  .collapsed-main::before {
    height: 20px;
  }
  .platform { font-size: 9px; }
  .primary { font-size: 10px; }
  .capsule-mascot { left: 66px; bottom: -20px; width: 154px; }
}

.panel,
.gpt-panel,
.settings-popover,
.quick-note {
  border: 1px solid var(--rb-line);
  background:
    linear-gradient(180deg, rgba(255, 252, 246, 0.98), rgba(246, 238, 225, 0.96)),
    repeating-linear-gradient(90deg, rgba(63, 88, 116, 0.03) 0 1px, transparent 1px 28px);
  color: var(--rb-ink);
  box-shadow: var(--rb-shadow), var(--rb-inner);
}
.quick-note {
  position: absolute; width: max-content; min-width: min(230px, calc(100vw - 16px));
  max-width: min(308px, calc(100vw - 16px)); font-size: 12px; font-variant-numeric: tabular-nums;
  background-color: var(--rb-paper-warm); border-radius: 13px; box-shadow: var(--rb-soft-shadow), var(--rb-inner);
  animation: appear .16s ease-out;
}
.quick-note::before {
  content: ""; position: absolute; pointer-events: none;
  width: 12px; height: 12px; border: solid var(--rb-line); border-width: 1px 1px 0 0;
  background: var(--rb-paper); transform: rotate(var(--rotation));
}
.quick-note[data-side=left]::before { --rotation: 45deg; right: -7px; top: calc(var(--tail) - 6px); }
.quick-note[data-side=right]::before { --rotation: -135deg; left: -7px; top: calc(var(--tail) - 6px); }
.quick-note[data-side=top]::before { --rotation: 135deg; bottom: -7px; left: calc(var(--tail) - 6px); }
.quick-note[data-side=bottom]::before { --rotation: -45deg; top: -7px; left: calc(var(--tail) - 6px); }
.quick-inner {
  padding: 11px 14px 8px; overflow: auto; scrollbar-width: thin; overscroll-behavior: contain;
  border-radius: inherit;
}
.quick-heading {
  display: flex; align-items: center; gap: 6px; margin-bottom: 5px;
  color: var(--rb-blue); font-weight: 760; font-size: 13px;
}
.quick-heading::after, .grouped:not(.folded) .group-title::after {
  content: ""; flex: 1; height: 1px;
  background: linear-gradient(90deg, #bd944b99, #bd944b08);
}
.section-title-icon { width: 14px; height: 14px; }
.quick-row {
  display: grid; grid-template-columns: 1fr auto minmax(93px, auto); gap: 3px 12px;
  align-items: baseline; padding: 6px 0; overflow-wrap: anywhere;
}
.quick-row + .quick-row { border-top: 1px solid #70675d2b; }
.quick-label small { display: block; color: var(--rb-brown); font-size: 10px; }
.quick-value { font-weight: 760; }
.quick-value, .quick-time { text-align: right; }
.quick-time, .quick-status { color: #655d54; }
.quick-general { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; }
.quick-general .quick-time { grid-column: 1 / -1; font-size: 11px; }
.quick-time:empty { display: none; }
.quick-balance .quick-value { grid-column: 1 / -1; text-align: left; }
.quick-status { padding: 5px 0; }

/* A fixed header and footer frame the one scrollable reading area. */
.panel, .gpt-panel, .settings-popover {
  position: relative; display: flex; flex-direction: column; max-height: calc(100dvh - 16px);
  width: min(364px, calc(100vw - 16px)); border-radius: 18px; overflow: hidden;
  background-color: var(--rb-paper); animation: open-sheet .18s cubic-bezier(.22,.8,.3,1);
}
[data-edge=left] .panel, [data-edge=left] .gpt-panel { transform-origin: left top; }
[data-edge=right] .panel, [data-edge=right] .gpt-panel { transform-origin: right top; }
[data-edge=bottom] .panel, [data-edge=bottom] .gpt-panel { transform-origin: center bottom; }
[data-edge=top] .panel, [data-edge=top] .gpt-panel { transform-origin: center top; }
.gpt-panel { width: min(390px, calc(100vw - 16px)); }
.panel, .gpt-panel { padding-bottom: 20px; }
.panel::before,
.gpt-panel::before,
.settings-popover::before {
  content: "";
  display: block;
  height: 4px; flex: none;
  background: linear-gradient(90deg, transparent, rgba(143, 168, 196, 0.7), rgba(212, 166, 68, 0.78), rgba(143, 168, 196, 0.7), transparent);
}

.panel::after,
.gpt-panel::after {
  content: "";
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 20px;
  border-top: 1px solid rgba(255, 250, 241, 0.24);
  background:
    radial-gradient(circle at 22px 50%, var(--rb-mustard) 0 5px, transparent 6px),
    radial-gradient(circle at 46px 50%, #f0d78a 0 4px, transparent 5px),
    radial-gradient(circle at 70px 50%, var(--rb-blue-pale) 0 4px, transparent 5px),
    linear-gradient(180deg, var(--rb-blue), var(--rb-blue-deep));
  pointer-events: none;
  z-index: 0;
}
.panel-corners,
.card-corners {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
}

.corner {
  position: absolute;
  width: 34px;
  height: 34px;
  opacity: 0.48;
}

.compact-corners .corner {
  width: 26px;
  height: 26px;
  opacity: 0.34;
}

.corner-top-left {
  top: 3px;
  left: 3px;
}

.corner-top-right {
  top: 3px;
  right: 3px;
}

.corner-bottom-left {
  bottom: 21px;
  left: 3px;
}

.corner-bottom-right {
  right: 3px;
  bottom: 21px;
}
.header, .meta, .model-meta, .vine-divider, .settings-header { flex: none; position: relative; }
.header, .meta, .settings-header, .settings-line, .layout-warning {
  display: flex; align-items: center; justify-content: space-between; gap: 7px;
}

.header {
  min-height: 52px;
  padding: 10px 12px 9px;
  border-bottom: 1px solid rgba(112, 103, 93, 0.22);
  background:
    linear-gradient(180deg, rgba(255, 250, 241, 0.9), rgba(244, 235, 221, 0.72)),
    linear-gradient(90deg, rgba(63, 88, 116, 0.12), transparent 52%, rgba(212, 166, 68, 0.12));
}

.header::after {
  content: "";
  position: absolute;
  right: 14px;
  bottom: -1px;
  left: 14px;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(112, 103, 93, 0.58), rgba(212, 166, 68, 0.56), transparent);
}
.title, .settings-title, .layout-heading {
  display: flex; align-items: center; gap: 7px; min-width: 0; font-weight: 780; font-size: 16px;
  letter-spacing: 0; text-shadow: 0 1px 0 #ffffffdc;
}
.title-text { min-width: 0; overflow-wrap: anywhere; }
.gpt-title { font-size: 18px; }
.title-icon,
.section-title-icon,
.inline-icon,
.section-badge,
.progress-leaf,
.chip-icon,
.vine-divider-image,
.corner,
.card-corner {
  display: block;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
}

.title-icon {
  width: 22px;
  height: 22px;
  flex: 0 0 22px;
  filter: drop-shadow(0 2px 4px rgba(31, 43, 59, 0.18));
}

.gpt-title .title-icon {
  width: 25px;
  height: 25px;
  flex-basis: 25px;
}

.settings-title .title-icon {
  width: 20px;
  height: 20px;
  flex-basis: 20px;
}
.gpt-header-right, .actions, .gpt-alerts {
  display: flex; align-items: center; gap: 6px; flex-shrink: 0;
}
.gpt-alerts {
  gap: 4px; white-space: nowrap; padding: 5px 8px; border-radius: 18px; font-size: 11px;
  color: #923b2c; border: 1px solid #b451352e; background: #f8eae0; font-weight: 650;
}
.gpt-alerts:hover { border-color: #af5c44; background: #fff1e5; }
.gpt-alerts .glyph { width: 13px; height: 13px; }
.alert-count { display: none; }
.icon-button, .settings-button {
  display: grid; place-items: center; flex: none; border-radius: 10px;
  border: 1px solid rgba(112, 103, 93, 0.35);
  background: linear-gradient(145deg, #fffaf1, #efe6d7eb);
  color: var(--rb-blue); box-shadow: 0 2px 7px #26303e18, var(--rb-inner);
  transition: transform .15s, border-color .15s;
}
.icon-button { width: 32px; height: 32px; }
.icon-button:hover, .settings-button:hover {
  border-color: #3f58749e; background: linear-gradient(145deg, #fffdf7, #e9edf1); transform: translateY(-1px);
}
.icon-button:active, .settings-button:active { transform: none; box-shadow: inset 0 2px 5px #263e5026; }
.icon-button[aria-disabled=true] { opacity: .62; cursor: wait; transform: none; }
.icon-button[aria-busy=true] .glyph { animation: spin 1.2s linear infinite; }
.meta,
.gpt-panel > .meta,
.model-meta {
  border-color: rgba(112, 103, 93, 0.2);
  background: rgba(255, 250, 241, 0.58);
}

.meta {
  padding: 8px 12px;
  font-size: 11px;
}

.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.inline-icon {
  width: 12px;
  height: 12px;
  flex: 0 0 12px;
}

.vine-divider {
  height: 16px;
  margin: 0 12px 2px;
  display: grid;
  place-items: center;
  overflow: hidden;
}

.panel .vine-divider {
  height: 12px;
  margin-inline: 10px;
}

.vine-divider-image {
  width: 100%;
  height: 100%;
  opacity: 0.68;
}
.meta, .model-meta {
  gap: 4px 8px; flex-wrap: wrap; font-size: 11.5px; line-height: 1.3; font-variant-numeric: tabular-nums;
  border-bottom: 1px solid #70675d2b; color: #675f55; padding: 8px 13px;
}
.model-meta { display: flex; }
.model-label { font-weight: 700; }
.model-value { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; flex: 1; text-align: right; }
.vine-divider { height: 13px; margin: 0 14px; }
.vine-divider-image { min-height: 0; max-height: 13px; width: 100%; }
.content, .settings-content {
  position: relative; overscroll-behavior: contain; min-height: 0; overflow-y: auto; overflow-x: hidden;
  scrollbar-width: thin; scrollbar-color: #3f58744f transparent;
}
.content {
  padding: 0 10px 12px; max-height: 505px; overflow-anchor: none;
  background: radial-gradient(ellipse at 50% 0%, #8fa8c422, transparent 42%);
}
.empty, .error, .layout-warning { color: #645e54; padding: 15px 8px; font-size: 12px; }
.error, .layout-warning {
  padding: 8px 10px; margin: 2px 0 6px; background: #fff3e6; border: 1px solid #e4c9ae;
  color: #934231; border-radius: 9px;
}
.meter-section {
  position: relative;
  margin-top: 8px;
  padding: 6px 9px;
  border: 1px solid rgba(112, 103, 93, 0.28);
  border-radius: 12px;
  background:
    linear-gradient(180deg, rgba(255, 253, 247, 0.92), rgba(247, 239, 225, 0.82)),
    radial-gradient(circle at 100% 0%, rgba(143, 168, 196, 0.16), transparent 32%);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.62), 0 7px 16px rgba(37, 45, 56, 0.08);
  overflow: hidden;
}

.meter-section::before {
  content: "";
  position: absolute;
  inset: 5px;
  border: 1px solid rgba(112, 103, 93, 0.12);
  border-radius: 8px;
  pointer-events: none;
  z-index: 0;
}
.card-corners {
  opacity: 0.34;
}

.card-corner {
  position: absolute;
  width: 18px;
  height: 18px;
  opacity: 0.48;
}

.card-corner-top-left {
  top: 3px;
  left: 3px;
}

.card-corner-bottom-right {
  display: none;
}
.meter-section:first-child { margin-top: 1px; }
.meter-section.pinned { border-color: #bd8f3d8c; }
.meter-section.pinned::before { border-color: #d3a34940; }
/* Adjacent individual limits share one double-rule paper border. */
.single:has(+ .single) {
  margin-bottom: 0; border-bottom-width: 0; border-radius: 12px 12px 0 0;
  background: #fffcf5;
}
.single:has(+ .single)::before { bottom: 0; border-bottom-width: 0; border-radius: 8px 8px 0 0; }
.single + .single {
  margin-top: 0; border-top-width: 0; border-radius: 0 0 12px 12px;
  box-shadow: inset 1px 0 #ffffffa6, inset -1px 0 #ffffffa6;
}
.single + .single::before { top: 0; border-top-width: 0; border-radius: 0 0 8px 8px; }
.single + .single:has(+ .single), .single + .single:has(+ .single)::before { border-radius: 0; }
.single + .single::after {
  content: ""; position: absolute; height: 1px; left: 13px; right: 13px; top: 0;
  background: linear-gradient(90deg, #70675d22, #70675d49, #70675d22);
}
.single + .single .card-corners { display: none; }
.group-head, .fold, .group-title, .meter-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.group-head { position: relative; gap: 2px; min-height: 34px; }
.fold { flex: 1; min-height: 32px; padding: 4px 3px; border-radius: 6px; font-weight: 700; }
.group-title, .meter-top { flex: 1; justify-content: space-between; gap: 5px 8px; }
.group-title { font-weight: 760; }
.pin {
  flex: none; width: 28px; height: 30px; display: grid; place-items: center; border-radius: 8px;
  color: #7a7063;
}
.pin .glyph { width: 15px; height: 15px; transition: transform .16s; stroke-width: 1.55; }
.pin:hover, .pin[aria-pressed=true] { color: #a36a16; }
.pin[aria-pressed=true] .glyph { fill: #dca739; }
.pin:hover .glyph { transform: scale(1.15); }
.fold:hover, .pin:hover, .toggle-option:hover, .subscription-toggle:hover { background-color: #8fa8c41c; }
.glyph-fold { color: #71665a; width: 14px; transition: transform .18s; }
.fold[aria-expanded=true] .glyph-fold { transform: rotate(180deg); }
.meter-top { align-items: baseline; }
.meter { position: relative; min-width: 0; border-radius: 8px; }
.group-body { padding: 0 5px; }
.group-body .meter { border-top: 1px solid #70675d2b; border-radius: 0; padding: 8px 0; }
.group-body .meter-top { padding-inline: 1px; }
.single .meter-detail { padding: 0 7px 6px; }
.single .meter-detail .bar { margin-top: 2px; }
.meter-label, .meter-value, .section-title-text, .summary { min-width: 0; overflow-wrap: anywhere; }
.meter-label { flex: 1 1 auto; font-weight: 680; line-height: 1.45; }
.meter-value, .summary {
  text-align: right; color: var(--rb-blue); font-weight: 760; font-variant-numeric: tabular-nums;
  max-width: 100%; flex: none; border-radius: 3px;
}
.plan-section .meter-value { font-size: 16px; }
.credit-row, .subscription-row .meter-top, .folded .group-title { flex-wrap: wrap; gap: 3px 6px; }
.credit-row .meter-value, .subscription-row .meter-value { text-align: left; }
.meter-top-detail { flex-direction: column; align-items: flex-start; gap: 2px; }
.meter-top-detail .meter-value { text-align: left; font-size: 12px; font-weight: 600; }
.reading-flag {
  display: inline-flex; align-items: center; border-radius: 5px; padding: 1px 5px; margin-left: 5px;
  color: #993b2b; background: #f8e6dc; font-size: 10.5px; font-weight: 650; white-space: nowrap;
}
.previous-value { color: #735123; background: #f1e6cf; }
.plan-summary { display: flex; flex-wrap: wrap; gap: 3px 12px; font-variant-numeric: tabular-nums; font-size: 12px; }
.plan-note { margin: 2px 0 6px; color: var(--rb-ink-soft); font-size: 11.5px; line-height: 1.5; }
.meter-bottom {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px;
  margin-top: 6px; color: #6e6356; line-height: 1.45; font-size: 11.5px;
}
.bar, .bar-fill { border-radius: 999px; }
.bar-fill { height: 100%; transition: width .3s ease-out; }
.progress-leaf { transition: left .3s ease-out; }
.bar {
  position: relative;
  height: 8px;
  margin-top: 8px;
  overflow: visible;
  border: 1px solid rgba(112, 103, 93, 0.2);
  background: linear-gradient(180deg, #e9dfd0, #f6eee2);
  box-shadow: inset 0 1px 2px rgba(54, 72, 94, 0.12);
}

.bar-fill {
  position: relative;
  background: linear-gradient(90deg, var(--rb-blue), var(--rb-blue-soft));
  box-shadow: 0 0 8px rgba(63, 88, 116, 0.24);
}

.bar-fill.remaining-fill {
  background: linear-gradient(90deg, var(--rb-blue-soft), var(--rb-mustard));
}

.bar-fill::after {
  content: none;
}

.progress-leaf {
  position: absolute;
  top: 50%;
  left: clamp(7px, var(--meter-progress), calc(100% - 7px));
  width: 14px;
  height: 14px;
  transform: translate(-50%, -50%);
  filter: drop-shadow(0 1px 2px rgba(31, 43, 59, 0.28));
  pointer-events: none;
}

.badge { padding: 1px 5px; border-radius: 99px; font-size: 11px; color: #46586b; background: #e6e6dc99; }
.badge::before { content: "•"; padding-right: 4px; color: var(--rb-blue-soft); }
.reset-time { font-variant-numeric: tabular-nums; }

.grok-stack-fill {
  display: flex;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: inherit;
}

.grok-stack-segment {
  display: block;
  height: 100%;
}

.grok-contribution-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 10px;
  margin-top: 8px;
  color: var(--rb-brown);
  font-size: 11px;
}

.grok-contribution {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.grok-contribution-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  box-shadow: 0 0 0 1px color-mix(in srgb, Canvas 35%, transparent);
}

.grok-contribution-value {
  color: var(--rb-ink);
  font-weight: 700;
}

.grok-stack-segment { transition: width .3s; }
.subscription-toggle {
  display: flex; width: 100%; justify-content: space-between; align-items: center; border-radius: 6px;
  padding: 5px 2px; color: var(--rb-ink-soft); font-size: 12px;
}
.workspace-count, .workspace-info { display: flex; align-items: center; gap: 7px; font-size: 12px; }
.workspace-count { order: 1; color: var(--rb-blue); font-weight: 650; }
.workspace-count::after {
  content: ""; width: 6px; height: 6px; margin: 0 3px 3px 0;
  border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg);
}
.subscription-toggle[aria-expanded="true"] .workspace-count::after { transform: rotate(225deg); margin-bottom: -3px; }
.workspace-info { margin-bottom: 4px; color: var(--rb-ink-soft); }
.workspace-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.workspace-current {
  flex: none; color: var(--rb-blue); font-size: 11px; font-weight: 650; padding: 1px 6px;
  border-radius: 10px; background: rgba(143, 168, 196, .18);
}

.settings-popover { position: fixed; z-index: 2; width: min(342px, calc(100vw - 16px)); }
.settings-header { padding: 10px 14px; border-bottom: 1px solid #70675d31; }
.settings-content { padding: 5px 15px 12px; }
.settings-line { min-height: 42px; width: 100%; padding: 4px; }
.settings-label { font-weight: 660; font-size: 13px; }
.settings-input {
  min-width: 0; max-width: 70%; height: 32px; padding: 0 8px;
  border: 1px solid #c7bcad; border-radius: 8px; background: #fffbf3; font-size: 12px;
}
.layout-box {
  border-radius: 12px; margin: 9px 0; padding: 13px; border: 1px solid #daccb8;
  background: linear-gradient(155deg,#fffdf8,#f4ead9); box-shadow: var(--rb-inner);
}
.layout-heading { font-size: 14px; }
.layout-heading .glyph { fill: #dba73e; color: #a56b13; }
.settings-help { margin: 5px 0; color: var(--rb-brown); font-size: 12px; line-height: 1.5; }
.layout-count { margin-top: 12px; font-weight: 660; color: var(--rb-blue-soft); }
.settings-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.settings-button, .text-button { padding: 5px 8px; font-size: 12px; font-weight: 640; border-radius: 7px; }
.text-button { color: #805119; }
.text-button:hover { text-decoration: underline; }
.toggle-option { border-radius: 6px; }
.toggle-track {
  position: relative; border-radius: 15px; height: 20px; width: 35px;
  box-shadow: inset 0 1px 2px #0002; background: #b3aba0; transition: background-color .18s;
}
.toggle-track::before {
  content: ""; position: absolute; top: 3px; left: 3px;
  width: 14px; height: 14px; border-radius: 50%; background: #fffaf2;
  box-shadow: 0 1px 3px #0003; transition: transform .18s;
}
[aria-checked=true] .toggle-track { background: var(--rb-blue); }
[aria-checked=true] .toggle-track::before { transform: translateX(15px); background: #f2d894; }

@media (max-width: 400px) {
  .gpt-title, .title { font-size: 15px; }
  .gpt-title .title-icon, .title-icon { width: 19px; height: 19px; flex-basis: 19px; }
  .header { padding: 8px 9px; }
  .gpt-header-right, .actions { gap: 4px; }
  .gpt-alerts { padding: 5px 6px; }
  .alert-label { display: none; }
  .alert-count { display: inline; }
  .meta { font-size: 11px; padding: 7px 9px; }
  .meter-section { padding-inline: 7px; }
  .meter-top { flex-wrap: wrap; gap: 2px 5px; }
  .meter-top:not(.meter-top-detail) .meter-label { flex: 1 1 68px; }
  .plan-section .meter-value { font-size: 14px; }
  .content { padding-inline: 7px; }
  .badge, .meter-bottom { font-size: 11px; }
}
@media (max-height: 430px) {
  .header { padding-block: 5px; min-height: 42px; }
  .meta { padding-block: 4px; }
  .vine-divider { display: none; }
  .panel, .gpt-panel { padding-bottom: 8px; }
  .panel::after, .gpt-panel::after { height: 8px; }
  .settings-header { padding-block: 6px; }
}
@media (max-height: 230px) {
  .meta, .model-meta { display: none; }
}
@keyframes open-sheet { from { opacity: .6; transform: scale(.98); } to { opacity: 1; transform: none; } }
@keyframes appear { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
@keyframes pulse { to { opacity: .4; } }
@keyframes spin { to { transform: rotate(360deg); } }
.motion-off *, .motion-off *::before, .motion-off *::after { animation: none !important; transition: none !important; }
.motion-off button:hover, .motion-off .pin:hover .glyph { transform: none; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  button:hover { transform: none !important; }
}
`;

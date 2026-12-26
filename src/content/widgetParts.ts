import type { PlatformId } from "../platforms/types";

type ChihiroAssetName =
  | "capsule-mascot.png"
  | "motion-hat.png"
  | "motion-wave.png"
  | "motion-read.png"
  | "clover-medallion.png"
  | "corner-bottom-left.png"
  | "corner-bottom-right.png"
  | "corner-top-left.png"
  | "corner-top-right.png"
  | "divider-vine.png"
  | "gem-square.png"
  | "leaf-emblem.png"
  | "leaf-small.png"
  | "shield.png";

export function assetUrl(name: ChihiroAssetName): string {
  const path = `assets/little-chihiro/${name}`;
  if (typeof chrome !== "undefined" && chrome.runtime?.getURL) {
    return chrome.runtime.getURL(path);
  }
  return path;
}

export function decorativeAsset(name: ChihiroAssetName, className: string): HTMLImageElement {
  const image = document.createElement("img");
  image.className = className;
  image.src = assetUrl(name);
  image.alt = "";
  image.decoding = "async";
  image.draggable = false;
  image.setAttribute("aria-hidden", "true");
  return image;
}

export function titleNode(
  className: string,
  label: string,
  assetName: ChihiroAssetName
): HTMLElement {
  const title = el("div", className);
  title.append(
    decorativeAsset(assetName, "title-icon"),
    textEl("span", "title-text", label)
  );
  return title;
}

export function panelCorners(className: string): HTMLElement {
  const frame = el("div", className);
  frame.append(
    decorativeAsset("corner-top-left.png", "corner corner-top-left"),
    decorativeAsset("corner-top-right.png", "corner corner-top-right"),
    decorativeAsset("corner-bottom-left.png", "corner corner-bottom-left"),
    decorativeAsset("corner-bottom-right.png", "corner corner-bottom-right")
  );
  frame.setAttribute("aria-hidden", "true");
  return frame;
}

export function cardCorners(): HTMLElement {
  const frame = el("div", "card-corners");
  frame.append(
    decorativeAsset("corner-top-left.png", "card-corner card-corner-top-left"),
    decorativeAsset("corner-bottom-right.png", "card-corner card-corner-bottom-right")
  );
  frame.setAttribute("aria-hidden", "true");
  return frame;
}

export function vineDivider(): HTMLElement {
  const divider = el("div", "vine-divider");
  divider.append(decorativeAsset("divider-vine.png", "vine-divider-image"));
  divider.setAttribute("aria-hidden", "true");
  return divider;
}

export function platformTitleAsset(platform: PlatformId): ChihiroAssetName {
  if (platform === "chatgpt") {
    return "clover-medallion.png";
  }
  if (platform === "claude") {
    return "leaf-emblem.png";
  }
  if (platform === "kimi") {
    return "leaf-emblem.png";
  }
  if (platform === "gemini") {
    return "gem-square.png";
  }
  if (platform === "perplexity") {
    return "gem-square.png";
  }
  return "leaf-small.png";
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tagName: K,
  className: string
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  return element;
}

export function textEl<K extends keyof HTMLElementTagNameMap>(
  tagName: K,
  className: string,
  text: string
): HTMLElementTagNameMap[K] {
  const element = el(tagName, className);
  element.textContent = text;
  return element;
}

export function node<K extends keyof HTMLElementTagNameMap>(
  tagName: K,
  className: string,
  children: Node[]
): HTMLElementTagNameMap[K] {
  const element = el(tagName, className);
  element.append(...children);
  return element;
}

const paths = {
  pin: "M12 2.8 14.9 9 21.8 9.9 16.8 14.6 18 21.3 12 18 6 21.3 7.2 14.6 2.2 9.9 9.1 9Z",
  fold: "M5.5 9 12 15.5 18.5 9",
  refresh: "M19.5 10A7.8 7.8 0 1 0 18 17M19.5 4.2V10H14",
  close: "M6 6 18 18M18 6 6 18",
  settings: "M9.8 3 9 5.5 6.8 6.8 4.4 6.3 2.4 9.7 4.1 11.5V13L2.5 14.7 4.5 18 6.9 17.6 9.2 19 10 21H14L14.9 18.9 17 17.6 19.5 18 21.5 14.6 19.9 12.9V11.1L21.5 9.5 19.5 6.1 17 6.7 15 5.5 14.1 3ZM15.2 12A3.2 3.2 0 1 1 8.8 12 3.2 3.2 0 0 1 15.2 12",
  alert: "M12 7.7v5.2M12 16.4v.2M21.5 12A9.5 9.5 0 1 1 2.5 12 9.5 9.5 0 0 1 21.5 12"
};

export function icon(name: keyof typeof paths): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "glyph glyph-" + name);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI!, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}

export function actionButton(action: string, label: string, className: string, group?: string): HTMLButtonElement {
  const button = el("button", className);
  button.type = "button";
  button.dataset.action = action;
  button.dataset.nodeKey = "action:" + action;
  if (group) button.dataset.group = group;
  button.setAttribute("aria-label", label);
  button.title = label;
  return button;
}

import type { PlatformId } from "../platforms/types";

export type PanelLayout = {
  version: 1;
  pinned: string[];
  collapsed: string[];
  hover: boolean;
  motion: boolean;
};

export type LayoutStore = {
  read(key: string): Promise<unknown>;
  write(key: string, layout: PanelLayout): Promise<void>;
  listen?(receive: (key: string, value: unknown) => void): () => void;
};

const PREFIX = "aiUsage:layout:v1:";

export function layoutKey(platform: PlatformId, scope?: string): string | null {
  if (platform === "chatgpt") return scope?.trim() ? PREFIX + platform + ":" + scope : null;
  return PREFIX + platform;
}

export function defaultLayout(): PanelLayout {
  return { version: 1, pinned: [], collapsed: [], hover: true, motion: true };
}

function validList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string =>
    typeof id === "string" && id.length > 0 && id.length <= 200 && !/\s/.test(id)))].slice(0, 256);
}

export function parseLayout(value: unknown): PanelLayout {
  if (!value || typeof value !== "object" || !("version" in value) || value.version !== 1) return defaultLayout();
  const data = value as Partial<PanelLayout>;
  return {
    version: 1, pinned: validList(data.pinned), collapsed: validList(data.collapsed),
    hover: data.hover !== false, motion: data.motion !== false
  };
}

export const extensionLayoutStore: LayoutStore = {
  async read(key) {
    return (await chrome.storage.local.get(key))[key];
  },
  async write(key, layout) {
    await chrome.storage.local.set({ [key]: layout });
  },
  listen(receive) {
    const changed = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      for (const [key, change] of Object.entries(items)) {
        if (key.startsWith(PREFIX)) receive(key, change.newValue);
      }
    };
    chrome.storage.onChanged.addListener(changed);
    return () => chrome.storage.onChanged.removeListener(changed);
  }
};

export function memoryLayoutStore(): LayoutStore {
  const data = new Map<string, PanelLayout>();
  return {
    async read(key) { return data.get(key); },
    async write(key, layout) { data.set(key, layout); }
  };
}

type Edit = (current: PanelLayout) => PanelLayout;
type Entry = {
  value: PanelLayout;
  status: "reading" | "unread" | "ready";
  pending: Edit[];
  saving?: Promise<void>;
  failed: boolean;
};

// A pending read or write belongs to the original entry even when the user
// visits a different workspace before the storage callback arrives.
export class PanelLayouts {
  private entries = new Map<string, Entry>();
  private current?: Entry;
  private unsubscribe?: () => void;

  constructor(private readonly store: LayoutStore | undefined, private readonly update: () => void) {
    this.unsubscribe = store?.listen?.((key, value) => {
      const entry = this.entries.get(key);
      if (!entry || entry.saving || (entry.failed && entry.status === "ready")) return;
      this.hydrate(key, entry, value);
    });
  }

  get value(): PanelLayout { return this.current?.value ?? defaultLayout(); }
  get failed(): boolean { return !!this.current?.failed; }
  private key: string | null = null;
  get temporary(): boolean { return this.key === null; }

  select(key: string | null): void {
    if (this.current && key === this.key) return;
    this.key = key;
    const cached = key ? this.entries.get(key) : undefined;
    const entry: Entry = cached ?? { value: defaultLayout(), status: "ready", pending: [], failed: false };
    this.current = entry;
    if (!key || cached) return;
    this.entries.set(key, entry);
    this.read(key, entry);
  }

  private read(key: string, entry: Entry): void {
    if (!this.store) return;
    entry.status = "reading";
    void this.store.read(key).then(
      (value) => { if (entry.status === "reading") this.hydrate(key, entry, value); },
      () => {
        if (entry.status !== "reading") return;
        // Keep early edits separate until we can merge them with the saved layout.
        entry.status = "unread";
        entry.failed = true;
        if (this.current === entry) this.update();
      }
    );
  }

  retry(): void {
    const entry = this.current;
    if (!entry?.failed || !this.key) return;
    if (entry.status === "unread") this.read(this.key, entry);
    else if (entry.status === "ready") this.save(this.key, entry);
  }

  private hydrate(key: string, entry: Entry, value: unknown): void {
    entry.status = "ready";
    entry.failed = false;
    const edits = entry.pending.splice(0);
    entry.value = edits.reduce((layout, edit) => edit(layout), parseLayout(value));
    if (edits.length) this.save(key, entry);
    if (this.current === entry) this.update();
  }

  edit(change: Edit): void {
    const entry = this.current;
    if (!entry) return;
    entry.value = change(entry.value);
    if (entry.status !== "ready") entry.pending.push(change);
    else if (this.key) this.save(this.key, entry);
    this.update();
  }

  private save(key: string, entry: Entry): void {
    const store = this.store;
    if (!store || entry.saving) return;
    const writing = entry.value;
    entry.saving = store.write(key, writing).then(
      () => { entry.failed = false; },
      () => { entry.failed = true; }
    ).finally(() => {
      entry.saving = undefined;
      if (entry.value !== writing) this.save(key, entry);
      if (this.current === entry) this.update();
    });
  }

  destroy(): void {
    this.unsubscribe?.();
    this.current = undefined;
    this.entries.clear();
  }
}

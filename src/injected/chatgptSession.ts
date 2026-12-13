import { asRecord, getRecord, getString } from "../utils/safeJson";

type Session = { token: string; user?: string; account?: string; scopeKey?: string; expires: number };

function sessionAccount(json: unknown): string | undefined {
  const root = asRecord(json);
  const account = root && getRecord(root, "account");
  return account ? getString(account, "id")?.trim() || undefined : undefined;
}

// Authentication material never leaves the main world or enters storage/messages.
export class ChatGptSession {
  private cached?: Session;
  private flight?: Promise<Session>;
  private account?: string;
  private lastSessionAccount?: string;
  private user?: string;
  private epoch = 0;

  constructor(private fetcher: typeof fetch, private changed: () => void, private now = Date.now) {}

  observeAccount(value: string | null): void {
    if (value === null) return;
    const account = value.trim();
    if (account === this.account) return;
    this.account = account;
    this.invalidate();
    this.changed();
  }

  invalidate(): void { this.epoch++; this.cached = undefined; this.flight = undefined; }

  async observeSession(json: unknown): Promise<void> {
    const root = asRecord(json);
    const user = root ? getRecord(root, "user") : null;
    const id = user ? getString(user, "id") ?? undefined : undefined;
    const next = sessionAccount(json);
    const switched = id && this.user && id !== this.user;
    if (id) this.user = id;
    if (switched || (next && next !== this.account)) {
      this.account = next;
      this.lastSessionAccount = next;
      this.invalidate();
      this.changed();
    }
  }

  scope(): string | undefined { return this.cached?.scopeKey; }

  read(): Promise<Session> {
    if (this.cached && this.cached.expires > this.now()) return Promise.resolve(this.cached);
    if (this.flight) return this.flight;
    const epoch = this.epoch;
    const flight = (async (): Promise<Session> => {
      const response = await this.fetcher("https://chatgpt.com/api/auth/session", { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(10_000) });
      const root = response.ok ? asRecord(await response.json()) : null;
      const token = root ? getString(root, "accessToken") ?? getString(root, "access_token") : null;
      if (!token) throw new Error("ChatGPT session unavailable");
      const userRecord = root ? getRecord(root, "user") : null;
      const user = userRecord ? getString(userRecord, "id") ?? undefined : undefined;
      if (epoch !== this.epoch) throw new Error("Account context changed");
      const next = sessionAccount(root);
      // An explicit page header can be newer than the session during a switch.
      if ((user && this.user && user !== this.user) ||
          (next && this.lastSessionAccount && this.lastSessionAccount !== next && next !== this.account)) {
        this.user = user;
        this.account = next;
        this.lastSessionAccount = next;
        this.invalidate();
        this.changed();
        throw new Error("Account context changed");
      }
      this.user = user;
      if (next) this.lastSessionAccount = next;
      this.account ??= next;
      const account = this.account;
      const scopeKey = user && account !== undefined ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${user}|${account || "personal"}`))))
        .map((byte) => byte.toString(16).padStart(2, "0")).join("") : undefined;
      if (epoch !== this.epoch) throw new Error("Account context changed");
      const result = { token, user, account, scopeKey, expires: this.now() + 60_000 };
      this.cached = result;
      return result;
    })();
    this.flight = flight;
    void flight.finally(() => { if (this.flight === flight) this.flight = undefined; }).catch(() => undefined);
    return flight;
  }
}

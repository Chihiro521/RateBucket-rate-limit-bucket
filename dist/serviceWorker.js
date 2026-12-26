(function() {
  "use strict";
  async function migrateRetiredFeatures(storage) {
    const migrations = [
      { key: "aiUsage:migration:quota-v2", removedKeys: [
        "aiUsage:ipRisk:settings",
        "aiUsage:ipRisk:state",
        "aiUsage:chatgpt:snapshot",
        "aiUsage:chatgpt:lastRefreshAt",
        "aiUsage:chatgpt:backoffUntil",
        "aiUsage:chatgpt:failureCount"
      ] },
      { key: "aiUsage:migration:retire-account-status-v1", removedKeys: [
        "aiUsage:chatgpt:sentinelState",
        "aiUsage:chatgpt:sentinelObservations"
      ] }
    ];
    for (const { key, removedKeys } of migrations) {
      if ((await storage.get(key))[key]) continue;
      await storage.remove(removedKeys);
      await storage.set({ [key]: true });
    }
  }
  const COMPANION_KEY = "aiUsage:companion:v1";
  const COMPANION_MESSAGE = "AI_USAGE_COMPANION";
  const milestones = [
    { id: "five", points: 3 },
    { id: "hide", points: 8 },
    { id: "letter", points: 16 },
    { id: "pet", points: 30 },
    { id: "hug", points: 50 }
  ];
  const isActivity = (v) => v === "quiet" || v === "normal" || v === "lively";
  const count = (n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : 0;
  const record = (v) => !!v && typeof v === "object";
  const validStep = (v) => record(v) && typeof v.id === "string" && /^[a-z0-9-]{1,64}$/.test(v.id) && (v.level === "ok" || v.level === "low" || v.level === "empty") && count(v.at) > 0 && count(v.previousAt) > 0 && Number(v.previousAt) <= Number(v.at);
  function isCompanionCommand(v) {
    if (!record(v)) return false;
    switch (v.type) {
      case "read":
      case "chat":
        return true;
      case "earn":
        return v.event === "open" || v.event === "touch";
      case "activity":
        return isActivity(v.value);
      case "motion":
      case "speech":
        return typeof v.value === "boolean";
      case "quota":
        return Array.isArray(v.changes) && v.changes.length <= 64 && v.changes.every(validStep);
      default:
        return false;
    }
  }
  function localDay(now) {
    const d = new Date(now);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  }
  function companionState(value) {
    const v = record(value) ? value : {};
    const points = count(v.points);
    const saved = Array.isArray(v.unlocked) ? v.unlocked : [];
    return {
      revision: count(v.revision),
      activity: isActivity(v.activity) ? v.activity : "lively",
      motion: v.motion !== false,
      speech: v.speech !== false,
      points,
      days: count(v.days),
      day: typeof v.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.day) ? v.day : "",
      open: v.open === true,
      touch: v.touch === true,
      lastChat: count(v.lastChat),
      unlocked: milestones.filter((m) => m.points <= points || saved.includes(m.id)).map((m) => m.id)
    };
  }
  function chatInterval(activity) {
    return activity === "quiet" ? Infinity : (activity === "normal" ? 30 : 10) * 6e4;
  }
  function companionQueue(read, save, clock = Date.now) {
    let tail = Promise.resolve();
    async function handle(cmd, now) {
      const value = await read();
      const state = companionState(value);
      const result = { state };
      const receipts = [];
      if (record(value) && Array.isArray(value.receipts)) {
        for (const entry of value.receipts.slice(-128)) {
          if (!record(entry) || !validStep({ ...entry, previousAt: entry.at })) continue;
          if (count(entry.at) > now - 864e5) {
            receipts.push({ id: String(entry.id), at: count(entry.at), level: entry.level });
          }
        }
      }
      switch (cmd.type) {
        case "read":
          return result;
        case "motion":
        case "speech":
        case "activity":
          if (state[cmd.type] === cmd.value) return result;
          if (cmd.type === "activity") state.activity = cmd.value;
          else state[cmd.type] = cmd.value;
          break;
        case "earn": {
          const day = localDay(now);
          if (day < state.day || day === state.day && state[cmd.event]) return result;
          if (day !== state.day) {
            state.day = day;
            state.days++;
            state.open = state.touch = false;
          }
          state[cmd.event] = true;
          state.points++;
          result.granted = true;
          const unlock = milestones.find((m) => m.points === state.points && !state.unlocked.includes(m.id));
          if (unlock) {
            result.unlock = unlock.id;
            state.unlocked.push(unlock.id);
          }
          break;
        }
        case "chat":
          if (!state.speech || now - state.lastChat < chatInterval(state.activity)) return result;
          state.lastChat = now;
          result.granted = true;
          break;
        case "quota": {
          result.accepted = [];
          for (const change of cmd.changes) {
            const { id, at, previousAt, level } = change;
            if (at > now + 6e4 || at < now - 864e5) continue;
            const last = receipts.findIndex((r) => r.id === id);
            if (last >= 0) {
              const r = receipts[last];
              if (r.at >= at || r.level === level && previousAt <= r.at) continue;
              receipts.splice(last, 1);
            }
            receipts.push({ id, at, level });
            result.accepted.push(id);
          }
          if (!result.accepted.length) return result;
          break;
        }
      }
      state.revision++;
      await save({ ...state, receipts: receipts.slice(-128) });
      return result;
    }
    return (command) => {
      const now = clock();
      const result = tail.then(() => handle(command, now));
      tail = result.then(() => void 0, () => void 0);
      return result;
    };
  }
  const PERPLEXITY_URL_PATTERN = /^https:\/\/(?:www\.)?perplexity\.ai\//;
  const PERPLEXITY_MATCHES = [
    "https://perplexity.ai/*",
    "https://www.perplexity.ai/*"
  ];
  const PERPLEXITY_DYNAMIC_SCRIPT_IDS = [
    "ratebucket-perplexity-main-world-bridge",
    "ratebucket-perplexity-content"
  ];
  const PERPLEXITY_INJECTION_COOLDOWN_MS = 3e3;
  const PERPLEXITY_INJECTION_RETRY_DELAYS_MS = [1500, 5e3];
  const PERPLEXITY_INJECTION_DEBUG_KEY = "aiUsage:perplexity:injectionDebug";
  const perplexityInjectionAttempts = /* @__PURE__ */ new Map();
  let perplexitySetupQueue = Promise.resolve();
  const handleCompanion = companionQueue(
    async () => (await chrome.storage.local.get(COMPANION_KEY))[COMPANION_KEY],
    async (next) => {
      await chrome.storage.local.set({ [COMPANION_KEY]: next });
    }
  );
  queuePerplexityCometFallback("serviceWorkerStart");
  chrome.runtime.onInstalled.addListener(() => {
    queuePerplexityCometFallback("runtimeInstalled");
  });
  chrome.runtime.onStartup.addListener(() => {
    queuePerplexityCometFallback("runtimeStartup");
  });
  chrome.action.onClicked.addListener((tab) => {
    void injectPerplexityTabFromAction(tab);
  });
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const url = changeInfo.url ?? tab.url;
    if (!url || !PERPLEXITY_URL_PATTERN.test(url)) {
      return;
    }
    if (changeInfo.status !== "complete" && changeInfo.url === void 0) {
      return;
    }
    schedulePerplexityContentFallback(tabId, url, "tabUpdated");
  });
  chrome.tabs.onActivated.addListener((activeInfo) => {
    void injectActivePerplexityTab(activeInfo.tabId, "tabActivated");
  });
  chrome.runtime.onMessage.addListener(
    (message, sender, sendResponse) => {
      if (message?.type === COMPANION_MESSAGE) {
        if (sender.id !== chrome.runtime.id || !sender.tab || !isCompanionCommand(message.command)) {
          sendResponse({ ok: false });
          return false;
        }
        void handleCompanion(message.command).then(
          (result) => sendResponse({ ok: true, result }),
          () => sendResponse({ ok: false })
        );
        return true;
      }
      if (message?.type !== "AI_USAGE_INJECT_MAIN_WORLD") {
        return false;
      }
      const tabId = sender.tab?.id;
      if (typeof tabId !== "number") {
        sendResponse({ ok: false, error: "Missing sender tab id" });
        return false;
      }
      const target = {
        tabId,
        ...typeof sender.frameId === "number" ? { frameIds: [sender.frameId] } : {}
      };
      chrome.scripting.executeScript({
        target,
        files: ["mainWorldBridge.js"],
        world: "MAIN"
      }).then(() => sendResponse({ ok: true })).catch((error) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "Injection failed"
        });
      });
      return true;
    }
  );
  async function injectPerplexityContentFallback(tabId, url, reason, force = false) {
    const now = Date.now();
    const previous = perplexityInjectionAttempts.get(tabId);
    const key = normalizedPerplexityInjectionKey(url);
    if (!force && previous?.key === key && now - previous.attemptedAt < PERPLEXITY_INJECTION_COOLDOWN_MS) {
      return;
    }
    perplexityInjectionAttempts.set(tabId, { key, attemptedAt: now });
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"],
        injectImmediately: true
      });
      await rememberPerplexityInjectionDebug({
        ok: true,
        reason,
        tabId,
        url: key
      });
    } catch (error) {
      await rememberPerplexityInjectionDebug({
        ok: false,
        reason,
        tabId,
        url: key,
        error: error instanceof Error ? error.message : "Perplexity injection failed"
      });
      return;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        files: ["content.js"],
        injectImmediately: true
      });
    } catch {
    }
  }
  async function setupPerplexityCometFallback(reason) {
    await registerPerplexityDynamicContentScripts(reason);
    await injectOpenPerplexityTabs(reason);
  }
  function queuePerplexityCometFallback(reason) {
    perplexitySetupQueue = perplexitySetupQueue.then(() => setupPerplexityCometFallback(reason)).catch(
      (error) => rememberPerplexityInjectionDebug({
        ok: false,
        reason: `${reason}:setup`,
        error: error instanceof Error ? error.message : "Perplexity fallback setup failed"
      })
    );
  }
  async function registerPerplexityDynamicContentScripts(reason) {
    try {
      await chrome.scripting.unregisterContentScripts({
        ids: [...PERPLEXITY_DYNAMIC_SCRIPT_IDS]
      });
    } catch {
    }
    try {
      await chrome.scripting.registerContentScripts([
        {
          id: PERPLEXITY_DYNAMIC_SCRIPT_IDS[0],
          matches: [...PERPLEXITY_MATCHES],
          js: ["mainWorldBridge.js"],
          runAt: "document_start",
          allFrames: true,
          matchOriginAsFallback: true,
          persistAcrossSessions: true,
          world: "MAIN"
        },
        {
          id: PERPLEXITY_DYNAMIC_SCRIPT_IDS[1],
          matches: [...PERPLEXITY_MATCHES],
          js: ["content.js"],
          runAt: "document_start",
          allFrames: true,
          matchOriginAsFallback: true,
          persistAcrossSessions: true
        }
      ]);
      await rememberPerplexityInjectionDebug({
        ok: true,
        reason: `${reason}:registerContentScripts`
      });
    } catch (error) {
      await rememberPerplexityInjectionDebug({
        ok: false,
        reason: `${reason}:registerContentScripts`,
        error: error instanceof Error ? error.message : "Perplexity dynamic content script registration failed"
      });
    }
  }
  async function injectOpenPerplexityTabs(reason) {
    try {
      const tabs = await chrome.tabs.query({ url: [...PERPLEXITY_MATCHES] });
      await Promise.all(
        tabs.map((tab) => {
          if (typeof tab.id !== "number" || !tab.url) {
            return Promise.resolve();
          }
          schedulePerplexityContentFallback(tab.id, tab.url, `${reason}:openTab`);
          return Promise.resolve();
        })
      );
    } catch (error) {
      await rememberPerplexityInjectionDebug({
        ok: false,
        reason: `${reason}:queryOpenTabs`,
        error: error instanceof Error ? error.message : "Perplexity tab query failed"
      });
    }
  }
  async function injectActivePerplexityTab(tabId, reason) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (!tab.url || !PERPLEXITY_URL_PATTERN.test(tab.url)) {
        return;
      }
      schedulePerplexityContentFallback(tabId, tab.url, reason);
    } catch (error) {
      await rememberPerplexityInjectionDebug({
        ok: false,
        reason,
        tabId,
        error: error instanceof Error ? error.message : "Perplexity active tab lookup failed"
      });
    }
  }
  async function injectPerplexityTabFromAction(tab) {
    if (typeof tab.id !== "number") {
      await rememberPerplexityInjectionDebug({
        ok: false,
        reason: "actionClicked",
        error: "Missing active tab id"
      });
      return;
    }
    if (!tab.url || !PERPLEXITY_URL_PATTERN.test(tab.url)) {
      await rememberPerplexityInjectionDebug({
        ok: false,
        reason: "actionClicked",
        tabId: tab.id,
        url: tab.url,
        error: "Active tab is not a Perplexity page"
      });
      return;
    }
    schedulePerplexityContentFallback(tab.id, tab.url, "actionClicked");
  }
  function schedulePerplexityContentFallback(tabId, url, reason) {
    void injectPerplexityContentFallback(tabId, url, reason);
    for (const delay of PERPLEXITY_INJECTION_RETRY_DELAYS_MS) {
      setTimeout(() => {
        void injectPerplexityContentFallback(
          tabId,
          url,
          `${reason}:retry:${delay}`,
          true
        );
      }, delay);
    }
  }
  async function rememberPerplexityInjectionDebug(args) {
    try {
      await chrome.storage.local.set({
        [PERPLEXITY_INJECTION_DEBUG_KEY]: {
          ...args,
          updatedAt: Date.now()
        }
      });
    } catch {
    }
  }
  function normalizedPerplexityInjectionKey(rawUrl) {
    try {
      const url = new URL(rawUrl);
      return `${url.origin}${url.pathname}`;
    } catch {
      return rawUrl;
    }
  }
  void migrateRetiredFeatures(chrome.storage.local).catch(() => void 0);
})();

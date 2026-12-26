import { ChatGptUsageController } from "./chatgptUsageController";
import { BridgeClient } from "./bridgeClient";
import {
  startVisibleUsagePolling,
  sameUsageValues
} from "./usagePolling";
import { getEstimateSnapshot, installSendEstimator } from "./estimator";
import { UsageWidget } from "./widget";
import { extensionLayoutStore } from "../storage/panelLayout";
import { extensionCompanionStore } from "../storage/companion";
import { detectPlatform } from "../platforms/detect";
import { fetchPlatformUsage } from "../platforms";
import { normalizeInterceptedUsage } from "../platforms/intercepted";
import { mergeUsageSnapshots } from "../platforms/merge";
import { mergeMuseUsageSnapshots } from "../platforms/muse";
import type { PlatformId, UsageSnapshot } from "../platforms/types";
import {
  CACHE_TTL_MS,
  FAILED_BACKOFF_STEPS_MS,
  MIN_REFRESH_INTERVAL_MS,
  getBackoffUntil,
  getCachedSnapshot,
  getFailureCount,
  getLastRefreshAt,
  clearCachedSnapshot,
  setBackoffUntil,
  setCachedSnapshot,
  setFailureCount,
  setLastRefreshAt
} from "../storage/cache";
import {
  LANGUAGE_SETTINGS_KEY,
  getLanguageMode,
  languageModeFromStorageValue,
  saveLanguageMode
} from "../storage/language";
import type { LanguageMode } from "../utils/i18n";
import { debugLog } from "../utils/logger";

declare global {
  interface Window {
    __AI_USAGE_FLOATING_MONITOR_CONTENT__?: boolean;
  }
}

const platform = detectPlatform(window.location);
const MUSE_POLL_CHECK_MS = 5_000;
const MUSE_NETWORK_BACKOFF_STEPS_MS = [5_000, 15_000, 60_000] as const;

if (
  platform &&
  shouldStartOnThisFrame(platform) &&
  !window.__AI_USAGE_FLOATING_MONITOR_CONTENT__
) {
  window.__AI_USAGE_FLOATING_MONITOR_CONTENT__ = true;
  if (window.top === window) void start(platform);
  else {
    // Cross-origin shell frames can still be 0 × 0 at document_start.
    const startWhenSized = () => {
      if (window.innerWidth < 640 || window.innerHeight < 480) return;
      window.removeEventListener("resize", startWhenSized);
      void start(platform);
    };
    window.addEventListener("resize", startWhenSized);
    startWhenSized();
  }
}

function shouldStartOnThisFrame(platformId: PlatformId): boolean {
  if (window.top === window) {
    return true;
  }
  if (platformId !== "perplexity") {
    return false;
  }
  // The full-size Perplexity view in an external browser shell needs its
  // own widget. Perplexity inside Perplexity already has a top-level one.
  const parents = window.location.ancestorOrigins;
  const topOrigin = parents?.item(parents.length - 1);
  return topOrigin !== "https://www.perplexity.ai" && topOrigin !== "https://perplexity.ai";
}

async function start(platformId: PlatformId): Promise<void> {
  let widget!: UsageWidget;
  const bridge = new BridgeClient();
  let currentSnapshot: UsageSnapshot | null = null;
  let refreshing = false;
  let chatGptController: ChatGptUsageController | undefined;
  let pendingEstimatorRefresh = 0;
  let museSessionVerified = false;
  let museInitialCheckPending = platformId === "muse";
  let museSessionGeneration = 0;

  const saveLanguage = async (mode: LanguageMode): Promise<void> => {
    widget.setLanguageMode(await saveLanguageMode(mode));
  };

  widget = new UsageWidget(
    platformId,
    () => {
      void refreshUsage({ force: true });
    },
    {
      layoutStore: extensionLayoutStore,
      companionStore: extensionCompanionStore,
      onLanguageModeSave: (mode) => {
        void saveLanguage(mode).catch((error: unknown) => {
          debugLog("failed to save language settings", error);
        });
      }
    }
  );
  widget.mount();
  widget.setLanguageMode(await getLanguageMode());

  const applySnapshot = async (snapshot: UsageSnapshot): Promise<void> => {
    const shouldReplace =
      platformId === "grok" && snapshot.source === "intercepted";
    const previous = shouldReplace ? null : currentSnapshot;
    const merged = platformId === "muse" ? mergeMuseUsageSnapshots(previous, snapshot) : mergeUsageSnapshots(previous, snapshot);
    if (platformId === "muse" && previous && sameUsageValues(previous, merged)) merged.updatedAt = previous.updatedAt;
    if (platformId === "muse") {
      if (snapshot.errorCode === "UNAUTHORIZED") {
        museSessionVerified = false;
        museSessionGeneration++;
      } else if (snapshot.status !== "error" && snapshot.meters.length > 0) {
        museSessionVerified = true;
        museInitialCheckPending = false;
      }
    }
    currentSnapshot = merged;
    widget.setSnapshot(currentSnapshot);
    if (platformId === "muse" && snapshot.errorCode === "UNAUTHORIZED") await clearCachedSnapshot("muse");
    else if (platformId !== "muse" || museSessionVerified) await setCachedSnapshot(currentSnapshot);
  };

  const refreshUsage = async (options: { force: boolean }): Promise<void> => {
    if (chatGptController) { await chatGptController.refresh(options.force ? "manual" : "poll"); return; }
    if (refreshing) {
      return;
    }

    const now = Date.now();
    const retryMuseNetworkFailure = platformId === "muse" && currentSnapshot?.errorCode === "NETWORK_ERROR";
    const backoffUntil = await getBackoffUntil(platformId);
    widget.setBackoffUntil(museInitialCheckPending ? 0 : backoffUntil);
    if (backoffUntil > now && !museInitialCheckPending) {
      return;
    }

    const cached = platformId === "muse" && !museSessionVerified ? null : await getCachedSnapshot(platformId);
    if (
      !options.force &&
      !retryMuseNetworkFailure &&
      cached &&
      now - (cached.checkedAt ?? cached.updatedAt) < CACHE_TTL_MS
    ) {
      currentSnapshot = cached;
      widget.setSnapshot(cached, [], "cache");
      return;
    }

    const lastRefreshAt = await getLastRefreshAt(platformId);
    if (!museInitialCheckPending && !retryMuseNetworkFailure && !(platformId === "muse" && options.force) && lastRefreshAt > 0 && now - lastRefreshAt < MIN_REFRESH_INTERVAL_MS) {
      if (cached) {
        currentSnapshot = cached;
        widget.setSnapshot(cached, [], "cache");
      }
      return;
    }

    if (refreshing) return;
    refreshing = true;
    museInitialCheckPending = false;
    const museGeneration = museSessionGeneration;
    widget.setLoading(true);
    await setLastRefreshAt(platformId, now);

    try {
      const snapshot = await withEstimateFallback(platformId, await fetchPlatformUsage(platformId, (key, payload) => bridge.fetchUsage(platformId, key, payload)));
      if (platformId === "muse" && museGeneration !== museSessionGeneration) return;
      await applySnapshot(snapshot);
      await updateFailureState(
        platformId,
        snapshot,
        widget
      );
    } catch (error) {
      if (platformId === "muse" && museGeneration !== museSessionGeneration) return;
      const snapshot = await withEstimateFallback(platformId, {
        platform: platformId,
        meters: [],
        source: "unknown",
        updatedAt: Date.now(),
        status: "error",
        errorMessage:
          error instanceof Error ? error.message : "Unknown usage refresh error"
      });
      await applySnapshot(snapshot);
      await updateFailureState(platformId, snapshot, widget);
    } finally {
      refreshing = false;
      widget.setLoading(false);
    }
  };

  if (platformId === "chatgpt") {
    chatGptController = new ChatGptUsageController({
      fetcher: (key) => bridge.fetchUsage(platformId, key),
      onSnapshot: (snapshot, previousKeys, origin) => {
        currentSnapshot = snapshot;
        widget.setSnapshot(snapshot, previousKeys, origin);
      },
      onLoading: (loading) => widget.setLoading(loading),
      readCache: (scope) => getCachedSnapshot("chatgpt", scope),
      writeCache: setCachedSnapshot
    });
    bridge.onContextChanged(() => {
      chatGptController?.reset();
      void chatGptController?.refresh("startup");
    });
  }

  const cached = platformId === "muse" ? null : await getCachedSnapshot(platformId);
  if (cached) {
    currentSnapshot = cached;
    widget.setSnapshot(cached, [], "cache");
  }
  widget.setBackoffUntil(platformId === "chatgpt" || platformId === "muse" ? 0 : await getBackoffUntil(platformId));

  const onStorageChanged = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ): void => {
    if (areaName !== "local") {
      return;
    }
    const languageChange = changes[LANGUAGE_SETTINGS_KEY];
    if (languageChange) {
      widget.setLanguageMode(
        languageModeFromStorageValue(languageChange.newValue)
      );
    }
  };
  chrome.storage.onChanged.addListener(onStorageChanged);

  bridge.onIntercepted((message) => {
    if (message.platform !== platformId) {
      return;
    }
    if (chatGptController && message.endpointKey) {
      void chatGptController.acceptIntercept(message.endpointKey, message.json, message.ts, message.requestStartedAt, message.scopeKey);
      return;
    }
    const snapshot = normalizeInterceptedUsage({
      platform: platformId,
      url: message.url,
      json: message.json,
      text: message.text,
      ts: message.ts,
      endpointKey: message.endpointKey,
      requestStartedAt: message.requestStartedAt
    });
    if (snapshot.meters.length === 0 && !(platformId === "muse" && snapshot.errorCode === "UNAUTHORIZED")) {
      return;
    }
    void applySnapshot(snapshot).catch((error: unknown) => {
      debugLog("failed to cache intercepted usage", error);
    });
    if (platformId === "muse") void updateFailureState(platformId, snapshot, widget).catch((error: unknown) => debugLog("failed to update Muse retry state", error));
  });

  const stopEstimator = installSendEstimator(platformId, (snapshot) => {
    if (platformId !== "chatgpt" && platformId !== "muse" && (!currentSnapshot || currentSnapshot.meters.length === 0)) {
      currentSnapshot = snapshot;
      widget.setSnapshot(snapshot);
    }
    window.clearTimeout(pendingEstimatorRefresh);
    pendingEstimatorRefresh = window.setTimeout(() => {
      if (chatGptController) void chatGptController.refresh("operation");
      else void refreshUsage({ force: false });
    }, 1_500);
  }, { recordCounts: platformId !== "chatgpt" && platformId !== "muse" });

  try {
    await injectMainWorld();
    await bridge.enableIntercept(platformId);
  } catch (error) {
    debugLog("main world bridge injection failed", error);
  }

  await refreshUsage({ force: false });

  const stopUsagePolling = platformId === "chatgpt" || platformId === "muse"
    ? startVisibleUsagePolling({
        // Successful Muse readings stay fresh for a minute. Check sooner so
        // startup/network failures can recover as soon as their backoff ends.
        intervalMs: platformId === "muse" ? MUSE_POLL_CHECK_MS : undefined,
        isVisible: () => document.visibilityState === "visible",
        onVisibilityChange: (callback) => {
          document.addEventListener("visibilitychange", callback);
          return () => document.removeEventListener("visibilitychange", callback);
        },
        setInterval: (callback, intervalMs) => window.setInterval(callback, intervalMs),
        clearInterval: (id) => window.clearInterval(id),
        refresh: () => {
          void refreshUsage({ force: false });
        }
      })
    : null;

  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    stopEstimator();
    widget.destroy();
    stopUsagePolling?.();
    chatGptController?.destroy();
    bridge.destroy();
    window.clearTimeout(pendingEstimatorRefresh);
    chrome.storage.onChanged.removeListener(onStorageChanged);
  });
}

async function injectMainWorld(): Promise<void> {
  const response = await new Promise<{ ok: boolean; error?: string }>(
    (resolve, reject) => {
      chrome.runtime.sendMessage(
        { type: "AI_USAGE_INJECT_MAIN_WORLD" },
        (value: { ok: boolean; error?: string } | undefined) => {
          const error = chrome.runtime.lastError;
          if (error) {
            reject(new Error(error.message));
            return;
          }
          resolve(value ?? { ok: false, error: "No injection response" });
        }
      );
    }
  );

  if (!response.ok) {
    throw new Error(response.error ?? "Injection failed");
  }
}

async function withEstimateFallback(
  platform: PlatformId,
  snapshot: UsageSnapshot
): Promise<UsageSnapshot> {
  if (platform === "muse") return snapshot;
  if (snapshot.meters.length > 0 && snapshot.status !== "error") {
    return snapshot;
  }

  const estimate = await getEstimateSnapshot(platform);
  if (!estimate) {
    return snapshot;
  }

  return {
    ...estimate,
    status: snapshot.status === "error" ? "partial" : estimate.status,
    errorMessage: snapshot.errorMessage ?? estimate.errorMessage,
    updatedAt: Math.max(snapshot.updatedAt, estimate.updatedAt)
  };
}

async function updateFailureState(
  platform: PlatformId,
  snapshot: UsageSnapshot,
  widget: UsageWidget,
  retryableEndpointFailure = false
): Promise<void> {
  if (snapshot.status !== "error" && !retryableEndpointFailure) {
    await setFailureCount(platform, 0);
    await setBackoffUntil(platform, 0);
    widget.setBackoffUntil(0);
    return;
  }

  const failures = await getFailureCount(platform);
  const nextFailures = failures + 1;
  const steps = platform === "muse" && snapshot.errorCode === "NETWORK_ERROR"
    ? MUSE_NETWORK_BACKOFF_STEPS_MS : FAILED_BACKOFF_STEPS_MS;
  const step =
    steps[
      Math.min(nextFailures - 1, steps.length - 1)
    ];
  const backoffUntil = Date.now() + step;
  await setFailureCount(platform, nextFailures);
  await setBackoffUntil(platform, backoffUntil);
  widget.setBackoffUntil(backoffUntil);
}

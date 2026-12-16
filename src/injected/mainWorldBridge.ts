import type {
  BridgeResponse,
  EndpointKey,
  PlatformId
} from "../platforms/types";
import { ChatGptSession } from "./chatgptSession";
import { selectChatGptWorkspaces } from "../platforms/chatgptSubscriptions";
import { projectCreditBalance } from "../platforms/chatgptCredits";
import { ChatGptImageObserver } from "./chatgptImageObserver";
import { MuseSubscriptionBridge } from "./museSubscription";
import { parseMuseSubscriptionText } from "../platforms/muse";
import { SOURCE, isBridgeRequest } from "../utils/protocol";
import { asRecord, getString } from "../utils/safeJson";

declare global {
  interface Window {
    __AI_USAGE_FLOATING_MONITOR_BRIDGE__?: boolean;
    __AI_USAGE_FLOATING_MONITOR_FETCH_PATCHED__?: boolean;
    WIZ_global_data?: unknown;
  }
}

type EndpointDefinition = {
  platform: PlatformId;
  method: "GET" | "POST";
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  responseType?: "json" | "text" | "base64";
};

type UsageRequestInfo = {
  platform: PlatformId;
  endpointKey?: EndpointKey;
  url: string;
  responseType?: "json" | "text" | "base64";
};

type GeminiReplayParams = {
  at: string;
  bl: string;
  fSid: string;
  reqid: string;
  rt: string;
  hl: string;
  authuser: string;
};

type GeminiBatchExecuteState = Partial<GeminiReplayParams>;

type GeminiWizGlobalData = {
  at?: string;
  bl?: string;
  fSid?: string;
};

const FETCH_TIMEOUT_MS = 10_000;
const ownedFetch = window.fetch.bind(window);
const museSubscription = new MuseSubscriptionBridge(ownedFetch);
const chatGptControllers = new Set<AbortController>();
let chatGptContext = 0;
const chatGptImages = new ChatGptImageObserver((signal, context) => {
  postInterceptedUsage({ platform: "chatgpt", endpointKey: "chatgpt:imageGeneration",
    url: "https://chatgpt.com/backend-api/f/conversation", json: signal,
    scopeKey: context.scope ?? chatGptSession.scope(), requestStartedAt: context.startedAt });
});
const chatGptSession = new ChatGptSession(ownedFetch, () => {
  chatGptContext++;
  for (const controller of chatGptControllers) controller.abort();
  chatGptImages.reset();
  window.postMessage({ source: SOURCE, direction: "main-to-content", kind: "chatgptContextChanged", platform: "chatgpt" }, window.location.origin);
});
const GEMINI_USAGE_RPC_ID = "jSf9Qc";
const geminiBatchExecuteState: GeminiBatchExecuteState = {};

if (!window.__AI_USAGE_FLOATING_MONITOR_BRIDGE__) {
  window.__AI_USAGE_FLOATING_MONITOR_BRIDGE__ = true;
  installFetchIntercept();
  window.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    if (!isBridgeRequest(event.data)) {
      return;
    }
    void handleRequest(event.data);
  });
}

async function handleRequest(request: {
  requestId: string;
  action: "fetchUsage" | "enableIntercept";
  platform: PlatformId;
  endpointKey?: EndpointKey;
  payload?: unknown;
}): Promise<void> {
  if (request.action === "enableIntercept") {
    installFetchIntercept();
    postResponse({
      source: SOURCE,
      direction: "main-to-content",
      requestId: request.requestId,
      ok: true,
      platform: request.platform
    });
    return;
  }

  if (!request.endpointKey) {
    postResponse({
      source: SOURCE,
      direction: "main-to-content",
      requestId: request.requestId,
      ok: false,
      platform: request.platform,
      error: { message: "Missing endpointKey" }
    });
    return;
  }

  if (request.platform === "muse" && request.endpointKey === "muse:subscription") {
    postResponse(await museSubscription.fetchUsage(request.requestId));
    return;
  }

  const endpoint = resolveEndpoint(request.platform, request.endpointKey, request.payload);
  if (!endpoint) {
    postResponse({
      source: SOURCE,
      direction: "main-to-content",
      requestId: request.requestId,
      ok: false,
      platform: request.platform,
      endpointKey: request.endpointKey,
      error: {
        message:
          request.endpointKey === "gemini:usageBatchExecute"
            ? "Missing Gemini usage replay parameters"
            : "Endpoint is not allowed"
      }
    });
    return;
  }

  const response = await fetchEndpoint(endpoint, request.requestId, request.endpointKey);
  postResponse(response);
}

function resolveEndpoint(
  platform: PlatformId,
  endpointKey: EndpointKey,
  payload: unknown
): EndpointDefinition | null {
  const endpoints: Partial<Record<EndpointKey, EndpointDefinition>> = {
    "grok:credits-config": {
      platform: "grok",
      method: "POST",
      url: "https://grok.com/grok_api_v2.GrokBuildBilling/GetGrokCreditsConfig",
      headers: {
        accept: "application/grpc-web+proto",
        "content-type": "application/grpc-web+proto",
        "x-grpc-web": "1"
      },
      body: "\0\0\0\0\0",
      responseType: "base64"
    },
    "claude:organizations": {
      platform: "claude",
      method: "GET",
      url: "https://claude.ai/api/organizations"
    },
    "chatgpt:libraryStorage": {
      platform: "chatgpt", method: "GET", url: "https://chatgpt.com/backend-api/files/library/storage/usage"
    },
    "chatgpt:conversationInit": {
      platform: "chatgpt",
      method: "POST",
      url: "https://chatgpt.com/backend-api/conversation/init",
      body: {}
    },
    "chatgpt:whamUsage": {
      platform: "chatgpt",
      method: "GET",
      url: "https://chatgpt.com/backend-api/wham/usage"
    },
    "chatgpt:creditBalance": {
      platform: "chatgpt", method: "GET", url: CREDIT_URL
    },
    "chatgpt:accountsCheck": {
      platform: "chatgpt",
      method: "GET",
      url: `https://chatgpt.com/backend-api/accounts/check/v4-2023-04-27?timezone_offset_min=${new Date().getTimezoneOffset()}`
    },
    "kimi:subscription": {
      platform: "kimi",
      method: "POST",
      url: "https://www.kimi.com/apiv2/kimi.gateway.membership.v2.MembershipService/GetSubscription",
      body: {}
    },
    "perplexity:rateLimitAll": {
      platform: "perplexity",
      method: "GET",
      url: "https://www.perplexity.ai/rest/rate-limit/all"
    }
  };

  if (endpointKey === "claude:usage") {
    const payloadRecord = asRecord(payload);
    const orgId = payloadRecord ? getString(payloadRecord, "orgId") : null;
    if (!orgId || !/^[A-Za-z0-9_-]{6,}$/.test(orgId)) {
      return null;
    }
    return {
      platform: "claude",
      method: "GET",
      url: `https://claude.ai/api/organizations/${encodeURIComponent(orgId)}/usage`
    };
  }

  if (endpointKey === "gemini:usageBatchExecute") {
    if (platform !== "gemini") {
      return null;
    }
    return resolveGeminiUsageEndpoint();
  }

  const endpoint = endpoints[endpointKey];
  if (!endpoint || endpoint.platform !== platform) {
    return null;
  }
  return endpoint;
}

function resolveGeminiUsageEndpoint(): EndpointDefinition | null {
  const params = currentGeminiReplayParams();
  if (!params) {
    return null;
  }

  const authPath = params.authuser === "0" ? "" : `/u/${params.authuser}`;
  const url = new URL(
    `https://gemini.google.com${authPath}/_/BardChatUi/data/batchexecute`
  );
  url.searchParams.set("rpcids", GEMINI_USAGE_RPC_ID);
  url.searchParams.set(
    "source-path",
    params.authuser === "0" ? "/usage" : `/u/${params.authuser}/usage`
  );
  url.searchParams.set("bl", params.bl);
  url.searchParams.set("f.sid", params.fSid);
  url.searchParams.set("hl", params.hl);
  url.searchParams.set("_reqid", params.reqid);
  url.searchParams.set("rt", params.rt);
  url.searchParams.set("authuser", params.authuser);

  const body = new URLSearchParams();
  body.set("f.req", JSON.stringify([[[GEMINI_USAGE_RPC_ID, "[]", null, "generic"]]]));
  body.set("at", params.at);

  return {
    platform: "gemini",
    method: "POST",
    url: url.toString(),
    headers: {
      "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
      "x-goog-authuser": params.authuser
    },
    body: `${body.toString()}&`,
    responseType: "text"
  };
}

function currentGeminiReplayParams(): GeminiReplayParams | null {
  const wiz = readGeminiWizGlobalData();
  const at = geminiBatchExecuteState.at ?? wiz.at;
  const bl = geminiBatchExecuteState.bl ?? wiz.bl;
  const fSid = geminiBatchExecuteState.fSid ?? wiz.fSid;
  const authuser = geminiBatchExecuteState.authuser ?? currentGeminiAuthUser();
  if (!at || !bl || !fSid || !authuser) {
    return null;
  }

  return {
    at,
    bl,
    fSid,
    reqid: nextGeminiReqid(geminiBatchExecuteState.reqid),
    rt: geminiBatchExecuteState.rt ?? "c",
    hl: geminiBatchExecuteState.hl ?? pageLanguage(),
    authuser
  };
}

function readGeminiWizGlobalData(): GeminiWizGlobalData {
  const data = asRecord(window.WIZ_global_data);
  if (!data) {
    return {};
  }
  return {
    at: getString(data, "SNlM0e") ?? undefined,
    fSid: getString(data, "FdrFJe") ?? undefined,
    bl: getString(data, "cfb2h") ?? undefined
  };
}

function nextGeminiReqid(value: string | undefined): string {
  const parsed = value ? Number(value) : NaN;
  if (Number.isFinite(parsed) && parsed > 0) {
    return String(Math.floor(parsed) + 100_000);
  }
  return String(100_000 + Math.floor(Date.now() % 90_000));
}

function endpointHeaders(endpoint: EndpointDefinition): Record<string, string> | undefined {
  if (endpoint.headers) {
    return endpoint.headers;
  }
  if (endpoint.body === undefined) {
    return undefined;
  }
  return {
    "Content-Type": "application/json"
  };
}

function endpointBody(endpoint: EndpointDefinition): BodyInit | undefined {
  if (endpoint.body === undefined) {
    return undefined;
  }
  if (typeof endpoint.body === "string") {
    return endpoint.body;
  }
  return JSON.stringify(endpoint.body);
}

const CREDIT_URL = "https://chatgpt.com/backend-api/accounts/current/remaining_balance";

function creditUrl(account?: string): string | undefined {
  return account && /^[a-zA-Z0-9_-]+$/.test(account)
    ? `https://chatgpt.com/backend-api/accounts/${account}/remaining_balance` : undefined;
}

async function fetchEndpoint(
  endpoint: EndpointDefinition,
  requestId: string,
  endpointKey: EndpointKey
): Promise<BridgeResponse> {
  const requestedAt = Date.now();
  const context = chatGptContext;
  let scopeKey: string | undefined;
  let activeAccount: string | undefined;
  const controller = new AbortController();
  if (endpoint.platform === "chatgpt") chatGptControllers.add(controller);
  const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const headers = endpointHeaders(endpoint) ?? {};
    if (endpoint.platform === "chatgpt") {
      const session = await chatGptSession.read();
      if (controller.signal.aborted || context !== chatGptContext) throw new Error("Account context changed");
      headers.Authorization = `Bearer ${session.token}`;
      if (session.account) headers["ChatGPT-Account-ID"] = session.account;
      scopeKey = session.scopeKey;
      activeAccount = session.account;
    }

    const url = endpointKey === "chatgpt:creditBalance" ? creditUrl(activeAccount) : endpoint.url;
    if (!url || (endpointKey === "chatgpt:creditBalance" && !scopeKey)) throw new Error("No active account");
    const response = await ownedFetch(url, {
      method: endpoint.method,
      credentials: "include",
      cache: "no-store",
      headers,
      body: endpointBody(endpoint),
      signal: controller.signal
    });
    if (endpoint.platform === "chatgpt" && (controller.signal.aborted || context !== chatGptContext)) throw new Error("Account context changed");

    if (!response.ok) {
      if (endpoint.platform === "chatgpt" && endpointKey !== "chatgpt:creditBalance" && response.status === 401) chatGptSession.invalidate();
      return {
        source: SOURCE,
        direction: "main-to-content",
        requestId,
        ok: false,
        platform: endpoint.platform,
        endpointKey,
        error: {
          status: response.status,
          message: response.statusText || "Usage endpoint failed"
        }
      };
    }

    if (endpoint.responseType === "base64") {
      return {
        source: SOURCE,
        direction: "main-to-content",
        requestId,
        ok: true,
        platform: endpoint.platform,
        endpointKey,
        text: arrayBufferToBase64(await response.arrayBuffer())
      };
    }

    if (endpoint.responseType === "text") {
      return {
        source: SOURCE,
        direction: "main-to-content",
        requestId,
        ok: true,
        platform: endpoint.platform,
        endpointKey,
        text: await response.text()
      };
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      return {
        source: SOURCE,
        direction: "main-to-content",
        requestId,
        ok: false,
        platform: endpoint.platform,
        endpointKey,
        error: {
          status: response.status,
          message: "响应结构变化"
        }
      };
    }

    if (endpoint.platform === "chatgpt" && (controller.signal.aborted || context !== chatGptContext)) throw new Error("Account context changed");
    return {
      source: SOURCE,
      direction: "main-to-content",
      requestId,
      ok: true,
      platform: endpoint.platform,
      endpointKey,
      json: endpointKey === "chatgpt:accountsCheck" ? { workspaces: selectChatGptWorkspaces(json, activeAccount) }
        : endpointKey === "chatgpt:creditBalance" ? projectCreditBalance(json) : json,
      ...(endpoint.platform === "chatgpt" ? { scopeKey, requestStartedAt: requestedAt, observedAt: Date.now() } : {})
    };
  } catch (error) {
    return {
      source: SOURCE,
      direction: "main-to-content",
      requestId,
      ok: false,
      platform: endpoint.platform,
      endpointKey,
      error: {
        message: endpointKey === "chatgpt:creditBalance" ? "Credit balance unavailable"
          : error instanceof Error ? error.message : "Network error"
      }
    };
  } finally {
    window.clearTimeout(timeoutId);
    chatGptControllers.delete(controller);
  }
}

function installFetchIntercept(): void {
  if (window.__AI_USAGE_FLOATING_MONITOR_FETCH_PATCHED__) {
    return;
  }
  window.__AI_USAGE_FLOATING_MONITOR_FETCH_PATCHED__ = true;
  const originalFetch = window.fetch.bind(window);

  function makePatchedFetch(): typeof window.fetch {
    return async (input: RequestInfo | URL, init?: RequestInit) => {
      rememberGeminiBatchExecuteRequest(input, init);
      const requestedAt = Date.now();
      const rawUrl = requestUrl(input);
      const usageRequest = getUsageRequest(input, init);
      // Reading a different workspace's balance must not select that workspace.
      if (usageRequest?.endpointKey !== "chatgpt:creditBalance" &&
          (rawUrl.startsWith("https://chatgpt.com/backend-api/") || rawUrl.startsWith("/backend-api/"))) {
        chatGptSession.observeAccount(requestHeaderValue(input, init, "ChatGPT-Account-ID"));
      }
      const scopeKey = chatGptSession.scope();
      const context = chatGptContext;
      const response = await originalFetch(input, init);
      const chatGptRequest = rawUrl.startsWith("https://chatgpt.com/") || rawUrl.startsWith("/backend-api/") || rawUrl === "/api/auth/session";
      if (chatGptRequest && context !== chatGptContext) return response;
      try { chatGptImages.observe(rawUrl, input, init, response, requestedAt, scopeKey ?? chatGptSession.scope()); }
      catch { /* Observation never changes the website's response. */ }
      if (usageRequest?.platform === "muse") {
        if (response.ok) {
          void response.clone().text().then((text) => {
            const json = parseMuseSubscriptionText(text);
            if (json) postInterceptedUsage({ ...usageRequest, json, requestStartedAt: requestedAt });
          }).catch(() => undefined);
        } else if (response.status === 401 || response.status === 403) {
          postInterceptedUsage({ ...usageRequest, json: { success: false, unauthorized: true }, requestStartedAt: requestedAt });
        }
        return response;
      }
      if (rawUrl === "https://chatgpt.com/api/auth/session" || rawUrl === "/api/auth/session") {
        void response.clone().json().then((json) => {
          if (context === chatGptContext) return chatGptSession.observeSession(json);
        }).catch(() => undefined);
      }
      if (usageRequest?.platform === "chatgpt") {
        if (response.ok) {
          void response.clone().json().then(async (json) => {
            if (context !== chatGptContext) return;
            if (usageRequest.endpointKey === "chatgpt:creditBalance") {
              const session = await chatGptSession.read();
              const url = new URL(rawUrl, window.location.origin);
              const header = requestHeaderValue(input, init, "ChatGPT-Account-ID");
              if (context !== chatGptContext || !session.scopeKey || url.origin + url.pathname !== creditUrl(session.account) ||
                  (header !== null && header !== session.account)) return;
              json = projectCreditBalance(json);
            } else if (usageRequest.endpointKey === "chatgpt:accountsCheck") {
              const session = await chatGptSession.read();
              if (context !== chatGptContext) return;
              json = { workspaces: selectChatGptWorkspaces(json, session.account) };
            }
            postInterceptedUsage({ ...usageRequest, json,
              scopeKey: scopeKey ?? chatGptSession.scope(), requestStartedAt: requestedAt });
          }).catch(() => undefined);
        }
        return response;
      }
      try {
        if (usageRequest) {
          if (usageRequest.responseType === "base64") {
            const buffer = await response.arrayBuffer();
            const newResponse = new Response(buffer.slice(0), {
              status: response.status,
              statusText: response.statusText,
              headers: response.headers
            });
            postInterceptedUsage({
              platform: usageRequest.platform,
              endpointKey: usageRequest.endpointKey,
              url: usageRequest.url,
              text: arrayBufferToBase64(buffer)
            });
            return newResponse;
          }

          const text = await response.text();
          const newResponse = new Response(text, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers
          });
          let json: unknown;
          try {
            json = JSON.parse(text);
          } catch {
            // Ignore parse errors.
          }
          postInterceptedUsage({
            platform: usageRequest.platform,
            endpointKey: usageRequest.endpointKey,
            url: usageRequest.url,
            json,
            text: usageRequest.responseType === "text" ? text : undefined
          });
          return newResponse;
        }
      } catch {
        // Never break the host page.
      }
      return response;
    };
  }

  var currentPatchedFetch = makePatchedFetch();
  window.fetch = currentPatchedFetch;

  window.setInterval(() => {
    if (window.fetch !== currentPatchedFetch) {
      currentPatchedFetch = makePatchedFetch();
      window.fetch = currentPatchedFetch;
    }
  }, 2_000);
}

function rememberGeminiBatchExecuteRequest(
  input: RequestInfo | URL,
  init?: RequestInit
): void {
  let rawUrl: string;
  try {
    rawUrl = requestUrl(input);
  } catch {
    return;
  }

  let url: URL;
  try {
    url = new URL(rawUrl, window.location.origin);
  } catch {
    return;
  }
  if (!isGeminiBatchExecuteUrl(url)) {
    return;
  }

  const authuser = resolveGeminiAuthUser(
    url,
    requestHeaderValue(input, init, "x-goog-authuser")
  );
  if (!hasGeminiUsageRpcId(url.searchParams.get("rpcids"))) {
    rememberGeminiBatchExecuteMetadata(url, authuser);
    return;
  }

  const bodyText = requestBodyText(input, init);
  if (bodyText instanceof Promise) {
    void bodyText.then((text) => {
      rememberGeminiBatchExecuteMetadata(url, authuser, text);
    });
    return;
  }
  rememberGeminiBatchExecuteMetadata(url, authuser, bodyText);
}

function rememberGeminiBatchExecuteMetadata(
  url: URL,
  authuser: string,
  bodyText?: string
): void {
  setGeminiStateValue("bl", url.searchParams.get("bl"));
  setGeminiStateValue("fSid", url.searchParams.get("f.sid"));
  setGeminiStateValue("reqid", url.searchParams.get("_reqid"));
  setGeminiStateValue("rt", url.searchParams.get("rt"));
  setGeminiStateValue("hl", url.searchParams.get("hl"));
  geminiBatchExecuteState.authuser = authuser;

  if (bodyText) {
    try {
      const params = new URLSearchParams(bodyText);
      setGeminiStateValue("at", params.get("at"));
    } catch {
      // Ignore malformed form bodies.
    }
  }
}

function setGeminiStateValue(
  key: keyof GeminiBatchExecuteState,
  value: string | null
): void {
  if (value) {
    geminiBatchExecuteState[key] = value;
  }
}

function requestBodyText(
  input: RequestInfo | URL,
  init?: RequestInit
): string | Promise<string | undefined> | undefined {
  if (init?.body !== undefined) {
    return bodyTextFromBody(init.body);
  }
  if (input instanceof Request && !input.bodyUsed) {
    return input
      .clone()
      .text()
      .then((text) => text || undefined)
      .catch(() => undefined);
  }
  return undefined;
}

function bodyTextFromBody(body: BodyInit | null): string | Promise<string | undefined> | undefined {
  if (typeof body === "string") {
    return body;
  }
  if (body instanceof URLSearchParams) {
    return body.toString();
  }
  if (body instanceof FormData) {
    const params = new URLSearchParams();
    body.forEach((value, key) => {
      if (typeof value === "string") {
        params.append(key, value);
      }
    });
    return params.toString();
  }
  if (body instanceof Blob) {
    return body
      .text()
      .then((text) => text || undefined)
      .catch(() => undefined);
  }
  return undefined;
}

function requestHeaderValue(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  name: string
): string | null {
  return (
    headerValue(init?.headers, name) ??
    (input instanceof Request ? input.headers.get(name) : null)
  );
}

function headerValue(headers: HeadersInit | undefined, name: string): string | null {
  if (!headers) {
    return null;
  }
  const normalizedName = name.toLowerCase();
  if (headers instanceof Headers) {
    return headers.get(name);
  }
  if (Array.isArray(headers)) {
    const pair = headers.find(([key]) => key.toLowerCase() === normalizedName);
    return pair?.[1] ?? null;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === normalizedName) {
      return value;
    }
  }
  return null;
}

function currentGeminiAuthUser(): string {
  return resolveGeminiAuthUser();
}

function resolveGeminiAuthUser(url?: URL, headerAuthuser?: string | null): string {
  return (
    sanitizeGeminiAuthUser(headerAuthuser) ??
    sanitizeGeminiAuthUser(url?.searchParams.get("authuser")) ??
    sanitizeGeminiAuthUser(currentPageUrl().searchParams.get("authuser")) ??
    authUserFromPath(window.location.pathname) ??
    "0"
  );
}

function currentPageUrl(): URL {
  try {
    return new URL(window.location.href);
  } catch {
    return new URL("https://gemini.google.com/");
  }
}

function sanitizeGeminiAuthUser(value: string | null | undefined): string | null {
  return value && /^\d{1,3}$/.test(value) ? value : null;
}

function authUserFromPath(pathname: string): string | null {
  const match = /^\/u\/(\d{1,3})(?:\/|$)/.exec(pathname);
  return match?.[1] ?? null;
}

function pageLanguage(): string {
  const language = document.documentElement.lang || navigator.language || "zh-CN";
  return /^[A-Za-z0-9_-]{2,20}$/.test(language) ? language : "zh-CN";
}

function getUsageRequest(
  input: RequestInfo | URL,
  init?: RequestInit
): UsageRequestInfo | null {
  let rawUrl: string;
  try {
    rawUrl = requestUrl(input);
  } catch {
    return null;
  }

  const info = usageUrlInfo(rawUrl);
  try {
    const url = new URL(rawUrl, window.location.origin);
    if (url.origin === "https://chatgpt.com" && /^\/backend-api\/accounts\/[a-zA-Z0-9_-]+\/remaining_balance$/.test(url.pathname)) {
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      return method.toUpperCase() === "GET" ? { platform: "chatgpt", endpointKey: "chatgpt:creditBalance", url: CREDIT_URL } : null;
    }
    if (museSubscription.matches(url, init?.method ?? (input instanceof Request ? input.method : "GET"), requestHeaderValue(input, init, "Next-Action"))) {
      return { platform: "muse", endpointKey: "muse:subscription", url: sanitizeUrl(rawUrl) };
    }
  } catch {
    return null;
  }
  if (!info) {
    return null;
  }

  return {
    platform: info.platform,
    endpointKey: info.endpointKey,
    url: sanitizeUrl(rawUrl),
    responseType: info.responseType
  };
}

function postInterceptedUsage(args: {
  platform: PlatformId;
  endpointKey?: EndpointKey;
  url: string;
  json?: unknown;
  text?: string;
  scopeKey?: string;
  requestStartedAt?: number;
}): void {
  const message = {
    source: SOURCE,
    direction: "main-to-content",
    kind: "interceptedUsage",
    platform: args.platform,
    endpointKey: args.endpointKey,
    url: args.url,
    json: args.json,
    text: args.text,
    requestStartedAt: args.requestStartedAt,
    scopeKey: args.scopeKey,
    ts: Date.now()
  } as const;

  window.postMessage(message, window.location.origin);
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(message, window.location.origin);
  }
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

function usageUrlInfo(
  rawUrl: string
): {
  platform: PlatformId;
  endpointKey?: EndpointKey;
  responseType?: "json" | "text" | "base64";
} | null {
  let url: URL;
  try {
    url = new URL(rawUrl, window.location.origin);
  } catch {
    return null;
  }

  if (
    url.origin === "https://grok.com" &&
    url.pathname === "/grok_api_v2.GrokBuildBilling/GetGrokCreditsConfig"
  ) {
    return {
      platform: "grok",
      endpointKey: "grok:credits-config",
      responseType: "base64"
    };
  }
  if (
    url.origin === "https://claude.ai" &&
    /^\/api\/organizations\/[^/]+\/usage$/.test(url.pathname)
  ) {
    return { platform: "claude", endpointKey: "claude:usage" };
  }
  if (url.origin === "https://chatgpt.com") {
    if (url.pathname === "/backend-api/files/library/storage/usage") {
      return { platform: "chatgpt", endpointKey: "chatgpt:libraryStorage" };
    }
    if (url.pathname === "/backend-api/conversation/init") {
      return { platform: "chatgpt", endpointKey: "chatgpt:conversationInit" };
    }
    if (url.pathname === "/backend-api/wham/usage") {
      return { platform: "chatgpt", endpointKey: "chatgpt:whamUsage" };
    }
    if (url.pathname === "/backend-api/codex/usage") {
      return { platform: "chatgpt", endpointKey: "chatgpt:codexUsage" };
    }
    if (url.pathname === "/backend-api/wham/tasks/rate_limit") {
      return {
        platform: "chatgpt",
        endpointKey: "chatgpt:whamTasksRateLimit"
      };
    }
    if (/^\/backend-api\/accounts\/check\//.test(url.pathname)) {
      return {
        platform: "chatgpt",
        endpointKey: "chatgpt:accountsCheck"
      };
    }
  }
  if (
    url.origin === "https://www.kimi.com" &&
    url.pathname === "/apiv2/kimi.gateway.membership.v2.MembershipService/GetSubscription"
  ) {
    return { platform: "kimi", endpointKey: "kimi:subscription" };
  }
  if (
    url.origin === "https://www.perplexity.ai" &&
    url.pathname === "/rest/rate-limit/all"
  ) {
    return { platform: "perplexity", endpointKey: "perplexity:rateLimitAll" };
  }
  if (
    isGeminiBatchExecuteUrl(url) &&
    hasGeminiUsageRpcId(url.searchParams.get("rpcids"))
  ) {
    return {
      platform: "gemini",
      endpointKey: "gemini:usageBatchExecute",
      responseType: "text"
    };
  }
  return null;
}

function isGeminiBatchExecuteUrl(url: URL): boolean {
  return (
    url.origin === "https://gemini.google.com" &&
    /^\/(?:u\/\d{1,3}\/)?_\/BardChatUi\/data\/batchexecute$/.test(url.pathname)
  );
}

function hasGeminiUsageRpcId(value: string | null): boolean {
  return value?.split(",").includes(GEMINI_USAGE_RPC_ID) ?? false;
}

function sanitizeUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl, window.location.origin);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function postResponse(response: BridgeResponse): void {
  window.postMessage(response, window.location.origin);
}

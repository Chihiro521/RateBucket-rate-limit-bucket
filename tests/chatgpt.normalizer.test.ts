import { describe, expect, it } from "vitest";
import {
  normalizeChatGptAccountsCheck,
  fetchChatGptUsage,
  normalizeChatGptIntercepted,
  normalizeChatGptConversationInit,
  normalizeChatGptWhamUsage
} from "../src/platforms/chatgpt";
import type { BridgeResponse, UsageEndpointFetcher } from "../src/platforms/types";

describe("chatgpt normalizer", () => {
  it.each(["primary_window", "secondary_window"])("uses the reported weekly duration in either slot (%s)", (slot) => {
    const meters = normalizeChatGptWhamUsage({ plan_type: "pro", rate_limit: {
      [slot]: { used_percent: 14, window_size_seconds: "604800", reset_after_seconds: 1234, reset_at: 1_800_000_000 }
    } });
    expect(meters).toMatchObject([{ label: "Weekly window", chatGptPlan: "Pro", remainingPercent: 86,
      resetAt: 1_800_000_000, resetAfterSeconds: null }]);
  });

  it("keeps independent model limits named and separate from a weekly-only plan", () => {
    const meters = normalizeChatGptWhamUsage({
      plan_type: "self_serve_business_prolite",
      rate_limit: { primary_window: { remaining_percent: 62, limit_window_seconds: 604_800 } },
      additional_rate_limits: [{ limit_name: "Example model", metered_feature: "model", rate_limit: {
        primary_window: { used_percent: 96, limit_window_seconds: 604_800 },
        secondary_window: { used_percent: 12, limit_window_seconds: 18_000 }
      } }]
    });
    expect(meters).toMatchObject([
      { label: "Weekly window", chatGptPlan: "Business", remainingPercent: 62 },
      { label: "Example model Weekly window", remainingPercent: 4 },
      { label: "Example model 5-hour window", remainingPercent: 88 }
    ]);
  });

  it("keeps separately reported limits and omits the legacy image count", () => {
    const normalized = normalizeChatGptConversationInit({
      default_model_slug: "gpt-5",
      limits_progress: [
        {
          feature_name: "deep_research",
          remaining: 4,
          reset_after: "2026-05-01T00:00:00Z"
        },
        {
          feature_name: "image_gen",
          remaining: 10,
          reset_after: 3600
        },
        {
          feature_name: "computer_use",
          remaining: 2,
          reset_after: "2026-05-02T00:00:00Z"
        }
      ]
    });

    expect(normalized.defaultModelSlug).toBe("gpt-5");
    expect(normalized.meters.map((meter) => meter.label)).toEqual([
      "Deep Research",
      "Computer Use"
    ]);
    expect(normalized.meters[0].remaining).toBe(4);
    expect(normalized.meters[0].resetAt).toBe("2026-05-01T00:00:00Z");
    expect(normalized.meters[1].resetAt).toBe("2026-05-02T00:00:00Z");
  });

  it("treats numeric limits_progress reset_after strings as relative seconds", () => {
    const normalized = normalizeChatGptConversationInit({
      limits_progress: [
        {
          feature_name: "file_upload",
          remaining: 3,
          reset_after: "86399"
        }
      ]
    });

    expect(normalized.meters[0]).toMatchObject({
      key: "limits_progress:file_upload",
      remaining: 3,
      resetAt: null,
      resetAfterSeconds: 86399
    });
  });

  it("normalizes object blocked_features as explicit blocked feature meters", () => {
    const normalized = normalizeChatGptConversationInit({
      blocked_features: [
        {
          name: "deep_research",
          limit: 0,
          resets_after: "2026-08-02T09:08:12.525030+00:00"
        },
        {
          name: "image_gen",
          limit: 0,
          resets_after: "2026-08-03T09:08:12.525030+00:00"
        },
        {
          name: "computer_control",
          limit: 0,
          resets_after: "2026-08-04T09:08:12.525030+00:00"
        },
        {
          name: "reason",
          limit: 50,
          resets_after: "2026-07-11T06:26:52.334331+00:00"
        }
      ]
    });

    expect(normalized.blockedFeatures).toEqual([
      "deep_research",
      "image_gen",
      "computer_control",
      "reason"
    ]);
    expect(normalized.meters[0]).toMatchObject({
      key: "limits_progress:deep_research",
      label: "Deep Research",
      remaining: null,
      quotaState: "blocked",
      total: null,
      resetAt: "2026-08-02T09:08:12.525030+00:00",
      rawKind: "blocked_features"
    });
    expect(normalized.meters[1]).toMatchObject({
      key: "limits_progress:image_gen",
      label: "Image Generation",
      remaining: null,
      quotaState: "blocked",
      total: null,
      resetAt: "2026-08-03T09:08:12.525030+00:00",
      rawKind: "blocked_features"
    });
    expect(normalized.meters[2]).toMatchObject({
      key: "limits_progress:computer_control",
      label: "Computer Control",
      remaining: null,
      quotaState: "blocked",
      total: null,
      resetAt: "2026-08-04T09:08:12.525030+00:00",
      rawKind: "blocked_features"
    });
    expect(normalized.meters[3]).toMatchObject({
      key: "limits_progress:reason",
      label: "Reasoning Quota",
      remaining: null,
      quotaState: "blocked",
      total: 50,
      resetAt: "2026-07-11T06:26:52.334331+00:00",
      rawKind: "blocked_features"
    });
  });

  it("normalizes wham primary, secondary, and code review windows", () => {
    const meters = normalizeChatGptWhamUsage({
      plan_type: "unknown_future_plan",
      rate_limit: {
        allowed: true,
        limit_reached: false,
        primary_window: {
          used_percent: 40,
          reset_at: 1_775_000_000,
          limit_window_seconds: 10800
        },
        secondary_window: {
          used_percent: 85,
          reset_at: 1_776_000_000,
          limit_window_seconds: 604800
        }
      },
      code_review_rate_limit: {
        primary_window: {
          used_percent: 12,
          reset_at: 1_775_001_000
        }
      }
    });

    expect(meters.map((meter) => meter.label)).toEqual([
      "Primary window",
      "Weekly window",
      "Code Review"
    ]);
    expect(meters[0].usedPercent).toBe(40);
    expect(meters[0].remainingPercent).toBe(60);
    expect(meters[1].usedPercent).toBe(85);
    expect(meters[1].remainingPercent).toBe(15);
  });

  it("normalizes additional ChatGPT usage windows from wham usage", () => {
    const meters = normalizeChatGptWhamUsage({
      rate_limit: {
        primary_window: {
          used_percent: 1,
          reset_at: 1_775_000_000
        }
      },
      model_rate_limits: [
        {
          label: "GPT-5.3-Codex-Spark 5 小时使用限额",
          remaining_percent: 100,
          reset_at: 1_775_001_000
        },
        {
          title: "GPT-5.3-Codex-Spark 每周使用限额",
          percent_remaining: 98,
          reset_at: 1_775_002_000
        }
      ]
    });

    expect(meters.map((meter) => meter.label)).toContain(
      "GPT-5.3-Codex-Spark 5 小时使用限额"
    );
    expect(meters.map((meter) => meter.label)).toContain(
      "GPT-5.3-Codex-Spark 每周使用限额"
    );
    expect(
      meters.find((meter) => meter.label.includes("5 小时"))?.remainingPercent
    ).toBe(100);
    expect(
      meters.find((meter) => meter.label.includes("每周"))?.remainingPercent
    ).toBe(98);
  });

  it("labels additional Codex windows without assuming an obsolete model", () => {
    const meters = normalizeChatGptWhamUsage({
      additional_rate_limits: {
        primary_window: {
          used_percent: 28,
          reset_at: 1_775_001_000,
          limit_window_seconds: 7200
        },
        secondary_window: {
          used_percent: 1,
          reset_at: 1_775_604_800,
          limit_window_seconds: 604800
        }
      }
    });

    expect(meters).toHaveLength(2);
    expect(meters[0]).toMatchObject({
      key: "codex:root.additional_rate_limits.primary_window",
      label: "Additional Primary window",
      rawKind: "codex.additional_rate_limit",
      usedPercent: 28,
      remainingPercent: 72
    });
    expect(meters[1]).toMatchObject({
      key: "codex:root.additional_rate_limits.secondary_window",
      label: "Additional Weekly window",
      rawKind: "codex.additional_rate_limit",
      usedPercent: 1,
      remainingPercent: 99
    });
  });

  it("normalizes codex-named usage data from wham usage", () => {
    const meters = normalizeChatGptWhamUsage({
      codex_usage: {
        remaining: 7,
        limit: 20,
        reset_at: 1_775_000_000
      },
      code_review_rate_limit: {
        primary_window: {
          used_percent: 12,
          reset_at: 1_775_001_000
        }
      }
    });

    const codexMeter = meters.find(
      (meter) => meter.rawKind === "codex.settings.usage"
    );
    expect(
      meters.filter((meter) => meter.rawKind === "codex.settings.usage")
    ).toHaveLength(1);
    expect(meters.some((meter) => meter.key === "wham:root.codex_usage")).toBe(
      false
    );
    expect(codexMeter).toMatchObject({
      label: "Codex usage",
      remaining: 7,
      total: 20,
      used: 13
    });
    expect(meters.some((meter) => meter.key.includes("code_review.codex"))).toBe(
      false
    );
  });

  it("normalizes ChatGPT subscription expiry from accounts check", () => {
    const meters = normalizeChatGptAccountsCheck({
      accounts: {
        default: {
          entitlement: {
            has_active_subscription: true,
            subscription_plan: "chatgptprolite",
            expires_at: "2026-08-04T11:38:16+00:00",
            renews_at: "2026-08-04T05:38:16+00:00"
          }
        }
      }
    });

    expect(meters).toHaveLength(1);
    expect(meters[0]).toMatchObject({
      key: "chatgpt:subscription",
      label: "ChatGPT subscription",
      modelName: "chatgptprolite",
      requestKind: "expires",
      resetAt: "2026-08-04T11:38:16+00:00",
      rawKind: "chatgpt.subscription"
    });
  });

  it("normalizes credits", () => {
    const meters = normalizeChatGptWhamUsage({
      credits: {
        has_credits: true,
        unlimited: true,
        balance: 123
      }
    });

    expect(meters[0]).toMatchObject({
      label: "Credits (unlimited)",
      remaining: 123
    });
  });

  it("normalizes the current Codex usage endpoint through the shared window parser", () => {
    const meters = normalizeChatGptIntercepted(
      "https://chatgpt.com/backend-api/codex/usage",
      {
        rate_limit: {
          primary_window: {
            used_percent: 34,
            limit_window_seconds: 18_000,
            reset_at: 1_790_307_877
          },
          secondary_window: {
            used_percent: 17,
            limit_window_seconds: 604_800,
            reset_at: 1_790_799_424
          }
        }
      }
    );

    expect(meters).toHaveLength(2);
    expect(meters[0]).toMatchObject({
      key: "wham:primary_window",
      label: "5-hour window",
      remainingPercent: 66,
      windowSeconds: 18_000
    });
    expect(meters[1]).toMatchObject({
      key: "wham:secondary_window",
      remainingPercent: 83,
      windowSeconds: 604_800
    });
  });

  it("reports blocked_features as partial in adapter output", async () => {
    const okConversation: BridgeResponse = {
      source: "ai-usage-floating-monitor",
      direction: "main-to-content",
      requestId: "1",
      ok: true,
      platform: "chatgpt",
      endpointKey: "chatgpt:conversationInit",
      json: {
        limits_progress: [{ feature_name: "deep_research", remaining: 1 }],
        blocked_features: ["image_gen"]
      }
    };
    const okWham: BridgeResponse = {
      source: "ai-usage-floating-monitor",
      direction: "main-to-content",
      requestId: "2",
      ok: true,
      platform: "chatgpt",
      endpointKey: "chatgpt:whamUsage",
      json: {
        rate_limit: {
          primary_window: { used_percent: 10 }
        }
      }
    };
    const failTasks: BridgeResponse = {
      source: "ai-usage-floating-monitor",
      direction: "main-to-content",
      requestId: "3",
      ok: false,
      platform: "chatgpt",
      endpointKey: "chatgpt:whamTasksRateLimit",
      error: { status: 404, message: "not found" }
    };
    const okCodex: BridgeResponse = {
      source: "ai-usage-floating-monitor",
      direction: "main-to-content",
      requestId: "4",
      ok: true,
      platform: "chatgpt",
      endpointKey: "chatgpt:codexUsage",
      json: {
        rate_limit: {
          primary_window: { used_percent: 60, limit_window_seconds: 18_000 }
        }
      }
    };
    const fetcher: UsageEndpointFetcher = async (endpointKey) => {
      if (endpointKey === "chatgpt:conversationInit") {
        return okConversation;
      }
      if (endpointKey === "chatgpt:whamUsage") {
        return okWham;
      }
      if (endpointKey === "chatgpt:codexUsage") {
        return okCodex;
      }
      return failTasks;
    };

    const snapshot = await fetchChatGptUsage(fetcher);

    expect(snapshot.status).toBe("partial");
    expect(snapshot.errorMessage).toBe("部分查询失败，保留上次数据");
    expect(snapshot.meters.some((meter) => meter.key === "wham:primary_window")).toBe(true);
  });

  it("queries the verified primary endpoint without actively calling legacy sources", async () => {
    const requested: string[] = [];
    const fetcher: UsageEndpointFetcher = async (endpointKey) => {
      requested.push(endpointKey);
      return {
        source: "ai-usage-floating-monitor",
        direction: "main-to-content",
        requestId: endpointKey,
        ok: true,
        platform: "chatgpt",
        endpointKey,
        json: endpointKey === "chatgpt:whamUsage"
          ? { rate_limit: { primary_window: { used_percent: 34 } } }
          : {}
      };
    };

    const result = await fetchChatGptUsage(fetcher);

    expect(requested).not.toContain("chatgpt:codexUsage");
    expect(requested).not.toContain("chatgpt:whamTasksRateLimit");
    expect(requested).toContain("chatgpt:whamUsage");
    expect(requested).toContain("chatgpt:libraryStorage");
    expect(result.meters.find((meter) => meter.key === "wham:primary_window")?.remainingPercent)
      .toBe(66);
  });

  it("uses the verified wham usage fallback when the current endpoint fails", async () => {
    const requested: string[] = [];
    const fetcher: UsageEndpointFetcher = async (endpointKey) => {
      requested.push(endpointKey);
      return {
        source: "ai-usage-floating-monitor",
        direction: "main-to-content",
        requestId: endpointKey,
        ok: endpointKey !== "chatgpt:codexUsage",
        platform: "chatgpt",
        endpointKey,
        json: endpointKey === "chatgpt:whamUsage"
          ? { rate_limit: { secondary_window: { used_percent: 17 } } }
          : {},
        error: endpointKey === "chatgpt:codexUsage"
          ? { status: 401, message: "Unauthorized" }
          : undefined
      };
    };

    const result = await fetchChatGptUsage(fetcher);

    expect(requested).toContain("chatgpt:whamUsage");
    expect(result.meters.find((meter) => meter.key === "wham:secondary_window")?.remainingPercent)
      .toBe(83);
  });

  it("does not actively poll accounts check during refresh", async () => {
    const requested: string[] = [];
    const fetcher: UsageEndpointFetcher = async (endpointKey) => {
      requested.push(endpointKey);
      return {
        source: "ai-usage-floating-monitor",
        direction: "main-to-content",
        requestId: endpointKey,
        ok: endpointKey !== "chatgpt:whamTasksRateLimit",
        platform: "chatgpt",
        endpointKey,
        json:
          endpointKey === "chatgpt:conversationInit"
            ? { limits_progress: [{ feature_name: "file_upload", remaining: 1 }] }
            : {}
      };
    };

    await fetchChatGptUsage(fetcher);

    expect(requested).not.toContain("chatgpt:accountsCheck");
  });

  it("reports partial failures without discarding successful meters", async () => {
    const okConversation: BridgeResponse = {
      source: "ai-usage-floating-monitor",
      direction: "main-to-content",
      requestId: "1",
      ok: true,
      platform: "chatgpt",
      endpointKey: "chatgpt:conversationInit",
      json: {
        limits_progress: [{ feature_name: "file_upload", remaining: 3 }]
      }
    };
    const unauthorizedWham: BridgeResponse = {
      source: "ai-usage-floating-monitor",
      direction: "main-to-content",
      requestId: "2",
      ok: false,
      platform: "chatgpt",
      endpointKey: "chatgpt:whamUsage",
      error: { status: 401, message: "Unauthorized" }
    };
    const notFound: BridgeResponse = {
      source: "ai-usage-floating-monitor",
      direction: "main-to-content",
      requestId: "3",
      ok: false,
      platform: "chatgpt",
      endpointKey: "chatgpt:whamTasksRateLimit",
      error: { status: 404, message: "not found" }
    };
    const fetcher: UsageEndpointFetcher = async (endpointKey) => {
      if (endpointKey === "chatgpt:conversationInit") {
        return okConversation;
      }
      if (endpointKey === "chatgpt:whamUsage") {
        return unauthorizedWham;
      }
      return notFound;
    };

    const snapshot = await fetchChatGptUsage(fetcher);

    expect(snapshot.status).toBe("partial");
    expect(snapshot.meters).toHaveLength(1);
    expect(snapshot.errorMessage).toBe("部分查询失败，保留上次数据");
  });

  it("tolerates missing fields", () => {
    expect(normalizeChatGptConversationInit({}).meters).toEqual([]);
    expect(normalizeChatGptWhamUsage({ rate_limit: {} })).toEqual([]);
  });
});

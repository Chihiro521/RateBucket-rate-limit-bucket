import { describe, expect, it } from "vitest";
import { normalizeChatGptEndpoint, normalizeChatGptWhamUsage } from "../src/platforms/chatgpt";
import { visibleCreditRows } from "../src/platforms/chatgptCredits";
import { currentChatGptMeters, isAlertMeter, chatGptPrimaryMeter } from "../src/platforms/presentation";
import { formatMeterValueLocalized } from "../src/utils/i18n";

describe("ChatGPT extra credits", () => {
  it.each([null, undefined, false, "", " ", "1,2", "2,86.9", "0x20", -1, Infinity])("skips an invalid balance %s", (balance) => {
    expect(normalizeChatGptEndpoint("chatgpt:creditBalance", { balance })).toEqual([]);
  });

  it("does not infer a workspace balance from an availability flag or member limit", () => {
    const meters = normalizeChatGptWhamUsage({ credits: { has_credits: true, unlimited: false },
      spend_control: { individual_limit: { remaining: "0", limit: "1,000.25", unit: "credit" } } });
    expect(meters).toMatchObject([{ key: "wham:memberLimit", remaining: 0, total: 1000.25 }]);
    expect(isAlertMeter(meters[0])).toBe(false);
    expect(chatGptPrimaryMeter(meters)).toBeUndefined();
    expect(currentChatGptMeters([{ ...meters[0], key: "wham:root.spend_control.individual_limit" }])).toEqual([]);
  });

  it("keeps currency, percent-only, unknown and unlimited responses distinct", () => {
    const limit = (value: unknown) => normalizeChatGptWhamUsage({ spend_control: { individual_limit: value } });
    expect(formatMeterValueLocalized("en", limit({ unit: "usd", remaining: "12.34" })[0])).toBe("Remaining 12.34 USD");
    expect(formatMeterValueLocalized("en", limit({ remaining_percent: 0.2 })[0])).toBe("0.2% remaining");
    expect(limit({ unit: "other", remaining: 50 })).toEqual([]);
    const meters = normalizeChatGptWhamUsage({ plan_type: "plus", credits: { unlimited: true } });
    expect(formatMeterValueLocalized("zh-CN", visibleCreditRows(meters)[0])).toBe("无限");
  });
});

import { describe, expect, it } from "vitest";
import type { OpenClawConfig } from "../../config/types.openclaw.js";
import { resolveSourceReplyExpectation } from "./source-reply-delivery-mode.js";

describe("per-turn SilentReplyPolicy", () => {
  const cfg = {} satisfies OpenClawConfig;
  const implicit = {
    ChatType: "channel",
    Surface: "slack",
    SessionKey: "agent:archi-public:slack:channel:c1:thread:1.2",
    WasMentioned: true,
    MentionSource: "implicit_thread",
  } as const;

  it("makes a thread-participation reply optional without a configured surface policy", () => {
    expect(resolveSourceReplyExpectation({ cfg, ctx: implicit })).toBe("required");
    expect(
      resolveSourceReplyExpectation({ cfg, ctx: { ...implicit, SilentReplyPolicy: "allow" } }),
    ).toBe("optional");
  });

  it("keeps an explicit tag required", () => {
    expect(
      resolveSourceReplyExpectation({
        cfg,
        ctx: { ...implicit, MentionSource: "explicit_bot", SilentReplyPolicy: "allow" },
      }),
    ).toBe("required");
  });
});

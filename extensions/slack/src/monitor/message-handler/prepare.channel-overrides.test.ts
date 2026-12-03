import type { App } from "@slack/bolt";
import type { OpenClawConfig } from "openclaw/plugin-sdk/config-contracts";
import {
  clearRuntimeConfigSnapshot,
  setRuntimeConfigSnapshot,
} from "openclaw/plugin-sdk/runtime-config-snapshot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mergeSlackAccountConfig } from "../../accounts.js";
import { SlackConfigSchema } from "../../config-schema.js";
import {
  clearSlackThreadParticipationCache,
  recordSlackThreadParticipation,
} from "../../sent-thread-cache.js";
import type { SlackMessageEvent } from "../../types.js";
import { prepareSlackMessage } from "./prepare.js";
import {
  createInboundSlackTestContext,
  createSlackSessionStoreFixture,
  createSlackTestAccount,
} from "./prepare.test-helpers.js";

const store = createSlackSessionStoreFixture("slack-channel-overrides-");
beforeEach(() => clearSlackThreadParticipationCache());
afterEach(() => {
  clearRuntimeConfigSnapshot();
  vi.restoreAllMocks();
});

type SlackConfig = NonNullable<NonNullable<OpenClawConfig["channels"]>["slack"]>;
let caseId = 0;

function fixture(
  slack: SlackConfig,
  messages?: OpenClawConfig["messages"],
  overrides: Partial<SlackMessageEvent> = {},
) {
  const ts = `${1800000000 + caseId++}.000001`;
  const cfg: OpenClawConfig = {
    session: { store: store.makeTmpStorePath().storePath },
    messages,
    channels: { slack: { enabled: true, groupPolicy: "open", ...slack } },
  };
  setRuntimeConfigSnapshot(cfg, cfg);
  const config = mergeSlackAccountConfig(cfg, "default");
  const account = createSlackTestAccount(config);
  const ctx = createInboundSlackTestContext({
    cfg,
    defaultRequireMention: config.requireMention,
    channelsConfig: config.channels,
    groupPolicy: config.groupPolicy,
    appClient: {
      conversations: { replies: vi.fn().mockResolvedValue({ messages: [] }) },
      reactions: { add: vi.fn().mockResolvedValue({ ok: true }) },
    } as unknown as App["client"],
  });
  ctx.resolveUserName = async () => ({ name: "Synthetic sender" });
  ctx.resolveChannelName = async () => ({ name: "synthetic-room", type: "channel" });
  const message: SlackMessageEvent = {
    type: "message",
    channel: "C123",
    channel_type: "channel",
    user: "U1",
    ts,
    text: "<@B1> hi",
    ...overrides,
  };
  const prepare = () => prepareSlackMessage({ ctx, account, message, opts: { source: "message" } });
  return { message, prepare };
}

describe("per-channel ackReaction", () => {
  const messages = { ackReaction: "eyes", ackReactionScope: "all" } as const;

  it("validates on a channel entry, including the empty string", () => {
    expect(SlackConfigSchema.safeParse({ channels: { C1: { ackReaction: "" } } }).success).toBe(
      true,
    );
    expect(SlackConfigSchema.safeParse({ channels: { C1: { ackReaction: 1 } } }).success).toBe(
      false,
    );
  });

  it("disables the ack with an empty value, overrides it with a name, else falls through", async () => {
    const disabled = await fixture({ channels: { C123: { ackReaction: "" } } }, messages).prepare();
    expect(disabled?.ackReactionValue).toBe("");
    expect(disabled?.ackReactionPromise).toBeNull();

    const overridden = await fixture(
      { channels: { C123: { ackReaction: "satellite_antenna" } } },
      messages,
    ).prepare();
    expect(overridden?.ackReactionValue).toBe("satellite_antenna");

    const inherited = await fixture({ channels: { C123: {} } }, messages).prepare();
    expect(inherited?.ackReactionValue).toBe("eyes");
  });
});

describe("per-channel silentThreadReplies", () => {
  const messages = { ackReaction: "eyes", ackReactionScope: "all" } as const;
  const implicitMentions = { replyToBot: true, threadParticipation: true };
  const threadReply = (thread: string) => ({
    text: "Continue here",
    thread_ts: thread,
    ts: `${thread}1`,
    parent_user_id: "B1",
  });

  it("validates a boolean on a channel entry", () => {
    expect(
      SlackConfigSchema.safeParse({ channels: { C1: { silentThreadReplies: true } } }).success,
    ).toBe(true);
    expect(
      SlackConfigSchema.safeParse({ channels: { C1: { silentThreadReplies: "yes" } } }).success,
    ).toBe(false);
  });

  it("lets untagged thread replies end silent only in channels that opt in", async () => {
    const optIn = {
      requireMention: true,
      implicitMentions,
      channels: { C123: { silentThreadReplies: true } },
    };
    recordSlackThreadParticipation("default", "C123", "1800000100.000000");
    const silent = await fixture(optIn, messages, threadReply("1800000100.000000")).prepare();
    expect(silent?.ctxPayload.MentionSource).toBe("implicit_thread");
    expect(silent?.ctxPayload.SilentReplyPolicy).toBe("allow");
    expect(silent?.ackReactionPromise).toBeNull();

    const tagged = await fixture(optIn, messages, {
      ...threadReply("1800000100.000000"),
      text: "<@B1> Continue here",
    }).prepare();
    expect(tagged?.ctxPayload.MentionSource).toBe("explicit_bot");
    expect(tagged?.ctxPayload.SilentReplyPolicy).toBeUndefined();
    expect(tagged?.ackReactionPromise).not.toBeNull();

    recordSlackThreadParticipation("default", "C123", "1800000200.000000");
    const loud = await fixture(
      { requireMention: true, implicitMentions, channels: { "*": {} } },
      messages,
      threadReply("1800000200.000000"),
    ).prepare();
    expect(loud?.ctxPayload.SilentReplyPolicy).toBeUndefined();
    expect(loud?.ackReactionPromise).not.toBeNull();
  });

  it("covers a reply admitted only by thread participation, not a top-level message", async () => {
    const optIn = { implicitMentions, channels: { C123: { silentThreadReplies: true } } };
    recordSlackThreadParticipation("default", "C123", "1800000300.000000");
    const participation = await fixture({ ...optIn, requireMention: true }, messages, {
      ...threadReply("1800000300.000000"),
      parent_user_id: "U2",
    }).prepare();
    expect(participation?.ctxPayload.MentionSource).toBe("implicit_thread");
    expect(participation?.ctxPayload.SilentReplyPolicy).toBe("allow");

    const topLevel = await fixture({ ...optIn, requireMention: false }, messages, {
      text: "plain question",
    }).prepare();
    expect(topLevel?.ctxPayload.SilentReplyPolicy).toBeUndefined();
  });
});

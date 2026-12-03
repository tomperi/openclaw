import { resolveAckReaction } from "openclaw/plugin-sdk/channel-feedback";
import type { OpenClawConfig } from "openclaw/plugin-sdk/config-contracts";
import type { FinalizedMsgContext } from "openclaw/plugin-sdk/reply-runtime";
import type { SlackChannelConfigResolved } from "../channel-config.js";

type ChannelConfig = SlackChannelConfigResolved | null | undefined;

/** A channel's `ackReaction` wins over the account and agent value; an empty one disables the ack. */
export function slackChannelAckReaction(
  cfg: OpenClawConfig,
  agentId: string,
  accountId: string,
  channelConfig: ChannelConfig,
): string {
  const channelAck = channelConfig?.ackReaction;
  if (channelAck !== undefined) {
    return channelAck.trim();
  }
  return resolveAckReaction(cfg, agentId, { channel: "slack", accountId });
}

/**
 * A room with `silentThreadReplies` lets an untagged thread reply (thread participation only) end
 * silent: the turn carries `SilentReplyPolicy: "allow"` and gets no ack reaction.
 */
export function slackSilentThreadReplies(
  channelConfig: ChannelConfig,
  isRoom: boolean,
  mentionSource: FinalizedMsgContext["MentionSource"],
): { policy?: "allow"; silentTurn: boolean } {
  if (
    !isRoom ||
    channelConfig?.silentThreadReplies !== true ||
    mentionSource !== "implicit_thread"
  ) {
    return { silentTurn: false };
  }
  return { policy: "allow", silentTurn: true };
}

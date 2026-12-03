import { resolveAckReaction } from "openclaw/plugin-sdk/channel-feedback";
import type { OpenClawConfig } from "openclaw/plugin-sdk/config-contracts";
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

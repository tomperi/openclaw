import type { Block, KnownBlock } from "@slack/web-api";
import { markdownToSlackMrkdwnChunks } from "./format.js";
import { SLACK_TEXT_LIMIT } from "./limits.js";
import { shouldUseSlackMarkdownBlock } from "./markdown-block.js";
import { truncateSlackText } from "./truncate.js";

export const SLACK_MAX_BLOCKS = 50;

function parseBlocksJson(raw: string) {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("blocks must be valid JSON");
  }
}

export function validateSlackBlocksArray(raw: unknown): (Block | KnownBlock)[] {
  if (!Array.isArray(raw)) {
    throw new Error("blocks must be an array");
  }
  if (raw.length === 0) {
    throw new Error("blocks must contain at least one block");
  }
  if (raw.length > SLACK_MAX_BLOCKS) {
    throw new Error(`blocks cannot exceed ${SLACK_MAX_BLOCKS} items`);
  }
  for (const block of raw) {
    if (!block || typeof block !== "object" || Array.isArray(block)) {
      throw new Error("each block must be an object");
    }
    const type = (block as { type?: unknown }).type;
    if (typeof type !== "string" || type.trim().length === 0) {
      throw new Error("each block must include a non-empty string type");
    }
  }
  return raw as (Block | KnownBlock)[];
}

export function parseSlackBlocksInput(raw: unknown): (Block | KnownBlock)[] | undefined {
  if (raw == null) {
    return undefined;
  }
  const parsed = typeof raw === "string" ? parseBlocksJson(raw) : raw;
  return validateSlackBlocksArray(parsed);
}

/**
 * Validated caller blocks, or a native `markdown` block for list-bearing text so Slack renders
 * nested lists; `autoMarkdownText` is then the converted mrkdwn fallback for notifications.
 */
export function resolveSlackSendBlocks(
  options: {
    blocks?: unknown;
    mediaUrl?: string;
    textIsSlackMrkdwn?: boolean;
    textIsSlackPlainText?: boolean;
    literalText?: boolean;
    autoMarkdownBlock?: false;
  },
  text: string,
): { blocks?: (Block | KnownBlock)[]; autoMarkdownText?: string } {
  if (options.blocks != null) {
    return { blocks: validateSlackBlocksArray(options.blocks) };
  }
  const autoUpgrade =
    !options.mediaUrl &&
    !options.textIsSlackMrkdwn &&
    !options.textIsSlackPlainText &&
    !options.literalText &&
    options.autoMarkdownBlock !== false &&
    shouldUseSlackMarkdownBlock(text);
  if (!autoUpgrade) {
    return {};
  }
  return {
    blocks: [{ type: "markdown", text } as unknown as Block],
    autoMarkdownText: truncateSlackText(
      markdownToSlackMrkdwnChunks(text, SLACK_TEXT_LIMIT).join("\n"),
      SLACK_TEXT_LIMIT,
    ),
  };
}

import { beforeEach, describe, expect, it } from "vitest";
import { createSlackSendTestClient } from "./blocks.test-helpers.js";

const { sendMessageSlack, setSlackDefaultSendIdentity } = await import("./send.js");
const SLACK_TEST_CFG = { channels: { slack: { botToken: "xoxb-test" } } };
let client: ReturnType<typeof createSlackSendTestClient>;
beforeEach(() => {
  client = createSlackSendTestClient();
  setSlackDefaultSendIdentity("default", undefined);
});
const send = (message: string, options: Partial<Parameters<typeof sendMessageSlack>[2]> = {}) =>
  sendMessageSlack("channel:C123", message, { cfg: SLACK_TEST_CFG, client, ...options });
const postedMessage = () => client.chat.postMessage.mock.calls[0]![0];

describe("sendMessageSlack markdown-block auto-upgrade", () => {
  it("sends list-bearing markdown as a native markdown block with converted fallback text", async () => {
    await send("Summary:\n- item one\n  - nested two");

    expect(client.chat.postMessage).toHaveBeenCalledTimes(1);
    const payload = postedMessage();
    expect(payload.blocks).toStrictEqual([
      { type: "markdown", text: "Summary:\n- item one\n  - nested two" },
    ]);
    expect(payload.text).toBe("Summary:\n\n• item one\n  ◦ nested two");
  });

  it("keeps the legacy text path for prose without lists", async () => {
    await send("**bold** but no list here");

    const payload = postedMessage();
    expect(payload.blocks).toBeUndefined();
    expect(payload.text).toBe("*bold* but no list here");
  });

  it("never auto-upgrades media captions", async () => {
    await send("- caption list", { mediaUrl: "https://files.example.com/pic.png" }).catch(
      () => undefined,
    );
    const calls = client.chat.postMessage.mock.calls as Array<Array<Record<string, unknown>>>;
    for (const call of calls) {
      expect(call[0]?.blocks).toBeUndefined();
    }
  });

  it("never auto-upgrades caller-flagged mrkdwn, plain or literal text", async () => {
    for (const flag of ["textIsSlackMrkdwn", "textIsSlackPlainText", "literalText"] as const) {
      client.chat.postMessage.mockClear();
      await send("- item\n  - nested", { [flag]: true });
      const blocks = (postedMessage().blocks ?? []) as Array<{ type?: string }>;
      expect(blocks.some((block) => block.type === "markdown")).toBe(false);
    }
  });

  it("keeps the fallback text within Slack's text limit for a long list", async () => {
    await send(`- item\n${"a".repeat(9000)}`);

    const payload = postedMessage();
    expect(payload.blocks).toHaveLength(1);
    expect(String(payload.text).length).toBeLessThanOrEqual(8000);
  });

  it("posts the markdown block for monitor replies that set authoredTextPlacement", async () => {
    await send("Summary:\n- one\n  - two", { authoredTextPlacement: "outside-blocks" });

    const payload = postedMessage();
    expect(payload.blocks).toStrictEqual([{ type: "markdown", text: "Summary:\n- one\n  - two" }]);
    expect(payload.mrkdwn).toBeUndefined();
  });

  it("falls back to plain text when Slack rejects the markdown block", async () => {
    client.chat.postMessage
      .mockRejectedValueOnce(
        Object.assign(new Error("invalid_blocks"), { data: { error: "invalid_blocks" } }),
      )
      .mockResolvedValue({ ok: true, ts: "171234.567", channel: "C123" });
    await send("- one\n  - two");

    expect(client.chat.postMessage).toHaveBeenCalledTimes(2);
    expect(client.chat.postMessage.mock.calls[1]![0].blocks).toBeUndefined();
  });

  it("never upgrades a mutable preview", async () => {
    await send("- one\n  - two", { autoMarkdownBlock: false });

    expect(postedMessage().blocks).toBeUndefined();
  });
});

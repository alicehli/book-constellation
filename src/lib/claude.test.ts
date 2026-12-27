import { beforeEach, describe, expect, it, vi } from "vitest";
import { askClaude } from "./claude";

/** Each entry is one call: how it ends, and whether the stream opened first */
type Call = { opened: boolean; message?: object; error?: Error };
const calls = vi.hoisted(() => ({ queue: [] as Call[], made: 0 }));

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      stream: () => {
        calls.made++;
        const { opened, message, error } = calls.queue.shift()!;
        return {
          on: (_event: string, listener: () => void) => { if (opened) listener(); },
          finalMessage: async () => { if (error) throw error; return message; },
        };
      },
    };
  },
}));

const request = { system: "s", prompt: "p", maxTokens: 10 };
const answer = (stop_reason: string) => ({ content: [{ type: "text", text: "hello" }], stop_reason });
const dropped: Call = { opened: true, error: new Error("overloaded") };

describe("askClaude", () => {
  beforeEach(() => {
    calls.made = 0;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    return () => vi.restoreAllMocks();
  });

  it("reports an answer cut off at the token limit", async () => {
    calls.queue = [{ opened: true, message: answer("max_tokens") }];
    expect(await askClaude(request)).toEqual({ text: "hello", truncated: true });
  });

  it("asks again when the stream breaks midway", async () => {
    calls.queue = [dropped, { opened: true, message: answer("end_turn") }];
    expect(await askClaude(request)).toEqual({ text: "hello", truncated: false });
  });

  it("gives up after a second broken stream", async () => {
    calls.queue = [dropped, dropped];
    await expect(askClaude(request)).rejects.toThrow("overloaded");
    expect(calls.made).toBe(2);
  });

  it("leaves failures before the stream opens to the SDK's own retries", async () => {
    calls.queue = [{ opened: false, error: new Error("bad key") }];
    await expect(askClaude(request)).rejects.toThrow("bad key");
    expect(calls.made).toBe(1);
  });
});

import Anthropic from "@anthropic-ai/sdk";

const DEFAULT_MODEL = "claude-sonnet-4-6";

export interface ClaudeRequest {
  system: string;
  prompt: string;
  maxTokens: number;
}

export interface ClaudeAnswer {
  text: string;
  /** The answer hit maxTokens, so its end is missing */
  truncated: boolean;
}

/** The one way server routes call Claude. Throws the SDK's error once its retries run out. */
export async function askClaude({ system, prompt, maxTokens }: ClaudeRequest): Promise<ClaudeAnswer> {
  const client = new Anthropic({ maxRetries: 4 });

  const attempt = async (retryIfInterrupted: boolean): Promise<ClaudeAnswer> => {
    let streaming = false;
    const stream = client.messages.stream({
      model: process.env.CLAUDE_MODEL ?? DEFAULT_MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: prompt }],
    });
    stream.on("connect", () => { streaming = true; });

    try {
      const message = await stream.finalMessage();
      const text = message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
      return { text, truncated: message.stop_reason === "max_tokens" };
    } catch (err) {
      // The SDK retries only until the stream opens; a drop after that is ours to retry
      if (!streaming || !retryIfInterrupted) throw err;
      console.warn("Claude's answer was interrupted, asking again:", err);
      return attempt(false);
    }
  };

  return attempt(true);
}

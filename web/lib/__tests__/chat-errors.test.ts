import { friendlyChatError } from "../chat-errors";

describe("friendlyChatError", () => {
  it("turns the embedding timeout from the screenshot into plain words", () => {
    const raw = JSON.stringify({
      error: "Chat backend failed",
      detail: "Embedding request timed out after 15000ms (endpoint: https://api.vlincta.com/openai/embeddings)",
      hint: "Upstream service timeout.",
    });
    expect(friendlyChatError(raw)).toBe("The publications search is busy and didn't answer in time. Try again in a moment.");
  });

  it("does not blame the reader's sign-in when Vlincta refuses the app's key", () => {
    const raw =
      "This request carried no valid credentials. Sign in again, then retry with a current bearer token.";
    expect(friendlyChatError(raw)).toMatch(/key for the AI service was refused/);
    expect(friendlyChatError(JSON.stringify({ error: "Chat backend failed", detail: `Embedding request failed (401): ${raw}` }))).toMatch(
      /key for the AI service was refused/,
    );
  });

  it("covers sign-in, model timeouts, Qdrant and anything else", () => {
    expect(friendlyChatError('{"error":"Sign in to use JW Research."}')).toMatch(/sign in again/);
    expect(friendlyChatError("Upstream LLM timed out. Verify LLM_URL")).toMatch(/took too long/);
    expect(friendlyChatError('{"error":"Chat backend failed","detail":"Qdrant search failed with status 401"}')).toMatch(/index couldn't be reached/);
    expect(friendlyChatError("")).toBe("The answer could not be fetched. Try again in a moment.");
    expect(friendlyChatError("{not json")).toBe("The answer could not be fetched. Try again in a moment.");
  });
});

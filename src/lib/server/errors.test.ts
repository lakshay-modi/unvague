/** Failed AI calls log the error's name and status only, never the model's text or the request. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { JSONParseError } from "ai";

const QUOTE = "Mehta & Associates need a complete redesign of our existing website";
const parseError = () => new JSONParseError({ text: `{"items":[{"quote":"${QUOTE}"`, cause: new Error(`Unexpected end of JSON: ${QUOTE}`) });

vi.mock("@/lib/ai/run", async (orig) => ({ ...(await orig<object>()), runModel: vi.fn(async () => { throw parseError(); }) }));
vi.mock("ai", async (orig) => ({ ...(await orig<object>()), generateText: vi.fn(async () => { throw parseError(); }) }));

const logged = (spy: ReturnType<typeof vi.spyOn>) => JSON.stringify(spy.mock.calls);

afterEach(() => vi.restoreAllMocks());

describe("error logging", () => {
  it("the analyze route logs only JSONParseError, never the request quote", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { POST } = await import("@/app/api/analyze/route");
    await POST(new Request("http://localhost/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sources: [{ id: "t", name: "t", kind: "text", text: `Dear Sir, ${QUOTE}. Budget Rs 90,000.` }] }) }));
    expect(spy).toHaveBeenCalled();
    expect(logged(spy)).toContain("AI_JSONParseError");
    expect(logged(spy)).not.toContain("Mehta");
    expect(logged(spy)).not.toContain("redesign");
  });

  it("romanisation logs only the error name", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { romanise } = await import("./romanize");
    await romanise(["मुझे वेबसाइट चाहिए", QUOTE]);
    expect(spy).toHaveBeenCalled();
    expect(logged(spy)).not.toContain("Mehta");
  });

  it("names the HTTP status when there is one", async () => {
    const { errorInfo } = await import("./errors");
    expect(errorInfo(Object.assign(new Error(QUOTE), { name: "AI_APICallError", statusCode: 429 }))).toBe("AI_APICallError (HTTP 429)");
  });
});

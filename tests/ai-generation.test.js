const assert = require("node:assert/strict");
const test = require("node:test");
const { generateTestCases, parseCases } = require("../src/main/ai-generation");

const generatedCase = {
  title: "Reject an invalid email address",
  type: "Negative",
  criterion: "AC2",
  steps: ["Open the sign-up form", "Enter an invalid email", "Submit the form"],
  expected: "The form explains that the email address is invalid.",
};

function providerResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

test("parses and normalizes a JSON test-case response", () => {
  const cases = parseCases(`\`\`\`json\n${JSON.stringify({ cases: [generatedCase] })}\n\`\`\``);
  assert.deepEqual(cases, [generatedCase]);
});

test("rejects malformed and out-of-range AI responses", () => {
  assert.throws(() => parseCases("not json"), /invalid JSON/i);
  assert.throws(() => parseCases('{"cases":[]}'), /between 1 and 25/i);
  assert.throws(() => parseCases(JSON.stringify({ cases: [{ ...generatedCase, steps: [] }] })), /steps/i);
});

test("sends the story to Claude and validates its response", async () => {
  let requestUrl = "";
  let requestOptions;
  const cases = await generateTestCases({
    provider: "claude",
    model: "claude-test-model",
    apiKey: "test-secret",
    storyText: "As a user, I can sign up. AC2: invalid email is rejected.",
    generationPrompt: "Include validation",
    targetUrl: "https://user:password@app.example.test/checkout?token=secret#session",
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return providerResponse({ content: [{ type: "text", text: JSON.stringify({ cases: [generatedCase] }) }] });
    },
  });

  assert.equal(requestUrl, "https://api.anthropic.com/v1/messages");
  assert.equal(requestOptions.headers["x-api-key"], "test-secret");
  const body = JSON.parse(requestOptions.body);
  assert.equal(body.model, "claude-test-model");
  assert.match(body.messages[0].content, /AC2: invalid email is rejected/);
  assert.match(body.messages[0].content, /Include validation/);
  assert.match(body.messages[0].content, /https:\/\/app\.example\.test\/checkout/);
  assert.doesNotMatch(body.messages[0].content, /password|token=secret|#session/);
  assert.deepEqual(cases, [generatedCase]);
});

test("sends Gemini requests to the configured model endpoint", async () => {
  let requestUrl = "";
  let requestOptions;
  await generateTestCases({
    provider: "gemini",
    model: "gemini-test-model",
    apiKey: "test-secret",
    storyText: "Story and acceptance criteria",
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return providerResponse({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ cases: [generatedCase] }) }] } }],
      });
    },
  });

  assert.equal(requestUrl, "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent");
  assert.equal(requestOptions.headers["x-goog-api-key"], "test-secret");
  assert.equal(JSON.parse(requestOptions.body).generationConfig.responseMimeType, "application/json");
});

test("reports missing story content before making a provider request", async () => {
  let requested = false;
  await assert.rejects(() => generateTestCases({
    provider: "claude",
    apiKey: "test-secret",
    storyText: "",
    fetchImpl: async () => { requested = true; },
  }), /add the story description/i);
  assert.equal(requested, false);
});

test("reports oversized combined prompts before making a provider request", async () => {
  let requested = false;
  await assert.rejects(() => generateTestCases({
    provider: "claude",
    apiKey: "test-secret",
    storyText: "A".repeat(30000),
    fetchImpl: async () => { requested = true; },
  }), /too large to send together/i);
  assert.equal(requested, false);
});

test("reports provider authentication failures without exposing response bodies", async () => {
  await assert.rejects(() => generateTestCases({
    provider: "gemini",
    apiKey: "test-secret",
    storyText: "Story",
    fetchImpl: async () => providerResponse({ error: "sensitive provider response" }, 401),
  }), /rejected the API key/i);
});

test("loads the Copilot SDK with a scoped in-process runtime", async () => {
  const { CopilotClient, RuntimeConnection } = await import("@microsoft/copilot-sdk");
  const client = new CopilotClient({
    mode: "empty",
    runtime: RuntimeConnection.forInProcess({ baseDirectory: process.cwd() }),
  });
  assert.equal(typeof client.createSession, "function");
});

const assert = require("node:assert/strict");
const test = require("node:test");
const { parseActionPlan, parseEvaluation, runTestCases } = require("../src/main/ai-execution");

test("parses a limited semantic browser action", () => {
  const actions = parseActionPlan(JSON.stringify({
    actions: [{
      type: "click",
      locator: { by: "role", role: "button", name: "Continue" },
    }],
  }));
  assert.deepEqual(actions, [{
    type: "click",
    locator: { by: "role", role: "button", name: "Continue" },
  }]);
});

test("rejects arbitrary or unsupported browser actions", () => {
  assert.throws(() => parseActionPlan('{"actions":[{"type":"navigate","url":"https://other.example"}]}'), /unsupported browser action/i);
  assert.throws(() => parseActionPlan('{"actions":[{"type":"click","locator":{"by":"css","name":"button"}}]}'), /unsupported locator/i);
});

test("parses an AI evaluation into a persisted result status", () => {
  assert.deepEqual(parseEvaluation('{"verdict":"passed","reason":"The confirmation appears."}'), {
    status: "Passed",
    note: "The confirmation appears.",
  });
});

test("blocks security cases without opening a browser or contacting AI", async () => {
  const results = await runTestCases({
    authorizationConfirmed: true,
    targetUrl: "https://app.example.test",
    cases: [{
      id: "TC-001",
      title: "Check for SQL injection",
      type: "Security",
      steps: ["Enter SQL payload"],
      expected: "Input is safe",
    }],
    aiOptions: {},
  });
  assert.deepEqual(results, [{
    caseId: "TC-001",
    status: "Blocked",
    note: "Security, destructive, financial, or message-sending tests are not run automatically.",
  }]);

  await assert.rejects(() => runTestCases({
    authorizationConfirmed: true,
    targetUrl: "javascript:alert(1)",
    cases: [{ id: "TC-002", title: "Smoke", type: "Functional", steps: ["Check page"], expected: "Page loads" }],
    aiOptions: {},
  }), /HTTP or HTTPS/i);
});

test("requires explicit authorization and limits batch size", async () => {
  await assert.rejects(() => runTestCases({
    targetUrl: "https://app.example.test",
    cases: [{ id: "TC-001", title: "Smoke", type: "Functional", steps: ["Open page"], expected: "Page loads" }],
  }), /confirm that you are authorized/i);
  await assert.rejects(() => runTestCases({
    authorizationConfirmed: true,
    targetUrl: "https://app.example.test",
    cases: Array.from({ length: 4 }, (_, index) => ({
      id: `TC-${index + 1}`,
      title: "Smoke",
      type: "Functional",
      steps: ["Open page"],
      expected: "Page loads",
    })),
  }), /between 1 and 3/i);
});

test("runs a bounded browser action and records an AI result", async () => {
  const replies = [
    '{"actions":[{"type":"click","locator":{"by":"role","role":"button","name":"Continue"}}]}',
    '{"verdict":"passed","reason":"The welcome message is visible."}',
  ];
  let actionsExecuted = 0;
  class MockBrowserWindow {
    constructor(options) {
      this.options = options;
      this.destroyed = false;
      this.webContents = {
        session: {
          setPermissionRequestHandler() {},
          setPermissionCheckHandler() {},
          on() {},
        },
        setWindowOpenHandler() {},
        on() {},
        executeJavaScript: async (script) => {
          if (script.includes("function performPageAction")) {
            actionsExecuted += 1;
            return { ok: true };
          }
          return {
            title: "Test app",
            sameOrigin: true,
            text: "Welcome",
            controls: [],
          };
        },
      };
    }
    async loadURL(url) { this.loadedUrl = url; }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; }
  }

  const results = await runTestCases({
    authorizationConfirmed: true,
    targetUrl: "https://app.example.test/start",
    browserWindowClass: MockBrowserWindow,
    aiOptions: {
      provider: "claude",
      apiKey: "test-secret",
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ content: [{ type: "text", text: replies.shift() }] }),
      }),
    },
    cases: [{
      id: "TC-001",
      title: "Display the welcome message",
      type: "Functional",
      steps: ["Click the Continue button"],
      expected: "The welcome message appears.",
    }],
  });

  assert.deepEqual(results, [{
    caseId: "TC-001",
    status: "Passed",
    note: "AI assessment: The welcome message is visible.",
  }]);
  assert.equal(actionsExecuted, 1);
});

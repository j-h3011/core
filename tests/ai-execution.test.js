const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  createPlaywrightMcpConfig,
  createPlaywrightPermissionHandler,
  parseActionPlan,
  parseEvaluation,
  runTestCases,
} = require("../src/main/ai-execution");

test("configures Playwright MCP with an isolated browser and only UI tools", () => {
  const headed = createPlaywrightMcpConfig(true);
  const headless = createPlaywrightMcpConfig(false);

  assert.equal(headed.server.command, "node");
  assert.match(headed.server.args[0], /@playwright[\\/]mcp[\\/]cli\.js$/);
  assert.ok(headed.server.args.includes("--isolated"));
  assert.ok(headed.server.args.includes("--no-webmcp"));
  assert.ok(!headed.server.args.includes("--headless"));
  assert.ok(headless.server.args.includes("--headless"));
  assert.ok(headed.availableTools.includes("mcp:playwright-browser_snapshot"));
  assert.ok(headed.availableTools.includes("mcp:playwright-browser_type"));
  assert.ok(headed.server.tools.includes("browser_take_screenshot"));
  assert.ok(!headed.availableTools.some((name) => /evaluate|run_code|file_upload|network/.test(name)));

  const evidenceDirectory = path.resolve("evidence-output");
  const withEvidence = createPlaywrightMcpConfig(true, evidenceDirectory);
  assert.equal(withEvidence.server.cwd, evidenceDirectory);
  assert.ok(withEvidence.server.args.includes(evidenceDirectory));
});

test("approves only Playwright tools and URL access for the confirmed origin", () => {
  const authorize = createPlaywrightPermissionHandler(new URL("https://app.example.test/start"));

  assert.deepEqual(authorize({
    kind: "mcp",
    serverName: "playwright",
    toolName: "playwright-browser_navigate",
    args: { url: "https://app.example.test/tasks" },
  }), { kind: "approve-once" });
  assert.deepEqual(authorize({
    kind: "url",
    url: "https://app.example.test/tasks",
  }), { kind: "approve-once" });

  const denied = {
    kind: "reject",
    feedback: "Only approved Playwright actions for the confirmed test origin are permitted.",
  };
  assert.deepEqual(authorize({
    kind: "mcp",
    serverName: "playwright",
    toolName: "browser_navigate",
    args: { url: "https://other.example/" },
  }), denied);
  assert.deepEqual(authorize({
    kind: "mcp",
    serverName: "another-server",
    toolName: "browser_snapshot",
  }), denied);
  assert.deepEqual(authorize({
    kind: "url",
    url: "https://other.example/",
  }), denied);
  assert.deepEqual(authorize({
    kind: "url",
    url: "https://app.example.test/",
    requestSandboxBypass: true,
  }), denied);
});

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

test("parses Enter as the only supported keyboard action", () => {
  assert.deepEqual(parseActionPlan(JSON.stringify({
    actions: [{
      type: "press",
      key: "Enter",
      locator: { by: "placeholder", name: "What needs to be done?" },
    }],
  })), [{
    type: "press",
    key: "Enter",
    locator: { by: "placeholder", name: "What needs to be done?" },
  }]);
  assert.throws(() => parseActionPlan(JSON.stringify({
    actions: [{
      type: "press",
      key: "Tab",
      locator: { by: "placeholder", name: "What needs to be done?" },
    }],
  })), /unsupported key action/i);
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

test("presses Enter on the focused task input and records an AI result", async () => {
  const replies = [
    '{"actions":[{"type":"fill","locator":{"by":"placeholder","name":"What needs to be done?"},"value":"Buy groceries"},{"type":"press","key":"Enter","locator":{"by":"placeholder","name":"What needs to be done?"}}]}',
    '{"verdict":"passed","reason":"The task appears in the list."}',
  ];
  const inputEvents = [];
  class MockBrowserWindow {
    constructor() {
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
            return script.includes('"type":"press"')
              ? { ok: true, pressEnter: true }
              : { ok: true };
          }
          return {
            title: "TodoMVC",
            sameOrigin: true,
            text: "Buy groceries",
            controls: [],
          };
        },
        sendInputEvent: (event) => inputEvents.push(event),
      };
    }
    async loadURL(url) { this.loadedUrl = url; }
    async capturePage() { return { toPNG: () => Buffer.from("test-screenshot") }; }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; }
  }

  const evidenceDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "quality-run-integration-"));
  try {
    const results = await runTestCases({
      authorizationConfirmed: true,
      targetUrl: "https://app.example.test",
      browserWindowClass: MockBrowserWindow,
      evidence: { folder: evidenceDirectory, screenshots: true },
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
        title: "Add a task",
        type: "Functional",
        steps: ["Enter a task and press Enter to add it"],
        expected: "The task appears in the list.",
      }],
    });

    assert.equal(results.length, 1);
    assert.equal(results[0].caseId, "TC-001");
    assert.equal(results[0].status, "Passed");
    assert.ok(fs.existsSync(results[0].evidence.reportPath));
    assert.ok(fs.existsSync(results[0].evidence.screenshotPath));
    assert.match(fs.readFileSync(results[0].evidence.reportPath, "utf8"), /!\[Final page screenshot\]/);
    assert.deepEqual(inputEvents, [
      { type: "keyDown", keyCode: "ENTER" },
      { type: "keyUp", keyCode: "ENTER" },
    ]);
  } finally {
    fs.rmSync(evidenceDirectory, { recursive: true, force: true });
  }
});

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const {
  createPlaywrightSpec,
  generateAutomations,
  parseAutomationActions,
} = require("../src/main/ai-automation");

const scenario = {
  id: "TC-001",
  title: "Add a task",
  type: "Functional",
  steps: ["Enter a task and submit it"],
  expected: "The task appears in the list.",
};

const actions = [
  {
    type: "fill",
    locator: { by: "placeholder", name: "What needs to be done?" },
    value: "Buy groceries",
  },
  {
    type: "press",
    key: "Enter",
    locator: { by: "placeholder", name: "What needs to be done?" },
  },
  { type: "assertText", text: "Buy groceries", shouldExist: true },
];

test("parses safe Playwright actions and rejects unsupported or blocked actions", () => {
  assert.deepEqual(parseAutomationActions(JSON.stringify({ actions })), actions);
  assert.throws(() => parseAutomationActions(JSON.stringify({
    actions: [{ type: "evaluate", code: "process.exit()" }],
  })), /unsupported automation action/i);
  assert.throws(() => parseAutomationActions(JSON.stringify({
    actions: [{ type: "click", locator: { by: "role", role: "button", name: "Delete account" } }],
  })), /blocked action/i);
  assert.throws(() => parseAutomationActions(JSON.stringify({
    actions: [{
      type: "fill",
      locator: { by: "label", name: "Password" },
      value: "synthetic",
    }],
  })), /credential field/i);
  assert.throws(() => parseAutomationActions(JSON.stringify({
    actions: [{ type: "press", key: "Tab", locator: { by: "text", name: "Continue" } }],
  })), /unsupported key action/i);
});

test("compiles an action plan to valid Playwright Test source", () => {
  const source = createPlaywrightSpec(scenario, "https://app.example.test/tasks", actions);
  assert.match(source, /getByPlaceholder\("What needs to be done\?"/);
  assert.match(source, /await expect\(page\.getByText\("Buy groceries"/);
  assert.match(source, /page\.goto\("https:\/\/app\.example\.test\/tasks"\)/);
  assert.doesNotThrow(() => new vm.Script(source));
});

test("generates one non-overwriting automation file per selected scenario", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "quality-automation-"));
  const existingFile = path.join(directory, "TC-001-add-a-task.spec.js");
  fs.writeFileSync(existingFile, "preserve this file", "utf8");
  let requests = 0;
  try {
    const result = await generateAutomations({
      directory,
      targetUrl: "https://app.example.test/tasks",
      cases: [scenario],
      aiOptions: {
        provider: "claude",
        apiKey: "test-secret",
        fetchImpl: async () => {
          requests += 1;
          return {
            ok: true,
            status: 200,
            json: async () => ({ content: [{ type: "text", text: JSON.stringify({ actions }) }] }),
          };
        },
      },
    });

    assert.equal(requests, 1);
    assert.equal(result.directory, directory);
    assert.equal(result.files.length, 1);
    assert.match(result.files[0], /TC-001-Add-a-task-2\.spec\.js$/);
    assert.equal(fs.readFileSync(existingFile, "utf8"), "preserve this file");
    assert.match(fs.readFileSync(result.files[0], "utf8"), /@playwright\/test/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("does not ask AI to automate security scenarios", async () => {
  let requested = false;
  await assert.rejects(() => generateAutomations({
    directory: os.tmpdir(),
    targetUrl: "https://app.example.test",
    cases: [{ ...scenario, type: "Security" }],
    aiOptions: {
      provider: "claude",
      apiKey: "test-secret",
      fetchImpl: async () => {
        requested = true;
        throw new Error("unexpected request");
      },
    },
  }), /cannot be automated/i);
  assert.equal(requested, false);
});

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createEvidencePaths, writeRunReport } = require("../src/main/run-evidence");

test("writes a Markdown run report linked to the captured screenshot", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "quality-run-evidence-"));
  try {
    const paths = createEvidencePaths(directory, "../TC-001", true);
    fs.writeFileSync(paths.screenshotPath, Buffer.from("png"));
    const evidence = writeRunReport(paths, {
      id: "TC-001",
      title: "Add a task",
      steps: ["Enter a task and submit it"],
      expected: "The task appears.",
    }, {
      status: "Passed",
      note: "The task appears in the list.",
    }, "https://app.example.test/tasks", "");

    const report = fs.readFileSync(evidence.reportPath, "utf8");
    assert.equal(path.dirname(evidence.reportPath), directory);
    assert.equal(evidence.screenshotPath, paths.screenshotPath);
    assert.match(report, /# TC-001: Add a task/);
    assert.match(report, /!\[Final page screenshot\]\(\.\/TC-001-/);
    assert.match(report, /Enter a task and submit it/);
    assert.match(report, /The task appears in the list/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("reports when a requested screenshot could not be captured", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "quality-run-evidence-"));
  try {
    const paths = createEvidencePaths(directory, "TC-002", true);
    const evidence = writeRunReport(paths, {
      id: "TC-002",
      title: "Check unavailable page",
      steps: ["Open the page"],
      expected: "The page is available.",
    }, {
      status: "Blocked",
      note: "The browser did not open.",
    }, "https://app.example.test", "");

    assert.equal(evidence.screenshotPath, "");
    assert.match(evidence.screenshotError, /did not open a browser/i);
    assert.match(fs.readFileSync(evidence.reportPath, "utf8"), /Screenshot unavailable:/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

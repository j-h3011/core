const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");

function safeStem(value) {
  return String(value || "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "test-case";
}

function createEvidencePaths(folder, caseId, screenshots) {
  const directory = path.resolve(folder);
  fs.mkdirSync(directory, { recursive: true });
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
  const base = `${safeStem(caseId)}-${runId}`;
  return {
    directory,
    reportPath: path.join(directory, `${base}.md`),
    screenshotPath: screenshots ? path.join(directory, `${base}.png`) : "",
  };
}

function escapeMarkdown(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/[\\`*_{}\[\]()#+!|>~]/g, "\\$&");
}

function writeRunReport(paths, testCase, outcome, targetUrl, screenshotError) {
  const screenshotExists = !!paths.screenshotPath && fs.existsSync(paths.screenshotPath);
  const screenshotMessage = screenshotExists
    ? ""
    : (screenshotError || (paths.screenshotPath ? "No screenshot was captured because the test did not open a browser." : ""));
  const lines = [
    `# ${escapeMarkdown(testCase.id)}: ${escapeMarkdown(testCase.title)}`,
    "",
    `- Status: **${escapeMarkdown(outcome.status)}**`,
    `- Run time: ${new Date().toISOString()}`,
    `- Target: ${escapeMarkdown(targetUrl)}`,
    `- Assessment: ${escapeMarkdown(outcome.note)}`,
    "",
    "## Steps",
    ...testCase.steps.map((step, index) => `${index + 1}. ${escapeMarkdown(step)}`),
    "",
    "## Expected result",
    escapeMarkdown(testCase.expected),
    "",
    "## Evidence",
    screenshotExists
      ? `![Final page screenshot](./${path.basename(paths.screenshotPath)})`
      : (screenshotMessage
        ? `Screenshot unavailable: ${escapeMarkdown(screenshotMessage)}`
        : "No screenshot was requested for this run."),
    "",
  ];
  fs.writeFileSync(paths.reportPath, lines.join("\n"), "utf8");
  return {
    reportPath: paths.reportPath,
    screenshotPath: screenshotExists ? paths.screenshotPath : "",
    screenshotError: screenshotMessage,
  };
}

module.exports = {
  createEvidencePaths,
  writeRunReport,
};

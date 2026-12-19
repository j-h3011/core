# Quality Engineering Core

Electron desktop app with Testing and Self Heal workflows. Testing is an AI-first local hub for Jira tickets, Markdown stories, and blank workspaces. It keeps work-item history, generation prompts, AI-created cases, and run results together on this device. AI test-case generation and execution support GitHub Copilot, Claude, and Gemini. Story/focus content is sent during explicit generation; during a confirmed run, visible page text and selected case details are sent to the configured provider. GitHub Copilot test execution uses Playwright MCP to inspect the live page and choose actions from test goals; Claude and Gemini use the built-in bounded runner. Browser runs require an authorized non-production target and use an isolated browser. Security, password, destructive, financial, and message-sending tests are blocked. Pass/fail results are AI assessments, not deterministic assertions. Jira issue import is not connected yet, so Jira story details must be pasted into the work item. Self Heal accepts hosted report links from any format, but does not parse them yet.

## Run it
1. Install Node.js (LTS) from nodejs.org
2. In this folder: `npm install`
3. Install the Playwright Chromium browser: `npx playwright install chromium`
4. Then: `npm start`

GitHub Copilot generation requires a signed-in GitHub Copilot CLI account (`copilot login`). Claude and Gemini require their API keys to be saved in Settings; keys are encrypted with Electron `safeStorage`.

Each AI test run creates a Markdown report in the Evidence folder (defaults to the app's user-data folder). Enable final-page screenshots in Settings to include a screenshot in the report and Testing hub.

Select test cases and choose **Automate selected** to generate one bounded Playwright Test `.spec.js` file per scenario in the Automation Directory configured in Settings. Generated files are not run by the app; the target project needs `@playwright/test` installed to execute them.

## Layout
- `src/main/main.js`: opens the app window
- `src/main/preload.js`: safe bridge from the window to the main process
- `src/main/ai-execution.js`: bounded AI-assisted browser execution
- `src/renderer/index.html`: Home, Testing and Self Heal screens, including light and dark themes
- `demo-test-spec.md`: sample Markdown story with acceptance criteria for the Testing page

## Screenshots

### Home

| Light theme | Dark theme |
| --- | --- |
| ![Home in light theme](screenshots/home-light.png) | ![Home in dark theme](screenshots/home-dark.png) |

### Testing

![Testing workflow with sample scenarios](screenshots/testing.png)

### Self Heal

![Self Heal report link and sample repair proposal](screenshots/self-heal.png)

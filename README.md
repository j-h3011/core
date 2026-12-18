# Quality Engineering Core

Electron desktop app with Testing and Self Heal workflows. The current workflows use sample data; Jira, report ingestion, Copilot and Playwright integrations are not connected yet. Self Heal accepts hosted report links from any format, but does not parse them yet.

## Run it
1. Install Node.js (LTS) from nodejs.org
2. In this folder: `npm install`
3. Then: `npm start`

## Layout
- `src/main/main.js`: opens the app window
- `src/main/preload.js`: safe bridge from the window to the main process
- `src/renderer/index.html`: Home, Testing and Self Heal screens, including light and dark themes

## Screenshots

### Home

| Light theme | Dark theme |
| --- | --- |
| ![Home in light theme](screenshots/home-light.png) | ![Home in dark theme](screenshots/home-dark.png) |

### Testing

![Testing workflow with sample scenarios](screenshots/testing.png)

### Self Heal

![Self Heal report link and sample repair proposal](screenshots/self-heal.png)

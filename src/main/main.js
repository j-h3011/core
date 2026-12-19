const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const { generateAutomations } = require("./ai-automation");
const { generateTestCases } = require("./ai-generation");
const { runTestCases } = require("./ai-execution");

const DEFAULTS = {
  provider: "copilot",
  models: { copilot: "", claude: "", gemini: "" },
  platform: { netrcFolder: "", environments: [] },
  browser: { mode: "bundled", headless: false },
  automation: { directory: "" },
  evidence: { folder: "", screenshots: true },
};

const cfgPath = () => path.join(app.getPath("userData"), "config.json");

function merge(base, extra) {
  const out = JSON.parse(JSON.stringify(base));
  for (const k of Object.keys(extra || {})) {
    if (k === "secrets") continue;
    const v = extra[k];
    const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
    out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v;
  }
  return out;
}

function readRaw() {
  try {
    return JSON.parse(fs.readFileSync(cfgPath(), "utf8"));
  } catch {
    return {};
  }
}

function resolveEvidenceFile(targetPath, expectedExtension, config) {
  if (typeof targetPath !== "string" || !targetPath || targetPath.length > 4096) return null;
  const resolvedPath = path.resolve(targetPath);
  if (path.extname(resolvedPath).toLowerCase() !== expectedExtension) return null;
  const roots = [
    config.evidence && config.evidence.folder,
    path.join(app.getPath("userData"), "evidence"),
  ].filter((folder) => typeof folder === "string" && folder);
  for (const root of roots) {
    try {
      const realRoot = fs.realpathSync(path.resolve(root));
      const realPath = fs.realpathSync(resolvedPath);
      const relative = path.relative(realRoot, realPath);
      if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) continue;
      if (!fs.statSync(realPath).isFile()) continue;
      return realPath;
    } catch {
      continue;
    }
  }
  return null;
}

const hasKeys = (secrets) => ({ claude: !!secrets.claude, gemini: !!secrets.gemini });

function aiProviderOptions(raw, config, action) {
  const provider = config.provider;
  let apiKey = "";
  if (provider === "claude" || provider === "gemini") {
    const encryptedKey = raw.secrets && raw.secrets[provider];
    if (!encryptedKey) {
      throw new Error(`Add your ${provider === "claude" ? "Claude" : "Gemini"} API key in Settings before ${action}.`);
    }
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("This computer can't unlock the saved API key. Re-enter it in Settings.");
    }
    try {
      apiKey = safeStorage.decryptString(Buffer.from(encryptedKey, "base64"));
    } catch {
      throw new Error("Couldn't unlock the saved API key. Re-enter it in Settings.");
    }
  }
  return {
    provider,
    model: config.models && config.models[provider],
    apiKey,
    copilotDataPath: path.join(app.getPath("home"), ".copilot"),
  };
}

ipcMain.handle("config:load", () => {
  const raw = readRaw();
  return { config: merge(DEFAULTS, raw), hasKey: hasKeys(raw.secrets || {}), file: cfgPath() };
});

ipcMain.handle("evidence:preview", (_event, targetPath) => {
  const config = merge(DEFAULTS, readRaw());
  const file = resolveEvidenceFile(targetPath, ".png", config);
  if (!file) return { ok: false, error: "That screenshot is unavailable." };
  try {
    if (fs.statSync(file).size > 12 * 1024 * 1024) return { ok: false, error: "That screenshot is too large to preview." };
    const data = fs.readFileSync(file);
    return { ok: true, dataUrl: `data:image/png;base64,${data.toString("base64")}` };
  } catch {
    return { ok: false, error: "Couldn't read that screenshot." };
  }
});

ipcMain.handle("evidence:open-report", async (_event, targetPath) => {
  const config = merge(DEFAULTS, readRaw());
  const file = resolveEvidenceFile(targetPath, ".md", config);
  if (!file) return { ok: false, error: "That Markdown report is unavailable." };
  try {
    const error = await shell.openPath(file);
    return error ? { ok: false, error: "Couldn't open the Markdown report." } : { ok: true };
  } catch {
    return { ok: false, error: "Couldn't open the Markdown report." };
  }
});

ipcMain.handle("app:open-external", async (_event, target) => {
  if (typeof target !== "string") return { ok: false, error: "That address is invalid." };
  let url;
  try { url = new URL(target); } catch { return { ok: false, error: "Enter a valid web address." }; }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "Only HTTP and HTTPS addresses can be opened." };
  }
  try {
    await shell.openExternal(url.href);
    return { ok: true };
  } catch {
    return { ok: false, error: "Couldn't open that address in your browser." };
  }
});

ipcMain.handle("ai:generate-test-cases", async (_event, payload) => {
  try {
    const raw = readRaw();
    const config = merge(DEFAULTS, raw);
    const providerOptions = aiProviderOptions(raw, config, "generating test cases");
    const cases = await generateTestCases({
      ...(payload || {}),
      ...providerOptions,
    });
    const labels = { copilot: "GitHub Copilot", claude: "Claude", gemini: "Gemini" };
    return { ok: true, provider: providerOptions.provider, providerLabel: labels[providerOptions.provider], cases };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Test-case generation failed. Try again.",
    };
  }
});

ipcMain.handle("ai:run-test-cases", async (_event, payload) => {
  try {
    const raw = readRaw();
    const config = merge(DEFAULTS, raw);
    if (config.browser.mode === "chrome") {
      return { ok: false, error: "AI test execution currently supports the built-in browser. Select it in Settings and try again." };
    }
    const providerOptions = aiProviderOptions(raw, config, "running AI test cases");
    const results = await runTestCases({
      authorizationConfirmed: payload && payload.authorizationConfirmed,
      targetUrl: payload && payload.targetUrl,
      cases: payload && payload.cases,
      showBrowser: !config.browser.headless,
      aiOptions: providerOptions,
      evidence: {
        folder: config.evidence.folder || path.join(app.getPath("userData"), "evidence"),
        screenshots: config.evidence.screenshots !== false,
      },
    });
    const labels = { copilot: "GitHub Copilot", claude: "Claude", gemini: "Gemini" };
    return { ok: true, providerLabel: labels[providerOptions.provider], results };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "AI test execution failed. Try again.",
    };
  }
});

ipcMain.handle("ai:generate-automations", async (_event, payload) => {
  try {
    if (!payload || payload.authorizationConfirmed !== true) {
      return { ok: false, error: "Confirm that you are authorized to automate this non-production target." };
    }
    const raw = readRaw();
    const config = merge(DEFAULTS, raw);
    const providerOptions = aiProviderOptions(raw, config, "generating Playwright automation");
    const result = await generateAutomations({
      targetUrl: payload.targetUrl,
      cases: payload.cases,
      directory: config.automation.directory,
      aiOptions: providerOptions,
    });
    const labels = { copilot: "GitHub Copilot", claude: "Claude", gemini: "Gemini" };
    return { ok: true, providerLabel: labels[providerOptions.provider], ...result };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Playwright automation generation failed. Try again.",
    };
  }
});

ipcMain.handle("config:save", (_e, payload) => {
  try {
    const raw = readRaw();
    const secrets = raw.secrets || {};
    const keys = (payload && payload.keys) || {};
    for (const p of ["claude", "gemini"]) {
      const k = keys[p];
      if (typeof k === "string" && k.trim()) {
        if (!safeStorage.isEncryptionAvailable()) {
          return { ok: false, error: "This computer can't encrypt the key, so it was not saved." };
        }
        secrets[p] = safeStorage.encryptString(k.trim()).toString("base64");
      }
    }
    const config = merge(DEFAULTS, (payload && payload.config) || {});
    fs.mkdirSync(path.dirname(cfgPath()), { recursive: true });
    fs.writeFileSync(cfgPath(), JSON.stringify({ ...config, secrets }, null, 2));
    return { ok: true, hasKey: hasKeys(secrets) };
  } catch (e) {
    return { ok: false, error: "Couldn't save the settings file." };
  }
});

ipcMain.handle("dialog:folder", async () => {
  const r = await dialog.showOpenDialog({ properties: ["openDirectory", "createDirectory"] });
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});

// Lists netrc-style files in a folder. Passwords are never read back to the window.
ipcMain.handle("netrc:list", (_e, folder) => {
  try {
    if (!folder || !fs.statSync(folder).isDirectory()) return { files: [], error: "That folder can't be found." };
    const files = [];
    for (const name of fs.readdirSync(folder)) {
      const full = path.join(folder, name);
      let st;
      try { st = fs.statSync(full); } catch { continue; }
      if (!st.isFile() || st.size > 65536) continue;
      const tokens = fs.readFileSync(full, "utf8").split(/\s+/);
      let machine = "", login = "";
      for (let i = 0; i < tokens.length - 1; i++) {
        if (tokens[i] === "machine" && !machine) machine = tokens[i + 1];
        if (tokens[i] === "login" && !login) login = tokens[i + 1];
      }
      if (machine) files.push({ file: name, machine, login });
    }
    return { files };
  } catch {
    return { files: [], error: "Couldn't read that folder." };
  }
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 720,
    minHeight: 560,
    title: "Jira Test Agent",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

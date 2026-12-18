const { app, BrowserWindow, ipcMain, dialog, safeStorage } = require("electron");
const path = require("path");
const fs = require("fs");

const DEFAULTS = {
  provider: "copilot",
  models: { copilot: "", claude: "", gemini: "" },
  platform: { netrcFolder: "", environments: [] },
  browser: { mode: "bundled", headless: false },
  evidence: { folder: "", video: true, screenshots: true, har: true, trace: false, redact: true },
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

const hasKeys = (secrets) => ({ claude: !!secrets.claude, gemini: !!secrets.gemini });

ipcMain.handle("config:load", () => {
  const raw = readRaw();
  return { config: merge(DEFAULTS, raw), hasKey: hasKeys(raw.secrets || {}), file: cfgPath() };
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

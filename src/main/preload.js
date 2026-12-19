// Safe bridge between the app window and the main process.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("agent", {
  version: "0.2.0",
  loadConfig: () => ipcRenderer.invoke("config:load"),
  saveConfig: (payload) => ipcRenderer.invoke("config:save", payload),
  chooseFolder: () => ipcRenderer.invoke("dialog:folder"),
  listNetrc: (folder) => ipcRenderer.invoke("netrc:list", folder),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
  generateTestCases: (payload) => ipcRenderer.invoke("ai:generate-test-cases", payload),
  runTestCases: (payload) => ipcRenderer.invoke("ai:run-test-cases", payload),
});

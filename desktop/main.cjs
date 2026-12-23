const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

let serverProcess = null;
let mainWindow = null;

const DESKTOP_MESSAGES = {
  "zh-Hant": {
    serverStartTimeout: "Ez2Read 服務啟動逾時",
    serverStopped: "閱讀服務已停止，請重新開啟 Ez2Read。",
    appStartFailed: "無法啟動 Ez2Read",
    missingAppFiles: "找不到應用程式檔案，請重新安裝 Ez2Read",
  },
  "zh-Hans": {
    serverStartTimeout: "Ez2Read 服务启动超时",
    serverStopped: "阅读服务已停止，请重新打开 Ez2Read。",
    appStartFailed: "无法启动 Ez2Read",
    missingAppFiles: "找不到应用程序文件，请重新安装 Ez2Read",
  },
  en: {
    serverStartTimeout: "Ez2Read service timed out while starting",
    serverStopped: "The reading service stopped. Please open Ez2Read again.",
    appStartFailed: "Could not start Ez2Read",
    missingAppFiles: "Application files are missing. Please reinstall Ez2Read.",
  },
};

function desktopDataDir() {
  return path.join(app.getPath("userData"), "data");
}

function readUiLanguage() {
  try {
    const { DatabaseSync } = require("node:sqlite");
    const dbPath = path.join(desktopDataDir(), "ez2read.sqlite");
    if (!fs.existsSync(dbPath)) return "zh-Hant";
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const row = db.prepare("SELECT ui_language FROM settings WHERE id = 1").get();
    db.close();
    const language = row && row.ui_language;
    if (language === "en" || language === "zh-Hans" || language === "zh-Hant") return language;
  } catch {
    // First launch, missing column, or sqlite unavailable.
  }
  return "zh-Hant";
}

function desktopT(key) {
  const language = readUiLanguage();
  return DESKTOP_MESSAGES[language][key] || DESKTOP_MESSAGES["zh-Hant"][key];
}

function standaloneRoot() {
  if (app.isPackaged) return path.join(process.resourcesPath, "app");
  return path.join(__dirname, "..", ".next", "standalone");
}

function iconPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, "icon.ico");
  return path.join(__dirname, "..", "public", "icon.ico");
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
    server.on("error", reject);
  });
}

function waitForServer(url, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const request = http.get(url, (response) => {
        response.resume();
        resolve();
      });
      request.on("error", () => {
        if (Date.now() - started > timeoutMs) reject(new Error(desktopT("serverStartTimeout")));
        else setTimeout(attempt, 200);
      });
    };
    attempt();
  });
}

async function startServer() {
  const root = standaloneRoot();
  const serverJs = path.join(root, "server.js");
  if (!fs.existsSync(serverJs)) {
    throw new Error(desktopT("missingAppFiles"));
  }

  const port = await getFreePort();
  const dataDir = desktopDataDir();
  fs.mkdirSync(dataDir, { recursive: true });

  serverProcess = spawn(process.execPath, [serverJs], {
    cwd: root,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      EZ2READ_DATA_DIR: dataDir,
    },
    stdio: "pipe",
    windowsHide: true,
  });

  serverProcess.stderr?.on("data", (chunk) => {
    console.error(String(chunk));
  });
  serverProcess.on("exit", (code) => {
    if (code && mainWindow) {
      dialog.showErrorBox("Ez2Read", desktopT("serverStopped"));
    }
  });

  await waitForServer(`http://127.0.0.1:${port}`, 30000);
  return port;
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "Ez2Read",
    icon: iconPath(),
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    const local = url.startsWith(`http://127.0.0.1:${port}`);
    if (!local) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  void mainWindow.loadURL(`http://127.0.0.1:${port}`);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function stopServer() {
  if (!serverProcess) return;
  serverProcess.kill();
  serverProcess = null;
}

const locked = app.requestSingleInstanceLock();
if (!locked) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    try {
      const port = await startServer();
      createWindow(port);
    } catch (error) {
      dialog.showErrorBox("Ez2Read", error instanceof Error ? error.message : desktopT("appStartFailed"));
      app.quit();
    }
  });

  app.on("before-quit", stopServer);
  app.on("window-all-closed", () => {
    stopServer();
    app.quit();
  });
}

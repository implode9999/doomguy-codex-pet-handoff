const { app, BrowserWindow, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const port = Number(process.env.PET_DUEL_PORT || 4175);
const codexHome = process.env.CODEX_HOME || path.join(app.getPath("home"), ".codex");
const overlayUrl = `http://127.0.0.1:${port}/pet-duel-demo-fx/index.html?v=fx-installed&mode=overlay&host=electron`;
const positionPath = path.join(__dirname, "overlay-position.json");
let overlayWindow = null;

function readJson(filePath) {
  try {
    return JSON.parse(require("node:fs").readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function getInitialBounds() {
  const width = 360;
  const height = 250;
  const savedBounds = readJson(positionPath);
  if (Number.isFinite(savedBounds?.x) && Number.isFinite(savedBounds?.y)) {
    return { width, height, x: Math.round(savedBounds.x), y: Math.round(savedBounds.y) };
  }

  const state = readJson(path.join(codexHome, ".codex-global-state.json"));
  const atom = state?.["electron-persisted-atom-state"];
  const petBounds = atom?.["electron-avatar-overlay-bounds"];
  const mainBounds = state?.["electron-main-window-bounds"];
  const topLevelPetBounds = state?.["electron-avatar-overlay-bounds"];
  const candidatePetBounds = topLevelPetBounds || petBounds;
  const nativeOverlaySuppressed = candidatePetBounds?.placement === "suppressed-by-doomguy-overlay";

  if (!nativeOverlaySuppressed && candidatePetBounds?.anchor) {
    return {
      width,
      height,
      x: Math.round(candidatePetBounds.anchor.x + candidatePetBounds.anchor.width - width),
      y: Math.round(candidatePetBounds.anchor.y - height - 18)
    };
  }

  if (!nativeOverlaySuppressed && candidatePetBounds) {
    return {
      width,
      height,
      x: Math.round(candidatePetBounds.x + candidatePetBounds.width - width),
      y: Math.round(candidatePetBounds.y + candidatePetBounds.height - height)
    };
  }

  if (mainBounds) {
    return {
      width,
      height,
      x: Math.round(mainBounds.x + mainBounds.width - width - 44),
      y: Math.round(mainBounds.y + mainBounds.height - height - 186)
    };
  }

  const workArea = screen.getPrimaryDisplay().workArea;
  return {
    width,
    height,
    x: Math.max(0, workArea.x + workArea.width - width - 24),
    y: Math.max(0, workArea.y + workArea.height - height - 52)
  };
}

function createWindow() {
  const bounds = getInitialBounds();
  let lastPosition = { x: bounds.x, y: bounds.y };
  let positionPollTimer = null;
  const publishMove = (x, y) => {
    const deltaX = x - lastPosition.x;
    const deltaY = y - lastPosition.y;
    lastPosition = { x, y };
    if (!deltaX && !deltaY) return;

    if (!win.webContents.isDestroyed()) {
      win.webContents.executeJavaScript(
        `window.dispatchEvent(new CustomEvent("doomguy-overlay-window-moved", { detail: ${JSON.stringify({ deltaX, deltaY })} }))`
      ).catch(() => {});
    }
  };
  const publishDragEnd = () => {
    if (win.webContents.isDestroyed()) return;
    win.webContents.executeJavaScript(
      'window.dispatchEvent(new CustomEvent("doomguy-overlay-window-drag-ended"))'
    ).catch(() => {});
  };
  const win = new BrowserWindow({
    ...bounds,
    alwaysOnTop: true,
    backgroundColor: "#00000000",
    frame: false,
    hasShadow: false,
    focusable: false,
    resizable: false,
    roundedCorners: false,
    show: false,
    skipTaskbar: true,
    transparent: true,
    title: "Doomguy Pet Overlay",
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  overlayWindow = win;

  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setFocusable(false);
  win.loadURL(overlayUrl);
  win.once("ready-to-show", () => {
    win.showInactive();
    positionPollTimer = setInterval(() => {
      if (win.isDestroyed()) return;
      const [x, y] = win.getPosition();
      publishMove(x, y);
    }, 50);
  });
  win.on("moved", () => {
    const [x, y] = win.getPosition();
    publishMove(x, y);
    publishDragEnd();
    try {
      fs.writeFileSync(positionPath, JSON.stringify({ x, y }, null, 2));
    } catch {
      // Best-effort persistence only.
    }
  });
  win.on("closed", () => {
    overlayWindow = null;
    clearInterval(positionPollTimer);
  });
}

app.commandLine.appendSwitch("disable-gpu-vsync");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());

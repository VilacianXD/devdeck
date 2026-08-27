const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const ConfigStore = require('./configStore');
const ProjectScanner = require('./scanner');
const ProcessManager = require('./processManager');
const AppUpdater = require('./updater');

// Set dedicated app name and isolated user data directory to prevent cache collisions
app.name = 'DevDeck';
try {
  const customUserData = path.join(app.getPath('appData'), 'DevDeck');
  app.setPath('userData', customUserData);
} catch (e) {}

// Disable redundant Chromium disk/GPU caches that cause collision locks on Windows
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-http-cache');

// Single Instance Lock: If already running, focus existing window instead of launching a second instance
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  process.exit(0);
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    } else {
      createWindow();
    }
  });
}

// Prevent unhandled promise rejections from crashing the process
process.on('unhandledRejection', (reason) => {
  if (reason && (reason.code === 'EPERM' || reason.code === 'EACCES')) return;
  console.warn('[DevDeck Unhandled Rejection]:', reason);
});

process.on('uncaughtException', (err) => {
  if (err && (err.code === 'EPERM' || err.code === 'EACCES')) return;
  console.warn('[DevDeck Uncaught Exception]:', err);
});

let mainWindow = null;
let configStore = null;
let scanner = null;
let processManager = null;
let appUpdater = null;

function createWindow() {
  configStore = new ConfigStore();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    frame: false, // Sleek Steam Big Picture borderless design with custom controls
    backgroundColor: '#0a0d14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false // Allows loading local file:// cover images directly
    },
    show: false
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  let windowShown = false;
  const showWindow = () => {
    if (windowShown || !mainWindow || mainWindow.isDestroyed()) return;
    windowShown = true;
    mainWindow.show();
    if (configStore.get('settings', {}).startFullscreen) {
      mainWindow.setFullScreen(true);
    }
  };

  mainWindow.once('ready-to-show', showWindow);
  // Fallback to guarantee window is never stuck hidden
  setTimeout(showWindow, 1200);

  // Setup process manager with live callbacks to renderer
  processManager = new ProcessManager(
    (projectId, text) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('project-log', { projectId, text });
      }
    },
    (projectId, isRunning) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('project-status-changed', { projectId, isRunning });
      }
    }
  );

  // Setup project scanner
  scanner = new ProjectScanner(configStore);
  scanner.setUpdateCallback((updatedProjects) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('projects-updated', updatedProjects);
    }
  });

  // Setup Auto-Updater
  appUpdater = new AppUpdater(() => mainWindow);
  
  // Defer watcher startup and silent update check so it doesn't block initial window render
  setTimeout(() => {
    if (scanner) scanner.startWatcher();
    if (appUpdater) appUpdater.checkForUpdates();
  }, 2000);
}

// App lifecycle
app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

const cleanupApp = () => {
  try {
    if (scanner) scanner.stopWatcher();
    if (processManager) processManager.stopAll();
  } catch (e) {}
};

app.on('before-quit', cleanupApp);

app.on('window-all-closed', () => {
  cleanupApp();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC Handlers
ipcMain.handle('get-projects', async () => {
  return await scanner.scanAll();
});

ipcMain.handle('refresh-projects', async () => {
  return await scanner.scanAll();
});

ipcMain.handle('launch-project', async (_event, project) => {
  configStore.recordPlayed(project.id);
  return await processManager.launch(project);
});

ipcMain.handle('stop-project', async (_event, projectId) => {
  return await processManager.stop(projectId);
});

ipcMain.handle('open-vscode', (_event, projectDir) => {
  processManager.openInVSCode(projectDir);
  return true;
});

ipcMain.handle('open-folder', (_event, projectDir) => {
  processManager.openFolder(projectDir);
  return true;
});

ipcMain.handle('open-terminal', (_event, projectDir) => {
  processManager.openTerminal(projectDir);
  return true;
});

ipcMain.handle('toggle-favorite', (_event, projectId) => {
  return configStore.toggleFavorite(projectId);
});

ipcMain.handle('save-project-override', async (_event, projectId, overrideObj) => {
  configStore.setProjectOverride(projectId, overrideObj);
  return await scanner.scanAll();
});

ipcMain.handle('browse-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Selecione uma pasta com projetos ou jogos'
  });
  if (!result.canceled && result.filePaths.length > 0) {
    const selected = result.filePaths[0];
    const current = configStore.get('scanPaths', []);
    if (!current.includes(selected)) {
      configStore.set('scanPaths', [...current, selected]);
      scanner.startWatcher();
      return { added: true, path: selected, projects: await scanner.scanAll() };
    }
  }
  return { added: false };
});

ipcMain.handle('browse-image', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }],
    title: 'Selecione uma imagem de capa/banner'
  });
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle('get-config', () => {
  return configStore.data;
});

ipcMain.handle('save-config', async (_event, newConfig) => {
  configStore.data = newConfig;
  configStore.save();
  scanner.startWatcher();
  return await scanner.scanAll();
});

ipcMain.handle('get-running-status', () => {
  return processManager.getRunningList();
});

// Window controls
ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.on('window-toggle-fullscreen', () => {
  if (mainWindow) {
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
  }
});

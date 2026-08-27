const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getProjects: () => ipcRenderer.invoke('get-projects'),
  refreshProjects: () => ipcRenderer.invoke('refresh-projects'),
  launchProject: (project) => ipcRenderer.invoke('launch-project', project),
  stopProject: (projectId) => ipcRenderer.invoke('stop-project', projectId),
  openVSCode: (projectDir) => ipcRenderer.invoke('open-vscode', projectDir),
  openFolder: (projectDir) => ipcRenderer.invoke('open-folder', projectDir),
  openTerminal: (projectDir) => ipcRenderer.invoke('open-terminal', projectDir),
  toggleFavorite: (projectId) => ipcRenderer.invoke('toggle-favorite', projectId),
  saveProjectOverride: (projectId, overrideObj) => ipcRenderer.invoke('save-project-override', projectId, overrideObj),
  browseFolder: () => ipcRenderer.invoke('browse-folder'),
  browseImage: () => ipcRenderer.invoke('browse-image'),
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),
  getRunningStatus: () => ipcRenderer.invoke('get-running-status'),
  
  // Auto-Updater
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('quit-and-install-update'),
  
  // Window Controls
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  toggleFullscreen: () => ipcRenderer.send('window-toggle-fullscreen'),

  // Event Listeners
  onProjectsUpdated: (callback) => {
    ipcRenderer.on('projects-updated', (_event, value) => callback(value));
  },
  onProjectStatusChanged: (callback) => {
    ipcRenderer.on('project-status-changed', (_event, value) => callback(value));
  },
  onProjectLog: (callback) => {
    ipcRenderer.on('project-log', (_event, value) => callback(value));
  },
  onUpdaterStatus: (callback) => {
    ipcRenderer.on('updater-status', (_event, value) => callback(value));
  }
});

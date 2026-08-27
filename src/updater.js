const { app, ipcMain } = require('electron');

class AppUpdater {
  constructor(getMainWindow) {
    this.getMainWindow = getMainWindow;
    this.autoUpdater = null;
    this.currentStatus = {
      status: 'idle',
      version: app ? app.getVersion() : '1.0.0',
      text: ''
    };
    this.init();
  }

  sendStatus(data) {
    this.currentStatus = { ...this.currentStatus, ...data };
    const win = typeof this.getMainWindow === 'function' ? this.getMainWindow() : this.getMainWindow;
    if (win && !win.isDestroyed()) {
      win.webContents.send('updater-status', this.currentStatus);
    }
  }

  init() {
    if (!app) return;

    try {
      const { autoUpdater } = require('electron-updater');
      this.autoUpdater = autoUpdater;
      this.autoUpdater.autoDownload = true;
      this.autoUpdater.autoInstallOnAppQuit = true;

      // Listeners do electron-updater
      this.autoUpdater.on('checking-for-update', () => {
        this.sendStatus({
          status: 'checking',
          text: 'Buscando atualizações no GitHub...'
        });
      });

      this.autoUpdater.on('update-available', (info) => {
        this.sendStatus({
          status: 'available',
          version: info.version,
          releaseDate: info.releaseDate,
          text: `Nova versão v${info.version} encontrada! Baixando...`
        });
      });

      this.autoUpdater.on('update-not-available', (info) => {
        this.sendStatus({
          status: 'up-to-date',
          version: info ? info.version : app.getVersion(),
          text: 'Você já está com a versão mais recente do DevDeck.'
        });
      });

      this.autoUpdater.on('download-progress', (progressObj) => {
        this.sendStatus({
          status: 'downloading',
          percent: Math.round(progressObj.percent || 0),
          bytesPerSecond: progressObj.bytesPerSecond || 0,
          transferred: progressObj.transferred || 0,
          total: progressObj.total || 0,
          text: `Baixando atualização: ${Math.round(progressObj.percent || 0)}%`
        });
      });

      this.autoUpdater.on('update-downloaded', (info) => {
        this.sendStatus({
          status: 'downloaded',
          version: info.version,
          text: `Versão v${info.version} pronta! Reinicie para aplicar.`
        });
      });

      this.autoUpdater.on('error', (err) => {
        console.warn('[DevDeck AutoUpdater Error]:', err ? err.message : err);
        this.sendStatus({
          status: 'error',
          error: err ? err.message : 'Erro desconhecido',
          text: 'Não foi possível verificar atualizações no momento.'
        });
      });
    } catch (e) {
      console.warn('[DevDeck AutoUpdater Init Error]:', e);
    }

    // Registrar IPC Handlers
    ipcMain.handle('check-for-updates', async () => {
      return await this.checkForUpdates();
    });

    ipcMain.handle('get-app-version', () => {
      return app.getVersion();
    });

    ipcMain.handle('quit-and-install-update', () => {
      if (this.currentStatus.status === 'downloaded' && this.autoUpdater) {
        this.autoUpdater.quitAndInstall(false, true);
        return { success: true };
      }
      return { success: false, reason: 'Nenhuma atualização baixada' };
    });
  }

  async checkForUpdates() {
    if (!app.isPackaged) {
      const devMsg = {
        status: 'dev-mode',
        version: app.getVersion(),
        text: 'Modo de Desenvolvimento: Auto-update ativo em builds de produção.'
      };
      this.sendStatus(devMsg);
      return devMsg;
    }

    try {
      this.sendStatus({ status: 'checking', text: 'Buscando atualizações...' });
      const result = await autoUpdater.checkForUpdates();
      return { success: true, updateInfo: result ? result.updateInfo : null };
    } catch (e) {
      this.sendStatus({ status: 'error', error: e.message, text: 'Erro ao conectar ao servidor de atualizações.' });
      return { success: false, error: e.message };
    }
  }
}

module.exports = AppUpdater;

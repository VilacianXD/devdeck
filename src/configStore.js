const fs = require('fs');
const path = require('path');
const { app } = require('electron');

class ConfigStore {
  constructor() {
    // Save in user data directory
    const userDataPath = app ? app.getPath('userData') : path.join(process.env.APPDATA || '.', 'DevDeck');
    if (!fs.existsSync(userDataPath)) {
      fs.mkdirSync(userDataPath, { recursive: true });
    }
    this.configPath = path.join(userDataPath, 'devdeck_config.json');
    this.data = this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.configPath)) {
        return JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
      }
    } catch (e) {
      console.error('Erro ao carregar configurações:', e);
    }
    return {
      scanPaths: [],
      projectOverrides: {},
      favorites: [],
      lastPlayed: {},
      settings: {
        theme: 'dark-cyber',
        soundEffects: true,
        startFullscreen: false,
      }
    };
  }

  save() {
    try {
      fs.writeFileSync(this.configPath, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (e) {
      console.error('Erro ao salvar configurações:', e);
    }
  }

  get(key, defaultValue) {
    return this.data[key] !== undefined ? this.data[key] : defaultValue;
  }

  set(key, value) {
    this.data[key] = value;
    this.save();
  }

  setProjectOverride(projectId, overrideObj) {
    if (!this.data.projectOverrides) this.data.projectOverrides = {};
    this.data.projectOverrides[projectId] = {
      ...(this.data.projectOverrides[projectId] || {}),
      ...overrideObj
    };
    this.save();
  }

  toggleFavorite(projectId) {
    if (!this.data.favorites) this.data.favorites = [];
    const index = this.data.favorites.indexOf(projectId);
    if (index >= 0) {
      this.data.favorites.splice(index, 1);
    } else {
      this.data.favorites.push(projectId);
    }
    this.save();
    return this.data.favorites.includes(projectId);
  }

  recordPlayed(projectId) {
    if (!this.data.lastPlayed) this.data.lastPlayed = {};
    this.data.lastPlayed[projectId] = new Date().toISOString();
    this.save();
  }
}

module.exports = ConfigStore;

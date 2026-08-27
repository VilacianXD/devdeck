const fs = require('fs');
const path = require('path');
const chokidar = require('chokidar');

// Default folders to scan for projects
const DEFAULT_SCAN_PATHS = [
  'G:\\Meu Drive\\LUME\\Jogos Bruno',
  'G:\\Meu Drive\\Perfil IA\\Perfil\\01 - Projetos',
  'C:\\Users\\bruno'
];

// Folders and Windows junction points to strictly ignore
const IGNORED_USER_DIRS = new Set([
  'appdata', 'appdatalocal', '3d objects', 'contacts', 'crossdevice', 'documents',
  'downloads', 'favorites', 'intel', 'intelgraphicsprofiles', 'links', 'music', 
  'onedrive', 'pictures', 'saved games', 'searches', 'videos', 'source', 'ansel', 
  'blenderkit_data', 'antigravity-cli', 'antigravity-cli-scratch', 'devdeck', 
  'node_modules', 'muse hub', 'voxedit',
  'ambiente de impressão', 'ambiente de rede', 'cookies', 'dados de aplicativos',
  'menu iniciar', 'modelos', 'recente', 'configurações locais', 'sendto',
  'start menu', 'templates', 'nethood', 'printhood', 'recent', 'application data', 'local settings',
  '.antigravity-ide', '.antigravitycli', '.cache', '.claude', '.copilot',
  '.dbus-keyrings', '.gemini', '.gemini_backup', '.geminiantigravity-cli',
  '.insomniac', '.lim', '.limpc', '.local', '.matplotlib', '.ms-ad', '.ollama',
  '.openjfx', '.securecoder', '.ssh', '.streamlit', '.thumbnails', '.u2net',
  '.vscode', '.vscode-shared', '__pycache__'
]);

class ProjectScanner {
  constructor(configStore) {
    this.configStore = configStore;
    this.watcher = null;
    this.cachedProjects = [];
    this.isScanning = false;
    this.onUpdateCallback = null;
  }

  setUpdateCallback(cb) {
    this.onUpdateCallback = cb;
  }

  getScanPaths() {
    const customPaths = this.configStore.get('scanPaths', []);
    const merged = Array.from(new Set([...DEFAULT_SCAN_PATHS, ...customPaths]));
    return merged.filter(p => {
      try {
        return fs.existsSync(p);
      } catch (e) {
        return false;
      }
    });
  }

  async scanAll() {
    if (this.isScanning) return this.cachedProjects;
    this.isScanning = true;

    const pathsToScan = this.getScanPaths();
    const projectsMap = new Map();
    const overrides = this.configStore.get('projectOverrides', {});
    const favorites = new Set(this.configStore.get('favorites', []));
    const lastPlayed = this.configStore.get('lastPlayed', {});

    for (const rootPath of pathsToScan) {
      try {
        if (!fs.existsSync(rootPath)) continue;

        const isUserRoot = path.normalize(rootPath).toLowerCase() === 'c:\\users\\bruno';
        const entries = fs.readdirSync(rootPath, { withFileTypes: true });

        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          const folderName = entry.name;
          const lowerName = folderName.toLowerCase();

          // Filter out ignored folders
          if (lowerName.startsWith('.') || lowerName === 'node_modules' || lowerName === '__pycache__') {
            continue;
          }
          if (isUserRoot && IGNORED_USER_DIRS.has(lowerName)) {
            continue;
          }

          const fullPath = path.join(rootPath, folderName);
          const projectInfo = this.analyzeProjectFolder(fullPath, folderName);

          if (projectInfo) {
            // Apply custom overrides
            const override = overrides[projectInfo.id] || {};
            const mergedProject = {
              ...projectInfo,
              ...override,
              isFavorite: favorites.has(projectInfo.id),
              lastPlayedAt: lastPlayed[projectInfo.id] || null,
            };
            projectsMap.set(projectInfo.id, mergedProject);
          }
        }
      } catch (err) {
        console.error(`Erro ao escanear diretório ${rootPath}:`, err);
      }
    }

    // Deduplicate projects with identical or near-identical normalized names
    const deduplicatedMap = new Map();
    for (const project of projectsMap.values()) {
      // Normalize name: e.g. "RPG Voice Soundboard" and "RPG Soundboard" -> "rpgsoundboard"
      // "3D Chemistry Builder" and "Chem3D" -> "chem3d"
      let normKey = project.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normKey.includes('soundboard')) normKey = 'rpgsoundboard';
      if (normKey.includes('chem3d') || normKey.includes('chemistry')) normKey = 'chem3d';
      if (normKey.includes('logicdetective') || normKey.includes('logic detective')) normKey = 'logicdetective';
      if (normKey.includes('avatar') || normKey.includes('geradordeavatar')) normKey = 'avatargamesystem';
      if (normKey.includes('codingarena')) normKey = 'codingarena';
      if (normKey.includes('reachy')) normKey = 'reachymini';

      if (!deduplicatedMap.has(normKey)) {
        deduplicatedMap.set(normKey, project);
      } else {
        const existing = deduplicatedMap.get(normKey);
        // Prioritize local C:\Users\bruno over cloud drive copies, or prioritize one with batch/python/npm launcher
        const isCurrentLocal = project.path.toLowerCase().startsWith('c:\\users\\bruno');
        const isExistingLocal = existing.path.toLowerCase().startsWith('c:\\users\\bruno');
        if ((isCurrentLocal && !isExistingLocal) || (project.launchType === 'batch' && existing.launchType === 'html')) {
          deduplicatedMap.set(normKey, project);
        }
      }
    }

    // Convert map to array and sort (favorites first, then last played, then alphabetically)
    this.cachedProjects = Array.from(deduplicatedMap.values()).sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) return b.isFavorite ? 1 : -1;
      if (a.lastPlayedAt && b.lastPlayedAt) return new Date(b.lastPlayedAt) - new Date(a.lastPlayedAt);
      if (a.lastPlayedAt) return -1;
      if (b.lastPlayedAt) return 1;
      return a.name.localeCompare(b.name, 'pt-BR');
    });

    this.isScanning = false;
    return this.cachedProjects;
  }

  analyzeProjectFolder(dirPath, folderName) {
    try {
      const files = fs.readdirSync(dirPath);
      const filesSet = new Set(files.map(f => f.toLowerCase()));

      // Project ID is a unique safe slug
      const id = path.resolve(dirPath).toLowerCase().replace(/[^a-z0-9]/g, '_');

      // Detect Project Name
      let displayName = folderName
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, l => l.toUpperCase());

      let description = 'Projeto local criado no ecossistema.';
      let category = 'Aplicativo';
      let tags = [];
      let entrypoint = null;
      let launchType = 'custom';
      let launchCommand = '';
      let coverImage = null;
      let workingDir = dirPath;

      // Helper function to inspect a specific directory for entrypoints
      const inspectDirectory = (targetDir, isSubdir = false) => {
        let localFiles = [];
        try {
          localFiles = fs.readdirSync(targetDir);
        } catch (e) {
          return null;
        }
        const localSet = new Set(localFiles.map(f => f.toLowerCase()));

        // 1. Package.json
        if (localSet.has('package.json')) {
          try {
            const pkg = JSON.parse(fs.readFileSync(path.join(targetDir, 'package.json'), 'utf8'));
            if (!isSubdir && pkg.name) displayName = pkg.name.replace(/[-_]/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
            if (!isSubdir && pkg.description) description = pkg.description;
            tags.push('Node.js');

            if (pkg.scripts) {
              if (pkg.scripts.dev) {
                return {
                  entrypoint: 'npm run dev',
                  launchType: 'npm',
                  launchCommand: 'npm run dev',
                  workingDir: targetDir
                };
              } else if (pkg.scripts.start) {
                return {
                  entrypoint: 'npm start',
                  launchType: 'npm',
                  launchCommand: 'npm start',
                  workingDir: targetDir
                };
              }
            }
            if (pkg.dependencies) {
              if (pkg.dependencies.electron || pkg.devDependencies?.electron) tags.push('Electron');
              if (pkg.dependencies.react || pkg.dependencies['react-dom']) tags.push('React');
              if (pkg.dependencies.three || pkg.dependencies.phaser || pkg.dependencies.kaboom) {
                category = 'Jogo';
                tags.push('GameEngine');
              }
            }
          } catch (e) {}
        }

        // 2. Batch files
        const batFiles = localFiles.filter(f => f.toLowerCase().endsWith('.bat'));
        if (batFiles.length > 0) {
          const preferredBat = batFiles.find(b => 
            b.toLowerCase().includes('iniciar') || 
            b.toLowerCase().includes('run') || 
            b.toLowerCase().includes('start') || 
            b.toLowerCase().includes('app')
          ) || batFiles[0];

          tags.push('Batch');
          return {
            entrypoint: preferredBat,
            launchType: 'batch',
            launchCommand: `"${path.join(targetDir, preferredBat)}"`,
            workingDir: targetDir
          };
        }

        // 3. Python files
        const pyFiles = localFiles.filter(f => f.toLowerCase().endsWith('.py'));
        if (pyFiles.length > 0) {
          tags.push('Python');
          const mainPy = pyFiles.find(p => {
            const l = p.toLowerCase();
            return l === 'main.py' || l === 'app.py' || l === 'game.py' || 
                   l === 'desktop_app.py' || l === 'app_gui.py' || l === 'web_app.py';
          }) || pyFiles[0];

          return {
            entrypoint: mainPy,
            launchType: 'python',
            launchCommand: `python "${mainPy}"`,
            workingDir: targetDir
          };
        }

        // 4. HTML Web Apps
        const htmlFiles = localFiles.filter(f => f.toLowerCase().endsWith('.html'));
        if (htmlFiles.length > 0) {
          const preferredHtml = htmlFiles.find(h => {
            const l = h.toLowerCase();
            return l === 'index.html' || l === 'index_modular.html' || l === 'web_app.html' || l === 'popup.html';
          }) || htmlFiles[0];

          tags.push('HTML5');
          return {
            entrypoint: preferredHtml,
            launchType: 'html',
            launchCommand: path.join(targetDir, preferredHtml),
            workingDir: targetDir
          };
        }

        // 5. Godot
        if (localFiles.some(f => f.endsWith('.godot'))) {
          tags.push('Godot');
          category = 'Jogo';
        }

        return null;
      };

      // Check root directory
      let detected = inspectDirectory(dirPath);

      // If no entrypoint in root, search common subdirectories
      if (!detected) {
        for (const sub of ['CodigoFonte', 'src', 'app', 'web', 'client', 'Subprojetos']) {
          const subPath = path.join(dirPath, sub);
          if (fs.existsSync(subPath) && fs.statSync(subPath).isDirectory()) {
            detected = inspectDirectory(subPath, true);
            if (detected) break;
          }
        }
      }

      if (detected) {
        entrypoint = detected.entrypoint;
        launchType = detected.launchType;
        launchCommand = detected.launchCommand;
        workingDir = detected.workingDir;
      }

      // Check Manifest.json (Chrome Extension)
      if (filesSet.has('manifest.json') && !filesSet.has('package.json')) {
        category = 'Extensão';
        tags.push('Extension');
      }

      // If no runnable entrypoint was detected and not an extension, skip this folder (pure notes or empty folder)
      if (!entrypoint && !filesSet.has('manifest.json')) {
        return null;
      }

      // Determine Category by folder / heuristics
      const lowerFolder = folderName.toLowerCase();
      if (
        lowerFolder.includes('game') || lowerFolder.includes('jogo') || 
        lowerFolder.includes('detective') || lowerFolder.includes('arena') || 
        lowerFolder.includes('chem3d') || lowerFolder.includes('geomatrix') || 
        lowerFolder.includes('glifo') || lowerFolder.includes('coaster') || 
        lowerFolder.includes('phytodle') || lowerFolder.includes('rpg') || 
        lowerFolder.includes('dungeon') || lowerFolder.includes('avatar')
      ) {
        category = 'Jogo';
      } else if (
        lowerFolder.includes('reachy') || lowerFolder.includes('agent') || 
        lowerFolder.includes('ai') || lowerFolder.includes('transcriber') || 
        lowerFolder.includes('ollama') || lowerFolder.includes('automator')
      ) {
        category = 'IA & Automação';
      } else if (launchType === 'html' || tags.includes('React') || tags.includes('Node.js')) {
        category = category === 'Jogo' ? 'Jogo' : 'Web App';
      } else {
        category = 'Aplicativo';
      }

      // Read README or Markdown note for description if exists
      const mdFiles = files.filter(f => f.toLowerCase().endsWith('.md'));
      if (mdFiles.length > 0) {
        try {
          const mdContent = fs.readFileSync(path.join(dirPath, mdFiles[0]), 'utf8');
          const lines = mdContent.split('\n').map(l => l.trim()).filter(l => l.length > 0 && !l.startsWith('#') && !l.startsWith('---'));
          if (lines.length > 0) {
            description = lines[0].substring(0, 160) + (lines[0].length > 160 ? '...' : '');
          }
        } catch (e) {}
      }

      // Find Cover Art / Preview Image
      const imageFiles = files.filter(f => {
        const ext = path.extname(f).toLowerCase();
        return ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext);
      });

      if (imageFiles.length > 0) {
        const preferredImg = imageFiles.find(img => {
          const l = img.toLowerCase();
          return l.includes('cover') || l.includes('banner') || l.includes('preview') || 
                 l.includes('avatar') || l.includes('icon') || l.includes('poster');
        }) || imageFiles[0];

        coverImage = path.join(dirPath, preferredImg);
      }

      // Check inside /assets or /images or /icons or /CodigoFonte
      if (!coverImage) {
        for (const sub of ['assets', 'images', 'imagens', 'icons', 'web', 'img', 'CodigoFonte']) {
          const subDir = path.join(dirPath, sub);
          if (fs.existsSync(subDir) && fs.statSync(subDir).isDirectory()) {
            try {
              const subFiles = fs.readdirSync(subDir);
              const subImg = subFiles.find(f => {
                const ext = path.extname(f).toLowerCase();
                return ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext);
              });
              if (subImg) {
                coverImage = path.join(subDir, subImg);
                break;
              }
            } catch (e) {}
          }
        }
      }

      // Format clean tags
      tags = Array.from(new Set(tags));
      if (tags.length === 0) tags.push('Código');

      // Stat time
      const stats = fs.statSync(dirPath);

      return {
        id,
        name: displayName,
        folderName,
        path: workingDir,
        rootPath: dirPath,
        category,
        description,
        tags,
        entrypoint: entrypoint || 'Nenhum detectado',
        launchType,
        launchCommand: launchCommand || `explorer.exe "${dirPath}"`,
        coverImage,
        createdAt: stats.birthtime,
        modifiedAt: stats.mtime,
      };
    } catch (e) {
      console.error(`Erro ao analisar pasta ${dirPath}:`, e);
      return null;
    }
  }

  getWatchPaths() {
    const customPaths = this.configStore.get('scanPaths', []);
    const roots = Array.from(new Set([...DEFAULT_SCAN_PATHS, ...customPaths]));
    const watchPaths = [];

    for (const r of roots) {
      if (!fs.existsSync(r)) continue;
      const isUserRoot = path.normalize(r).toLowerCase() === 'c:\\users\\bruno';
      if (isUserRoot) {
        try {
          const entries = fs.readdirSync(r, { withFileTypes: true });
          for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const lower = entry.name.toLowerCase();
            if (lower.startsWith('.') || IGNORED_USER_DIRS.has(lower)) continue;
            watchPaths.push(path.join(r, entry.name));
          }
        } catch (e) {}
      } else {
        watchPaths.push(r);
      }
    }
    return watchPaths;
  }

  startWatcher() {
    if (this.watcher) {
      try { this.watcher.close(); } catch (e) {}
      this.watcher = null;
    }

    try {
      const pathsToWatch = this.getWatchPaths();
      if (pathsToWatch.length === 0) return;

      this.watcher = chokidar.watch(pathsToWatch, {
        depth: 1,
        ignoreInitial: true,
        ignorePermissionErrors: true,
        ignored: (filePath) => {
          const base = path.basename(filePath).toLowerCase();
          return base.startsWith('.') || base === 'node_modules' || base === '__pycache__' || IGNORED_USER_DIRS.has(base);
        }
      });

      let debounceTimer = null;
      const triggerUpdate = () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(async () => {
          const updated = await this.scanAll();
          if (this.onUpdateCallback) {
            this.onUpdateCallback(updated);
          }
        }, 1200);
      };

      this.watcher.on('addDir', triggerUpdate);
      this.watcher.on('unlinkDir', triggerUpdate);
      this.watcher.on('add', triggerUpdate);
      this.watcher.on('unlink', triggerUpdate);

      this.watcher.on('error', (err) => {
        // Silently handle any filesystem watch errors
      });
    } catch (e) {
      console.warn('[DevDeck Watcher Init Error]:', e);
    }
  }

  stopWatcher() {
    if (this.watcher) {
      try { this.watcher.close(); } catch (e) {}
      this.watcher = null;
    }
  }
}

module.exports = ProjectScanner;

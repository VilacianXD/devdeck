const { spawn, exec } = require('child_process');
const path = require('path');
const http = require('http');
const fs = require('fs');
const { shell } = require('electron');

class ProcessManager {
  constructor(onLogCallback, onStatusCallback) {
    this.runningProcesses = new Map(); // id -> { process, type, startTime, server, logs: [] }
    this.onLogCallback = onLogCallback;
    this.onStatusCallback = onStatusCallback;
  }

  isProjectRunning(projectId) {
    return this.runningProcesses.has(projectId);
  }

  getRunningList() {
    const list = {};
    for (const [id, info] of this.runningProcesses.entries()) {
      list[id] = {
        startTime: info.startTime,
        pid: info.process ? info.process.pid : null,
        type: info.type
      };
    }
    return list;
  }

  appendLog(projectId, text) {
    const info = this.runningProcesses.get(projectId);
    if (info) {
      info.logs.push(text);
      if (info.logs.length > 500) info.logs.shift();
    }
    if (this.onLogCallback) {
      this.onLogCallback(projectId, text);
    }
  }

  async launch(project) {
    const { id, path: projectDir, launchType, launchCommand, entrypoint } = project;

    if (this.isProjectRunning(id)) {
      this.appendLog(id, `[DevDeck] Projeto "${project.name}" já está em execução.\n`);
      return { success: true, alreadyRunning: true };
    }

    try {
      // 1. HTML / Web App (Pure static client-side)
      if (launchType === 'html' || entrypoint.endsWith('.html')) {
        const htmlPath = path.isAbsolute(entrypoint) ? entrypoint : path.join(projectDir, entrypoint);
        
        // Start a lightweight local static server so CORS / modules work seamlessly
        const server = http.createServer((req, res) => {
          let reqPath = decodeURI(req.url.split('?')[0]);
          if (reqPath === '/' || reqPath === '') reqPath = '/' + path.basename(htmlPath);
          
          const fullFilePath = path.join(projectDir, reqPath.startsWith('/') ? reqPath.slice(1) : reqPath);
          
          if (fs.existsSync(fullFilePath) && fs.statSync(fullFilePath).isFile()) {
            const ext = path.extname(fullFilePath).toLowerCase();
            const mimeTypes = {
              '.html': 'text/html; charset=utf-8',
              '.js': 'text/javascript; charset=utf-8',
              '.mjs': 'text/javascript; charset=utf-8',
              '.css': 'text/css; charset=utf-8',
              '.json': 'application/json',
              '.png': 'image/png',
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.gif': 'image/gif',
              '.svg': 'image/svg+xml',
              '.wav': 'audio/wav',
              '.mp3': 'audio/mpeg',
              '.wasm': 'application/wasm'
            };
            res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
            fs.createReadStream(fullFilePath).pipe(res);
          } else {
            res.writeHead(404);
            res.end('404 Not Found');
          }
        });

        return new Promise((resolve) => {
          server.listen(0, '127.0.0.1', () => {
            const port = server.address().port;
            const url = `http://127.0.0.1:${port}/${path.basename(htmlPath)}`;
            
            this.runningProcesses.set(id, {
              process: null,
              server,
              type: 'html-server',
              startTime: new Date().toISOString(),
              logs: [`[DevDeck] Servidor web local iniciado em ${url}\n`]
            });

            shell.openExternal(url);
            if (this.onStatusCallback) this.onStatusCallback(id, true);
            resolve({ success: true, url });
          });
        });
      }

      // 2. Batch Script, Python, Node, or Custom Command
      let cmdToRun = launchCommand || `explorer.exe "${projectDir}"`;
      
      this.appendLog(id, `[DevDeck] Executando: ${cmdToRun} (em ${projectDir})\n`);

      // Spawn in Windows shell
      const child = spawn('cmd.exe', ['/c', cmdToRun], {
        cwd: projectDir,
        shell: true,
        env: { ...process.env, PYTHONUNBUFFERED: '1' }
      });

      this.runningProcesses.set(id, {
        process: child,
        server: null,
        type: launchType,
        startTime: new Date().toISOString(),
        logs: [`[DevDeck] Processo iniciado (PID: ${child.pid})\n`]
      });

      child.stdout.on('data', (data) => {
        this.appendLog(id, data.toString());
      });

      child.stderr.on('data', (data) => {
        this.appendLog(id, data.toString());
      });

      child.on('close', (code) => {
        this.appendLog(id, `[DevDeck] Processo finalizado com código ${code}\n`);
        this.runningProcesses.delete(id);
        if (this.onStatusCallback) this.onStatusCallback(id, false);
      });

      child.on('error', (err) => {
        this.appendLog(id, `[DevDeck] Erro ao iniciar processo: ${err.message}\n`);
        this.runningProcesses.delete(id);
        if (this.onStatusCallback) this.onStatusCallback(id, false);
      });

      if (this.onStatusCallback) this.onStatusCallback(id, true);
      return { success: true, pid: child.pid };

    } catch (err) {
      console.error(`Erro ao lançar projeto ${project.name}:`, err);
      return { success: false, error: err.message };
    }
  }

  async stop(projectId) {
    const info = this.runningProcesses.get(projectId);
    if (!info) return { success: true, notRunning: true };

    if (info.server) {
      info.server.close();
      this.runningProcesses.delete(projectId);
      if (this.onStatusCallback) this.onStatusCallback(projectId, false);
      return { success: true };
    }

    if (info.process && info.process.pid) {
      // Force kill entire process tree on Windows
      exec(`taskkill /pid ${info.process.pid} /T /F`, (err) => {
        this.runningProcesses.delete(projectId);
        if (this.onStatusCallback) this.onStatusCallback(projectId, false);
      });
      return { success: true };
    }

    this.runningProcesses.delete(projectId);
    if (this.onStatusCallback) this.onStatusCallback(projectId, false);
    return { success: true };
  }

  openInVSCode(projectDir) {
    exec(`code "${projectDir}"`, (err) => {
      if (err) console.error('Erro ao abrir no VS Code:', err);
    });
  }

  openFolder(projectDir) {
    shell.openPath(projectDir);
  }

  openTerminal(projectDir) {
    spawn('powershell.exe', ['-NoExit', '-Command', `Set-Location -Path '${projectDir}'`], {
      cwd: projectDir,
      detached: true,
      stdio: 'ignore'
    }).unref();
  }

  stopAll() {
    for (const [projectId, info] of this.runningProcesses.entries()) {
      try {
        if (info.server) {
          info.server.close();
        }
        if (info.process && info.process.pid) {
          exec(`taskkill /pid ${info.process.pid} /T /F`, () => {});
        }
      } catch (e) {}
    }
    this.runningProcesses.clear();
  }
}

module.exports = ProcessManager;

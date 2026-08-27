// DevDeck Frontend Logic & Steam Big Picture Controller

class SoundSynth {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
  }

  playNav() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.05, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.04);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.04);
    } catch(e) {}
  }

  playLaunch() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.15);
    } catch(e) {}
  }

  playFav() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, this.ctx.currentTime);
      osc.frequency.setValueAtTime(880, this.ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.12);
    } catch(e) {}
  }
}

class DevDeckApp {
  constructor() {
    this.sound = new SoundSynth();
    this.projects = [];
    this.filteredProjects = [];
    this.selectedProject = null;
    this.selectedIndex = 0;
    this.currentFilter = 'all';
    this.searchQuery = '';
    this.runningStatus = {};
    this.appConfig = null;
    this.logsDrawerOpen = false;

    // Gamepad state
    this.lastGamepadAxes = { x: 0, y: 0 };
    this.lastGamepadButtons = {};
  }

  async init() {
    this.setupWindowControls();
    this.setupClock();
    this.setupEventListeners();
    this.setupIpcListeners();
    this.setupUpdater();
    this.startGamepadLoop();

    // Load Initial Data
    this.appConfig = await window.api.getConfig();
    if (this.appConfig && this.appConfig.settings) {
      this.sound.enabled = this.appConfig.settings.soundEffects !== false;
    }

    this.runningStatus = await window.api.getRunningStatus();
    this.projects = await window.api.getProjects();
    this.applyFilters();
  }

  setupClock() {
    const updateTime = () => {
      const now = new Date();
      const hours = String(now.getHours()).padStart(2, '0');
      const mins = String(now.getMinutes()).padStart(2, '0');
      document.getElementById('system-time').textContent = `${hours}:${mins}`;
    };
    updateTime();
    setInterval(updateTime, 1000);
  }

  setupWindowControls() {
    document.getElementById('btn-minimize').onclick = () => window.api.minimize();
    document.getElementById('btn-maximize').onclick = () => window.api.maximize();
    document.getElementById('btn-close').onclick = () => window.api.close();
    document.getElementById('btn-fullscreen').onclick = () => window.api.toggleFullscreen();
  }

  setupEventListeners() {
    // Search input
    const searchInput = document.getElementById('search-input');
    searchInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value.toLowerCase().trim();
      this.applyFilters();
    });

    // Keyboard navigation
    window.addEventListener('keydown', (e) => {
      if (document.activeElement === searchInput) {
        if (e.key === 'Escape') searchInput.blur();
        return;
      }

      // If modal is open, let modal handle it
      if (!document.getElementById('modal-edit-project').classList.contains('hidden') ||
          !document.getElementById('modal-settings').classList.contains('hidden')) {
        if (e.key === 'Escape') {
          this.closeModals();
        }
        return;
      }

      switch (e.key) {
        case '/':
          e.preventDefault();
          searchInput.focus();
          break;
        case 'ArrowRight':
          e.preventDefault();
          this.navigateGrid(1);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          this.navigateGrid(-1);
          break;
        case 'ArrowDown':
          e.preventDefault();
          this.navigateGrid(this.getGridColumnCount());
          break;
        case 'ArrowUp':
          e.preventDefault();
          this.navigateGrid(-this.getGridColumnCount());
          break;
        case 'Enter':
          e.preventDefault();
          if (this.selectedProject) this.launchCurrentProject();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          if (this.selectedProject) this.toggleFavorite(this.selectedProject.id);
          break;
        case 'Escape':
          if (this.logsDrawerOpen) this.toggleLogsDrawer(false);
          break;
      }
    });

    // Filter Pills
    document.querySelectorAll('.filter-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        this.currentFilter = btn.dataset.filter;
        this.sound.playNav();
        this.applyFilters();
      });
    });

    // Nav Action Buttons
    document.getElementById('btn-refresh').onclick = async () => {
      this.sound.playNav();
      document.getElementById('btn-refresh').style.transform = 'rotate(360deg)';
      setTimeout(() => document.getElementById('btn-refresh').style.transform = '', 500);
      this.projects = await window.api.refreshProjects();
      this.applyFilters();
    };

    document.getElementById('btn-add-folder').onclick = () => this.promptAddFolder();
    document.getElementById('btn-empty-add-folder').onclick = () => this.promptAddFolder();
    document.getElementById('btn-open-settings').onclick = () => this.openSettingsModal();
    document.getElementById('btn-toggle-logs').onclick = () => this.toggleLogsDrawer();
    document.getElementById('btn-minimize-logs').onclick = () => this.toggleLogsDrawer(false);
    document.getElementById('btn-close-logs').onclick = () => this.toggleLogsDrawer(false);
    document.getElementById('btn-toast-open-logs').onclick = () => {
      this.hideToast();
      this.toggleLogsDrawer(true);
    };
    document.getElementById('btn-toast-close').onclick = () => this.hideToast();
    document.getElementById('btn-clear-logs').onclick = () => {
      document.getElementById('console-logs').innerHTML = '<div class="log-line text-muted">[DevDeck] Console limpo.</div>';
    };

    // Hero Action Buttons
    document.getElementById('hero-btn-play').onclick = () => this.launchCurrentProject();
    document.getElementById('hero-btn-stop').onclick = () => this.stopCurrentProject();
    document.getElementById('hero-btn-vscode').onclick = () => {
      if (this.selectedProject) window.api.openVSCode(this.selectedProject.path);
    };
    document.getElementById('hero-btn-folder').onclick = () => {
      if (this.selectedProject) window.api.openFolder(this.selectedProject.path);
    };
    document.getElementById('hero-btn-terminal').onclick = () => {
      if (this.selectedProject) window.api.openTerminal(this.selectedProject.path);
    };
    document.getElementById('hero-btn-fav').onclick = () => {
      if (this.selectedProject) this.toggleFavorite(this.selectedProject.id);
    };
    document.getElementById('hero-btn-edit').onclick = () => {
      if (this.selectedProject) this.openEditModal(this.selectedProject);
    };

    // Modal Events
    document.getElementById('btn-close-modal-edit').onclick = () => this.closeModals();
    document.getElementById('btn-cancel-edit').onclick = () => this.closeModals();
    document.getElementById('form-edit-project').onsubmit = (e) => this.handleSaveProjectEdit(e);
    document.getElementById('btn-choose-cover').onclick = async () => {
      const imgPath = await window.api.browseImage();
      if (imgPath) document.getElementById('edit-project-cover').value = imgPath;
    };

    document.getElementById('btn-close-modal-settings').onclick = () => this.closeModals();
    document.getElementById('btn-save-settings').onclick = () => this.handleSaveSettings();
    document.getElementById('btn-settings-add-folder').onclick = () => this.promptAddFolder();
  }

  setupIpcListeners() {
    window.api.onProjectsUpdated((updatedProjects) => {
      this.projects = updatedProjects;
      this.applyFilters();
    });

    window.api.onProjectStatusChanged(({ projectId, isRunning }) => {
      if (isRunning) {
        this.runningStatus[projectId] = { startTime: new Date().toISOString() };
      } else {
        delete this.runningStatus[projectId];
      }
      this.updateRunningCounts();
      this.renderGrid();
      if (this.selectedProject && this.selectedProject.id === projectId) {
        this.updateHero(this.selectedProject);
      }
    });

    window.api.onProjectLog(({ projectId, text }) => {
      const logsContainer = document.getElementById('console-logs');
      const p = this.projects.find(x => x.id === projectId);
      const prefix = p ? `[${p.name}] ` : '';
      
      const line = document.createElement('div');
      line.className = 'log-line';
      line.textContent = `${prefix}${text}`;
      logsContainer.appendChild(line);
      logsContainer.scrollTop = logsContainer.scrollHeight;
    });
  }

  getGridColumnCount() {
    const grid = document.getElementById('projects-grid');
    if (!grid || grid.children.length === 0) return 4;
    const cardWidth = grid.children[0].offsetWidth + 24; // width + gap
    return Math.max(1, Math.floor(grid.offsetWidth / cardWidth));
  }

  navigateGrid(delta) {
    if (this.filteredProjects.length === 0) return;
    let newIndex = this.selectedIndex + delta;
    if (newIndex < 0) newIndex = 0;
    if (newIndex >= this.filteredProjects.length) newIndex = this.filteredProjects.length - 1;

    if (newIndex !== this.selectedIndex) {
      this.selectedIndex = newIndex;
      this.sound.playNav();
      this.selectProject(this.filteredProjects[this.selectedIndex]);
      this.scrollToSelectedCard();
    }
  }

  scrollToSelectedCard() {
    const activeCard = document.querySelector('.project-card.focused');
    if (activeCard) {
      activeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  applyFilters() {
    this.filteredProjects = this.projects.filter(p => {
      // Category / Tab filter
      if (this.currentFilter === 'favorites' && !p.isFavorite) return false;
      if (this.currentFilter === 'running' && !this.runningStatus[p.id]) return false;
      if (this.currentFilter !== 'all' && this.currentFilter !== 'favorites' && this.currentFilter !== 'running') {
        if (p.category !== this.currentFilter) return false;
      }

      // Search Query filter
      if (this.searchQuery) {
        const matchName = p.name.toLowerCase().includes(this.searchQuery);
        const matchCat = p.category.toLowerCase().includes(this.searchQuery);
        const matchTags = (p.tags || []).some(t => t.toLowerCase().includes(this.searchQuery));
        const matchDesc = (p.description || '').toLowerCase().includes(this.searchQuery);
        if (!matchName && !matchCat && !matchTags && !matchDesc) return false;
      }

      return true;
    });

    this.updateRunningCounts();
    this.renderGrid();

    // Select first item if available
    if (this.filteredProjects.length > 0) {
      this.selectedIndex = 0;
      this.selectProject(this.filteredProjects[0]);
    } else {
      this.selectedProject = null;
      this.updateHero(null);
    }
  }

  updateRunningCounts() {
    const runningCount = Object.keys(this.runningStatus).length;
    document.getElementById('global-running-count').querySelector('.count-text').textContent = `${runningCount} Rodando`;
    document.getElementById('count-all').textContent = this.projects.length;
    document.getElementById('count-fav').textContent = this.projects.filter(p => p.isFavorite).length;
    document.getElementById('count-running').textContent = runningCount;
  }

  renderGrid() {
    const grid = document.getElementById('projects-grid');
    const emptyState = document.getElementById('empty-state');
    grid.innerHTML = '';

    if (this.filteredProjects.length === 0) {
      emptyState.classList.remove('hidden');
      return;
    }
    emptyState.classList.add('hidden');

    this.filteredProjects.forEach((project, idx) => {
      const isRunning = !!this.runningStatus[project.id];
      const isSelected = this.selectedProject && this.selectedProject.id === project.id;

      const card = document.createElement('div');
      card.className = `project-card ${isSelected ? 'focused' : ''}`;
      card.dataset.id = project.id;

      // Cover HTML
      let coverHtml = '';
      if (project.coverImage) {
        const coverUrl = project.coverImage.startsWith('data:') ? project.coverImage : `file:///${project.coverImage.replace(/\\/g, '/')}`;
        coverHtml = `<div class="card-cover" style="background-image: url('${coverUrl}')">`;
      } else {
        const gradient = this.generateGradient(project.name);
        const icon = this.getCategoryIcon(project.category);
        const initials = project.name.substring(0, 2).toUpperCase();
        coverHtml = `
          <div class="card-cover">
            <div class="generative-cover" style="background: ${gradient}">
              <div class="generative-icon">${icon}</div>
              <div class="generative-initials">${initials}</div>
            </div>
        `;
      }

      card.innerHTML = `
        ${coverHtml}
          ${isRunning ? '<div class="card-running-pill"><span class="pulse-dot"></span> RODANDO</div>' : ''}
          ${project.isFavorite ? '<div class="card-fav-star">★</div>' : ''}
        </div>
        <div class="card-body">
          <span class="card-category">${project.category}</span>
          <h3 class="card-title" title="${project.name}">${project.name}</h3>
          <p class="card-desc">${project.description || 'Sem descrição.'}</p>
          <div class="card-footer">
            <span class="card-badge">${project.launchType.toUpperCase()}</span>
            <button class="card-quick-play" title="Executar">
              <svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
            </button>
          </div>
        </div>
      `;

      card.addEventListener('click', () => {
        this.selectedIndex = idx;
        this.sound.playNav();
        this.selectProject(project);
      });

      card.querySelector('.card-quick-play').addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectProject(project);
        this.launchCurrentProject();
      });

      grid.appendChild(card);
    });
  }

  selectProject(project) {
    this.selectedProject = project;
    this.updateHero(project);

    // Update focused card class in DOM
    document.querySelectorAll('.project-card').forEach(c => {
      c.classList.toggle('focused', c.dataset.id === (project ? project.id : ''));
    });
  }

  updateHero(project) {
    if (!project) {
      document.getElementById('hero-title').textContent = 'Nenhum Projeto Selecionado';
      document.getElementById('hero-desc').textContent = 'Explore ou adicione novas pastas de projetos para começar.';
      document.getElementById('hero-path').textContent = '';
      document.getElementById('hero-tags').innerHTML = '';
      document.getElementById('hero-cover').style.backgroundImage = 'none';
      document.getElementById('hero-backdrop').style.backgroundImage = 'none';
      return;
    }

    const isRunning = !!this.runningStatus[project.id];
    document.getElementById('hero-title').textContent = project.name;
    document.getElementById('hero-category').textContent = project.category.toUpperCase();
    document.getElementById('hero-desc').textContent = project.description || 'Projeto local pronto para execução.';
    document.getElementById('hero-path').textContent = project.path;

    // Status Tag
    const statusTag = document.getElementById('hero-status-tag');
    if (isRunning) {
      statusTag.className = 'status-tag running';
      statusTag.textContent = 'EM EXECUÇÃO';
      document.getElementById('hero-btn-play').classList.add('hidden');
      document.getElementById('hero-btn-stop').classList.remove('hidden');
    } else {
      statusTag.className = 'status-tag';
      statusTag.textContent = 'PRONTO';
      document.getElementById('hero-btn-play').classList.remove('hidden');
      document.getElementById('hero-btn-stop').classList.add('hidden');
    }

    // Tech Tags
    const tagsContainer = document.getElementById('hero-tags');
    tagsContainer.innerHTML = (project.tags || []).map(t => `<span class="tech-tag">${t}</span>`).join('');

    // Favorite Icon
    const favBtn = document.getElementById('hero-btn-fav');
    favBtn.classList.toggle('favorited', !!project.isFavorite);

    // Cover Artwork
    const coverElem = document.getElementById('hero-cover');
    const backdropElem = document.getElementById('hero-backdrop');
    if (project.coverImage) {
      const coverUrl = project.coverImage.startsWith('data:') ? project.coverImage : `file:///${project.coverImage.replace(/\\/g, '/')}`;
      coverElem.innerHTML = '';
      coverElem.style.backgroundImage = `url('${coverUrl}')`;
      coverElem.style.background = '';
      backdropElem.style.backgroundImage = `url('${coverUrl}')`;
    } else {
      const gradient = this.generateGradient(project.name);
      const icon = this.getCategoryIcon(project.category);
      const initials = project.name.substring(0, 2).toUpperCase();
      coverElem.style.backgroundImage = 'none';
      coverElem.innerHTML = `
        <div class="generative-cover" style="background: ${gradient}">
          <div class="generative-icon" style="font-size: 4rem;">${icon}</div>
          <div class="generative-initials" style="font-size: 2.2rem;">${initials}</div>
        </div>
      `;
      backdropElem.style.backgroundImage = 'none';
      backdropElem.style.background = gradient;
    }
  }

  showToast(text, duration = 4000) {
    const toast = document.getElementById('toast-log-pill');
    document.getElementById('toast-text').textContent = text;
    toast.classList.remove('hidden');

    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      this.hideToast();
    }, duration);
  }

  hideToast() {
    const toast = document.getElementById('toast-log-pill');
    if (toast) toast.classList.add('hidden');
  }

  async launchCurrentProject() {
    if (!this.selectedProject) return;
    this.sound.playLaunch();
    
    // Only open big console if explicitly opted-in in settings; otherwise show sleek toast
    if (this.appConfig?.settings?.autoOpenConsole) {
      this.toggleLogsDrawer(true);
    } else {
      this.showToast(`Iniciando "${this.selectedProject.name}"...`);
    }

    await window.api.launchProject(this.selectedProject);
  }

  async stopCurrentProject() {
    if (!this.selectedProject) return;
    this.showToast(`Encerrando "${this.selectedProject.name}"...`);
    await window.api.stopProject(this.selectedProject.id);
  }

  async toggleFavorite(projectId) {
    this.sound.playFav();
    const isFav = await window.api.toggleFavorite(projectId);
    const p = this.projects.find(x => x.id === projectId);
    if (p) p.isFavorite = isFav;
    this.applyFilters();
  }

  async promptAddFolder() {
    const res = await window.api.browseFolder();
    if (res.added) {
      this.sound.playNav();
      this.projects = res.projects;
      this.applyFilters();
    }
  }

  toggleLogsDrawer(force) {
    const drawer = document.getElementById('console-drawer');
    this.logsDrawerOpen = force !== undefined ? force : !this.logsDrawerOpen;
    drawer.classList.toggle('open', this.logsDrawerOpen);
    if (this.logsDrawerOpen) {
      this.hideToast();
    }
  }

  openEditModal(project) {
    document.getElementById('edit-project-id').value = project.id;
    document.getElementById('edit-project-name').value = project.name;
    document.getElementById('edit-project-category').value = project.category;
    document.getElementById('edit-project-command').value = project.launchCommand || '';
    document.getElementById('edit-project-cover').value = project.coverImage || '';
    document.getElementById('edit-project-desc').value = project.description || '';
    document.getElementById('modal-edit-project').classList.remove('hidden');
  }

  async handleSaveProjectEdit(e) {
    e.preventDefault();
    const id = document.getElementById('edit-project-id').value;
    const name = document.getElementById('edit-project-name').value;
    const category = document.getElementById('edit-project-category').value;
    const launchCommand = document.getElementById('edit-project-command').value;
    const coverImage = document.getElementById('edit-project-cover').value;
    const description = document.getElementById('edit-project-desc').value;

    const override = { name, category, launchCommand, coverImage, description };
    this.projects = await window.api.saveProjectOverride(id, override);
    this.closeModals();
    this.applyFilters();
  }

  async openSettingsModal() {
    this.appConfig = await window.api.getConfig();
    const list = document.getElementById('monitored-folders-list');
    list.innerHTML = '';

    const paths = (this.appConfig.scanPaths || []);
    paths.forEach((p, idx) => {
      const li = document.createElement('li');
      li.className = 'monitored-item';
      li.innerHTML = `
        <span>${p}</span>
        <button class="btn-remove" data-index="${idx}">Remover</button>
      `;
      li.querySelector('.btn-remove').onclick = () => {
        paths.splice(idx, 1);
        this.appConfig.scanPaths = paths;
        this.openSettingsModal();
      };
      list.appendChild(li);
    });

    document.getElementById('setting-fullscreen').checked = !!this.appConfig.settings?.startFullscreen;
    document.getElementById('setting-sound-effects').checked = this.appConfig.settings?.soundEffects !== false;
    document.getElementById('setting-auto-open-console').checked = !!this.appConfig.settings?.autoOpenConsole;
    document.getElementById('modal-settings').classList.remove('hidden');
  }

  async handleSaveSettings() {
    this.appConfig.settings = {
      startFullscreen: document.getElementById('setting-fullscreen').checked,
      soundEffects: document.getElementById('setting-sound-effects').checked,
      autoOpenConsole: document.getElementById('setting-auto-open-console').checked,
    };
    this.sound.enabled = this.appConfig.settings.soundEffects;
    this.projects = await window.api.saveConfig(this.appConfig);
    this.closeModals();
    this.applyFilters();
  }

  closeModals() {
    document.getElementById('modal-edit-project').classList.add('hidden');
    document.getElementById('modal-settings').classList.add('hidden');
    document.getElementById('modal-update-ready').classList.add('hidden');
  }

  async setupUpdater() {
    try {
      const version = await window.api.getAppVersion();
      if (version) {
        document.getElementById('current-app-version').textContent = `v${version}`;
      }
    } catch (e) {}

    // Escuta eventos de status do updater
    window.api.onUpdaterStatus((status) => {
      this.handleUpdaterStatus(status);
    });

    // Botão de checar atualizações manual nas configurações
    const btnCheck = document.getElementById('btn-check-updates-manual');
    if (btnCheck) {
      btnCheck.onclick = async () => {
        btnCheck.disabled = true;
        btnCheck.textContent = '⏳ Verificando...';
        await window.api.checkForUpdates();
        setTimeout(() => {
          btnCheck.disabled = false;
          btnCheck.textContent = '🔍 Verificar Atualizações';
        }, 3000);
      };
    }

    // Ação do pill no topo
    const btnPillAction = document.getElementById('btn-updater-pill-action');
    if (btnPillAction) {
      btnPillAction.onclick = () => {
        document.getElementById('modal-update-ready').classList.remove('hidden');
      };
    }

    // Modal de Atualização
    document.getElementById('btn-close-modal-update').onclick = () => this.closeModals();
    document.getElementById('btn-update-later').onclick = () => this.closeModals();
    document.getElementById('btn-update-restart-now').onclick = async () => {
      await window.api.quitAndInstallUpdate();
    };
  }

  handleUpdaterStatus(statusObj) {
    const { status, version, text, percent } = statusObj;
    const desc = document.getElementById('update-status-desc');
    const pill = document.getElementById('updater-pill');
    const pillText = document.getElementById('updater-pill-text');
    const progressContainer = document.getElementById('update-progress-container');
    const progressFill = document.getElementById('update-progress-fill');
    const modalReady = document.getElementById('modal-update-ready');
    const modalVersion = document.getElementById('modal-update-version');

    if (text && desc) desc.textContent = text;

    switch (status) {
      case 'checking':
        if (desc) desc.textContent = 'Buscando atualizações no GitHub...';
        break;

      case 'available':
        pill.classList.remove('hidden');
        pillText.textContent = `Baixando v${version}...`;
        progressContainer.classList.remove('hidden');
        progressFill.style.width = '0%';
        this.showToast(`Nova versão v${version} encontrada! Baixando...`);
        break;

      case 'downloading':
        pill.classList.remove('hidden');
        pillText.textContent = `Baixando: ${percent}%`;
        progressContainer.classList.remove('hidden');
        progressFill.style.width = `${percent}%`;
        break;

      case 'downloaded':
        pill.classList.remove('hidden');
        pillText.textContent = `v${version} pronta!`;
        progressContainer.classList.add('hidden');
        modalVersion.textContent = `v${version}`;
        modalReady.classList.remove('hidden');
        this.showToast(`Versão v${version} baixada! Reinicie para aplicar.`);
        break;

      case 'up-to-date':
        pill.classList.add('hidden');
        progressContainer.classList.add('hidden');
        break;

      case 'dev-mode':
        pill.classList.add('hidden');
        progressContainer.classList.add('hidden');
        break;

      case 'error':
        progressContainer.classList.add('hidden');
        break;
    }
  }

  generateGradient(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
    const colors = [
      ['#0f2027', '#203a43', '#2c5364'],
      ['#1f4037', '#99f2c8'],
      ['#2c3e50', '#3498db'],
      ['#1a2a6c', '#b21f1f', '#fdbb2d'],
      ['#3a1c71', '#d76d77', '#ffaf7b'],
      ['#134e5e', '#71b280'],
      ['#4b1248', '#f0c27b'],
      ['#23074d', '#cc5333']
    ];
    const pair = colors[Math.abs(hash) % colors.length];
    return `linear-gradient(135deg, ${pair.join(', ')})`;
  }

  getCategoryIcon(cat) {
    switch (cat) {
      case 'Jogo': return '🎮';
      case 'Web App': return '🌐';
      case 'IA & Automação': return '🤖';
      case 'Extensão': return '🧩';
      default: return '💻';
    }
  }

  // Gamepad Loop
  startGamepadLoop() {
    const pollGamepad = () => {
      const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = Array.from(gamepads).find(g => g && g.connected);

      if (gp) {
        // Stick / Dpad navigation
        const axisX = gp.axes[0] || (gp.buttons[14]?.pressed ? -1 : gp.buttons[15]?.pressed ? 1 : 0);
        const axisY = gp.axes[1] || (gp.buttons[12]?.pressed ? -1 : gp.buttons[13]?.pressed ? 1 : 0);

        if (axisX > 0.6 && this.lastGamepadAxes.x <= 0.6) this.navigateGrid(1);
        if (axisX < -0.6 && this.lastGamepadAxes.x >= -0.6) this.navigateGrid(-1);
        if (axisY > 0.6 && this.lastGamepadAxes.y <= 0.6) this.navigateGrid(this.getGridColumnCount());
        if (axisY < -0.6 && this.lastGamepadAxes.y >= -0.6) this.navigateGrid(-this.getGridColumnCount());

        this.lastGamepadAxes = { x: axisX, y: axisY };

        // Button A (0) -> Launch / Play
        if (gp.buttons[0]?.pressed && !this.lastGamepadButtons[0]) {
          if (this.selectedProject) this.launchCurrentProject();
        }
        // Button B (1) -> Close modal / back
        if (gp.buttons[1]?.pressed && !this.lastGamepadButtons[1]) {
          this.closeModals();
        }
        // Button Y (3) -> Favorite
        if (gp.buttons[3]?.pressed && !this.lastGamepadButtons[3]) {
          if (this.selectedProject) this.toggleFavorite(this.selectedProject.id);
        }

        this.lastGamepadButtons = {
          0: gp.buttons[0]?.pressed,
          1: gp.buttons[1]?.pressed,
          3: gp.buttons[3]?.pressed
        };
      }

      requestAnimationFrame(pollGamepad);
    };

    requestAnimationFrame(pollGamepad);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new DevDeckApp();
  app.init();
});

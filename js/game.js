(() => {
  const {
    CONFIG, clamp, laneToX, GRID3X3,
    STAGES, LEVELS, SKINS, EFFECT_GROUPS, effectKey,
    UPGRADE_COSTS, UPGRADE_DEFS, upgradeVal,
    PERK_DEFS, CONSUMABLE_DEFS,
    DAILY_REWARDS, DAILY_CHESTS, DAILY_LEVEL,
    MISSION_POOL, todayKey, todaySeed,
    PERF, PerfGov, SoundEngine, Input,
    PlayerState, Player, World, isPlatform, isPowerup,
    Renderer, FlightEffects, VKIntegration
  } = window.NG;
  const { setShipModel, drawShipModel } = window.NG_MODELS;
  const COL = CONFIG.colors;
  const TRACK = CONFIG.track;
  /* ==================== Главный класс игры ==================== */
  var SAVE_KEY = "neonGlider.profile";
  var START_ACTIONS = new Set(["jump", "tap", "touch-tap"]);
  function read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  }
  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
    }
  }

  const PROGRESS_FIELDS = [
    "walletEarned", "walletSpent", "totalRuns", "totalDistance",
    "hyperStart", "hyperStartUsed", "spareShield", "spareShieldUsed"
  ];
  function readProgressCounters(data) {
    return PROGRESS_FIELDS.map((_, i) => {
      const n = data?.[i];
      return Number.isSafeInteger(n) && n >= 0 ? n : 0;
    });
  }
  function legacyProgress(profile) {
    return readProgressCounters([
      profile.walletEarned ?? profile.wallet, profile.walletSpent, profile.totalRuns,
      profile.totalDistance, profile.consumables?.hyperStart, 0, profile.consumables?.spareShield, 0
    ]);
  }
  function normalizeMissions(missions) {
    if (!Array.isArray(missions) || missions.length !== 3) return null;
    const normalized = missions.map(mission => {
      const def = MISSION_POOL.find(item => item.type === mission?.type);
      if (!def) return null;
      const target = Number.isSafeInteger(mission.target) && mission.target > 0 ? mission.target : def.base;
      const progress = clamp(Number.isFinite(mission.progress) ? mission.progress : 0, 0, target);
      const reward = Number.isSafeInteger(mission.reward) && mission.reward >= 0 ? mission.reward : def.reward;
      return { type: def.type, scope: mission.scope === "run" ? "run" : "total",
        target, progress, reward, done: mission.done === true, label: def.fmt(target) };
    });
    return normalized.every(Boolean) ? normalized : null;
  }

  var Game = class {
    constructor() {
      this.container = document.getElementById("game-container");
      this.renderer = new Renderer(document.getElementById("game"));
      PerfGov.bind(() => {
        this.nextDrawAt = null;
        this.renderer.resize();
        if (this.renderer.skin) setShipModel(this.renderer.skin.model || "classic");
      });
      this.input = new Input(this.container);
      this.player = new Player();
      this.world = new World();
      this.menuWorld = new World();
      this.menuDistance = 0;
      this.menuPreviewMode = "";
      this.errorGame = new window.NG_ERROR_MODE.ErrorMode(this.container);
      this.errorGame.prepareGrid();
      this.tunnelGame = new window.NG_TUNNEL_MODE.TunnelMode(this.container);
      this.tube360 = new window.NG_TUNNEL_MODE.Tube360Section();
      this.ghostApi = window.NG_GHOST || null;
      this.ghostRecorder = this.ghostApi ? new this.ghostApi.GhostRecorder() : null;
      this.ghostPlayer = this.ghostApi ? new this.ghostApi.GhostPlayer() : null;
      this.vk = new VKIntegration(this.container);
      const saved = read(SAVE_KEY, {});
      this.tutorialSeen = saved.tutorialSeen === true;
      this.soundEnabled = saved.sound !== false;
      this.musicEnabled = saved.music !== false;
      this.vibrationEnabled = saved.vibration !== false;
      this.infiniteShield = saved.infiniteShield === true;
      this.trainingRun = false;
      this.touchMode = saved.touchMode === "joystick" ? "joystick" : "swipe";
      this.input.setTouchMode(this.touchMode);
      this.errorControlMode = saved.errorControlMode === "joystick" ? "joystick" : "touch";
      this.errorGame.setControlMode(this.errorControlMode);
      this.sound = new SoundEngine(this.soundEnabled, this.musicEnabled);
      this.effects = new FlightEffects(saved.effects);
      // Кошелёк = заработано − потрачено. Оба счётчика только растут, поэтому
      // при слиянии с облаком берётся максимум каждого и потраченное не «возвращается».
      const legacyWallet = Math.max(0, Number(saved.wallet) || 0);
      this.walletEarned = Number.isFinite(saved.walletEarned) ? Math.max(0, saved.walletEarned) : legacyWallet;
      this.walletSpent = Number.isFinite(saved.walletSpent) ? Math.max(0, saved.walletSpent) : 0;
      this.wallet = Math.max(0, this.walletEarned - this.walletSpent);
      this.unlockedSkins = new Set(["neon", ...(Array.isArray(saved.unlockedSkins) ? saved.unlockedSkins : [])]);
      this.unlockedEffects = new Set(Array.isArray(saved.unlockedEffects) ? saved.unlockedEffects : []);
      for (const group of EFFECT_GROUPS) {
        for (const [val, , price] of group.options) {
          if (price === 0) this.unlockedEffects.add(effectKey(group.id, val));
        }
      }
      for (const group of EFFECT_GROUPS) {
        if (!this.isEffectUnlocked(group.id, this.effects.selected[group.id])) {
          this.effects.selected[group.id] = group.options[0][0];
        }
      }
      const savedSkin = SKINS.find((skin) => skin.id === saved.skin);
      this.skin = savedSkin && this.unlockedSkins.has(savedSkin.id) ? savedSkin : SKINS[0];
      this.previewSkin = null;
      this.trialSkin = null;
      this.pendingEffectBuy = null;
      this.upgrades = {
        magnet: clamp(Math.floor(Number(saved.upgrades?.magnet) || 1), 1, 10),
        nitro: clamp(Math.floor(Number(saved.upgrades?.nitro) || 1), 1, 10),
        shield: clamp(Math.floor(Number(saved.upgrades?.shield) || 1), 1, 10)
      };
      this.records = new Map();
      for (const level of [...LEVELS.filter((l) => l.id !== "endless"), DAILY_LEVEL]) {
        const record = saved.records?.[level.id];
        if (record && Number.isFinite(record.score)) this.records.set(level.id, record);
      }
      this.freeRerollDate = typeof saved.freeRerollDate === "string" ? saved.freeRerollDate : "";
      this.missions = normalizeMissions(saved.missions) || this.generateMissions();
      this.dailyStreak = clamp(Math.floor(Number(saved.dailyStreak) || 0), 0, 7);
      this.lastClaimDate = typeof saved.lastClaimDate === "string" ? saved.lastClaimDate : "";
      this.dailyTrackDate = typeof saved.dailyTrackDate === "string" ? saved.dailyTrackDate : "";
      this.dailyChests = this.dailyTrackDate === todayKey() ? (Number(saved.dailyChests) || 0) : 0;
      this.favPrompted = saved.favPrompted === true;
      this.selectedPerk = typeof saved.perk === "string" && this.isPerkUnlocked(saved.perk) ? saved.perk : "classic";
      this.consumables = {
        hyperStart: Math.max(0, Math.floor(Number(saved.consumables?.hyperStart) || 0)),
        spareShield: Math.max(0, Math.floor(Number(saved.consumables?.spareShield) || 0))
      };
      this.ftueActive = false;
      this.hitstopTimer = 0;
      this.runPowerups = 0;
      this.portalActive = false;
      this.portalKind = "error";
      this.portalTimer = 0;
      this.portalMax = 21;
      this.portalDist = 0;
      this.portalExitDist = 0;
      this.portalLane = 1;
      this.portalFlash = 0;
      this.portalBonus = 0;
      this.activeTube = null;
      this.hyperTargetDist = 0;
      this.hyperUsed = false;
      const savedLevel = LEVELS.find((level) => level.id === saved.level);
      this.level = savedLevel && this.isLevelUnlocked(savedLevel) ? savedLevel : LEVELS[0];
      this.endlessBest = Math.max(0, Number(read(CONFIG.game.storageKey, 0))) || 0;
      this.endlessBestDist = Math.max(0, Number(saved.endlessBestDist) || 0);
      this.totalRuns = Math.max(0, Math.floor(Number(saved.totalRuns) || 0));
      this.totalDistance = Math.max(0, Math.floor(Number(saved.totalDistance) || 0));
      this.progressDevice = read("neonGlider.progressDevice", "") || crypto.randomUUID?.()
        || Math.random().toString(36).slice(2);
      write("neonGlider.progressDevice", this.progressDevice);
      this.progressBase = saved.progress?.base ? readProgressCounters(saved.progress.base) : legacyProgress(saved);
      this.progressDevices = new Map(Object.entries(saved.progress?.devices || {}).map(
        ([id, counters]) => [id, readProgressCounters(counters)]
      ));
      this.localLegacyConsumables = saved.consumables != null;
      this.applyProgress();
      this.savedGhosts = this.loadSavedGhosts(saved.savedGhosts);
      this.selectedGhostId = typeof saved.selectedGhostId === "string" && saved.selectedGhostId
        ? saved.selectedGhostId
        : (this.ghostApi?.BUILTIN_GHOSTS?.[0]?.id || "");
      this.pendingIncomingGhost = null;
      this.lastRunGhost = null;
      this.playerName = typeof saved.playerName === "string" && saved.playerName.trim() ? saved.playerName.trim().slice(0, 16) : "Игрок";
      this.state = "menu";
      this.screen = "home";
      this.activeFolder = this.level.stage || "classic";
      this.controlHintTimer = 0;
      this.runInputsCount = 0;
      this.distance = 0;
      this.clock = 0;
      this.demoTime = 0;
      this.dayPhase = this.level.startPhase ?? 0.45;
      this.previewStart = 0;
      this.tricks = 0;
      this.trickAt = -Infinity;
      this.bankedRunCoins = 0;
      this.bankedRunDistance = 0;
      this.runCounted = false;
      this.errorNearMisses = 0;
      this.runBonusCoins = 0;
      this.popups = [];
      this.runTime = 0;
      this.speed = this.level.speed;
      this.flash = 0;
      this.shake = 0;
      this.speedTier = 0;
      this.speedFlash = 0;
      this.speedFlashColor = "#78f5ff";
      this.resultTime = 0;
      this.crashTime = 0;
      this.winTime = 0;
      this.resumeTimer = 0;
      this.lastCountdownNum = 0;
      this.lastCleared = false;
      this.startBest = 0;
      this.startBestDist = 0;
      this.recordBeaten = false;
      this.recordArchPassed = false;
      this.reviveUsed = false;
      this.reviveMode = null;
      this.reviving = false;
      this.coinsDoubled = false;
      this.crashCount = 0;
      this.shield = false;
      this.magnetTimer = 0;
      this.nitroTimer = 0;
      this.invulnTimer = 0;
      this.frame = null;
      this.lastTimestamp = null;
      this.nextDrawAt = null;
      this.nextUpdateAt = null;
      this._saveTimer = null;
      this._pendingSaveSync = false;
      this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.touchControls = window.matchMedia("(pointer: coarse)");
      this.loop = this.loop.bind(this);
      this.menu = document.getElementById("menu");
      this.home = this.menu.querySelector(".menu__home");
      this.selection = document.getElementById("selection");
      this.selectionTitle = document.getElementById("selection-title");
      this.selectionWallet = document.getElementById("selection-wallet");
      this.menuWallet = document.getElementById("menu-wallet");
      this.menuBest = document.getElementById("menu-best");
      this.menuStars = document.getElementById("menu-stars");
      this.prevSkinBtn = document.getElementById("prev-skin");
      this.nextSkinBtn = document.getElementById("next-skin");
      this.menuGliderTag = document.getElementById("menu-glider-tag");
      this.upgradesDot = document.getElementById("upgrades-dot");
      this.play = document.getElementById("play");
      this.openLevels = document.getElementById("open-levels");
      this.openModes = document.getElementById("open-modes");
      this.openSkins = document.getElementById("open-skins");
      this.openUpgrades = document.getElementById("open-upgrades");
      this.openMissions = document.getElementById("open-missions");
      this.openDaily = document.getElementById("open-daily");
      this.dailyDot = document.getElementById("daily-dot");
      this.openTopMenu = document.getElementById("open-top-menu");
      this.topMenuDropdown = document.getElementById("top-menu-dropdown");
      this.openStats = document.getElementById("open-stats");
      this.openLeaderboard = document.getElementById("open-leaderboard");
      this.inviteFriendBtn = document.getElementById("invite-friend");
      this.openSettings = document.getElementById("open-settings");
      this.back = document.getElementById("menu-back");
      this.folderList = document.getElementById("folder-list");
      this.levelList = document.getElementById("level-list");
      this.modesList = document.getElementById("modes-list");
      this.skinCollection = document.getElementById("skin-collection");
      this.skinFilters = document.getElementById("skin-filters");
      this.skinFilter = "all";
      this.skinFilterButtons = new Map();
      this.skinList = document.getElementById("skin-list");
      this.perkList = document.getElementById("perk-list");
      this.upgradeList = document.getElementById("upgrade-list");
      this.adCoinsUpgrades = document.getElementById("ad-coins-upgrades");
      this.missionList = document.getElementById("mission-list");
      this.statsPanel = document.getElementById("stats-panel");
      this.dailyPanel = document.getElementById("daily-panel");
      this.dailyDateLabel = document.getElementById("daily-date-label");
      this.dailyChestsEl = document.getElementById("daily-chests");
      this.playDailyBtn = document.getElementById("play-daily");
      this.dailyStreakLabel = document.getElementById("daily-streak-label");
      this.dailyGrid = document.getElementById("daily-grid");
      this.claimDailyBtn = document.getElementById("claim-daily");
      this.effectList = document.getElementById("effect-list");
      this.settingsList = document.getElementById("settings-list");
      this.openControls = document.getElementById("open-controls");
      this.openPromo = document.getElementById("open-promo");
      this.settingsControlsValue = document.getElementById("settings-controls-value");
      this.settingsPromoValue = document.getElementById("settings-promo-value");
      this.controlsList = document.getElementById("controls-list");
      this.promoPanel = document.getElementById("promo-panel");
      this.promoInput = document.getElementById("promo-input");
      this.promoSubmit = document.getElementById("promo-submit");
      this.promoStatus = document.getElementById("promo-status");
      this.ghostPanel = document.getElementById("ghost-panel");
      this.ghostList = document.getElementById("ghost-list");
      this.ghostLinkInput = document.getElementById("ghost-link-input");
      this.ghostLinkAdd = document.getElementById("ghost-link-add");
      this.ghostLinkStatus = document.getElementById("ghost-link-status");
      this.playGhostBtn = document.getElementById("play-ghost");
      this.controlJoystick = document.getElementById("control-joystick");
      this.controlSwipe = document.getElementById("control-swipe");
      this.errorControlTouch = document.getElementById("error-control-touch");
      this.errorControlJoystick = document.getElementById("error-control-joystick");
      this.appearanceTabs = document.getElementById("appearance-tabs");
      this.garageStage = document.getElementById("garage-stage");
      this.garagePreview = document.getElementById("garage-preview");
      this.skinTab = document.getElementById("skin-tab");
      this.effectsTab = document.getElementById("effects-tab");
      this.perksTab = document.getElementById("perks-tab");
      this.buyBar = document.getElementById("buy-bar");
      this.buyAction = document.getElementById("buy-action");
      this.adCoinsBuy = document.getElementById("ad-coins-buy");
      this.trialAction = document.getElementById("trial-action");
      this.buyHint = document.getElementById("buy-hint");
      this.overlay = document.getElementById("overlay");
      this.overlayTitle = document.getElementById("overlay-title");
      this.overlayHint = document.getElementById("overlay-hint");
      this.overlayStars = document.getElementById("overlay-stars");
      this.overlayMissions = document.getElementById("overlay-missions");
      this.overlayNext = document.getElementById("overlay-next");
      this.overlayRevive = document.getElementById("overlay-revive");
      this.overlayDouble = document.getElementById("overlay-double");
      this.overlayGhostShare = document.getElementById("overlay-ghost-share");
      this.overlayStory = document.getElementById("overlay-story");
      this.overlayAction = document.getElementById("overlay-action");
      this.overlayRestart = document.getElementById("overlay-restart");
      this.overlayMenu = document.getElementById("overlay-menu");
      this.pauseButton = document.getElementById("pause");
      this.uiToast = document.getElementById("ui-toast");
      this._toastTimer = null;
      this._confirmAction = null;
      this._confirmTimer = null;
      this.hudControlHint = document.getElementById("hud-control-hint");
      this.hudConsumables = document.getElementById("hud-consumables");
      this.useHyperBtn = document.getElementById("use-hyperstart");
      this.useSpareShieldBtn = document.getElementById("use-spare-shield");
      this.overlayControls = document.getElementById("overlay-controls");
      this.overlayControlsText = document.getElementById("overlay-controls-text");
      this.pauseControlSwitch = document.getElementById("pause-control-switch");
      this.overlayAudio = document.getElementById("overlay-audio");
      this.pauseSoundToggle = document.getElementById("pause-sound");
      this.pauseMusicToggle = document.getElementById("pause-music");
      this.pauseVibrationToggle = document.getElementById("pause-vibration");
      this.soundToggle = document.getElementById("sound-toggle");
      this.musicToggle = document.getElementById("music-toggle");
      this.vibrationToggle = document.getElementById("vibration-toggle");
      this.stageHeaders = new Map();
      this.folderCards = new Map();
      this.modeCards = new Map();
      this.levelButtons = new Map();
      this.skinButtons = new Map();
      this.upgradeCards = new Map();
      this.consumableCards = new Map();
      this.effectSelects = new Map();
      this.buildChoices();
      this.buildUpgrades();
      this.buildEffects();
      this.bindEvents();
      this.updateChoices();
      this.updateSoundButton();
      this.updateMusicButton();
      this.updateVibrationButton();
      this.renderer.setLevel(this.level);
      this.renderer.setSkin(this.skin);
      this.syncMenuPreview(true);
      this.play.disabled = false;
      this.openLevels.disabled = false;
      if (this.openModes) this.openModes.disabled = false;
      this.openSkins.disabled = false;
      this.openUpgrades.disabled = false;
      if (this.openMissions) this.openMissions.disabled = false;
      this.openDaily.disabled = false;
      if (this.openTopMenu) this.openTopMenu.disabled = false;
      this.openStats.disabled = false;
      this.openLeaderboard.disabled = false;
      this.inviteFriendBtn.disabled = false;
      this.openSettings.disabled = false;
      this.vk.init((cloud) => this.mergeCloudProfile(cloud), {
        getProfile: () => this.flushProfileSave(false),
        onInsets: () => {
          this.renderer.updateSafeInsets();
          this.draw();
        },
        onHide: () => {
          if (this._saveTimer !== null) this.saveProfile(true, true);
          this.vk.flushCloud();
          this.pause();
          this.sound.updateEngine(false);
          this.sound.updateMusic(false);
          this.sound.suspend();
          this.cancelFrame();
        },
        onRestore: () => {
          this.lastTimestamp = null;
          if (this.state === "playing" || this.state === "resuming") this.sound.unlock();
          this.draw();
          this.scheduleFrame();
        },
        onAdStart: () => {
          this.sound.updateEngine(false);
          this.sound.updateMusic(false);
          this.sound.suspend();
        },
        onAdEnd: () => {
          if (this.state === "playing" || this.state === "resuming") this.sound.unlock();
        },
        onAdState: () => {
          this.refreshAdButtons();
        }
      });
      this.checkIncomingGhostLink();
    }
    isTrackCleared(levelId) {
      return Boolean(this.records?.get(levelId)?.cleared);
    }
    getStageProgress(stageId) {
      const stage = STAGES.find((s) => s.id === stageId);
      if (!stage) return { done: 0, total: 0 };
      let done = 0;
      for (const id of stage.tracks) {
        if (this.isTrackCleared(id)) done++;
      }
      return { done, total: stage.tracks.length };
    }
    isStageCleared(stageId) {
      const { done, total } = this.getStageProgress(stageId);
      return total > 0 && done >= total;
    }
    isStageUnlocked(stageId) {
      const stage = STAGES.find((s) => s.id === stageId);
      if (!stage) return true;
      if (!stage.requiresStage) return true;
      return this.isStageCleared(stage.requiresStage);
    }
    isLevelUnlocked(level) {
      if (!level || level.id === "daily") return true;
      if (level.stage && !this.isStageUnlocked(level.stage)) return false;
      if (level.requiresStageClear && !this.isStageCleared(level.requiresStageClear)) return false;
      if (level.requires && !this.isTrackCleared(level.requires)) return false;
      return true;
    }
    getLevelLockReason(level) {
      const stage = STAGES.find((s) => s.id === level.stage);
      if (stage && !this.isStageUnlocked(stage.id)) {
        return stage.unlockLabel || "Пройди предыдущий этап";
      }
      if (level.requiresStageClear && !this.isStageCleared(level.requiresStageClear)) {
        const reqStage = STAGES.find((s) => s.id === level.requiresStageClear);
        const prog = this.getStageProgress(level.requiresStageClear);
        return `Пройди 3 трассы этапа (${prog.done}/${prog.total})`;
      }
      if (level.requires && !this.isTrackCleared(level.requires)) {
        const prev = LEVELS.find((l) => l.id === level.requires);
        return `Пройди «${prev ? prev.name : "предыдущую трассу"}»`;
      }
      return "";
    }
    getUnlockedPortals() {
      // Порталы в Классике открываются по мере прохождения обучающих трасс:
      // 1-я трасса -> портал в Сетку 3×3, 2-я -> в Туннель 360°, 3-я -> в ERROR.
      // Также портал остаётся открытым, если соответствующий этап пройден целиком.
      const out = [];
      const classicDone = this.getStageProgress("classic").done;
      let idx = 0;
      for (const st of STAGES) {
        if (!st.portal) continue;
        if (idx < classicDone || this.isStageCleared(st.id)) out.push(st.portal);
        idx++;
      }
      return out;
    }
    getPortalStageName(portal) {
      const st = STAGES.find((s) => s.portal === portal);
      return st ? st.shortName : portal;
    }
    nextPortalKind(current) {
      const portals = this.getUnlockedPortals();
      if (!portals.length) return null;
      const idx = portals.indexOf(current);
      return portals[(idx + 1) % portals.length];
    }
    getNextCampaignLevel(level) {
      const order = [];
      for (const st of STAGES) {
        for (const tid of st.tracks) order.push(tid);
      }
      const idx = order.indexOf(level?.id);
      if (idx < 0 || idx + 1 >= order.length) return null;
      return LEVELS.find((l) => l.id === order[idx + 1]) || null;
    }
    syncMenuPreview(force = false) {
      const mode = this.level?.mode || "classic";
      if (!force && this.menuPreviewMode === mode) return;
      this.menuPreviewMode = mode;
      this.menuDistance = 0;
      if (mode === "tunnel") {
        this.tunnelGame.resetMenuDemo();
      } else if (mode === "error") {
        this.errorGame.resetMenuDemo();
      } else {
        const wMode = mode === "grid3x3" ? "grid3x3" : "classic";
        this.menuWorld.reset(0, this.level?.gap || CONFIG.obstacles.gapTime, 0, wMode, {});
        const demoSpeed = Math.max(12, this.level?.speed || 12);
        while (this.menuWorld.nextRow < CONFIG.camera.farZ) {
          if (wMode === "grid3x3") this.menuWorld.spawnGridWave(demoSpeed);
          else this.menuWorld.spawnRow(demoSpeed, 0, true, false);
        }
      }
    }
    showToast(text, tone = "info", duration = 2200) {
      if (!this.uiToast) return;
      this.uiToast.textContent = text;
      this.uiToast.dataset.tone = tone;
      this.uiToast.hidden = false;
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => {
        if (this.uiToast) this.uiToast.hidden = true;
      }, duration);
    }
    nudgeLocked(el, message) {
      this.sound.playError();
      this.vibrate([12, 24, 12]);
      if (el) {
        el.classList.remove("is-shake");
        void el.offsetWidth;
        el.classList.add("is-shake");
        setTimeout(() => el.classList.remove("is-shake"), 340);
      }
      if (message) this.showToast(`🔒 ${message}`, "warn");
    }
    resetPauseConfirm() {
      clearTimeout(this._confirmTimer);
      this._confirmTimer = null;
      this._confirmAction = null;
      if (this.overlayRestart) {
        this.overlayRestart.textContent = "Заново ↻";
        this.overlayRestart.classList.remove("button--confirm-danger");
      }
      if (this.overlayMenu && !this.pendingIncomingGhost) {
        this.overlayMenu.textContent = "Главное меню";
        this.overlayMenu.classList.remove("button--confirm-danger");
      }
    }
    getStageStars(stageId) {
      const stage = STAGES.find((s) => s.id === stageId);
      if (!stage) return { earned: 0, total: 0 };
      let earned = 0, total = 0;
      for (const tid of stage.tracks) {
        const lvl = LEVELS.find((l) => l.id === tid);
        if (!lvl?.stars) continue;
        total += 3;
        const mask = Number(this.records?.get(tid)?.stars) || (this.isTrackCleared(tid) ? 1 : 0);
        for (let b = 0; b < 3; b++) if (mask & (1 << b)) earned++;
      }
      return { earned, total };
    }
    getTotalStars() {
      let earned = 0, total = 0;
      for (const st of STAGES) {
        const s = this.getStageStars(st.id);
        earned += s.earned;
        total += s.total;
      }
      return { earned, total };
    }
    canAffordAnyUpgrade() {
      for (const def of UPGRADE_DEFS) {
        const lvl = this.upgrades[def.id] || 1;
        if (lvl < def.maxLevel && this.wallet >= (UPGRADE_COSTS[lvl - 1] ?? 440)) return true;
      }
      return false;
    }
    cycleOwnedSkin(dir) {
      const owned = SKINS.filter((s) => this.unlockedSkins.has(s.id));
      if (owned.length < 2) return;
      const idx = owned.findIndex((s) => s.id === this.skin.id);
      const next = owned[(idx + dir + owned.length) % owned.length];
      if (!next) return;
      this.sound.playUi();
      this.skin = next;
      this.previewSkin = null;
      this.renderer.setSkin(next);
      this.saveProfile();
      this.updateChoices();
      this.draw();
    }
    getControlHintHtml() {
      const touch = this.touchControls.matches;
      const inError = this.level.mode === "error" || (this.portalActive && this.portalKind === "error");
      const inTunnel = this.level.mode === "tunnel" || (this.portalActive && this.portalKind === "tunnel");
      const inGrid = this.level.mode === "grid3x3" || (this.portalActive && this.portalKind === "grid3x3");
      if (inError) {
        if (touch) {
          return this.errorControlMode === "joystick"
            ? "<kbd>◎</kbd> Веди пальцем в любую сторону — курс 360°"
            : "<kbd>◀ Левая часть</kbd> Влево · <kbd>Правая часть ▶</kbd> Вправо";
        }
        return "<kbd>A</kbd> <kbd>D</kbd> или <kbd>←</kbd> <kbd>→</kbd> Поворот · <kbd>P</kbd> Пауза";
      }
      if (inTunnel) {
        return touch
          ? "<kbd>✥</kbd> Веди пальцем по экрану — полёт 360°"
          : "<kbd>WASD</kbd> или <kbd>←↑↓→</kbd> Полёт 360°";
      }
      if (inGrid) {
        if (touch) {
          return this.touchMode === "joystick"
            ? "<kbd>◎</kbd> Веди пальцем по сетке 3×3"
            : "<kbd>◀ ▶ ▲ ▼</kbd> Свайпы по ячейкам 3×3";
        }
        return "<kbd>WASD</kbd> или <kbd>←↑↓→</kbd> Свободный выбор ячейки (3×3)";
      }
      if (touch) {
        return this.touchMode === "joystick"
          ? "<kbd>◎</kbd> Веди пальцем: полосы, прыжок и подкат"
          : "<kbd>◀ ▶</kbd> Полосы · <kbd>▲</kbd> Прыжок / Кувырок · <kbd>▼</kbd> Подкат";
      }
      return "<kbd>A</kbd>/<kbd>D</kbd> Полосы · <kbd>W</kbd>/<kbd>Пробел</kbd> Прыжок и кувырок · <kbd>S</kbd> Подкат";
    }
    updateControlHintBanner() {
      if (!this.hudControlHint) return;
      const show = this.state === "playing" && !this.ftueActive && this.controlHintTimer > 0;
      this.hudControlHint.hidden = !show;
      if (show) {
        this.hudControlHint.style.opacity = String(clamp(this.controlHintTimer / 0.8, 0, 1));
      }
    }
    updatePauseControlsUI() {
      if (!this.overlayControls || !this.overlayControlsText) return;
      const show = this.state === "paused";
      this.overlayControls.hidden = !show;
      if (!show) return;
      this.overlayControlsText.innerHTML = this.getControlHintHtml();
      const inError = this.level.mode === "error" || (this.portalActive && this.portalKind === "error");
      const inTunnel = this.level.mode === "tunnel" || (this.portalActive && this.portalKind === "tunnel");
      if (this.pauseControlSwitch) {
        if (inTunnel) {
          this.pauseControlSwitch.hidden = true;
        } else if (inError) {
          this.pauseControlSwitch.hidden = false;
          this.pauseControlSwitch.textContent = `Режим ERROR: ${this.errorControlMode === "joystick" ? "Джойстик ⇄ Касания" : "Касания ⇄ Джойстик"}`;
        } else {
          this.pauseControlSwitch.hidden = false;
          this.pauseControlSwitch.textContent = `Управление: ${this.touchMode === "joystick" ? "Джойстик ⇄ Свайпы" : "Свайпы ⇄ Джойстик"}`;
        }
      }
    }
    applyProgress() {
      const total = [...this.progressBase];
      for (const counters of this.progressDevices.values()) {
        for (let i = 0; i < total.length; i++) total[i] += counters[i];
      }
      [this.walletEarned, this.walletSpent, this.totalRuns, this.totalDistance] = total;
      this.wallet = Math.max(0, this.walletEarned - this.walletSpent);
      this.consumables.hyperStart = Math.max(0, total[4] - total[5]);
      this.consumables.spareShield = Math.max(0, total[6] - total[7]);
    }
    addProgress(field, amount = 1) {
      let counters = this.progressDevices.get(this.progressDevice);
      if (!counters) {
        counters = readProgressCounters();
        this.progressDevices.set(this.progressDevice, counters);
      }
      counters[PROGRESS_FIELDS.indexOf(field)] += amount;
      this.applyProgress();
    }
    earn(amount) {
      this.addProgress("walletEarned", amount);
    }
    spend(amount) {
      this.addProgress("walletSpent", amount);
    }
    mergeCloudProfile(cloud) {
      if (!cloud || typeof cloud !== "object") return;
      let changed = false;
      const incomingBase = cloud.progress?.base ? readProgressCounters(cloud.progress.base) : legacyProgress(cloud);
      for (let i = 0; i < incomingBase.length; i++) {
        // Старый облачный остаток не отличает покупку от уже потраченного предмета.
        if (i >= 4 && !cloud.progress?.base && this.localLegacyConsumables) continue;
        if (incomingBase[i] > this.progressBase[i]) {
          this.progressBase[i] = incomingBase[i];
          changed = true;
        }
      }
      for (const [id, raw] of Object.entries(cloud.progress?.devices || {})) {
        const incoming = readProgressCounters(raw);
        const previous = this.progressDevices.get(id) || readProgressCounters();
        const merged = previous.map((n, i) => Math.max(n, incoming[i]));
        if (merged.some((n, i) => n !== previous[i])) {
          this.progressDevices.set(id, merged);
          changed = true;
        }
      }
      if (changed) this.applyProgress();
      if (Number.isFinite(cloud.endlessBest) && cloud.endlessBest > this.endlessBest) {
        this.endlessBest = cloud.endlessBest;
        write(CONFIG.game.storageKey, this.endlessBest);
        changed = true;
      }
      if (Number.isFinite(cloud.endlessBestDist) && cloud.endlessBestDist > this.endlessBestDist) {
        this.endlessBestDist = cloud.endlessBestDist;
        changed = true;
      }
      if (cloud.upgrades && typeof cloud.upgrades === "object") {
        for (const def of UPGRADE_DEFS) {
          const lvl = clamp(Math.floor(Number(cloud.upgrades[def.id]) || 1), 1, def.maxLevel);
          if (lvl > this.upgrades[def.id]) {
            this.upgrades[def.id] = lvl;
            changed = true;
          }
        }
      }
      if (Array.isArray(cloud.unlockedSkins)) {
        for (const id of cloud.unlockedSkins) {
          if (!this.unlockedSkins.has(id)) {
            this.unlockedSkins.add(id);
            changed = true;
          }
        }
      }
      if (Array.isArray(cloud.unlockedEffects)) {
        for (const k of cloud.unlockedEffects) {
          if (!this.unlockedEffects.has(k)) {
            this.unlockedEffects.add(k);
            changed = true;
          }
        }
      }
      if (typeof cloud.lastClaimDate === "string" && cloud.lastClaimDate) {
        const cStreak = clamp(Math.floor(Number(cloud.dailyStreak) || 0), 0, 7);
        if (cloud.lastClaimDate > this.lastClaimDate) {
          this.lastClaimDate = cloud.lastClaimDate;
          this.dailyStreak = cStreak;
          changed = true;
        } else if (cloud.lastClaimDate === this.lastClaimDate && cStreak > this.dailyStreak) {
          this.dailyStreak = cStreak;
          changed = true;
        }
      }
      const today = todayKey();
      if (cloud.dailyTrackDate === today) {
        if (this.dailyTrackDate !== today) {
          this.dailyTrackDate = today;
          this.dailyChests = 0;
        }
        const mergedChests = this.dailyChests | (Number(cloud.dailyChests) || 0);
        if (mergedChests !== this.dailyChests) {
          this.dailyChests = mergedChests;
          changed = true;
        }
      }
      if (typeof cloud.freeRerollDate === "string" && cloud.freeRerollDate > this.freeRerollDate) {
        this.freeRerollDate = cloud.freeRerollDate;
        changed = true;
      }
      const cloudMissions = normalizeMissions(cloud.missions);
      if (cloudMissions) {
        const sumProg = arr => arr.reduce((acc, m) => acc + (m.done ? 1 : m.progress / m.target), 0);
        if (sumProg(cloudMissions) > sumProg(this.missions) + 1e-4) {
          this.missions = cloudMissions;
          changed = true;
        }
      }
      if (typeof cloud.perk === "string" && this.selectedPerk === "classic" && cloud.perk !== "classic" && this.isPerkUnlocked(cloud.perk)) {
        this.selectedPerk = cloud.perk;
        changed = true;
      }
      if (cloud.records && typeof cloud.records === "object") {
        for (const level of [...LEVELS.filter((l) => l.id !== "endless"), DAILY_LEVEL]) {
          const rec = cloud.records[level.id];
          if (!rec || !Number.isFinite(rec.score)) continue;
          const prev = this.records.get(level.id);
          const mergedScore = Math.max(rec.score, prev?.score ?? 0);
          const mergedDist = Math.max(Number(rec.dist) || 0, Number(prev?.dist) || 0);
          const mergedCp = Math.max(Number(rec.checkpoints) || 0, Number(prev?.checkpoints) || 0);
          const mergedStars = (Number(rec.stars) || 0) | (Number(prev?.stars) || 0);
          const mergedCleared = Boolean(rec.cleared || prev?.cleared);
          if (!prev || mergedScore > prev.score || mergedDist > (Number(prev?.dist) || 0) || mergedCp > (Number(prev?.checkpoints) || 0) || mergedStars !== (Number(prev?.stars) || 0) || mergedCleared !== Boolean(prev.cleared)) {
            const nextRec = { score: mergedScore, dist: mergedDist, cleared: mergedCleared };
            if (mergedCp > 0) nextRec.checkpoints = mergedCp;
            if (mergedStars > 0) nextRec.stars = mergedStars;
            this.records.set(level.id, nextRec);
            changed = true;
          }
        }
      }
      if (cloud.tutorialSeen && !this.tutorialSeen) {
        this.tutorialSeen = true;
        changed = true;
      }
      if (cloud.favPrompted && !this.favPrompted) {
        this.favPrompted = true;
        changed = true;
      }
      if (Array.isArray(cloud.savedGhosts) && this.ghostApi) {
        const merged = this.loadSavedGhosts(cloud.savedGhosts);
        for (const g of merged) {
          if (!this.savedGhosts.some((x) => x.id === g.id)) {
            this.savedGhosts.push(g);
            changed = true;
          }
        }
        if (this.savedGhosts.length > 8) this.savedGhosts.length = 8;
      }
      if (changed) {
        this.saveProfile(false);
        this.updateChoices();
        this.updateUpgradesUI();
        this.refreshEffectOptions();
        this.updateBuyBar();
        if (this.screen === "missions" || this.screen === "daily") this.renderMissionsUI();
        if (this.screen === "daily") this.renderDailyUI();
        if (this.screen === "perks") this.renderPerksUI();
        if (this.screen === "stats") this.renderStatsUI();
      }
    }
    loadSavedGhosts(rawList) {
      if (!Array.isArray(rawList) || !this.ghostApi) return [];
      const out = [];
      for (const item of rawList) {
        if (!item || typeof item.token !== "string") continue;
        const decoded = this.ghostApi.decodeGhost(item.token);
        if (!decoded) continue;
        out.push({
          ...decoded,
          id: typeof item.id === "string" && item.id ? item.id : decoded.id,
          self: Boolean(item.self)
        });
        if (out.length >= 8) break;
      }
      return out;
    }
    getAllGhosts() {
      const bots = this.ghostApi?.BUILTIN_GHOSTS || [];
      return [...this.savedGhosts, ...bots];
    }
    getSelectedGhost() {
      const all = this.getAllGhosts();
      return all.find((g) => g.id === this.selectedGhostId) || all[0] || null;
    }
    saveGhostEntry(ghost, isSelf = false) {
      if (!ghost || !ghost.token) return;
      if (isSelf) {
        const prevIdx = this.savedGhosts.findIndex((g) => g.self && g.seed === ghost.seed);
        if (prevIdx !== -1) {
          if (ghost.timeMs >= this.savedGhosts[prevIdx].timeMs) return;
          this.savedGhosts[prevIdx] = { ...ghost, id: "self_best", name: "Мой лучший", self: true };
        } else {
          this.savedGhosts.unshift({ ...ghost, id: "self_best", name: "Мой лучший", self: true });
        }
      } else {
        const idx = this.savedGhosts.findIndex((g) => g.id === ghost.id || g.token === ghost.token);
        const entry = { ...ghost, self: false };
        if (idx !== -1) this.savedGhosts[idx] = entry;
        else this.savedGhosts.unshift(entry);
      }
      if (this.savedGhosts.length > 8) this.savedGhosts.length = 8;
    }
    checkIncomingGhostLink() {
      if (!this.ghostApi) return;
      const incoming = this.ghostApi.extractGhostFromHash();
      if (!incoming) return;
      try {
        history.replaceState(null, "", location.pathname + location.search);
      } catch {
      }
      const timeStr = this.ghostApi.formatGhostTime(incoming.timeMs);
      this.pendingIncomingGhost = incoming;
      this.showOverlay(
        "Вызов от друга!",
        `${incoming.name} прошёл трассу за ${timeStr}.
Добавить его призрака в соперники?`,
        "Добавить и играть"
      );
      this.overlayMenu.hidden = false;
      this.overlayMenu.textContent = "Отмена";
    }
    acceptIncomingGhost() {
      const incoming = this.pendingIncomingGhost;
      this.pendingIncomingGhost = null;
      this.overlayMenu.textContent = "Главное меню";
      if (!incoming) {
        this.overlay.hidden = true;
        return;
      }
      this.saveGhostEntry(incoming, false);
      this.selectedGhostId = incoming.id;
      const ghostLevel = LEVELS.find((l) => l.mode === "ghost");
      if (ghostLevel) {
        this.level = ghostLevel;
        this.dayPhase = ghostLevel.startPhase ?? 0.48;
        this.renderer.setLevel(ghostLevel);
      }
      this.saveProfile();
      this.updateChoices();
      this.overlay.hidden = true;
      this.sound.unlock();
      this.start();
    }
    addGhostFromInput() {
      if (!this.ghostApi || !this.ghostLinkInput || !this.ghostLinkStatus) return;
      const raw = (this.ghostLinkInput.value || "").trim();
      if (!raw) {
        this.sound.playError();
        this.ghostLinkStatus.dataset.tone = "error";
        this.ghostLinkStatus.textContent = "Вставьте ссылку или код призрака";
        return;
      }
      const decoded = this.ghostApi.decodeGhost(raw);
      if (!decoded) {
        this.sound.playError();
        this.ghostLinkStatus.dataset.tone = "error";
        this.ghostLinkStatus.textContent = "Не удалось прочитать ссылку или код";
        return;
      }
      this.saveGhostEntry(decoded, false);
      this.selectedGhostId = decoded.id;
      this.ghostLinkInput.value = "";
      this.ghostLinkStatus.dataset.tone = "ok";
      this.ghostLinkStatus.textContent = `Призрак «${decoded.name}» (${this.ghostApi.formatGhostTime(decoded.timeMs)}) добавлен!`;
      this.sound.playBuy();
      this.saveProfile();
      this.renderGhostUI();
    }
    renderGhostUI() {
      if (!this.ghostList || !this.ghostApi) return;
      this.ghostList.innerHTML = "";
      const ghosts = this.getAllGhosts();
      for (const g of ghosts) {
        const active = g.id === this.selectedGhostId;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "button";
        btn.setAttribute("aria-pressed", String(active));
        const wrap = document.createElement("span");
        const tag = g.self ? "👤 " : g.builtin ? "🤖 " : "🤝 ";
        wrap.textContent = `${tag}${g.name}`;
        const sub = document.createElement("small");
        sub.textContent = `Время: ${this.ghostApi.formatGhostTime(g.timeMs)} · ${g.distance || 1000} м`;
        wrap.append(sub);
        const st = document.createElement("span");
        st.className = "choice-status";
        st.textContent = active ? "Выбран" : "";
        btn.append(wrap, st);
        btn.addEventListener("click", () => {
          this.sound.playUi();
          this.selectedGhostId = g.id;
          this.saveProfile();
          this.renderGhostUI();
          this.updateChoices();
        });
        this.ghostList.append(btn);
      }
    }
    async shareLastRunGhost() {
      if (!this.lastRunGhost || !this.ghostApi || this.reviving) return;
      this.sound.playUi();
      this.reviving = true;
      this.overlayGhostShare.disabled = true;
      if (this.vk.ready && this.playerName === "Игрок") {
        const vkName = await this.vk.getUserName();
        if (vkName && vkName !== "Игрок") {
          this.playerName = vkName;
          this.lastRunGhost.name = vkName;
          this.lastRunGhost.token = this.ghostApi.encodeGhost(this.lastRunGhost);
        }
      }
      const link = this.ghostApi.buildGhostLink(this.lastRunGhost);
      const res = await this.vk.shareLink(link);
      this.reviving = false;
      this.overlayGhostShare.disabled = false;
      if (res === "copied") {
        this.overlayGhostShare.textContent = "Ссылка скопирована! ✓";
      }
    }
    isSkinUnlocked(skinId) {
      return this.unlockedSkins.has(skinId);
    }
    isEffectUnlocked(groupId, value) {
      return this.unlockedEffects.has(effectKey(groupId, value));
    }
    addPopup(text, color = "#78f5ff", key = null) {
      if (this.level?.mode === "error" || (this.portalActive && this.portalKind === "error")) {
        this.errorGame.addPopup(text, color, this.errorGame.player.x, this.errorGame.player.y - 34);
        return;
      }
      if (this.level?.mode === "tunnel" || (this.portalActive && this.portalKind === "tunnel")) {
        this.tunnelGame.addPopup(text, color);
        return;
      }
      if (this.activeTube) {
        this.tube360.addPopup(text, color);
        return;
      }
      if (key) {
        const existing = this.popups.find((p) => p.key === key && this.clock - p.time < 0.9);
        if (existing) {
          existing.text = text;
          existing.color = color;
          existing.x = this.player.x;
          existing.y = this.player.y;
          existing.time = this.clock;
          return;
        }
      }
      let yOffset = 0;
      for (const p of this.popups) {
        if (this.clock - p.time < 0.38 && Math.abs(p.x - this.player.x) < 1.2) {
          yOffset += 0.48;
        }
      }
      if (this.popups.length >= 6) this.popups.shift();
      this.popups.push({ text, color, key, x: this.player.x, y: this.player.y + yOffset, time: this.clock });
    }
    vibrate(pattern) {
      if (!this.vibrationEnabled) return;
      try {
        navigator.vibrate?.(pattern);
      } catch {
      }
    }
    updateSoundButton() {
      this.soundToggle.setAttribute("aria-pressed", String(this.soundEnabled));
      const status = this.soundToggle.querySelector(".choice-status");
      if (status) status.textContent = this.soundEnabled ? "Вкл" : "Выкл";
      if (this.pauseSoundToggle) {
        this.pauseSoundToggle.setAttribute("aria-pressed", String(this.soundEnabled));
        this.pauseSoundToggle.innerHTML = `${this.soundEnabled ? "🔊" : "🔇"}<span>Звук</span>`;
      }
    }
    updateMusicButton() {
      const on = this.musicEnabled;
      this.musicToggle.setAttribute("aria-pressed", String(on));
      const status = this.musicToggle.querySelector(".choice-status");
      if (status) status.textContent = on ? "Вкл" : "Выкл";
      if (this.pauseMusicToggle) {
        this.pauseMusicToggle.setAttribute("aria-pressed", String(on));
        this.pauseMusicToggle.innerHTML = `${on ? "🎵" : "🔕"}<span>Музыка</span>`;
      }
    }
    updateVibrationButton() {
      this.vibrationToggle.setAttribute("aria-pressed", String(this.vibrationEnabled));
      const status = this.vibrationToggle.querySelector(".choice-status");
      if (status) status.textContent = this.vibrationEnabled ? "Вкл" : "Выкл";
      if (this.pauseVibrationToggle) {
        this.pauseVibrationToggle.setAttribute("aria-pressed", String(this.vibrationEnabled));
        this.pauseVibrationToggle.innerHTML = `${this.vibrationEnabled ? "📳" : "📴"}<span>Вибро</span>`;
      }
    }
    toggleSound() {
      this.soundEnabled = !this.soundEnabled;
      this.sound.setEnabled(this.soundEnabled);
      if (this.soundEnabled) this.sound.playUi();
      this.updateSoundButton();
      this.saveProfile();
      if (this.state === "playing" || this.state === "resuming") this.container.focus({ preventScroll: true });
      else if (this.state === "paused") this.overlayAction.focus({ preventScroll: true });
    }
    toggleMusic() {
      this.musicEnabled = !this.musicEnabled;
      this.sound.setMusicEnabled(this.musicEnabled);
      if (this.soundEnabled) this.sound.playUi();
      this.updateMusicButton();
      this.saveProfile();
      if (this.state === "playing" || this.state === "resuming") this.container.focus({ preventScroll: true });
      else if (this.state === "paused") this.overlayAction.focus({ preventScroll: true });
    }
    toggleVibration() {
      this.vibrationEnabled = !this.vibrationEnabled;
      if (this.soundEnabled) this.sound.playUi();
      if (this.vibrationEnabled) this.vibrate(14);
      this.updateVibrationButton();
      this.saveProfile();
      if (this.state === "paused") this.overlayAction.focus({ preventScroll: true });
    }
    buildChoices() {
      if (this.folderList) {
        for (const stage of STAGES.filter((s) => s.id !== "ghost")) {
          const fBtn = document.createElement("button");
          fBtn.type = "button";
          fBtn.className = "button folder-card";
          fBtn.style.setProperty("--folder-accent", stage.accent || "#78f5ff");
          const stageSvgMap = {
            classic: "ico-stage-classic",
            grid3x3: "ico-stage-grid",
            tunnel: "ico-stage-tunnel",
            error: "ico-stage-error",
            ghost: "ico-stage-ghost"
          };
          const iconEl = document.createElement("span");
          iconEl.className = "folder-card__icon";
          const sSvgId = stageSvgMap[stage.id] || "ico-stage-classic";
          iconEl.innerHTML = `<svg aria-hidden="true"><use href="#${sSvgId}"/></svg>`;
          const bodyEl = document.createElement("span");
          bodyEl.className = "folder-card__body";
          const fTitle = document.createElement("span");
          fTitle.className = "folder-card__title";
          fTitle.textContent = stage.name;
          const fDesc = document.createElement("span");
          fDesc.className = "folder-card__desc";
          fDesc.textContent = stage.desc || "";
          const fMeta = document.createElement("span");
          fMeta.className = "folder-card__meta";
          const fBar = document.createElement("span");
          fBar.className = "folder-card__bar";
          const fFill = document.createElement("span");
          fFill.className = "folder-card__fill";
          fBar.append(fFill);
          bodyEl.append(fTitle, fDesc, fMeta, fBar);
          const arrowEl = document.createElement("span");
          arrowEl.className = "folder-card__arrow";
          arrowEl.textContent = "→";
          fBtn.append(iconEl, bodyEl, arrowEl);
          this.folderList.append(fBtn);
          this.folderCards.set(stage.id, { button: fBtn, meta: fMeta, fill: fFill, bar: fBar, arrow: arrowEl });
          fBtn.addEventListener("click", () => {
            if (!this.isStageUnlocked(stage.id)) {
              this.nudgeLocked(fBtn, stage.unlockLabel || "Пройди предыдущий этап");
              return;
            }
            this.sound.playUi();
            this.activeFolder = stage.id;
            if (stage.id === "ghost") {
              const ghostLvl = LEVELS.find((l) => l.mode === "ghost");
              if (ghostLvl) {
                this.level = ghostLvl;
                this.dayPhase = ghostLvl.startPhase ?? 0.48;
                this.renderer.setLevel(ghostLvl);
                this.syncMenuPreview(true);
                this.saveProfile();
              }
              this.showScreen("ghost", this.back);
            } else {
              this.showScreen("levels", this.back);
            }
          });
        }
      }
      if (this.modesList) {
        const modeEntries = [
          {
            levelId: "endless",
            stageId: "classic",
            title: "Классика · Бесконечный",
            icon: "⚡",
            accent: "#78f5ff",
            desc: "3 полосы, поезда, порталы и смена дня и ночи"
          },
          {
            levelId: "grid3x3",
            stageId: "grid3x3",
            title: "Сетка 3×3 · Бесконечный",
            icon: "🧊",
            accent: "#00f0ff",
            desc: "9 ячеек, свободное маневрирование по высоте и полосам"
          },
          {
            levelId: "tunnel",
            stageId: "tunnel",
            title: "Туннель 360° · Бесконечный",
            icon: "🌀",
            accent: "#c04aff",
            desc: "Свободное падение в неоновой шахте на 360°"
          },
          {
            levelId: "error",
            stageId: "error",
            title: "ERROR · Бесконечный",
            icon: "⚠",
            accent: "#ff2a5f",
            desc: "2D-арена с целями, лазерами, комбо и дронами"
          },
          {
            levelId: "ghost",
            stageId: "ghost",
            title: "Охота на призрака",
            icon: "👻",
            accent: "#68ffc3",
            desc: "Дуэль на время с ботами и призраками друзей"
          }
        ];
        for (const entry of modeEntries) {
          const lvl = LEVELS.find((l) => l.id === entry.levelId);
          if (!lvl) continue;
          const mBtn = document.createElement("button");
          mBtn.type = "button";
          mBtn.className = "button folder-card";
          mBtn.style.setProperty("--folder-accent", entry.accent);
          const modeSvgMap = {
            classic: "ico-stage-classic",
            grid3x3: "ico-stage-grid",
            tunnel: "ico-stage-tunnel",
            error: "ico-stage-error",
            ghost: "ico-stage-ghost"
          };
          const iconEl = document.createElement("span");
          iconEl.className = "folder-card__icon";
          const mSvgId = modeSvgMap[entry.stageId] || "ico-stage-classic";
          iconEl.innerHTML = `<svg aria-hidden="true"><use href="#${mSvgId}"/></svg>`;
          const bodyEl = document.createElement("span");
          bodyEl.className = "folder-card__body";
          const mTitle = document.createElement("span");
          mTitle.className = "folder-card__title";
          mTitle.textContent = entry.title;
          const mDesc = document.createElement("span");
          mDesc.className = "folder-card__desc";
          mDesc.textContent = entry.desc;
          const mMeta = document.createElement("span");
          mMeta.className = "folder-card__meta";
          bodyEl.append(mTitle, mDesc, mMeta);
          const statusEl = document.createElement("span");
          statusEl.className = "choice-status";
          mBtn.append(iconEl, bodyEl, statusEl);
          this.modesList.append(mBtn);
          this.modeCards.set(entry.levelId, { button: mBtn, meta: mMeta, status: statusEl, level: lvl });
          mBtn.addEventListener("click", () => {
            if (!this.isLevelUnlocked(lvl)) {
              this.nudgeLocked(mBtn, this.getLevelLockReason(lvl));
              return;
            }
            this.sound.playUi();
            this.level = lvl;
            this.dayPhase = lvl.startPhase ?? 0.45;
            this.renderer.setLevel(lvl);
            this.syncMenuPreview(true);
            this.saveProfile();
            this.updateChoices();
            if (lvl.mode === "ghost") {
              this.showScreen("ghost", this.back);
            } else {
              this.showScreen("home", this.play);
            }
          });
        }
      }
      for (const stage of STAGES) {
        const header = document.createElement("div");
        header.className = "stage-header";
        const titleEl = document.createElement("span");
        titleEl.textContent = stage.name;
        const badgeEl = document.createElement("span");
        badgeEl.className = "stage-badge";
        header.append(titleEl, badgeEl);
        this.levelList.append(header);
        this.stageHeaders.set(stage.id, { header, badgeEl });

        const stageLevels = LEVELS.filter((l) => l.stage === stage.id);
        for (const level of stageLevels) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "button track-card";
          button.style.setProperty("--track-edge", level.edge || stage.accent || "#78f5ff");
          if (level.sky) {
            button.style.setProperty("--track-sky0", level.sky[0]);
            button.style.setProperty("--track-sky1", level.sky[1]);
          }
          if (level.sun) button.style.setProperty("--track-sun", level.sun[0]);

          const badge = document.createElement("span");
          badge.className = "track-card__badge";
          const numEl = document.createElement("span");
          numEl.className = "track-card__num";
          numEl.textContent = level.trackNum ? String(level.trackNum) : "★";
          badge.append(numEl);

          const body = document.createElement("span");
          body.className = "track-card__body";
          const title = document.createElement("span");
          title.className = "track-card__title";
          title.textContent = level.name;
          const meta = document.createElement("span");
          meta.className = "track-card__meta";
          const goalPill = document.createElement("span");
          goalPill.className = "track-card__goal";
          const starsWrap = document.createElement("span");
          starsWrap.className = "track-card__stars";
          meta.append(goalPill, starsWrap);
          body.append(title, meta);

          const action = document.createElement("span");
          action.className = "track-card__action";
          button.append(badge, body, action);
          this.levelList.append(button);
          this.levelButtons.set(level.id, { button, badge, numEl, goalPill, starsWrap, action });
          button.addEventListener("click", () => {
            if (!this.isLevelUnlocked(level)) {
              this.nudgeLocked(button, this.getLevelLockReason(level));
              return;
            }
            this.sound.playUi();
            this.level = level;
            this.dayPhase = level.startPhase ?? 0.45;
            this.renderer.setLevel(level);
            this.syncMenuPreview(true);
            this.saveProfile();
            this.updateChoices();
            if (level.mode === "ghost") this.showScreen("ghost", this.back);
            else this.showScreen("home", this.play);
          });
        }
      }
      const filterDefs = [
        ["all", "Все"],
        ["owned", "Купленные"],
        ["classic", "Классика"],
        ["bike", "Байки"],
        ["auto", "Авто"],
        ["space", "Космос"]
      ];
      if (this.skinFilters) {
        for (const [id, label] of filterDefs) {
          const fBtn = document.createElement("button");
          fBtn.type = "button";
          fBtn.className = "button filter-chip";
          fBtn.textContent = label;
          fBtn.setAttribute("aria-pressed", String(this.skinFilter === id));
          fBtn.addEventListener("click", () => {
            this.sound.playUi();
            this.skinFilter = id;
            this.updateChoices();
          });
          this.skinFilters.append(fBtn);
          this.skinFilterButtons.set(id, fBtn);
        }
      }
      for (const skin of SKINS) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button";
        const nameWrap = document.createElement("span");
        const nameEl = document.createElement("span");
        nameEl.className = "skin-name";
        nameEl.textContent = skin.name;
        const perkDef = PERK_DEFS.find((p) => p.models.includes(skin.model || "classic"));
        const perkEl = document.createElement("small");
        perkEl.className = "skin-perk-tag";
        perkEl.textContent = perkDef ? perkDef.name : "";
        const priceEl = document.createElement("small");
        priceEl.className = "choice-price";
        nameWrap.append(nameEl, perkEl, priceEl);
        const swatch = document.createElement("span");
        swatch.className = "swatch";
        swatch.style.setProperty("--swatch", skin.light);
        swatch.style.setProperty("--accent", skin.accent);
        swatch.setAttribute("aria-hidden", "true");
        button.append(nameWrap, swatch);
        this.skinList.append(button);
        this.skinButtons.set(skin.id, { button, priceEl });
        button.addEventListener("click", () => {
          this.sound.playUi();
          if (this.isSkinUnlocked(skin.id)) {
            this.previewSkin = null;
            this.skin = skin;
            this.renderer.setSkin(skin);
            this.saveProfile();
          } else {
            this.previewSkin = skin;
            this.renderer.setSkin(skin);
          }
          this.updateChoices();
          this.updateBuyBar();
          this.draw();
        });
      }
    }
    makeMission(def, mult) {
      const scale = Math.max(0, mult - 1);
      const target = Math.round(def.base + def.step * Math.min(scale, 12));
      const reward = Math.round(def.reward + Math.min(scale, 10) * 5);
      return {
        type: def.type,
        scope: def.scope,
        target,
        progress: 0,
        reward,
        done: false,
        label: def.fmt(target)
      };
    }
    generateMissions(mult = 1) {
      const gridOpen = this.isStageUnlocked("grid3x3");
      const pool = MISSION_POOL.filter((d) => gridOpen || d.type !== "tot_grid");
      const chosen = [];
      while (chosen.length < 3 && pool.length) {
        const idx = Math.floor(Math.random() * pool.length);
        const def = pool.splice(idx, 1)[0];
        chosen.push(this.makeMission(def, mult));
      }
      return chosen;
    }
    updateMissionProgress(type, value, isDelta = false) {
      let anyDoneNow = false;
      for (const m of this.missions) {
        if (m.done || m.type !== type) continue;
        const next = isDelta ? m.progress + value : Math.max(m.progress, value);
        m.progress = Math.min(m.target, next);
        if (m.progress >= m.target) {
          m.done = true;
          anyDoneNow = true;
          this.earn(m.reward);
          this.runBonusCoins += m.reward;
          this.sound.playBuy();
          this.vibrate([14, 20, 22]);
          this.addPopup(`Миссия +${m.reward} ●`, "#68ffc3");
        }
      }
      if (anyDoneNow) {
        if (this.missions.every((m) => m.done)) {
          this.addPopup("Новые миссии!", "#ffd15b");
          this.sound.playWin();
          this.vibrate([20, 25, 25, 25, 45]);
          this.missions = this.generateMissions();
        }
        this.saveProfile();
      }
    }
    resetRunScopedMissions() {
      for (const m of this.missions) {
        if (!m.done && m.scope === "run") m.progress = 0;
      }
    }
    async rerollMission(index) {
      const cur = this.missions[index];
      if (!cur || cur.done || this.reviving) return;
      const today = todayKey();
      const hasFree = this.freeRerollDate !== today;
      if (!hasFree) {
        if (!this.vk.ready || !this.vk.rewardReady) {
          this.sound.playError();
          return;
        }
        this.reviving = true;
        this.back.disabled = true;
        this.missionList.querySelectorAll("button").forEach((b) => { b.disabled = true; });
        const ok = await this.vk.showRewarded();
        this.reviving = false;
        this.back.disabled = false;
        if (!ok) {
          this.sound.playError();
          this.renderMissionsUI();
          return;
        }
      } else {
        this.freeRerollDate = today;
      }
      const activeTypes = new Set(this.missions.map((m) => m.type));
      const gridOpen = this.isStageUnlocked("grid3x3");
      const candidates = MISSION_POOL.filter((d) => !activeTypes.has(d.type) && (gridOpen || d.type !== "tot_grid"));
      const def = candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : MISSION_POOL[0];
      this.missions[index] = this.makeMission(def, 1);
      this.sound.playUi();
      this.saveProfile();
      this.renderMissionsUI();
    }
    renderMissionsUI() {
      this.missionList.innerHTML = "";
      const hasFree = this.freeRerollDate !== todayKey();
      this.missions.forEach((m, idx) => {
        const card = document.createElement("div");
        card.className = `mission-card${m.done ? " mission-card--done" : ""}`;
        const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
        card.innerHTML = `
          <div class="mission-card__top">
            <span class="mission-title"></span>
            <span class="mission-card__reward">${m.done ? "✓ Готово" : `+${m.reward} ●`}</span>
          </div>
          <div class="mission-card__bar"><div class="mission-card__fill" style="width:${pct}%"></div></div>
          <div class="mission-card__foot">
            <span>${Math.floor(m.progress)} / ${m.target}</span>
          </div>`;
        card.querySelector(".mission-title").textContent = m.label;
        if (!m.done) {
          const rBtn = document.createElement("button");
          rBtn.type = "button";
          rBtn.className = "button";
          rBtn.textContent = hasFree ? "Заменить (бесплатно)" : (this.vk.ready && this.vk.rewardReady ? "Заменить (Реклама)" : "Заменено сегодня");
          rBtn.disabled = !hasFree && !(this.vk.ready && this.vk.rewardReady);
          rBtn.addEventListener("click", () => this.rerollMission(idx));
          card.querySelector(".mission-card__foot").append(rBtn);
        }
        this.missionList.append(card);
      });
    }
    canClaimDaily() {
      return this.lastClaimDate !== todayKey();
    }
    getNextDailyIndex() {
      const today = todayKey();
      const yesterday = todayKey(-1);
      if (this.lastClaimDate === today) return Math.max(0, (this.dailyStreak - 1) % 7);
      if (this.lastClaimDate === yesterday) return this.dailyStreak % 7;
      return 0;
    }
    claimDailyReward() {
      if (!this.canClaimDaily()) return;
      const idx = this.getNextDailyIndex();
      const reward = DAILY_REWARDS[idx] ?? 60;
      this.dailyStreak = idx + 1;
      this.lastClaimDate = todayKey();
      this.earn(reward);
      this.sound.playBuy();
      this.vibrate([15, 25, 30]);
      this.saveProfile();
      this.updateChoices();
      this.renderDailyUI();
    }
    renderDailyUI() {
      const today = todayKey();
      if (this.dailyTrackDate !== today) {
        this.dailyTrackDate = today;
        this.dailyChests = 0;
      }
      this.dailyDateLabel.textContent = today;
      this.dailyChestsEl.innerHTML = "";
      DAILY_CHESTS.forEach((ch, i) => {
        const claimed = Boolean(this.dailyChests & (1 << i));
        const box = document.createElement("div");
        box.className = "daily-chest";
        box.dataset.claimed = String(claimed);
        box.innerHTML = `${ch.dist} м<strong>${claimed ? "✓ Получено" : `+${ch.reward} ●`}</strong>`;
        this.dailyChestsEl.append(box);
      });
      const canClaim = this.canClaimDaily();
      const nextIdx = this.getNextDailyIndex();
      this.dailyStreakLabel.textContent = `День ${canClaim ? nextIdx + 1 : this.dailyStreak || 1} / 7`;
      this.dailyGrid.innerHTML = "";
      DAILY_REWARDS.forEach((rew, i) => {
        const cell = document.createElement("div");
        cell.className = "daily-day";
        let st = "locked";
        if (canClaim) {
          if (i < nextIdx) st = "claimed";
          else if (i === nextIdx) st = "ready";
        } else {
          if (i < this.dailyStreak) st = "claimed";
        }
        cell.dataset.state = st;
        cell.innerHTML = `<span>День ${i + 1}</span><strong>${st === "claimed" ? "✓" : `+${rew} ●`}</strong>`;
        this.dailyGrid.append(cell);
      });
      this.claimDailyBtn.disabled = !canClaim;
      this.claimDailyBtn.textContent = canClaim
        ? `Забрать награду Дня ${nextIdx + 1} · +${DAILY_REWARDS[nextIdx]} ●`
        : "Награда за сегодня получена ✓";
    }
    renderStatsUI() {
      if (!this.statsPanel) return;
      const skinsUnlocked = SKINS.filter((s) => this.unlockedSkins.has(s.id)).length;
      let totalEffects = 0;
      let unlockedEffects = 0;
      for (const g of EFFECT_GROUPS) {
        for (const [val] of g.options) {
          totalEffects++;
          if (this.isEffectUnlocked(g.id, val)) unlockedEffects++;
        }
      }
      const modeRows = [...LEVELS, DAILY_LEVEL].map((lvl) => {
        if (lvl.id === "endless") {
          return `<div class="stat-row"><span class="stat-row__name">${lvl.name}</span><span class="stat-row__meta">${this.endlessBest} очк. · ${this.endlessBestDist} м</span></div>`;
        }
        if (!this.isLevelUnlocked(lvl)) {
          return `<div class="stat-row"><span class="stat-row__name">🔒 ${lvl.name}</span><span class="stat-row__meta">Закрыто</span></div>`;
        }
        const rec = this.records.get(lvl.id);
        const score = rec?.score ?? 0;
        const starStr = lvl.stars ? ` · ${this.formatStars(rec?.stars || (rec?.cleared ? 1 : 0))}` : "";
        const extra = lvl.goalTargets
          ? `${starStr || (rec?.cleared ? " · ✓ Пройдено" : ` · ${lvl.goalTargets} целей`)}`
          : lvl.mode === "error"
            ? ` · Цели: ${rec?.checkpoints ?? 0}`
          : lvl.goal
            ? (starStr || (rec?.cleared ? " · ✓ Пройдено" : ` · ${lvl.goal} м`))
            : rec?.dist ? ` · ${rec.dist} м` : "";
        return `<div class="stat-row"><span class="stat-row__name">${lvl.name}</span><span class="stat-row__meta">${score} очк.${extra}</span></div>`;
      }).join("");
      this.statsPanel.innerHTML = `
        <div class="stats-grid">
          <div class="stat-tile"><span class="stat-tile__label">Заездов сыграно</span><span class="stat-tile__value">${this.totalRuns}</span></div>
          <div class="stat-tile"><span class="stat-tile__label">Общая дистанция</span><span class="stat-tile__value">${this.totalDistance} м</span></div>
          <div class="stat-tile"><span class="stat-tile__label">Всего заработано</span><span class="stat-tile__value">● ${this.walletEarned}</span></div>
          <div class="stat-tile"><span class="stat-tile__label">Коллекция скинов</span><span class="stat-tile__value">${skinsUnlocked} / ${SKINS.length}</span></div>
          <div class="stat-tile"><span class="stat-tile__label">Эффекты полёта</span><span class="stat-tile__value">${unlockedEffects} / ${totalEffects}</span></div>
          <div class="stat-tile"><span class="stat-tile__label">Серия входов</span><span class="stat-tile__value">${this.dailyStreak} / 7</span></div>
        </div>
        <div class="section-divider">Рекорды по режимам</div>
        ${modeRows}
      `;
    }
    formatStars(mask = 0) {
      let s = "";
      for (let i = 0; i < 3; i++) s += (mask & (1 << i)) ? "★" : "☆";
      return s;
    }
    renderOverlayStars(level, runBits, newBits) {
      if (!this.overlayStars || !level?.stars) return;
      const cfg = level.stars;
      const star3Text = cfg.score
        ? `Набрать ${cfg.score} очк.`
        : level.mode === "error"
          ? `${cfg.stunts} пролётов впритирку`
          : `${cfg.stunts} кувырков / впритирку`;
      const rows = [
        { bit: 1, text: level.goalTargets ? `Захватить ${level.goalTargets} целей` : "Добраться до финиша", reward: cfg.rewards[0] },
        { bit: 2, text: `Собрать ${cfg.coins} монет`, reward: cfg.rewards[1] },
        { bit: 4, text: star3Text, reward: cfg.rewards[2] }
      ];
      this.overlayStars.innerHTML = rows.map((r) => {
        const earned = Boolean(runBits & r.bit);
        const isNew = Boolean(newBits & r.bit);
        const tag = isNew ? `<span class="star-row__reward">+${r.reward} ●</span>` : earned ? `<span class="star-row__reward star-row__reward--done">Получено</span>` : `<span class="star-row__reward star-row__reward--done">+${r.reward} ●</span>`;
        return `<div class="star-row${earned ? " star-row--on" : ""}"><span class="star-row__left"><span class="star-row__icon">${earned ? "★" : "☆"}</span><span>${r.text}</span></span>${tag}</div>`;
      }).join("");
      this.overlayStars.hidden = false;
    }
    renderOverlayMissions() {
      if (!this.overlayMissions) return;
      this.overlayMissions.innerHTML = this.missions.map((m) => {
        const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
        return `
          <div class="overlay-mission${m.done ? " overlay-mission--done" : ""}">
            <div class="overlay-mission__row">
              <span class="mission-title"></span>
              <span class="overlay-mission__val">${m.done ? "✓ Готово" : `${Math.floor(m.progress)} / ${m.target}`}</span>
            </div>
            <div class="overlay-mission__bar"><div class="overlay-mission__fill" style="width:${pct}%"></div></div>
          </div>
        `;
      }).join("");
      this.overlayMissions.querySelectorAll(".mission-title").forEach((label, i) => {
        label.textContent = this.missions[i].label;
      });
      this.overlayMissions.hidden = false;
    }
    startDailyTrack() {
      this.sound.unlock();
      this.level = DAILY_LEVEL;
      this.renderer.setLevel(DAILY_LEVEL);
      this.state = "menu";
      this.start();
    }
    isPerkUnlocked(perkId) {
      if (perkId === "classic") return true;
      const def = PERK_DEFS.find((p) => p.id === perkId);
      if (!def) return false;
      for (const skin of SKINS) {
        if (this.unlockedSkins.has(skin.id) && def.models.includes(skin.model || "classic")) return true;
      }
      return false;
    }
    renderPerksUI() {
      this.perkList.innerHTML = "";
      for (const def of PERK_DEFS) {
        const unlocked = this.isPerkUnlocked(def.id);
        const active = this.selectedPerk === def.id;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "button";
        btn.setAttribute("aria-pressed", String(active));
        btn.dataset.locked = String(!unlocked);
        btn.setAttribute("aria-disabled", String(!unlocked));
        const wrap = document.createElement("span");
        wrap.textContent = def.name;
        const sub = document.createElement("small");
        sub.textContent = unlocked ? def.desc : `🔒 ${def.unlockHint} · ${def.desc}`;
        wrap.append(sub);
        const st = document.createElement("span");
        st.className = "choice-status";
        st.textContent = active ? "Активен" : unlocked ? "Выбрать" : "";
        btn.append(wrap, st);
        btn.addEventListener("click", () => {
          if (!unlocked) {
            this.nudgeLocked(btn, def.unlockHint);
            return;
          }
          this.sound.playUi();
          this.selectedPerk = def.id;
          this.saveProfile();
          this.renderPerksUI();
        });
        this.perkList.append(btn);
      }
    }
    buildStoryCard(score) {
      const c = document.createElement("canvas");
      c.width = 540;
      c.height = 960;
      const ctx = c.getContext("2d");
      const bg = ctx.createLinearGradient(0, 0, 0, 960);
      bg.addColorStop(0, "#090b24");
      bg.addColorStop(0.5, "#1b1442");
      bg.addColorStop(1, "#060716");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 540, 960);
      const glow = ctx.createRadialGradient(270, 470, 20, 270, 470, 250);
      glow.addColorStop(0, (this.renderer.skin?.light || "#78f5ff") + "44");
      glow.addColorStop(1, "#00000000");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 200, 540, 540);
      ctx.textAlign = "center";
      ctx.fillStyle = "#effbff";
      ctx.font = 'italic 900 58px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("NEON GLIDER", 270, 128);
      ctx.fillStyle = "#ffd15b";
      ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("НОВЫЙ РЕКОРД!", 270, 205);
      ctx.fillStyle = "#78f5ff";
      ctx.font = '900 84px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(String(score), 270, 295);
      ctx.fillStyle = "#bac7de";
      ctx.font = '600 24px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(this.level.name, 270, 345);
      if (this.renderer.ship) {
        drawShipModel(ctx, 270, 560, 270, this.renderer.ship, { view: -0.92, yaw: -0.18, time: 0.4, thrust: 1 });
      }
      ctx.fillStyle = "#effbffcc";
      ctx.font = '600 22px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("Сможешь побить мой рекорд?", 270, 860);
      return c.toDataURL("image/png");
    }
    async shareRecordStory() {
      if (this.reviving) return;
      this.sound.playUi();
      const dataUrl = this.buildStoryCard(this.score);
      if (this.vk.ready) {
        this.reviving = true;
        this.overlayStory.disabled = true;
        await this.vk.shareStory(dataUrl);
        this.reviving = false;
        this.overlayStory.disabled = false;
      } else {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `neon-glider-record-${this.score}.png`;
        a.click();
      }
    }
    buyConsumable(id) {
      const def = CONSUMABLE_DEFS.find((c) => c.id === id);
      if (!def) return;
      if (def.reqScore > 0 && this.endlessBest < def.reqScore) {
        this.sound.playError();
        return;
      }
      if (this.wallet < def.price) {
        this.sound.playError();
        return;
      }
      this.spend(def.price);
      this.addProgress(id);
      this.sound.playBuy();
      this.saveProfile();
      this.updateChoices();
      this.updateUpgradesUI();
    }
    activateHyperStart() {
      if (this.state !== "playing" || this.hyperUsed || this.level.id !== "endless" || this.ftueActive) return;
      if (this.endlessBest < 10000 || (this.consumables.hyperStart || 0) <= 0 || this.runTime > 4.0) return;
      this.addProgress("hyperStartUsed");
      this.hyperUsed = true;
      this.hyperTargetDist = this.distance + 1000;
      this.invulnTimer = Math.max(this.invulnTimer, 2.0);
      this.sound.playPowerup("nitro");
      this.vibrate([18, 20, 35]);
      this.addPopup("ГИПЕРСТАРТ 1 000 м!", "#ffd15b");
      this.saveProfile();
      this.updateHudConsumables();
    }
    activateSpareShield() {
      if (this.state !== "playing" || this.shield || (this.consumables.spareShield || 0) <= 0) return;
      this.addProgress("spareShieldUsed");
      this.shield = true;
      this.sound.playPowerup("shield");
      this.vibrate(18);
      this.addPopup("Запасной щит!", COL.shield);
      this.saveProfile();
      this.updateHudConsumables();
    }
    updateHudConsumables() {
      if (!this.hudConsumables) return;
      const active = this.state === "playing";
      const canHyper = active && this.level.id === "endless" && !this.ftueActive && !this.hyperUsed && this.runTime <= 4.0 && this.endlessBest >= 10000 && (this.consumables.hyperStart || 0) > 0;
      const canShield = active && !this.shield && (this.consumables.spareShield || 0) > 0;
      const hyperQty = canHyper ? (this.consumables.hyperStart || 0) : 0;
      const shieldQty = canShield ? (this.consumables.spareShield || 0) : 0;
      const key = `${active ? 1 : 0}:${hyperQty}:${shieldQty}`;
      if (this._hudConsKey === key) return;
      this._hudConsKey = key;
      this.useHyperBtn.hidden = !canHyper;
      if (canHyper) this.useHyperBtn.textContent = `🚀 Рывок 1000м (${hyperQty})`;
      this.useSpareShieldBtn.hidden = !canShield;
      if (canShield) this.useSpareShieldBtn.textContent = `🛡 Щит (${shieldQty})`;
      this.hudConsumables.hidden = !canHyper && !canShield;
    }
    getUpgradeValue(id) {
      const def = UPGRADE_DEFS.find((u) => u.id === id);
      return def ? upgradeVal(def, this.upgrades[id] || 1) : 0;
    }
    buildUpgrades() {
      for (const def of UPGRADE_DEFS) {
        const card = document.createElement("div");
        card.className = "upgrade-card";
        card.style.setProperty("--upg-col", def.color);

        const top = document.createElement("div");
        top.className = "upgrade-card__top";
        const nameEl = document.createElement("span");
        nameEl.className = "upgrade-card__name";
        nameEl.textContent = def.name;
        const lvlEl = document.createElement("span");
        lvlEl.className = "upgrade-card__lvl";
        top.append(nameEl, lvlEl);

        const descEl = document.createElement("div");
        descEl.className = "upgrade-card__desc";

        const bar = document.createElement("div");
        bar.className = "upgrade-card__bar";
        const pips = [];
        for (let i = 0; i < def.maxLevel; i++) {
          const pip = document.createElement("span");
          pip.className = "upgrade-card__pip";
          bar.append(pip);
          pips.push(pip);
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "button button--buy";
        btn.addEventListener("click", () => this.upgradePowerup(def.id));

        card.append(top, descEl, bar, btn);
        this.upgradeList.append(card);
        this.upgradeCards.set(def.id, { lvlEl, descEl, pips, btn });
      }
      const div = document.createElement("div");
      div.className = "section-divider";
      div.textContent = "Расходники на заезд";
      this.upgradeList.append(div);
      for (const def of CONSUMABLE_DEFS) {
        const card = document.createElement("div");
        card.className = "upgrade-card";
        card.style.setProperty("--upg-col", def.color);
        const top = document.createElement("div");
        top.className = "upgrade-card__top";
        const nameEl = document.createElement("span");
        nameEl.className = "upgrade-card__name";
        nameEl.textContent = def.name;
        const countEl = document.createElement("span");
        countEl.className = "upgrade-card__lvl";
        top.append(nameEl, countEl);
        const descEl = document.createElement("div");
        descEl.className = "upgrade-card__desc";
        descEl.textContent = def.desc;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "button button--buy";
        btn.addEventListener("click", () => this.buyConsumable(def.id));
        card.append(top, descEl, btn);
        this.upgradeList.append(card);
        this.consumableCards.set(def.id, { countEl, descEl, btn });
      }
    }
    updateUpgradesUI() {
      for (const def of UPGRADE_DEFS) {
        const ui = this.upgradeCards.get(def.id);
        if (!ui) continue;
        const lvl = this.upgrades[def.id] || 1;
        const cur = upgradeVal(def, lvl);
        ui.lvlEl.textContent = `Ур. ${lvl} / ${def.maxLevel}`;
        for (let i = 0; i < ui.pips.length; i++) {
          ui.pips[i].classList.toggle("upgrade-card__pip--on", i < lvl);
        }
        if (lvl >= def.maxLevel) {
          ui.descEl.textContent = `${def.label}: ${cur} ${def.unit} (максимум)`;
          ui.btn.textContent = "Макс. уровень";
          ui.btn.disabled = true;
        } else {
          const nxt = upgradeVal(def, lvl + 1);
          const cost = UPGRADE_COSTS[lvl - 1] ?? 440;
          ui.descEl.textContent = `${def.label}: ${cur} → ${nxt} ${def.unit}`;
          ui.btn.textContent = `Улучшить · ${cost} ●`;
          ui.btn.disabled = this.wallet < cost;
        }
      }
      let needsCoins = false;
      for (const def of UPGRADE_DEFS) {
        const lvl = this.upgrades[def.id] || 1;
        if (lvl < def.maxLevel) {
          const cost = UPGRADE_COSTS[lvl - 1] ?? 440;
          if (this.wallet < cost) needsCoins = true;
        }
      }
      for (const def of CONSUMABLE_DEFS) {
        const ui = this.consumableCards.get(def.id);
        if (!ui) continue;
        const qty = this.consumables[def.id] || 0;
        const locked = def.reqScore > 0 && this.endlessBest < def.reqScore;
        ui.countEl.textContent = locked ? `🔒 ${def.reqScore} очк.` : `В запасе: ${qty}`;
        if (locked) {
          ui.btn.textContent = `Нужен рекорд ${def.reqScore} очк. (сейчас ${this.endlessBest})`;
          ui.btn.disabled = true;
        } else {
          ui.btn.textContent = `Купить · ${def.price} ●`;
          ui.btn.disabled = this.wallet < def.price;
          if (this.wallet < def.price) needsCoins = true;
        }
      }
      if (this.adCoinsUpgrades) {
        const showBtn = this.screen === "upgrades" && needsCoins;
        this.adCoinsUpgrades.hidden = !showBtn;
        if (showBtn) {
          if (this.vk.ready) {
            this.adCoinsUpgrades.textContent = this.vk.rewardReady ? "+100 ● за рекламу" : "Реклама загружается…";
            this.adCoinsUpgrades.disabled = !this.vk.rewardReady || this.reviving;
          } else {
            this.adCoinsUpgrades.textContent = "+100 ● за рекламу (доступно в ВК)";
            this.adCoinsUpgrades.disabled = true;
          }
        }
      }
    }
    async claimAdCoins() {
      if (this.reviving) return;
      if (!this.vk.ready || !this.vk.rewardReady) {
        this.sound.playError();
        return;
      }
      this.reviving = true;
      this.updateBuyBar();
      this.updateUpgradesUI();
      const granted = await this.vk.showRewarded();
      this.reviving = false;
      if (!granted) {
        this.sound.playError();
        this.updateBuyBar();
        this.updateUpgradesUI();
        return;
      }
      this.earn(100);
      this.sound.playBuy();
      this.vibrate([14, 20, 24]);
      this.saveProfile();
      this.updateChoices();
      this.updateUpgradesUI();
      this.updateBuyBar();
    }
    refreshAdButtons() {
      this.updateBuyBar();
      this.updateUpgradesUI();
      if (this.screen === "missions" || this.screen === "daily") this.renderMissionsUI();
      if (this.state === "over" && !this.reviving) {
        const canAct = this.resultTime >= CONFIG.game.restartDelay;
        if (!this.lastCleared && !this.reviveUsed && this.vk.ready && this.vk.rewardReady && this.reviveMode !== "ad") {
          this.reviveMode = "ad";
          this.overlayRevive.textContent = "Второй шанс (Реклама)";
          this.overlayRevive.hidden = false;
          this.overlayRevive.disabled = !canAct;
        }
        if (this.vk.ready && this.vk.rewardReady && !this.coinsDoubled && this.world.coins > 0 && this.overlayDouble.hidden) {
          this.overlayDouble.textContent = `×2 монеты (+${this.world.coins} ● за рекламу)`;
          this.overlayDouble.hidden = false;
          this.overlayDouble.disabled = !canAct;
        }
      }
    }
    upgradePowerup(id) {
      const def = UPGRADE_DEFS.find((u) => u.id === id);
      if (!def) return;
      const lvl = this.upgrades[id] || 1;
      if (lvl >= def.maxLevel) return;
      const cost = UPGRADE_COSTS[lvl - 1] ?? 440;
      if (this.wallet < cost) {
        this.sound.playError();
        return;
      }
      this.spend(cost);
      this.upgrades[id] = lvl + 1;
      this.sound.playBuy();
      this.saveProfile();
      this.updateChoices();
      this.updateUpgradesUI();
    }
    async tryTrialSkin() {
      if (this.screen !== "skins" || !this.previewSkin || this.isSkinUnlocked(this.previewSkin.id) || this.reviving) return;
      if (!this.vk.ready) {
        this.sound.playError();
        return;
      }
      const skin = this.previewSkin;
      this.reviving = true;
      this.buyAction.disabled = true;
      this.trialAction.disabled = true;
      const granted = await this.vk.showRewarded();
      this.reviving = false;
      if (!granted) {
        this.sound.playError();
        this.updateBuyBar();
        return;
      }
      this.trialSkin = skin;
      this.previewSkin = null;
      this.renderer.setSkin(skin);
      this.sound.playPowerup("nitro");
      this.start(true);
    }
    buildEffects() {
      const previewCue = { trail: 0.14, jump: 0.66, landing: 1.44, coin: 2.2 };
      for (const group of EFFECT_GROUPS) {
        const label = document.createElement("label");
        label.textContent = group.label;
        const select = document.createElement("select");
        for (const [value, name, price] of group.options) {
          const option = document.createElement("option");
          option.value = value;
          option.dataset.baseName = name;
          option.dataset.price = String(price);
          select.append(option);
        }
        select.value = this.effects.selected[group.id];
        select.addEventListener("change", () => {
          this.sound.playUi();
          if (this.pendingEffectBuy && this.pendingEffectBuy.groupId !== group.id) {
            const prevId = this.pendingEffectBuy.groupId;
            const prevSel = this.effectSelects.get(prevId);
            if (prevSel) prevSel.value = this.effects.selected[prevId];
            this.pendingEffectBuy = null;
          }
          const val = select.value;
          const opt = group.options.find(([v]) => v === val);
          const price = opt ? opt[2] : 0;
          this.previewStart = this.demoTime - previewCue[group.id];
          if (this.isEffectUnlocked(group.id, val)) {
            this.pendingEffectBuy = null;
            this.effects.selected[group.id] = val;
            this.saveProfile();
          } else {
            this.pendingEffectBuy = { groupId: group.id, value: val, name: opt[1], price };
          }
          this.updateBuyBar();
          this.draw();
        });
        label.append(select);
        this.effectList.append(label);
        this.effectSelects.set(group.id, select);
      }
      this.refreshEffectOptions();
    }
    refreshEffectOptions() {
      for (const group of EFFECT_GROUPS) {
        const select = this.effectSelects.get(group.id);
        if (!select) continue;
        for (const option of select.options) {
          const price = Number(option.dataset.price) || 0;
          const unlocked = this.isEffectUnlocked(group.id, option.value);
          option.textContent = unlocked || price === 0
            ? option.dataset.baseName
            : `${option.dataset.baseName} · 🔒 ${price} ●`;
        }
        if (!this.pendingEffectBuy || this.pendingEffectBuy.groupId !== group.id) {
          select.value = this.effects.selected[group.id];
        }
      }
    }
    revertPendingPreview() {
      if (this.previewSkin) {
        this.previewSkin = null;
        this.renderer.setSkin(this.skin);
      }
      if (this.pendingEffectBuy) {
        const gId = this.pendingEffectBuy.groupId;
        this.pendingEffectBuy = null;
        const select = this.effectSelects.get(gId);
        if (select) select.value = this.effects.selected[gId];
      }
      this.updateBuyBar();
    }
    updateBuyBar() {
      let item = null;
      if (this.screen === "skins" && this.previewSkin && !this.isSkinUnlocked(this.previewSkin.id)) {
        item = { kind: "skin", name: this.previewSkin.name, price: this.previewSkin.price };
      } else if (this.screen === "effects" && this.pendingEffectBuy && !this.isEffectUnlocked(this.pendingEffectBuy.groupId, this.pendingEffectBuy.value)) {
        item = { kind: "effect", name: this.pendingEffectBuy.name, price: this.pendingEffectBuy.price };
      }
      if (!item) {
        this.buyBar.hidden = true;
        if (this.adCoinsBuy) this.adCoinsBuy.hidden = true;
        this.trialAction.hidden = true;
        this.buyHint.textContent = "";
        return;
      }
      this.buyBar.hidden = false;
      this.buyAction.textContent = `Купить «${item.name}» · ${item.price} ●`;
      const canAfford = this.wallet >= item.price;
      this.buyAction.disabled = !canAfford || this.reviving;
      if (this.adCoinsBuy) {
        this.adCoinsBuy.hidden = canAfford;
        if (!canAfford) {
          if (this.vk.ready) {
            this.adCoinsBuy.textContent = this.vk.rewardReady ? "+100 ● за рекламу" : "Реклама загружается…";
            this.adCoinsBuy.disabled = !this.vk.rewardReady || this.reviving;
          } else {
            this.adCoinsBuy.textContent = "+100 ● за рекламу (доступно в ВК)";
            this.adCoinsBuy.disabled = true;
          }
        }
      }
      if (item.kind === "skin") {
        this.trialAction.hidden = false;
        if (this.vk.ready) {
          this.trialAction.textContent = "Тест-драйв на 1 заезд (Реклама)";
          this.trialAction.disabled = !this.vk.rewardReady || this.reviving;
        } else {
          this.trialAction.textContent = "Тест-драйв на 1 заезд (доступно в ВК)";
          this.trialAction.disabled = true;
        }
      } else {
        this.trialAction.hidden = true;
      }
      this.buyHint.textContent = canAfford ? "" : `Нужно ещё ${item.price - this.wallet} ●`;
    }
    purchasePending() {
      if (this.screen === "skins" && this.previewSkin) {
        const skin = this.previewSkin;
        if (this.wallet < skin.price) {
          this.sound.playError();
          return;
        }
        this.spend(skin.price);
        this.unlockedSkins.add(skin.id);
        this.skin = skin;
        this.previewSkin = null;
        this.renderer.setSkin(skin);
        this.sound.playBuy();
        this.saveProfile();
        this.updateChoices();
        this.updateBuyBar();
        this.draw();
        return;
      }
      if (this.screen === "effects" && this.pendingEffectBuy) {
        const { groupId, value, price } = this.pendingEffectBuy;
        if (this.wallet < price) {
          this.sound.playError();
          return;
        }
        this.spend(price);
        this.unlockedEffects.add(effectKey(groupId, value));
        this.effects.selected[groupId] = value;
        this.pendingEffectBuy = null;
        this.sound.playBuy();
        this.saveProfile();
        this.updateChoices();
        this.refreshEffectOptions();
        this.updateBuyBar();
        this.draw();
      }
    }
    bindEvents() {
      this.play.addEventListener("click", () => {
        this.sound.unlock();
        this.start();
      });
      this.openLevels.addEventListener("click", () => {
        this.sound.playUi();
        if (this.screen === "folders" || this.screen === "levels") this.showScreen("home", this.play);
        else this.showScreen("folders", this.back);
      });
      this.openModes?.addEventListener("click", () => {
        this.sound.playUi();
        if (this.screen === "modes" || this.screen === "ghost") this.showScreen("home", this.play);
        else this.showScreen("modes", this.back);
      });
      this.menuWallet?.addEventListener("click", () => {
        this.sound.playUi();
        this.showScreen(this.canClaimDaily() ? "daily" : "upgrades", this.back);
      });
      this.prevSkinBtn?.addEventListener("click", () => this.cycleOwnedSkin(-1));
      this.nextSkinBtn?.addEventListener("click", () => this.cycleOwnedSkin(1));
      this.pauseControlSwitch?.addEventListener("click", () => {
        const inError = this.level.mode === "error" || (this.portalActive && this.portalKind === "error");
        if (inError) this.setErrorControlMode(this.errorControlMode === "joystick" ? "touch" : "joystick");
        else this.setTouchMode(this.touchMode === "joystick" ? "swipe" : "joystick");
        this.updatePauseControlsUI();
      });
      this.openSkins.addEventListener("click", () => {
        this.sound.playUi();
        if (this.screen === "skins" || this.screen === "effects" || this.screen === "perks") this.showScreen("home", this.play);
        else this.showScreen("skins", this.back);
      });
      this.openUpgrades.addEventListener("click", () => {
        this.sound.playUi();
        if (this.screen === "upgrades") this.showScreen("home", this.play);
        else this.showScreen("upgrades", this.back);
      });
      this.openDaily.addEventListener("click", () => {
        this.sound.playUi();
        if (this.screen === "daily" || this.screen === "missions") this.showScreen("home", this.play);
        else this.showScreen("daily", this.back);
      });
      this.playDailyBtn.addEventListener("click", () => this.startDailyTrack());
      this.claimDailyBtn.addEventListener("click", () => this.claimDailyReward());
      this.openTopMenu?.addEventListener("click", (e) => {
        e.stopPropagation();
        this.sound.playUi();
        this.toggleTopMenu();
      });
      document.addEventListener("pointerdown", (e) => {
        if (!this.topMenuDropdown || this.topMenuDropdown.hidden) return;
        if (e.target.closest?.(".top-menu")) return;
        this.closeTopMenu();
      });
      this.openStats.addEventListener("click", () => {
        this.closeTopMenu();
        this.sound.playUi();
        this.showScreen("stats", this.back);
      });
      this.openLeaderboard.addEventListener("click", async () => {
        this.closeTopMenu();
        this.sound.playUi();
        if (this.vk.ready) {
          await this.vk.showLeaderboard(this.endlessBest);
        } else {
          this.showOverlay("Рейтинг", `Ваш лучший результат: ${this.endlessBest} очк.\nТаблица лидеров друзей доступна в ВК Играх.`, "Понятно");
        }
      });
      this.inviteFriendBtn.addEventListener("click", async () => {
        this.closeTopMenu();
        this.sound.playUi();
        if (this.vk.ready) {
          await this.vk.inviteFriend();
        } else {
          this.showOverlay("Друзья", "Приглашение друзей доступно при запуске в ВК Играх.", "Понятно");
        }
      });
      this.perksTab.addEventListener("click", () => {
        this.sound.playUi();
        this.showScreen("perks");
      });
      this.overlayGhostShare?.addEventListener("click", () => this.shareLastRunGhost());
      this.overlayStory.addEventListener("click", () => this.shareRecordStory());
      this.ghostLinkAdd?.addEventListener("click", () => this.addGhostFromInput());
      this.ghostLinkInput?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this.addGhostFromInput();
        } else if (e.key === "Escape") {
          e.preventDefault();
          this.backToHome();
        }
      });
      this.playGhostBtn?.addEventListener("click", () => {
        this.sound.unlock();
        this.start();
      });
      this.useHyperBtn.addEventListener("click", () => {
        this.activateHyperStart();
        this.container.focus({ preventScroll: true });
      });
      this.useSpareShieldBtn.addEventListener("click", () => {
        this.activateSpareShield();
        this.container.focus({ preventScroll: true });
      });
      this.openSettings.addEventListener("click", () => {
        this.closeTopMenu();
        this.sound.playUi();
        this.showScreen("settings", this.back);
      });
      this.openControls.addEventListener("click", () => {
        this.sound.playUi();
        this.showScreen("controls", this.back);
      });
      this.openPromo.addEventListener("click", () => {
        this.sound.playUi();
        this.showScreen("promo", this.promoInput);
      });
      this.promoSubmit.addEventListener("click", () => this.applyPromo());
      this.promoInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this.applyPromo();
        } else if (e.key === "Escape") {
          e.preventDefault();
          this.backToHome();
        }
      });
      this.controlJoystick.addEventListener("click", () => this.setTouchMode("joystick"));
      this.controlSwipe.addEventListener("click", () => this.setTouchMode("swipe"));
      this.errorControlTouch.addEventListener("click", () => this.setErrorControlMode("touch"));
      this.errorControlJoystick.addEventListener("click", () => this.setErrorControlMode("joystick"));
      this.skinTab.addEventListener("click", () => {
        this.sound.playUi();
        this.showScreen("skins");
      });
      this.effectsTab.addEventListener("click", () => {
        this.sound.playUi();
        this.previewStart = this.demoTime;
        this.showScreen("effects");
      });
      this.buyAction.addEventListener("click", () => this.purchasePending());
      this.adCoinsBuy?.addEventListener("click", () => this.claimAdCoins());
      this.adCoinsUpgrades?.addEventListener("click", () => this.claimAdCoins());
      this.trialAction.addEventListener("click", () => this.tryTrialSkin());
      this.back.addEventListener("click", () => {
        this.sound.playUi();
        this.backToHome();
      });
      this.overlayNext.addEventListener("click", () => this.nextLevel());
      this.overlayRevive.addEventListener("click", () => this.tryRevive());
      this.overlayDouble.addEventListener("click", () => this.tryDoubleCoins());
      this.overlayAction.addEventListener("click", () => {
        if (this.reviving) return;
        if (this.state === "menu" && this.pendingIncomingGhost) {
          this.acceptIncomingGhost();
          return;
        }
        if (this.state === "over" && this.resultTime >= CONFIG.game.restartDelay) this.start();
        else this.handleAction("tap");
      });
      this.overlayRestart.addEventListener("click", () => this.requestRestart());
      this.overlayMenu.addEventListener("click", () => {
        if (this.reviving) return;
        if (this.state === "menu" && this.pendingIncomingGhost) {
          this.sound.playUi();
          this.pendingIncomingGhost = null;
          this.overlayMenu.textContent = "Главное меню";
          this.overlay.hidden = true;
          return;
        }
        if (this.state === "paused" && this.distance > 25 && this._confirmAction !== "menu") {
          this.resetPauseConfirm();
          this._confirmAction = "menu";
          this.overlayMenu.textContent = "Точно выйти в меню?";
          this.overlayMenu.classList.add("button--confirm-danger");
          this.sound.playUi();
          this._confirmTimer = setTimeout(() => this.resetPauseConfirm(), 3200);
          return;
        }
        this.resetPauseConfirm();
        this.sound.playUi();
        this.returnToMenu();
      });
      this.pauseButton.addEventListener("click", () => this.pause(true));
      this.soundToggle.addEventListener("click", () => this.toggleSound());
      this.musicToggle.addEventListener("click", () => this.toggleMusic());
      this.vibrationToggle.addEventListener("click", () => this.toggleVibration());
      this.pauseSoundToggle.addEventListener("click", () => this.toggleSound());
      this.pauseMusicToggle.addEventListener("click", () => this.toggleMusic());
      this.pauseVibrationToggle.addEventListener("click", () => this.toggleVibration());
      this.container.addEventListener("click", (e) => {
        const btn = e.target?.closest?.("button");
        if (!btn || btn.disabled || btn === this.vibrationToggle || btn === this.pauseVibrationToggle) return;
        this.vibrate(10);
      });
      this.input.onAction((action) => this.handleAction(action));
      window.addEventListener("gamepadconnected", () => this.scheduleFrame());
      window.addEventListener("keydown", (e) => {
        if (e.key !== "Backspace" || this.state !== "menu" || this.screen === "home") return;
        if (e.target?.closest?.("input, textarea, select")) return;
        e.preventDefault();
        this.sound.playUi();
        this.backToHome();
      });
      const onResize = () => {
        this.renderer.resize();
        this.draw();
      };
      if ("ResizeObserver" in window) {
        new ResizeObserver(onResize).observe(this.container);
      } else {
        window.addEventListener("resize", onResize);
      }
      document.addEventListener("visibilitychange", () => this.updateVisibility());
      window.addEventListener("pagehide", () => { if (this._saveTimer !== null) this.saveProfile(true, true); this.vk.flushCloud(); });
      window.addEventListener("blur", () => {
        if (document.activeElement?.closest?.("select")) return;
        this.pause();
      });
      this.reducedMotion.addEventListener("change", () => {
        this.effects.reset();
        this.draw();
        this.scheduleFrame();
      });
    }
    updateVisibility() {
      this.lastTimestamp = null;
      if (document.hidden) {
        if (this._saveTimer !== null) this.saveProfile(true, true);
        this.vk.flushCloud();
        this.pause();
        this.sound.updateEngine(false);
        this.sound.updateMusic(false);
        this.sound.suspend();
        this.cancelFrame();
        return;
      }
      if (this.state === "playing" || this.state === "resuming") this.sound.unlock();
      this.draw();
      this.scheduleFrame();
    }
    applyPromo() {
      const code = (this.promoInput.value || "").trim().toLowerCase();
      if (!code) {
        this.sound.playError();
        this.promoStatus.dataset.tone = "error";
        this.promoStatus.textContent = "Введите промокод";
        return;
      }
      if (code === "req1566") {
        this.infiniteShield = !this.infiniteShield;
        this.promoInput.value = "";
        if (this.infiniteShield) {
          this.sound.playPowerup("shield");
          this.vibrate([15, 25, 25]);
          this.promoStatus.dataset.tone = "ok";
          this.promoStatus.textContent = "Бесконечный щит включён!";
        } else {
          this.sound.playUi();
          this.vibrate(12);
          this.promoStatus.dataset.tone = "off";
          this.promoStatus.textContent = "Бесконечный щит отключён";
        }
        this.saveProfile();
        this.updateChoices();
        return;
      }
      this.sound.playError();
      this.promoStatus.dataset.tone = "error";
      this.promoStatus.textContent = "Неверный промокод";
    }
    setTouchMode(mode) {
      this.sound.playUi();
      this.touchMode = mode === "joystick" ? "joystick" : "swipe";
      this.input.setTouchMode(this.touchMode);
      this.saveProfile();
      this.updateChoices();
    }
    setErrorControlMode(mode) {
      this.sound.playUi();
      this.errorControlMode = mode === "joystick" ? "joystick" : "touch";
      this.errorGame.setControlMode(this.errorControlMode);
      this.saveProfile();
      this.updateChoices();
    }
    toggleTopMenu(force) {
      if (!this.topMenuDropdown || !this.openTopMenu) return;
      const open = force !== undefined ? Boolean(force) : this.topMenuDropdown.hidden;
      this.topMenuDropdown.hidden = !open;
      this.openTopMenu.setAttribute("aria-expanded", String(open));
    }
    closeTopMenu() {
      this.toggleTopMenu(false);
    }
    showScreen(screen2, focus) {
      this.closeTopMenu();
      this.revertPendingPreview();
      this.screen = screen2;
      this.selection.scrollTop = 0;
      const isSub = screen2 !== "home";
      const isGarage = screen2 === "skins" || screen2 === "effects";
      this.menu.classList.toggle("menu--sub", isSub);
      this.menu.classList.remove("menu--garage");
      if (this.garageStage) this.garageStage.hidden = !isGarage;
      this.home.hidden = isSub;
      this.selection.hidden = !isSub;
      const setTab = (btn, active) => {
        if (!btn) return;
        if (active) btn.setAttribute("aria-current", "page");
        else btn.removeAttribute("aria-current");
      };
      setTab(this.openLevels, screen2 === "folders" || screen2 === "levels");
      setTab(this.openModes, screen2 === "modes" || screen2 === "ghost");
      setTab(this.openSkins, screen2 === "skins" || screen2 === "effects" || screen2 === "perks");
      setTab(this.openUpgrades, screen2 === "upgrades");
      setTab(this.openDaily, screen2 === "daily" || screen2 === "missions");
      const activeStage = STAGES.find((s) => s.id === this.activeFolder);
      const titles = {
        folders: "Уровни · Этапы",
        levels: activeStage ? activeStage.name : "Трассы",
        modes: "Режимы игры",
        effects: "Эффекты",
        skins: "Гараж",
        perks: "Перки",
        upgrades: "Бонусы",
        missions: "Миссии",
        daily: "События",
        stats: "Статистика",
        settings: "Настройки",
        controls: "Управление",
        promo: "Промокод",
        ghost: "Охота на призрака"
      };
      this.selectionTitle.textContent = titles[screen2] ?? "Гараж";
      this.back.textContent = screen2 === "controls" || screen2 === "promo"
        ? "← Настройки"
        : screen2 === "levels"
          ? "← К этапам"
          : screen2 === "ghost"
            ? "← К режимам"
            : "← В меню";
      this.selectionWallet.hidden = !["skins", "effects", "perks", "upgrades", "missions", "daily"].includes(screen2);
      if (this.folderList) this.folderList.hidden = screen2 !== "folders";
      this.levelList.hidden = screen2 !== "levels";
      if (this.modesList) this.modesList.hidden = screen2 !== "modes";
      if (this.skinCollection) this.skinCollection.hidden = screen2 !== "skins";
      if (this.skinFilters) this.skinFilters.hidden = screen2 !== "skins";
      this.skinList.hidden = screen2 !== "skins";
      this.perkList.hidden = screen2 !== "perks";
      const isEvents = screen2 === "daily" || screen2 === "missions";
      this.upgradeList.hidden = screen2 !== "upgrades";
      this.missionList.hidden = !isEvents;
      this.dailyPanel.hidden = !isEvents;
      if (this.statsPanel) this.statsPanel.hidden = screen2 !== "stats";
      this.effectList.hidden = screen2 !== "effects";
      this.settingsList.hidden = screen2 !== "settings";
      this.controlsList.hidden = screen2 !== "controls";
      this.promoPanel.hidden = screen2 !== "promo";
      if (this.ghostPanel) this.ghostPanel.hidden = screen2 !== "ghost";
      if (screen2 === "ghost") {
        if (this.ghostLinkStatus) this.ghostLinkStatus.textContent = "";
        this.renderGhostUI();
      }
      if (screen2 === "promo") {
        this.promoInput.value = "";
        this.promoStatus.dataset.tone = this.infiniteShield ? "ok" : "off";
        this.promoStatus.textContent = this.infiniteShield ? "Активно: Бесконечный щит" : "";
      }
      this.appearanceTabs.hidden = screen2 !== "skins" && screen2 !== "effects" && screen2 !== "perks";
      this.skinTab.setAttribute("aria-pressed", String(screen2 === "skins"));
      this.effectsTab.setAttribute("aria-pressed", String(screen2 === "effects"));
      this.perksTab.setAttribute("aria-pressed", String(screen2 === "perks"));
      this.updateChoices();
      this.updateUpgradesUI();
      if (screen2 === "perks") this.renderPerksUI();
      if (screen2 === "missions") this.renderMissionsUI();
      if (screen2 === "daily") { this.renderDailyUI(); this.renderMissionsUI(); }
      if (screen2 === "stats") this.renderStatsUI();
      this.refreshEffectOptions();
      this.updateBuyBar();
      if (screen2 === "folders") {
        requestAnimationFrame(() => { this.selection.scrollTop = this.selection.scrollHeight; });
      }
      focus?.focus({ preventScroll: true });
      this.draw();
      this.scheduleFrame();
    }
    backToHome() {
      const prev = this.screen;
      if (prev === "controls") {
        this.showScreen("settings", this.openControls);
        return;
      }
      if (prev === "promo") {
        this.showScreen("settings", this.openPromo);
        return;
      }
      if (prev === "levels") {
        this.showScreen("folders", this.back);
        return;
      }
      if (prev === "ghost") {
        this.showScreen("modes", this.back);
        return;
      }
      const target = prev === "folders" ? this.openLevels : prev === "modes" ? (this.openModes || this.play) : prev === "upgrades" ? this.openUpgrades : prev === "missions" ? this.openMissions : prev === "daily" ? this.openDaily : (prev === "stats" || prev === "settings") ? (this.openTopMenu || this.play) : this.openSkins;
      this.showScreen("home", target);
    }
    updateChoices() {


      this.menuWallet.textContent = `● ${this.wallet}`;
      if (this.menuBest) this.menuBest.textContent = `🏆 ${this.best}`;
      if (this.menuStars) {
        const st = this.getTotalStars();
        this.menuStars.textContent = `★ ${st.earned}/${st.total}`;
      }
      const ownedSkinsCount = SKINS.filter((s) => this.unlockedSkins.has(s.id)).length;
      if (this.prevSkinBtn) this.prevSkinBtn.hidden = ownedSkinsCount < 2;
      if (this.nextSkinBtn) this.nextSkinBtn.hidden = ownedSkinsCount < 2;
      if (this.menuGliderTag) {
        const perkDef = PERK_DEFS.find((p) => p.id === this.selectedPerk);
        this.menuGliderTag.textContent = `🚀 ${this.skin.name}${perkDef ? ` · ${perkDef.name}` : ""}`;
        this.menuGliderTag.hidden = false;
      }
      this.selectionWallet.textContent = `● ${this.wallet}`;
      if (this.dailyDot) {
        this.dailyDot.hidden = !this.canClaimDaily();
      }
      if (this.upgradesDot) this.upgradesDot.hidden = !this.canAffordAnyUpgrade();

      for (const stage of STAGES) {
        const unlocked = this.isStageUnlocked(stage.id);
        const cleared = this.isStageCleared(stage.id);
        const { done, total } = this.getStageProgress(stage.id);
        const stStars = this.getStageStars(stage.id);

        const fUi = this.folderCards.get(stage.id);
        if (fUi) {
          fUi.button.disabled = false;
          fUi.button.setAttribute("aria-disabled", String(!unlocked));
          fUi.button.dataset.locked = String(!unlocked);
          fUi.button.dataset.active = String(this.level.stage === stage.id);
          if (!unlocked) {
            fUi.meta.textContent = `🔒 ${stage.unlockLabel}`;
            fUi.fill.style.width = "0%";
            fUi.bar.hidden = true;
            fUi.arrow.textContent = "🔒";
          } else {
            const parts = [];
            if (total > 1) parts.push(`Трассы: ${done}/${total}`);
            if (stStars.total > 0) parts.push(`★ ${stStars.earned}/${stStars.total}`);
            if (stage.portal && cleared) parts.push("🌀 Портал открыт");
            else if (total === 1) parts.push(cleared ? "✓ Пройдено" : "Открыто");
            fUi.meta.textContent = parts.join(" · ");
            fUi.bar.hidden = total <= 1;
            fUi.fill.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
            fUi.arrow.textContent = "→";
          }
        }

        const ui = this.stageHeaders.get(stage.id);
        if (!ui) continue;
        ui.header.hidden = stage.id !== this.activeFolder;
        ui.header.classList.toggle("stage-header--locked", !unlocked);
        ui.header.classList.toggle("stage-header--done", cleared);
        if (!unlocked) {
          ui.badgeEl.textContent = `🔒 ${stage.unlockLabel}`;
        } else if (stage.portal && cleared) {
          ui.badgeEl.textContent = `✓ ${done}/${total} · Портал в Классике`;
        } else if (total > 1) {
          ui.badgeEl.textContent = cleared ? `✓ ${done}/${total}` : `${done}/${total}`;
        } else {
          ui.badgeEl.textContent = cleared ? "✓ Пройдено" : "Открыто";
        }
      }
      for (const [id, mUi] of this.modeCards) {
        const lvl = mUi.level;
        const unlocked = this.isLevelUnlocked(lvl);
        const active = this.level.id === id;
        mUi.button.disabled = false;
        mUi.button.setAttribute("aria-disabled", String(!unlocked));
        mUi.button.dataset.locked = String(!unlocked);
        mUi.button.dataset.active = String(active);
        if (!unlocked) {
          mUi.meta.textContent = `🔒 ${this.getLevelLockReason(lvl)}`;
          mUi.status.textContent = "🔒";
        } else {
          const rec = this.records.get(id);
          if (id === "endless") {
            const pCount = this.getUnlockedPortals().length;
            mUi.meta.textContent = `Рекорд: ${this.endlessBest}${pCount ? ` · Порталы: ${pCount}/3` : ""}`;
          } else if (id === "error") {
            mUi.meta.textContent = `Рекорд: ${rec?.score ?? 0} · Цели: ${rec?.checkpoints ?? 0}`;
          } else if (id === "ghost") {
            const gObj = this.getSelectedGhost();
            mUi.meta.textContent = `${gObj ? `Соперник: ${gObj.name} · ` : ""}Рекорд: ${rec?.score ?? 0}`;
          } else {
            mUi.meta.textContent = `Рекорд: ${rec?.score ?? 0}${rec?.dist ? ` · ${rec.dist} м` : ""}`;
          }
          mUi.status.textContent = active ? "Выбрано" : "Выбрать";
        }
      }
      const renderStarIcons = (earned, total = 3) => {
        let htmlStr = "";
        for (let i = 1; i <= total; i++) {
          htmlStr += `<svg class="track-star${i <= earned ? " track-star--on" : ""}" aria-hidden="true"><use href="#ico-star"/></svg>`;
        }
        return htmlStr;
      };
      for (const level of LEVELS) {
        const ui = this.levelButtons.get(level.id);
        if (!ui) continue;
        const { button, numEl, goalPill, starsWrap, action } = ui;
        const isCampaignTrack = Boolean(level.goal || level.goalTargets);
        button.hidden = !isCampaignTrack || level.stage !== this.activeFolder;
        const unlocked = this.isLevelUnlocked(level);
        button.disabled = false;
        button.setAttribute("aria-disabled", String(!unlocked));
        button.dataset.locked = String(!unlocked);
        if (!unlocked) {
          numEl.innerHTML = `<svg style="width:18px;height:18px" aria-hidden="true"><use href="#ico-track-lock"/></svg>`;
          goalPill.textContent = this.getLevelLockReason(level);
          starsWrap.innerHTML = "";
          button.setAttribute("aria-pressed", "false");
          action.innerHTML = `<svg aria-hidden="true"><use href="#ico-track-lock"/></svg>`;
          continue;
        }
        numEl.textContent = level.trackNum ? String(level.trackNum) : "★";
        const record = this.records.get(level.id);
        const earnedStars = record?.stars || (record?.cleared ? 1 : 0);
        if (level.goalTargets) {
          goalPill.textContent = `◎ ${level.goalTargets} целей`;
        } else if (level.goal) {
          goalPill.textContent = `⚑ ${level.goal} м`;
        }
        starsWrap.innerHTML = level.stars ? renderStarIcons(earnedStars, 3) : "";
        const active = this.level.id === level.id;
        button.setAttribute("aria-pressed", String(active));
        action.innerHTML = `<svg aria-hidden="true"><use href="#ico-track-play"/></svg>`;
      }
      if (this.skinCollection) {
        const ownedCount = SKINS.filter((s) => this.unlockedSkins.has(s.id)).length;
        const pct = Math.round((ownedCount / SKINS.length) * 100);
        this.skinCollection.innerHTML = `<div class="collection-bar__top"><span>Коллекция моделей</span><strong>${ownedCount} / ${SKINS.length}</strong></div><div class="collection-bar__track"><div class="collection-bar__fill" style="width:${pct}%"></div></div>`;
      }
      const filterGroups = {
        classic: ["classic", "delta", "manta", "dart"],
        bike: ["bike"],
        auto: ["sport", "formula", "monster"],
        space: ["ufo", "catamaran"]
      };
      for (const [id, fBtn] of this.skinFilterButtons) {
        fBtn.setAttribute("aria-pressed", String(this.skinFilter === id));
      }
      for (const skin of SKINS) {
        const { button, priceEl } = this.skinButtons.get(skin.id);
        const unlocked = this.isSkinUnlocked(skin.id);
        const model = skin.model || "classic";
        const visible = this.skinFilter === "all"
          ? true
          : this.skinFilter === "owned"
            ? unlocked
            : Boolean(filterGroups[this.skinFilter]?.includes(model));
        button.hidden = !visible;
        button.setAttribute("aria-pressed", String(this.skin === skin));
        button.dataset.locked = String(!unlocked);
        button.dataset.preview = String(this.previewSkin === skin);
        priceEl.textContent = unlocked ? (this.skin === skin ? "Выбран" : "") : `🔒 ${skin.price} ●`;
      }
      const isJoystick = this.touchMode === "joystick";
      const isErrorJoy = this.errorControlMode === "joystick";
      this.settingsControlsValue.textContent = `${isJoystick ? "Джойстик" : "Свайпы"} · ERROR: ${isErrorJoy ? "Джойстик" : "Касания"}`;
      this.settingsPromoValue.textContent = this.infiniteShield ? "Бесконечный щит: Вкл" : "Активация бонусов";
      this.controlJoystick.setAttribute("aria-pressed", String(isJoystick));
      this.controlJoystick.querySelector(".choice-status").textContent = isJoystick ? "Выбрано" : "";
      this.controlSwipe.setAttribute("aria-pressed", String(!isJoystick));
      this.controlSwipe.querySelector(".choice-status").textContent = !isJoystick ? "Выбрано" : "";
      this.errorControlJoystick.setAttribute("aria-pressed", String(isErrorJoy));
      this.errorControlJoystick.querySelector(".choice-status").textContent = isErrorJoy ? "Выбрано" : "";
      this.errorControlTouch.setAttribute("aria-pressed", String(!isErrorJoy));
      this.errorControlTouch.querySelector(".choice-status").textContent = !isErrorJoy ? "Выбрано" : "";

    }
    saveProfile(syncCloud = true, immediate = false) {
      if (!immediate && this.state === "playing") {
        this._pendingSaveSync = this._pendingSaveSync || syncCloud;
        if (this._saveTimer === null) {
          this._saveTimer = setTimeout(() => {
            this._saveTimer = null;
            const sync = this._pendingSaveSync;
            this._pendingSaveSync = false;
            this.flushProfileSave(sync);
          }, 0);
        }
        return;
      }
      if (this._saveTimer !== null) {
        clearTimeout(this._saveTimer);
        this._saveTimer = null;
      }
      const sync = syncCloud || this._pendingSaveSync;
      this._pendingSaveSync = false;
      this.flushProfileSave(sync);
    }
    flushProfileSave(syncCloud = true) {
      const payload = {
        level: this.level.id === "daily" ? LEVELS[0].id : this.level.id,
        skin: this.skin.id,
        effects: this.effects.selected,
        tutorialSeen: this.tutorialSeen,
        sound: this.soundEnabled,
        music: this.musicEnabled,
        vibration: this.vibrationEnabled,
        infiniteShield: this.infiniteShield,
        touchMode: this.touchMode,
        errorControlMode: this.errorControlMode,
        progress: { base: [...this.progressBase], devices: Object.fromEntries(
          [...this.progressDevices].map(([id, counters]) => [id, [...counters]])
        ) },
        wallet: this.wallet,
        walletEarned: this.walletEarned,
        walletSpent: this.walletSpent,
        endlessBest: this.endlessBest,
        endlessBestDist: this.endlessBestDist,
        totalRuns: this.totalRuns,
        totalDistance: this.totalDistance,
        upgrades: { ...this.upgrades },
        missions: this.missions,
        freeRerollDate: this.freeRerollDate,
        dailyStreak: this.dailyStreak,
        lastClaimDate: this.lastClaimDate,
        dailyTrackDate: this.dailyTrackDate,
        dailyChests: this.dailyChests,
        favPrompted: this.favPrompted,
        perk: this.selectedPerk,
        consumables: { ...this.consumables },
        unlockedSkins: [...this.unlockedSkins],
        unlockedEffects: [...this.unlockedEffects],
        savedGhosts: this.savedGhosts.map(({ id, name, skinId, seed, timeMs, distance, token, self }) => ({ id, name, skinId, seed, timeMs, distance, token, self: Boolean(self) })),
        selectedGhostId: this.selectedGhostId,
        playerName: this.playerName,
        records: Object.fromEntries(this.records)
      };
      write(SAVE_KEY, payload);
      if (syncCloud) this.vk.saveCloud(payload);
      return payload;
    }
    requestRestart() {
      if (this.reviving) return;
      if (this.state === "paused" && this.distance > 25 && this._confirmAction !== "restart") {
        this.resetPauseConfirm();
        this._confirmAction = "restart";
        this.overlayRestart.textContent = "Точно заново? (нажми ещё раз)";
        this.overlayRestart.classList.add("button--confirm-danger");
        this.sound.playUi();
        this._confirmTimer = setTimeout(() => this.resetPauseConfirm(), 3200);
        return;
      }
      this.resetPauseConfirm();
      this.sound.playUi();
      this.state = "over";
      this.start();
    }
    handleAction(action) {
      if (document.hidden) return;
      if (action === "mute") {
        this.toggleSound();
        return;
      }
      if (action === "music") {
        this.toggleMusic();
        return;
      }
      if (action === "restart") {
        if (this.state === "paused" || this.state === "playing" || (this.state === "over" && !this.reviving && this.resultTime >= CONFIG.game.restartDelay)) {
          this.requestRestart();
        }
        return;
      }
      if (this.state === "menu") {
        if (!this.overlay.hidden) {
          if (this.pendingIncomingGhost) {
            if (START_ACTIONS.has(action)) this.acceptIncomingGhost();
            else if (action === "pause") {
              this.pendingIncomingGhost = null;
              this.overlayMenu.textContent = "Главное меню";
              this.overlay.hidden = true;
            }
            return;
          }
          if (START_ACTIONS.has(action) || action === "pause") this.overlay.hidden = true;
          return;
        }
        if (this.topMenuDropdown && !this.topMenuDropdown.hidden && action === "pause") {
          this.closeTopMenu();
          return;
        }
        if (this.screen === "home" && START_ACTIONS.has(action)) this.start();
        if (this.screen !== "home" && action === "pause") this.backToHome();
        return;
      }
      if (this.state === "over") {
        if (this.reviving) return;
        if (START_ACTIONS.has(action) && this.resultTime >= CONFIG.game.restartDelay) {
          if (this.lastCleared && !this.overlayNext.hidden) this.nextLevel();
          else this.start();
        }
        return;
      }
      if (this.state === "paused") {
        if (START_ACTIONS.has(action) || action === "pause") this.resume();
        return;
      }
      if (this.state === "resuming" || this.state === "winning") {
        if (action === "pause" && this.state === "resuming") this.pause(true);
        return;
      }
      if (this.state !== "playing") return;
      if (action === "left" || action === "right" || action === "jump" || action === "slide") {
        this.runInputsCount++;
        if (this.runInputsCount >= 2 && this.controlHintTimer > 0.65) this.controlHintTimer = 0.65;
      }
      switch (action) {
        case "left":
          if (this.level.mode === "tunnel") break;
          if (this.activeTube) {
            this.tube360.moveLeft();
            this.sound.playLane(-1);
            break;
          }
          this.player.moveLeft();
          if (this.player.laneChanged) {
            this.sound.playLane(this.player.laneChanged);
            this.player.laneChanged = 0;
          }
          break;
        case "right":
          if (this.level.mode === "tunnel") break;
          if (this.activeTube) {
            this.tube360.moveRight();
            this.sound.playLane(1);
            break;
          }
          this.player.moveRight();
          if (this.player.laneChanged) {
            this.sound.playLane(this.player.laneChanged);
            this.player.laneChanged = 0;
          }
          break;
        case "jump":
          if (this.level.mode === "tunnel") {
            break;
          } else if (this.activeTube) {
            const act = this.tube360.jump();
            if (act === "jump") this.sound.playJump();
            else if (act === "trick") this.sound.playTrick();
          } else if (this.player.gridMode) {
            this.player.moveUp();
            if (this.player.altChanged) {
              this.sound.playLane(1);
              this.player.altChanged = 0;
            }
          } else {
            this.player.jump();
            if (this.player.tricked) {
              this.sound.playTrick();
              this.player.tricked = false;
            }
          }
          break;
        case "slide":
          if (this.level.mode === "tunnel") {
            break;
          } else if (this.activeTube) {
            const act = this.tube360.slide();
            if (act === "fastFall") this.sound.playSlide(true);
            else if (act === "slide") this.sound.playSlide(false);
          } else if (this.player.gridMode) {
            this.player.moveDown();
            if (this.player.altChanged) {
              this.sound.playLane(-1);
              this.player.altChanged = 0;
            }
          } else {
            this.player.slide();
            if (this.player.fastFell) {
              this.sound.playSlide(true);
              this.player.fastFell = false;
            } else if (this.player.slid) {
              this.sound.playSlide(false);
              this.player.slid = false;
            }
          }
          break;
        case "spareShield":
          this.activateSpareShield();
          break;
        case "hyperStart":
          this.activateHyperStart();
          break;
        case "pause":
          this.pause(true);
          break;
      }
    }
    start(keepTrial = false) {
      if (document.hidden) return;
      this.sound.unlock();
      if (!keepTrial && this.trialSkin) {
        this.trialSkin = null;
        this.renderer.setSkin(this.skin);
      }
      this.revertPendingPreview();
      if (this.state !== "menu" && this.state !== "over") {
        return;
      }
      if (!this.isLevelUnlocked(this.level)) {
        this.level = LEVELS[0];
        this.renderer.setLevel(this.level);
      }
      const gridMode = this.level.mode === "grid3x3";
      const errorMode = this.level.mode === "error";
      const tunnelMode = this.level.mode === "tunnel";
      const ghostMode = this.level.mode === "ghost";
      this.ftueActive = !this.tutorialSeen && !gridMode && !errorMode && !tunnelMode && !ghostMode && this.level.id !== "daily";
      this.input.setGridMode(gridMode);
      this.input.setErrorMode(errorMode || tunnelMode);
      this.errorGame.setActive(errorMode);
      this.tunnelGame.setActive(tunnelMode);
      if (errorMode) this.errorGame.reset({ perk: this.selectedPerk, goalTargets: this.level.goalTargets || 0 });
      if (tunnelMode) this.tunnelGame.reset({ perk: this.selectedPerk, goal: this.level.goal || 0 });
      this.player.reset(gridMode, this.selectedPerk);
      this.renderer.resetCamera();
      this.effects.reset();
      this.tricks = 0;
      this.trickAt = -Infinity;
      this.bankedRunCoins = 0;
      this.bankedRunDistance = 0;
      this.runCounted = false;
      this.errorNearMisses = 0;
      this.runBonusCoins = 0;
      this.popups = [];
      // Обучающие трассы Классики: фиксированная карта, одинаковая для всех игроков (минимум 2 с на реакцию)
      const fixedTrack = this.level.stage === "classic" && this.level.goal > 0 && this.level.id !== "daily" && !gridMode && !errorMode && !tunnelMode && !ghostMode;
      let fixedSeed = 0;
      if (fixedTrack) {
        for (const ch of String(this.level.id)) fixedSeed = (Math.imul(fixedSeed, 31) + ch.charCodeAt(0)) | 0;
        fixedSeed = (Math.abs(fixedSeed) % 900000) + 100000;
      }
      const lvlSpeed = this.level.speed;
      const lvlAccel = this.level.acceleration;
      const trackSpeedAt = (dist) => Math.min(
        CONFIG.speed.softCap,
        Math.sqrt(lvlSpeed * lvlSpeed + (2 * lvlAccel * Math.max(0, dist)) / CONFIG.speed.difficultyTimeScale)
      );
      const worldSeed = fixedTrack ? fixedSeed : (this.level.id === "daily" ? todaySeed() : (ghostMode ? (this.level.seed || this.ghostApi?.GHOST_TRACK_SEED || 202612) : 0));
      this.world.reset(0, this.level.gap, this.level.goal, gridMode ? "grid3x3" : "classic", {
        seed: worldSeed,
        ftue: this.ftueActive,
        fixed: fixedTrack,
        speedAt: fixedTrack ? trackSpeedAt : null,
        reaction: 2.2
      });
      this.lastRunGhost = null;
      if (ghostMode && this.ghostRecorder && this.ghostPlayer) {
        this.ghostRecorder.reset();
        this.ghostPlayer.setGhost(this.getSelectedGhost());
      } else {
        this.ghostPlayer?.setGhost(null);
      }
      this.resetRunScopedMissions();
      this.runPowerups = 0;
      this.hitstopTimer = 0;
      this.distance = 0;
      this.runTime = 0;
      this.dayPhase = this.level.startPhase ?? 0.45;
      this.speed = this.level.speed;
      this.flash = 0;
      this.shake = 0;
      this.speedTier = 0;
      this.speedFlash = 0;
      this.speedFlashColor = "#78f5ff";
      this.crashTime = 0;
      this.winTime = 0;
      this.lastCleared = false;
      this.startBest = this.best;
      this.startBestDist = !this.level.goal ? this.bestDist : 0;
      this.recordBeaten = false;
      this.recordArchPassed = false;
      this.reviveUsed = false;
      this.reviveMode = null;
      this.reviving = false;
      this.coinsDoubled = false;
      this.trainingRun = this.infiniteShield;
      this.shield = this.infiniteShield || this.selectedPerk === "monster";
      this.portalActive = false;
      const unlockedPortals = this.level.id === "endless" && !this.ftueActive ? this.getUnlockedPortals() : [];
      this.portalKind = unlockedPortals[0] || "grid3x3";
      this.portalTimer = 0;
      this.portalMax = 21;
      this.portalDist = unlockedPortals.length ? 1200 : 0;
      this.portalExitDist = 0;
      this.portalLane = Math.floor(Math.random() * CONFIG.track.laneCount);
      this.portalFlash = 0;
      this.portalBonus = 0;
      this.activeTube = null;
      this.hyperTargetDist = 0;
      this.hyperUsed = false;
      this.magnetTimer = 0;
      this.nitroTimer = 0;
      this.invulnTimer = 0;
      this.closeTopMenu();
      this.state = "playing";
      this.runInputsCount = 0;
      this.controlHintTimer = this.ftueActive ? 0 : 4.2;
      if (this.hudControlHint) {
        this.hudControlHint.innerHTML = this.getControlHintHtml();
        this.updateControlHintBanner();
      }
      this.menu.hidden = true;
      this.overlay.hidden = true;
      this.pauseButton.hidden = false;
      this.updateHudConsumables();
      this.vibrate(18);
      this.container.focus({ preventScroll: true });
      this.draw();
      this.scheduleFrame();
    }
    async tryRevive() {
      if (this.reviveUsed || this.reviving || this.state !== "over" || !this.reviveMode) return;
      const mode = this.reviveMode;
      this.reviving = true;
      this.overlayRevive.disabled = true;
      this.overlayDouble.disabled = true;
      this.overlayStory.disabled = true;
      this.overlayNext.disabled = true;
      this.overlayAction.disabled = true;
      this.overlayMenu.disabled = true;
      let granted = false;
      if (mode === "ad") {
        granted = await this.vk.showRewarded();
      } else if (mode === "coins") {
        const cost = CONFIG.game.reviveCost;
        if (this.wallet >= cost) {
          this.spend(cost);
          this.saveProfile();
          this.updateChoices();
          granted = true;
        }
      }
      this.reviving = false;
      this.overlayMenu.disabled = false;
      if (this.state !== "over") return;
      if (!granted) {
        this.sound.playError();
        if (mode === "ad" && !this.vk.rewardReady) {
          if (this.wallet >= CONFIG.game.reviveCost) {
            this.reviveMode = "coins";
            this.overlayRevive.textContent = `Второй шанс (${CONFIG.game.reviveCost} ●)`;
          } else {
            this.reviveMode = null;
            this.overlayRevive.hidden = true;
          }
        }
        if (this.resultTime >= CONFIG.game.restartDelay) {
          this.overlayAction.disabled = false;
          if (!this.overlayNext.hidden) this.overlayNext.disabled = false;
          if (!this.overlayRevive.hidden) this.overlayRevive.disabled = false;
          if (!this.overlayDouble.hidden && !this.coinsDoubled) this.overlayDouble.disabled = false;
          if (this.overlayGhostShare && !this.overlayGhostShare.hidden) this.overlayGhostShare.disabled = false;
      if (!this.overlayStory.hidden) this.overlayStory.disabled = false;
        }
        return;
      }
      this.reviveUsed = true;
      this.reviveMode = null;
      this.sound.playPowerup("shield");
      this.world.clearAhead(this.distance, 32);
      const inErrorRun = this.level.mode === "error" || (this.portalActive && this.portalKind === "error");
      const inTunnelRun = this.level.mode === "tunnel" || (this.portalActive && this.portalKind === "tunnel");
      if (inErrorRun) this.errorGame.revive(CONFIG.powerups.reviveGrace);
      if (inTunnelRun) this.tunnelGame.revive(CONFIG.powerups.reviveGrace);
      if (this.activeTube) this.tube360.revive(CONFIG.powerups.reviveGrace);
      if (this.player.gridMode) {
        this.player.lane = 1;
        this.player.altLane = 1;
        this.player.x = laneToX(1);
        this.player.y = GRID3X3.levelsY[1];
      } else {
        this.player.y = 0;
      }
      this.player.vy = 0;
      this.player.state = PlayerState.RUN;
      this.player.surface = null;
      this.player.surfaceHeight = 0;
      this.player.lastSurfaceHeight = 0;
      this.player.jumping = false;
      this.player.flightRate = 1;
      this.player.trickTime = null;
      this.player.slideTimer = 0;
      this.player.slideOnLanding = false;
      this.player.slideBlend = 0;
      this.player.coyoteTimer = 0;
      this.player.jumpBufferTimer = 0;
      this.player.flipResidual = 0;
      this.player.hoverOffset = 0;
      this.player.hoverVelocity = 0;
      this.renderer.resetCamera();
      this.crashTime = 0;
      this.flash = 0;
      this.portalFlash = 0;
      this.shake = 0;
      this.shield = this.infiniteShield;
      this.invulnTimer = CONFIG.powerups.reviveGrace;
      this.overlay.hidden = true;
      this.pauseButton.hidden = false;
      this.container.focus({ preventScroll: true });
      this.addPopup("Второй шанс!", "#ffd15b");
      if (this.reducedMotion.matches) {
        this.state = "playing";
        if (inErrorRun) {
          this.errorGame.setActive(true);
          this.input.setErrorMode(true);
        } else if (inTunnelRun) {
          this.tunnelGame.setActive(true);
          this.input.setErrorMode(true);
        }
      } else {
        this.state = "resuming";
        this.errorGame.setActive(false);
        this.tunnelGame.setActive(false);
        this.input.setErrorMode(false);
        this.resumeTimer = 1.5;
        this.lastCountdownNum = 4;
      }
      this.draw();
      this.scheduleFrame();
    }
    async tryDoubleCoins() {
      if (this.coinsDoubled || this.reviving || this.state !== "over" || this.world.coins <= 0) return;
      if (!this.vk.ready || !this.vk.rewardReady) return;
      this.reviving = true;
      this.overlayDouble.disabled = true;
      this.overlayRevive.disabled = true;
      this.overlayStory.disabled = true;
      this.overlayNext.disabled = true;
      this.overlayAction.disabled = true;
      this.overlayMenu.disabled = true;
      const granted = await this.vk.showRewarded();
      this.reviving = false;
      this.overlayMenu.disabled = false;
      if (this.state !== "over") return;
      if (this.resultTime >= CONFIG.game.restartDelay) {
        this.overlayAction.disabled = false;
        if (!this.overlayNext.hidden) this.overlayNext.disabled = false;
        if (!this.overlayRevive.hidden) this.overlayRevive.disabled = false;
        if (this.overlayGhostShare && !this.overlayGhostShare.hidden) this.overlayGhostShare.disabled = false;
      if (!this.overlayStory.hidden) this.overlayStory.disabled = false;
      }
      if (!granted) {
        this.sound.playError();
        if (this.resultTime >= CONFIG.game.restartDelay) this.overlayDouble.disabled = false;
        return;
      }
      this.coinsDoubled = true;
      const bonusCoins = this.world.coins;
      this.runBonusCoins += bonusCoins;
      this.earn(bonusCoins);
      this.saveProfile();
      this.updateChoices();
      this.sound.playBuy();
      this.overlayDouble.hidden = true;
      const totalRunCoins = this.world.coins + this.runBonusCoins;
      this.overlayHint.textContent = this.overlayHint.textContent.replace(
        /Монеты: \+\d+ \(● \d+\)/,
        `Монеты: +${totalRunCoins} (● ${this.wallet})`
      );
    }
    nextLevel() {
      if (this.reviving) return;
      const nextLv = this.getNextCampaignLevel(this.level);
      if (!nextLv || !this.isLevelUnlocked(nextLv)) return;
      this.sound.playUi();
      this.level = nextLv;
      this.dayPhase = nextLv.startPhase ?? 0.45;
      this.renderer.setLevel(this.level);
      this.saveProfile();
      this.updateChoices();
      this.state = "over";
      this.start();
    }
    returnToMenu() {
      if (this.trialSkin) {
        this.trialSkin = null;
        this.renderer.setSkin(this.skin);
      }
      if (this.level.id === "daily") {
        this.level = LEVELS[0];
        this.renderer.setLevel(this.level);
      }
      this.state = "menu";
      this.portalActive = false;
      this.portalTimer = 0;
      this.portalDist = 0;
      this.portalExitDist = 0;
      this.portalFlash = 0;
      this.activeTube = null;
      this.hyperTargetDist = 0;
      this.input.setGridMode(false);
      this.input.setErrorMode(false);
      this.errorGame.setActive(false);
      this.tunnelGame.setActive(false);
      this.sound.updateEngine(false);
      this.sound.updateMusic(false);
      this.menu.hidden = false;
      this.overlay.hidden = true;
      this.pauseButton.hidden = true;
      this._hudConsKey = "";
      this.controlHintTimer = 0;
      if (this.hudControlHint) this.hudControlHint.hidden = true;
      if (this.hudConsumables) this.hudConsumables.hidden = true;
      this.distance = 0;
      this.demoTime = 0;
      this.flash = 0;
      this.syncMenuPreview(true);
      this.shake = 0;
      this.popups = [];
      this.updateChoices();
      this.showScreen("home", this.play);
      this.scheduleFrame();
    }
    get runDistance() {
      return this.level.goal ? Math.min(this.distance, this.level.goal) : this.distance;
    }
    get score() {
      const distMult = this.selectedPerk === "formula" ? 1.15 : 1;
      const trickMult = this.selectedPerk === "classic" ? 1.15 : 1;
      const nonErrorNearMisses = this.level.mode === "error"
        ? 0
        : Math.max(0, this.world.nearMisses - this.errorNearMisses);
      const nearMissPts = Math.round(nonErrorNearMisses * CONFIG.game.nearMissScore * trickMult);
      return (
        Math.floor(this.runDistance * distMult) +
        Math.floor(this.portalBonus) +
        this.world.coins * CONFIG.game.coinScore +
        Math.round(this.tricks * CONFIG.game.trickScore * trickMult) +
        nearMissPts
      );
    }
    get best() {
      return this.level.id === "endless" ? this.endlessBest : (this.records.get(this.level.id)?.score ?? 0);
    }
    get bestDist() {
      return this.level.id === "endless" ? this.endlessBestDist : (Number(this.records.get(this.level.id)?.dist) || 0);
    }
    beginWin() {
      this.state = "winning";
      this.winTime = 0;
      this.pauseButton.hidden = true;
      this.updateHudConsumables();
      this.sound.playWin();
      this.vibrate([22, 30, 28, 30, 50]);
      this.addPopup("Финиш!", "#78f5ff");
      if (this.reducedMotion.matches) this.finish(true);
    }
    finish(cleared) {
      if (cleared && this.state !== "winning") {
        this.sound.playWin();
        this.vibrate([22, 30, 28, 30, 50]);
      }
      this.errorGame.setActive(false);
      this.tunnelGame.setActive(false);
      this.input.setErrorMode(false);
      this.sound.updateEngine(false);
      this.sound.updateMusic(false);
      const earnedCoins = Math.max(0, this.world.coins - this.bankedRunCoins);
      if (earnedCoins > 0) {
        this.earn(earnedCoins);
        this.bankedRunCoins = this.world.coins;
      }
      const runDistNow = Math.floor(this.runDistance);
      const distDelta = Math.max(0, runDistNow - this.bankedRunDistance);
      this.addProgress("totalDistance", distDelta);
      this.bankedRunDistance = runDistNow;
      if (!this.runCounted) {
        this.runCounted = true;
        this.addProgress("totalRuns");
        this.updateMissionProgress("tot_runs", 1, true);
      }
      const score = this.score;
      const record = !this.trainingRun && score > this.best;
      if (record && this.vk.ready && !this.favPrompted) {
        this.favPrompted = true;
        this.vk.addToFavorites();
      }
      if (record && !this.recordBeaten) {
        this.recordBeaten = true;
        if (!cleared) this.vibrate([18, 30, 32]);
      }
      const runDist = Math.floor(this.runDistance);
      const prevStageCleared = this.level.stage ? this.isStageCleared(this.level.stage) : false;
      const prevPortals = this.getUnlockedPortals();
      const prevNextLv = this.getNextCampaignLevel(this.level);
      const prevNextUnlocked = prevNextLv ? this.isLevelUnlocked(prevNextLv) : false;
      let runStarBits = 0;
      let newStarBits = 0;
      if (this.level.stars) {
        const stunts = this.tricks + this.world.nearMisses;
        if (cleared) runStarBits |= 1;
        if (cleared && this.world.coins >= this.level.stars.coins) runStarBits |= 2;
        if (this.level.stars.score) {
          if (cleared && score >= this.level.stars.score) runStarBits |= 4;
        } else if (cleared && stunts >= this.level.stars.stunts) {
          runStarBits |= 4;
        }
      }
      if (!this.trainingRun) {
        if (this.level.id !== "endless") {
          const previous = this.records.get(this.level.id);
          const prevStars = Number(previous?.stars) || (previous?.cleared ? 1 : 0);
          newStarBits = runStarBits & ~prevStars;
          if (newStarBits && this.level.stars) {
            let starCoins = 0;
            for (let i = 0; i < 3; i++) {
              if (newStarBits & (1 << i)) starCoins += this.level.stars.rewards[i] || 0;
            }
            if (starCoins > 0) {
              this.earn(starCoins);
              this.runBonusCoins += starCoins;
            }
          }
          const mergedStars = prevStars | runStarBits;
          const bestD = Math.max(runDist, Number(previous?.dist) || 0);
          const bestCp = this.level.mode === "error"
            ? Math.max(this.errorGame.checkpoints, Number(previous?.checkpoints) || 0)
            : (Number(previous?.checkpoints) || 0);
          if (
            record ||
            bestD > (Number(previous?.dist) || 0) ||
            bestCp > (Number(previous?.checkpoints) || 0) ||
            mergedStars !== (Number(previous?.stars) || 0) ||
            (cleared && !previous?.cleared)
          ) {
            const nextRec = { score: Math.max(score, this.best), dist: bestD, cleared: cleared || !!previous?.cleared };
            if (this.level.mode === "error" || bestCp > 0) nextRec.checkpoints = bestCp;
            if (mergedStars > 0) nextRec.stars = mergedStars;
            this.records.set(this.level.id, nextRec);
          }
        } else {
          if (record) {
            this.endlessBest = score;
            write(CONFIG.game.storageKey, score);
          }
          if (runDist > this.endlessBestDist) {
            this.endlessBestDist = runDist;
          }
        }
      }
      this.saveProfile();
      this.lastCleared = cleared;
      this.state = "over";
      this.resultTime = 0;
      this.flash = 0;
      this.portalFlash = 0;
      this.shake = 0;
      let shouldShowInterstitial = false;
      if (!cleared) {
        this.crashCount++;
        shouldShowInterstitial = this.vk.ready && this.crashCount % 3 === 0;
      }
      const totalRunCoins = this.world.coins + this.runBonusCoins;
      const stats1 = [`Очки: ${score}`, `Монеты: +${totalRunCoins} (● ${this.wallet})`];
      if (this.level.goal) stats1.push(`${Math.floor(this.runDistance)} / ${this.level.goal} м`);
      else if (this.level.goalTargets) stats1.push(`Цели: ${Math.min(this.errorGame.checkpoints, this.level.goalTargets)} / ${this.level.goalTargets}`);
      const stats2 = [];
      if (this.tricks) stats2.push(`Кувырки: ${this.tricks}`);
      if (this.world.nearMisses) stats2.push(`Впритирку: ${this.world.nearMisses}`);
      const lines = [stats1.join(" · ")];
      if (stats2.length) lines.push(stats2.join(" · "));
      if (this.level.mode === "ghost" && cleared && this.ghostRecorder && this.ghostApi) {
        const opp = this.getSelectedGhost();
        this.lastRunGhost = this.ghostRecorder.finish({
          name: this.playerName,
          skinId: (this.trialSkin || this.skin).id,
          totalTime: this.runTime,
          distance: this.runDistance,
          player: this.player,
          seed: this.level.seed || this.ghostApi.GHOST_TRACK_SEED
        });
        this.saveGhostEntry(this.lastRunGhost, true);
        this.saveProfile();
        const myMs = this.lastRunGhost.timeMs;
        if (opp) {
          const deltaSec = (myMs - opp.timeMs) / 1000;
          const duelText = deltaSec <= 0
            ? `Дуэль с «${opp.name}»: ПОБЕДА! (${this.ghostApi.formatGhostTime(myMs)} vs ${this.ghostApi.formatGhostTime(opp.timeMs)})`
            : `Дуэль с «${opp.name}»: отставание +${deltaSec.toFixed(2)} с`;
          lines.push(duelText);
        } else {
          lines.push(`Время финиша: ${this.ghostApi.formatGhostTime(myMs)}`);
        }
      }
      lines.push(this.trainingRun ? "Тренировка (бесконечный щит) · рекорд не засчитан" : (record ? "Новый рекорд!" : `Рекорд: ${this.best}`));
      if (this.trialSkin) lines.push(`Тест-драйв «${this.trialSkin.name}» завершён`);
      // Прогресс всех 3 миссий выводится отдельным блоком под описанием результата
      if (cleared && !this.trainingRun) {
        if (!prevStageCleared && this.level.stage && this.isStageCleared(this.level.stage)) {
          const unlockMsgs = {
            classic: "🔓 Открыт Этап 2: Сетка 3×3!",
            grid3x3: "🔓 Открыт Портал 3×3 в Классике, Бесконечная Сетка 3×3 и Этап 3: Туннель 360°!",
            tunnel: "🔓 Открыт Портал 360° в Классике, Бесконечный Туннель 360° и Этап 4: ERROR!",
            error: "🔓 Открыт Портал ERROR в Классике, Бесконечный ERROR и «Охота на призрака»!"
          };
          if (unlockMsgs[this.level.stage]) lines.push(unlockMsgs[this.level.stage]);
        } else if (prevNextLv && !prevNextUnlocked && this.isLevelUnlocked(prevNextLv)) {
          lines.push(`🔓 Открыта трасса: ${prevNextLv.name}!`);
        }
      }
      if (cleared && !this.trainingRun && this.level.stage === "classic") {
        const newPortals = this.getUnlockedPortals().filter((p) => !prevPortals.includes(p));
        for (const p of newPortals) lines.push(`🌀 В Классике появился портал: ${this.getPortalStageName(p)}!`);
      }
      const nextLv = this.getNextCampaignLevel(this.level);
      const hasNext = cleared && Boolean(this.level.goal || this.level.goalTargets) && Boolean(nextLv && this.isLevelUnlocked(nextLv));
      const adRevive = this.vk.ready && this.vk.rewardReady;
      const coinRevive = this.wallet >= CONFIG.game.reviveCost;
      this.reviveMode = !cleared && !this.reviveUsed
        ? (adRevive ? "ad" : coinRevive ? "coins" : null)
        : null;
      const reviveLabel = this.reviveMode === "ad"
        ? "Второй шанс (Реклама)"
        : this.reviveMode === "coins"
          ? `Второй шанс (${CONFIG.game.reviveCost} ●)`
          : "";
      const doubleLabel = this.vk.ready && this.vk.rewardReady && !this.coinsDoubled && this.world.coins > 0
        ? `×2 монеты (+${this.world.coins} ● за рекламу)`
        : "";
      this.showOverlay(
        cleared ? "Уровень пройден" : "Крушение",
        lines.join("\n"),
        "Играть снова",
        hasNext,
        reviveLabel,
        doubleLabel
      );
      this.overlayAction.disabled = true;
      this.overlayNext.disabled = true;
      this.overlayRevive.disabled = true;
      this.overlayDouble.disabled = true;
      if (this.level.stars) this.renderOverlayStars(this.level, runStarBits, newStarBits);
      this.renderOverlayMissions();
      if (this.overlayGhostShare) {
        this.overlayGhostShare.hidden = !(this.level.mode === "ghost" && cleared && this.lastRunGhost);
        this.overlayGhostShare.textContent = "Бросить вызов (ссылка)";
        this.overlayGhostShare.disabled = true;
      }
      this.overlayStory.hidden = !(record && this.startBest > 0);
      this.overlayStory.disabled = true;
      if (shouldShowInterstitial) {
        this.showEndInterstitial();
      } else {
        this.overlayMenu.focus({ preventScroll: true });
        this.vk.refreshAds();
      }
      this.scheduleFrame();
    }
    async showEndInterstitial() {
      if (this.reviving) return;
      this.reviving = true;
      this.overlayMenu.disabled = true;
      try {
        await this.vk.showInterstitial();
      } finally {
        this.reviving = false;
        this.overlayMenu.disabled = false;
        if (this.state === "over") {
          this.vk.refreshAds();
          if (this.resultTime >= CONFIG.game.restartDelay) {
            this.unlockOverActions();
          } else {
            this.overlayMenu.focus({ preventScroll: true });
            this.scheduleFrame();
          }
        }
      }
    }
    unlockOverActions() {
      this.overlayAction.disabled = false;
      if (!this.overlayNext.hidden) this.overlayNext.disabled = false;
      if (!this.overlayRevive.hidden) this.overlayRevive.disabled = false;
      if (!this.overlayDouble.hidden && !this.coinsDoubled) this.overlayDouble.disabled = false;
      if (this.overlayGhostShare && !this.overlayGhostShare.hidden) this.overlayGhostShare.disabled = false;
      if (!this.overlayStory.hidden) this.overlayStory.disabled = false;
      const focusTarget = !this.overlayNext.hidden
        ? this.overlayNext
        : this.overlayAction;
      focusTarget.focus({ preventScroll: true });
    }
    beginCrash() {
      this.errorGame.setActive(false);
      this.tunnelGame.setActive(false);
      this.input.setErrorMode(false);
      this.state = "crashing";
      this.crashTime = 0;
      this.pauseButton.hidden = true;
      this.updateHudConsumables();
      this.sound.playCrash();
      this.vibrate([35, 25, 60]);
      this.flash = this.reducedMotion.matches ? 0 : 0.08;
      this.shake = this.reducedMotion.matches ? 0 : 0.4;
    }
    pause(focus = false) {
      if (this.state !== "playing" && this.state !== "resuming") return;
      this.errorGame.setActive(false);
      this.tunnelGame.setActive(false);
      this.input.setErrorMode(false);
      this.state = "paused";
      this.sound.updateEngine(false);
      this.sound.updateMusic(false);
      this.cancelFrame();
      const hint = this.touchControls.matches ? "Нажмите кнопку, чтобы продолжить заезд" : "Пробел или кнопка продолжат заезд";
      this.showOverlay("Пауза", hint, "Продолжить");
      if (focus) this.overlayAction.focus({ preventScroll: true });
      this.scheduleFrame();
    }
    resume() {
      if (document.hidden) return;
      this.resetPauseConfirm();
      this.sound.unlock();
      this.overlay.hidden = true;
      this.pauseButton.hidden = false;
      this.container.focus({ preventScroll: true });
      const inErrorRun = this.level.mode === "error" || (this.portalActive && this.portalKind === "error");
      const inTunnelRun = this.level.mode === "tunnel" || (this.portalActive && this.portalKind === "tunnel");
      if (this.reducedMotion.matches) {
        this.state = "playing";
        if (inErrorRun) {
          this.errorGame.setActive(true);
          this.input.setErrorMode(true);
        } else if (inTunnelRun) {
          this.tunnelGame.setActive(true);
          this.input.setErrorMode(true);
        }
      } else {
        this.state = "resuming";
        this.errorGame.setActive(false);
        this.tunnelGame.setActive(false);
        this.input.setErrorMode(false);
        this.resumeTimer = 1.5;
        this.lastCountdownNum = 4;
      }
      this.draw();
      this.scheduleFrame();
    }
    showOverlay(title, hint, label, showNext = false, reviveLabel = "", doubleLabel = "") {
      this.resetPauseConfirm();
      this.pauseButton.hidden = true;
      this.overlayTitle.textContent = title;
      this.overlayHint.textContent = hint;
      this.overlayAction.textContent = label;
      this.overlayAction.disabled = false;
      this.overlayMenu.hidden = this.state === "menu";
      this.overlayMenu.disabled = false;
      this.overlayNext.hidden = !showNext;
      this.overlayNext.disabled = false;
      this.overlayRevive.hidden = !reviveLabel;
      this.overlayRevive.disabled = false;
      if (reviveLabel) this.overlayRevive.textContent = reviveLabel;
      this.overlayDouble.hidden = !doubleLabel;
      if (this.overlayGhostShare) this.overlayGhostShare.hidden = true;
      if (this.overlayStory) this.overlayStory.hidden = true;
      this.overlayMenu.textContent = "Главное меню";
      if (this.overlayStars) this.overlayStars.hidden = true;
      if (this.overlayMissions) this.overlayMissions.hidden = true;
      if (this.overlayRestart) {
        this.overlayRestart.hidden = this.state !== "paused";
        this.overlayRestart.disabled = false;
      }
      if (this.overlayAudio) this.overlayAudio.hidden = this.state !== "paused";
      this.updatePauseControlsUI();
      this._hudConsKey = "";
      if (this.hudControlHint) this.hudControlHint.hidden = true;
      if (this.hudConsumables) this.hudConsumables.hidden = true;
      this.overlayDouble.disabled = false;
      if (doubleLabel) this.overlayDouble.textContent = doubleLabel;
      this.overlayAction.classList.toggle("button--primary", !showNext);
      this.overlay.hidden = false;
    }
    isFrameIdle() {
      return this.state === "paused"
        || (this.state === "over" && this.resultTime >= CONFIG.game.restartDelay)
        || (this.state === "menu" && (this.reducedMotion.matches
          || (this.screen !== "home" && this.screen !== "skins" && this.screen !== "effects")));
    }
    scheduleFrame() {
      if (this.frame !== null || document.hidden) return;
      if (this.isFrameIdle() && !this.input.hasGamepad) return;
      this.frame = requestAnimationFrame(this.loop);
    }
    cancelFrame() {
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      this.frame = null;
      this.lastTimestamp = null;
      this.nextDrawAt = null;
      this.nextUpdateAt = null;
      PerfGov.reset();
    }
    loop(timestamp) {
      this.frame = null;
      this.input.pollGamepad();

      // В статичных меню нужен только опрос геймпада. Интерфейс обновляется по событиям.
      if (this.state !== "playing") PerfGov.reset();
      if (this.isFrameIdle()) {
        this.lastTimestamp = null;
        this.nextDrawAt = null;
        this.nextUpdateAt = null;
        this.scheduleFrame();
        return;
      }

      const previousState = this.state;
      const updateInterval = 1000 / 60;
      // Отдельные расписания симуляции и кадров сохраняют ровный ритм и на 90/144 Гц.
      if (this.lastTimestamp === null || this.nextUpdateAt === null || true) {
        const dt = Math.max(0, Math.min((timestamp - (this.lastTimestamp ?? timestamp)) / 1e3, CONFIG.loop.maxDt));
        const deadline = this.lastTimestamp === null ? timestamp : (this.nextUpdateAt ?? timestamp);
        this.lastTimestamp = timestamp;
        this.nextUpdateAt = Math.max(deadline + updateInterval, timestamp + 1);
        this.update(dt);
      }

      if (true) {
        if (this.state === "playing") PerfGov.tick(timestamp);
        const interval = 0;
        const deadline = this.nextDrawAt ?? timestamp;
        this.nextDrawAt = deadline + interval > timestamp + 1 ? deadline + interval : timestamp + interval;
        this.draw();
      }
      this.scheduleFrame();
      if (this.frame === null) {
        this.lastTimestamp = null;
        this.nextDrawAt = null;
      }
    }
    update(dt) {
      if (this.state === "playing") {
        if (this.hitstopTimer > 0) {
          this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
          this.clock += dt;
          this.effects.expire(this.clock);
          while (this.popups.length && this.clock - this.popups[0].time > 0.95) this.popups.shift();
          return;
        }
        if (this.controlHintTimer > 0) {
          this.controlHintTimer = Math.max(0, this.controlHintTimer - dt);
          this.updateControlHintBanner();
        }
        const steps = Math.max(1, Math.ceil(dt * 60 - 1e-9));
        for (let i = 0; i < steps && this.state === "playing"; i++) this.updateRun(dt / steps);
        const active = this.state === "playing";
        const isTunnel = this.level.mode === "tunnel" || (this.portalActive && this.portalKind === "tunnel");
        this.sound.updateEngine(
          active,
          this.speed,
          isTunnel ? true : this.activeTube ? this.tube360.player.isAirborne : this.player.isAirborne,
          isTunnel ? false : this.activeTube ? this.tube360.player.sliding : this.player.state === PlayerState.SLIDE
        );
        this.sound.updateMusic(active, this.speed, this.level.music);
        return;
      }
      if (this.state === "resuming") {
        this.resumeTimer -= dt;
        const num = Math.ceil(this.resumeTimer * 2);
        if (num > 0 && num < this.lastCountdownNum) {
          this.lastCountdownNum = num;
          this.sound.playCountdown(false);
        }
        if (this.resumeTimer <= 0) {
          this.resumeTimer = 0;
          this.state = "playing";
          if (this.level.mode === "error" || (this.portalActive && this.portalKind === "error")) {
            this.errorGame.setActive(true);
            this.input.setErrorMode(true);
          } else if (this.level.mode === "tunnel" || (this.portalActive && this.portalKind === "tunnel")) {
            this.tunnelGame.setActive(true);
            this.input.setErrorMode(true);
          }
          this.sound.playCountdown(true);
        }
        return;
      }
      this.clock += dt;
      if (this.state === "menu") {
        this.demoTime += dt;
        if (this.screen !== "home") return;
        const mode = this.level?.mode || "classic";
        this.syncMenuPreview(false);
        if (mode === "tunnel") {
          this.tunnelGame.updateMenuDemo(dt);
        } else if (mode === "error") {
          this.errorGame.updateMenuDemo(dt);
        } else {
          const demoSpeed = Math.max(13, this.level?.speed || 13);
          this.menuDistance += demoSpeed * dt;
          this.distance = this.menuDistance;
          const w = this.menuWorld;
          w.advanceOncoming(dt);
          while (w.nextRow < this.menuDistance + CONFIG.camera.farZ) {
            if (mode === "grid3x3") w.spawnGridWave(demoSpeed);
            else w.spawnRow(demoSpeed, this.menuDistance, true, false);
          }
          const minD = this.menuDistance + CONFIG.camera.nearZ - CONFIG.camera.playerZ - 2;
          let active = 0;
          for (let i = 0; i < w.items.length; i++) {
            const it = w.items[i];
            if (!it.taken && (it.end ?? it.d) > minD) w.items[active++] = it;
          }
          w.items.length = active;
          if (this.level.id === "endless") this.dayPhase = (this.dayPhase + dt / CONFIG.dayCycle.menuDuration) % 1;
          else this.dayPhase = this.level.startPhase ?? 0.5;
        }
        return;
      }
      if (this.state === "winning") {
        this.winTime += dt;
        const slowFactor = Math.max(0.28, 1 - this.winTime / CONFIG.game.winDuration * 0.72);
        this.distance += this.speed * slowFactor * dt;
        this.effects.expire(this.clock);
        this.effects.sample(this.player, this.distance, this.clock);
        while (this.popups.length && this.clock - this.popups[0].time > 0.95) this.popups.shift();
        if (this.winTime >= CONFIG.game.winDuration) this.finish(true);
        return;
      }
      if (this.state === "crashing") {
        this.crashTime += dt;
        this.effects.expire(this.clock);
        this.flash = Math.max(0, this.flash - dt * 0.35);
        this.shake = Math.max(0, this.shake - dt * 1.4);
        if (this.crashTime >= CONFIG.game.crashDuration) this.finish(false);
        return;
      }
      if (this.state === "over") {
        this.resultTime += dt;
        if (this.resultTime >= CONFIG.game.restartDelay && !this.reviving && this.overlayAction.disabled) {
          this.unlockOverActions();
        }
      }
    }
    updateRun(dt) {
      const inTunnelPortal = this.portalActive && this.portalKind === "tunnel";
      if (this.level.mode === "tunnel" || inTunnelPortal) {
        this.clock += dt;
        this.runTime += dt;
        if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
        if (this.nitroTimer > 0) this.nitroTimer = Math.max(0, this.nitroTimer - dt);
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
        if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.6);
        if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 0.8);
        if (this.portalFlash > 0) this.portalFlash = Math.max(0, this.portalFlash - dt * 1.15);

        const capSpeed = Number.isFinite(this.level.topSpeed) ? this.level.topSpeed : CONFIG.speed.maxSpeed;
        const rawSpeed = this.level.speed + this.level.acceleration * this.runTime / CONFIG.speed.difficultyTimeScale;
        const softSpeed = rawSpeed > CONFIG.speed.softCap
          ? CONFIG.speed.softCap + (rawSpeed - CONFIG.speed.softCap) * CONFIG.speed.softCapScale
          : rawSpeed;
        const baseSpeed = Math.min(capSpeed, softSpeed);

        const res = this.tunnelGame.update(dt, {
          baseSpeed,
          shield: this.shield,
          magnetActive: this.magnetTimer > 0,
          nitroActive: this.nitroTimer > 0,
          invulnActive: this.invulnTimer > 0,
          microMagnet: this.selectedPerk === "catamaran"
        });
        this.speed = res.speed;
        this.distance += res.distanceDelta;
        if (inTunnelPortal && res.distanceDelta > 0) {
          this.portalBonus += res.distanceDelta;
        }
        if (res.cleanPass && !res.crashed) {
          this.tricks++;
          this.sound.playTrick();
          this.vibrate(15);
          this.updateMissionProgress("run_tricks", this.tricks, false);
          this.updateMissionProgress("tot_tricks", 1, true);
          this.tunnelGame.addPopup(`Чистый пролёт +${CONFIG.game.trickScore}`, (this.trialSkin || this.skin).light);
        }
        if (res.coinsCollected > 0) {
          this.world.coins += res.coinsCollected;
          this.sound.playCoin();
          this.updateMissionProgress("run_coins", this.world.coins, false);
          this.updateMissionProgress("tot_coins", res.coinsCollected, true);
        }
        if (res.nearMiss) {
          this.world.nearMisses++;
          this.sound.playNearMiss();
          this.vibrate(10);
          this.updateMissionProgress("run_nearmiss", this.world.nearMisses, false);
          this.updateMissionProgress("tot_nearmiss", 1, true);
        }
        if (res.pickedPowerup) this.activatePowerup(res.pickedPowerup);
        if (res.shieldSaved) {
          if (!this.infiniteShield) this.shield = false;
          this.invulnTimer = this.getUpgradeValue("shield");
          this.sound.playShieldBreak();
          this.vibrate(25);
          this.shake = this.reducedMotion.matches ? 0 : 0.28;
        } else if (res.smashed) {
          this.sound.playShieldBreak();
          this.vibrate(16);
          this.shake = Math.max(this.shake, this.reducedMotion.matches ? 0 : 0.18);
        }
        this.updateHudConsumables();
        if (!res.crashed && res.distanceDelta > 0) {
          this.updateMissionProgress("run_dist", this.distance, false);
          this.updateMissionProgress("tot_dist", res.distanceDelta, true);
        }
        if (!res.crashed && !this.recordBeaten && this.startBest > 0 && this.score > this.startBest) {
          this.recordBeaten = true;
          this.sound.playPowerup("nitro");
          this.vibrate([18, 30, 32]);
          this.tunnelGame.addPopup("НОВЫЙ РЕКОРД!", "#ffd15b");
        }
        if (!inTunnelPortal && res.goalCompleted && !res.crashed) {
          this.finish(true);
          return;
        }
        if (inTunnelPortal && res.portalCompleted && !res.crashed) {
          this.portalActive = false;
          this.portalTimer = 0;
          this.portalExitDist = 0;
          const nextP = this.nextPortalKind("tunnel");
          this.portalDist = nextP ? this.distance + 1200 : 0;
          this.portalKind = nextP || "grid3x3";
          this.portalLane = Math.floor(Math.random() * CONFIG.track.laneCount);
          this.portalFlash = 1.35;
          this.portalBonus += 300;
          this.world.coins += 10;
          this.updateMissionProgress("run_coins", this.world.coins, false);
          this.updateMissionProgress("tot_coins", 10, true);
          this.tunnelGame.setActive(false);
          this.input.setErrorMode(false);
          this.world.mode = "classic";
          const accRate = this.level.acceleration / CONFIG.speed.difficultyTimeScale;
          const exitFlightSec = 3.2;
          const safeExitDist = Math.max(48, this.speed * exitFlightSec + 0.5 * accRate * exitFlightSec * exitFlightSec);
          this.world.clearAllAhead(this.distance, safeExitDist);
          this.player.gridMode = false;
          this.player.lane = 1;
          this.player.x = laneToX(1);
          this.player.y = 0;
          this.player.vy = 0;
          this.player.state = PlayerState.RUN;
          this.player.surface = null;
          this.player.surfaceHeight = 0;
          this.player.lastSurfaceHeight = 0;
          this.player.jumping = false;
          this.player.flightRate = 1;
          this.player.trickTime = null;
          this.player.slideTimer = 0;
          this.player.slideOnLanding = false;
          this.player.slideBlend = 0;
          this.player.coyoteTimer = 0;
          this.player.jumpBufferTimer = 0;
          this.player.flipResidual = 0;
          this.player.hoverOffset = 0;
          this.player.hoverVelocity = 0;
          this.renderer.resetCamera();
          this.invulnTimer = Math.max(this.invulnTimer, 1.5);
          this.sound.playWin();
          this.vibrate([18, 25, 35]);
          this.addPopup("ПОРТАЛ 360° ПРОЙДЕН! +300 · +10 ●", "#ffd86b");
          return;
        }
        if (res.crashed) this.beginCrash();
        return;
      }
      if (this.activeTube) {
        this.clock += dt;
        this.runTime += dt;
        if (this.level.id === "endless" || this.level.id === "daily") {
          this.dayPhase = (this.dayPhase + dt / CONFIG.dayCycle.runDuration) % 1;
        }
        if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
        if (this.nitroTimer > 0) this.nitroTimer = Math.max(0, this.nitroTimer - dt);
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
        if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.6);
        if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 0.8);

        const capSpeed = Number.isFinite(this.level.topSpeed) ? this.level.topSpeed : CONFIG.speed.maxSpeed;
        const rawSpeed = this.level.speed + this.level.acceleration * this.runTime / CONFIG.speed.difficultyTimeScale;
        const softSpeed = rawSpeed > CONFIG.speed.softCap
          ? CONFIG.speed.softCap + (rawSpeed - CONFIG.speed.softCap) * CONFIG.speed.softCapScale
          : rawSpeed;
        const baseSpeed = Math.min(capSpeed, softSpeed);

        const res = this.tube360.update(dt, {
          baseSpeed: baseSpeed * 0.8,
          shield: this.shield,
          magnetActive: this.magnetTimer > 0,
          nitroActive: this.nitroTimer > 0,
          invulnActive: this.invulnTimer > 0,
          microMagnet: this.selectedPerk === "catamaran"
        });
        this.speed = res.speed;
        this.distance += res.distanceDelta;
        if (res.landed) {
          this.sound.playLand(res.landImpact);
          if (res.landImpact > 0.65) this.vibrate(12);
          if (res.landedTrick && !res.crashed) {
            this.tricks++;
            this.vibrate(15);
            this.updateMissionProgress("run_tricks", this.tricks, false);
            this.updateMissionProgress("tot_tricks", 1, true);
            this.tube360.addPopup(`Кувырок +${CONFIG.game.trickScore}`, (this.trialSkin || this.skin).light);
          }
        }
        if (res.coinsCollected > 0) {
          this.world.coins += res.coinsCollected;
          this.sound.playCoin();
          this.updateMissionProgress("run_coins", this.world.coins, false);
          this.updateMissionProgress("tot_coins", res.coinsCollected, true);
        }
        if (res.nearMiss) {
          this.world.nearMisses++;
          this.sound.playNearMiss();
          this.vibrate(10);
          this.updateMissionProgress("run_nearmiss", this.world.nearMisses, false);
          this.updateMissionProgress("tot_nearmiss", 1, true);
        }
        if (res.pickedPowerup) this.activatePowerup(res.pickedPowerup);
        if (res.shieldSaved) {
          if (!this.infiniteShield) this.shield = false;
          this.invulnTimer = this.getUpgradeValue("shield");
          this.sound.playShieldBreak();
          this.vibrate(25);
          this.shake = this.reducedMotion.matches ? 0 : 0.28;
        } else if (res.smashed) {
          this.sound.playShieldBreak();
          this.vibrate(16);
          this.shake = Math.max(this.shake, this.reducedMotion.matches ? 0 : 0.18);
        }
        this.updateHudConsumables();
        if (!res.crashed && res.distanceDelta > 0) {
          this.updateMissionProgress("run_dist", this.distance, false);
          this.updateMissionProgress("tot_dist", res.distanceDelta, true);
        }
        if (!res.crashed && !this.recordBeaten && this.startBest > 0 && this.score > this.startBest) {
          this.recordBeaten = true;
          this.sound.playPowerup("nitro");
          this.vibrate([18, 30, 32]);
          this.tube360.addPopup("НОВЫЙ РЕКОРД!", "#ffd15b");
        }
        if (res.completed && !res.crashed) {
          this.activeTube.completed = true;
          this.activeTube = null;
          const exitLane = this.tube360.player.lane === 1 ? 0 : this.tube360.player.lane === 9 ? 2 : 1;
          this.player.lane = exitLane;
          this.player.x = laneToX(exitLane);
          this.player.y = 0;
          this.player.vy = 0;
          this.player.state = PlayerState.RUN;
          this.player.surface = null;
          this.player.surfaceHeight = 0;
          this.player.lastSurfaceHeight = 0;
          this.player.jumping = false;
          this.player.flightRate = 1;
          this.player.trickTime = null;
          this.player.slideTimer = 0;
          this.player.slideOnLanding = false;
          this.player.slideBlend = 0;
          this.player.coyoteTimer = 0;
          this.player.jumpBufferTimer = 0;
          this.player.flipResidual = 0;
          this.player.hoverOffset = 0;
          this.player.hoverVelocity = 0;
          this.renderer.resetCamera();
          return;
        }
        if (res.crashed) this.beginCrash();
        return;
      }
      const inErrorPortal = this.portalActive && this.portalKind === "error";
      if (this.level.mode === "error" || inErrorPortal) {
        this.clock += dt;
        this.runTime += dt;
        if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
        if (this.nitroTimer > 0) this.nitroTimer = Math.max(0, this.nitroTimer - dt);
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
        if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.6);
        if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 0.8);
        if (this.portalFlash > 0) this.portalFlash = Math.max(0, this.portalFlash - dt * 1.15);

        const res = this.errorGame.update(dt, {
          shield: this.shield,
          magnetActive: this.magnetTimer > 0,
          nitroActive: this.nitroTimer > 0,
          invulnActive: this.invulnTimer > 0,
          microMagnet: this.selectedPerk === "catamaran"
        });

        this.speed = res.speed;
        this.distance += res.distanceDelta;
        if (inErrorPortal && res.distanceDelta > 0) {
          this.portalBonus += res.distanceDelta;
        }
        if (res.extraScoreDelta > 0) {
          this.portalBonus += res.extraScoreDelta;
        }
        if (res.wallBumped) {
          this.sound.playLane(this.errorGame.steerDir >= 0 ? 1 : -1);
          this.vibrate(8);
        }
        if (res.coinsCollected > 0) {
          this.world.coins += res.coinsCollected;
          this.sound.playCoin();
          this.updateMissionProgress("run_coins", this.world.coins, false);
          this.updateMissionProgress("tot_coins", res.coinsCollected, true);
        }
        if (res.nearMiss) {
          this.portalBonus += res.nearMissScore || 0;
          this.world.nearMisses++;
          this.errorNearMisses++;
          this.sound.playNearMiss();
          this.vibrate(10);
          this.updateMissionProgress("run_nearmiss", this.world.nearMisses, false);
          this.updateMissionProgress("tot_nearmiss", 1, true);
        }
        if (res.targetReached) {
          this.portalBonus += res.targetScore;
          this.world.coins += res.targetCoins;
          this.sound.playWin();
          this.vibrate([16, 22, 28]);
          if (res.targetCoins > 0) {
            this.updateMissionProgress("run_coins", this.world.coins, false);
            this.updateMissionProgress("tot_coins", res.targetCoins, true);
          }
        }
        if (res.bonusScore > 0) {
          this.portalBonus += res.bonusScore;
        }
        if (res.bonusCoins > 0) {
          this.world.coins += res.bonusCoins;
          this.sound.playCoin();
          this.updateMissionProgress("run_coins", this.world.coins, false);
          this.updateMissionProgress("tot_coins", res.bonusCoins, true);
        }
        if (res.overflowStarted) {
          this.sound.playPowerup("nitro");
          this.vibrate([14, 18, 26]);
        }
        if (res.stormTriggered) {
          this.sound.playError();
          this.vibrate([24, 30, 24]);
        }
        if (res.droneDestroyed) {
          this.sound.playPowerup("shield");
          this.vibrate([18, 25, 35]);
        }
        if (res.pickedPowerup) this.activatePowerup(res.pickedPowerup);
        if (res.shieldSaved) {
          if (!this.infiniteShield) this.shield = false;
          this.invulnTimer = this.getUpgradeValue("shield");
          this.sound.playShieldBreak();
          this.vibrate(25);
          this.shake = this.reducedMotion.matches ? 0 : 0.28;
        } else if (res.smashed) {
          this.sound.playShieldBreak();
          this.vibrate(16);
          this.shake = Math.max(this.shake, this.reducedMotion.matches ? 0 : 0.18);
        }
        this.updateHudConsumables();
        if (!res.crashed && res.distanceDelta > 0) {
          this.updateMissionProgress("run_dist", this.distance, false);
          this.updateMissionProgress("tot_dist", res.distanceDelta, true);
        }
        if (!res.crashed && !this.recordBeaten && this.startBest > 0 && this.score > this.startBest) {
          this.recordBeaten = true;
          this.sound.playPowerup("nitro");
          this.vibrate([18, 30, 32]);
          this.errorGame.addPopup("НОВЫЙ РЕКОРД!", "#ffd15b", this.errorGame.player.x, this.errorGame.player.y - 36);
        }
        if (!inErrorPortal && res.goalCompleted && !res.crashed) {
          this.finish(true);
          return;
        }
        if (inErrorPortal && res.portalCompleted && !res.crashed) {
          this.portalActive = false;
          this.portalTimer = 0;
          this.portalExitDist = 0;
          const nextP = this.nextPortalKind("error");
          this.portalDist = nextP ? this.distance + 1200 : 0;
          this.portalKind = nextP || "grid3x3";
          this.portalLane = Math.floor(Math.random() * CONFIG.track.laneCount);

          this.portalFlash = 1.35;
          this.portalBonus += 300;
          this.world.coins += 10;
          this.updateMissionProgress("run_coins", this.world.coins, false);
          this.updateMissionProgress("tot_coins", 10, true);
          this.errorGame.setActive(false);
          this.input.setErrorMode(false);
          this.world.mode = "classic";
          const accRate = this.level.acceleration / CONFIG.speed.difficultyTimeScale;
          const exitFlightSec = 3.2;
          const safeExitDist = Math.max(48, this.speed * exitFlightSec + 0.5 * accRate * exitFlightSec * exitFlightSec);
          this.world.clearAllAhead(this.distance, safeExitDist);
          this.player.gridMode = false;
          this.player.lane = 1;
          this.player.x = laneToX(1);
          this.player.y = 0;
          this.player.vy = 0;
          this.player.state = PlayerState.RUN;
          this.player.surface = null;
          this.player.surfaceHeight = 0;
          this.player.lastSurfaceHeight = 0;
          this.player.jumping = false;
          this.player.flightRate = 1;
          this.player.trickTime = null;
          this.player.slideTimer = 0;
          this.player.slideOnLanding = false;
          this.player.slideBlend = 0;
          this.player.coyoteTimer = 0;
          this.player.jumpBufferTimer = 0;
          this.player.flipResidual = 0;
          this.player.hoverOffset = 0;
          this.player.hoverVelocity = 0;
          this.renderer.resetCamera();
          this.invulnTimer = Math.max(this.invulnTimer, 1.5);
          this.sound.playWin();
          this.vibrate([18, 25, 35]);
          this.addPopup("ПОРТАЛ ERROR ПРОЙДЕН! +300 · +10 ●", "#ffd86b");
          return;
        }
        if (res.crashed) this.beginCrash();
        return;
      }
      this.clock += dt;
      this.runTime += dt;
      if (this.level.id === "endless" || this.level.id === "daily") {
        // Полный цикл день -> закат -> ночь -> рассвет -> день за 2 минуты (120 с), отвязан от очков
        this.dayPhase = (this.dayPhase + dt / CONFIG.dayCycle.runDuration) % 1;
      }
      if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
      if (this.nitroTimer > 0) this.nitroTimer = Math.max(0, this.nitroTimer - dt);
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.6);
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 0.8);
      if (this.portalFlash > 0) this.portalFlash = Math.max(0, this.portalFlash - dt * 1.15);
      if (this.speedFlash > 0) this.speedFlash = Math.max(0, this.speedFlash - dt * 1.35);

      const capSpeed = this.level.topSpeed ?? CONFIG.speed.maxSpeed;
      const rawSpeed = this.level.speed + this.level.acceleration * this.runTime / CONFIG.speed.difficultyTimeScale;
      const softSpeed = rawSpeed > CONFIG.speed.softCap
        ? CONFIG.speed.softCap + (rawSpeed - CONFIG.speed.softCap) * CONFIG.speed.softCapScale
        : rawSpeed;
      const baseSpeed = Math.min(capSpeed, softSpeed) * (this.ftueActive ? 0.85 : 1);
      const hyperActive = this.hyperTargetDist > this.distance;
      this.speed = hyperActive ? Math.max(85, baseSpeed * 3.2) : (baseSpeed + (this.nitroTimer > 0 ? CONFIG.powerups.nitroSpeedBonus : 0));
      if (!hyperActive && !this.ftueActive) {
        const tiers = [
          [25, "СКОРОСТЬ 25 · УСКОРЕНИЕ!", "#78f5ff"],
          [40, "СКОРОСТЬ 40 · ГИПЕР!", "#ff5fd2"],
          [50, "СКОРОСТЬ 50+ · МАКСИМУМ!", "#ffd15b"]
        ];
        if (this.speedTier < tiers.length && baseSpeed >= tiers[this.speedTier][0]) {
          const [, label, col] = tiers[this.speedTier];
          this.speedTier++;
          this.speedFlash = 1.0;
          this.speedFlashColor = col;
          this.sound.playCountdown(true);
          this.vibrate([12, 18, 22]);
          this.addPopup(label, col, "speed-tier");
        }
      }
      const previous = this.distance;
      this.distance += this.speed * dt;
      if (this.level.goal) this.distance = Math.min(this.distance, this.level.goal);
      if (this.level.mode === "ghost" && this.ghostRecorder) {
        this.ghostRecorder.sample(this.runTime, this.distance, this.player, this.nitroTimer > 0);
      }
      if (hyperActive && this.distance >= this.hyperTargetDist) {
        this.hyperTargetDist = 0;
        if (this.portalDist > 0 && this.portalDist < this.distance + 400) {
          this.portalDist = this.distance + 400;
          this.portalLane = Math.floor(Math.random() * CONFIG.track.laneCount);
        }

        this.world.clearAhead(this.distance, 30);
        this.invulnTimer = Math.max(this.invulnTimer, 1.5);
        this.addPopup("Рывок завершён!", "#ffd15b");
      }
      const deltaDist = Math.max(0, this.distance - previous);
      if (this.portalActive) this.portalBonus += deltaDist;
      const coinsBefore = this.world.coins;
      this.world.movePlayer(this.player, dt, this.distance, previous);
      this.renderer.updateCamera(this.player, dt, this.level?.mode === "grid3x3" || this.portalActive);
      const invulnActive = hyperActive || this.nitroTimer > 0 || this.invulnTimer > 0;
      const microMagnet = this.selectedPerk === "catamaran";
      const allowOncoming = !hyperActive && this.nitroTimer <= 0;
      this.world.portalDist = this.portalDist;
      const allowTube = this.level.id === "endless" && this.isStageCleared("tunnel");
      let { crashed, nearMiss, pickedPowerup, shieldSaved, smashed } = this.world.update(
        this.distance, previous, this.speed, this.player, dt, this.magnetTimer > 0, invulnActive, this.shield, microMagnet, allowOncoming, allowTube
      );
      if (crashed && this.ftueActive) {
        crashed = false;
        this.world.clearAhead(this.distance, 10);
        this.invulnTimer = 0.8;
        this.sound.playShieldBreak();
        this.shake = this.reducedMotion.matches ? 0 : 0.2;
        this.addPopup("Попробуй ещё раз!", "#ffd15b");
      }
      if (this.ftueActive && this.distance >= 152) {
        this.ftueActive = false;
        this.tutorialSeen = true;
        this.earn(50);
        this.runBonusCoins += 50;
        this.sound.playWin();
        this.vibrate([18, 25, 35]);
        this.addPopup("Обучение пройдено +50 ●", "#68ffc3");
        this.saveProfile();
      }
      if (pickedPowerup) this.activatePowerup(pickedPowerup);
      if (shieldSaved) {
        if (!this.infiniteShield) this.shield = false;
        this.invulnTimer = this.getUpgradeValue("shield");
        this.hitstopTimer = this.reducedMotion.matches ? 0 : 0.05;
        this.sound.playShieldBreak();
        this.vibrate(25);
        this.shake = this.reducedMotion.matches ? 0 : 0.28;
        this.addPopup("Щит спас!", COL.shield);
        if (!this.reducedMotion.matches) this.effects.emit("crash", this.player, this.distance, this.clock, 0.8);
      } else if (smashed && !this.reducedMotion.matches) {
        if (!hyperActive) this.hitstopTimer = 0.04;
        this.shake = Math.max(this.shake, 0.16);
        this.effects.emit("crash", this.player, this.distance, this.clock, 0.65);
      }
      if (this.level.id === "daily" && !crashed) {
        const today = todayKey();
        if (this.dailyTrackDate !== today) { this.dailyTrackDate = today; this.dailyChests = 0; }
        DAILY_CHESTS.forEach((ch, idx) => {
          if (!(this.dailyChests & (1 << idx)) && this.distance >= ch.dist) {
            this.dailyChests |= (1 << idx);
            this.earn(ch.reward);
            this.runBonusCoins += ch.reward;
            this.sound.playBuy();
            this.vibrate([15, 22, 28]);
            this.addPopup(`Сундук ${ch.dist} м · +${ch.reward} ●`, "#ffd15b");
            this.saveProfile();
          }
        });
      }
      // Предгенерация содержимого туннеля 360° заранее (чтобы препятствия внутри были видны при подъезде) и бесшовный въезд
      if (!crashed && !this.portalActive && !this.activeTube && this.world.tubes.length) {
        for (let i = 0; i < this.world.tubes.length; i++) {
          const tb = this.world.tubes[i];
          if (tb.entered || tb.completed) continue;
          if (!tb.prewarmed && tb.d - this.distance <= 140) {
            tb.prewarmed = true;
            this.tube360.reset({ perk: this.selectedPerk, length: tb.length, startLane: 0 });
            this.tube360.prewarm(this.speed * 0.8);
            tb.previewItems = this.tube360.items;
          }
          if (this.distance >= tb.d) {
            tb.entered = true;
            if (hyperActive) {
              tb.completed = true;
              continue;
            }
            this.activeTube = tb;
            const startLane = this.player.lane === 0 ? 1 : this.player.lane === 2 ? 9 : 0;
            if (tb.prewarmed && tb.previewItems === this.tube360.items) {
              this.tube360.syncEntryLane(startLane);
            } else {
              this.tube360.reset({ perk: this.selectedPerk, length: tb.length, startLane });
            }
            return;
          }
        }
      }
      // Портал «Сетки 3×3» на одной дорожке каждые 1 200 м в бесконечном заезде
      if (!crashed && this.level.id === "endless" && !this.ftueActive && this.hyperTargetDist <= this.distance) {
        if (!this.portalActive && this.portalDist > 0) {
          // Расчищаем дорожку портала в зоне входа, чтобы препятствия и платформы не перекрывали арку
          if (this.distance >= this.portalDist - 85 && this.distance < this.portalDist + 2) {
            for (const it of this.world.items) {
              if (it.taken || it.type === "coin" || isPowerup(it)) continue;
              if (it.lane !== this.portalLane) continue;
              if (isPlatform(it)) {
                const pStart = it.d - 4;
                const pEnd = (it.end ?? it.d) + 4;
                if (this.portalDist >= pStart && this.portalDist <= pEnd && this.distance < it.d - 10) {
                  it.taken = true;
                }
              } else if (Math.abs(it.d - this.portalDist) <= 5.5) {
                it.taken = true;
              }
            }
          }
          const inPortalLane = Math.abs(this.player.x - laneToX(this.portalLane)) < TRACK.laneWidth * 0.55;
          if (this.distance >= this.portalDist - 0.6 && this.distance <= this.portalDist + 2.2 && inPortalLane) {
            this.portalActive = true;
            this.portalDist = 0;
            this.portalExitDist = 0;
            this.portalFlash = 1.4;
            if (this.portalKind === "error") {
              this.input.setGridMode(false);
              this.input.setErrorMode(true);
              this.errorGame.reset({ perk: this.selectedPerk, portalMode: true, portalLength: 3800 });
              this.errorGame.setActive(true);
              this.sound.playPowerup("nitro");
              this.vibrate([16, 24, 28]);
              this.errorGame.addPopup("ПОРТАЛ ERROR · ДОБЕРИСЬ ДО ВЫХОДА!", "#ff2a5f", 0, -48);
              this.runInputsCount = 0;
              this.controlHintTimer = 3.5;
              if (this.hudControlHint) {
                this.hudControlHint.innerHTML = this.getControlHintHtml();
                this.updateControlHintBanner();
              }
              return;
            }
            if (this.portalKind === "tunnel") {
              this.input.setGridMode(false);
              this.input.setErrorMode(true);
              this.tunnelGame.reset({ perk: this.selectedPerk, portalMode: true, portalLength: 420 });
              this.tunnelGame.setActive(true);
              this.sound.playPowerup("nitro");
              this.vibrate([16, 24, 28]);
              this.tunnelGame.addPopup("ПОРТАЛ 360° · ПАДЕНИЕ ×2!", "#c04aff", 0, -0.7);
              this.runInputsCount = 0;
              this.controlHintTimer = 3.5;
              if (this.hudControlHint) {
                this.hudControlHint.innerHTML = this.getControlHintHtml();
                this.updateControlHintBanner();
              }
              return;
            }
            this.portalMax = 21;
            this.portalTimer = this.portalMax;
            this.world.mode = "grid3x3";
            const accRate = this.level.acceleration / CONFIG.speed.difficultyTimeScale;
            const introFlightSec = 3.2;
            const safeIntroDist = Math.max(48, this.speed * introFlightSec + 0.5 * accRate * introFlightSec * introFlightSec);
            this.world.clearAllAhead(this.distance, safeIntroDist);
            this.player.gridMode = true;
            this.player.lane = 1;
            this.player.altLane = 1;
            this.player.x = laneToX(1);
            this.player.y = GRID3X3.levelsY[1];
            this.player.vy = 0;
            this.player.state = PlayerState.RUN;
            this.player.surface = null;
            this.player.surfaceHeight = 0;
            this.player.lastSurfaceHeight = 0;
            this.player.jumping = false;
            this.player.flightRate = 1;
            this.player.trickTime = null;
            this.player.slideTimer = 0;
            this.player.slideOnLanding = false;
            this.player.slideBlend = 0;
            this.player.coyoteTimer = 0;
            this.player.jumpBufferTimer = 0;
            this.player.flipResidual = 0;
            this.player.hoverOffset = 0;
            this.player.hoverVelocity = 0;
            this.input.setGridMode(true);
            this.sound.playPowerup("nitro");
            this.vibrate([16, 24, 28]);
            this.addPopup("ПОРТАЛ 3×3 · ×2 ОЧКИ!", "#00f0ff");
            this.runInputsCount = 0;
            this.controlHintTimer = 3.5;
            if (this.hudControlHint) {
              this.hudControlHint.innerHTML = this.getControlHintHtml();
              this.updateControlHintBanner();
            }
          } else if (this.distance > this.portalDist + 2.2) {
            // Игрок пролетел мимо портала по другой дорожке — планируем следующий из открытых
            const nextP = this.nextPortalKind(this.portalKind);
            this.portalDist = nextP ? this.distance + 1200 : 0;
            this.portalKind = nextP || "grid3x3";
            this.portalLane = Math.floor(Math.random() * CONFIG.track.laneCount);
          }
        } else if (this.portalActive) {
          this.portalTimer = Math.max(0, this.portalTimer - dt);
          // Ставим видимую арку выхода на горизонте за ~2.5 с до конца портала и останавливаем спавн волн 3×3
          if (this.portalExitDist === 0 && this.portalTimer <= 2.5) {
            const exitLead = Math.min(82, Math.max(52, this.speed * 2.2));
            this.portalExitDist = this.distance + exitLead;
            for (const it of this.world.items) {
              if (!it.taken && it.type !== "coin" && !isPowerup(it) && it.d >= this.portalExitDist - 14) {
                it.taken = true;
              }
            }
            this.world.nextRow = Math.max(this.world.nextRow, this.portalExitDist + 140);
          }
          // Влёт в выходную арку: белый экран, плавный возврат на трассу и минимум 3 секунды чистого полёта
          if (this.portalExitDist > 0 && this.distance >= this.portalExitDist) {
            this.portalActive = false;
            this.portalTimer = 0;
            this.portalExitDist = 0;
            const nextP = this.nextPortalKind("grid3x3");
            this.portalDist = nextP ? this.distance + 1200 : 0;
            this.portalKind = nextP || "grid3x3";
            this.portalLane = Math.floor(Math.random() * CONFIG.track.laneCount);

            this.portalFlash = 1.35;
            this.world.mode = "classic";
            const accRate = this.level.acceleration / CONFIG.speed.difficultyTimeScale;
            const exitFlightSec = 3.2;
            const safeExitDist = Math.max(48, this.speed * exitFlightSec + 0.5 * accRate * exitFlightSec * exitFlightSec);
            this.world.clearAllAhead(this.distance, safeExitDist);
            this.player.gridMode = false;
            this.player.y = 0;
            this.player.vy = 0;
            this.player.state = PlayerState.RUN;
            this.player.surface = null;
            this.player.surfaceHeight = 0;
            this.player.lastSurfaceHeight = 0;
            this.player.jumping = false;
            this.player.flightRate = 1;
            this.player.trickTime = null;
            this.player.slideTimer = 0;
            this.player.slideOnLanding = false;
            this.player.slideBlend = 0;
            this.player.coyoteTimer = 0;
            this.player.jumpBufferTimer = 0;
            this.player.flipResidual = 0;
            this.player.hoverOffset = 0;
            this.player.hoverVelocity = 0;
            this.input.setGridMode(false);
            this.invulnTimer = Math.max(this.invulnTimer, 1.5);
            this.sound.playPowerup("shield");
            this.vibrate([16, 22, 32]);
            this.addPopup("Выход из 3×3!", "#78f5ff");
          }
        }
      }
      this.updateHudConsumables();
      if (!crashed && deltaDist > 0) {
        this.updateMissionProgress("run_dist", this.distance, false);
        this.updateMissionProgress("tot_dist", deltaDist, true);
        if (this.player.surface && isPlatform(this.player.surface)) {
          this.updateMissionProgress("tot_roof", deltaDist, true);
        }
        if (this.level.mode === "grid3x3" || this.portalActive) {
          this.updateMissionProgress("tot_grid", deltaDist, true);
        }
      }
      this.updateFlightEffects(coinsBefore, crashed, nearMiss);
      if (!crashed && this.startBestDist >= 40 && !this.recordArchPassed && this.distance >= this.startBestDist) {
        this.recordArchPassed = true;
        this.vibrate([18, 30, 32]);
        this.addPopup("Рекорд дистанции!", "#ffd15b");
      }
      if (!crashed && !this.recordBeaten && this.startBest > 0 && this.score > this.startBest) {
        this.recordBeaten = true;
        this.vibrate([18, 30, 32]);
        this.addPopup("Новый рекорд!", "#ffd15b");
      }
      if (crashed) this.beginCrash();
      else if (this.level.goal && this.distance >= this.level.goal) this.beginWin();
    }
    activatePowerup(kind) {
      this.runPowerups++;
      this.updateMissionProgress("run_powerups", this.runPowerups, false);
      this.updateMissionProgress("tot_powerups", 1, true);
      this.sound.playPowerup(kind);
      this.vibrate(14);
      if (kind === "shield") {
        this.shield = true;
        this.addPopup("Щит!", COL.shield);
      } else if (kind === "magnet") {
        this.magnetTimer = this.getUpgradeValue("magnet");
        this.addPopup("Магнит!", COL.magnet);
      } else if (kind === "nitro") {
        this.nitroTimer = this.getUpgradeValue("nitro");
        this.addPopup("Нитро!", COL.nitro);
      }
    }
    updateFlightEffects(coinsBefore, collision, nearMiss) {
      const { player, distance, clock } = this;
      if (player.jumped) {
        this.sound.playJump();
      }
      if (player.landed) {
        this.sound.playLand(player.landImpact);
        if (player.landImpact > 0.65) this.vibrate(12);
      }
      if (this.world.coins > coinsBefore) {
        const gained = this.world.coins - coinsBefore;
        for (let i = 0; i < gained; i++) {
          this.sound.playCoin(null, i * 0.04);
        }
        this.updateMissionProgress("run_coins", this.world.coins, false);
        this.updateMissionProgress("tot_coins", gained, true);
      }
      if (nearMiss && !collision) {
        this.sound.playNearMiss();
        this.vibrate(10);
        this.updateMissionProgress("run_nearmiss", this.world.nearMisses, false);
        this.updateMissionProgress("tot_nearmiss", 1, true);
        this.addPopup(`Впритирку +${CONFIG.game.nearMissScore}`, "#ff9f43");
      }
      if (player.landed && player.landedTrick && !collision) {
        this.tricks++;
        this.trickAt = clock;
        this.vibrate(15);
        this.updateMissionProgress("run_tricks", this.tricks, false);
        this.updateMissionProgress("tot_tricks", 1, true);
        this.addPopup(`Кувырок +${CONFIG.game.trickScore}`, (this.trialSkin || this.skin).light);
      }
      if (!this.reducedMotion.matches) {
        this.effects.expire(clock);
        this.effects.sample(player, distance, clock);
        if (player.landed) this.effects.emit("landing", player, distance, clock, player.landedTrick ? 1.1 : 0.85);
        if (player.jumped) this.effects.emit("jump", player, distance, clock);
        if (this.world.coins > coinsBefore) this.effects.emit("coin", player, distance, clock, 0.5);
        if (nearMiss && !collision) this.effects.emit("nearmiss", player, distance, clock, 0.78);
        if (collision) this.effects.emit("crash", player, distance, clock, 1);
      }
      while (this.popups.length && clock - this.popups[0].time > 0.95) this.popups.shift();
      player.jumped = false;
      player.landed = false;
    }
    getFtueHint() {
      if (!this.ftueActive || this.state !== "playing") return null;
      const d = this.distance;
      const touch = this.touchControls.matches;
      const joy = touch && this.touchMode === "joystick";
      if (d < 46) return { arrow: "←  →", text: joy ? "Поведи пальцем влево, чтобы объехать блок" : touch ? "Свайпни влево, чтобы объехать блок" : "Нажми ← чтобы объехать блок" };
      if (d >= 52 && d < 80) return { arrow: "↑", text: joy ? "Поведи пальцем вверх для прыжка" : touch ? "Свайпни вверх для прыжка" : "Нажми Пробел или ↑ для прыжка" };
      if (d >= 86 && d < 115) return { arrow: "↓", text: joy ? "Поведи пальцем вниз для подката" : touch ? "Свайпни вниз для подката" : "Нажми ↓ для подката" };
      if (d >= 120 && d < 149) return { arrow: "↑ ↑", text: touch ? "Ещё раз ↑ в воздухе — кувырок!" : "Нажми Пробел в воздухе — кувырок!" };
      return null;
    }
    draw() {
      if (this.state === "menu") {
        const previewEffects = this.pendingEffectBuy
          ? Object.create(this.effects, {
              selected: {
                value: { ...this.effects.selected, [this.pendingEffectBuy.groupId]: this.pendingEffectBuy.value },
                enumerable: true
              }
            })
          : this.effects;
        if (this.screen !== "home") {
          if ((this.screen === "skins" || this.screen === "effects") && this.garagePreview) {
            const showFx = this.screen === "effects" && !this.reducedMotion.matches;
            const t = showFx ? (this.demoTime - this.previewStart) : (this.reducedMotion.matches ? 0 : this.demoTime);
            this.renderer.renderGaragePreview(this.garagePreview, previewEffects.selected, t, showFx);
          }
          return;
        }
        const mode = this.level?.mode || "classic";
        const demoFrame = {
          time: this.clock,
          demoTime: this.reducedMotion.matches ? 0 : this.demoTime,
          reducedMotion: this.reducedMotion.matches,
          appearancePreview: false,
          effectPreview: null,
          effects: previewEffects,
          skin: this.trialSkin || this.skin,
          nitroTimer: 0
        };
        if (mode === "tunnel") {
          this.tunnelGame.renderMenuDemo(this.renderer.ctx, this.renderer.width, this.renderer.height, demoFrame);
          this.renderer.drawMenuOverlayShip(demoFrame);
          return;
        }
        if (mode === "error") {
          this.errorGame.renderMenuDemo(this.renderer.ctx, this.renderer.width, this.renderer.height, demoFrame);
          this.renderer.drawMenuOverlayShip(demoFrame);
          return;
        }
      }
      if (this.activeTube && this.state !== "menu") {
        this.tube360.render(this.renderer.ctx, this.renderer.width, this.renderer.height, {
          level: this.level,
          dayPhase: this.dayPhase,
          skin: this.trialSkin || this.skin,
          ship: this.renderer.ship,
          score: this.score,
          best: this.best,
          coins: this.world.coins,
          beatPulse: this.state === "playing" ? this.sound.getBeatPulse() : 0,
          shield: this.shield,
          infiniteShield: this.infiniteShield,
          magnetTimer: this.magnetTimer,
          nitroTimer: this.nitroTimer,
          invulnTimer: this.invulnTimer,
          time: this.clock,
          shake: this.shake,
          flash: this.flash,
          crashTime: this.crashTime,
          state: this.state,
          safeInsets: this.renderer.safeInsets,
          reducedMotion: this.reducedMotion.matches
        });
        if (this.portalFlash > 0) {
          const rctx = this.renderer.ctx;
          rctx.fillStyle = "#ffffff";
          rctx.globalAlpha = clamp(this.portalFlash, 0, 1);
          rctx.fillRect(0, 0, this.renderer.width, this.renderer.height);
          rctx.globalAlpha = 1;
        }
        if (this.state === "resuming" && this.resumeTimer > 0) {
          this.renderer.drawCountdown(this.resumeTimer);
        }
        return;
      }
      if ((this.level.mode === "tunnel" || (this.portalActive && this.portalKind === "tunnel")) && this.state !== "menu") {
        this.tunnelGame.render(this.renderer.ctx, this.renderer.width, this.renderer.height, {
          skin: this.trialSkin || this.skin,
          ship: this.renderer.ship,
          score: this.score,
          best: this.best,
          coins: this.world.coins,
          beatPulse: this.state === "playing" ? this.sound.getBeatPulse() : 0,
          shield: this.shield,
          infiniteShield: this.infiniteShield,
          magnetTimer: this.magnetTimer,
          nitroTimer: this.nitroTimer,
          invulnTimer: this.invulnTimer,
          time: this.clock,
          shake: this.shake,
          flash: this.flash,
          crashTime: this.crashTime,
          state: this.state,
          safeInsets: this.renderer.safeInsets,
          reducedMotion: this.reducedMotion.matches
        });
        if (this.portalFlash > 0) {
          const rctx = this.renderer.ctx;
          rctx.fillStyle = "#ffffff";
          rctx.globalAlpha = clamp(this.portalFlash, 0, 1);
          rctx.fillRect(0, 0, this.renderer.width, this.renderer.height);
          rctx.globalAlpha = 1;
        }
        if (this.state === "resuming" && this.resumeTimer > 0) {
          this.renderer.drawCountdown(this.resumeTimer);
        }
        return;
      }
      if ((this.level.mode === "error" || (this.portalActive && this.portalKind === "error")) && this.state !== "menu") {
        this.errorGame.render(this.renderer.ctx, this.renderer.width, this.renderer.height, {
          skin: this.trialSkin || this.skin,
          score: this.score,
          best: this.best,
          coins: this.world.coins,
          shield: this.shield,
          infiniteShield: this.infiniteShield,
          magnetTimer: this.magnetTimer,
          nitroTimer: this.nitroTimer,
          invulnTimer: this.invulnTimer,
          time: this.clock,
          shake: this.shake,
          flash: this.flash,
          crashTime: this.crashTime,
          state: this.state,
          safeInsets: this.renderer.safeInsets,
          reducedMotion: this.reducedMotion.matches
        });
        if (this.portalFlash > 0) {
          const rctx = this.renderer.ctx;
          rctx.fillStyle = "#ffffff";
          rctx.globalAlpha = clamp(this.portalFlash, 0, 1);
          rctx.fillRect(0, 0, this.renderer.width, this.renderer.height);
          rctx.globalAlpha = 1;
        }
        if (this.state === "resuming" && this.resumeTimer > 0) {
          this.renderer.drawCountdown(this.resumeTimer);
        }
        return;
      }
      const previewEffects = this.pendingEffectBuy
        ? Object.create(this.effects, {
            selected: {
              value: { ...this.effects.selected, [this.pendingEffectBuy.groupId]: this.pendingEffectBuy.value },
              enumerable: true
            }
          })
        : this.effects;
      this.renderer.render({
        distance: this.state === "menu" ? this.menuDistance : this.distance,
        time: this.clock,
        dayPhase: this.dayPhase,
        speed: this.state === "menu" ? Math.max(13, this.level?.speed || 13) : this.speed,
        reducedMotion: this.reducedMotion.matches,
        demoTime: this.reducedMotion.matches ? 0 : this.demoTime,
        appearancePreview: this.screen === "skins" || this.screen === "effects" || this.screen === "perks",
        effectPreview: this.screen === "effects" && !this.reducedMotion.matches ? this.demoTime - this.previewStart : null,
        portalActive: this.portalActive,
        portalKind: this.portalKind,
        portalTimer: this.portalTimer,
        portalMax: this.portalMax,
        portalDist: this.portalDist,
        portalExitDist: this.portalExitDist,
        portalLane: this.portalLane,
        portalFlash: this.portalFlash,
        hyperRemaining: Math.max(0, this.hyperTargetDist - this.distance),
        beatPulse: this.state === "playing" ? this.sound.getBeatPulse() : 0,
        ftueHint: this.getFtueHint(),
        touchFeedback: this.input.touchFeedback,
        ghostState: this.level.mode === "ghost"
          ? (this.state === "menu"
              ? {
                  d: this.menuDistance + 18 + Math.sin(this.demoTime * 0.9) * 5,
                  x: Math.sin(this.demoTime * 1.1) * TRACK.laneWidth,
                  y: Math.max(0, Math.sin(this.demoTime * 2.1) * 1.1),
                  tilt: Math.cos(this.demoTime * 1.1) * 0.25,
                  slide: false,
                  trick: false,
                  nitro: false,
                  name: this.getSelectedGhost()?.name || "Призрак"
                }
              : (this.ghostPlayer ? this.ghostPlayer.getStateAt(this.runTime) : null))
          : null,
        effects: previewEffects,
        shield: this.shield,
        infiniteShield: this.infiniteShield,
        magnetTimer: this.magnetTimer,
        magnetMax: this.getUpgradeValue("magnet"),
        nitroTimer: this.nitroTimer,
        nitroMax: this.getUpgradeValue("nitro"),
        invulnTimer: this.invulnTimer,
        recordArchDist: this.startBestDist,
        winTime: this.winTime,
        popups: this.popups,
        state: this.state,
        resumeTimer: this.resumeTimer,
        crashTime: this.crashTime,
        player: this.player,
        world: this.state === "menu" ? this.menuWorld : this.world,
        score: this.state === "menu" ? 0 : this.score,
        best: this.best,
        flash: this.flash,
        speedFlash: this.speedFlash,
        speedFlashColor: this.speedFlashColor,
        shake: this.shake
      });
    }
  };

  try {
    const game = new Game();
    game.draw();
    game.scheduleFrame();
  } catch (error) {
    console.error(error);
    const errEl = document.getElementById("play");
    if (errEl) errEl.textContent = "Ошибка запуска. Обновите страницу.";
  }

})();

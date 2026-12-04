(() => {
  const {
    CONFIG, clamp, laneToX, GRID3X3,
    LEVELS, SKINS, EFFECT_GROUPS, effectKey,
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

  var Game = class {
    constructor() {
      this.container = document.getElementById("game-container");
      this.renderer = new Renderer(document.getElementById("game"));
      PerfGov.bind(() => {
        this.renderer.resize();
        if (this.renderer.skin) setShipModel(this.renderer.skin.model || "classic");
      });
      this.input = new Input(this.container);
      this.player = new Player();
      this.world = new World();
      this.errorGame = new window.NG_ERROR_MODE.ErrorMode(this.container);
      this.sideGame = new window.NG_SIDE_MODE.SideMode();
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
      this.freeRerollDate = typeof saved.freeRerollDate === "string" ? saved.freeRerollDate : "";
      const validMissionTypes = new Set(MISSION_POOL.map((d) => d.type));
      this.missions = Array.isArray(saved.missions) && saved.missions.length === 3 && saved.missions.every((m) => validMissionTypes.has(m?.type))
        ? saved.missions.map((m) => ({ ...m }))
        : this.generateMissions();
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
      this.hyperTargetDist = 0;
      this.hyperUsed = false;
      this.level = LEVELS.find((level) => level.id === saved.level) ?? LEVELS[0];
      this.endlessBest = Math.max(0, Number(read(CONFIG.game.storageKey, 0))) || 0;
      this.endlessBestDist = Math.max(0, Number(saved.endlessBestDist) || 0);
      this.totalRuns = Math.max(0, Math.floor(Number(saved.totalRuns) || 0));
      this.totalDistance = Math.max(0, Math.floor(Number(saved.totalDistance) || 0));
      this.records = new Map();
      for (const level of [...LEVELS.slice(1), DAILY_LEVEL]) {
        const record = saved.records?.[level.id];
        if (record && Number.isFinite(record.score)) this.records.set(level.id, record);
      }
      this.state = "menu";
      this.screen = "home";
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
      this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.touchControls = window.matchMedia("(pointer: coarse)");
      this.loop = this.loop.bind(this);
      this.menu = document.getElementById("menu");
      this.home = this.menu.querySelector(".menu__home");
      this.selection = document.getElementById("selection");
      this.selectionTitle = document.getElementById("selection-title");
      this.selectionWallet = document.getElementById("selection-wallet");
      this.menuTrack = document.getElementById("menu-track");
      this.menuWallet = document.getElementById("menu-wallet");
      this.menuBest = document.getElementById("menu-best");
      this.play = document.getElementById("play");
      this.openLevels = document.getElementById("open-levels");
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
      this.levelList = document.getElementById("level-list");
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
      this.controlJoystick = document.getElementById("control-joystick");
      this.controlSwipe = document.getElementById("control-swipe");
      this.errorControlTouch = document.getElementById("error-control-touch");
      this.errorControlJoystick = document.getElementById("error-control-joystick");
      this.appearanceTabs = document.getElementById("appearance-tabs");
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
      this.overlayStory = document.getElementById("overlay-story");
      this.overlayAction = document.getElementById("overlay-action");
      this.overlayRestart = document.getElementById("overlay-restart");
      this.overlayMenu = document.getElementById("overlay-menu");
      this.pauseButton = document.getElementById("pause");
      this.hudConsumables = document.getElementById("hud-consumables");
      this.useHyperBtn = document.getElementById("use-hyperstart");
      this.useSpareShieldBtn = document.getElementById("use-spare-shield");
      this.overlayAudio = document.getElementById("overlay-audio");
      this.pauseSoundToggle = document.getElementById("pause-sound");
      this.pauseMusicToggle = document.getElementById("pause-music");
      this.pauseVibrationToggle = document.getElementById("pause-vibration");
      this.soundToggle = document.getElementById("sound-toggle");
      this.musicToggle = document.getElementById("music-toggle");
      this.vibrationToggle = document.getElementById("vibration-toggle");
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
      this.play.disabled = false;
      this.openLevels.disabled = false;
      this.openSkins.disabled = false;
      this.openUpgrades.disabled = false;
      this.openMissions.disabled = false;
      this.openDaily.disabled = false;
      if (this.openTopMenu) this.openTopMenu.disabled = false;
      this.openStats.disabled = false;
      this.openLeaderboard.disabled = false;
      this.inviteFriendBtn.disabled = false;
      this.openSettings.disabled = false;
      this.vk.init((cloud) => this.mergeCloudProfile(cloud), {
        onInsets: () => {
          this.renderer.updateSafeInsets();
          this.draw();
        },
        onHide: () => {
          this.vk.flushCloud();
          this.pause();
          this.sound.updateEngine(false);
          this.sound.updateMusic(false);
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
    }
    earn(amount) {
      this.walletEarned += amount;
      this.wallet = Math.max(0, this.walletEarned - this.walletSpent);
    }
    spend(amount) {
      this.walletSpent += amount;
      this.wallet = Math.max(0, this.walletEarned - this.walletSpent);
    }
    mergeCloudProfile(cloud) {
      if (!cloud || typeof cloud !== "object") return;
      let changed = false;
      if (Number.isFinite(cloud.walletEarned) && Number.isFinite(cloud.walletSpent)) {
        const earned = Math.max(this.walletEarned, cloud.walletEarned);
        const spent = Math.max(this.walletSpent, cloud.walletSpent);
        if (earned !== this.walletEarned || spent !== this.walletSpent) {
          this.walletEarned = earned;
          this.walletSpent = spent;
          this.wallet = Math.max(0, earned - spent);
          changed = true;
        }
      } else if (Number.isFinite(cloud.wallet) && cloud.wallet > this.wallet) {
        // Старое облачное сохранение без счётчиков: прежнее поведение (берём большее)
        this.earn(cloud.wallet - this.wallet);
        changed = true;
      }
      if (Number.isFinite(cloud.endlessBest) && cloud.endlessBest > this.endlessBest) {
        this.endlessBest = cloud.endlessBest;
        write(CONFIG.game.storageKey, this.endlessBest);
        changed = true;
      }
      if (Number.isFinite(cloud.endlessBestDist) && cloud.endlessBestDist > this.endlessBestDist) {
        this.endlessBestDist = cloud.endlessBestDist;
        changed = true;
      }
      if (Number.isFinite(cloud.totalRuns) && cloud.totalRuns > this.totalRuns) {
        this.totalRuns = Math.floor(cloud.totalRuns);
        changed = true;
      }
      if (Number.isFinite(cloud.totalDistance) && cloud.totalDistance > this.totalDistance) {
        this.totalDistance = Math.floor(cloud.totalDistance);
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
      if (cloud.consumables && typeof cloud.consumables === "object") {
        for (const def of CONSUMABLE_DEFS) {
          const qty = Math.max(0, Math.floor(Number(cloud.consumables[def.id]) || 0));
          if (qty > (this.consumables[def.id] || 0)) {
            this.consumables[def.id] = qty;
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
      if (Array.isArray(cloud.missions) && cloud.missions.length === 3) {
        const validTypes = new Set(MISSION_POOL.map((d) => d.type));
        const sumProg = (arr) => arr.reduce((acc, m) => acc + (m.done ? 1 : (Number(m.progress) || 0) / Math.max(1, Number(m.target) || 1)), 0);
        if (cloud.missions.every((m) => validTypes.has(m?.type)) && sumProg(cloud.missions) > sumProg(this.missions) + 1e-4) {
          this.missions = cloud.missions.map((m) => ({ ...m }));
          changed = true;
        }
      }
      if (typeof cloud.perk === "string" && this.selectedPerk === "classic" && cloud.perk !== "classic" && this.isPerkUnlocked(cloud.perk)) {
        this.selectedPerk = cloud.perk;
        changed = true;
      }
      if (cloud.records && typeof cloud.records === "object") {
        for (const level of [...LEVELS.slice(1), DAILY_LEVEL]) {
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
      if (changed) {
        this.saveProfile(false);
        this.updateChoices();
        this.updateUpgradesUI();
        this.refreshEffectOptions();
        this.updateBuyBar();
        if (this.screen === "missions") this.renderMissionsUI();
        if (this.screen === "daily") this.renderDailyUI();
        if (this.screen === "perks") this.renderPerksUI();
        if (this.screen === "stats") this.renderStatsUI();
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
      if (this.level?.mode === "side") {
        this.sideGame.addPopup(text, color, this.sideGame.distance, this.sideGame.player.y + 1.5);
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
      for (const level of LEVELS) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button";
        const label = document.createElement("span");
        label.textContent = level.name;
        const detail = document.createElement("small");
        label.append(detail);
        const status = document.createElement("span");
        status.className = "choice-status";
        button.append(label, status);
        this.levelList.append(button);
        this.levelButtons.set(level.id, { button, detail, status });
        button.addEventListener("click", () => {
          this.sound.playUi();
          this.level = level;
          this.dayPhase = level.startPhase ?? 0.45;
          this.renderer.setLevel(level);
          this.saveProfile();
          this.updateChoices();
          this.showScreen("home", this.play);
        });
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
      const pool = [...MISSION_POOL];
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
      const candidates = MISSION_POOL.filter((d) => !activeTypes.has(d.type));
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
            <span>${m.label}</span>
            <span class="mission-card__reward">${m.done ? "✓ Готово" : `+${m.reward} ●`}</span>
          </div>
          <div class="mission-card__bar"><div class="mission-card__fill" style="width:${pct}%"></div></div>
          <div class="mission-card__foot">
            <span>${Math.floor(m.progress)} / ${m.target}</span>
          </div>`;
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
        const rec = this.records.get(lvl.id);
        const score = rec?.score ?? 0;
        const starStr = lvl.stars ? ` · ${this.formatStars(rec?.stars || (rec?.cleared ? 1 : 0))}` : "";
        const extra = lvl.portalTest
          ? ` · Коридор${rec?.cleared ? " · ✓ Пройдено" : ""}`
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
      const rows = [
        { bit: 1, text: "Добраться до финиша", reward: cfg.rewards[0] },
        { bit: 2, text: `Собрать ${cfg.coins} монет`, reward: cfg.rewards[1] },
        { bit: 4, text: `${cfg.stunts} кувырков / впритирку`, reward: cfg.rewards[2] }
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
              <span>${m.label}</span>
              <span class="overlay-mission__val">${m.done ? "✓ Готово" : `${Math.floor(m.progress)} / ${m.target}`}</span>
            </div>
            <div class="overlay-mission__bar"><div class="overlay-mission__fill" style="width:${pct}%"></div></div>
          </div>
        `;
      }).join("");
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
        btn.disabled = !unlocked;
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
          if (!unlocked) return;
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
      this.consumables[id] = (this.consumables[id] || 0) + 1;
      this.sound.playBuy();
      this.saveProfile();
      this.updateChoices();
      this.updateUpgradesUI();
    }
    activateHyperStart() {
      if (this.state !== "playing" || this.hyperUsed || this.level.id !== "endless" || this.ftueActive) return;
      if (this.endlessBest < 10000 || (this.consumables.hyperStart || 0) <= 0 || this.runTime > 4.0) return;
      this.consumables.hyperStart--;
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
      this.consumables.spareShield--;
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
      if (this.screen === "missions") this.renderMissionsUI();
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
        this.showScreen("levels", this.back);
      });
      this.openSkins.addEventListener("click", () => {
        this.sound.playUi();
        this.showScreen("skins", this.back);
      });
      this.openUpgrades.addEventListener("click", () => {
        this.sound.playUi();
        this.showScreen("upgrades", this.back);
      });
      this.openMissions.addEventListener("click", () => {
        this.sound.playUi();
        this.showScreen("missions", this.back);
      });
      this.openDaily.addEventListener("click", () => {
        this.sound.playUi();
        this.showScreen("daily", this.back);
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
      this.overlayStory.addEventListener("click", () => this.shareRecordStory());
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
        if (this.state === "over" && this.resultTime >= CONFIG.game.restartDelay) this.start();
        else this.handleAction("tap");
      });
      this.overlayRestart.addEventListener("click", () => {
        if (this.reviving) return;
        this.sound.playUi();
        this.state = "over";
        this.start();
      });
      this.overlayMenu.addEventListener("click", () => {
        if (this.reviving) return;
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
      window.addEventListener("pagehide", () => this.vk.flushCloud());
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
      this.menu.scrollTop = 0;
      const isSub = screen2 !== "home";
      this.menu.classList.toggle("menu--sub", isSub);
      this.home.hidden = isSub;
      this.selection.hidden = !isSub;
      const titles = {
        levels: "Уровни",
        effects: "Эффекты",
        skins: "Скины",
        perks: "Перки",
        upgrades: "Бонусы",
        missions: "Миссии",
        daily: "События дня",
        stats: "Статистика",
        settings: "Настройки",
        controls: "Управление",
        promo: "Промокод"
      };
      this.selectionTitle.textContent = titles[screen2] ?? "Скины";
      this.back.textContent = screen2 === "controls" || screen2 === "promo" ? "← Настройки" : "← В меню";
      this.selectionWallet.hidden = !["skins", "effects", "perks", "upgrades", "missions", "daily"].includes(screen2);
      this.levelList.hidden = screen2 !== "levels";
      if (this.skinCollection) this.skinCollection.hidden = screen2 !== "skins";
      if (this.skinFilters) this.skinFilters.hidden = screen2 !== "skins";
      this.skinList.hidden = screen2 !== "skins";
      this.perkList.hidden = screen2 !== "perks";
      this.upgradeList.hidden = screen2 !== "upgrades";
      this.missionList.hidden = screen2 !== "missions";
      this.dailyPanel.hidden = screen2 !== "daily";
      if (this.statsPanel) this.statsPanel.hidden = screen2 !== "stats";
      this.effectList.hidden = screen2 !== "effects";
      this.settingsList.hidden = screen2 !== "settings";
      this.controlsList.hidden = screen2 !== "controls";
      this.promoPanel.hidden = screen2 !== "promo";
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
      if (screen2 === "daily") this.renderDailyUI();
      if (screen2 === "stats") this.renderStatsUI();
      this.refreshEffectOptions();
      this.updateBuyBar();
      focus?.focus({ preventScroll: true });
      this.draw();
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
      const target = prev === "levels" ? this.openLevels : prev === "upgrades" ? this.openUpgrades : prev === "missions" ? this.openMissions : prev === "daily" ? this.openDaily : (prev === "stats" || prev === "settings") ? (this.openTopMenu || this.play) : this.openSkins;
      this.showScreen("home", target);
    }
    updateChoices() {
      this.menuTrack.textContent = this.level.goal
        ? `${this.level.name} · ${this.level.goal} м`
        : this.level.mode === "grid3x3"
          ? `${this.level.name} · 9 линий`
          : this.level.mode === "side"
            ? `${this.level.name} · 1 полоса`
          : this.level.portalTest
            ? `${this.level.name} · Коридор`
            : this.level.mode === "error"
              ? `${this.level.name} · 2D Поле`
            : this.level.name;
      this.menuWallet.textContent = `● ${this.wallet}`;
      if (this.menuBest) this.menuBest.textContent = `🏆 ${this.best}`;
      this.selectionWallet.textContent = `● ${this.wallet}`;
      if (this.dailyDot) this.dailyDot.hidden = !this.canClaimDaily();
      for (const level of LEVELS) {
        const { button, detail, status } = this.levelButtons.get(level.id);
        const record = this.records.get(level.id);
        detail.textContent = level.goal
          ? `${level.goal} м${level.stars ? ` · ${this.formatStars(record?.stars || (record?.cleared ? 1 : 0))}` : (record?.cleared ? " · пройдено" : "")}${record?.score ? ` · ${record.score} очк.` : ""}`
          : level.id === "endless"
            ? `Рекорд: ${this.endlessBest}`
            : level.portalTest
              ? `Коридор из классики · 190 м${record?.cleared ? " · пройдено" : ""}${record?.score ? ` · ${record.score} очк.` : ""}`
              : level.mode === "error"
                ? `2D Поле · Цели: ${record?.checkpoints ?? 0} · Рекорд: ${record?.score ?? 0}`
              : level.mode === "side"
                ? `1 полоса · Вид сбоку · Рекорд: ${record?.score ?? 0}`
              : `3×3 · Рекорд: ${record?.score ?? 0}`;
        button.setAttribute("aria-pressed", String(this.level === level));
        status.textContent = this.level === level ? "Выбрано" : "";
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
    saveProfile(syncCloud = true) {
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
        records: Object.fromEntries(this.records)
      };
      write(SAVE_KEY, payload);
      if (syncCloud) this.vk.saveCloud(payload);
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
          this.sound.playUi();
          this.state = "over";
          this.start();
        }
        return;
      }
      if (this.state === "menu") {
        if (!this.overlay.hidden) {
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
      switch (action) {
        case "left":
          if (this.level.mode === "side") break;
          this.player.moveLeft();
          if (this.player.laneChanged) {
            this.sound.playLane(this.player.laneChanged);
            this.player.laneChanged = 0;
          }
          break;
        case "right":
          if (this.level.mode === "side") break;
          this.player.moveRight();
          if (this.player.laneChanged) {
            this.sound.playLane(this.player.laneChanged);
            this.player.laneChanged = 0;
          }
          break;
        case "jump":
          if (this.level.mode === "side") {
            const act = this.sideGame.jump();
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
          if (this.level.mode === "side") {
            const act = this.sideGame.slide();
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
      const gridMode = this.level.mode === "grid3x3";
      const errorMode = this.level.mode === "error";
      const sideMode = this.level.mode === "side";
      this.ftueActive = !this.tutorialSeen && !gridMode && !errorMode && !sideMode && this.level.id !== "daily";
      this.input.setGridMode(gridMode);
      this.input.setErrorMode(errorMode);
      this.errorGame.setActive(errorMode);
      if (errorMode) this.errorGame.reset(this.level.portalTest ? { perk: this.selectedPerk, portalMode: true, portalLength: 3800 } : { perk: this.selectedPerk });
      if (sideMode) this.sideGame.reset({ perk: this.selectedPerk });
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
      this.world.reset(0, this.level.gap, this.level.goal, gridMode ? "grid3x3" : "classic", { seed: this.level.id === "daily" ? todaySeed() : 0, ftue: this.ftueActive });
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
      this.portalKind = "error";
      this.portalTimer = 0;
      this.portalMax = 21;
      this.portalDist = this.level.id === "endless" && !this.ftueActive ? 1200 : 0;
      this.portalExitDist = 0;
      this.portalLane = Math.floor(Math.random() * CONFIG.track.laneCount);
      this.portalFlash = 0;
      this.portalBonus = 0;
      this.hyperTargetDist = 0;
      this.hyperUsed = false;
      this.magnetTimer = 0;
      this.nitroTimer = 0;
      this.invulnTimer = 0;
      this.closeTopMenu();
      this.state = "playing";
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
          if (!this.overlayStory.hidden) this.overlayStory.disabled = false;
        }
        return;
      }
      this.reviveUsed = true;
      this.reviveMode = null;
      this.sound.playPowerup("shield");
      this.world.clearAhead(this.distance, 32);
      const inErrorRun = this.level.mode === "error" || (this.portalActive && this.portalKind === "error");
      if (inErrorRun) this.errorGame.revive(CONFIG.powerups.reviveGrace);
      if (this.level.mode === "side") this.sideGame.revive(CONFIG.powerups.reviveGrace);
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
        }
      } else {
        this.state = "resuming";
        this.errorGame.setActive(false);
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
      const idx = LEVELS.indexOf(this.level);
      if (idx < 0 || idx + 1 >= LEVELS.length) return;
      this.sound.playUi();
      this.level = LEVELS[idx + 1];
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
      this.hyperTargetDist = 0;
      this.input.setGridMode(false);
      this.input.setErrorMode(false);
      this.errorGame.setActive(false);
      this.sound.updateEngine(false);
      this.sound.updateMusic(false);
      this.menu.hidden = false;
      this.overlay.hidden = true;
      this.pauseButton.hidden = true;
      this._hudConsKey = "";
      if (this.hudConsumables) this.hudConsumables.hidden = true;
      this.distance = 0;
      this.demoTime = 0;
      this.flash = 0;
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
      this.totalDistance += distDelta;
      this.bankedRunDistance = runDistNow;
      if (!this.runCounted) {
        this.runCounted = true;
        this.totalRuns++;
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
      let runStarBits = 0;
      let newStarBits = 0;
      if (this.level.stars) {
        const stunts = this.tricks + this.world.nearMisses;
        if (cleared) runStarBits |= 1;
        if (cleared && this.world.coins >= this.level.stars.coins) runStarBits |= 2;
        if (cleared && stunts >= this.level.stars.stunts) runStarBits |= 4;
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
      const stats2 = [];
      if (this.tricks) stats2.push(`Кувырки: ${this.tricks}`);
      if (this.world.nearMisses) stats2.push(`Впритирку: ${this.world.nearMisses}`);
      const lines = [stats1.join(" · ")];
      if (stats2.length) lines.push(stats2.join(" · "));
      lines.push(this.trainingRun ? "Тренировка (бесконечный щит) · рекорд не засчитан" : (record ? "Новый рекорд!" : `Рекорд: ${this.best}`));
      if (this.trialSkin) lines.push(`Тест-драйв «${this.trialSkin.name}» завершён`);
      // Прогресс всех 3 миссий выводится отдельным блоком под описанием результата
      const nextLv = LEVELS[LEVELS.indexOf(this.level) + 1];
      const hasNext = cleared && this.level.goal && Boolean(nextLv && nextLv.goal);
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
      if (!this.overlayStory.hidden) this.overlayStory.disabled = false;
      const focusTarget = !this.overlayNext.hidden
        ? this.overlayNext
        : !this.overlayRevive.hidden
          ? this.overlayRevive
          : this.overlayAction;
      focusTarget.focus({ preventScroll: true });
    }
    beginCrash() {
      this.errorGame.setActive(false);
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
      this.input.setErrorMode(false);
      this.state = "paused";
      this.sound.updateEngine(false);
      this.sound.updateMusic(false);
      this.cancelFrame();
      const hint = this.touchControls.matches ? "Нажмите кнопку, чтобы продолжить заезд" : "Пробел или кнопка продолжат заезд";
      this.showOverlay("Пауза", hint, "Продолжить");
      if (focus) this.overlayAction.focus({ preventScroll: true });
    }
    resume() {
      if (document.hidden) return;
      this.sound.unlock();
      this.overlay.hidden = true;
      this.pauseButton.hidden = false;
      this.container.focus({ preventScroll: true });
      const inErrorRun = this.level.mode === "error" || (this.portalActive && this.portalKind === "error");
      if (this.reducedMotion.matches) {
        this.state = "playing";
        if (inErrorRun) {
          this.errorGame.setActive(true);
          this.input.setErrorMode(true);
        }
      } else {
        this.state = "resuming";
        this.errorGame.setActive(false);
        this.input.setErrorMode(false);
        this.resumeTimer = 1.5;
        this.lastCountdownNum = 4;
      }
      this.draw();
      this.scheduleFrame();
    }
    showOverlay(title, hint, label, showNext = false, reviveLabel = "", doubleLabel = "") {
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
      if (this.overlayStory) this.overlayStory.hidden = true;
      if (this.overlayStars) this.overlayStars.hidden = true;
      if (this.overlayMissions) this.overlayMissions.hidden = true;
      if (this.overlayRestart) {
        this.overlayRestart.hidden = this.state !== "paused";
        this.overlayRestart.disabled = false;
      }
      if (this.overlayAudio) this.overlayAudio.hidden = this.state !== "paused";
      this._hudConsKey = "";
      if (this.hudConsumables) this.hudConsumables.hidden = true;
      this.overlayDouble.disabled = false;
      if (doubleLabel) this.overlayDouble.textContent = doubleLabel;
      this.overlayAction.classList.toggle("button--primary", !showNext);
      this.overlay.hidden = false;
    }
    scheduleFrame() {
      if (this.frame !== null || document.hidden || this.state === "paused") return;
      if (this.state === "menu" && this.reducedMotion.matches) return;
      if (this.state === "over" && this.resultTime >= CONFIG.game.restartDelay) return;
      this.frame = requestAnimationFrame(this.loop);
    }
    cancelFrame() {
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      this.frame = null;
      this.lastTimestamp = null;
      this.lastRaf = null;
    }
    loop(timestamp) {
      this.frame = null;
      this.input.pollGamepad();
      PerfGov.tick(timestamp - (this.lastRaf ?? timestamp));
      this.lastRaf = timestamp;
      // Кап частоты: пропущенный кадр ничего не стоит, а dt копится до следующего отрисованного
      if (PERF.minStep && this.lastTimestamp !== null && timestamp - this.lastTimestamp < PERF.minStep - 1.5) {
        this.scheduleFrame();
        return;
      }
      const dt = Math.max(0, Math.min((timestamp - (this.lastTimestamp ?? timestamp)) / 1e3, CONFIG.loop.maxDt));
      this.lastTimestamp = timestamp;
      this.update(dt);
      this.draw();
      this.scheduleFrame();
      if (this.frame === null) this.lastTimestamp = null;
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
        const steps = Math.max(1, Math.ceil(dt * 60 - 1e-9));
        for (let i = 0; i < steps && this.state === "playing"; i++) this.updateRun(dt / steps);
        const active = this.state === "playing";
        const isSide = this.level.mode === "side";
        this.sound.updateEngine(
          active,
          this.speed,
          isSide ? this.sideGame.player.isAirborne : this.player.isAirborne,
          isSide ? this.sideGame.player.sliding : this.player.state === PlayerState.SLIDE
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
          }
          this.sound.playCountdown(true);
        }
        return;
      }
      this.clock += dt;
      if (this.state === "menu") {
        this.demoTime += dt;
        this.distance += CONFIG.speed.idle * dt;
        if (this.level.id === "endless") this.dayPhase = (this.dayPhase + dt / CONFIG.dayCycle.menuDuration) % 1;
        else this.dayPhase = this.level.startPhase ?? 0.5;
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
      if (this.level.mode === "side") {
        this.clock += dt;
        this.runTime += dt;
        this.dayPhase = (this.dayPhase + dt / CONFIG.dayCycle.runDuration) % 1;
        if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
        if (this.nitroTimer > 0) this.nitroTimer = Math.max(0, this.nitroTimer - dt);
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
        if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.6);
        if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 0.8);

        const capSpeed = this.level.topSpeed ?? CONFIG.speed.maxSpeed;
        const rawSpeed = this.level.speed + this.level.acceleration * this.runTime / CONFIG.speed.difficultyTimeScale;
        const softSpeed = rawSpeed > CONFIG.speed.softCap
          ? CONFIG.speed.softCap + (rawSpeed - CONFIG.speed.softCap) * CONFIG.speed.softCapScale
          : rawSpeed;
        const baseSpeed = Math.min(capSpeed, softSpeed);

        const res = this.sideGame.update(dt, {
          baseSpeed,
          shield: this.shield,
          magnetActive: this.magnetTimer > 0,
          nitroActive: this.nitroTimer > 0,
          invulnActive: this.invulnTimer > 0,
          microMagnet: this.selectedPerk === "catamaran"
        });
        this.speed = res.speed;
        this.distance += res.distanceDelta;
        if (res.jumpedAuto) this.sound.playJump();
        if (res.landed) {
          this.sound.playLand(res.landImpact);
          if (res.landImpact > 0.65) this.vibrate(12);
          if (res.landedTrick && !res.crashed) {
            this.tricks++;
            this.vibrate(15);
            this.updateMissionProgress("run_tricks", this.tricks, false);
            this.updateMissionProgress("tot_tricks", 1, true);
            this.sideGame.addPopup(`Кувырок +${CONFIG.game.trickScore}`, (this.trialSkin || this.skin).light, this.sideGame.distance, this.sideGame.player.y + 1.4);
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
          this.sideGame.addPopup("НОВЫЙ РЕКОРД!", "#ffd15b", this.sideGame.distance, this.sideGame.player.y + 1.8);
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
        if (this.level.portalTest && res.portalCompleted && !res.crashed) {
          this.portalBonus += 300;
          this.world.coins += 10;
          this.updateMissionProgress("run_coins", this.world.coins, false);
          this.updateMissionProgress("tot_coins", 10, true);
          this.finish(true);
          return;
        }
        if (inErrorPortal && res.portalCompleted && !res.crashed) {
          this.portalActive = false;
          this.portalTimer = 0;
          this.portalExitDist = 0;
          this.portalDist = this.distance + 1200;
          this.portalKind = "grid3x3";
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
      let { crashed, nearMiss, pickedPowerup, shieldSaved, smashed } = this.world.update(
        this.distance, previous, this.speed, this.player, dt, this.magnetTimer > 0, invulnActive, this.shield, microMagnet, allowOncoming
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
          } else if (this.distance > this.portalDist + 2.2) {
            // Игрок пролетел мимо портала по другой дорожке — планируем следующий (чередуем ERROR / 3×3)
            this.portalDist = this.distance + 1200;
            this.portalKind = this.portalKind === "error" ? "grid3x3" : "error";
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
            this.portalDist = this.distance + 1200;
            this.portalKind = "error";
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
      if (this.level.mode === "side" && this.state !== "menu") {
        this.sideGame.render(this.renderer.ctx, this.renderer.width, this.renderer.height, {
          level: this.level,
          skin: this.trialSkin || this.skin,
          ship: this.renderer.ship,
          score: this.score,
          best: this.best,
          coins: this.world.coins,
          dayPhase: this.dayPhase,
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
        distance: this.distance,
        time: this.clock,
        dayPhase: this.dayPhase,
        speed: this.speed,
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
        world: this.world,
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
    if (CONFIG.debug) window.game = game;
  } catch (error) {
    console.error(error);
    document.getElementById("menu-track").textContent = "Не удалось запустить игру. Обновите страницу.";
  }

})();

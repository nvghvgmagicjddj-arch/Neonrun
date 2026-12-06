(() => {
  window.NG = window.NG || {};

  var deepFreeze = (obj) => {
    Object.values(obj).forEach((value) => {
      if (value && typeof value === "object") deepFreeze(value);
    });
    return Object.freeze(obj);
  };
  var CONFIG = deepFreeze({
    debug: false,
    loop: {
      maxDt: 0.125
    },
    camera: {
      height: 4,
      playerZ: 8,
      nearZ: 1.5,
      farZ: 90,
      horizonRatio: 0.36,
      focalByWidth: 1.1,
      focalByHeight: 1,
      followX: 0.35,
      roofLift: 1.15,
      roofZoomOut: 0.045,
      roofRiseRate: 13,
      roofFallRate: 9
    },
    track: {
      laneCount: 3,
      laneWidth: 2.2,
      segmentLength: 4,
      pylonSpacing: 12,
      pylonHeight: 3.2,
      pylonOffset: 1,
      sideGridLines: 8,
      sideGridStep: 4
    },
    speed: {
      idle: 3.5,
      difficultyTimeScale: 1.2,
      maxSpeed: 65,
      softCap: 50,
      softCapScale: 0.35
    },
    player: {
      startLane: 1,
      laneChangeRate: 16,
      tiltMax: 0.38,
      tiltRate: 14,
      gravity: 44,
      jumpVelocity: 14,
      fastFallVelocity: 26,
      trickDuration: 0.33,
      trickFlightMultiplier: 1.4,
      slideDuration: 0.65,
      slideBlendRate: 28,
      landRecoverTime: 0.18,
      coyoteTime: 0.085,
      jumpBufferTime: 0.12,
      width: 1.08,
      height: 1.1,
      slideHeight: 0.5
    },
    obstacles: {
      firstRowAt: 40,
      depth: 1,
      gapTime: 1.15,
      minGap: 12,
      maxGap: 44,
      minReactionTime: 0.25,
      laneSwitchTime: 0.12,
      coinChance: 0.7
    },
    game: {
      coinScore: 20,
      trickScore: 40,
      nearMissScore: 15,
      restartDelay: 0.7,
      crashDuration: 1.05,
      winDuration: 1.15,
      reviveCost: 50,
      storageKey: "neonGlider.best"
    },
    powerups: {
      magnetDuration: 7.5,
      nitroDuration: 4.2,
      nitroSpeedBonus: 7.5,
      shieldGrace: 1.2,
      reviveGrace: 2.0,
      spawnChance: 0.36,
      minRowGap: 5
    },
    dayCycle: {
      runDuration: 240,
      menuDuration: 240
    },
    controls: {
      swipeThreshold: 22,
      tapMaxTime: 250,
      tapMoveTolerance: 14,
      doubleTapInterval: 300,
      doubleTapDistance: 48,
      doubleTapAction: "jump",
      keys: {
        left: ["ArrowLeft", "KeyA"],
        right: ["ArrowRight", "KeyD"],
        jump: ["ArrowUp", "KeyW", "Space"],
        slide: ["ArrowDown", "KeyS"],
        pause: ["KeyP", "Escape"],
        restart: ["KeyR"],
        tap: ["Enter"],
        mute: ["KeyM"],
        music: ["KeyN"],
        spareShield: ["KeyE", "ShiftLeft", "ShiftRight"],
        hyperStart: ["KeyH"]
      }
    },
    colors: {
      laneLine: "#00f0ff",
      pylon: "#00f0ff",
      text: "#e8f6ff",
      step: "#81ffc8",
      barrier: "#ff2bd6",
      beam: "#ff9f43",
      block: "#ff3b5c",
      shield: "#42f5ff",
      magnet: "#ff5fd2",
      nitro: "#ffd15b"
    }
  });

  const TAU = Math.PI * 2;
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const clamp2 = (value, min, max) => Math.max(min, Math.min(value, max));
  const smoothstep = (value) => {
    const t = clamp2(value, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const laneToX = (lane) => (lane - (CONFIG.track.laneCount - 1) / 2) * CONFIG.track.laneWidth;
  const GRID3X3 = Object.freeze({
    levelsY: [0.25, 2.05, 3.85],
    cellBottoms: [0.0, 1.8, 3.6],
    cellHeight: 1.65,
    cellStepY: 1.8,
    topY: 5.25
  });
  const POWERUP_TYPES = ["shield", "magnet", "nitro"];
  const COL = CONFIG.colors;

  function drawPoly2D(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
  }

  let _sharedSprites = null;
  function createSharedSprites() {
    if (_sharedSprites) return _sharedSprites;

    // Общий спрайт монеты (64x64)
    const coin = document.createElement("canvas");
    coin.width = coin.height = 64;
    const cc = coin.getContext("2d");
    const glow = cc.createRadialGradient(32, 32, 10, 32, 32, 32);
    glow.addColorStop(0, "#ffe275cc");
    glow.addColorStop(0.6, "#ffb90044");
    glow.addColorStop(1, "#ffb90000");
    cc.fillStyle = glow;
    cc.fillRect(0, 0, 64, 64);
    const face = cc.createLinearGradient(20, 10, 44, 54);
    face.addColorStop(0, "#fff8c4");
    face.addColorStop(1, "#ffab2e");
    cc.fillStyle = face;
    cc.strokeStyle = "#fff6aa";
    cc.lineWidth = 2.2;
    cc.beginPath();
    cc.arc(32, 32, 20, 0, TAU);
    cc.fill();
    cc.stroke();
    cc.strokeStyle = "#a85b16";
    cc.lineWidth = 1.4;
    cc.beginPath();
    cc.arc(32, 32, 15, 0, TAU);
    cc.stroke();
    drawPoly2D(cc, [33, 20, 23, 34, 30, 34, 30, 44, 41, 29, 34, 29]);
    cc.fillStyle = "#ad5a13";
    cc.fill();
    cc.lineWidth = 1;
    cc.strokeStyle = "#ffef9b";
    cc.stroke();

    // Общие спрайты бонусов (96x96)
    const powerups = {};
    for (const kind of POWERUP_TYPES) {
      const color = COL[kind] || "#78f5ff";
      const c = document.createElement("canvas");
      c.width = c.height = 96;
      const g = c.getContext("2d");
      const r = 28;
      const aura = g.createRadialGradient(48, 48, 12, 48, 48, 46);
      aura.addColorStop(0, color + "66");
      aura.addColorStop(0.65, color + "22");
      aura.addColorStop(1, color + "00");
      g.fillStyle = aura;
      g.fillRect(0, 0, 96, 96);
      g.fillStyle = "#0a1128ee";
      g.beginPath();
      g.arc(48, 48, r * 0.78, 0, TAU);
      g.fill();
      g.strokeStyle = "#ffffff";
      g.lineWidth = 2.4;
      g.stroke();
      g.fillStyle = color;
      g.lineWidth = 2;
      if (kind === "shield") {
        drawPoly2D(g, [48, 48 - r * 0.48, 48 + r * 0.42, 48 - r * 0.18, 48 + r * 0.28, 48 + r * 0.36, 48, 48 + r * 0.5, 48 - r * 0.28, 48 + r * 0.36, 48 - r * 0.42, 48 - r * 0.18]);
        g.fill();
        g.stroke();
      } else if (kind === "magnet") {
        g.beginPath();
        g.arc(48, 48 - r * 0.04, r * 0.34, Math.PI, 0, false);
        g.lineTo(48 + r * 0.34, 48 + r * 0.32);
        g.lineTo(48 + r * 0.16, 48 + r * 0.32);
        g.lineTo(48 + r * 0.16, 48 - r * 0.02);
        g.arc(48, 48 - r * 0.02, r * 0.16, 0, Math.PI, true);
        g.lineTo(48 - r * 0.16, 48 + r * 0.32);
        g.lineTo(48 - r * 0.34, 48 + r * 0.32);
        g.closePath();
        g.fill();
        g.stroke();
      } else {
        drawPoly2D(g, [48 + r * 0.08, 48 - r * 0.48, 48 - r * 0.32, 48 + r * 0.05, 48 - r * 0.02, 48 + r * 0.05, 48 - r * 0.12, 48 + r * 0.48, 48 + r * 0.34, 48 - r * 0.06, 48 + r * 0.04, 48 - r * 0.06]);
        g.fill();
        g.stroke();
      }
      powerups[kind] = c;
    }

    _sharedSprites = { coin, powerups };
    return _sharedSprites;
  }

  var STAGES = [
    {
      id: "classic",
      name: "Этап 1 · Классика",
      shortName: "Классика",
      icon: "⚡",
      accent: "#78f5ff",
      desc: "3 полосы · Прыжки, подкаты и поезда",
      tracks: ["sunset", "orbit", "pulse"],
      endless: "endless",
      requiresStage: null,
      portal: null,
      unlockLabel: ""
    },
    {
      id: "grid3x3",
      name: "Этап 2 · Сетка 3×3",
      shortName: "Сетка 3×3",
      icon: "🧊",
      accent: "#00f0ff",
      desc: "9 ячеек · Свободное маневрирование",
      tracks: ["grid-1", "grid-2", "grid-3"],
      endless: "grid3x3",
      requiresStage: "classic",
      portal: "grid3x3",
      unlockLabel: "Пройди 3 трассы Классики"
    },
    {
      id: "tunnel",
      name: "Этап 3 · Туннель 360°",
      shortName: "Туннель 360°",
      icon: "🌀",
      accent: "#c04aff",
      desc: "Свободное падение в неоновой шахте",
      tracks: ["tunnel-1", "tunnel-2", "tunnel-3"],
      endless: "tunnel",
      requiresStage: "grid3x3",
      portal: "tunnel",
      unlockLabel: "Пройди 3 трассы Сетки 3×3"
    },
    {
      id: "error",
      name: "Этап 4 · ERROR",
      shortName: "ERROR",
      icon: "⚠",
      accent: "#ff2a5f",
      desc: "2D-арена · Цели, лазеры и комбо",
      tracks: ["error-1", "error-2", "error-3"],
      endless: "error",
      requiresStage: "tunnel",
      portal: "error",
      unlockLabel: "Пройди 3 трассы Туннеля 360°"
    },
    {
      id: "ghost",
      name: "Финал · Охота на призрака",
      shortName: "Призрак",
      icon: "👻",
      accent: "#68ffc3",
      desc: "Дуэль на время с ботами и друзьями",
      tracks: ["ghost"],
      endless: null,
      requiresStage: "error",
      portal: null,
      unlockLabel: "Пройди 3 трассы ERROR"
    }
  ];

  var LEVELS = [
    // Этап 1: Классика
    {
      id: "endless", name: "Бесконечный заезд", stage: "classic", goal: 0, startPhase: 0.25, speed: 11, topSpeed: Infinity, acceleration: 0.25, gap: 1.15,
      sky: ["#080721", "#351562"], sun: ["#fff385", "#ff598d"], edge: "#ff47cf",
      music: { roots: [55.0, 43.65, 65.41, 49.0], arp: [0, 12, 7, 12, 3, 12, 7, 10], bpmBase: 112, bassWave: "sawtooth", arpWave: "triangle" }
    },
    {
      id: "sunset", name: "Закатная трасса", stage: "classic", trackNum: 1, goal: 350, startPhase: 0.5, speed: 10.5, topSpeed: Infinity, acceleration: 0.22, gap: 1.35,
      stars: { coins: 18, stunts: 3, rewards: [40, 60, 100] },
      sky: ["#13071d", "#631c55"], sun: ["#fff0a6", "#ff6e54"], edge: "#ff589b",
      music: { roots: [73.42, 58.27, 65.41, 55.0], arp: [0, 7, 10, 12, 7, 5, 3, 7], bpmBase: 104, bassWave: "triangle", arpWave: "sine" }
    },
    {
      id: "orbit", name: "Ледяная орбита", stage: "classic", trackNum: 2, requires: "sunset", goal: 600, startPhase: 0.75, speed: 13.5, topSpeed: Infinity, acceleration: 0.28, gap: 1.18,
      stars: { coins: 32, stunts: 5, rewards: [60, 90, 140] },
      sky: ["#060f2e", "#183e79"], sun: ["#d4fcff", "#74a3ff"], edge: "#7196ff",
      music: { roots: [65.41, 51.91, 58.27, 49.0], arp: [0, 3, 7, 12, 15, 12, 7, 3], bpmBase: 118, bassWave: "sawtooth", arpWave: "sine" }
    },
    {
      id: "pulse", name: "Красный импульс", stage: "classic", trackNum: 3, requires: "orbit", goal: 850, startPhase: 0.02, speed: 16, topSpeed: Infinity, acceleration: 0.37, gap: 1.03,
      stars: { coins: 48, stunts: 8, rewards: [80, 120, 180] },
      sky: ["#190718", "#581b43"], sun: ["#ffd375", "#ed3c71"], edge: "#ff626a",
      music: { roots: [82.41, 65.41, 73.42, 61.74], arp: [0, 12, 0, 7, 10, 12, 15, 12], bpmBase: 128, bassWave: "sawtooth", arpWave: "square" }
    },

    // Этап 2: Сетка 3×3
    {
      id: "grid-1", name: "Неоновая матрица", stage: "grid3x3", mode: "grid3x3", trackNum: 1, goal: 320, startPhase: 0.75, speed: 12.5, topSpeed: Infinity, acceleration: 0.22, gap: 1.18,
      stars: { coins: 12, score: 560, rewards: [50, 75, 110] },
      sky: ["#090522", "#3a1062"], sun: ["#78f5ff", "#ff66d9"], edge: "#00f0ff",
      music: { roots: [65.41, 65.41, 77.78, 58.27], arp: [0, 3, 7, 10, 12, 10, 7, 3], bpmBase: 118, bassWave: "sawtooth", arpWave: "triangle" }
    },
    {
      id: "grid-2", name: "Кибер-коридор", stage: "grid3x3", mode: "grid3x3", trackNum: 2, requires: "grid-1", goal: 550, startPhase: 0.5, speed: 14, topSpeed: Infinity, acceleration: 0.26, gap: 1.1,
      stars: { coins: 22, score: 1000, rewards: [70, 100, 150] },
      sky: ["#0b0524", "#46116b"], sun: ["#ff96e0", "#00f0ff"], edge: "#54f5ff",
      music: { roots: [65.41, 58.27, 77.78, 55.0], arp: [0, 3, 7, 12, 15, 12, 7, 3], bpmBase: 124, bassWave: "sawtooth", arpWave: "square" }
    },
    {
      id: "grid-3", name: "Ядро сетки", stage: "grid3x3", mode: "grid3x3", trackNum: 3, requires: "grid-2", goal: 800, startPhase: 0.02, speed: 15.5, topSpeed: Infinity, acceleration: 0.31, gap: 1.02,
      stars: { coins: 32, score: 1450, rewards: [90, 130, 190] },
      sky: ["#120426", "#59136e"], sun: ["#ff5fd2", "#78f5ff"], edge: "#ff5fd2",
      music: { roots: [73.42, 65.41, 82.41, 61.74], arp: [0, 7, 10, 12, 15, 12, 10, 7], bpmBase: 130, bassWave: "sawtooth", arpWave: "square" }
    },
    {
      id: "grid3x3", name: "Сетка 3×3 · Бесконечный", stage: "grid3x3", mode: "grid3x3", requiresStageClear: "grid3x3", goal: 0, startPhase: 0.75, speed: 14, topSpeed: Infinity, acceleration: 0.28, gap: 1.05,
      sky: ["#0b0524", "#46116b"], sun: ["#ff96e0", "#00f0ff"], edge: "#00f0ff",
      music: { roots: [65.41, 65.41, 77.78, 58.27], arp: [0, 3, 7, 10, 12, 10, 7, 3], bpmBase: 126, bassWave: "sawtooth", arpWave: "square" }
    },

    // Этап 3: Туннель 360°
    {
      id: "tunnel-1", name: "Неоновый спуск", stage: "tunnel", mode: "tunnel", trackNum: 1, goal: 320, startPhase: 0.75, speed: 12.5, topSpeed: Infinity, acceleration: 0.22, gap: 1.1,
      stars: { coins: 14, stunts: 2, rewards: [60, 90, 130] },
      sky: ["#060318", "#2b0c52"], sun: ["#78f5ff", "#ff4ad7"], edge: "#78f5ff",
      music: { roots: [65.41, 49.0, 55.0, 43.65], arp: [0, 7, 12, 15, 19, 15, 12, 7], bpmBase: 118, bassWave: "sawtooth", arpWave: "triangle" }
    },
    {
      id: "tunnel-2", name: "Энерго-реактор", stage: "tunnel", mode: "tunnel", trackNum: 2, requires: "tunnel-1", goal: 580, startPhase: 0.5, speed: 14, topSpeed: Infinity, acceleration: 0.26, gap: 1.05,
      stars: { coins: 24, stunts: 4, rewards: [80, 120, 170] },
      sky: ["#140409", "#3d0c1c"], sun: ["#ffd15b", "#ff2a5f"], edge: "#ff9f43",
      music: { roots: [73.42, 55.0, 61.74, 49.0], arp: [0, 7, 10, 14, 17, 14, 10, 7], bpmBase: 124, bassWave: "sawtooth", arpWave: "triangle" }
    },
    {
      id: "tunnel-3", name: "Глитч-ядро", stage: "tunnel", mode: "tunnel", trackNum: 3, requires: "tunnel-2", goal: 850, startPhase: 0.75, speed: 15.5, topSpeed: Infinity, acceleration: 0.3, gap: 1.0,
      stars: { coins: 34, stunts: 6, rewards: [100, 150, 220] },
      sky: ["#0a0216", "#310a54"], sun: ["#c04aff", "#68ffc3"], edge: "#c04aff",
      music: { roots: [82.41, 61.74, 65.41, 55.0], arp: [0, 5, 12, 17, 19, 17, 12, 5], bpmBase: 130, bassWave: "sawtooth", arpWave: "square" }
    },
    {
      id: "tunnel", name: "Туннель 360° · Бесконечный", stage: "tunnel", mode: "tunnel", requiresStageClear: "tunnel", goal: 0, startPhase: 0.75, speed: 14, topSpeed: Infinity, acceleration: 0.28, gap: 1.05,
      sky: ["#060318", "#2b0c52"], sun: ["#78f5ff", "#ff4ad7"], edge: "#78f5ff",
      music: { roots: [65.41, 49.0, 55.0, 43.65], arp: [0, 7, 12, 15, 19, 15, 12, 7], bpmBase: 124, bassWave: "sawtooth", arpWave: "triangle" }
    },

    // Этап 4: ERROR
    {
      id: "error-1", name: "Сбой сектора", stage: "error", mode: "error", trackNum: 1, goal: 0, goalTargets: 4, startPhase: 0.75, speed: 12, topSpeed: Infinity, acceleration: 0.18, gap: 1.15,
      stars: { coins: 16, stunts: 3, rewards: [70, 100, 150] },
      sky: ["#120208", "#2d0618"], sun: ["#ff2a5f", "#00f0ff"], edge: "#ff2a5f",
      music: { roots: [46.25, 43.65, 41.2, 49.0], arp: [0, 1, 6, 7, 12, 7, 6, 1], bpmBase: 124, bassWave: "sawtooth", arpWave: "square" }
    },
    {
      id: "error-2", name: "Перегрузка ядра", stage: "error", mode: "error", trackNum: 2, requires: "error-1", goal: 0, goalTargets: 7, startPhase: 0.75, speed: 13.5, topSpeed: Infinity, acceleration: 0.2, gap: 1.12,
      stars: { coins: 28, stunts: 5, rewards: [90, 135, 195] },
      sky: ["#16020a", "#38071f"], sun: ["#ff4ad7", "#ff2a5f"], edge: "#ff4ad7",
      music: { roots: [49.0, 46.25, 43.65, 51.91], arp: [0, 1, 7, 8, 12, 8, 7, 1], bpmBase: 128, bassWave: "sawtooth", arpWave: "square" }
    },
    {
      id: "error-3", name: "Критический сбой", stage: "error", mode: "error", trackNum: 3, requires: "error-2", goal: 0, goalTargets: 10, startPhase: 0.75, speed: 15, topSpeed: Infinity, acceleration: 0.22, gap: 1.1,
      stars: { coins: 40, stunts: 8, rewards: [120, 175, 250] },
      sky: ["#1c020c", "#470824"], sun: ["#ff2a5f", "#ffd15b"], edge: "#ff2a5f",
      music: { roots: [51.91, 49.0, 46.25, 55.0], arp: [0, 1, 6, 11, 12, 11, 6, 1], bpmBase: 134, bassWave: "sawtooth", arpWave: "square" }
    },
    {
      id: "error", name: "ERROR · Бесконечный", stage: "error", mode: "error", requiresStageClear: "error", goal: 0, startPhase: 0.75, speed: 12, topSpeed: Infinity, acceleration: 0.2, gap: 1.15,
      sky: ["#120208", "#2d0618"], sun: ["#ff2a5f", "#00f0ff"], edge: "#ff2a5f",
      music: { roots: [46.25, 43.65, 41.2, 49.0], arp: [0, 1, 6, 7, 12, 7, 6, 1], bpmBase: 132, bassWave: "sawtooth", arpWave: "square" }
    },

    // Финал: Охота на призрака
    {
      id: "ghost", name: "Охота на призрака", stage: "ghost", mode: "ghost", goal: 1000, seed: 202612, startPhase: 0.48, speed: 12, topSpeed: Infinity, acceleration: 0.28, gap: 1.12,
      sky: ["#070b24", "#2a1254"], sun: ["#78f5ff", "#ff4ad7"], edge: "#78f5ff",
      music: { roots: [61.74, 49.0, 55.0, 43.65], arp: [0, 7, 12, 15, 12, 7, 3, 7], bpmBase: 120, bassWave: "sawtooth", arpWave: "triangle" }
    }
  ];
  var SKINS = [
    { id: "neon", name: "Неон", price: 0, light: "#38efff", accent: "#ff4ad7", body: "#173c64", exhaust: "#ffb04c" },
    { id: "rider-bike", name: "Светоцикл", price: 120, model: "bike", light: "#00f0ff", accent: "#ff2bd6", body: "#0c1b3a", exhaust: "#78f5ff" },
    { id: "rider-sport", name: "Синтвейв GT", price: 240, model: "sport", finish: "chrome", light: "#ff4ad7", accent: "#38efff", body: "#2c1340", exhaust: "#ff9f43" },
    { id: "rider-monster", name: "Кибер-Трак", price: 280, model: "monster", finish: "matte", light: "#9dff3a", accent: "#c04aff", body: "#182812", exhaust: "#ffe066" },
    { id: "rider-bike-blaze", name: "Байк Инферно", price: 320, model: "bike", finish: "obsidian", light: "#ff5a36", accent: "#ffd15b", body: "#320c0e", exhaust: "#ffae42" },
    { id: "rider-f1", name: "Болид Неон", price: 340, model: "formula", finish: "chrome", light: "#38efff", accent: "#b6ff3c", body: "#0f2c48", exhaust: "#9ef9ff" },
    { id: "rider-cat", name: "Катамаран X", price: 440, model: "catamaran", finish: "obsidian", light: "#54aeff", accent: "#ff4ad7", body: "#101a42", exhaust: "#78f5ff" },
    { id: "rider-ufo", name: "Тарелка НЛО", price: 460, model: "ufo", finish: "pearl", light: "#68ffc3", accent: "#38efff", body: "#14423c", exhaust: "#c4ff9c" },
    { id: "rider-monster-ice", name: "Монстр Крио", price: 520, model: "monster", finish: "chrome", light: "#d8f4ff", accent: "#5aa8ff", body: "#1b3660", exhaust: "#bfe8ff" },
    { id: "rider-sport-gold", name: "Вектор Золото", price: 580, model: "sport", finish: "obsidian", light: "#ffe08a", accent: "#ff7854", body: "#302108", exhaust: "#fff3c0" },
    { id: "rider-f1-crimson", name: "Болид Апекс", price: 620, model: "formula", finish: "pearl", light: "#ff3b6b", accent: "#ffd15b", body: "#4d1124", exhaust: "#ff8a5c" },
    { id: "rider-ufo-void", name: "Диск Пустоты", price: 760, model: "ufo", finish: "wire", light: "#cda2ff", accent: "#ff4ad7", body: "#1e0d38", exhaust: "#f3bdff" },
    { id: "rider-cat-solar", name: "Перехватчик", price: 850, model: "catamaran", finish: "wire", light: "#ffd15b", accent: "#ff3d8b", body: "#331c08", exhaust: "#fff3a4" },
    { id: "solar", name: "Солярис", price: 150, light: "#ffd15b", accent: "#ff7854", body: "#643626", exhaust: "#fff3a4" },
    { id: "ember", name: "Закат", price: 200, light: "#ff8a5c", accent: "#ff3d8b", body: "#4a1a30", exhaust: "#ffd27a", finish: "matte" },
    { id: "chrome", name: "Хром", price: 250, light: "#9ee7ff", accent: "#7a8cff", body: "#2b3a55", exhaust: "#bfe8ff", finish: "chrome" },
    { id: "violet", name: "Ультрафиолет", price: 300, light: "#cda2ff", accent: "#f953bc", body: "#422f70", exhaust: "#f3bdff" },
    { id: "obsidian", name: "Обсидиан", price: 350, light: "#ff3b6b", accent: "#ffb04c", body: "#2a0c18", exhaust: "#ff6b4a", finish: "obsidian" },
    { id: "pearl", name: "Жемчуг", price: 400, light: "#ffd1f2", accent: "#7af0ff", body: "#4a3f66", exhaust: "#fff0fb", finish: "pearl" },
    { id: "wire", name: "Контур", price: 450, light: "#b6ff3c", accent: "#38efff", body: "#0d2a10", exhaust: "#eaffa0", finish: "wire" },
    { id: "mint", name: "Аврора", price: 500, light: "#68ffc3", accent: "#54aeff", body: "#154d4d", exhaust: "#c4ff9c" },
    { id: "toxic", name: "Токсик", price: 550, light: "#9dff3a", accent: "#c04aff", body: "#17240d", exhaust: "#e6ff7a", finish: "obsidian" },
    { id: "ice", name: "Лёд", price: 600, light: "#d8f4ff", accent: "#5aa8ff", body: "#1d3a66", exhaust: "#ffffff", finish: "chrome" },
    { id: "sakura", name: "Сакура", price: 700, light: "#ff9ad5", accent: "#ffe36b", body: "#5a2a4d", exhaust: "#ffd6f0", finish: "pearl" },
    { id: "gold", name: "Кибер-золото", price: 800, light: "#ffe08a", accent: "#ff9a3c", body: "#5a4210", exhaust: "#fff3c0", finish: "chrome" },
    { id: "delta", name: "Дельта", price: 220, model: "delta", light: "#00f0ff", accent: "#ff2bd6", body: "#0b1030", exhaust: "#ff9f43" },
    { id: "delta-ir", name: "Дельта Инфра", price: 380, model: "delta", finish: "obsidian", light: "#ff4a6b", accent: "#ffd15b", body: "#2a0c18", exhaust: "#ff8a5c" },
    { id: "manta", name: "Манта", price: 420, model: "manta", finish: "chrome", light: "#7af0ff", accent: "#b48cff", body: "#1d2f58", exhaust: "#d8f4ff" },
    { id: "manta-pearl", name: "Манта Перламутр", price: 650, model: "manta", finish: "pearl", light: "#ffb3e6", accent: "#68ffc3", body: "#4a3f66", exhaust: "#fff0fb" },
    { id: "dart", name: "Стрела", price: 480, model: "dart", light: "#b6ff3c", accent: "#38efff", body: "#10280f", exhaust: "#eaffa0" },
    { id: "dart-wire", name: "Стрела Контур", price: 720, model: "dart", finish: "wire", light: "#ff9a3c", accent: "#ff3d8b", body: "#2a1408", exhaust: "#ffd27a" }
  ];

  var EFFECT_GROUPS = [
    { id: "trail", label: "След глайдера", options: [
      ["ion", "Ионные ленты", 0],
      ["comet", "Кометный хвост", 120],
      ["pulse", "Импульс", 200],
      ["off", "Выключен", 0]
    ] },
    { id: "jump", label: "Прыжок", options: [
      ["rings", "Неоновые кольца", 0],
      ["sparks", "Искры", 100],
      ["off", "Выключен", 0]
    ] },
    { id: "landing", label: "Приземление", options: [
      ["wave", "Ударная волна", 0],
      ["dust", "Световая пыль", 100],
      ["off", "Выключен", 0]
    ] },
    { id: "coin", label: "Сбор монет", options: [
      ["stars", "Золотые звёзды", 0],
      ["halo", "Вспышка", 120],
      ["off", "Выключен", 0]
    ] }
  ];
  var effectKey = (groupId, value) => `${groupId}:${value}`;
  var UPGRADE_COSTS = [40, 65, 95, 130, 175, 225, 285, 355, 440];
  var UPGRADE_DEFS = [
    { id: "magnet", name: "🧲 Магнит", label: "Длительность", unit: "с", base: 4.0, step: 0.5, maxLevel: 10, color: COL.magnet },
    { id: "nitro", name: "⚡ Нитро", label: "Длительность", unit: "с", base: 2.0, step: 0.3, maxLevel: 10, color: COL.nitro },
    { id: "shield", name: "🛡 Щит", label: "Защита после удара", unit: "с", base: 0.6, step: 0.1, maxLevel: 10, color: COL.shield }
  ];
  var upgradeVal = (def, lvl) => +(def.base + (clamp(lvl, 1, def.maxLevel) - 1) * def.step).toFixed(1);
  var PERK_DEFS = [
    { id: "classic", name: "Инженер", models: ["classic", "delta"], unlockHint: "Доступен сразу", desc: "+15% к очкам за кувырки и впритирку" },
    { id: "bike", name: "Слалом", models: ["bike"], unlockHint: "Купи любой байк", desc: "+25% к скорости смены полосы" },
    { id: "formula", name: "Спринтер", models: ["formula", "sport", "dart"], unlockHint: "Купи болид, спорткар или Стрелу", desc: "+15% к очкам за дистанцию" },
    { id: "monster", name: "Броня", models: ["monster"], unlockHint: "Купи Кибер-Трак / Монстр", desc: "Бесплатный щит на старте заезда" },
    { id: "ufo", name: "Антиграв", models: ["ufo"], unlockHint: "Купи тарелку НЛО", desc: "+15% зависание · 3×3: +25% отклик · ERROR: шире цель" },
    { id: "catamaran", name: "Сборщик", models: ["catamaran", "manta"], unlockHint: "Купи Катамаран или Манту", desc: "Пассивный микро-магнит соседней полосы" }
  ];
  var CONSUMABLE_DEFS = [
    { id: "hyperStart", name: "🚀 Гиперстарт (1 000 м)", price: 80, reqScore: 10000, color: "#ffd15b", desc: "Неуязвимый рывок на 1 000 м на старте (кнопка или H)" },
    { id: "spareShield", name: "🛡 Запасной щит", price: 35, reqScore: 0, color: COL.shield, desc: "Ручная активация щита в любой момент заезда (кнопка или E)" }
  ];
  var DAILY_REWARDS = [60, 90, 120, 160, 220, 300, 500];
  var DAILY_CHESTS = [
    { dist: 300, reward: 50 },
    { dist: 700, reward: 100 },
    { dist: 1200, reward: 200 }
  ];
  var DAILY_LEVEL = {
    id: "daily", name: "Трасса дня", goal: 0, startPhase: 0.48, speed: 12, topSpeed: Infinity, acceleration: 0.25, gap: 1.14,
    sky: ["#100826", "#541b66"], sun: ["#ffe48f", "#ff6896"], edge: "#ffd15b",
    music: { roots: [61.74, 49.0, 55.0, 43.65], arp: [0, 7, 12, 15, 12, 7, 3, 7], bpmBase: 116, bassWave: "sawtooth", arpWave: "triangle" }
  };
  var MISSION_POOL = [
    { type: "run_coins", scope: "run", base: 20, step: 8, reward: 35, fmt: (t) => `Собери ${t} монет за 1 заезд` },
    { type: "run_dist", scope: "run", base: 250, step: 80, reward: 40, fmt: (t) => `Пролети ${t} м за 1 заезд` },
    { type: "run_tricks", scope: "run", base: 2, step: 1, reward: 40, fmt: (t) => `Сделай ${t} кувырков за 1 заезд` },
    { type: "run_nearmiss", scope: "run", base: 2, step: 1, reward: 40, fmt: (t) => `Пролети впритирку ${t} раз за заезд` },
    { type: "run_powerups", scope: "run", base: 2, step: 1, reward: 40, fmt: (t) => `Подбери ${t} бонуса за 1 заезд` },
    { type: "tot_coins", scope: "total", base: 60, step: 25, reward: 45, fmt: (t) => `Собери всего ${t} монет` },
    { type: "tot_dist", scope: "total", base: 600, step: 200, reward: 45, fmt: (t) => `Пролети всего ${t} м` },
    { type: "tot_tricks", scope: "total", base: 5, step: 2, reward: 50, fmt: (t) => `Сделай всего ${t} кувырков` },
    { type: "tot_nearmiss", scope: "total", base: 5, step: 2, reward: 50, fmt: (t) => `Впритирку всего ${t} раз` },
    { type: "tot_powerups", scope: "total", base: 4, step: 2, reward: 45, fmt: (t) => `Подбери всего ${t} бонусов` },
    { type: "tot_roof", scope: "total", base: 80, step: 35, reward: 50, fmt: (t) => `Пролети ${t} м по крышам` },
    { type: "tot_runs", scope: "total", base: 3, step: 1, reward: 35, fmt: (t) => `Сыграй ${t} заездов` },
    { type: "tot_grid", scope: "total", base: 180, step: 70, reward: 55, fmt: (t) => `Пролети ${t} м в «Сетке 3×3»` }
  ];
  function todayKey(offsetDays = 0) {
    const d = new Date(Date.now() + offsetDays * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function todaySeed() {
    const d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }
  var TRAIL_POINTS = 16;
  var TRAIL_STEP = 1 / 36;


  Object.assign(window.NG, {
    deepFreeze,
    CONFIG,
    TAU,
    clamp,
    clamp2,
    smoothstep,
    laneToX,
    GRID3X3,
    POWERUP_TYPES,
    createSharedSprites,
    STAGES,
    LEVELS,
    SKINS,
    EFFECT_GROUPS,
    effectKey,
    UPGRADE_COSTS,
    UPGRADE_DEFS,
    upgradeVal,
    PERK_DEFS,
    CONSUMABLE_DEFS,
    DAILY_REWARDS,
    DAILY_CHESTS,
    DAILY_LEVEL,
    MISSION_POOL,
    todayKey,
    todaySeed,
    TRAIL_POINTS,
    TRAIL_STEP
  });
})();

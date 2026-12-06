(() => {
  window.NG = window.NG || {};
  const {
    CONFIG, TAU, clamp2, smoothstep, laneToX, GRID3X3,
    POWERUP_TYPES, EFFECT_GROUPS, TRAIL_POINTS, TRAIL_STEP,
    createSharedSprites, PERF, isPlatform, isPowerup, platformHeight
  } = window.NG;
  const { bakeReflection, setShipModel, mixHex, shipMaterials, drawShipModel } = window.NG_MODELS;
  /* ==================== Рендерер (улучшенная читаемость, скорость, всплывающие бонусы) ==================== */
  var { camera: CAM, track: TRACK, colors: COL } = CONFIG;
  var SIDES = [-1, 1];
  var HALF_TRACK = TRACK.laneWidth * TRACK.laneCount / 2;
  var PARTICLE_RAYS = Array.from({ length: 28 }, (_, i) => {
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    return { x: Math.cos(angle), y: Math.sin(angle), reach: 0.38 + i * 11 % 27 * 0.025 };
  });
  var TRAIL_SIDES = { ion: SIDES, comet: [0], pulse: SIDES };
  var TRAIL_OPACITY = [0.1, 0.22, 0.46];
  var BURST_LIFE = 0.9;
  var SPARK_OPACITY = [0.4, 0.26, 0.12];
  var TRAIL_DRIFT = 0.52;
  var DECK_PALETTES = {
    train: { roof: "#19415c", side: "#111f37", inset: "#233753", glow: "#54f5ff", trim: "#ac8bff" },
    cargo: { roof: "#65295d", side: "#34182f", inset: "#502947", glow: "#ff78d9", trim: "#ffb963" }
  };
  var ONCOMING_DECK = { roof: "#5a1628", side: "#2b0d19", inset: "#421223", glow: "#ff3b5c", trim: "#ffd15b" };
  var RAMP_ARROW = [
    [0, 0.74],
    [0.62, 0.48],
    [0.24, 0.48],
    [0.24, 0.2],
    [-0.24, 0.2],
    [-0.24, 0.48],
    [-0.62, 0.48]
  ];
  const TUBE_PREVIEW_RADIUS = 4.2;
  const TUBE_PREVIEW_SIDES = 10;
  const TUBE_PREVIEW_PROFILE = Array.from({ length: TUBE_PREVIEW_SIDES }, (_, i) => {
    const angle = Math.PI * 0.5 + (i - 0.5) * (TAU / TUBE_PREVIEW_SIDES);
    return [Math.cos(angle) * TUBE_PREVIEW_RADIUS, TUBE_PREVIEW_RADIUS - Math.sin(angle) * TUBE_PREVIEW_RADIUS];
  });
  const byTubePreviewDepth = (a, b) => b.z - a.z;

  function spark(ctx, x, y, size, height = 1.3) {
    ctx.moveTo(x - size, y);
    ctx.lineTo(x - size * 0.23, y - size * 0.27);
    ctx.lineTo(x, y - size * height);
    ctx.lineTo(x + size * 0.23, y - size * 0.27);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x + size * 0.23, y + size * 0.27);
    ctx.lineTo(x, y + size * height);
    ctx.lineTo(x - size * 0.23, y + size * 0.27);
    ctx.closePath();
  }
  function polygon(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
  }

  /* ==================== Смена дня и ночи в стиле Race the Sun ==================== */
  var DAY_STAGES = [
    {
      // 0.00 — Рассвет (приглушённый Race the Sun Dawn: сталь -> лаванда -> тёплый абрикос -> мягкий кремовый горизонт)
      sky: ["#151f3b", "#4e4166", "#ad6e58", "#d9b38c"],
      sun: ["#fff3d6", "#e8b068"],
      halo: "#d99259",
      rays: "#e6c38c",
      mountains: ["#8f6766", "#4f3e59", "#242038"],
      ridgeRim: "#d9ac7c",
      monolith: "#2c2642",
      ground: ["#3d3148", "#1e1c32", "#0d0f1f"],
      road: ["#513e57", "#25243f", "#111528"],
      fog: "#c49072",
      grid: "#a87e91",
      cloud: "#e0bfa4",
      cloudAlpha: 0.19,
      brightness: 0.54,
      night: 0.26,
      twilight: 0.92
    },
    {
      // 0.25 — День (приглушённый Race the Sun Day: комфортный синий воздух без слепящей яркости)
      sky: ["#1c4d85", "#437ba8", "#78a9c4", "#a8cde0"],
      sun: ["#fffcf0", "#ebd99b"],
      halo: "#dbe8f0",
      rays: "#e0f0fa",
      mountains: ["#5b81a1", "#3a5c80", "#1e3757"],
      ridgeRim: "#b5d9ed",
      monolith: "#284366",
      ground: ["#334f6e", "#1e324d", "#101d30"],
      road: ["#49688a", "#2a405e", "#16243b"],
      fog: "#8cb8cf",
      grid: "#7eb3d6",
      cloud: "#d8eaf5",
      cloudAlpha: 0.22,
      brightness: 0.82,
      night: 0.0,
      twilight: 0.0
    },
    {
      // 0.50 — Закат (фирменный Race the Sun Sunset: глубокий индиго -> сливовый -> янтарь -> мягкое золото)
      sky: ["#110d21", "#591d3b", "#b34427", "#d9a259"],
      sun: ["#fff2d1", "#eba84b"],
      halo: "#d96c30",
      rays: "#e0b36c",
      mountains: ["#85413e", "#421f38", "#1b1026"],
      ridgeRim: "#d98f4a",
      monolith: "#21122b",
      ground: ["#381a2f", "#1b0f23", "#0b0714"],
      road: ["#532438", "#24152d", "#100d1f"],
      fog: "#bd693c",
      grid: "#b36150",
      cloud: "#d47d53",
      cloudAlpha: 0.2,
      brightness: 0.46,
      night: 0.32,
      twilight: 0.95
    },
    {
      // 0.75 — Ночь (глубокий космос, лунный туман, максимальный контраст для неона)
      sky: ["#030612", "#080f24", "#0f1c3b", "#18294d"],
      sun: ["#dce8fa", "#7097e0"],
      halo: "#5e86d9",
      rays: "#7ea2e6",
      mountains: ["#14203d", "#0d142b", "#070a1a"],
      ridgeRim: "#5577b3",
      monolith: "#0a0f21",
      ground: ["#0c1329", "#070c1d", "#040610"],
      road: ["#101833", "#0b1127", "#050917"],
      fog: "#18294d",
      grid: "#4c6cb8",
      cloud: "#4b689e",
      cloudAlpha: 0.08,
      brightness: 0.12,
      night: 1.0,
      twilight: 0.0
    }
  ];
  // Промежуточные стадии: 8 ключевых палитр вместо 4 — переходы богаче и плавнее
  (function expandDayStages() {
    const mixStage = (A, B, t) => {
      const out = {};
      for (const k of Object.keys(A)) {
        const a = A[k], b = B[k];
        if (Array.isArray(a)) out[k] = a.map((v, i) => mixHex(v, b[i], t));
        else if (typeof a === "string") out[k] = mixHex(a, b, t);
        else out[k] = a + (b - a) * t;
      }
      return out;
    };
    const base = DAY_STAGES.slice();
    const extra = [
      // между рассветом и днём: золотое утро
      { sky: ["#22397a", "#6a7aa6", "#e0a98a", "#f6d9a2"], halo: "#f0b878", fog: "#d9a982", cloud: "#f2cfae", ridgeRim: "#f0c590", twilight: 0.45 },
      // между днём и закатом: золотой час
      { sky: ["#24468a", "#7570a0", "#e58f55", "#f5c880"], halo: "#f0a05a", fog: "#d99c68", cloud: "#f0b98a", ridgeRim: "#eaa96a", twilight: 0.5 },
      // между закатом и ночью: фиолетовые сумерки
      { sky: ["#0a0820", "#2a1648", "#6a2a58", "#a9505e"], halo: "#b25068", fog: "#7a3a58", cloud: "#8a4a72", ridgeRim: "#a4587a", twilight: 0.55 },
      // между ночью и рассветом: предрассветная лаванда
      { sky: ["#050a1c", "#12193d", "#3c2e5e", "#80587a"], halo: "#8a68a0", fog: "#4a3a66", cloud: "#6a5a90", ridgeRim: "#8a6aa0", twilight: 0.45 }
    ];
    DAY_STAGES.length = 0;
    for (let i = 0; i < 4; i++) {
      const mid = mixStage(base[i], base[(i + 1) % 4], 0.5);
      Object.assign(mid, extra[i]);
      DAY_STAGES.push(base[i], mid);
    }
  })();
  var lerpNum = (a, b, t) => a + (b - a) * t;
  function hexAlpha(hex, alpha) {
    const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    return hex + a.toString(16).padStart(2, "0");
  }
  function sampleDayPalette(phase, level) {
    const p = ((phase % 1) + 1) % 1;
    const scaled = p * 8;
    const i0 = Math.floor(scaled) % 8;
    const i1 = (i0 + 1) % 8;
    const t = smoothstep(scaled - Math.floor(scaled));
    const A = DAY_STAGES[i0];
    const B = DAY_STAGES[i1];
    const blend = (a, b) => mixHex(a, b, t);
    const levelTint = level ? 0.1 : 0;
    const sky0 = level ? mixHex(blend(A.sky[0], B.sky[0]), level.sky[0], levelTint) : blend(A.sky[0], B.sky[0]);
    const sky1 = blend(A.sky[1], B.sky[1]);
    const sky2 = blend(A.sky[2], B.sky[2]);
    const sky3 = blend(A.sky[3], B.sky[3]);
    return {
      phase: p,
      sky: [sky0, sky1, sky2, sky3],
      sun: [blend(A.sun[0], B.sun[0]), blend(A.sun[1], B.sun[1])],
      halo: blend(A.halo, B.halo),
      rays: blend(A.rays, B.rays),
      mountains: [blend(A.mountains[0], B.mountains[0]), blend(A.mountains[1], B.mountains[1]), blend(A.mountains[2], B.mountains[2])],
      ridgeRim: blend(A.ridgeRim, B.ridgeRim),
      monolith: blend(A.monolith, B.monolith),
      ground: [blend(A.ground[0], B.ground[0]), blend(A.ground[1], B.ground[1]), blend(A.ground[2], B.ground[2])],
      road: [blend(A.road[0], B.road[0]), blend(A.road[1], B.road[1]), blend(A.road[2], B.road[2])],
      fog: blend(A.fog, B.fog),
      grid: blend(A.grid, B.grid),
      cloud: blend(A.cloud, B.cloud),
      cloudAlpha: lerpNum(A.cloudAlpha, B.cloudAlpha, t),
      brightness: lerpNum(A.brightness, B.brightness, t),
      night: lerpNum(A.night, B.night, t),
      twilight: lerpNum(A.twilight, B.twilight, t),
      celestialX: 0.5
    };
  }
  function timeOfDayLabel(phase) {
    const p = ((phase % 1) + 1) % 1;
    if (p < 0.12 || p >= 0.92) return "🌅 Рассвет";
    if (p < 0.39) return "☀ День";
    if (p < 0.54) return "🌇 Закат";
    if (p < 0.62) return "🌆 Сумерки";
    return "🌙 Ночь";
  }


  var SORT_SINGLES = (a, b) => {
    if (Math.abs(a.z - b.z) > 0.05) return b.z - a.z;
    if (Math.abs(b.distSq - a.distSq) > 1e-3) return b.distSq - a.distSq;
    return a.isPickup - b.isPickup;
  };
  var ROAD_EDGE_SPECS = [
    [0.29, 0.14, true],
    [0.098, 0.9, true],
    [0.025, 0.75, false]
  ];
  var Renderer = class {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.background = document.createElement("canvas");
      this.reflection = document.createElement("canvas");
      const shared = createSharedSprites();
      this.coin = shared.coin;
      this.powerupSprites = shared.powerups;
      this.favicon = document.getElementById("game-icon");
      this.level = null;
      this.skin = null;
      this.camX = 0;
      this.safeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
      this.skyGeom = null;
      this.lastSkyPhase = -1;
      this.lastSkyTime = -1;
      this.dayPalette = sampleDayPalette(0.45, null);
      this.roadSheen = null;
      this.warmWash = null;
      this._platforms = [];
      this._singles = [];
      this._singlePool = [];
      this._tubePreview = [];
      this._tubePreviewPool = [];
      this._platformPool = [];
      this.pylonSprite = null;
      this._rampPts = new Array(RAMP_ARROW.length * 2);
      this._trailX0 = new Float32Array(TRAIL_POINTS + 1);
      this._trailY0 = new Float32Array(TRAIL_POINTS + 1);
      this._trailX1 = new Float32Array(TRAIL_POINTS + 1);
      this._trailY1 = new Float32Array(TRAIL_POINTS + 1);
      this._trailBand = new Int8Array(TRAIL_POINTS + 1);
      this._trailSkip = new Uint8Array(TRAIL_POINTS + 1);
      this._sortPlatforms = (a, b) => Math.abs(b.item.x - this.camX) - Math.abs(a.item.x - this.camX);
      this.hudFont = '700 24px system-ui, sans-serif';
      this.hudSubFont = '600 15px system-ui, sans-serif';
      this.popupFont = '700 16px system-ui, sans-serif';
      this.hudFontSize = 24;
      this.hudSubFontSize = 15;
      this.hudPad = 16;
      this.resetCamera();
      this.createSprites();
      this.resize();
    }
    updateSafeInsets() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const cs = getComputedStyle(parent);
      this.safeInsets = {
        top: parseFloat(cs.getPropertyValue("--safe-top")) || 0,
        right: parseFloat(cs.getPropertyValue("--safe-right")) || 0,
        bottom: parseFloat(cs.getPropertyValue("--safe-bottom")) || 0,
        left: parseFloat(cs.getPropertyValue("--safe-left")) || 0
      };
    }
    resize() {
      this.updateSafeInsets();
      const w = Math.max(1, this.canvas.clientWidth);
      const h = Math.max(1, this.canvas.clientHeight);
      const ratio = Math.min(window.devicePixelRatio || 1, PERF.maxDpr, Math.sqrt(PERF.pixels / (w * h))) * PERF.resolutionScale;
      const pixelsW = Math.max(1, Math.round(w * ratio));
      const pixelsH = Math.max(1, Math.round(h * ratio));
      if (this.width === w && this.height === h && this.canvas.width === pixelsW && this.canvas.height === pixelsH && this.skyScaleApplied === PERF.skyScale) return;
      this.skyScaleApplied = PERF.skyScale;
      this.width = w;
      this.height = h;
      this.horizon = h * CAM.horizonRatio;
      this.baseFocal = Math.min(w * CAM.focalByWidth, h * CAM.focalByHeight);
      this.canvas.width = pixelsW;
      this.canvas.height = pixelsH;
      this.ctx.setTransform(pixelsW / w, 0, 0, pixelsH / h, 0, 0);
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = "high";
      const minDim = Math.min(w, h);
      this.hudPad = Math.max(12, minDim * 0.034);
      this.hudFontSize = clamp2(Math.round(minDim * 0.048), 18, 34);
      this.hudSubFontSize = Math.round(this.hudFontSize * 0.61);
      this.hudFont = `700 ${this.hudFontSize}px system-ui, sans-serif`;
      this.hudSubFont = `600 ${this.hudSubFontSize}px system-ui, sans-serif`;
      this.popupFont = `700 ${clamp2(Math.round(minDim * 0.028), 13, 20)}px system-ui, sans-serif`;
      this.cacheBackground();
    }
    resetCamera() {
      this.roofHeight = 0;
      this.cameraLift = 0;
      this.smoothCamY = CAM.height;
    }
    updateCamera(player, dt, isGrid = false) {
      const previousRoof = player.isAirborne ? this.roofHeight : 0;
      this.roofHeight = isGrid ? 0 : Math.max(0, Math.min(player.y, Math.max(previousRoof, player.surfaceHeight)));
      const rate = this.roofHeight > this.cameraLift ? CAM.roofRiseRate : CAM.roofFallRate;
      this.cameraLift += (this.roofHeight - this.cameraLift) * (1 - Math.exp(-rate * dt));
      if (Math.abs(this.cameraLift - this.roofHeight) < 1e-3) this.cameraLift = this.roofHeight;
      const targetY = isGrid ? (2.85 + player.y * 0.56) : (CAM.height + this.cameraLift * CAM.roofLift);
      this.smoothCamY += (targetY - this.smoothCamY) * (1 - Math.exp(-10 * dt));
      if (Math.abs(this.smoothCamY - targetY) < 1e-3) this.smoothCamY = targetY;
    }
    setLevel(level) {
      if (this.level === level) return;
      this.level = level;
      this.createPylonSprite(level.edge);
      this.createShoulderSprite(level.edge);
      this.cacheBackground();
    }
    setSkin(skin) {
      if (this.skin === skin) return;
      this.skin = skin;
      setShipModel(skin.model || "classic");
      this.ship = shipMaterials(skin);
      bakeReflection(this.reflection, skin.light);
      if (this.favicon) {
        const icon = document.createElement("canvas");
        icon.width = icon.height = 64;
        const ctx = icon.getContext("2d");
        ctx.fillStyle = "#080c23";
        ctx.beginPath();
        ctx.arc(32, 32, 30, 0, TAU);
        ctx.fill();
        drawShipModel(ctx, 32, 32, 51, this.ship, { view: -1.15, yaw: -0.13 });
        this.favicon.href = icon.toDataURL();
      }
    }
    getEdgeFlashSprite(col) {
      const cache = this._edgeFlash || (this._edgeFlash = new Map());
      let c = cache.get(col);
      if (c) return c;
      c = document.createElement("canvas");
      c.width = 128;
      c.height = 4;
      const g = c.getContext("2d");
      const grad = g.createLinearGradient(0, 0, 128, 0);
      grad.addColorStop(0, col);
      grad.addColorStop(1, col + "00");
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 4);
      if (cache.size > 12) cache.clear();
      cache.set(col, c);
      return c;
    }
    buildParallax() {
      const w = this.width, h = this.height, top = this.horizon;
      let seed = 777;
      const rnd = () => { seed = Math.imul(seed, 1664525) + 1013904223 >>> 0; return seed / 4294967296; };
      const ratio = this.canvas.width / w;
      const pw = Math.ceil(w * 1.3), ph = Math.ceil(top);
      this.parallax = [
        { k: 0.012, n: 70, size: 0.8, alpha: 0.5, tw: 1.3, col: "#bcd6ff" },
        { k: 0.03, n: 38, size: 1.3, alpha: 0.75, tw: 2.1, col: "#e8f2ff" },
        { k: 0.06, n: 14, size: 2.0, alpha: 0.95, tw: 3.0, col: "#ffffff" }
      ].map((L) => {
        const c = document.createElement("canvas");
        c.width = Math.ceil(pw * ratio);
        c.height = Math.max(1, Math.ceil(ph * ratio));
        const g = c.getContext("2d");
        g.scale(ratio, ratio);
        g.fillStyle = L.col;
        for (let i = 0; i < L.n; i++) {
          const x = rnd() * pw, y = rnd() * ph * 0.9, r = L.size * (0.6 + rnd() * 0.7);
          g.globalAlpha = 0.5 + rnd() * 0.5;
          g.beginPath();
          g.arc(x, y, r * 0.5, 0, TAU);
          g.fill();
        }
        return { ...L, canvas: c, pw, ph };
      });
    }
    drawParallaxStars(frame, night) {
      const ctx = this.ctx, w = this.width;
      const tilt = frame.reducedMotion ? 0 : (frame.player?.tilt || 0);
      const drift = (this.camX || 0) * w + tilt * w * 0.6;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < this.parallax.length; i++) {
        const L = this.parallax[i];
        const slack = L.pw - w;
        let x = slack * 0.5 - drift * L.k * 6;
        x = Math.max(-slack, Math.min(0, x - slack * 0.5)) ;
        ctx.globalAlpha = night * L.alpha * (0.78 + 0.22 * Math.sin(frame.time * L.tw + i * 1.7));
        ctx.drawImage(L.canvas, x, 0, L.pw, L.ph);
      }
      ctx.restore();
    }
    cacheBackground() {
      if (!this.level) return;
      this.buildParallax();
      const { width: w, height: h, horizon, level } = this;
      this.background.width = Math.max(1, Math.round(this.canvas.width * PERF.skyScale));
      this.background.height = Math.max(1, Math.round(this.canvas.height * PERF.skyScale));
      const radius = Math.min(w, h) * (level.id === "orbit" ? 0.165 : 0.19);
      const cx = w / 2;
      let seed = 2026;
      const random = () => {
        seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
        return seed / 4294967296;
      };
      const stars = Array.from({ length: 92 }, () => ({
        x: random() * w,
        y: random() * horizon * 0.92,
        size: 0.65 + random() * 1.4,
        alpha: 0.28 + random() * 0.65,
        twinkleSpeed: 1.4 + random() * 3.2,
        twinkleOffset: random() * TAU
      }));
      const brightStars = Array.from({ length: 12 }, () => ({
        x: w * (0.05 + random() * 0.9),
        y: horizon * (0.06 + random() * 0.62),
        size: h * (15e-4 + random() * 28e-4),
        phase: random() * TAU
      }));
      // Тонкие вытянутые облачные полосы в стиле Race the Sun
      const clouds = Array.from({ length: 7 }, (_, i) => ({
        baseX: (i / 7 + random() * 0.1) % 1,
        y: horizon * (0.2 + (i % 3) * 0.21 + random() * 0.08),
        rx: w * (0.16 + random() * 0.14),
        ry: h * (0.008 + random() * 0.011),
        speed: 0.005 + random() * 0.007
      }));
      // Чёткие угловатые low-poly хребты (меньше вершин -> чистая геометрия Race the Sun)
      const ridgeSpecs = [
        { height: h * 0.115, steps: 18 },
        { height: h * 0.078, steps: 22 },
        { height: h * 0.044, steps: 26 }
      ];
      const ridges = ridgeSpecs.map(({ height, steps }) => {
        const pts = [];
        for (let i = 0; i <= steps; i++) {
          const fraction = i / steps;
          const valley = smoothstep(Math.abs(fraction - 0.5) * 4.2);
          const peak = (0.25 + random() * 0.75) * (0.2 + 0.8 * valley);
          pts.push([fraction * w, horizon - height * peak]);
        }
        return pts;
      });
      // Минималистичные геометрические монолиты и шпили на горизонте (как в Race the Sun)
      const monoliths = [];
      for (let i = 0; i < 16; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const distFromCenter = 0.09 + random() * 0.4;
        const x = cx + side * w * distFromCenter;
        const bw = w * (0.007 + random() * 0.012);
        const bh = h * (0.022 + random() * 0.055) * (0.55 + distFromCenter);
        const shape = i % 3; // 0: обелиск со скошенной вершиной, 1: пирамидальный шпиль, 2: строгая башня
        monoliths.push({ x, bw, bh, shape, slant: (random() - 0.5) * bh * 0.32, lit: i % 2 === 0 });
      }
      // Запекаем Path2D для гор и монолитов
      const hasPath2D = typeof Path2D !== "undefined";
      let ridgeFillPaths = null, ridgeStrokePaths = null, monolithPath = null, monolithLitPath = null;
      if (hasPath2D) {
        ridgeFillPaths = ridges.map((pts) => {
          const p2 = new Path2D();
          p2.moveTo(0, horizon);
          for (let i = 0; i < pts.length; i++) p2.lineTo(pts[i][0], pts[i][1]);
          p2.lineTo(w, horizon);
          p2.closePath();
          return p2;
        });
        ridgeStrokePaths = ridges.slice(0, 2).map((pts) => {
          const p2 = new Path2D();
          p2.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) p2.lineTo(pts[i][0], pts[i][1]);
          return p2;
        });
        monolithPath = new Path2D();
        monolithLitPath = new Path2D();
        for (let i = 0; i < monoliths.length; i++) {
          const m = monoliths[i];
          const l = m.x - m.bw * 0.5, r = m.x + m.bw * 0.5, top = horizon - m.bh;
          if (m.shape === 1) {
            monolithPath.moveTo(l, horizon);
            monolithPath.lineTo(m.x, top);
            monolithPath.lineTo(r, horizon);
          } else if (m.shape === 0) {
            monolithPath.moveTo(l, horizon);
            monolithPath.lineTo(l, top + Math.max(0, m.slant));
            monolithPath.lineTo(r, top + Math.max(0, -m.slant));
            monolithPath.lineTo(r, horizon);
          } else {
            monolithPath.moveTo(l, horizon);
            monolithPath.lineTo(l, top);
            monolithPath.lineTo(r, top);
            monolithPath.lineTo(r, horizon);
          }
          monolithPath.closePath();
          if (m.lit) monolithLitPath.rect(m.x - 0.75, top + m.bh * 0.18, 1.5, m.bh * 0.24);
        }
      }
      // Запекаем звёздное небо в 3 offscreen-слоя (сохраняем мерцание через разную прозрачность слоёв)
      const bgScaleX = this.background.width / w;
      const bgScaleY = this.background.height / h;
      const starW = this.background.width;
      const starH = Math.max(1, Math.ceil(horizon * bgScaleY));
      const starLayers = [0, 1, 2].map((layerIdx) => {
        const sc = document.createElement("canvas");
        sc.width = starW;
        sc.height = starH;
        const sctx = sc.getContext("2d");
        sctx.setTransform(bgScaleX, 0, 0, bgScaleY, 0, 0);
        sctx.fillStyle = "#dceeff";
        for (let i = layerIdx; i < stars.length; i += 3) {
          const s = stars[i];
          sctx.globalAlpha = s.alpha;
          sctx.fillRect(s.x, s.y, s.size, s.size);
        }
        for (let i = layerIdx; i < brightStars.length; i += 3) {
          const s = brightStars[i];
          sctx.globalAlpha = 0.7;
          sctx.fillStyle = "#a6caff";
          sctx.fillRect(s.x - s.size, s.y - 0.42, s.size * 2, 0.84);
          sctx.fillRect(s.x - 0.42, s.y - s.size, 0.84, s.size * 2);
          sctx.fillStyle = "#ffffff";
          sctx.fillRect(s.x - 0.75, s.y - 0.75, 1.5, 1.5);
        }
        return sc;
      });
      // Запекаем спрайт луны (диск + моря + кант)
      const moonR = radius * 0.78;
      const moonScale = Math.max(bgScaleX, bgScaleY);
      const moonPad = Math.max(4, moonR * 0.12);
      const moonHalf = moonR + moonPad;
      const moonSprite = document.createElement("canvas");
      moonSprite.width = moonSprite.height = Math.max(16, Math.ceil(moonHalf * 2 * moonScale));
      const mctx = moonSprite.getContext("2d");
      mctx.setTransform(moonSprite.width / (moonHalf * 2), 0, 0, moonSprite.height / (moonHalf * 2), 0, 0);
      const mc = moonHalf;
      const mGrad = mctx.createRadialGradient(mc - moonR * 0.24, mc - moonR * 0.22, moonR * 0.08, mc, mc, moonR);
      mGrad.addColorStop(0, "#f5faff");
      mGrad.addColorStop(0.68, "#d4e6ff");
      mGrad.addColorStop(1, "#8cb0f0");
      mctx.fillStyle = mGrad;
      mctx.beginPath();
      mctx.arc(mc, mc, moonR, 0, TAU);
      mctx.fill();
      mctx.fillStyle = "#6c8cc730";
      for (const [dx, dy, cr] of [[-0.24, -0.1, 0.2], [0.22, 0.18, 0.16], [0.12, -0.26, 0.11], [-0.1, 0.28, 0.1]]) {
        mctx.beginPath();
        mctx.arc(mc + moonR * dx, mc + moonR * dy, moonR * cr, 0, TAU);
        mctx.fill();
      }
      mctx.strokeStyle = "#eaf4ff6b";
      mctx.lineWidth = Math.max(1, moonR * 0.022);
      mctx.beginPath();
      mctx.arc(mc, mc, moonR, 0, TAU);
      mctx.stroke();
      this.skyGeom = {
        radius, cx, stars, brightStars, clouds, ridges, monoliths,
        ridgeFillPaths, ridgeStrokePaths, monolithPath, monolithLitPath,
        starLayers, moonSprite, moonHalf
      };
      this.edgeGlow = this.ctx.createLinearGradient(0, horizon, 0, h);
      this.edgeGlow.addColorStop(0, level.edge + "10");
      this.edgeGlow.addColorStop(0.4, level.edge + "22");
      this.edgeGlow.addColorStop(1, level.edge + "3e");
      this.laneFade = this.ctx.createLinearGradient(0, horizon, 0, h);
      this.laneFade.addColorStop(0, "#b8dcff16");
      this.laneFade.addColorStop(0.45, "#b8dcff45");
      this.laneFade.addColorStop(1, "#ddecff9c");
      this.lastSkyPhase = -1;
      this.lastSkyTime = -1;
      this.updateDaySky(this.dayPalette?.phase ?? 0.45, 0, true);
    }
    updateDaySky(dayPhase, time, force = false) {
      if (!this.level || !this.skyGeom) return;
      const p = ((dayPhase % 1) + 1) % 1;
      const dPhase = Math.abs(p - this.lastSkyPhase);
      const wrapDiff = Math.min(dPhase, 1 - dPhase);
      if (!force && (wrapDiff < 0.0005 || (this.lastSkyTime >= 0 && time >= this.lastSkyTime && time - this.lastSkyTime < PERF.skyInterval))) return;
      this.lastSkyPhase = p;
      this.lastSkyTime = time;
      const pal = sampleDayPalette(p, this.level);
      this.dayPalette = pal;

      const { width: w, height: h, horizon, level } = this;
      const { radius, cx, ridges, monoliths, ridgeFillPaths, ridgeStrokePaths, monolithPath, monolithLitPath, starLayers, moonSprite, moonHalf } = this.skyGeom;
      const ctx = this.background.getContext("2d", { alpha: false });
      ctx.setTransform(this.background.width / w, 0, 0, this.background.height / h, 0, 0);

      // 1. Четырёхступенчатое атмосферное небо Race the Sun
      const sky = ctx.createLinearGradient(0, 0, 0, horizon);
      sky.addColorStop(0, pal.sky[0]);
      sky.addColorStop(0.22, mixHex(pal.sky[0], pal.sky[1], 0.7));
      sky.addColorStop(0.4, pal.sky[1]);
      sky.addColorStop(0.58, mixHex(pal.sky[1], pal.sky[2], 0.55));
      sky.addColorStop(0.76, pal.sky[2]);
      sky.addColorStop(0.9, mixHex(pal.sky[2], pal.sky[3], 0.6));
      sky.addColorStop(1, pal.sky[3]);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, horizon + 1);
      // Тёплая полоса у горизонта на рассвете и закате
      if (pal.twilight > 0.05) {
        const band = ctx.createLinearGradient(0, horizon * 0.55, 0, horizon);
        band.addColorStop(0, hexAlpha(pal.halo, 0));
        band.addColorStop(0.7, hexAlpha(pal.halo, 0.2 * pal.twilight));
        band.addColorStop(1, hexAlpha(mixHex(pal.halo, "#ffd89a", 0.5), 0.34 * pal.twilight));
        ctx.fillStyle = band;
        ctx.fillRect(0, horizon * 0.55, w, horizon * 0.45 + 1);
      }

      // 2. Звёзды (3 запечённых слоя с разной фазой мерцания)
      const starAlpha = smoothstep((pal.night - 0.15) / 0.65);
      if (starAlpha > 0.01 && starLayers) {
        const starDrawH = horizon;
        ctx.globalAlpha = starAlpha * (0.68 + 0.32 * Math.sin(time * 1.9));
        ctx.drawImage(starLayers[0], 0, 0, w, starDrawH);
        ctx.globalAlpha = starAlpha * (0.68 + 0.32 * Math.sin(time * 2.7 + 2.1));
        ctx.drawImage(starLayers[1], 0, 0, w, starDrawH);
        ctx.globalAlpha = starAlpha * (0.68 + 0.32 * Math.sin(time * 3.4 + 4.2));
        ctx.drawImage(starLayers[2], 0, 0, w, starDrawH);
        ctx.globalAlpha = 1;
      }

      // 3. Солнце в стиле Race the Sun + сумеречный промежуток (ореол медленно угасает после захода диска)
      const sunAngle = p * TAU;
      const sunElev = Math.sin(sunAngle);
      const celestialR = radius * 0.78;
      const sx = cx - Math.cos(sunAngle) * w * 0.2;
      const sy = horizon - sunElev * horizon * 0.6 - celestialR * 0.06;
      const mx = cx + Math.cos(sunAngle) * w * 0.2;
      const sunHaloVis = smoothstep((sunElev + 0.46) / 0.52); // Вечерний ореол плавно гаснет до sunElev = -0.46
      const sunDiscVis = smoothstep((sunElev + 0.22) / 0.26); // Диск уходит за горизонт раньше ореола
      const moonElev = -sunElev;
      // Пауза между закатом и восходом луны: лунный ореол начинает просыпаться, когда вечерний почти угас
      const moonHaloVis = smoothstep((moonElev - 0.24) / 0.34);
      const moonRise = clamp2((moonElev - 0.36) / 0.64, 0, 1);
      const moonDiscVis = smoothstep((moonElev - 0.36) / 0.16);
      const my = horizon + celestialR * 0.92 - moonRise * (horizon * 0.6 + celestialR * 0.98);
      const mHaloY = Math.min(horizon + celestialR * 0.18, my);

      // Плавный перенос точки блика с заходящего солнца на восходящую луну
      const blendToMoon = smoothstep((moonElev - 0.2) / 0.32);
      const celestialX = lerpNum(sx, mx, blendToMoon);

      if (sunHaloVis > 0.005) {
        const sunR = celestialR;
        const haloY = Math.min(horizon + sunR * 0.15, sy);

        // Многослойное атмосферное рассеяние Race the Sun (вечерний/утренний солнечный ореол)
        const outerHalo = ctx.createRadialGradient(sx, haloY, sunR * 0.45, sx, haloY, sunR * 4.5);
        outerHalo.addColorStop(0, hexAlpha(pal.halo, 0.38 * sunHaloVis));
        outerHalo.addColorStop(0.28, hexAlpha(pal.halo, 0.18 * sunHaloVis));
        outerHalo.addColorStop(0.62, hexAlpha(pal.halo, 0.055 * sunHaloVis));
        outerHalo.addColorStop(1, hexAlpha(pal.halo, 0));
        ctx.fillStyle = outerHalo;
        ctx.fillRect(0, 0, w, horizon);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, horizon);
        ctx.clip();

        // Мягкие веерные солнечные лучи (угасают вместе с вечерним ореолом)
        if (pal.twilight > 0.05) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const rayLen = Math.max(w, h) * 0.66;
          for (let i = 0; i < 9; i++) {
            const baseA = -Math.PI + (i + 0.5) * (Math.PI / 9);
            const sway = Math.sin(time * 0.24 + i * 1.41) * 0.028;
            const a = baseA + sway;
            const spread = 0.036 + (i % 3) * 0.018;
            const pulse = 0.68 + 0.32 * Math.sin(time * 0.55 + i * 1.9);
            const rGrad = ctx.createLinearGradient(sx, haloY, sx + Math.cos(a) * rayLen, haloY + Math.sin(a) * rayLen);
            rGrad.addColorStop(0, hexAlpha(pal.rays, 0.095 * pal.twilight * sunHaloVis * pulse));
            rGrad.addColorStop(0.42, hexAlpha(pal.rays, 0.028 * pal.twilight * sunHaloVis * pulse));
            rGrad.addColorStop(1, hexAlpha(pal.rays, 0));
            ctx.fillStyle = rGrad;
            ctx.beginPath();
            ctx.moveTo(sx, haloY);
            ctx.lineTo(sx + Math.cos(a - spread) * rayLen, haloY + Math.sin(a - spread) * rayLen);
            ctx.lineTo(sx + Math.cos(a + spread) * rayLen, haloY + Math.sin(a + spread) * rayLen);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        }

        // Тонкое атмосферное кольцо-гало и анаморфный блик
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const ringPulse = 1 + 0.018 * Math.sin(time * 1.6);
        const haloRing = ctx.createRadialGradient(sx, haloY, sunR * 0.9, sx, haloY, sunR * 2.25 * ringPulse);
        haloRing.addColorStop(0, hexAlpha(pal.rays, 0.32 * sunHaloVis));
        haloRing.addColorStop(0.32, hexAlpha(pal.sun[1], 0.17 * sunHaloVis));
        haloRing.addColorStop(0.68, hexAlpha(pal.halo, 0.06 * sunHaloVis));
        haloRing.addColorStop(1, hexAlpha(pal.halo, 0));
        ctx.fillStyle = haloRing;
        ctx.beginPath();
        ctx.arc(sx, haloY, sunR * 2.25 * ringPulse, 0, TAU);
        ctx.fill();

        if (pal.twilight > 0.1) {
          const flareW = sunR * (3.6 + pal.twilight * 1.8);
          const flareH = sunR * 0.16;
          const flare = ctx.createLinearGradient(sx - flareW, haloY, sx + flareW, haloY);
          flare.addColorStop(0, hexAlpha(pal.rays, 0));
          flare.addColorStop(0.35, hexAlpha(pal.rays, 0.11 * pal.twilight * sunHaloVis));
          flare.addColorStop(0.5, hexAlpha("#fff7df", 0.24 * pal.twilight * sunHaloVis));
          flare.addColorStop(0.65, hexAlpha(pal.rays, 0.11 * pal.twilight * sunHaloVis));
          flare.addColorStop(1, hexAlpha(pal.rays, 0));
          ctx.fillStyle = flare;
          ctx.beginPath();
          ctx.ellipse(sx, haloY, flareW, flareH, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();

        // Сам солнечный диск (уходит за горизонт, оставляя угасающий вечерний ореол)
        if (sunDiscVis > 0.005) {
          const sunDisc = ctx.createRadialGradient(sx, sy - sunR * 0.1, sunR * 0.08, sx, sy, sunR);
          sunDisc.addColorStop(0, "#fffdf5");
          sunDisc.addColorStop(0.58, pal.sun[0]);
          sunDisc.addColorStop(0.88, pal.sun[1]);
          sunDisc.addColorStop(1, pal.halo);
          ctx.globalAlpha = sunDiscVis;
          ctx.fillStyle = sunDisc;
          ctx.beginPath();
          ctx.arc(sx, sy, sunR, 0, TAU);
          ctx.fill();

          ctx.strokeStyle = hexAlpha("#fff9e6", 0.52 * sunDiscVis);
          ctx.lineWidth = Math.max(1, sunR * 0.025);
          ctx.stroke();
        }

        ctx.restore();
        ctx.globalAlpha = 1;
      }

      // 4. Луна (сначала медленно проявляется лунный ореол у горизонта, затем плавно восходит диск того же размера)
      if (moonHaloVis > 0.005) {
        const moonR = celestialR;

        // Медленно нарастающий серебристо-голубой лунный ореол
        const mHalo = ctx.createRadialGradient(mx, mHaloY, moonR * 0.35, mx, mHaloY, moonR * 4.0);
        mHalo.addColorStop(0, hexAlpha("#c4deff", 0.3 * moonHaloVis));
        mHalo.addColorStop(0.38, hexAlpha("#7aa6ff", 0.13 * moonHaloVis));
        mHalo.addColorStop(0.72, hexAlpha("#4c78d9", 0.04 * moonHaloVis));
        mHalo.addColorStop(1, hexAlpha("#4c78d9", 0));
        ctx.fillStyle = mHalo;
        ctx.fillRect(0, 0, w, horizon);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, horizon);
        ctx.clip();

        // Тонкий лунный разлив вдоль горизонта при восходе
        if (moonRise < 0.45) {
          const riseGlow = (1 - moonRise / 0.45) * moonHaloVis;
          const mSpreadW = moonR * 3.4;
          const mHorizonGlow = ctx.createRadialGradient(mx, horizon, 0, mx, horizon, mSpreadW);
          mHorizonGlow.addColorStop(0, hexAlpha("#d4e8ff", 0.22 * riseGlow));
          mHorizonGlow.addColorStop(0.5, hexAlpha("#6e9bff", 0.08 * riseGlow));
          mHorizonGlow.addColorStop(1, hexAlpha("#6e9bff", 0));
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = mHorizonGlow;
          ctx.fillRect(0, horizon * 0.55, w, horizon * 0.46);
          ctx.restore();
        }

        if (moonDiscVis > 0.005) {
          if (level.id === "orbit") {
            ctx.save();
            ctx.translate(mx, my);
            ctx.rotate(-0.22);
            ctx.strokeStyle = hexAlpha("#cfe4ff", 0.34 * moonDiscVis);
            ctx.lineWidth = Math.max(1, moonR * 0.032);
            ctx.beginPath();
            ctx.ellipse(0, 0, moonR * 1.62, moonR * 0.28, 0, 0, TAU);
            ctx.stroke();
            ctx.restore();
          }
          ctx.globalAlpha = moonDiscVis * 0.96;
          ctx.drawImage(moonSprite, mx - moonHalf, my - moonHalf, moonHalf * 2, moonHalf * 2);
        }
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      pal.celestialX = celestialX / Math.max(1, w);

      // 5. Облака рендерятся отдельным лёгким проходом поверх кэшированного неба

      // 6. Три слоя low-poly гор с воздушной перспективой и мягкой дымкой между слоями (Path2D)
      for (let layer = 0; layer < ridges.length; layer++) {
        ctx.fillStyle = pal.mountains[layer];
        if (ridgeFillPaths) {
          ctx.fill(ridgeFillPaths[layer]);
        } else {
          const pts = ridges[layer];
          ctx.beginPath();
          ctx.moveTo(0, horizon);
          for (let i = 0; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
          ctx.lineTo(w, horizon);
          ctx.closePath();
          ctx.fill();
        }

        // Тонкий контровой солнечный блик по кромке дальнего и среднего хребта
        if (layer < 2 && (pal.twilight > 0.12 || pal.brightness > 0.7)) {
          ctx.strokeStyle = hexAlpha(pal.ridgeRim, (0.28 * pal.twilight + 0.12 * pal.brightness) * (layer === 0 ? 0.9 : 0.55));
          ctx.lineWidth = layer === 0 ? 1.4 : 1.0;
          if (ridgeStrokePaths) {
            ctx.stroke(ridgeStrokePaths[layer]);
          } else {
            const pts = ridges[layer];
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.stroke();
          }
        }

        // Слой светящейся дымки у подножия хребтов (атмосферная глубина Race the Sun)
        if (layer < 2) {
          const mistH = horizon * (layer === 0 ? 0.26 : 0.15);
          const mist = ctx.createLinearGradient(0, horizon - mistH, 0, horizon);
          mist.addColorStop(0, hexAlpha(pal.fog, 0));
          mist.addColorStop(1, hexAlpha(pal.fog, (layer === 0 ? 0.28 : 0.15) * (0.45 + 0.55 * (1 - pal.night))));
          ctx.fillStyle = mist;
          ctx.fillRect(0, horizon - mistH, w, mistH);
        }
      }

      // 7. Минималистичные геометрические монолиты на горизонте (Path2D)
      const monoColor = pal.monolith;
      const monoRimAlpha = clamp2(0.18 + pal.night * 0.7 + pal.twilight * 0.4, 0.15, 0.9);
      if (monolithPath) {
        ctx.fillStyle = monoColor;
        ctx.fill(monolithPath);
        ctx.fillStyle = hexAlpha(pal.night > 0.45 ? COL.pylon : pal.ridgeRim, monoRimAlpha * 0.65);
        ctx.fill(monolithLitPath);
      } else {
        for (let i = 0; i < monoliths.length; i++) {
          const m = monoliths[i];
          const l = m.x - m.bw * 0.5, r = m.x + m.bw * 0.5, top = horizon - m.bh;
          ctx.fillStyle = monoColor;
          ctx.beginPath();
          if (m.shape === 1) { ctx.moveTo(l, horizon); ctx.lineTo(m.x, top); ctx.lineTo(r, horizon); }
          else if (m.shape === 0) { ctx.moveTo(l, horizon); ctx.lineTo(l, top + Math.max(0, m.slant)); ctx.lineTo(r, top + Math.max(0, -m.slant)); ctx.lineTo(r, horizon); }
          else { ctx.moveTo(l, horizon); ctx.lineTo(l, top); ctx.lineTo(r, top); ctx.lineTo(r, horizon); }
          ctx.closePath();
          ctx.fill();
          if (m.lit) {
            ctx.fillStyle = hexAlpha(pal.night > 0.45 ? COL.pylon : pal.ridgeRim, monoRimAlpha * 0.65);
            ctx.fillRect(m.x - 0.75, top + m.bh * 0.18, 1.5, m.bh * 0.24);
          }
        }
      }

      // 8. Горизонтальный световой разлив (угасает вместе с вечерним ореолом солнца)
      if (sunHaloVis > 0.02 && (pal.twilight > 0.05 || pal.brightness > 0.6)) {
        const glare = ctx.createRadialGradient(sx, horizon, 0, sx, horizon, w * 0.44);
        const glareStrength = (0.18 * pal.twilight + 0.07 * pal.brightness) * sunHaloVis;
        glare.addColorStop(0, hexAlpha("#fff0c8", glareStrength));
        glare.addColorStop(0.35, hexAlpha(pal.halo, glareStrength * 0.5));
        glare.addColorStop(1, hexAlpha(pal.halo, 0));
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = glare;
        ctx.fillRect(0, horizon * 0.48, w, horizon * 0.53);
        ctx.restore();
      }

      // 9. Земля, дорога и туман горизонта в тон времени суток
      const ground = ctx.createLinearGradient(0, horizon, 0, h);
      ground.addColorStop(0, pal.ground[0]);
      ground.addColorStop(0.3, pal.ground[1]);
      ground.addColorStop(1, pal.ground[2]);
      ctx.fillStyle = ground;
      ctx.fillRect(0, horizon, w, h - horizon);

      this.roadPaint = this.ctx.createLinearGradient(0, horizon, 0, h);
      this.roadPaint.addColorStop(0, pal.road[0]);
      this.roadPaint.addColorStop(0.36, pal.road[1]);
      this.roadPaint.addColorStop(1, pal.road[2]);

      this.fog = this.ctx.createLinearGradient(0, horizon, 0, horizon + h * 0.2);
      this.fog.addColorStop(0, hexAlpha(pal.fog, 0.58));
      this.fog.addColorStop(0.45, hexAlpha(pal.fog, 0.18));
      this.fog.addColorStop(1, hexAlpha(pal.fog, 0));

      this.roadSheen = this.ctx.createLinearGradient(0, horizon, 0, h);
      this.roadSheen.addColorStop(0, hexAlpha(pal.rays, 0.17 * pal.twilight + 0.09 * (1 - pal.twilight)));
      this.roadSheen.addColorStop(0.42, hexAlpha(pal.halo, 0.07 * pal.twilight + 0.03));
      this.roadSheen.addColorStop(1, hexAlpha(pal.halo, 0));

      this.warmWash = this.ctx.createLinearGradient(0, horizon * 0.4, 0, h);
      this.warmWash.addColorStop(0, hexAlpha(pal.halo, 0.02 * pal.twilight));
      this.warmWash.addColorStop(0.32, hexAlpha(pal.rays, 0.06 * pal.twilight));
      this.warmWash.addColorStop(1, hexAlpha(pal.halo, 0.01 * pal.twilight));
    }
    createSprites() {
      // 1. Знак «СТОП» для красных барьеров (64×64)
      const stop = document.createElement("canvas");
      const SS = 3; // сверхсэмплинг текстур: чёткие грани вблизи
      stop.width = stop.height = 64 * SS;
      const sc = stop.getContext("2d");
      sc.scale(SS, SS);
      sc.lineJoin = "round";
      const cx = 32, cy = 32, sz = 25;
      polygon(sc, [
        cx - sz * 0.4, cy - sz, cx + sz * 0.4, cy - sz,
        cx + sz, cy - sz * 0.4, cx + sz, cy + sz * 0.4,
        cx + sz * 0.4, cy + sz, cx - sz * 0.4, cy + sz,
        cx - sz, cy + sz * 0.4, cx - sz, cy - sz * 0.4
      ]);
      sc.fillStyle = COL.block;
      sc.fill();
      sc.strokeStyle = "#fff1fb";
      sc.lineWidth = 2.8;
      sc.stroke();
      sc.fillStyle = "#fff1fb";
      sc.fillRect(cx - sz * 0.6, cy - sz * 0.16, sz * 1.2, sz * 0.32);
      this.stopSprite = stop;

      // 2. Спрайты стрелок препятствий (вверх/вниз для каждого цвета)
      this.arrowSprites = {};
      const makeArrow = (dir, color) => {
        const c = document.createElement("canvas");
        c.width = c.height = 64 * SS;
        const g = c.getContext("2d");
        g.scale(SS, SS);
        const s = 22;
        polygon(g, [
          32, 32 + dir * s,
          32 + s, 32 - dir * s * 0.15,
          32 + s * 0.38, 32 - dir * s * 0.15,
          32 + s * 0.38, 32 - dir * s,
          32 - s * 0.38, 32 - dir * s,
          32 - s * 0.38, 32 - dir * s * 0.15,
          32 - s, 32 - dir * s * 0.15
        ]);
        g.strokeStyle = color;
        g.lineWidth = s * 0.27;
        g.lineJoin = "round";
        g.stroke();
        g.fillStyle = "#fff5fc";
        g.fill();
        return c;
      };
      this.arrowSprites.step = makeArrow(-1, COL.step);
      this.arrowSprites.barrier = makeArrow(-1, COL.barrier);
      this.arrowSprites.beam = makeArrow(1, COL.beam);
      this.arrowSprites.train = makeArrow(-1, DECK_PALETTES.train.glow);
      this.arrowSprites.cargo = makeArrow(-1, DECK_PALETTES.cargo.glow);

      // Грани препятствий готовятся при запуске. Спрайт перекладины включает опоры.
      this.obstacleFaces = {};
      for (const [type, color, icon, iconW, iconH] of [
        ["block", COL.block, stop, 70, 65],
        ["movingBlock", COL.beam, stop, 70, 65],
        ["step", COL.step, this.arrowSprites.step, 23, 80],
        ["barrier", COL.barrier, this.arrowSprites.barrier, 40, 77],
        ["beam", COL.beam, this.arrowSprites.beam, 71, 76]
      ]) {
        const canvas = document.createElement("canvas");
        canvas.width = 96 * SS;
        canvas.height = (type === "beam" ? 128 : 96) * SS;
        const g = canvas.getContext("2d");
        g.scale(SS, SS);
        g.fillStyle = color;
        g.fillRect(0, 0, 96, 96);
        if (type === "beam") {
          g.globalAlpha = 0.55;
          g.fillRect(0, 96, 5, 32);
          g.fillRect(91, 96, 5, 32);
          g.globalAlpha = 1;
        }
        const interior = g.createLinearGradient(0, 5, 0, 92);
        interior.addColorStop(0, color + "66");
        interior.addColorStop(1, color + "10");
        g.fillStyle = "#111628";
        g.fillRect(4, 5, 88, 87);
        g.fillStyle = interior;
        g.fillRect(4, 5, 88, 87);
        const underside = type === "beam";
        g.fillStyle = color;
        g.fillRect(0, underside ? 84 : 0, 96, 12);
        g.fillStyle = "#fff4fc";
        g.fillRect(5, underside ? 91 : 2, 86, 3);
        g.imageSmoothingQuality = "high";
        g.drawImage(icon, (96 - iconW) / 2, (96 - iconH) / 2, iconW, iconH);
        this.obstacleFaces[type] = canvas;
      }

      const shadow = document.createElement("canvas");
      shadow.width = 96;
      shadow.height = 32;
      const shadowCtx = shadow.getContext("2d");
      shadowCtx.scale(1, 1 / 3);
      const falloff = shadowCtx.createRadialGradient(48, 48, 4, 48, 48, 48);
      falloff.addColorStop(0, "#020311e8");
      falloff.addColorStop(0.52, "#02031195");
      falloff.addColorStop(1, "#02031100");
      shadowCtx.fillStyle = falloff;
      shadowCtx.fillRect(0, 0, 96, 96);
      this.contactShadow = shadow;

      this.deckFaces = {};
      for (const [type, palette] of Object.entries({ ...DECK_PALETTES, oncoming: ONCOMING_DECK })) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 96 * SS;
        const g = canvas.getContext("2d");
        g.scale(SS, SS);
        g.imageSmoothingQuality = "high";
        g.fillStyle = palette.glow;
        g.fillRect(0, 0, 96, 96);
        g.fillStyle = palette.inset;
        g.fillRect(2, 2, 92, 92);
        if (type === "oncoming") {
          g.fillStyle = "#fff4c2";
          for (const x of [25, 71]) {
            g.beginPath();
            g.arc(x, 62, 12, 0, TAU);
            g.fill();
          }
          g.fillStyle = palette.glow;
          g.fillRect(14, 17, 68, 15);
        } else {
          g.drawImage(this.arrowSprites[type], 14, 14, 68, 68);
        }
        this.deckFaces[type] = canvas;
      }

      // 4. Спрайт защитной сферы щита вокруг корабля (128×128)
      const sb = document.createElement("canvas");
      sb.width = sb.height = 128;
      const sg = sb.getContext("2d");
      const grad = sg.createRadialGradient(64, 64, 26, 64, 64, 60);
      grad.addColorStop(0, "#42f5ff06");
      grad.addColorStop(0.82, "#42f5ff30");
      grad.addColorStop(1, "#42f5ff88");
      sg.fillStyle = grad;
      sg.beginPath();
      sg.arc(64, 64, 60, 0, TAU);
      sg.fill();
      sg.strokeStyle = "#9ef9ff";
      sg.globalAlpha = 0.65;
      sg.lineWidth = 2.4;
      sg.stroke();
      this.shieldBubbleSprite = sb;

      // 5. Запечённая виньетка (256×256) вместо CSS-оверлея #game-container::after
      const vig = document.createElement("canvas");
      vig.width = vig.height = 256;
      const vg = vig.getContext("2d");
      const vGrad = vg.createRadialGradient(128, 128, 70, 128, 128, 181);
      vGrad.addColorStop(0, "#03040d00");
      vGrad.addColorStop(1, "#03040d99");
      vg.fillStyle = vGrad;
      vg.fillRect(0, 0, 256, 256);
      this.vignetteSprite = vig;
    }
    sx(x, z) {
      return this.width / 2 + (x - this.camX) * this.focal / z;
    }
    sy(y, z) {
      return this.horizon + (this.camY - y) * this.focal / z;
    }
    render(frame) {
      const { ctx, width: w, height: h } = this;
      ctx.setTransform(this.canvas.width / Math.max(1, w), 0, 0, this.canvas.height / Math.max(1, h), 0, 0);
      const inMenu = frame.state === "menu";
      const lift = inMenu ? 0 : this.cameraLift;
      const speedRatio = frame.reducedMotion ? 0 : smoothstep((frame.speed - 11) / 16);
      const nitroWarp = (!inMenu && !frame.reducedMotion && frame.nitroTimer > 0) ? 0.06 : 0;
      const fovBoost = inMenu ? 1 : (1 + speedRatio * 0.065 + nitroWarp);
      const isGrid = this.level?.mode === "grid3x3" || (!inMenu && frame.portalActive);
      this.camX = inMenu ? Math.sin((frame.demoTime || 0) * 0.45) * 0.48 : frame.player.x * CAM.followX;
      this.camY = inMenu ? (isGrid ? 3.55 : CAM.height) : (this.smoothCamY ?? (isGrid ? (2.85 + frame.player.y * 0.56) : (CAM.height + lift * CAM.roofLift)));
      this.focal = (this.baseFocal / fovBoost) / (1 + lift * (frame.reducedMotion ? 0 : CAM.roofZoomOut));
      this.nearVisible = Math.max(CAM.nearZ, this.camY * this.focal / Math.max(1, h - this.horizon));
      this.updateDaySky(frame.dayPhase ?? 0.45, frame.time);
      const pal = this.dayPalette;
      ctx.globalAlpha = 1;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.miterLimit = 2;
      ctx.drawImage(this.background, 0, 0, w, h);
      if (PERF.halo && pal.night > 0.08 && this.parallax) this.drawParallaxStars(frame, pal.night);
      if (PERF.halo && pal.cloudAlpha > 0.02 && this.skyGeom) {
        const clouds = this.skyGeom.clouds;
        ctx.fillStyle = pal.cloud;
        for (let i = 0; i < clouds.length; i++) {
          const c = clouds[i];
          const x = (((c.baseX + frame.time * c.speed) % 1.36) - 0.18) * w;
          ctx.globalAlpha = pal.cloudAlpha * (i % 2 ? 0.65 : 1);
          ctx.beginPath();
          ctx.ellipse(x, c.y, c.rx, c.ry, 0, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (PERF.halo && pal.night > 0.35 && !frame.reducedMotion) this.drawShootingStar(frame.time, pal.night);
      ctx.save();
      if (frame.shake > 0) ctx.translate(frame.shake * Math.sin(frame.time * 110) * 4, 0);
      if (!inMenu && !frame.reducedMotion && Math.abs(frame.player.tilt) > 1e-3) {
        ctx.translate(w * 0.5, this.horizon);
        ctx.rotate(-frame.player.tilt * 0.042);
        ctx.translate(-w * 0.5, -this.horizon);
      }
      this.drawGround(frame.distance, pal);
      const beat = frame.reducedMotion ? 0 : (frame.beatPulse || 0);
      this.drawRoad(frame.distance, inMenu ? -1 : frame.player.lane, pal, beat);
      this.drawPylons(frame.distance, pal, beat);
      ctx.fillStyle = this.fog;
      ctx.fillRect(0, this.horizon, w, h * 0.2);
      // Тонкая светящаяся линия горизонта
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = pal ? pal.ridgeRim : this.level.edge;
      ctx.globalAlpha = 0.22 + beat * 0.14;
      ctx.fillRect(0, this.horizon - 1, w, 2);
      ctx.restore();
      if (inMenu) {
        if (isGrid) this.drawGridCorridor(frame.distance);
        if (frame.world?.items?.length) {
          this.drawScenePass(frame, true);
          this.drawScenePass(frame, false);
        }
        if (frame.ghostState) this.drawGhost(frame);
        if (PERF.halo && !frame.reducedMotion) this.drawRush(frame);
        if (frame.appearancePreview) {
          this.drawAppearancePreview(frame.effects.selected, frame.effectPreview ?? frame.demoTime, frame.effectPreview !== null);
        } else {
          this.drawDemo(frame.demoTime);
        }
      } else {
        if (isGrid) this.drawGridCorridor(frame.distance);
        if (!isGrid && frame.world?.tubes?.length) {
          for (let i = 0; i < frame.world.tubes.length; i++) {
            const tb = frame.world.tubes[i];
            if (!tb.completed) this.drawTubeSegment(tb.d - frame.distance, tb.end - frame.distance, tb.previewItems, frame.time);
          }
        }
        this.drawScenePass(frame, true);
        if (this.level.goal) this.drawFinish(this.level.goal - frame.distance, frame.time);
        else if (frame.recordArchDist >= 40) this.drawRecordArch(frame.recordArchDist - frame.distance, frame.time);
        if (!this.level.goal && frame.portalDist > 0 && !frame.portalActive) this.drawPortalArch(frame.portalDist - frame.distance, frame.time, frame.portalLane ?? 1, frame.portalKind ?? "grid3x3");
        if (frame.portalActive && frame.portalExitDist > 0) this.drawPortalExitArch(frame.portalExitDist - frame.distance, frame.time);
        if (PERF.halo && (frame.state === "playing" || frame.state === "winning") && !frame.reducedMotion) this.drawRush(frame);
        if (isGrid) this.drawGridReticle(frame.player);
        this.drawContactShadow(frame);
        this.drawTrail(frame);
        this.drawBursts(frame);
        if (frame.ghostState && frame.ghostState.d >= frame.distance) this.drawGhost(frame);
        this.drawPlayer(frame);
        if (frame.ghostState && frame.ghostState.d < frame.distance) this.drawGhost(frame);
        this.drawScenePass(frame, false);
        if (frame.state !== "over") this.drawOncomingWarnings(frame);
        if (frame.state === "winning" && !frame.reducedMotion) this.drawWinFireworks(frame);
        this.drawPopups(frame);
      }
      ctx.restore();
      if (PERF.halo && pal.twilight > 0.06 && !inMenu) {
        const ang = pal.phase * TAU;
        const sunX = w * 0.5 - Math.cos(ang) * w * 0.2;
        const k = pal.twilight;
        ctx.save();
        // Холодная тень с противоположной стороны
        const shade = ctx.createLinearGradient(sunX < w * 0.5 ? w : 0, 0, sunX < w * 0.5 ? w * 0.45 : w * 0.55, 0);
        shade.addColorStop(0, `rgba(10,8,34,${0.2 * k})`);
        shade.addColorStop(1, "rgba(10,8,34,0)");
        ctx.fillStyle = shade;
        ctx.fillRect(0, this.horizon, w, h - this.horizon);
        // Тёплый свет от солнца
        ctx.globalCompositeOperation = "lighter";
        const warm = ctx.createRadialGradient(sunX, this.horizon, 0, sunX, this.horizon, w * 0.95);
        warm.addColorStop(0, hexAlpha(pal.halo, 0.17 * k));
        warm.addColorStop(1, hexAlpha(pal.halo, 0));
        ctx.fillStyle = warm;
        ctx.fillRect(0, this.horizon, w, h - this.horizon);
        ctx.restore();
      }
      if (PERF.screenWash) {
        if (pal.twilight > 0.12 && this.warmWash) {
          ctx.globalCompositeOperation = "screen";
          ctx.fillStyle = this.warmWash;
          ctx.fillRect(0, 0, w, h);
          ctx.globalCompositeOperation = "source-over";
        } else if (pal.brightness > 0.7) {
          const dayGlow = (pal.brightness - 0.7) / 0.3;
          ctx.globalCompositeOperation = "screen";
          ctx.fillStyle = "#9fd0eb";
          ctx.globalAlpha = dayGlow * 0.035;
          ctx.fillRect(0, 0, w, h);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = "source-over";
        }
      }
      if (PERF.blur && this.vignetteSprite) {
        ctx.drawImage(this.vignetteSprite, 0, 0, w, h);
      }
      if (frame.speedFlash > 0 && !frame.reducedMotion) {
        const sf = clamp2(frame.speedFlash, 0, 1);
        const col = frame.speedFlashColor || "#78f5ff";
        const edgeW = Math.max(24, w * 0.14);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = sf * 0.34;
        const edge = this.getEdgeFlashSprite(col);
        ctx.drawImage(edge, 0, 0, edgeW, h);
        ctx.save();
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(edge, 0, 0, edgeW, h);
        ctx.restore();
        ctx.restore();
      }
      if (frame.flash > 0) {
        ctx.fillStyle = "#ff224c";
        ctx.globalAlpha = frame.flash * 0.34;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }
      if (!inMenu) {
        this.drawHud(frame);
        if (frame.touchFeedback && frame.state === "playing") this.drawTouchFeedback(frame.touchFeedback);
        if (frame.ftueHint) this.drawFtueHint(frame.ftueHint, frame.time);
      }
      if (frame.portalFlash > 0) {
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = clamp2(frame.portalFlash, 0, 1);
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }
      if (frame.state === "resuming" && frame.resumeTimer > 0) this.drawCountdown(frame.resumeTimer);
    }
    drawCountdown(timer) {
      const { ctx, width: w, height: h } = this;
      const step = Math.ceil(timer * 2);
      const frac = (timer * 2) % 1 || 1;
      const scale = 0.85 + 0.35 * (1 - frac);
      const size = clamp2(Math.round(Math.min(w, h) * 0.16), 54, 128);
      ctx.save();
      ctx.fillStyle = "#05071666";
      ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, h * 0.46);
      ctx.scale(scale, scale);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `italic 900 ${size}px "Segoe UI", system-ui, sans-serif`;
      ctx.globalAlpha = Math.min(1, frac * 3.2);
      ctx.shadowColor = this.skin ? this.skin.light : "#78f5ff";
      ctx.shadowBlur = PERF.blur ? 24 : 0;
      ctx.fillStyle = "#effbff";
      ctx.fillText(String(step), 0, 0);
      ctx.restore();
    }
    drawShootingStar(time, night) {
      const cycle = time % 6.2;
      if (cycle > 0.65) return;
      const { ctx, width: w, height: h } = this;
      const t = cycle / 0.65;
      const seed = Math.floor(time / 6.2);
      const sx = w * (0.18 + (seed * 37 % 64) / 100);
      const sy = this.horizon * (0.12 + (seed * 19 % 34) / 100);
      const dx = w * 0.14;
      const dy = this.horizon * 0.22;
      const x1 = sx + dx * t;
      const y1 = sy + dy * t;
      const x0 = sx + dx * Math.max(0, t - 0.32);
      const y0 = sy + dy * Math.max(0, t - 0.32);
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, "#ffffff00");
      grad.addColorStop(1, "#e8f8ff");
      ctx.save();
      ctx.globalAlpha = Math.sin(t * Math.PI) * night * 0.85;
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.restore();
    }
    drawGround(distance, pal) {
      const { ctx, width: w, height: h } = this;
      ctx.strokeStyle = pal ? hexAlpha(pal.grid, 0.24 + pal.night * 0.14) : "#6557a24d";
      ctx.lineWidth = 1;
      ctx.beginPath();
      const farY = this.sy(0, CAM.farZ);
      for (let i = 1; i <= TRACK.sideGridLines; i++) {
        const x = HALF_TRACK + i * TRACK.sideGridStep;
        for (const side of SIDES) {
          ctx.moveTo(this.sx(side * x, CAM.farZ), farY);
          ctx.lineTo(this.sx(side * x, this.nearVisible), h);
        }
      }
      for (let z = TRACK.segmentLength - distance % TRACK.segmentLength; z < CAM.farZ; z += TRACK.segmentLength) {
        if (z < this.nearVisible) continue;
        const y = this.sy(0, z);
        const roadL = this.sx(-HALF_TRACK, z);
        const roadR = this.sx(HALF_TRACK, z);
        if (roadL > 0) { ctx.moveTo(0, y); ctx.lineTo(roadL, y); }
        if (roadR < w) { ctx.moveTo(roadR, y); ctx.lineTo(w, y); }
      }
      ctx.stroke();
    }
    drawRoad(distance, activeLane = -1, pal = null, beat = 0) {
      const { ctx, nearVisible } = this;
      const length = TRACK.segmentLength;
      const base = Math.floor(distance / length);
      const offset = distance - base * length;
      ctx.fillStyle = this.roadPaint;
      ctx.beginPath();
      this.quad(-HALF_TRACK, HALF_TRACK, nearVisible, CAM.farZ);
      ctx.fill();

      // Неоновая подсветка текущей дорожки игрока (добавляет глубины и читаемости)
      if (activeLane >= 0 && activeLane < TRACK.laneCount && this.skin) {
        const lx0 = -HALF_TRACK + activeLane * TRACK.laneWidth;
        const lx1 = lx0 + TRACK.laneWidth;
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = this.skin.light;
        ctx.globalAlpha = 0.075 + beat * 0.035;
        ctx.beginPath();
        this.quad(lx0 + 0.08, lx1 - 0.08, nearVisible, CAM.farZ);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }

      // Солнечная / лунная дорожка отражения на трассе (кэшированный градиент)
      if (pal && this.roadSheen) {
        const shiftX = ((pal.celestialX ?? 0.5) - 0.5) * HALF_TRACK * 1.1;
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = this.roadSheen;
        ctx.beginPath();
        this.quad(shiftX - HALF_TRACK * 0.48, shiftX + HALF_TRACK * 0.48, nearVisible, CAM.farZ);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.fillStyle = pal ? hexAlpha("#b8d4ff", 0.08 + pal.brightness * 0.09) : "#85a8e41e";
      ctx.beginPath();
      for (let i = 0, z = -offset; z < CAM.farZ; i++, z += length) {
        if (z + length <= nearVisible || (base + i & 1)) continue;
        this.quad(-HALF_TRACK, HALF_TRACK, Math.max(z, nearVisible), Math.min(z + length, CAM.farZ));
      }
      ctx.fill();
      ctx.fillStyle = this.edgeGlow;
      ctx.beginPath();
      this.quad(-HALF_TRACK - 0.65, -HALF_TRACK + 0.4, nearVisible, CAM.farZ);
      this.quad(HALF_TRACK - 0.4, HALF_TRACK + 0.65, nearVisible, CAM.farZ);
      ctx.fill();
      ctx.fillStyle = "#c8dafe27";
      ctx.beginPath();
      for (let z = -offset; z < CAM.farZ; z += length) {
        if (z < nearVisible) continue;
        this.quad(-HALF_TRACK + 0.14, HALF_TRACK - 0.14, z, z + 0.04);
      }
      ctx.fill();
      ctx.fillStyle = this.laneFade;
      ctx.beginPath();
      for (let i = 0, z = -offset; z < CAM.farZ; i++, z += length) {
        if (z + length <= nearVisible || (base + i & 1)) continue;
        for (let lane = 1; lane < TRACK.laneCount; lane++) {
          const x = -HALF_TRACK + lane * TRACK.laneWidth;
          this.quad(x - 0.036, x + 0.036, Math.max(z, nearVisible), Math.min(z + length, CAM.farZ));
        }
      }
      ctx.fill();
      for (let ei = 0; ei < ROAD_EDGE_SPECS.length; ei++) {
        const spec = ROAD_EDGE_SPECS[ei];
        const halfWidth = spec[0] * (ei === 0 ? 1 + beat * 0.28 : 1);
        ctx.globalAlpha = Math.min(1, spec[1] * (1 + beat * 0.35));
        ctx.fillStyle = spec[2] ? this.level.edge : "#fff4fc";
        ctx.beginPath();
        this.quad(-HALF_TRACK - halfWidth, -HALF_TRACK + halfWidth, nearVisible, CAM.farZ);
        this.quad(HALF_TRACK - halfWidth, HALF_TRACK + halfWidth, nearVisible, CAM.farZ);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    quad(x0, x1, z0, z1) {
      const ctx = this.ctx;
      const y0 = this.sy(0, z0);
      const y1 = this.sy(0, z1);
      ctx.moveTo(this.sx(x0, z0), y0);
      ctx.lineTo(this.sx(x1, z0), y0);
      ctx.lineTo(this.sx(x1, z1), y1);
      ctx.lineTo(this.sx(x0, z1), y1);
      ctx.closePath();
    }
    createPylonSprite(edge) {
      const sprite = document.createElement("canvas");
      sprite.width = 32;
      sprite.height = 192;
      const g = sprite.getContext("2d");
      const glow = g.createLinearGradient(0, 0, 32, 0);
      glow.addColorStop(0, COL.pylon + "00");
      glow.addColorStop(0.5, COL.pylon + "67");
      glow.addColorStop(1, COL.pylon + "00");
      g.fillStyle = glow;
      g.fillRect(0, 0, 32, 192);
      g.fillStyle = COL.pylon;
      g.fillRect(12, 0, 8, 192);
      g.fillStyle = edge;
      g.fillRect(4, 0, 24, 6);
      g.fillStyle = "#fff4fc";
      g.fillRect(12, 0, 8, 3);
      this.pylonSprite = sprite;
    }
    createShoulderSprite(edge) {
      const sprite = document.createElement("canvas");
      sprite.width = 72;
      sprite.height = 24;
      const g = sprite.getContext("2d");
      for (const x of [19, 53]) {
        const glow = g.createRadialGradient(x, 12, 0, x, 12, 12);
        glow.addColorStop(0, edge + "cc");
        glow.addColorStop(1, edge + "00");
        g.fillStyle = glow;
        g.fillRect(x - 12, 0, 24, 24);
        g.fillStyle = edge;
        g.fillRect(x - 8, 10, 16, 4);
        g.fillStyle = "#fff4fc";
        g.fillRect(x - 5, 11, 10, 2);
      }
      this.shoulderSprite = sprite;
    }
    drawPylons(distance, pal = null, beat = 0) {
      const { ctx, pylonSprite } = this;
      if (!pylonSprite) return;
      const neon = (pal ? 0.85 + pal.night * 0.45 : 1) * (1 + beat * 0.35);
      // Сначала дальние опоры, чтобы ближние перекрывали их при смещении камеры.
      const spacing = TRACK.pylonSpacing;
      const offset = distance % spacing;
      const farIndex = Math.floor((CAM.farZ + offset) / spacing);
      const base = Math.floor(distance / spacing);
      for (let i = farIndex, z = i * spacing - offset; z >= CAM.nearZ; i--, z -= spacing) {
        const top = this.sy(TRACK.pylonHeight, z);
        const height = this.sy(0, z) - top;
        const halfWidth = Math.max(1.1, this.focal / z * 0.11);
        ctx.globalAlpha = Math.min(1, (1 - z / CAM.farZ) * neon);
        for (const side of SIDES) {
          const x = this.sx(side * (HALF_TRACK + TRACK.pylonOffset), z);
          if (x + halfWidth > 0 && x - halfWidth < this.width) {
            ctx.drawImage(pylonSprite, x - halfWidth, top, halfWidth * 2, height);
          }
          if ((base + i) % 2 === 0 && z >= this.nearVisible) {
            const markerX = this.sx(side * (HALF_TRACK + 0.36), z);
            const size = Math.max(5, this.focal / z * 0.76);
            if (markerX + size * 0.5 > 0 && markerX - size * 0.5 < this.width) {
              ctx.drawImage(this.shoulderSprite, markerX - size * 0.5, top + height - size / 9, size, size * 2 / 9);
            }
          }
        }
      }
      ctx.globalAlpha = 1;
    }
    drawSingleItem(item, z, frame) {
      const { ctx } = this;
      const farFade = clamp2((CAM.farZ - z) / (CAM.farZ * 0.35), 0, 1);
      const nearFade = clamp2((z - CAM.nearZ) / 1.35, 0, 1);
      const alpha = farFade * nearFade;
      if (alpha <= 0.01) return;
      if (item.type === "coin") {
        const radius = this.focal / z * 0.56;
        const xRadius = Math.max(1, radius * (0.24 + 0.76 * Math.abs(Math.cos(frame.time * 3 + item.d))));
        ctx.globalAlpha = alpha;
        const x = this.sx(item.x, z);
        const y = this.sy((item.y0 + item.y1) * 0.5, z);
        ctx.drawImage(this.coin, x - xRadius, y - radius, xRadius * 2, radius * 2);
      } else if (isPowerup(item)) {
        this.drawPowerup(item, z, alpha, frame.time);
      } else {
        this.drawObstacle(item, z, alpha);
      }
      ctx.globalAlpha = 1;
    }
    drawPlatformSlice(platforms, sliceFront, sliceBack) {
      if (sliceFront >= sliceBack) return;
      const { ctx } = this;
      for (let i = 0; i < platforms.length; i++) {
        const p = platforms[i];
        const front = Math.max(p.front, sliceFront);
        const back = Math.min(p.end, sliceBack);
        if (front >= back) continue;
        ctx.globalAlpha = clamp2((CAM.farZ - Math.max(CAM.nearZ, p.start)) / 16, 0, 1);
        const rampEnd = p.start + p.item.ramp;
        if (back > rampEnd) this.drawDeck(p.item, Math.max(front, rampEnd), back, p.start);
        if (front < rampEnd) this.drawRamp(p.item, front, Math.min(back, rampEnd), p.start);
      }
      ctx.globalAlpha = 1;
    }
    drawGridCorridor(distance) {
      const { ctx } = this;
      const topY = GRID3X3.topY + 0.1;
      const spacing = 14;
      const left = -HALF_TRACK;
      const right = HALF_TRACK;
      ctx.save();
      // Продольные неоновые направляющие уровней высоты 3×3
      ctx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        const y = i === 3 ? topY : GRID3X3.cellBottoms[i] - 0.08;
        ctx.strokeStyle = i === 3 ? this.level.edge : COL.laneLine;
        ctx.globalAlpha = i === 3 ? 0.26 : 0.14;
        ctx.beginPath();
        for (const side of SIDES) {
          ctx.moveTo(this.sx(side * HALF_TRACK, this.nearVisible), this.sy(y, this.nearVisible));
          ctx.lineTo(this.sx(side * HALF_TRACK, CAM.farZ), this.sy(y, CAM.farZ));
        }
        ctx.stroke();
      }
      // Бегущие неоновые рамки-арки коридора 3×3 с плавным затуханием вблизи камеры
      for (let z = spacing - distance % spacing; z < CAM.farZ; z += spacing) {
        if (z < CAM.nearZ + 0.6) continue;
        const nearFade = clamp2((z - CAM.nearZ) / 4.5, 0, 1);
        const farFade = clamp2(1 - z / CAM.farZ, 0, 1);
        const alpha = nearFade * farFade * 0.3;
        if (alpha <= 0.01) continue;
        const l = this.sx(left, z);
        const r = this.sx(right, z);
        const b = this.sy(0, z);
        const t = this.sy(topY, z);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = this.level.edge;
        ctx.lineWidth = Math.max(1, this.focal / z * 0.028);
        ctx.strokeRect(l, t, r - l, b - t);
      }
      ctx.restore();
    }
    drawGridReticle(player) {
      const { ctx, skin } = this;
      const z = CAM.playerZ;
      const cx = laneToX(player.lane);
      const y0 = GRID3X3.cellBottoms[player.altLane] + 0.08;
      const y1 = y0 + GRID3X3.cellHeight - 0.16;
      const halfW = TRACK.laneWidth * 0.42;
      const l = this.sx(cx - halfW, z);
      const r = this.sx(cx + halfW, z);
      const t = this.sy(y1, z);
      const b = this.sy(y0, z);
      const corner = Math.min(r - l, b - t) * 0.22;
      ctx.save();
      ctx.strokeStyle = skin ? skin.light : COL.laneLine;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = Math.max(1.5, this.focal / z * 0.032);
      ctx.lineCap = "round";
      ctx.beginPath();
      // Аккуратные угловые скобки вместо сплошной рамки поверх глайдера
      ctx.moveTo(l, t + corner); ctx.lineTo(l, t); ctx.lineTo(l + corner, t);
      ctx.moveTo(r - corner, t); ctx.lineTo(r, t); ctx.lineTo(r, t + corner);
      ctx.moveTo(r, b - corner); ctx.lineTo(r, b); ctx.lineTo(r - corner, b);
      ctx.moveTo(l + corner, b); ctx.lineTo(l, b); ctx.lineTo(l, b - corner);
      ctx.stroke();
      ctx.restore();
    }
    drawGridBlockBatch(singles, startIdx, endIdx, z) {
      const { ctx } = this;
      const farFade = clamp2((CAM.farZ - z) / (CAM.farZ * 0.35), 0, 1);
      const nearFade = clamp2((z - CAM.nearZ) / 1.35, 0, 1);
      const alpha = farFade * nearFade;
      if (alpha <= 0.01) return;
      const halfDepth = CONFIG.obstacles.depth * 0.5;
      const front = Math.max(z - halfDepth, CAM.nearZ);
      const back = z + halfDepth;
      const hasDepth = back > front + 1e-3;
      const blockCol = COL.block;

      // 1. Наземные тени для нижнего ряда
      ctx.fillStyle = blockCol;
      ctx.globalAlpha = alpha * 0.22;
      ctx.beginPath();
      let hasGround = false;
      for (let i = startIdx; i < endIdx; i++) {
        const item = singles[i].item;
        if (item.y0 <= 0.05) {
          const left = item.x - item.w * 0.5, right = item.x + item.w * 0.5;
          this.quad(left - 0.06, right + 0.06, Math.max(this.nearVisible, front - 0.55), back + 0.2);
          hasGround = true;
        }
      }
      if (hasGround) ctx.fill();

      // 2. Боковые 3D-грани
      if (hasDepth) {
        ctx.globalAlpha = alpha * 0.34;
        ctx.beginPath();
        for (let i = startIdx; i < endIdx; i++) {
          const item = singles[i].item;
          const left = item.x - item.w * 0.5, right = item.x + item.w * 0.5;
          const top = this.sy(item.y1, front), bottom = this.sy(item.y0, front);
          const rearTop = this.sy(item.y1, back), rearBottom = this.sy(item.y0, back);
          if (left > this.camX) {
            const l = this.sx(left, front), rl = this.sx(left, back);
            ctx.moveTo(l, top); ctx.lineTo(rl, rearTop); ctx.lineTo(rl, rearBottom); ctx.lineTo(l, bottom); ctx.closePath();
          } else if (right < this.camX) {
            const r = this.sx(right, front), rr = this.sx(right, back);
            ctx.moveTo(r, top); ctx.lineTo(rr, rearTop); ctx.lineTo(rr, rearBottom); ctx.lineTo(r, bottom); ctx.closePath();
          }
        }
        ctx.fill();

        // 3. Верхние/нижние 3D-грани
        ctx.globalAlpha = alpha * 0.46;
        ctx.beginPath();
        for (let i = startIdx; i < endIdx; i++) {
          const item = singles[i].item;
          const left = item.x - item.w * 0.5, right = item.x + item.w * 0.5;
          const l = this.sx(left, front), r = this.sx(right, front);
          const rl = this.sx(left, back), rr = this.sx(right, back);
          if (item.y1 < this.camY) {
            const top = this.sy(item.y1, front), rt = this.sy(item.y1, back);
            ctx.moveTo(l, top); ctx.lineTo(r, top); ctx.lineTo(rr, rt); ctx.lineTo(rl, rt); ctx.closePath();
          } else if (item.y0 > this.camY) {
            const bottom = this.sy(item.y0, front), rb = this.sy(item.y0, back);
            ctx.moveTo(l, bottom); ctx.lineTo(r, bottom); ctx.lineTo(rr, rb); ctx.lineTo(rl, rb); ctx.closePath();
          }
        }
        ctx.fill();
      }

      ctx.globalAlpha = alpha;
      for (let i = startIdx; i < endIdx; i++) {
        const item = singles[i].item;
        const l = this.sx(item.x - item.w * 0.5, front);
        const r = this.sx(item.x + item.w * 0.5, front);
        const top = this.sy(item.y1, front);
        ctx.drawImage(this.obstacleFaces.block, l, top, r - l, this.sy(item.y0, front) - top);
      }
      ctx.globalAlpha = 1;
    }
    drawScenePass(frame, far) {
      const offset = CAM.playerZ - frame.distance;
      const items = frame.world.items;
      const nearZ = far ? CAM.playerZ : CAM.nearZ;
      const farZ = far ? CAM.farZ : CAM.playerZ;
      const platforms = this._platforms;
      const singles = this._singles;
      const pPool = this._platformPool;
      const sPool = this._singlePool;
      let pCount = 0, sCount = 0;
      platforms.length = 0;
      singles.length = 0;
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (item.taken) continue;
        if (isPlatform(item)) {
          const start = offset + item.d;
          const end = Math.min(offset + item.end, farZ);
          const front = Math.max(start, nearZ);
          if (front < end) {
            let rec = pPool[pCount];
            if (!rec) { rec = { item: null, start: 0, front: 0, end: 0 }; pPool[pCount] = rec; }
            rec.item = item; rec.start = start; rec.front = front; rec.end = end;
            platforms[pCount++] = rec;
          }
        } else {
          const z = offset + item.d;
          if (z > CAM.nearZ && z < CAM.farZ && far === (z >= CAM.playerZ)) {
            // Отсечение: объект целиком за краями экрана или меньше пикселя
            const pxHalf = (item.w || 0.5) * 0.5 * this.focal / z;
            const scx = this.width * 0.5 + (item.x - this.camX) * this.focal / z;
            if (scx + pxHalf < -8 || scx - pxHalf > this.width + 8 || (pxHalf < 0.25 && !item.gridMove && item.type !== "coin" && !isPowerup(item))) continue;
            const dx = item.x - this.camX;
            const dy = (item.y0 + item.y1) * 0.5 - this.camY;
            let rec = sPool[sCount];
            if (!rec) { rec = { item: null, z: 0, distSq: 0, isPickup: 0 }; sPool[sCount] = rec; }
            rec.item = item; rec.z = z; rec.distSq = dx * dx + dy * dy;
            rec.isPickup = item.type === "coin" || isPowerup(item) ? 1 : 0;
            singles[sCount++] = rec;
          }
        }
      }
      // Строгая 3D-сортировка от дальних к ближним (по Z, затем по удалённости от камеры в плоскости X-Y)
      singles.sort(SORT_SINGLES);
      // Внешние полосы рисуются раньше центральной, чтобы ближняя центральная платформа перекрывала боковую
      if (pCount > 1) platforms.sort(this._sortPlatforms);
      if (pCount === 0) {
        const isGrid = this.level?.mode === "grid3x3" || frame.portalActive;
        for (let i = 0; i < sCount; i++) {
          const rec = singles[i];
          if (PERF.halo && isGrid && rec.item.type === "block" && !rec.item.gridMove) {
            let j = i + 1;
            while (j < sCount && singles[j].item.type === "block" && !singles[j].item.gridMove && Math.abs(singles[j].z - rec.z) <= 0.05) j++;
            if (j - i > 1) {
              this.drawGridBlockBatch(singles, i, j, rec.z);
              i = j - 1;
              continue;
            }
          }
          this.drawSingleItem(rec.item, rec.z, frame);
        }
        return;
      }
      let cursorZ = farZ;
      for (let i = 0; i < sCount; i++) {
        const { item, z } = singles[i];
        // Разрезаем платформы по Z, чтобы дальние препятствия за поездом не рисовались поверх него
        if (z < cursorZ) {
          this.drawPlatformSlice(platforms, z, cursorZ);
          cursorZ = z;
        }
        this.drawSingleItem(item, z, frame);
      }
      if (cursorZ > nearZ) this.drawPlatformSlice(platforms, nearZ, cursorZ);
    }
    deckQuad(left, right, front, back, nearHeight, farHeight) {
      const top = this.sy(nearHeight, front);
      const rear = this.sy(farHeight, back);
      polygon(this.ctx, [
        this.sx(left, front),
        top,
        this.sx(right, front),
        top,
        this.sx(right, back),
        rear,
        this.sx(left, back),
        rear
      ]);
    }
    deckQuadAdd(left, right, front, back, nearHeight, farHeight) {
      const { ctx } = this;
      const top = this.sy(nearHeight, front);
      const rear = this.sy(farHeight, back);
      ctx.moveTo(this.sx(left, front), top);
      ctx.lineTo(this.sx(right, front), top);
      ctx.lineTo(this.sx(right, back), rear);
      ctx.lineTo(this.sx(left, back), rear);
      ctx.closePath();
    }
    drawDeck(item, front, back, start) {
      const { ctx } = this;
      const { x, w, y1: height, type } = item;
      const left = x - w / 2;
      const right = x + w / 2;
      const palette = item.oncoming ? ONCOMING_DECK : DECK_PALETTES[type];
      // Отсечение задних граней (backface culling): боковая стенка видна только если камера снаружи по X
      const visibleSide = this.camX > right ? right : this.camX < left ? left : null;
      const roofY = this.sy(height, front);
      const baseY = this.sy(0, front);
      const spacing = type === "train" ? 3.1 : 2;
      const firstPanel = start + item.ramp + 0.35;
      const firstIndex = Math.max(0, Math.floor((front - firstPanel) / spacing));
      if (visibleSide !== null) {
        ctx.fillStyle = palette.side;
        polygon(ctx, [
          this.sx(visibleSide, front),
          roofY,
          this.sx(visibleSide, back),
          this.sy(height, back),
          this.sx(visibleSide, back),
          this.sy(0, back),
          this.sx(visibleSide, front),
          baseY
        ]);
        ctx.fill();
        if (PERF.halo) {
          ctx.fillStyle = palette.inset;
          polygon(ctx, [
            this.sx(visibleSide, front),
            this.sy(height * 0.24, front),
            this.sx(visibleSide, back),
            this.sy(height * 0.24, back),
            this.sx(visibleSide, back),
            this.sy(height * 0.11, back),
            this.sx(visibleSide, front),
            this.sy(height * 0.11, front)
          ]);
          ctx.fill();
          const glowBuf = this.glowBuf || (this.glowBuf = []);
          glowBuf.length = 0;
          ctx.beginPath();
          for (let panel = firstPanel + firstIndex * spacing; panel < back; panel += spacing) {
            const a = Math.max(front, panel);
            const b = Math.min(back, panel + spacing * (type === "train" ? 0.68 : 0.24));
            if (a >= b) continue;
            const aX = this.sx(visibleSide, a);
            const bX = this.sx(visibleSide, b);
            const y72a = this.sy(height * 0.72, a), y72b = this.sy(height * 0.72, b);
            ctx.moveTo(aX, y72a);
            ctx.lineTo(bX, y72b);
            ctx.lineTo(bX, this.sy(height * 0.49, b));
            ctx.lineTo(aX, this.sy(height * 0.49, a));
            ctx.closePath();
            glowBuf.push(aX, y72a, bX, y72b, this.sy(height * 0.66, b), this.sy(height * 0.66, a));
          }
          if (glowBuf.length) {
            ctx.fillStyle = palette.trim;
            ctx.fill();
            ctx.beginPath();
            for (let i = 0; i < glowBuf.length; i += 6) {
              ctx.moveTo(glowBuf[i], glowBuf[i + 1]);
              ctx.lineTo(glowBuf[i + 2], glowBuf[i + 3]);
              ctx.lineTo(glowBuf[i + 2], glowBuf[i + 4]);
              ctx.lineTo(glowBuf[i], glowBuf[i + 5]);
              ctx.closePath();
            }
            ctx.fillStyle = palette.glow;
            ctx.fill();
          }
        }
      }
      if (!item.ramp && front === start) {
        const l = this.sx(left, front);
        const r = this.sx(right, front);
        if (item.oncoming) {
          const beamNear = Math.max(this.nearVisible, front - 26);
          if (front > beamNear + 0.5) {
            ctx.fillStyle = "#ff3b5c";
            ctx.globalAlpha = 0.22;
            ctx.beginPath();
            this.quad(left + 0.08, right - 0.08, beamNear, front);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }
        ctx.drawImage(this.deckFaces[item.oncoming ? "oncoming" : type], l, roofY, r - l, baseY - roofY);
      }
      ctx.fillStyle = palette.roof;
      this.deckQuad(left, right, front, back, height, height);
      ctx.fill();
      ctx.fillStyle = palette.side;
      this.deckQuad(left + w * 0.11, right - w * 0.11, front, back, height, height);
      ctx.fill();
      if (PERF.halo) {
        const trimBuf = this.trimBuf || (this.trimBuf = []);
        trimBuf.length = 0;
        ctx.beginPath();
        for (let panel = firstPanel + firstIndex * spacing; panel < back; panel += spacing) {
          const panelStart = Math.max(front, panel + 0.18);
          const panelEnd = Math.min(back, panel + spacing - 0.23);
          if (panelStart < panelEnd) {
            for (const side of SIDES) {
              const rail = x + side * w * 0.29;
              this.deckQuadAdd(rail - w * 0.076, rail + w * 0.076, panelStart, panelEnd, height, height);
            }
          }
          const a = Math.max(front, panel);
          const b = Math.min(back, panel + 0.13);
          if (a < b) trimBuf.push(a, b);
        }
        ctx.fillStyle = palette.inset;
        ctx.fill();
        if (trimBuf.length) {
          ctx.beginPath();
          for (let i = 0; i < trimBuf.length; i += 2) {
            this.deckQuadAdd(left + w * 0.13, right - w * 0.13, trimBuf[i], trimBuf[i + 1], height, height);
          }
          ctx.fillStyle = palette.trim;
          ctx.fill();
        }
      }
      this.drawDeckEdges(left, right, front, back, height, height, palette.glow);
    }
    drawDeckEdges(left, right, front, back, nearHeight, farHeight, color) {
      const { ctx } = this;
      const xs = [left, right - 0.075];
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 2; i++) this.deckQuadAdd(xs[i], xs[i] + 0.075, front, back, nearHeight, farHeight);
      ctx.fill();
      ctx.fillStyle = "#ecfbff";
      ctx.beginPath();
      for (let i = 0; i < 2; i++) this.deckQuadAdd(xs[i] + 0.028, xs[i] + 0.047, front, back, nearHeight, farHeight);
      ctx.fill();
    }
    drawRamp(item, front, back, start) {
      const { ctx } = this;
      const { d, x, w } = item;
      const left = x - w / 2;
      const right = x + w / 2;
      const fY = platformHeight(item, d + front - start);
      const bY = platformHeight(item, d + back - start);
      const side = this.camX > right ? right : this.camX < left ? left : null;
      const palette = DECK_PALETTES.train;
      if (side !== null) {
        ctx.fillStyle = palette.side;
        polygon(ctx, [
          this.sx(side, front),
          this.sy(fY, front),
          this.sx(side, back),
          this.sy(bY, back),
          this.sx(side, back),
          this.sy(0, back),
          this.sx(side, front),
          this.sy(0, front)
        ]);
        ctx.fill();
      }
      ctx.fillStyle = palette.roof;
      this.deckQuad(left, right, front, back, fY, bY);
      ctx.fill();
      ctx.fillStyle = palette.side;
      this.deckQuad(left + 0.21, right - 0.21, front, back, fY, bY);
      ctx.fill();
      this.drawDeckEdges(left, right, front, back, fY, bY, palette.glow);
      if (back < start + item.ramp * 0.2 || front > start + item.ramp * 0.74) return;
      ctx.save();
      this.deckQuad(left, right, front, back, fY, bY);
      ctx.clip();
      const rPts = this._rampPts;
      for (let ri = 0; ri < RAMP_ARROW.length; ri++) {
        const dx = RAMP_ARROW[ri][0], fraction = RAMP_ARROW[ri][1];
        const z = Math.max(CAM.nearZ, start + item.ramp * fraction);
        rPts[ri * 2] = this.sx(x + dx, z);
        rPts[ri * 2 + 1] = this.sy(item.y1 * fraction, z);
      }
      polygon(ctx, rPts);
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(1, this.focal / front * 0.035);
      ctx.strokeStyle = palette.glow;
      ctx.stroke();
      ctx.fillStyle = "#e8fcff";
      ctx.fill();
      ctx.restore();
    }
    drawObstacle(item, z, alpha) {
      const { ctx } = this;
      const halfDepth = (item.depth ?? CONFIG.obstacles.depth) / 2;
      const front = Math.max(z - halfDepth, CAM.nearZ);
      const back = z + halfDepth;
      const left = item.x - item.w / 2;
      const right = item.x + item.w / 2;

      const l = this.sx(left, front);
      const r = this.sx(right, front);
      const top = this.sy(item.y1, front);
      const bottom = this.sy(item.y0, front);
      const face = this.obstacleFaces[item.type === "block" && item.color === "beam" ? "movingBlock" : item.color];

      if (!PERF.halo && (item.type !== "beam" || Math.abs(item.y0 - 0.6) < 1e-4)) {
        ctx.globalAlpha = alpha;
        // Высота спрайта перекладины включает опоры; у движущегося блока опор нет.
        const base = item.type === "beam" ? this.sy(0, front) : bottom;
        ctx.drawImage(face, 0, 0, face.width, item.type === "beam" ? face.height : face.width, l, top, r - l, base - top);
        return;
      }

      // Неоновая тень/маркер на полосе под наземным препятствием
      if (item.y0 <= 0.05) {
        ctx.fillStyle = COL[item.color];
        ctx.globalAlpha = alpha * 0.22;
        ctx.beginPath();
        this.quad(left - 0.06, right + 0.06, Math.max(this.nearVisible, front - 0.55), back + 0.2);
        ctx.fill();
      }

      const rearL = this.sx(left, back);
      const rearR = this.sx(right, back);
      const rearTop = this.sy(item.y1, back);
      const rearBottom = this.sy(item.y0, back);
      if (item.type === "beam") {
        const groundY = this.sy(0, front);
        const legW = Math.max(1.5, (r - l) * 0.045);
        ctx.fillStyle = COL[item.color];
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillRect(l, bottom, legW, groundY - bottom);
        ctx.fillRect(r - legW, bottom, legW, groundY - bottom);
      }
      if (back > front + 1e-3) {
        ctx.fillStyle = COL[item.color];
        // Боковая 3D-грань (левая или правая в зависимости от положения камеры)
        ctx.globalAlpha = alpha * 0.34;
        if (left > this.camX) {
          ctx.beginPath();
          ctx.moveTo(l, top); ctx.lineTo(rearL, rearTop); ctx.lineTo(rearL, rearBottom); ctx.lineTo(l, bottom);
          ctx.closePath();
          ctx.fill();
        } else if (right < this.camX) {
          ctx.beginPath();
          ctx.moveTo(r, top); ctx.lineTo(rearR, rearTop); ctx.lineTo(rearR, rearBottom); ctx.lineTo(r, bottom);
          ctx.closePath();
          ctx.fill();
        }
        // Верхняя или нижняя 3D-грань
        ctx.globalAlpha = alpha * 0.46;
        if (item.y1 < this.camY) {
          ctx.beginPath();
          ctx.moveTo(l, top); ctx.lineTo(r, top); ctx.lineTo(rearR, rearTop); ctx.lineTo(rearL, rearTop);
          ctx.closePath();
          ctx.fill();
        } else if (item.y0 > this.camY) {
          ctx.beginPath();
          ctx.moveTo(l, bottom); ctx.lineTo(r, bottom); ctx.lineTo(rearR, rearBottom); ctx.lineTo(rearL, rearBottom);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.globalAlpha = alpha;
      ctx.drawImage(face, 0, 0, face.width, face.width, l, top, r - l, bottom - top);
    }
    drawPowerup(item, z, alpha, time) {
      const { ctx } = this;
      const bob = Math.sin(time * 4.5 + item.d) * 0.14;
      const x = this.sx(item.x, z);
      const y = this.sy((item.y0 + item.y1) * 0.5 + bob, z);
      const r = this.focal / z * 0.62;
      if (r < 2) return;
      const sprite = this.powerupSprites[item.type];
      if (sprite) {
        const s = r * 3.42;
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, x - s * 0.5, y - s * 0.5, s, s);
      }
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = COL[item.type] || "#78f5ff";
      ctx.lineWidth = Math.max(1.5, r * 0.14);
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.15, r * 0.52, time * 2.4 + item.d, 0, TAU);
      ctx.stroke();
    }
    drawFinish(remaining, time = 0) {
      const z = CAM.playerZ + remaining;
      if (z >= CAM.farZ || z < this.nearVisible) return;
      const ctx = this.ctx;
      const alpha = clamp2((CAM.farZ - z) / 22, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#73e9ff";
      ctx.beginPath();
      for (let column = 0; column < 8; column++) {
        const step = HALF_TRACK / 4;
        const x = -HALF_TRACK + column * step;
        const offset = column % 2 * 0.28;
        this.quad(x, x + step, z + offset, z + 0.28 + offset);
      }
      ctx.fill();

      // Неоновая финишная арка
      const scale = this.focal / z;
      const lx = this.sx(-HALF_TRACK - 0.2, z);
      const rx = this.sx(HALF_TRACK + 0.2, z);
      const baseY = this.sy(0, z);
      const topY = this.sy(4.6, z);
      const beamH = Math.max(4, scale * 0.55);
      const pillarW = Math.max(3, scale * 0.32);
      const pulse = 0.78 + 0.22 * Math.sin(time * 7);

      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "#42f5ff";
      ctx.globalAlpha = alpha * 0.26 * pulse;
      ctx.fillRect(lx - pillarW * 1.4, topY - beamH * 0.4, pillarW * 2.8, baseY - topY + beamH * 0.4);
      ctx.fillRect(rx - pillarW * 1.4, topY - beamH * 0.4, pillarW * 2.8, baseY - topY + beamH * 0.4);
      ctx.fillRect(lx - pillarW, topY - beamH * 0.9, rx - lx + pillarW * 2, beamH * 1.8);
      ctx.globalCompositeOperation = "source-over";

      ctx.globalAlpha = alpha * 0.95;
      ctx.fillStyle = "#111b3b";
      ctx.fillRect(lx - pillarW * 0.5, topY, pillarW, baseY - topY);
      ctx.fillRect(rx - pillarW * 0.5, topY, pillarW, baseY - topY);
      ctx.fillRect(lx - pillarW * 0.5, topY - beamH * 0.45, rx - lx + pillarW, beamH);

      ctx.strokeStyle = "#78f5ff";
      ctx.lineWidth = Math.max(1.4, scale * 0.055);
      ctx.strokeRect(lx - pillarW * 0.5, topY - beamH * 0.45, rx - lx + pillarW, beamH);
      ctx.fillStyle = "#ff5fd2";
      ctx.fillRect(lx, topY - beamH * 0.08, rx - lx, Math.max(1.5, beamH * 0.16));
      if (beamH >= 11) {
        ctx.fillStyle = "#effbff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${Math.round(beamH * 0.62)}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillText("ФИНИШ", (lx + rx) * 0.5, topY + beamH * 0.05);
      }
      ctx.restore();
    }
    drawRecordArch(remaining, time = 0) {
      const z = CAM.playerZ + remaining;
      if (z >= CAM.farZ || z < this.nearVisible) return;
      const ctx = this.ctx;
      const alpha = clamp2((CAM.farZ - z) / 22, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = "#ffd15b";
      ctx.beginPath();
      for (let column = 0; column < 8; column++) {
        if (column % 2 === 1) continue;
        const step = HALF_TRACK / 4;
        const x = -HALF_TRACK + column * step;
        this.quad(x, x + step * 0.85, z, z + 0.24);
      }
      ctx.fill();

      const scale = this.focal / z;
      const lx = this.sx(-HALF_TRACK - 0.2, z);
      const rx = this.sx(HALF_TRACK + 0.2, z);
      const baseY = this.sy(0, z);
      const topY = this.sy(4.7, z);
      const beamH = Math.max(4, scale * 0.56);
      const pillarW = Math.max(3, scale * 0.3);
      const pulse = 0.78 + 0.22 * Math.sin(time * 8);

      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "#ffae42";
      ctx.globalAlpha = alpha * 0.28 * pulse;
      ctx.fillRect(lx - pillarW * 1.4, topY - beamH * 0.4, pillarW * 2.8, baseY - topY + beamH * 0.4);
      ctx.fillRect(rx - pillarW * 1.4, topY - beamH * 0.4, pillarW * 2.8, baseY - topY + beamH * 0.4);
      ctx.fillRect(lx - pillarW, topY - beamH * 0.9, rx - lx + pillarW * 2, beamH * 1.8);
      ctx.globalCompositeOperation = "source-over";

      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = "#221609";
      ctx.fillRect(lx - pillarW * 0.5, topY, pillarW, baseY - topY);
      ctx.fillRect(rx - pillarW * 0.5, topY, pillarW, baseY - topY);
      ctx.fillRect(lx - pillarW * 0.5, topY - beamH * 0.45, rx - lx + pillarW, beamH);

      ctx.strokeStyle = "#ffd86b";
      ctx.lineWidth = Math.max(1.4, scale * 0.055);
      ctx.strokeRect(lx - pillarW * 0.5, topY - beamH * 0.45, rx - lx + pillarW, beamH);
      ctx.fillStyle = "#fff3b0";
      ctx.fillRect(lx, topY - beamH * 0.08, rx - lx, Math.max(1.4, beamH * 0.14));
      if (beamH >= 11) {
        ctx.fillStyle = "#fff7d6";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${Math.round(beamH * 0.58)}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillText("РЕКОРД", (lx + rx) * 0.5, topY + beamH * 0.05);
      }
      ctx.restore();
    }
    drawPortalArch(remaining, time = 0, lane = 1, kind = "grid3x3") {
      const z = CAM.playerZ + remaining;
      if (z >= CAM.farZ || z < this.nearVisible || remaining < -1.2) return;
      const isErr = kind === "error";
      const isTun = kind === "tunnel";
      const mainCol = isErr ? "#ff2a5f" : isTun ? "#c04aff" : "#00f0ff";
      const secCol = isErr ? "#00f0ff" : isTun ? "#68ffc3" : "#ff4ad7";
      const ctx = this.ctx;
      const alpha = clamp2((CAM.farZ - z) / 24, 0, 1);
      const scale = this.focal / z;
      const laneCenter = laneToX(lane);
      const halfW = TRACK.laneWidth * 0.48;
      const lx = this.sx(laneCenter - halfW, z);
      const rx = this.sx(laneCenter + halfW, z);
      const cx = (lx + rx) * 0.5;
      const baseY = this.sy(0, z);
      const topY = this.sy(3.15, z);
      const archW = rx - lx;
      const archH = baseY - topY;
      const beamH = Math.max(3.5, scale * 0.42);
      const pillarW = Math.max(2.5, scale * 0.18);
      const pulse = 0.78 + 0.22 * Math.sin(time * (isErr ? 13 : 9));
      ctx.save();
      // Неоновая подсветка на дорожке перед порталом
      ctx.fillStyle = mainCol;
      ctx.globalAlpha = alpha * 0.24 * pulse;
      ctx.beginPath();
      this.quad(laneCenter - halfW, laneCenter + halfW, Math.max(this.nearVisible, z - 2.6), z + 0.6);
      ctx.fill();
      // Светящаяся завеса портала внутри одной дорожки
      ctx.globalCompositeOperation = "lighter";
      const curtain = ctx.createRadialGradient(cx, topY + archH * 0.52, archW * 0.08, cx, topY + archH * 0.52, Math.max(archW, archH) * 0.65);
      curtain.addColorStop(0, "#ffffffcc");
      curtain.addColorStop(0.35, mainCol + "aa");
      curtain.addColorStop(0.75, secCol + "66");
      curtain.addColorStop(1, secCol + "00");
      ctx.globalAlpha = alpha * (0.62 + 0.22 * pulse);
      ctx.fillStyle = curtain;
      ctx.fillRect(lx, topY, archW, archH);
      // Внешнее свечение стоек и перекладины
      ctx.fillStyle = mainCol;
      ctx.globalAlpha = alpha * 0.34 * pulse;
      ctx.fillRect(lx - pillarW * 1.4, topY - beamH * 0.4, pillarW * 2.8, archH + beamH * 0.4);
      ctx.fillRect(rx - pillarW * 1.4, topY - beamH * 0.4, pillarW * 2.8, archH + beamH * 0.4);
      ctx.fillRect(lx - pillarW, topY - beamH * 0.9, archW + pillarW * 2, beamH * 1.8);
      // Каркас арки
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = alpha * 0.95;
      ctx.fillStyle = isErr ? "#240715" : isTun ? "#19072e" : "#14092e";
      ctx.fillRect(lx - pillarW * 0.5, topY, pillarW, archH);
      ctx.fillRect(rx - pillarW * 0.5, topY, pillarW, archH);
      ctx.fillRect(lx - pillarW * 0.5, topY - beamH * 0.45, archW + pillarW, beamH);
      ctx.strokeStyle = mainCol;
      ctx.lineWidth = Math.max(1.3, scale * 0.045);
      ctx.strokeRect(lx - pillarW * 0.5, topY - beamH * 0.45, archW + pillarW, beamH);
      if (beamH >= 9) {
        ctx.fillStyle = "#effbff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${Math.round(beamH * 0.6)}px "Segoe UI", system-ui, sans-serif`;
        const pLabel = isErr
          ? (archW > 95 ? "ERROR · ×2" : "ERROR")
          : isTun
            ? (archW > 95 ? "360° · ×2" : "360°")
            : (archW > 95 ? "3×3 · ×2" : "3×3");
        ctx.fillText(pLabel, cx, topY + beamH * 0.05);
      }
      ctx.restore();
    }
    drawTubeSegment(remStart, remEnd, previewItems = null, time = 0) {
      const zStart = CAM.playerZ + remStart;
      const zEnd = CAM.playerZ + remEnd;
      if (zStart >= CAM.farZ || zEnd <= this.nearVisible) return;
      const zFront = Math.max(this.nearVisible, zStart);
      const zBack = Math.min(CAM.farZ, zEnd);
      if (zFront >= zBack) return;
      const ctx = this.ctx;
      const alpha = clamp2((CAM.farZ - zStart) / 22, 0, 1);
      const R = TUBE_PREVIEW_RADIUS;
      const sides = TUBE_PREVIEW_SIDES;
      const profile = TUBE_PREVIEW_PROFILE;

      ctx.save();
      // 1. Внутренние стенки 10-гранного туннеля прямо на дороге
      for (let i = 1; i < sides; i++) {
        const a = profile[i];
        const b = profile[(i + 1) % sides];
        ctx.fillStyle = i % 2 === 0 ? "#080d24f4" : "#110c30f4";
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.moveTo(this.sx(a[0], zFront), this.sy(a[1], zFront));
        ctx.lineTo(this.sx(b[0], zFront), this.sy(b[1], zFront));
        ctx.lineTo(this.sx(b[0], zBack), this.sy(b[1], zBack));
        ctx.lineTo(this.sx(a[0], zBack), this.sy(a[1], zBack));
        ctx.closePath();
        ctx.fill();
      }

      // 2. Неоновые кольца внутри туннеля
      const ringStep = 5.0;
      for (let k = 0, z = zStart; z < zBack; k++, z += ringStep) {
        if (z < zFront) continue;
        const rAlpha = alpha * clamp2(1 - z / CAM.farZ, 0, 1);
        if (rAlpha <= 0.02) continue;
        const isFront = k === 0;
        const isAccent = k % 4 === 0;
        if (isFront) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = "#78f5ff";
          ctx.globalAlpha = alpha * 0.35;
          ctx.lineWidth = Math.max(3, (this.focal / z) * 0.28);
          ctx.beginPath();
          for (let i = 0; i <= sides; i++) {
            const p = profile[i % sides];
            const px = this.sx(p[0], z);
            const py = this.sy(p[1], z);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = isFront ? "#e8fcff" : isAccent ? "#ff4ad7" : "#00f0ff";
        ctx.globalAlpha = isFront ? alpha : rAlpha * (isAccent ? 0.72 : 0.42);
        ctx.lineWidth = Math.max(1, (this.focal / z) * (isFront ? 0.11 : isAccent ? 0.05 : 0.03));
        ctx.beginPath();
        for (let i = 0; i <= sides; i++) {
          const p = profile[i % sides];
          const px = this.sx(p[0], z);
          const py = this.sy(p[1], z);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // 3. Продольные неоновые рёбра туннеля
      ctx.strokeStyle = "#5ba8ff";
      ctx.globalAlpha = alpha * 0.65;
      ctx.lineWidth = Math.max(1.2, (this.focal / zFront) * 0.032);
      ctx.beginPath();
      for (let i = 0; i < sides; i++) {
        const p = profile[i];
        ctx.moveTo(this.sx(p[0], zFront), this.sy(p[1], zFront));
        ctx.lineTo(this.sx(p[0], zBack), this.sy(p[1], zBack));
      }
      ctx.stroke();

      // 4. Предпросмотр препятствий, монет и бонусов внутри туннеля заранее!
      if (previewItems && previewItems.length) {
        const vis = this._tubePreview;
        const pool = this._tubePreviewPool;
        vis.length = 0;
        for (let i = 0; i < previewItems.length; i++) {
          const it = previewItems[i];
          if (it.taken) continue;
          const iz = zStart + it.d;
          if (iz <= zFront + 0.4 || iz >= zBack) continue;
          const entry = pool[vis.length] || (pool[vis.length] = { it: null, z: 0 });
          entry.it = it;
          entry.z = iz;
          vis.push(entry);
        }
        vis.sort(byTubePreviewDepth);
        const projT = (ang, rad, z) => {
          const rel = ang + Math.PI * 0.5;
          return { x: this.sx(Math.cos(rel) * rad, z), y: this.sy(R - Math.sin(rel) * rad, z) };
        };
        for (let i = 0; i < vis.length; i++) {
          const { it, z } = vis[i];
          const iAlpha = alpha * clamp2((CAM.farZ - z) / 26, 0, 1);
          if (iAlpha <= 0.02) continue;
          if (it.type === "coin") {
            const pos = projT(it.angle, R - 0.42 - (it.y || 0.55), z);
            const r = (this.focal / z) * 0.5;
            const spin = 0.26 + 0.74 * Math.abs(Math.cos(time * 3.5 + it.d));
            ctx.globalAlpha = iAlpha;
            if (this.coin) ctx.drawImage(this.coin, pos.x - r * spin, pos.y - r, r * 2 * spin, r * 2);
            continue;
          }
          if (it.type === "shield" || it.type === "magnet" || it.type === "nitro") {
            const pos = projT(it.angle, R - 0.42 - (it.y || 0.65), z);
            const r = (this.focal / z) * 0.72;
            ctx.globalAlpha = iAlpha;
            const spr = this.powerupSprites?.[it.type];
            if (spr) ctx.drawImage(spr, pos.x - r, pos.y - r, r * 2, r * 2);
            continue;
          }
          const fz = Math.max(zFront + 0.1, z - (it.depth || 1.2) * 0.5);
          window.NG_TUNNEL_MODE.drawTubeObstacleSprite(
            ctx, it.type, this.sx(0, fz), this.sy(R, fz), it.angle, this.focal / fz, iAlpha
          );
        }
        for (const entry of vis) entry.it = null;
        vis.length = 0;
      }
      ctx.restore();
    }
    drawPortalExitArch(remaining, time = 0) {
      const z = CAM.playerZ + remaining;
      if (z >= CAM.farZ || z < this.nearVisible || remaining < -1.5) return;
      const ctx = this.ctx;
      const alpha = clamp2((CAM.farZ - z) / 24, 0, 1);
      const nearBoost = clamp2(1 - remaining / 26, 0, 1);
      const scale = this.focal / z;
      const lx = this.sx(-HALF_TRACK - 0.15, z);
      const rx = this.sx(HALF_TRACK + 0.15, z);
      const cx = (lx + rx) * 0.5;
      const baseY = this.sy(0, z);
      const topY = this.sy(GRID3X3.topY + 0.1, z);
      const archW = rx - lx;
      const archH = baseY - topY;
      const beamH = Math.max(4, scale * 0.56);
      const pillarW = Math.max(3, scale * 0.3);
      const pulse = 0.78 + 0.22 * Math.sin(time * 10);
      ctx.save();
      // Светящаяся завеса выходного портала во весь коридор 3×3 (усиливается при приближении)
      ctx.globalCompositeOperation = "lighter";
      const curtain = ctx.createRadialGradient(cx, topY + archH * 0.5, archW * 0.06, cx, topY + archH * 0.5, Math.max(archW, archH) * 0.72);
      curtain.addColorStop(0, "#ffffff");
      curtain.addColorStop(0.32, "#fff3b0cc");
      curtain.addColorStop(0.68, "#78f5ff88");
      curtain.addColorStop(1, "#78f5ff00");
      ctx.globalAlpha = alpha * Math.min(1, 0.52 + 0.2 * pulse + nearBoost * 0.42);
      ctx.fillStyle = curtain;
      ctx.fillRect(lx, topY, archW, archH);
      // Внешнее свечение стоек и перекладины
      ctx.fillStyle = "#ffd86b";
      ctx.globalAlpha = alpha * 0.34 * pulse;
      ctx.fillRect(lx - pillarW * 1.4, topY - beamH * 0.4, pillarW * 2.8, archH + beamH * 0.4);
      ctx.fillRect(rx - pillarW * 1.4, topY - beamH * 0.4, pillarW * 2.8, archH + beamH * 0.4);
      ctx.fillRect(lx - pillarW, topY - beamH * 0.9, archW + pillarW * 2, beamH * 1.8);
      // Каркас арки
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = alpha * 0.96;
      ctx.fillStyle = "#161230";
      ctx.fillRect(lx - pillarW * 0.5, topY, pillarW, archH);
      ctx.fillRect(rx - pillarW * 0.5, topY, pillarW, archH);
      ctx.fillRect(lx - pillarW * 0.5, topY - beamH * 0.45, archW + pillarW, beamH);
      ctx.strokeStyle = "#ffd86b";
      ctx.lineWidth = Math.max(1.4, scale * 0.055);
      ctx.strokeRect(lx - pillarW * 0.5, topY - beamH * 0.45, archW + pillarW, beamH);
      ctx.fillStyle = "#78f5ff";
      ctx.fillRect(lx, topY - beamH * 0.08, archW, Math.max(1.5, beamH * 0.14));
      if (beamH >= 10) {
        ctx.fillStyle = "#fff9e0";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${Math.round(beamH * 0.58)}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillText("ВЫХОД", cx, topY + beamH * 0.05);
      }
      ctx.restore();
    }
    drawWinFireworks(frame) {
      const { ctx, width: w, height: h } = this;
      const bursts = [
        [0.24, 0.24, 0.0, "#78f5ff"],
        [0.76, 0.22, 0.22, "#ff5fd2"],
        [0.5, 0.18, 0.42, "#ffd15b"],
        [0.34, 0.3, 0.65, "#68ffc3"],
        [0.68, 0.28, 0.82, "#ff7854"]
      ];
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const [fx, fy, delay, color] of bursts) {
        const age = frame.winTime - delay;
        if (age < 0 || age > 0.95) continue;
        const t = age / 0.95;
        const cx = w * fx;
        const cy = h * fy;
        const reach = Math.min(w, h) * (0.04 + 0.17 * (1 - (1 - t) * (1 - t)));
        ctx.globalAlpha = (1 - t) * 0.95;
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const ray = PARTICLE_RAYS[i];
          const px = cx + ray.x * ray.reach * reach;
          const py = cy + ray.y * ray.reach * reach + t * t * h * 0.04;
          spark(ctx, px, py, Math.max(1.5, (1 - t) * 6.5), 1.4);
        }
        ctx.fill();
      }
      ctx.restore();
    }
    drawRush(frame) {
      const nitro = frame.nitroTimer > 0 ? 1 : 0;
      const rush = Math.max(nitro * 0.9, smoothstep((frame.speed - 12) / 14));
      if (rush < 0.015) return;
      const ctx = this.ctx;
      ctx.globalAlpha = rush * (nitro ? 0.28 : 0.14);
      ctx.strokeStyle = nitro ? "#ffd86b" : "#9de9ff";
      ctx.lineWidth = Math.max(1, this.height * 18e-4);
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const side = i % 2 ? 1 : -1;
        const x = side * (HALF_TRACK + 0.8 + i * 7 % 5 * 0.68);
        const z = this.nearVisible + ((i * 3.7 - frame.distance * 1.15) % 33 + 33) % 33;
        const end = z + 0.65 + rush * 1.05;
        ctx.moveTo(this.sx(x, z), this.sy(0.22, z));
        ctx.lineTo(this.sx(x, end), this.sy(0.22, end));
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    drawPopups(frame) {
      if (!frame.popups || frame.popups.length === 0) return;
      const { ctx } = this;
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = this.popupFont;
      for (const p of frame.popups) {
        const age = frame.time - p.time;
        if (age < 0 || age > 0.95) continue;
        const t = age / 0.95;
        const x = this.sx(p.x, CAM.playerZ);
        const y = this.sy(p.y + 1.15 + t * 0.95, CAM.playerZ);
        ctx.globalAlpha = Math.sin(Math.min(1, t * 4) * Math.PI * 0.5) * (1 - t * t);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, x, y);
      }
      ctx.restore();
    }
    drawTrail(frame) {
      const { effects, distance, time } = frame;
      const style = effects.selected.trail;
      if (style === "off" || effects.count < 2) return;
      const { ctx, skin } = this;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const scale = clamp2(this.focal / 420, 0.8, 2.45);
      const comet = style === "comet";
      const pulse = style === "pulse";
      const glow = comet ? skin.exhaust : pulse ? skin.accent : skin.light;
      const wingOffset = pulse ? 0.43 : 0.52;
      const line = comet ? 2.1 : 1.3;
      const sides = TRAIL_SIDES[style];
      const twoSides = sides.length === 2;
      const nPts = effects.count + 1;
      const tx0 = this._trailX0, ty0 = this._trailY0, tx1 = this._trailX1, ty1 = this._trailY1;
      const tBand = this._trailBand, tSkip = this._trailSkip;
      const s0 = sides[0], s1 = twoSides ? sides[1] : 0;
      for (let index = 0; index < nPts; index++) {
        const sample = index === effects.count ? null : effects.point(index);
        const z = sample ? CAM.playerZ + (sample.distance - distance) * TRAIL_DRIFT : CAM.playerZ;
        const age = sample ? time - sample.time : 0;
        if (z <= CAM.nearZ || age > 0.41) {
          tBand[index] = -1;
          continue;
        }
        tBand[index] = age > 0.22 ? 0 : age > 0.105 ? 1 : 2;
        tSkip[index] = pulse && Math.floor((sample ? sample.time : time) * 25) % 3 === 0 ? 1 : 0;
        const px = sample ? sample.x : frame.player.x;
        const py = sample ? sample.y : frame.player.y + 0.43;
        const bank = sample ? sample.tilt : frame.player.tilt;
        const off = wingOffset + age * 0.17;
        tx0[index] = this.sx(px + s0 * off, z);
        ty0[index] = this.sy(py - s0 * bank * 0.42, z);
        if (twoSides) {
          tx1[index] = this.sx(px + s1 * off, z);
          ty1[index] = this.sy(py - s1 * bank * 0.42, z);
        }
      }
      for (let band = 0; band < 3; band++) {
        const opacity = TRAIL_OPACITY[band];
        const width = line * scale * (0.62 + band * 0.2);
        ctx.beginPath();
        for (let index = 1; index < nPts; index++) {
          if (tBand[index] !== band || tBand[index - 1] < 0 || tSkip[index]) continue;
          ctx.moveTo(tx0[index - 1], ty0[index - 1]);
          ctx.lineTo(tx0[index], ty0[index]);
          if (twoSides) {
            ctx.moveTo(tx1[index - 1], ty1[index - 1]);
            ctx.lineTo(tx1[index], ty1[index]);
          }
        }
        ctx.strokeStyle = glow;
        if (PERF.trailGlow) {
          ctx.globalAlpha = opacity * 0.12;
          ctx.lineWidth = width * 9;
          ctx.stroke();
        }
        ctx.globalAlpha = opacity * 0.2;
        ctx.lineWidth = width * 4.6;
        ctx.stroke();
        ctx.globalAlpha = opacity;
        ctx.lineWidth = width;
        ctx.stroke();
        if (band === 2) {
          ctx.globalAlpha = 0.18;
          ctx.strokeStyle = "#f4ffff";
          ctx.lineWidth = width * 0.36;
          ctx.stroke();
        }
      }
      this.drawTrailParticles(frame, style, glow, wingOffset);
      ctx.restore();
    }
    drawTrailParticles(frame, style, color, wingOffset) {
      const { ctx } = this;
      const { effects, distance, time } = frame;
      for (let band = 0; band < 3; band++) {
        ctx.beginPath();
        for (let index = 0; index < effects.count; index++) {
          const sample = effects.point(index);
          const age = time - sample.time;
          const z = CAM.playerZ + (sample.distance - distance) * TRAIL_DRIFT - age;
          if (z <= CAM.nearZ || age > 0.41 || Math.min(2, Math.floor(age * 9)) !== band) continue;
          const worldScale = this.focal / z;
          const size = clamp2(worldScale * (0.036 - age * 0.05), 1.2, 5.4);
          const key = Math.floor(sample.time * 650);
          for (let i = 0; i < 3; i++) {
            const ray = PARTICLE_RAYS[(key + i * 5) % PARTICLE_RAYS.length];
            const engine = style === "comet" ? 0 : (i % 2 ? 1 : -1) * wingOffset;
            const spread = 0.15 + age * (2.8 + ray.reach);
            const x = this.sx(sample.x + engine + ray.x * spread, z);
            const y = this.sy(sample.y + ray.y * spread * 0.64 + age * 0.94, z);
            const halfSize = size * (0.68 + ray.reach * 0.48);
            if (i % 3 === 0) {
              spark(ctx, x, y, halfSize);
            } else {
              ctx.rect(x - halfSize * 0.47, y - halfSize * 0.47, halfSize * 0.94, halfSize * 0.94);
            }
          }
        }
        ctx.globalAlpha = SPARK_OPACITY[band];
        ctx.fillStyle = band === 0 ? "#eafaff" : color;
        ctx.fill();
        if (PERF.trailGlow) {
          ctx.globalAlpha *= 0.48;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }
    drawBursts(frame) {
      const burstLimit = PERF.tier >= 2 ? 8 : PERF.tier === 1 ? 5 : 3;
      const allBursts = frame.effects.bursts;
      for (let bi = Math.max(0, allBursts.length - burstLimit); bi < allBursts.length; bi++) {
        const burst = allBursts[bi];
        const age = frame.time - burst.time;
        const z = CAM.playerZ - 1.65 * (1 - Math.exp((burst.distance - frame.distance) * 0.2));
        this.paintBurst(
          burst.style,
          this.sx(burst.x, z),
          this.sy(burst.y + age * 0.9, z),
          Math.min(this.focal / z, this.height * 0.18) * burst.intensity,
          age
        );
      }
    }
    paintBurst(style, x, y, scale, age) {
      if (style === "off" || age < 0 || age >= BURST_LIFE) return;
      const { ctx, skin } = this;
      const t = age / BURST_LIFE;
      const lift = 1 - (1 - t) * (1 - t) * (1 - t);
      const tone = style === "stars" || style === "halo" ? 0.16 : style === "impact" ? 0.7 : style === "nearmiss" ? 0.58 : 0.4;
      const strength = (1 - t) * (1 - t) * (1 - t * 0.5) * Math.min(1, t * 12) * tone;
      const rings = style === "rings";
      const wave = style === "wave";
      const halo = style === "halo";
      const stars = style === "stars";
      const dust = style === "dust";
      const impact = style === "impact";
      const nearmiss = style === "nearmiss";
      const color = stars || halo ? "#ffcf63" : nearmiss ? "#ff9f43" : impact ? "#ff7b9b" : wave || dust ? skin.accent : skin.light;
      ctx.save();
      ctx.lineCap = "round";
      if (rings || wave || halo) {
        ctx.beginPath();
        for (let i = 0; i < (halo ? 1 : 2); i++) {
          const radius = scale * (0.2 + lift * (wave ? 1.1 : 0.8) + i * 0.2);
          const vertical = halo ? 0.85 : 0.22;
          const centerY = y - (rings ? i * scale * lift * 0.28 : 0);
          ctx.moveTo(x + radius, centerY);
          ctx.ellipse(x, centerY, radius, radius * vertical, 0, 0, TAU);
        }
        const lineWidth = Math.max(1, scale * (0.026 - t * 0.018));
        ctx.globalAlpha = strength * 0.25;
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth * 4.5;
        ctx.stroke();
        ctx.globalAlpha = strength * 0.94;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
        if (t < 0.34) {
          ctx.globalAlpha = (1 - t / 0.34) * 0.5 * tone;
          ctx.strokeStyle = "#fff7f4";
          ctx.lineWidth = Math.max(0.8, lineWidth * 0.35);
          ctx.stroke();
        }
      }
      if (!halo || t < 0.76) {
        const count = rings || wave || halo ? 8 : 12;
        const reach = scale * (0.36 + lift * (impact ? 1.45 : 0.95));
        const size = Math.max(0.8, scale * (0.032 - t * 0.02));
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const ray = PARTICLE_RAYS[i];
          const xPos = x + ray.x * ray.reach * reach;
          const yPos = y + ray.y * ray.reach * reach * (dust || wave ? 0.35 : 0.75) - scale * lift * (rings ? 0.65 : dust || wave ? 0.26 : 0.66);
          const pointSize = size * (0.48 + i % 5 * 0.19);
          if (stars || halo) {
            spark(ctx, xPos, yPos, pointSize, 1.55);
          } else if (dust || wave) {
            const width = pointSize * (1.1 + i % 3 * 0.37);
            ctx.moveTo(xPos + width, yPos);
            ctx.ellipse(xPos, yPos, width, pointSize * 0.67, 0, 0, TAU);
          } else {
            ctx.moveTo(xPos, yPos);
            ctx.lineTo(xPos - ray.x * pointSize * 3, yPos - ray.y * pointSize * 3 + pointSize);
          }
        }
        ctx.globalAlpha = strength * 0.92;
        if (stars || halo || dust || wave) {
          ctx.fillStyle = color;
          ctx.fill();
          ctx.globalAlpha *= 0.34;
          ctx.strokeStyle = "#fff9ef";
          ctx.lineWidth = Math.max(0.6, size * 0.27);
          ctx.stroke();
        } else {
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1.1, size * 1.26);
          ctx.stroke();
          ctx.globalAlpha *= 0.6;
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = Math.max(0.52, size * 0.4);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    renderGaragePreview(canvas, effects, time, showEffects) {
      if (!canvas || !this.skin || !this.ship) return;
      const w = Math.max(1, canvas.clientWidth);
      const h = Math.max(1, canvas.clientHeight);
      const ratio = Math.min(window.devicePixelRatio || 1, PERF.maxDpr);
      const pw = Math.max(1, Math.round(w * ratio));
      const ph = Math.max(1, Math.round(h * ratio));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const prevCtx = this.ctx;
      const ctx = canvas.getContext("2d");
      this.ctx = ctx;
      ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Лёгкая студийная неоновая сетка пола
      const horizonY = h * 0.66;
      ctx.save();
      ctx.strokeStyle = this.skin.light;
      ctx.globalAlpha = 0.14;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = -5; i <= 5; i++) {
        ctx.moveTo(w * 0.5 + i * (w * 0.045), horizonY);
        ctx.lineTo(w * 0.5 + i * (w * 0.19), h);
      }
      for (let r = 0; r < 4; r++) {
        const t = (r + 1) / 4;
        const gy = horizonY + (h - horizonY) * (t * t);
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
      }
      ctx.stroke();
      ctx.restore();

      const phase = time % 3.4;
      const size = Math.min(w * 0.62, h * 1.15);
      const cx = w * 0.5;
      const ground = h * 0.56;
      const air = showEffects ? clamp2((phase - 0.6) / 0.8, 0, 1) : 0;
      const x = cx + (showEffects ? Math.sin(phase / 3.4 * TAU) * size * 0.08 : 0);
      const y = ground - Math.sin(air * Math.PI) * size * 0.24 + Math.sin(time * 2.35) * size * 0.024;

      ctx.globalAlpha = 0.65;
      ctx.drawImage(this.reflection, x - size * 0.72, y - size * 0.54, size * 1.44, size * 1.18);
      ctx.globalAlpha = 1;

      if (showEffects) {
        this.drawPreviewTrail(effects.trail, x, y, size * 0.88, time);
        const sc = size * 0.36;
        this.paintBurst(effects.jump, cx, ground + size * 0.08, sc, phase - 0.6);
        this.paintBurst(effects.landing, cx, ground + size * 0.08, sc, phase - 1.4);
        this.paintBurst(effects.coin, x + size * 0.18, ground - size * 0.09, sc, phase - 2.14);
      }

      this.paintShip(x, y, size * 0.76, {
        roll: 0,
        yaw: showEffects ? 0 : Math.sin(time * 0.7) * 0.32,
        pitch: Math.sin(air * Math.PI) * 0.22,
        view: -0.78 + 0.12 * Math.sin(time * 0.63),
        time
      });

      const halo = size * 0.022;
      ctx.beginPath();
      spark(ctx, x - size * 0.3, y - size * 0.16, halo);
      spark(ctx, x + size * 0.27, y - size * 0.21, halo * 0.74);
      spark(ctx, x + size * 0.35, y + size * 0.06, halo * 0.5);
      ctx.fillStyle = this.skin.light;
      ctx.globalAlpha = 0.62;
      ctx.fill();
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = "#f2fdff";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
      this.ctx = prevCtx;
    }
    drawAppearancePreview(effects, time, showEffects) {
      const { ctx, width: w, height: h, skin } = this;
      const wide = w > h;
      const phase = time % 3.4;
      const width = Math.min(w * (wide ? 0.43 : 0.91), h * (wide ? 0.72 : 0.52));
      const cx = w * (wide ? 0.74 : 0.5);
      const ground = h * (wide ? 0.62 : 0.32);
      const air = showEffects ? clamp2((phase - 0.6) / 0.8, 0, 1) : 0;
      const x = cx + (showEffects ? Math.sin(phase / 3.4 * TAU) * width * 0.08 : 0);
      const y = ground - Math.sin(air * Math.PI) * width * 0.33 + Math.sin(time * 2.35) * width * 0.024;
      ctx.globalAlpha = 0.63;
      ctx.drawImage(this.reflection, x - width * 0.76, y - width * 0.58, width * 1.52, width * 1.25);
      ctx.globalAlpha = 1;
      if (showEffects) {
        this.drawPreviewTrail(effects.trail, x, y, width, time);
        const scale = width * 0.43;
        this.paintBurst(effects.jump, cx, ground + width * 0.09, scale, phase - 0.6);
        this.paintBurst(effects.landing, cx, ground + width * 0.09, scale, phase - 1.4);
        this.paintBurst(effects.coin, x + width * 0.19, ground - width * 0.11, scale, phase - 2.14);
      }
      this.paintShip(x, y, width * 0.83, {
        roll: 0,
        yaw: 0,
        pitch: Math.sin(air * Math.PI) * 0.22,
        view: -0.77 + 0.13 * Math.sin(time * 0.63),
        time
      });
      const halo = width * 0.024;
      ctx.beginPath();
      spark(ctx, x - width * 0.33, y - width * 0.18, halo);
      spark(ctx, x + width * 0.29, y - width * 0.24, halo * 0.74);
      spark(ctx, x + width * 0.39, y + width * 0.06, halo * 0.5);
      ctx.fillStyle = skin.light;
      ctx.globalAlpha = 0.62;
      ctx.fill();
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = "#f2fdff";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    drawPreviewTrail(style, x, y, width, time) {
      if (style === "off") return;
      const { ctx, skin } = this;
      const color = style === "comet" ? skin.exhaust : style === "pulse" ? skin.accent : skin.light;
      ctx.save();
      ctx.lineCap = "round";
      if (style === "pulse") ctx.setLineDash([width * 0.065, width * 0.04]);
      ctx.beginPath();
      for (const side of TRAIL_SIDES[style]) {
        const start = x + side * width * 0.2;
        ctx.moveTo(start, y + width * 0.14);
        ctx.quadraticCurveTo(
          start - width * 0.08,
          y + width * 0.25,
          start - width * (0.43 + side * 0.065),
          y + width * 0.44
        );
      }
      for (const [alpha, weight, paint] of [[0.07, 0.06, color], [0.12, 0.034, color], [0.4, 0.008, color], [0.2, 3e-3, "#f4ffff"]]) {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = paint;
        ctx.lineWidth = Math.max(1, width * weight);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (let band = 0; band < 2; band++) {
        ctx.beginPath();
        for (let i = band; i < PARTICLE_RAYS.length; i += 2) {
          const ray = PARTICLE_RAYS[i];
          const age = (time * 1.8 + i * 0.317) % 1;
          const side = style === "comet" ? 0 : i % 4 < 2 ? -1 : 1;
          const px = x + width * (side * 0.2 - 0.43 * age * age + ray.x * (0.07 + age * 0.16));
          const py = y + width * (0.17 + age * 0.29 + ray.y * age * 0.14);
          const size = Math.max(1, width * (0.016 - 0.01 * age) * ray.reach);
          if (band === 0) spark(ctx, px, py, size * 1.35);
          else ctx.rect(px, py, size * 1.35, size * 1.35);
        }
        ctx.globalAlpha = band === 0 ? 0.32 : 0.18;
        ctx.fillStyle = band === 0 ? "#edfbff" : color;
        ctx.fill();
        if (band === 0) {
          ctx.globalAlpha = 0.48;
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1, width * 5e-3);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    drawGhost(frame) {
      const g = frame.ghostState;
      if (!g) return;
      const z = CAM.playerZ + (g.d - frame.distance);
      if (z <= CAM.nearZ || z >= CAM.farZ) return;
      const { ctx } = this;
      const scale = this.focal / z;
      const x = this.sx(g.x, z);
      const y = this.sy(g.y + 0.3, z);
      const width = scale * 1.62;
      const centerY = y - width * 0.15 + (g.slide ? width * 0.04 : 0);
      const farFade = clamp2((CAM.farZ - z) / 26, 0, 1);
      const nearFade = clamp2((z - CAM.nearZ) / 1.5, 0, 1);
      const fade = farFade * nearFade;
      if (fade <= 0.02) return;
      if (!this._ghostShip) {
        this._ghostShip = shipMaterials({
          light: "#68ffc3",
          accent: "#00f0ff",
          body: "#082430",
          exhaust: "#68ffc3",
          finish: "wire"
        });
      }
      ctx.save();
      ctx.globalAlpha = 0.48 * fade;
      drawShipModel(ctx, x, centerY, width, this._ghostShip, {
        yaw: g.tilt * 0.3,
        roll: -g.tilt * 0.7,
        pitch: (g.slide ? 0.24 : 0) + (g.trick ? frame.time * 12 : 0),
        view: 0,
        road: {
          horizontal: (x - this.width / 2) / this.focal,
          vertical: (centerY - this.horizon) / this.focal,
          depthScale: width / this.focal
        },
        thrust: g.nitro ? 1.25 : 0.78,
        time: frame.time
      });
      ctx.globalAlpha = 0.9 * fade;
      ctx.font = `700 ${clamp2(Math.round(scale * 0.28), 11, 16)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = "#68ffc3";
      ctx.fillText(g.name || "Призрак", x, centerY - width * 0.36);
      ctx.restore();
    }
    drawContactShadow(frame) {
      const { ctx } = this;
      const { player } = frame;
      const z = CAM.playerZ;
      const scale = this.focal / z;
      const surface = Math.min(player.y, player.surfaceHeight);
      const height = Math.max(0, player.y - surface);
      const size = scale * 1.65 / (1 + height * 0.19);
      const x = this.sx(player.x, z);
      const y = this.sy(surface, z);
      const crashFade = 1 - clamp2(frame.crashTime / CONFIG.game.crashDuration, 0, 1);
      ctx.globalAlpha = 0.85 * crashFade / (1 + height * 0.58);
      ctx.drawImage(this.contactShadow, x - size * 0.5, y - size * 0.12, size, size * 0.24);
      ctx.globalAlpha = 1;
    }
    drawPlayer(frame) {
      const ctx = this.ctx;
      const { player, time } = frame;
      const z = CAM.playerZ;
      const scale = this.focal / z;
      const crash = clamp2(frame.crashTime / CONFIG.game.crashDuration, 0, 1);
      const motion = frame.reducedMotion ? 0 : crash;
      const direction = player.tilt < -0.05 ? -1 : 1;
      const x = this.sx(player.x, z) + direction * scale * motion * 0.97;
      const quiet = frame.reducedMotion;
      const hover = quiet ? 0 : player.hoverOffset + 0.028 * Math.sin(time * 3.8) + 9e-3 * Math.sin(time * 6.1);
      const y = this.sy(player.y + 0.3 + hover, z);
      const slide = player.slideBlend;
      const width = scale * 1.65;
      const centerY = y - width * (0.15 + 0.27 * Math.sin(Math.PI * motion) - 0.28 * motion) + width * 0.04 * slide;
      if (motion > 0 && motion < 1) this.drawCrashDebris(x, centerY, width, motion, direction);
      const blink = frame.invulnTimer > 0 && frame.nitroTimer <= 0 ? (0.42 + 0.58 * Math.abs(Math.sin(time * 24))) : 1;
      ctx.globalAlpha = (1 - crash * 0.88) * blink;
      const flightTurn = player.flipAngle + player.flipResidual;
      const bank = player.tilt * (quiet ? 0.5 : 1);
      const nitroBoost = frame.nitroTimer > 0 ? 0.45 : 0;
      this.paintShip(x, centerY, width, {
        yaw: direction * motion * 2.2 + bank * 0.32,
        roll: -bank * 0.78 + Math.sin(flightTurn) * (quiet ? 0 : 0.13) + direction * motion * 3.8,
        pitch: flightTurn + player.visualPitch + slide * 0.24 + motion * 2.3,
        view: 0,
        road: {
          horizontal: (x - this.width / 2) / this.focal,
          vertical: (centerY - this.horizon) / this.focal,
          depthScale: width / this.focal
        },
        thrust: (1 - crash) * clamp2(0.7 + nitroBoost + frame.speed * 4e-3 + Math.abs(bank) * 0.4 + (player.trickTime === null ? 0 : 0.13), 0, 1.35),
        time
      });
      if (crash === 0 && (frame.magnetTimer > 0 || (frame.shield && this.shieldBubbleSprite))) {
        ctx.globalCompositeOperation = "lighter";
        if (frame.magnetTimer > 0) {
          ctx.strokeStyle = COL.magnet;
          ctx.lineWidth = Math.max(1.2, width * 0.014);
          for (let i = 0; i < 2; i++) {
            const p = (time * 1.9 + i * 0.5) % 1;
            ctx.globalAlpha = (1 - p) * 0.45;
            ctx.beginPath();
            ctx.ellipse(x, centerY, width * (0.45 + p * 0.55), width * (0.2 + p * 0.24), 0, 0, TAU);
            ctx.stroke();
          }
        }
        if (frame.shield && this.shieldBubbleSprite) {
          ctx.globalAlpha = 1;
          const r = width * (0.66 + 0.025 * Math.sin(time * 7));
          ctx.drawImage(this.shieldBubbleSprite, x - r, centerY - r, r * 2, r * 2);
        }
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.globalAlpha = 1;
    }
    drawCrashDebris(x, y, width, progress, direction) {
      const { ctx, skin } = this;
      const spread = width * (0.12 + progress * 1.05);
      ctx.save();
      ctx.globalAlpha = (1 - progress) * 0.95;
      for (let band = 0; band < 2; band++) {
        ctx.fillStyle = band === 0 ? skin.exhaust : skin.accent;
        ctx.beginPath();
        for (let i = band; i < PARTICLE_RAYS.length; i += 2) {
          const ray = PARTICLE_RAYS[i];
          const px = x + spread * (ray.x * ray.reach - direction * progress * 0.4);
          const py = y + spread * ray.y * ray.reach + width * progress * progress * 0.38;
          spark(ctx, px, py, width * (0.01 + ray.reach * 0.02) * (1 - progress * 0.7));
        }
        ctx.fill();
      }
      ctx.restore();
    }
    drawMenuOverlayShip(frame) {
      const { ctx, width: w, height: h } = this;
      ctx.setTransform(this.canvas.width / Math.max(1, w), 0, 0, this.canvas.height / Math.max(1, h), 0, 0);
      if (frame.appearancePreview) {
        this.drawAppearancePreview(frame.effects.selected, frame.effectPreview ?? frame.demoTime, frame.effectPreview !== null);
      } else {
        this.drawDemo(frame.demoTime);
      }
    }
    drawDemo(time) {
      const { ctx, width: w, height: h } = this;
      const wide = w > h;
      const phase = time % 12;
      const startX = w * 0.5;
      const startY = h * (wide ? 0.44 : 0.48);
      const sway = Math.sin(time * 0.85) * w * (wide ? 0.035 : 0.07);
      const zoomOut = smoothstep((phase - 8.2) / 1.6);
      const arrival = smoothstep((phase - 10.0) / 1.8);
      const travel = zoomOut * (1 - arrival);
      const returnArc = phase >= 10.0 ? Math.sin(arrival * Math.PI) : 0;
      const flip = smoothstep((phase - 3.2) / 1.6);
      const roll = smoothstep((phase - 5.4) / 1.45);
      const width = Math.min(w * (wide ? 0.34 : 0.7), h * (wide ? 0.52 : 0.36));
      const px = startX + sway + w * travel * 0.22 - w * returnArc * 0.12;
      const py = startY + Math.sin(time * 2.1) * h * 0.018 - h * travel * (wide ? 0.22 : 0.15) - h * returnArc * 0.06;
      const shipW = width * 0.9 * (1 - travel * 0.72);
      ctx.globalAlpha = 0.55 * (1 - travel * 0.7);
      ctx.drawImage(this.reflection, px - shipW * 0.82, py - shipW * 0.62, shipW * 1.64, shipW * 1.32);
      ctx.globalAlpha = 1;
      this.paintShip(px, py, shipW, {
        roll: TAU * roll,
        pitch: TAU * flip,
        yaw: 0,
        view: -0.78 + Math.sin(time * 0.5) * 0.12,
        time
      });
    }
    paintShip(x, y, width, orientation) {
      drawShipModel(this.ctx, x, y, width, this.ship, { thrust: 0.72, ...orientation });
    }
    drawOncomingWarnings(frame) {
      const items = frame.world?.items;
      if (!items || !items.length) return;
      const { ctx, width: w, horizon } = this;
      const pulse = 0.55 + 0.45 * Math.sin(frame.time * 18);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.taken || !it.oncoming) continue;
        const distAhead = it.d - frame.distance;
        if (distAhead <= 10 || distAhead > 125) continue;
        const relSpeed = Math.max(1, frame.speed + (it.oncomingSpeed || 0));
        const eta = distAhead / relSpeed;
        if (eta < 0.2 || eta > 2.3) continue;
        const urgency = clamp2(1 - (eta - 0.2) / 2.1, 0, 1);
        const cx = clamp2(this.sx(it.x, 18), 36, w - 36);
        const cy = Math.max(66 + this.safeInsets.top, horizon + 18);
        const r = 17 + urgency * 4;
        ctx.save();
        ctx.globalAlpha = (0.52 + 0.48 * pulse) * (0.65 + 0.35 * urgency);
        // Треугольный неоновый знак предупреждения
        ctx.fillStyle = "#2b0714dd";
        ctx.strokeStyle = urgency > 0.6 ? "#ff3b5c" : "#ffd15b";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r * 0.96, cy + r * 0.72);
        ctx.lineTo(cx - r * 0.96, cy + r * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fff5f7";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `900 ${Math.round(r * 0.95)}px system-ui, sans-serif`;
        ctx.fillText("!", cx, cy + r * 0.12);
        ctx.restore();
      }
    }
    drawHud(frame) {
      const { ctx, width: w, height: h, safeInsets } = this;
      const pad = this.hudPad;
      const padTop = Math.max(6, Math.round(pad * 0.4)) + safeInsets.top;
      const padLeft = pad + safeInsets.left;
      const padRight = pad + safeInsets.right;
      const fontSize = this.hudFontSize;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = COL.text;
      ctx.font = this.hudFont;
      ctx.fillText(String(frame.score), padLeft, padTop);
      const subFont = this.hudSubFontSize;
      ctx.font = this.hudSubFont;
      ctx.fillStyle = "#ffdf78";
      ctx.fillText(`● ${frame.world.coins}`, padLeft, padTop + fontSize * 1.1);
      let leftY = padTop + fontSize * 1.85;
      if (frame.state !== "over") {
        const badgeW = Math.min(w * 0.22, 108);
        if (frame.shield) {
          ctx.fillStyle = COL.shield;
          ctx.fillText(frame.infiniteShield ? "🛡 Щит ∞" : "🛡 Щит", padLeft, leftY);
          leftY += subFont * 1.25;
        }
        if (frame.magnetTimer > 0) {
          ctx.fillStyle = COL.magnet;
          ctx.fillText("🧲 Магнит", padLeft, leftY);
          ctx.fillStyle = "#27334e";
          ctx.fillRect(padLeft, leftY + subFont * 1.15, badgeW, 3.5);
          ctx.fillStyle = COL.magnet;
          ctx.fillRect(padLeft, leftY + subFont * 1.15, badgeW * clamp2(frame.magnetTimer / (frame.magnetMax || CONFIG.powerups.magnetDuration), 0, 1), 3.5);
          leftY += subFont * 1.65;
        }
        if (frame.nitroTimer > 0) {
          ctx.fillStyle = COL.nitro;
          ctx.fillText("⚡ Нитро", padLeft, leftY);
          ctx.fillStyle = "#27334e";
          ctx.fillRect(padLeft, leftY + subFont * 1.15, badgeW, 3.5);
          ctx.fillStyle = COL.nitro;
          ctx.fillRect(padLeft, leftY + subFont * 1.15, badgeW * clamp2(frame.nitroTimer / (frame.nitroMax || CONFIG.powerups.nitroDuration), 0, 1), 3.5);
          leftY += subFont * 1.65;
        }
        if (frame.hyperRemaining > 0) {
          ctx.fillStyle = "#ffdf78";
          ctx.fillText(`🚀 Рывок ${Math.ceil(frame.hyperRemaining)} м`, padLeft, leftY);
          ctx.fillStyle = "#27334e";
          ctx.fillRect(padLeft, leftY + subFont * 1.15, badgeW, 3.5);
          ctx.fillStyle = "#ffdf78";
          ctx.fillRect(padLeft, leftY + subFont * 1.15, badgeW * clamp2(frame.hyperRemaining / 1000, 0, 1), 3.5);
          leftY += subFont * 1.65;
        }
        if (frame.portalActive) {
          const exiting = frame.portalExitDist > 0;
          ctx.fillStyle = exiting ? "#ffd86b" : "#00f0ff";
          ctx.fillText(exiting ? "🌀 Выход из 3×3…" : `🌀 3×3 ×2 · ${Math.ceil(Math.max(0, frame.portalTimer))}с`, padLeft, leftY);
          ctx.fillStyle = "#27334e";
          ctx.fillRect(padLeft, leftY + subFont * 1.15, badgeW, 3.5);
          ctx.fillStyle = exiting ? "#ffd86b" : "#00f0ff";
          ctx.fillRect(padLeft, leftY + subFont * 1.15, badgeW * clamp2(frame.portalTimer / (frame.portalMax || 21), 0, 1), 3.5);
        }
      }
      if (frame.ghostState && frame.state !== "over") {
        const diffM = Math.round(frame.distance - frame.ghostState.d);
        const ahead = diffM >= 0;
        const gLabel = `${frame.ghostState.name}: ${ahead ? "+" : ""}${diffM} м`;
        const boxW = Math.min(w * 0.62, 236);
        const boxH = 26;
        const bx = w * 0.5 - boxW * 0.5;
        const by = padTop + 52;
        ctx.save();
        ctx.fillStyle = "#0b1229dd";
        ctx.strokeStyle = ahead ? "#68ffc3" : "#ff5fd2";
        ctx.lineWidth = 1.4;
        ctx.fillRect(bx, by, boxW, boxH);
        ctx.strokeRect(bx, by, boxW, boxH);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = ahead ? "#68ffc3" : "#ff85de";
        ctx.font = `800 ${Math.max(11, Math.round(subFont * 0.9))}px system-ui, sans-serif`;
        ctx.fillText(gLabel, w * 0.5, by + boxH * 0.52);
        ctx.restore();
      }
      // Индикатор приближения портала 3×3 или ERROR (за 200 м до арки)
      if (!this.level.goal && !frame.portalActive && frame.portalDist > 0 && frame.state !== "over") {
        const remPortal = frame.portalDist - frame.distance;
        if (remPortal > 0 && remPortal <= 200) {
          const isErr = frame.portalKind === "error";
          const isTun = frame.portalKind === "tunnel";
          const pCol = isErr ? "#ff2a5f" : isTun ? "#c04aff" : "#00f0ff";
          const pLane = frame.portalLane ?? 1;
          const laneTxt = pLane === 0 ? "← ЛЕВАЯ" : pLane === 2 ? "ПРАВАЯ →" : "↑ ЦЕНТР";
          const pulse = 0.72 + 0.28 * Math.sin(frame.time * 10);
          const boxW = Math.min(w * 0.66, 248);
          const boxH = 38;
          const bx = w * 0.5 - boxW * 0.5;
          const by = padTop + 52;
          ctx.save();
          ctx.fillStyle = isErr ? "#1b0816e0" : isTun ? "#160829e0" : "#0b1229dd";
          ctx.strokeStyle = pCol;
          ctx.globalAlpha = 0.94;
          ctx.lineWidth = 1.5;
          ctx.fillRect(bx, by, boxW, boxH);
          ctx.strokeRect(bx, by, boxW, boxH);
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillStyle = isErr ? "#ff7a9c" : isTun ? "#e09eff" : "#78f5ff";
          ctx.font = `800 ${Math.max(11, Math.round(subFont * 0.86))}px system-ui, sans-serif`;
          const pTitle = isErr ? "⚠ ПОРТАЛ ERROR" : isTun ? "🌀 ПОРТАЛ 360°" : "🌀 ПОРТАЛ 3×3";
          ctx.fillText(`${pTitle} · ${Math.ceil(remPortal)} м · ${laneTxt}`, w * 0.5, by + 5);
          const segGap = 5;
          const segW = (boxW - 24 - segGap * 2) / 3;
          const segY = by + boxH - 10;
          for (let l = 0; l < 3; l++) {
            ctx.fillStyle = l === pLane ? (pulse > 0.85 ? "#ffffff" : pCol) : "#233354";
            ctx.fillRect(bx + 12 + l * (segW + segGap), segY, segW, 5);
          }
          ctx.restore();
        }
      }
      ctx.textAlign = "right";
      ctx.fillStyle = COL.text;
      ctx.fillText(`Рекорд ${frame.best}`, w - padRight, padTop);
      let rightY = padTop + fontSize * 0.78;
      if (this.level.goal) {
        const shownDist = Math.min(Math.floor(frame.distance), this.level.goal);
        ctx.fillText(`${shownDist} / ${this.level.goal} м`, w - padRight, rightY);
        const bar = Math.min(w * 0.26, 170);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - bar, rightY + fontSize * 0.75, bar, 4);
        ctx.fillStyle = this.skin.light;
        ctx.fillRect(w - padRight - bar, rightY + fontSize * 0.75, bar * clamp2(frame.distance / this.level.goal, 0, 1), 4);
        rightY += fontSize * 1.15;
      } else if (frame.best > 0 && frame.state !== "over") {
        const ratio = clamp2(frame.score / frame.best, 0, 1);
        const bar = Math.min(w * 0.25, 134);
        const beaten = frame.score >= frame.best;
        const nearRecord = ratio >= 0.75;
        ctx.fillStyle = beaten || nearRecord ? "#ffd86b" : "#9ef9ff";
        ctx.fillText(beaten ? "★ НОВЫЙ РЕКОРД!" : `До рекорда ${frame.best - frame.score}`, w - padRight, rightY);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - bar, rightY + subFont * 1.15, bar, 4);
        ctx.fillStyle = beaten || nearRecord ? "#ffd86b" : this.skin.light;
        ctx.fillRect(w - padRight - bar, rightY + subFont * 1.15, bar * ratio, 4);
        rightY += subFont * 1.72;
      }
      ctx.fillStyle = "#d8e9ffbb";
      ctx.fillText(timeOfDayLabel(frame.dayPhase ?? 0.45), w - padRight, rightY);
      if ((this.level?.mode === "grid3x3" || frame.portalActive) && frame.state !== "over") {
        this.drawGridRadar(frame, w - padRight, rightY + subFont * 1.45, clamp2(Math.round(Math.min(w, h) * 0.14), 56, 82));
      }
    }
    drawTouchFeedback(fb) {
      const { ctx } = this;
      const now = performance.now();
      const j = fb.joy;
      if (j && j.active) {
        ctx.save();
        ctx.globalAlpha = 0.48;
        ctx.strokeStyle = "#78f5ff";
        ctx.fillStyle = "#0a122b66";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(j.ox, j.oy, j.maxR, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = "#78f5ff";
        ctx.beginPath();
        ctx.arc(j.x, j.y, 17, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
      const sw = fb.swipes;
      if (sw && sw.length) {
        ctx.save();
        ctx.strokeStyle = "#78f5ff";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let i = sw.length - 1; i >= 0; i--) {
          const s = sw[i];
          const age = (now - s.time) / 340;
          if (age >= 1 || age < 0) {
            sw.splice(i, 1);
            continue;
          }
          const ang = s.dir === "right" ? 0 : s.dir === "left" ? Math.PI : s.dir === "jump" ? -Math.PI * 0.5 : Math.PI * 0.5;
          const shift = age * 26;
          const sz = 11 + age * 6;
          ctx.save();
          ctx.globalAlpha = (1 - age) * 0.72;
          ctx.translate(s.x + Math.cos(ang) * shift, s.y + Math.sin(ang) * shift);
          ctx.rotate(ang);
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(-sz * 0.5, -sz * 0.75);
          ctx.lineTo(sz * 0.5, 0);
          ctx.lineTo(-sz * 0.5, sz * 0.75);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }
    }
    drawFtueHint(hint, time) {
      const { ctx, width: w, height: h } = this;
      const pulse = 1 + 0.08 * Math.sin(time * 8);
      const y = h * 0.26;
      const boxW = Math.min(w * 0.86, 320);
      const boxH = 66;
      ctx.save();
      ctx.translate(w * 0.5, y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = "#0a122bcc";
      ctx.strokeStyle = "#78f5ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH, 12);
      else ctx.rect(-boxW * 0.5, -boxH * 0.5, boxW, boxH);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#78f5ff";
      ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(hint.arrow, 0, -11);
      ctx.fillStyle = "#effbff";
      ctx.font = '650 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(hint.text, 0, 15);
      ctx.restore();
    }
    drawGridRadar(frame, rightX, topY, size) {
      const { ctx, skin } = this;
      // Находим ближайшую впереди идущую волну барьеров
      let nextD = Infinity;
      for (const it of frame.world.items) {
        if (it.type === "block" && !it.taken && it.d >= frame.distance - 0.5 && it.d < nextD) {
          nextD = it.d;
        }
      }
      const blocked = [[false, false, false], [false, false, false], [false, false, false]];
      if (nextD < Infinity) {
        for (const it of frame.world.items) {
          if (it.type === "block" && !it.taken && Math.abs(it.d - nextD) < 1.2) {
            if (it.altLane >= 0 && it.altLane < 3 && it.lane >= 0 && it.lane < 3) {
              blocked[it.altLane][it.lane] = true;
            }
          }
        }
      }
      const pad = 5;
      const gap = 3;
      const cell = (size - pad * 2 - gap * 2) / 3;
      const x0 = rightX - size;
      ctx.save();
      ctx.fillStyle = "#0b1229bb";
      ctx.strokeStyle = "#3d5680cc";
      ctx.lineWidth = 1;
      ctx.fillRect(x0, topY, size, size);
      ctx.strokeRect(x0, topY, size, size);
      for (let y = 2; y >= 0; y--) {
        for (let x = 0; x < 3; x++) {
          const cx = x0 + pad + x * (cell + gap);
          const cy = topY + pad + (2 - y) * (cell + gap);
          const isPlayer = frame.player.lane === x && frame.player.altLane === y;
          const isBlock = blocked[y][x];
          if (isPlayer && isBlock) {
            ctx.fillStyle = "#ffd15b";
          } else if (isPlayer) {
            ctx.fillStyle = skin ? skin.light : "#38efff";
          } else if (isBlock) {
            ctx.fillStyle = COL.block + "cc";
          } else {
            ctx.fillStyle = "#ffffff18";
          }
          ctx.fillRect(cx, cy, cell, cell);
          if (isPlayer) {
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.2;
            ctx.strokeRect(cx, cy, cell, cell);
          }
        }
      }
      ctx.restore();
    }
  };

  var FlightEffects = class {
    constructor(saved) {
      this.selected = Object.fromEntries(EFFECT_GROUPS.map(({ id, options }) => [
        id,
        options.some(([value]) => value === saved?.[id]) ? saved[id] : options[0][0]
      ]));
      this.trail = Array.from({ length: TRAIL_POINTS }, () => ({ x: 0, y: 0, distance: 0, time: 0 }));
      this.bursts = [];
      this.reset();
    }
    reset() {
      this.head = 0;
      this.count = 0;
      this.lastSample = -Infinity;
      this.bursts.length = 0;
    }
    sample(player, distance, time) {
      if (this.selected.trail === "off" || time - this.lastSample < TRAIL_STEP) return;
      const point = this.trail[this.head];
      point.x = player.x;
      point.tilt = player.tilt;
      point.y = Math.max(0.12, player.y + 0.43 - player.slideBlend * 0.16);
      point.distance = distance;
      point.time = time;
      this.head = (this.head + 1) % TRAIL_POINTS;
      this.count = Math.min(this.count + 1, TRAIL_POINTS);
      this.lastSample = time;
    }
    point(index) {
      return this.trail[(this.head - this.count + index + TRAIL_POINTS) % TRAIL_POINTS];
    }
    emit(kind, player, distance, time, intensity = 1) {
      const style = kind === "crash" ? "impact" : kind === "nearmiss" ? "nearmiss" : this.selected[kind];
      if (style === "off") return;
      if (this.bursts.length === 8) this.bursts.shift();
      const airborne = kind === "coin" || kind === "crash" || kind === "nearmiss";
      const height = kind === "jump" ? player.jumpOrigin : player.surfaceHeight;
      const wingShift = kind === "nearmiss" ? (player.tilt >= 0 ? 0.46 : -0.46) : 0;
      this.bursts.push({ style, x: player.x + wingShift, y: airborne ? player.y + 0.52 : height + 0.08, distance, time, intensity });
    }
    expire(time) {
      while (this.bursts.length && time - this.bursts[0].time > BURST_LIFE) this.bursts.shift();
    }
  };

  Object.assign(window.NG, { Renderer, FlightEffects, sampleDayPalette, timeOfDayLabel });
})();

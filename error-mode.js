(() => {
  const TAU = Math.PI * 2;
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const angleDiff = (from, to) => ((to - from + Math.PI) % TAU + TAU) % TAU - Math.PI;

  /* ---------- Генераторы процедурной разрушенной геометрии ---------- */
  function makeFracturedBlock(w, h) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const cutTL = 6 + Math.random() * Math.min(12, hw * 0.45);
    const cutTR = 5 + Math.random() * Math.min(12, hw * 0.45);
    const cutBR = 6 + Math.random() * Math.min(12, hw * 0.45);
    const cutBL = 5 + Math.random() * Math.min(12, hw * 0.45);

    const notchTop = (Math.random() - 0.5) * hw * 0.8;
    const notchBot = (Math.random() - 0.5) * hw * 0.8;
    const notchL = (Math.random() - 0.5) * hh * 0.7;
    const notchR = (Math.random() - 0.5) * hh * 0.7;

    const poly = [
      [-hw + cutTL, -hh],
      [notchTop - 5, -hh],
      [notchTop, -hh + 5 + Math.random() * 6],
      [notchTop + 6, -hh],
      [hw - cutTR, -hh],
      [hw, -hh + cutTR],
      [hw, notchR - 5],
      [hw - (4 + Math.random() * 6), notchR],
      [hw, notchR + 6],
      [hw, hh - cutBR],
      [hw - cutBR, hh],
      [notchBot + 5, hh],
      [notchBot, hh - (4 + Math.random() * 6)],
      [notchBot - 5, hh],
      [-hw + cutBL, hh],
      [-hw, hh - cutBL],
      [-hw, notchL + 5],
      [-hw + (4 + Math.random() * 6), notchL],
      [-hw, notchL - 5],
      [-hw, -hh + cutTL]
    ];

    const cracks = [];
    const crackCount = 2 + Math.floor(Math.random() * 2);
    for (let c = 0; c < crackCount; c++) {
      const a0 = (c / crackCount) * TAU + (Math.random() - 0.5) * 0.8;
      const pts = [[(Math.random() - 0.5) * hw * 0.35, (Math.random() - 0.5) * hh * 0.35]];
      const segs = 3;
      for (let s = 1; s <= segs; s++) {
        const frac = s / segs;
        const a = a0 + (Math.random() - 0.5) * 0.55;
        pts.push([Math.cos(a) * hw * 0.92 * frac, Math.sin(a) * hh * 0.92 * frac]);
      }
      cracks.push(pts);
    }

    const shards = [];
    const shardCount = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < shardCount; i++) {
      const a = Math.random() * TAU;
      const dist = Math.hypot(hw, hh) + 7 + Math.random() * 11;
      const sz = 4.5 + Math.random() * 5.5;
      shards.push({
        x: Math.cos(a) * dist * 0.92,
        y: Math.sin(a) * dist * 0.92,
        rot: Math.random() * TAU,
        sz,
        phase: Math.random() * TAU,
        cyan: i % 3 === 0
      });
    }

    return { poly, cracks, shards, neon: Math.random() < 0.72 ? "#ff2a5f" : "#ff4ad7" };
  }

  function makeShatteredSpike(r) {
    const splitAngle = Math.random() * Math.PI;
    const sep = 3.2 + Math.random() * 2.4;
    const halfA = [
      [0, -r * 1.08],
      [r * 0.34, -r * 0.28],
      [r * 0.96, 0],
      [r * 0.22, r * 0.22],
      [-r * 0.14, -r * 0.08]
    ];
    const halfB = [
      [-r * 0.98, 0],
      [-r * 0.24, -r * 0.2],
      [r * 0.16, r * 0.12],
      [0, r * 1.05],
      [-r * 0.34, r * 0.3]
    ];
    const shards = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.random() * 0.6;
      const d = r * (1.12 + Math.random() * 0.35);
      shards.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        rot: Math.random() * TAU,
        sz: 4 + Math.random() * 4.5,
        phase: Math.random() * TAU,
        cyan: i % 2 === 0
      });
    }
    return { halfA, halfB, splitAngle, sep, shards, neon: "#ff2a5f" };
  }

  function makeBrokenBar(w, h) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const breakX = (Math.random() - 0.5) * w * 0.18;
    const gap = 12 + Math.random() * 8;
    const lx1 = breakX - gap * 0.5;
    const rx0 = breakX + gap * 0.5;

    const leftPoly = [
      [-hw + 4, -hh],
      [lx1 - 4, -hh],
      [lx1 + 2, -hh * 0.35],
      [lx1 - 5, hh * 0.18],
      [lx1 + 1, hh],
      [-hw, hh - 3],
      [-hw - 2, 0]
    ];
    const rightPoly = [
      [rx0 + 2, -hh],
      [hw - 3, -hh],
      [hw + 2, 0],
      [hw - 4, hh],
      [rx0 - 1, hh],
      [rx0 + 5, hh * 0.2],
      [rx0 - 3, -hh * 0.3]
    ];

    const shards = [];
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * TAU;
      shards.push({
        x: breakX + Math.cos(a) * (10 + Math.random() * 14),
        y: Math.sin(a) * (hh + 8 + Math.random() * 10),
        rot: Math.random() * TAU,
        sz: 3.5 + Math.random() * 4,
        phase: Math.random() * TAU,
        cyan: i % 2 === 0
      });
    }

    return { leftPoly, rightPoly, breakX, lx1, rx0, shards, neon: "#ff9f43" };
  }

  /* Длинная вытянутая движущаяся неоновая линия (разбитые эмиттеры + глитч-луч) */
  function makeLaserLine(len) {
    const neon = Math.random() < 0.55 ? "#ff2a5f" : "#ff4ad7";
    const glitches = [];
    const count = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      glitches.push({
        pos: -0.38 + (i / Math.max(1, count - 1)) * 0.76 + (Math.random() - 0.5) * 0.08,
        w: 8 + Math.random() * 14,
        phase: Math.random() * TAU
      });
    }
    const shards = [];
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? -1 : 1;
      shards.push({
        x: side * (len * 0.5 + 8 + Math.random() * 10),
        y: (Math.random() - 0.5) * 22,
        rot: Math.random() * TAU,
        sz: 3.8 + Math.random() * 4,
        phase: Math.random() * TAU,
        cyan: i % 2 === 0
      });
    }
    return { neon, glitches, shards };
  }

  /* Мельница в стиле Race the Sun: вращающиеся лопасти + движение по кругу */
  function makeWindmill(blades, bladeLen, hubR) {
    const neon = Math.random() < 0.5 ? "#ff3b6b" : "#ff9f43";
    const bladeNotches = [];
    for (let i = 0; i < blades; i++) {
      bladeNotches.push({
        t1: 0.34 + Math.random() * 0.16,
        t2: 0.64 + Math.random() * 0.16,
        chip: 3.5 + Math.random() * 3.5
      });
    }
    const shards = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + Math.random() * 0.4;
      const d = hubR + 10 + Math.random() * 14;
      shards.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        rot: Math.random() * TAU,
        sz: 3.5 + Math.random() * 4.2,
        phase: Math.random() * TAU,
        cyan: i % 2 === 0
      });
    }
    return { neon, bladeNotches, shards };
  }

  function tracePoly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  function pointToSegmentDistSq(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq < 1e-6) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / abLenSq, 0, 1);
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy);
  }

  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq < 1e-6) return { x: ax, y: ay };
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / abLenSq, 0, 1);
    return { x: ax + abx * t, y: ay + aby * t };
  }

  class ErrorMode {
    constructor(container) {
      this.container = container;
      this.active = false;

      // Управление: "touch" (лево/право касаниями) или "joystick" (плавающий 360° джойстик)
      this.controlMode = "touch";
      this.pointers = new Map();
      this.pointerOrder = [];
      this.joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0, vx: 0, vy: 0, maxR: 56 };
      this.keys = { left: false, right: false, up: false, down: false };
      this.tapRipples = [];

      this.onPointerDown = this.onPointerDown.bind(this);
      this.onPointerMove = this.onPointerMove.bind(this);
      this.onPointerUp = this.onPointerUp.bind(this);
      this.onKeyDown = this.onKeyDown.bind(this);
      this.onKeyUp = this.onKeyUp.bind(this);

      container.addEventListener("pointerdown", this.onPointerDown);
      window.addEventListener("pointermove", this.onPointerMove);
      window.addEventListener("pointerup", this.onPointerUp);
      window.addEventListener("pointercancel", this.onPointerUp);
      window.addEventListener("keydown", this.onKeyDown);
      window.addEventListener("keyup", this.onKeyUp);

      this.bgGrad = null;
      this.bgGradInv = null;
      this.bgGradW = 0;
      this.bgGradH = 0;
      const shared = window.NG?.createSharedSprites ? window.NG.createSharedSprites() : null;
      if (shared) {
        this.coinSprite = shared.coin;
        this.powerupSprites = shared.powerups;
      } else {
        this.createSprites();
      }
      this.glowCache = new Map();
      this.coreGlowCache = new Map();
      this.wakeGradCache = new Map();
      this.bladeGradCache = new Map();
      this.jetSpriteCache = new Map();
      this.codeSpriteCache = new Map();
      this.reset();
    }

    getGlowSprite(color, innerAlpha = "44", midAlpha = "16") {
      const key = `${color}|${innerAlpha}|${midAlpha}`;
      let sprite = this.glowCache.get(key);
      if (sprite) return sprite;
      if (this.glowCache.size > 24) this.glowCache.clear();
      sprite = document.createElement("canvas");
      sprite.width = sprite.height = 64;
      const g = sprite.getContext("2d");
      const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
      grad.addColorStop(0, color + innerAlpha);
      grad.addColorStop(0.55, color + midAlpha);
      grad.addColorStop(1, color + "00");
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      this.glowCache.set(key, sprite);
      return sprite;
    }

    getCoreGlowSprite(color) {
      let sprite = this.coreGlowCache.get(color);
      if (sprite) return sprite;
      if (this.coreGlowCache.size > 16) this.coreGlowCache.clear();
      sprite = document.createElement("canvas");
      sprite.width = sprite.height = 64;
      const g = sprite.getContext("2d");
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.38, "#00f0ffcc");
      grad.addColorStop(0.72, color + "55");
      grad.addColorStop(1, color + "00");
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      this.coreGlowCache.set(color, sprite);
      return sprite;
    }

    getJetSprite(color) {
      let spr = this.jetSpriteCache.get(color);
      if (spr) return spr;
      if (this.jetSpriteCache.size > 16) this.jetSpriteCache.clear();
      spr = document.createElement("canvas");
      spr.width = 48;
      spr.height = 16;
      const g = spr.getContext("2d");
      const grad = g.createLinearGradient(48, 8, 0, 8);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.32, color);
      grad.addColorStop(1, color + "00");
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(48, 1);
      g.lineTo(0, 8);
      g.lineTo(48, 15);
      g.closePath();
      g.fill();
      this.jetSpriteCache.set(color, spr);
      return spr;
    }

    getWakeGradient(ctx, col, relMove) {
      const key = `${col}|${relMove}`;
      let grad = this.wakeGradCache.get(key);
      if (grad) return grad;
      if (this.wakeGradCache.size > 16) this.wakeGradCache.clear();
      grad = ctx.createLinearGradient(0, 0, 0, -relMove * 34);
      grad.addColorStop(0, col + "3a");
      grad.addColorStop(1, col + "00");
      this.wakeGradCache.set(key, grad);
      return grad;
    }

    getBladeGradient(ctx, col, isInversion, hubR, L) {
      const qL = Math.round(L / 16) * 16;
      const key = `${col}|${isInversion ? 1 : 0}|${hubR}|${qL}`;
      let grad = this.bladeGradCache.get(key);
      if (grad) return grad;
      if (this.bladeGradCache.size > 32) this.bladeGradCache.clear();
      grad = ctx.createLinearGradient(hubR, 0, qL, 0);
      grad.addColorStop(0, isInversion ? "#052630" : "#240818");
      grad.addColorStop(0.65, isInversion ? "#03161e" : "#150512");
      grad.addColorStop(1, col + "66");
      this.bladeGradCache.set(key, grad);
      return grad;
    }

    getCodeSprite(text, color) {
      const key = `${text}|${color}`;
      let spr = this.codeSpriteCache.get(key);
      if (spr) return spr;
      if (this.codeSpriteCache.size > 32) this.codeSpriteCache.clear();
      spr = document.createElement("canvas");
      spr.width = 68;
      spr.height = 14;
      const g = spr.getContext("2d");
      g.font = "600 10px monospace";
      g.textAlign = "left";
      g.textBaseline = "top";
      g.fillStyle = color;
      g.fillText(text, 0, 1);
      this.codeSpriteCache.set(key, spr);
      return spr;
    }

    createSprites() {
      const poly = (g, pts) => {
        g.beginPath();
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
        g.closePath();
      };
      // Монета с объёмом и неоновым ореолом (64×64)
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
      poly(cc, [33, 20, 23, 34, 30, 34, 30, 44, 41, 29, 34, 29]);
      cc.fillStyle = "#ad5a13";
      cc.fill();
      cc.lineWidth = 1;
      cc.strokeStyle = "#ffef9b";
      cc.stroke();
      this.coinSprite = coin;

      // Объёмные неоновые бонусы (96×96)
      this.powerupSprites = {};
      const kinds = [
        ["shield", "#42f5ff"],
        ["magnet", "#ff5fd2"],
        ["nitro", "#ffd15b"]
      ];
      for (const [kind, color] of kinds) {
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
          poly(g, [48, 48 - r * 0.48, 48 + r * 0.42, 48 - r * 0.18, 48 + r * 0.28, 48 + r * 0.36, 48, 48 + r * 0.5, 48 - r * 0.28, 48 + r * 0.36, 48 - r * 0.42, 48 - r * 0.18]);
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
          poly(g, [48 + r * 0.08, 48 - r * 0.48, 48 - r * 0.32, 48 + r * 0.05, 48 - r * 0.02, 48 + r * 0.05, 48 - r * 0.12, 48 + r * 0.48, 48 + r * 0.34, 48 - r * 0.06, 48 + r * 0.04, 48 - r * 0.06]);
          g.fill();
          g.stroke();
        }
        this.powerupSprites[kind] = c;
      }
    }

    setActive(flag) {
      this.active = Boolean(flag);
      if (!this.active) this.releaseInput();
    }

    setControlMode(mode) {
      this.controlMode = mode === "joystick" ? "joystick" : "touch";
      this.releaseInput();
    }

    releaseInput() {
      this.pointers.clear();
      this.pointerOrder.length = 0;
      this.joy.active = false;
      this.joy.id = null;
      this.joy.vx = 0;
      this.joy.vy = 0;
      this.keys.left = false;
      this.keys.right = false;
      this.keys.up = false;
      this.keys.down = false;
    }

    reset({ perk = "classic", portalMode = false, portalLength = 3800, goalTargets = 0 } = {}) {
      this.perk = perk;
      this.portalMode = Boolean(portalMode);
      this.goalTargets = !portalMode && goalTargets > 0 ? Math.floor(goalTargets) : 0;
      this.corridorLength = portalLength;
      this.finishY = -this.corridorLength;
      this.chaserY = 260;
      this.wallBumpCd = 0;
      this.corridor = null;
      this.player = {
        x: 0,
        y: 0,
        vx: 0,
        vy: -285,
        angle: -Math.PI / 2,
        turnVel: 0,
        bank: 0,
        radius: 13
      };
      this.cam = { x: 0, y: 0, zoom: 1 };
      this.trail = [];
      this.particles = [];
      this.popups = [];
      this.obstacles = [];
      this.pickups = [];
      this.tapRipples = [];
      this.checkpoints = 0;
      this.time = 0;
      this.glitchFlash = 0;
      this.aberration = 0;
      this.dangerProximity = 0;
      this.comboCount = 0;
      this.comboMult = 1;
      this.comboTimer = 0;
      this.comboMaxTime = 4.2;
      this.currentSpeed = 285;
      this.steerDir = 0;
      this.sparkTimer = 0;

      // 1. Таймер синхронизации цели (Speed Sync)
      this.syncTimer = 10.0;
      this.syncMaxTime = 10.0;
      this.syncExpired = false;
      this.stormTimer = 0;

      // 3. События каждые 5 целей (System Overflow)
      this.overflowOrder = ["overload", "inversion", "hunter"];
      for (let i = this.overflowOrder.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.overflowOrder[i], this.overflowOrder[j]] = [this.overflowOrder[j], this.overflowOrder[i]];
      }
      this.overflowIdx = 0;
      this.overflowEvent = null;
      this.hunterDrone = null;

      this.target = { x: 0, y: 0, radius: this.perk === "ufo" ? 42 : 34 };
      if (this.portalMode) {
        this.buildCorridor();
        this.populateCorridor();
      } else {
        this.spawnNextTarget(true);
        this.populateField(true);
      }
    }

    buildCorridor() {
      const stepY = 84;
      const startY = 420;
      const endY = this.finishY - 340;
      const nodes = [];
      const phase1 = Math.random() * TAU;
      const phase2 = Math.random() * TAU;
      const wPhase1 = Math.random() * TAU;
      const wPhase2 = Math.random() * TAU;
      // 1 полоса ≈ 82px -> ширина коридора от 1.5 полосы (126px, halfW 63) до 5 полос (410px, halfW 205)
      for (let y = startY; y >= endY; y -= stepY) {
        const progress = clamp(-y / this.corridorLength, 0, 1);
        const straightStart = clamp((-y - 120) / 260, 0, 1);
        const straightEnd = clamp((y - (this.finishY + 120)) / 240, 0, 1);
        const curveMask = straightStart * straightEnd;
        const cx = (Math.sin(y * 0.0023 + phase1) * 185 + Math.cos(y * 0.0051 + phase2) * 85) * curveMask;

        const wWave = 0.5 + 0.34 * Math.sin(y * 0.0034 + wPhase1) + 0.16 * Math.cos(y * 0.0072 + wPhase2);
        let halfW = 64 + clamp(wWave, 0, 1) * 140; // 64..204 => ширина 128..408 px (1.56..4.98 полос)
        if (y > -160) halfW = Math.max(halfW, 130);
        if (y < this.finishY + 140) halfW = Math.max(halfW, 145);

        nodes.push({ y, cx, halfW, left: cx - halfW, right: cx + halfW });
      }

      // Случайные неоновые формы барьеров на стенах (в стиле Data Wing — не убивают, отталкивают)
      const bumpers = [];
      const shapes = ["wedge", "tooth", "bevel", "step"];
      for (let i = 4; i < nodes.length - 5; i += 2) {
        if (Math.random() > 0.62) continue;
        const n = nodes[i];
        const width = n.right - n.left;
        if (width < 168) continue;
        const side = Math.random() < 0.5 ? -1 : 1;
        const maxDepth = Math.min(44, (width - 124) * 0.52);
        if (maxDepth < 14) continue;
        const depth = 14 + Math.random() * (maxDepth - 14);
        const len = 76 + Math.random() * 88;
        const shape = shapes[Math.floor(Math.random() * shapes.length)];
        const wallX = side < 0 ? n.left : n.right;
        bumpers.push({
          side,
          y: n.y,
          yTop: n.y - len * 0.5,
          yBot: n.y + len * 0.5,
          len,
          depth,
          wallX,
          shape,
          color: side < 0 ? "#00f0ff" : "#ff4ad7"
        });
      }

      this.corridor = { stepY, startY, endY, nodes, bumpers };
    }

    getCorridorBounds(y) {
      const c = this.corridor;
      if (!c || !c.nodes.length) return { left: -160, right: 160, cx: 0, leftSlope: 0, rightSlope: 0 };
      const idxF = clamp((c.startY - y) / c.stepY, 0, c.nodes.length - 1.001);
      const i0 = Math.floor(idxF);
      const i1 = Math.min(c.nodes.length - 1, i0 + 1);
      const t = idxF - i0;
      const n0 = c.nodes[i0];
      const n1 = c.nodes[i1];
      let left = n0.left + (n1.left - n0.left) * t;
      let right = n0.right + (n1.right - n0.right) * t;
      const dy = (n1.y - n0.y) || -1;
      let leftSlope = (n1.left - n0.left) / dy;
      let rightSlope = (n1.right - n0.right) / dy;

      // Учитываем выступающие Data Wing барьеры на стенах
      for (let i = 0; i < c.bumpers.length; i++) {
        const b = c.bumpers[i];
        if (y < b.yTop || y > b.yBot) continue;
        const frac = (y - b.yTop) / b.len; // 0..1
        let prof = 0;
        let dProf = 0;
        if (b.shape === "tooth") {
          prof = frac < 0.5 ? frac * 2 : (1 - frac) * 2;
          dProf = (frac < 0.5 ? 2 : -2) / b.len;
        } else if (b.shape === "wedge") {
          prof = frac < 0.72 ? frac / 0.72 : (1 - frac) / 0.28;
          dProf = (frac < 0.72 ? 1 / 0.72 : -1 / 0.28) / b.len;
        } else if (b.shape === "bevel") {
          prof = frac < 0.22 ? frac / 0.22 : frac > 0.78 ? (1 - frac) / 0.22 : 1;
          dProf = (frac < 0.22 ? 1 / 0.22 : frac > 0.78 ? -1 / 0.22 : 0) / b.len;
        } else {
          prof = frac < 0.14 ? frac / 0.14 : frac > 0.86 ? (1 - frac) / 0.14 : 1;
          dProf = (frac < 0.14 ? 1 / 0.14 : frac > 0.86 ? -1 / 0.14 : 0) / b.len;
        }
        const inset = b.depth * prof;
        if (b.side < 0) {
          left += inset;
          leftSlope += b.depth * dProf;
        } else {
          right -= inset;
          rightSlope -= b.depth * dProf;
        }
      }
      return { left, right, cx: (left + right) * 0.5, leftSlope, rightSlope };
    }

    populateCorridor() {
      const minGap = 96; // Гарантированный безопасный проход (> 3.6 диаметра глайдера)
      let y = -360;
      let powCount = 0;
      while (y > this.finishY + 250) {
        const b = this.getCorridorBounds(y);
        const width = b.right - b.left;

        if (width < 192) {
          // Узкий участок (1.5–2.3 полосы): скоростной слалом без препятствий + линия монет
          for (let k = -1; k <= 1; k++) {
            const cy = y + k * 42;
            const cb = this.getCorridorBounds(cy);
            this.pickups.push({ type: "coin", x: cb.cx, y: cy, r: 12, taken: false });
          }
          y -= 215 + Math.random() * 55;
          continue;
        }

        const maxSpan = width - minGap - 22;
        const roll = Math.random();
        let placedX = b.cx;
        let obstHalfW = 24;

        const pickPosition = (spanW) => {
          const hw = spanW * 0.5;
          const canCenter = width - spanW >= minGap * 1.95;
          const sideRoll = Math.random();
          if (canCenter && sideRoll < 0.34) {
            return { x: b.cx, safeX: Math.random() < 0.5 ? b.left + minGap * 0.5 : b.right - minGap * 0.5 };
          }
          if (sideRoll < 0.67) {
            const ox = b.left + hw + 12;
            return { x: ox, safeX: Math.min(b.right - 28, ox + hw + minGap * 0.52) };
          }
          const ox = b.right - hw - 12;
          return { x: ox, safeX: Math.max(b.left + 28, ox - hw - minGap * 0.52) };
        };

        let safeX = b.cx;
        if (width >= 315 && roll < 0.22) {
          const blades = Math.random() < 0.55 ? 3 : 4;
          const bladeLen = clamp(Math.min(64, (maxSpan - 18) * 0.48), 42, 64);
          const pos = pickPosition(bladeLen * 2);
          placedX = pos.x;
          safeX = pos.safeX;
          obstHalfW = bladeLen;
          this.obstacles.push({
            kind: "windmill",
            cx: placedX,
            cy: y,
            x: placedX,
            y,
            blades,
            bladeLen,
            bladeW: 13,
            hubR: 15,
            orbitR: 0,
            orbitAngle: 0,
            orbitSpeed: 0,
            rot: Math.random() * TAU,
            rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (1.1 + Math.random() * 0.6),
            seed: Math.random() * 100,
            geom: makeWindmill(blades, bladeLen, 15)
          });
        } else if (width >= 265 && roll < 0.44) {
          const len = clamp(Math.min(132, maxSpan), 82, 132);
          const pos = pickPosition(len);
          placedX = pos.x;
          safeX = pos.safeX;
          obstHalfW = len * 0.5;
          this.obstacles.push({
            kind: "line",
            x: placedX,
            y,
            len,
            thickness: 9,
            rot: (Math.random() - 0.5) * 0.42,
            rotSpeed: (Math.random() - 0.5) * 0.25,
            vx: 0,
            vy: 0,
            moveDir: 0,
            targetFade: 1,
            seed: Math.random() * 100,
            geom: makeLaserLine(len)
          });
        } else if (roll < 0.64) {
          const len = clamp(Math.min(92, maxSpan), 62, 92);
          const pos = pickPosition(len);
          placedX = pos.x;
          safeX = pos.safeX;
          obstHalfW = len * 0.5;
          this.obstacles.push({
            kind: "bar",
            x: placedX,
            y,
            w: len,
            h: 16,
            rot: Math.random() * TAU,
            rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 0.75),
            seed: Math.random() * 100,
            geom: makeBrokenBar(len, 16)
          });
        } else if (roll < 0.82) {
          const r = clamp(Math.min(30, maxSpan * 0.44), 19, 30);
          const pos = pickPosition(r * 2);
          placedX = pos.x;
          safeX = pos.safeX;
          obstHalfW = r;
          this.obstacles.push({
            kind: "spike",
            x: placedX,
            y,
            r,
            rot: Math.random() * TAU,
            rotSpeed: (Math.random() - 0.5) * 1.4,
            seed: Math.random() * 100,
            geom: makeShatteredSpike(r)
          });
        } else {
          const bw = clamp(Math.min(58, maxSpan), 34, 58);
          const bh = 34 + Math.random() * 26;
          const pos = pickPosition(bw);
          placedX = pos.x;
          safeX = pos.safeX;
          obstHalfW = bw * 0.5;
          this.obstacles.push({
            kind: "block",
            x: placedX,
            y,
            w: bw,
            h: bh,
            rot: (Math.random() - 0.5) * 0.35,
            rotSpeed: (Math.random() - 0.5) * 0.2,
            seed: Math.random() * 100,
            geom: makeFracturedBlock(bw, bh)
          });
        }

        // Монеты по безопасному маршруту облёта препятствия
        if (Math.random() < 0.78) {
          for (let k = -1; k <= 1; k++) {
            const cy = y + k * 36;
            const cb = this.getCorridorBounds(cy);
            const cx = clamp(safeX, cb.left + 22, cb.right - 22);
            if (Math.abs(cx - placedX) > obstHalfW + 14 || Math.abs(k) > 0) {
              this.pickups.push({ type: "coin", x: cx, y: cy, r: 12, taken: false });
            }
          }
        }
        if (powCount < 2 && Math.random() < 0.16) {
          const types = ["shield", "magnet", "nitro"];
          this.pickups.push({
            type: types[Math.floor(Math.random() * types.length)],
            x: clamp(safeX, b.left + 26, b.right - 26),
            y: y - 95,
            r: 16,
            taken: false
          });
          powCount++;
        }

        y -= 230 + Math.random() * 65;
      }
    }

    resetMenuDemo() {
      this.reset({ perk: "classic", portalMode: false, goalTargets: 0 });
      this.player.angle = -Math.PI * 0.5;
      this.cam.x = 0;
      this.cam.y = 0;
      this.cam.zoom = 0.92;
    }

    updateMenuDemo(dt) {
      this.time += dt;
      const p = this.player;
      const speed = 250;
      this.currentSpeed = speed;
      p.angle += Math.sin(this.time * 0.55) * 0.42 * dt;
      p.vx = Math.cos(p.angle) * speed;
      p.vy = Math.sin(p.angle) * speed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      this.cam.x += (p.x - this.cam.x) * (1 - Math.exp(-5 * dt));
      this.cam.y += (p.y - this.cam.y) * (1 - Math.exp(-5 * dt));
      this.cam.zoom = 0.92;

      for (let i = 0; i < this.obstacles.length; i++) {
        const o = this.obstacles[i];
        if (o.rotSpeed) o.rot += o.rotSpeed * dt;
        if (o.kind === "line") {
          o.x += o.vx * dt;
          o.y += o.vy * dt;
        } else if (o.kind === "windmill") {
          o.orbitAngle += o.orbitSpeed * dt;
          o.x = o.cx + Math.cos(o.orbitAngle) * o.orbitR;
          o.y = o.cy + Math.sin(o.orbitAngle) * o.orbitR;
        }
      }
      // Держим маяк цели впереди, чтобы populateField постоянно наполнял поле
      if (Math.hypot(p.x - this.target.x, p.y - this.target.y) < 280) {
        this.target.x = p.x + Math.cos(p.angle) * 950;
        this.target.y = p.y + Math.sin(p.angle) * 950;
      }
      this.populateField(false);
    }

    renderMenuDemo(ctx, w, h, frame) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const zoom = this.cam.zoom || 0.92;
      const invZ = 1 / zoom;
      const vw = w * invZ;
      const vh = h * invZ;
      const sx = (wx) => cx + (wx - this.cam.x);
      const sy = (wy) => cy + (wy - this.cam.y);

      if (!this.bgGrad || this.bgGradW !== w || this.bgGradH !== h) {
        this.bgGradW = w;
        this.bgGradH = h;
        const g = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.08, cx, cy, Math.max(w, h) * 0.78);
        g.addColorStop(0, "#100726");
        g.addColorStop(0.55, "#070414");
        g.addColorStop(1, "#030109");
        this.bgGrad = g;
      }

      ctx.setTransform(ctx.canvas.width / Math.max(1, w), 0, 0, ctx.canvas.height / Math.max(1, h), 0, 0);
      ctx.save();
      ctx.fillStyle = this.bgGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(zoom, zoom);
      ctx.translate(-cx, -cy);

      this.drawBrokenGrid(ctx, w, h, frame, vw, vh, false);

      const visPadX = (vw - w) * 0.5 + 56;
      const visPadY = (vh - h) * 0.5 + 56;
      for (let i = 0; i < this.pickups.length; i++) {
        const it = this.pickups[i];
        if (it.taken) continue;
        const ix = sx(it.x);
        const iy = sy(it.y);
        if (ix < -visPadX || ix > w + visPadX || iy < -visPadY || iy > h + visPadY) continue;
        if (it.type === "coin") {
          const r = it.r * 1.62;
          const spin = 0.28 + 0.72 * Math.abs(Math.cos(frame.time * 3.4 + it.x * 0.04));
          ctx.drawImage(this.coinSprite, ix - r * spin, iy - r, r * 2 * spin, r * 2);
        } else {
          const sprite = this.powerupSprites[it.type];
          const pulseR = it.r * (1.85 + 0.1 * Math.sin(frame.time * 6));
          if (sprite) ctx.drawImage(sprite, ix - pulseR, iy - pulseR, pulseR * 2, pulseR * 2);
        }
      }

      for (let i = 0; i < this.obstacles.length; i++) {
        const o = this.obstacles[i];
        const ox = sx(o.x);
        const oy = sy(o.y);
        const pad = (o.kind === "line" ? o.len * 0.6 + 60 : o.kind === "windmill" ? o.bladeLen + o.orbitR + 60 : 180) + Math.max(visPadX, visPadY);
        if (ox < -pad || ox > w + pad || oy < -pad || oy > h + pad) continue;
        if (o.kind === "windmill") this.drawWindmill(ctx, o, ox, oy, sx(o.cx), sy(o.cy), frame, false);
        else if (o.kind === "line") this.drawLaserLine(ctx, o, ox, oy, frame, false);
        else this.drawBrokenObstacle(ctx, o, ox, oy, frame, false);
      }

      ctx.restore();
      if (!frame.reducedMotion) this.drawSpeedLines(ctx, w, h, frame);
      ctx.restore();
    }

    revive(grace = 2.0) {
      this.obstacles = this.obstacles.filter(
        (o) => Math.hypot(o.x - this.player.x, o.y - this.player.y) > 340
      );
      if (this.portalMode) {
        const b = this.getCorridorBounds(this.player.y);
        this.player.x = b.cx;
        this.player.angle = -Math.PI / 2;
        this.chaserY = Math.max(this.chaserY, this.player.y + 320);
      }
      this.player.turnVel = 0;
      this.player.bank = 0;
      this.stormTimer = 0;
      this.syncTimer = Math.max(this.syncTimer, 6.0);
      this.syncExpired = false;
      if (this.hunterDrone) {
        this.hunterDrone = null;
        if (this.overflowEvent?.type === "hunter") this.overflowEvent = null;
      }
      this.releaseInput();
      this.addPopup("Второй шанс!", "#ffd15b", this.player.x, this.player.y - 24);
      return grace;
    }

    /* ---------- 7. Проверка безопасности позиции для монет и бонусов ---------- */
    isPositionSafeForPickup(x, y, pad = 20) {
      const probe = { x, y, radius: pad };
      for (let i = 0; i < this.obstacles.length; i++) {
        const o = this.obstacles[i];
        if (o.kind === "windmill") {
          // Учитываем всю зону размаха лопастей и круговой орбиты мельницы
          const dangerR = o.bladeLen + o.orbitR + pad + 14;
          const dx = x - o.cx;
          const dy = y - o.cy;
          if (dx * dx + dy * dy < dangerR * dangerR) return false;
          continue;
        }
        if (o.kind === "bar") {
          const dangerR = o.w * 0.5 + pad + 12;
          const dx = x - o.x;
          const dy = y - o.y;
          if (dx * dx + dy * dy < dangerR * dangerR) return false;
          continue;
        }
        if (this.obstacleGap(probe, o) < 12) return false;
      }
      return true;
    }

    /* ---------- 3. События System Overflow (каждые 5 целей) ---------- */
    startOverflowEvent() {
      const kind = this.overflowOrder[this.overflowIdx % this.overflowOrder.length];
      this.overflowIdx++;
      this.hunterDrone = null;
      this.glitchFlash = 1.0;
      this.aberration = 1.0;

      if (kind === "overload") {
        this.overflowEvent = {
          type: "overload",
          title: "ПЕРЕГРУЗКА",
          sub: "×2 МОНЕТЫ",
          color: "#ffd15b",
          timer: 13.0,
          maxTimer: 13.0
        };
        this.spawnOverloadCoins();
        this.addPopup("⚡ ПЕРЕГРУЗКА · ×2 МОНЕТЫ!", "#ffd15b", this.player.x, this.player.y - 46);
      } else if (kind === "inversion") {
        this.overflowEvent = {
          type: "inversion",
          title: "ИНВЕРСИЯ",
          sub: "+35% ОЧКИ",
          color: "#7dffb3",
          timer: 13.0,
          maxTimer: 13.0
        };
        this.addPopup("🌀 ИНВЕРСИЯ · +35% ОЧКИ!", "#7dffb3", this.player.x, this.player.y - 46);
      } else {
        this.overflowEvent = {
          type: "hunter",
          title: "ДРОН-ОХОТНИК",
          sub: "ЗАМАНЬ В ЛАЗЕР",
          color: "#ff2a5f",
          timer: 14.0,
          maxTimer: 14.0
        };
        const p = this.player;
        const spawnAng = p.angle + Math.PI + (Math.random() - 0.5) * 0.65;
        const spawnDist = 420;
        this.hunterDrone = {
          x: p.x + Math.cos(spawnAng) * spawnDist,
          y: p.y + Math.sin(spawnAng) * spawnDist,
          angle: p.angle,
          radius: 15,
          age: 0,
          sparkTimer: 0
        };
        this.addPopup("🎯 ДРОН-ОХОТНИК · ЗАМАНЬ В ЛАЗЕР!", "#ff2a5f", p.x, p.y - 46);
      }
    }

    spawnOverloadCoins() {
      const p = this.player;
      const count = 10;
      for (let i = 0; i < count; i++) {
        const spread = ((i / (count - 1)) - 0.5) * 1.45;
        const ang = p.angle + spread;
        const dist = 190 + (i % 3) * 65;
        const cx = p.x + Math.cos(ang) * dist;
        const cy = p.y + Math.sin(ang) * dist;
        if (this.isPositionSafeForPickup(cx, cy, 18)) {
          this.pickups.push({
            type: "coin",
            x: cx,
            y: cy,
            r: 12,
            taken: false
          });
        }
      }
    }

    updateHunterDrone(dt, p, speed, opts) {
      const drone = this.hunterDrone;
      if (!drone) return { crashed: false, shieldSaved: false, smashed: false, droneDestroyed: false, bonusScore: 0, bonusCoins: 0 };

      drone.age += dt;
      const dx = p.x - drone.x;
      const dy = p.y - drone.y;
      const distToPlayer = Math.hypot(dx, dy);

      const desiredAngle = Math.atan2(dy, dx);
      const diff = angleDiff(drone.angle, desiredAngle);
      const turnRate = 2.6;
      drone.angle += clamp(diff * 3.0, -turnRate, turnRate) * dt;

      const catchUp = distToPlayer > 640 ? 1.14 : 0.93;
      const droneSpeed = speed * catchUp;
      drone.x += Math.cos(drone.angle) * droneSpeed * dt;
      drone.y += Math.sin(drone.angle) * droneSpeed * dt;

      drone.sparkTimer += dt;
      if (drone.sparkTimer >= 0.05) {
        drone.sparkTimer = 0;
        const backA = drone.angle + Math.PI + (Math.random() - 0.5) * 0.5;
        this.particles.push({
          x: drone.x + Math.cos(backA) * 14,
          y: drone.y + Math.sin(backA) * 14,
          vx: Math.cos(backA) * 70,
          vy: Math.sin(backA) * 70,
          life: 0.25,
          age: 0,
          size: 2.6,
          rot: 0,
          vrot: 0,
          shard: false,
          color: "#ff2a5f"
        });
      }

      if (drone.age > 0.45) {
        for (let i = this.obstacles.length - 1; i >= 0; i--) {
          const o = this.obstacles[i];
          const gap = this.obstacleGap(drone, o);
          if (gap < 2) {
            this.spawnBurst(drone.x, drone.y, "#ff2a5f", 30);
            this.spawnBurst(drone.x, drone.y, "#00f0ff", 16);
            if (o.kind === "spike" || o.kind === "bar") {
              this.obstacles.splice(i, 1);
            }
            this.aberration = 1.0;
            this.glitchFlash = 0.85;
            this.hunterDrone = null;
            this.overflowEvent = null;
            this.addPopup("ДРОН УНИЧТОЖЕН! +200 · +4 ●", "#68ffc3", drone.x, drone.y - 20);
            return { crashed: false, shieldSaved: false, smashed: false, droneDestroyed: true, bonusScore: 200, bonusCoins: 4 };
          }
        }
      }

      if (distToPlayer < drone.radius + p.radius * 0.85) {
        if (opts.invulnActive || opts.nitroActive) {
          this.spawnBurst(drone.x, drone.y, "#ffd15b", 28);
          this.aberration = 0.9;
          this.hunterDrone = null;
          this.overflowEvent = null;
          this.addPopup("ДРОН ПРОБИТ! +150 · +3 ●", "#ffd15b", drone.x, drone.y - 20);
          return { crashed: false, shieldSaved: false, smashed: true, droneDestroyed: true, bonusScore: 150, bonusCoins: 3 };
        }
        if (opts.shield) {
          this.spawnBurst(drone.x, drone.y, "#42f5ff", 26);
          this.aberration = 0.95;
          this.hunterDrone = null;
          this.overflowEvent = null;
          this.addPopup("ЩИТ ОТБИЛ ДРОНА!", "#42f5ff", p.x, p.y - 24);
          return { crashed: false, shieldSaved: true, smashed: false, droneDestroyed: true, bonusScore: 0, bonusCoins: 0 };
        }
        this.aberration = 1.0;
        this.spawnBurst(p.x, p.y, "#ff2a5f", 30);
        this.hunterDrone = null;
        this.overflowEvent = null;
        return { crashed: true, shieldSaved: false, smashed: false, droneDestroyed: false, bonusScore: 0, bonusCoins: 0 };
      }

      return { crashed: false, shieldSaved: false, smashed: false, droneDestroyed: false, bonusScore: 0, bonusCoins: 0 };
    }

    /* ---------- Ввод: касания слева/справа или плавающий 360° джойстик + клавиатура + геймпад ---------- */
    sideFromEvent(e) {
      const rect = this.container.getBoundingClientRect();
      return e.clientX - rect.left < rect.width * 0.5 ? -1 : 1;
    }

    onPointerDown(e) {
      if (!this.active) return;
      if (e.target.closest?.("button, #menu, #overlay")) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const rect = this.container.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;

      if (this.controlMode === "joystick") {
        if (this.joy.active) return;
        this.joy.active = true;
        this.joy.id = e.pointerId;
        this.joy.ox = lx;
        this.joy.oy = ly;
        this.joy.x = lx;
        this.joy.y = ly;
        this.joy.vx = 0;
        this.joy.vy = 0;
        return;
      }

      const side = lx < rect.width * 0.5 ? -1 : 1;
      this.pointers.set(e.pointerId, side);
      const idx = this.pointerOrder.indexOf(e.pointerId);
      if (idx !== -1) this.pointerOrder.splice(idx, 1);
      this.pointerOrder.push(e.pointerId);

      if (this.tapRipples.length >= 6) this.tapRipples.shift();
      this.tapRipples.push({ x: lx, y: ly, side, age: 0 });
    }

    onPointerMove(e) {
      if (!this.active) return;
      if (this.controlMode === "joystick") {
        if (!this.joy.active || e.pointerId !== this.joy.id) return;
        const rect = this.container.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const dx = px - this.joy.ox;
        const dy = py - this.joy.oy;
        const dist = Math.hypot(dx, dy);
        const maxR = this.joy.maxR;
        const clamped = Math.min(dist, maxR);
        const ang = Math.atan2(dy, dx);
        this.joy.x = this.joy.ox + Math.cos(ang) * clamped;
        this.joy.y = this.joy.oy + Math.sin(ang) * clamped;
        const dead = 7;
        if (dist > dead) {
          const mag = clamp((dist - dead) / (maxR - dead), 0, 1);
          this.joy.vx = Math.cos(ang) * mag;
          this.joy.vy = Math.sin(ang) * mag;
        } else {
          this.joy.vx = 0;
          this.joy.vy = 0;
        }
        return;
      }

      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, this.sideFromEvent(e));
    }

    onPointerUp(e) {
      if (this.joy.active && e.pointerId === this.joy.id) {
        this.joy.active = false;
        this.joy.id = null;
        this.joy.vx = 0;
        this.joy.vy = 0;
      }
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      const idx = this.pointerOrder.indexOf(e.pointerId);
      if (idx !== -1) this.pointerOrder.splice(idx, 1);
    }

    onKeyDown(e) {
      if (!this.active || e.target?.closest?.("input, textarea, select")) return;
      if (e.code === "ArrowLeft" || e.code === "KeyA") this.keys.left = true;
      if (e.code === "ArrowRight" || e.code === "KeyD") this.keys.right = true;
      if (e.code === "ArrowUp" || e.code === "KeyW") this.keys.up = true;
      if (e.code === "ArrowDown" || e.code === "KeyS") this.keys.down = true;
    }

    onKeyUp(e) {
      if (e.code === "ArrowLeft" || e.code === "KeyA") this.keys.left = false;
      if (e.code === "ArrowRight" || e.code === "KeyD") this.keys.right = false;
      if (e.code === "ArrowUp" || e.code === "KeyW") this.keys.up = false;
      if (e.code === "ArrowDown" || e.code === "KeyS") this.keys.down = false;
    }

    getJoystickVector() {
      let ix = 0;
      let iy = 0;
      if (this.joy.active) {
        ix = this.joy.vx;
        iy = this.joy.vy;
      } else {
        ix = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
        iy = (this.keys.down ? 1 : 0) - (this.keys.up ? 1 : 0);
        if (ix === 0 && iy === 0 && navigator.getGamepads) {
          const pads = navigator.getGamepads();
          for (let i = 0; i < pads.length; i++) {
            const pad = pads[i];
            if (pad && pad.connected) {
              const ax = pad.axes[0] || 0;
              const ay = pad.axes[1] || 0;
              if (Math.hypot(ax, ay) > 0.2) {
                ix = ax;
                iy = ay;
                break;
              }
            }
          }
        }
      }
      const len = Math.hypot(ix, iy);
      if (len > 1) {
        ix /= len;
        iy /= len;
      }
      return { ix, iy, mag: Math.min(1, len) };
    }

    getSteerInput() {
      if (this.pointerOrder.length > 0) {
        const lastId = this.pointerOrder[this.pointerOrder.length - 1];
        const side = this.pointers.get(lastId);
        if (side) return side;
      }
      let turn = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
      if (turn === 0 && navigator.getGamepads) {
        const pads = navigator.getGamepads();
        for (let i = 0; i < pads.length; i++) {
          const pad = pads[i];
          if (pad && pad.connected) {
            const ax = pad.axes[0] || 0;
            if (Math.abs(ax) > 0.2) {
              turn = clamp(ax, -1, 1);
              break;
            }
            if (pad.buttons[14]?.pressed) { turn = -1; break; }
            if (pad.buttons[15]?.pressed) { turn = 1; break; }
          }
        }
      }
      return turn;
    }

    /* ---------- Генерация целей и препятствий (5, 6, 7) ---------- */
    obstacleClearance(o) {
      if (o.kind === "windmill") return o.bladeLen + o.orbitR + 24;
      if (o.kind === "line") return o.len * 0.5 + 24;
      return 125;
    }

    spawnNextTarget(first = false) {
      const dist = first ? 820 : 960 + Math.min(this.checkpoints * 75, 650) + Math.random() * 260;
      const baseAngle = first ? -Math.PI / 2 + (Math.random() - 0.5) * 0.9 : Math.random() * TAU;
      this.target.x = this.player.x + Math.cos(baseAngle) * dist;
      this.target.y = this.player.y + Math.sin(baseAngle) * dist;
      this.target.radius = this.perk === "ufo" ? 42 : 34;

      // 1. Расчёт таймера синхронизации цели (8.5 – 13.0 сек)
      const baseSpd = 285 + Math.min(this.checkpoints * 16, 155);
      const syncDur = clamp(Number(((dist / baseSpd) * 2.75).toFixed(1)), 8.5, 13.0);
      this.syncMaxTime = syncDur;
      this.syncTimer = syncDur;
      this.syncExpired = false;

      this.obstacles = this.obstacles.filter((o) => {
        const cx = o.kind === "windmill" ? o.cx : o.x;
        const cy = o.kind === "windmill" ? o.cy : o.y;
        return Math.hypot(cx - this.target.x, cy - this.target.y) > Math.max(145, this.obstacleClearance(o));
      });

      // 7. Спавн цепочки монет к цели с проверкой и обходом препятствий
      const coinCount = 5;
      const perp = baseAngle + Math.PI / 2;
      const perpX = Math.cos(perp);
      const perpY = Math.sin(perp);
      for (let i = 1; i <= coinCount; i++) {
        const t = i / (coinCount + 1);
        const baseX = this.player.x + Math.cos(baseAngle) * dist * t;
        const baseY = this.player.y + Math.sin(baseAngle) * dist * t;
        const jitter = (Math.random() - 0.5) * 90;
        const offsets = [jitter, jitter + 48, jitter - 48, jitter + 92, jitter - 92];
        for (let k = 0; k < offsets.length; k++) {
          const cx = baseX + perpX * offsets[k];
          const cy = baseY + perpY * offsets[k];
          if (this.isPositionSafeForPickup(cx, cy, 20)) {
            this.pickups.push({
              type: "coin",
              x: cx,
              y: cy,
              r: 12,
              taken: false
            });
            break;
          }
        }
      }
    }

    populateField(initial = false) {
      const px = this.player.x;
      const py = this.player.y;
      const maxDist = 1850;
      const isOverload = this.overflowEvent?.type === "overload";
      const desired = Math.min(68, (isOverload ? 36 : 30) + this.checkpoints * 4);
      const fwdX = Math.cos(this.player.angle);
      const fwdY = Math.sin(this.player.angle);
      const targetAngle = Math.atan2(this.target.y - py, this.target.x - px);

      // 5. Очищаем объекты за радиусом или далеко позади курса (in-place без лишних аллокаций)
      let oWrite = 0;
      const maxDistSq = maxDist * maxDist;
      for (let i = 0; i < this.obstacles.length; i++) {
        const o = this.obstacles[i];
        const cx = o.kind === "windmill" ? o.cx : o.x;
        const cy = o.kind === "windmill" ? o.cy : o.y;
        const dx = cx - px;
        const dy = cy - py;
        const distSq = dx * dx + dy * dy;
        if (distSq >= maxDistSq) continue;
        if (!initial && distSq > 1150 * 1150) {
          const dist = Math.sqrt(distSq);
          if ((dx * fwdX + dy * fwdY) / dist < -0.35) continue;
        }
        this.obstacles[oWrite++] = o;
      }
      this.obstacles.length = oWrite;

      let pWrite = 0;
      for (let i = 0; i < this.pickups.length; i++) {
        const pk = this.pickups[i];
        if (pk.taken) continue;
        const dx = pk.x - px;
        const dy = pk.y - py;
        if (dx * dx + dy * dy < maxDistSq) this.pickups[pWrite++] = pk;
      }
      this.pickups.length = pWrite;

      let guard = 0;
      while (this.obstacles.length < desired && guard < 130) {
        guard++;
        // 5. Направленный спавн: ~68% в передний сектор (по курсу и к цели), ~32% по кругу
        let ang;
        if (!initial && Math.random() < 0.68) {
          const anchorAngle = Math.random() < 0.55 ? this.player.angle : targetAngle;
          ang = anchorAngle + (Math.random() - 0.5) * 1.9;
        } else {
          ang = Math.random() * TAU;
        }
        const minR = initial ? 320 : 580;
        const r = minR + Math.random() * (maxDist - minR - 150);
        const x = px + Math.cos(ang) * r;
        const y = py + Math.sin(ang) * r;

        const roll = Math.random();
        let kind = "block";
        if (isOverload) {
          if (roll < 0.22) kind = "block";
          else if (roll < 0.38) kind = "spike";
          else if (roll < 0.50) kind = "bar";
          else if (roll < 0.84) kind = "line";
          else kind = "windmill";
        } else {
          if (roll < 0.28) kind = "block";
          else if (roll < 0.48) kind = "spike";
          else if (roll < 0.62) kind = "bar";
          else if (roll < 0.82) kind = "line";
          else kind = "windmill";
        }

        const needTargetClear = kind === "windmill" ? 260 : kind === "line" ? 225 : 145;
        if (Math.hypot(x - this.target.x, y - this.target.y) < needTargetClear) continue;

        const needObstClear = kind === "windmill" ? 225 : kind === "line" ? 185 : 130;
        let overlap = false;
        for (let i = 0; i < this.obstacles.length; i++) {
          const o = this.obstacles[i];
          const ox = o.kind === "windmill" ? o.cx : o.x;
          const oy = o.kind === "windmill" ? o.cy : o.y;
          const minSep = Math.max(needObstClear, o.kind === "windmill" ? 215 : o.kind === "line" ? 175 : 125);
          if (Math.hypot(x - ox, y - oy) < minSep) {
            overlap = true;
            break;
          }
        }
        if (overlap) continue;

        if (kind === "block") {
          const w = 40 + Math.random() * 48;
          const h = 40 + Math.random() * 48;
          this.obstacles.push({
            kind: "block",
            x,
            y,
            w,
            h,
            rot: (Math.random() - 0.5) * 0.45,
            rotSpeed: (Math.random() - 0.5) * 0.22,
            seed: Math.random() * 100,
            geom: makeFracturedBlock(w, h)
          });
        } else if (kind === "spike") {
          const size = 25 + Math.random() * 17;
          this.obstacles.push({
            kind: "spike",
            x,
            y,
            r: size,
            rot: Math.random() * TAU,
            rotSpeed: (Math.random() - 0.5) * 1.35,
            seed: Math.random() * 100,
            geom: makeShatteredSpike(size)
          });
        } else if (kind === "bar") {
          const len = 92 + Math.random() * 52;
          const bh = 18;
          this.obstacles.push({
            kind: "bar",
            x,
            y,
            w: len,
            h: bh,
            rot: Math.random() * TAU,
            rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.85 + Math.random() * 0.85),
            seed: Math.random() * 100,
            geom: makeBrokenBar(len, bh)
          });
        } else if (kind === "line") {
          const len = 215 + Math.random() * 145;
          const rot = Math.random() * TAU;
          const moveDir = rot + (Math.random() < 0.5 ? Math.PI * 0.5 : -Math.PI * 0.5);
          const moveSpeed = 72 + Math.random() * 68 + Math.min(this.checkpoints * 6, 45);
          this.obstacles.push({
            kind: "line",
            x,
            y,
            len,
            thickness: 10,
            rot,
            rotSpeed: (Math.random() - 0.5) * 0.08,
            vx: Math.cos(moveDir) * moveSpeed,
            vy: Math.sin(moveDir) * moveSpeed,
            moveDir,
            targetFade: 1,
            seed: Math.random() * 100,
            geom: makeLaserLine(len)
          });
        } else {
          const blades = Math.random() < 0.65 ? 4 : 3;
          const bladeLen = 108 + Math.random() * 44;
          const hubR = 18;
          const orbitR = 52 + Math.random() * 46;
          const orbitAngle = Math.random() * TAU;
          const orbitSpeed = (Math.random() < 0.5 ? -1 : 1) * (0.55 + Math.random() * 0.45);
          const rotSpeed = (Math.random() < 0.5 ? -1 : 1) * (1.15 + Math.random() * 0.75);
          const hx = x + Math.cos(orbitAngle) * orbitR;
          const hy = y + Math.sin(orbitAngle) * orbitR;
          this.obstacles.push({
            kind: "windmill",
            cx: x,
            cy: y,
            x: hx,
            y: hy,
            blades,
            bladeLen,
            bladeW: 15,
            hubR,
            orbitR,
            orbitAngle,
            orbitSpeed,
            rot: Math.random() * TAU,
            rotSpeed,
            seed: Math.random() * 100,
            geom: makeWindmill(blades, bladeLen, hubR)
          });
        }
      }

      // 7. Убираем монеты/бонусы, перекрытые новыми препятствиями
      let pkKeep = 0;
      for (let i = 0; i < this.pickups.length; i++) {
        const it = this.pickups[i];
        if (it.taken || this.isPositionSafeForPickup(it.x, it.y, 16)) this.pickups[pkKeep++] = it;
      }
      this.pickups.length = pkKeep;

      if (this.pickups.length < 18) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const ang = Math.random() < 0.6
            ? this.player.angle + (Math.random() - 0.5) * 2.1
            : Math.random() * TAU;
          const r = 380 + Math.random() * 900;
          const x = px + Math.cos(ang) * r;
          const y = py + Math.sin(ang) * r;
          const isPow = Math.random() < 0.14;
          if (this.isPositionSafeForPickup(x, y, isPow ? 26 : 20)) {
            const types = ["shield", "magnet", "nitro"];
            this.pickups.push({
              type: isPow ? types[Math.floor(Math.random() * types.length)] : "coin",
              x,
              y,
              r: isPow ? 16 : 12,
              taken: false
            });
            break;
          }
        }
      }
    }

    addPopup(text, color, x, y) {
      if (this.popups.length >= 8) this.popups.shift();
      this.popups.push({ text, color, x, y, age: 0 });
    }

    spawnBurst(x, y, color, count = 14) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + Math.random() * 0.4;
        const spd = 70 + Math.random() * 220;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.45 + Math.random() * 0.35,
          age: 0,
          size: 2.5 + Math.random() * 4,
          rot: Math.random() * TAU,
          vrot: (Math.random() - 0.5) * 10,
          shard: i % 2 === 0,
          color
        });
      }
    }

    /* ---------- Физика, точные коллизии и зазор для «Впритирку» ---------- */
    obstacleGap(p, o) {
      const pr = p.radius * 0.82;
      if (o.kind === "spike") {
        return Math.hypot(p.x - o.x, p.y - o.y) - (pr + o.r * 0.78);
      }
      if (o.kind === "line") {
        if ((o.targetFade ?? 1) < 0.35) return 999;
        const half = o.len * 0.5;
        const c = Math.cos(o.rot);
        const s = Math.sin(o.rot);
        const ax = o.x - c * half;
        const ay = o.y - s * half;
        const bx = o.x + c * half;
        const by = o.y + s * half;
        const hitR = pr + o.thickness * 0.48;
        return Math.sqrt(pointToSegmentDistSq(p.x, p.y, ax, ay, bx, by)) - hitR;
      }
      if (o.kind === "windmill") {
        const maxR = o.bladeLen + pr + 72;
        const dHubSq = (p.x - o.x) * (p.x - o.x) + (p.y - o.y) * (p.y - o.y);
        if (dHubSq > maxR * maxR) return 999;
        let minGap = Math.sqrt(dHubSq) - (pr + o.hubR * 0.86);
        const bladeHitR = pr + o.bladeW * 0.36;
        const step = TAU / o.blades;
        for (let b = 0; b < o.blades; b++) {
          const a = o.rot + b * step;
          const bx = o.x + Math.cos(a) * o.bladeLen;
          const by = o.y + Math.sin(a) * o.bladeLen;
          const g = Math.sqrt(pointToSegmentDistSq(p.x, p.y, o.x, o.y, bx, by)) - bladeHitR;
          if (g < minGap) minGap = g;
        }
        return minGap;
      }
      const dx = p.x - o.x;
      const dy = p.y - o.y;
      const c = Math.cos(-o.rot);
      const s = Math.sin(-o.rot);
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      const hw = o.w * 0.48;
      const hh = o.h * 0.48;
      const cx = clamp(lx, -hw, hw);
      const cy = clamp(ly, -hh, hh);
      return Math.hypot(lx - cx, ly - cy) - pr;
    }

    hitsObstacle(p, o) {
      return this.obstacleGap(p, o) < 0;
    }

    update(dt, opts = {}) {
      this.time += dt;
      if (this.glitchFlash > 0) this.glitchFlash = Math.max(0, this.glitchFlash - dt * 2.5);
      if (this.aberration > 0) this.aberration = Math.max(0, this.aberration - dt * 2.6);
      if (this.comboTimer > 0) {
        this.comboTimer = Math.max(0, this.comboTimer - dt);
        if (this.comboTimer === 0) {
          this.comboCount = 0;
          this.comboMult = 1;
        }
      }

      const { shield = false, magnetActive = false, nitroActive = false, invulnActive = false, microMagnet = false } = opts;
      const p = this.player;

      let stormTriggered = false;
      let overflowStarted = false;
      let droneDestroyed = false;
      let bonusScore = 0;
      let bonusCoins = 0;

      if (this.wallBumpCd > 0) this.wallBumpCd = Math.max(0, this.wallBumpCd - dt);

      // 1. Обновление таймера синхронизации цели (только в обычном ERROR, не в портале)
      if (!this.portalMode && this.syncTimer > 0) {
        this.syncTimer = Math.max(0, this.syncTimer - dt);
        if (this.syncTimer === 0 && !this.syncExpired) {
          this.syncExpired = true;
          this.stormTimer = 6.5;
          this.comboCount = 0;
          this.comboMult = 1;
          this.comboTimer = 0;
          this.aberration = 1.0;
          this.glitchFlash = 0.85;
          stormTriggered = true;
          this.addPopup("РАССИНХРОН · ГЛИТЧ-ШТОРМ!", "#ff2a5f", p.x, p.y - 28);
        }
      }
      if (this.stormTimer > 0) {
        this.stormTimer = Math.max(0, this.stormTimer - dt);
      }

      // 3. Обновление таймера события System Overflow
      if (this.overflowEvent) {
        this.overflowEvent.timer = Math.max(0, this.overflowEvent.timer - dt);
        if (this.overflowEvent.timer === 0) {
          if (this.overflowEvent.type === "hunter" && this.hunterDrone) {
            this.spawnBurst(this.hunterDrone.x, this.hunterDrone.y, "#ff9f43", 22);
            this.addPopup("ДРОН ПЕРЕГРЕЛСЯ · +75", "#ff9f43", p.x, p.y - 24);
            bonusScore += 75;
            droneDestroyed = true;
            this.hunterDrone = null;
          }
          this.overflowEvent = null;
        }
      }

      const isOverload = this.overflowEvent?.type === "overload";
      const isInversion = this.overflowEvent?.type === "inversion";
      const scoreEventMult = isInversion ? 1.35 : 1.0;

      // Непрерывный полёт вперёд — остановиться нельзя
      const baseSpeed = 285 + Math.min(this.checkpoints * 16, 155);
      const perkSpeed = this.perk === "bike" ? 1.06 : 1;
      const speed = baseSpeed * perkSpeed * (nitroActive ? 1.42 : 1);
      this.currentSpeed = speed;
      const maxTurnRate = (3.55 + Math.min(this.checkpoints * 0.05, 0.55)) * (this.perk === "bike" ? 1.15 : 1);

      if (this.controlMode === "joystick") {
        const { ix, iy, mag } = this.getJoystickVector();
        let targetTurn = 0;
        if (mag > 0.05) {
          const desiredAngle = Math.atan2(iy, ix);
          const diff = angleDiff(p.angle, desiredAngle);
          targetTurn = clamp(diff * 2.4, -1.35, 1.35) * (0.45 + 0.55 * mag);
        }
        this.steerDir = clamp(targetTurn, -1, 1);
        const turnEase = 1 - Math.exp(-18 * dt);
        p.turnVel += (targetTurn * maxTurnRate - p.turnVel) * turnEase;
        p.angle += p.turnVel * dt;
        p.bank += (this.steerDir - p.bank) * (1 - Math.exp(-12 * dt));
      } else {
        const turn = this.getSteerInput();
        this.steerDir = turn;
        const turnEase = 1 - Math.exp(-17 * dt);
        p.turnVel += (turn * maxTurnRate - p.turnVel) * turnEase;
        p.angle += p.turnVel * dt;
        p.bank += (turn - p.bank) * (1 - Math.exp(-12 * dt));
      }

      p.vx = Math.cos(p.angle) * speed;
      p.vy = Math.sin(p.angle) * speed;

      const prevX = p.x;
      const prevY = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Неубивающие неоновые стены-барьеры коридора в стиле Data Wing (мягкий рикошет / скольжение)
      let wallBumped = false;
      if (this.portalMode) {
        const b = this.getCorridorBounds(p.y);
        const padR = p.radius + 2;
        if (p.x - padR < b.left) {
          p.x = b.left + padR;
          const nLen = Math.hypot(1, -b.leftSlope) || 1;
          const nx = 1 / nLen;
          const ny = -b.leftSlope / nLen;
          const dot = p.vx * nx + p.vy * ny;
          if (dot < 0) {
            p.vx -= 1.55 * dot * nx;
            p.vy -= 1.55 * dot * ny;
          }
          p.vx = Math.max(p.vx, speed * 0.22);
          p.vy = Math.min(p.vy, -speed * 0.42);
          p.angle = Math.atan2(p.vy, p.vx);
          p.turnVel *= 0.25;
          if (this.wallBumpCd <= 0) {
            this.wallBumpCd = 0.14;
            wallBumped = true;
            this.spawnBurst(b.left + 3, p.y, "#00f0ff", 7);
          }
        } else if (p.x + padR > b.right) {
          p.x = b.right - padR;
          const nLen = Math.hypot(-1, b.rightSlope) || 1;
          const nx = -1 / nLen;
          const ny = b.rightSlope / nLen;
          const dot = p.vx * nx + p.vy * ny;
          if (dot < 0) {
            p.vx -= 1.55 * dot * nx;
            p.vy -= 1.55 * dot * ny;
          }
          p.vx = Math.min(p.vx, -speed * 0.22);
          p.vy = Math.min(p.vy, -speed * 0.42);
          p.angle = Math.atan2(p.vy, p.vx);
          p.turnVel *= 0.25;
          if (this.wallBumpCd <= 0) {
            this.wallBumpCd = 0.14;
            wallBumped = true;
            this.spawnBurst(b.right - 3, p.y, "#ff4ad7", 7);
          }
        }
      }

      const movedPx = Math.hypot(p.x - prevX, p.y - prevY);
      const distanceDelta = movedPx / 20;
      const extraScoreDelta = isInversion ? distanceDelta * 0.35 : 0;

      if (
        this.trail.length === 0 ||
        Math.hypot(p.x - this.trail[this.trail.length - 1].x, p.y - this.trail[this.trail.length - 1].y) > 4.5
      ) {
        this.trail.push({ x: p.x, y: p.y, t: this.time });
        if (this.trail.length > 48) this.trail.shift();
      }
      while (this.trail.length > 2 && this.time - this.trail[0].t > 0.52) {
        this.trail.shift();
      }

      this.sparkTimer += dt;
      if (this.sparkTimer >= 0.045) {
        this.sparkTimer = 0;
        const backX = p.x - Math.cos(p.angle) * 16;
        const backY = p.y - Math.sin(p.angle) * 16;
        const spread = p.angle + Math.PI + (Math.random() - 0.5) * 0.8;
        const spd = 45 + Math.random() * 65;
        this.particles.push({
          x: backX,
          y: backY,
          vx: Math.cos(spread) * spd,
          vy: Math.sin(spread) * spd,
          life: 0.28 + Math.random() * 0.18,
          age: 0,
          size: 2 + Math.random() * 2,
          rot: 0,
          vrot: 0,
          shard: false,
          color: nitroActive ? "#ffd15b" : isInversion ? "#7dffb3" : "#78f5ff"
        });
      }

      // Динамическая камера
      const speedNorm = clamp((speed - 285) / 220, 0, 1);
      const lookLead = 0.34 + speedNorm * 0.08;
      const lookX = p.x + p.vx * lookLead;
      const lookY = p.y + p.vy * lookLead;
      const camEase = 1 - Math.exp(-7.2 * dt);
      this.cam.x += (lookX - this.cam.x) * camEase;
      this.cam.y += (lookY - this.cam.y) * camEase;
      const targetZoom = clamp(1.0 - speedNorm * 0.14 - (nitroActive ? 0.07 : 0), 0.78, 1.0);
      this.cam.zoom += (targetZoom - this.cam.zoom) * (1 - Math.exp(-4.5 * dt));

      let crashed = false;
      let shieldSaved = false;
      let smashed = false;
      let nearMiss = false;
      let nearMissScore = 0;
      let minGap = 999;

      const stormActive = this.stormTimer > 0;
      const rotMult = stormActive ? 1.65 : isOverload ? 1.3 : 1.0;
      const moveMult = stormActive ? 1.45 : isOverload ? 1.25 : 1.0;

      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const o = this.obstacles[i];
        if (o.nearMissCd > 0) o.nearMissCd = Math.max(0, o.nearMissCd - dt);
        if (o.rotSpeed) o.rot += o.rotSpeed * rotMult * dt;
        if (o.kind === "line") {
          o.x += o.vx * moveMult * dt;
          o.y += o.vy * moveMult * dt;

          // 6. Защита маяка цели от движущихся лазерных линий (только вне портала)
          if (!this.portalMode) {
            const half = o.len * 0.5;
            const cosR = Math.cos(o.rot);
            const sinR = Math.sin(o.rot);
            const ax = o.x - cosR * half;
            const ay = o.y - sinR * half;
            const bx = o.x + cosR * half;
            const by = o.y + sinR * half;
            const segDist = Math.sqrt(pointToSegmentDistSq(this.target.x, this.target.y, ax, ay, bx, by));
            const safeR = 138;
            const deflectR = 195;

            if (segDist < deflectR) {
              const closest = closestPointOnSegment(this.target.x, this.target.y, ax, ay, bx, by);
              const rx = closest.x - this.target.x;
              const ry = closest.y - this.target.y;
              const rLen = Math.hypot(rx, ry) || 1;
              const nx = rx / rLen;
              const ny = ry / rLen;

              if (segDist < safeR) {
                o.targetFade = Math.max(0, (o.targetFade ?? 1) - dt * 2.2);
                o.x += nx * 95 * dt;
                o.y += ny * 95 * dt;
                if (o.targetFade <= 0) {
                  this.spawnBurst(o.x, o.y, o.geom?.neon || "#ff2a5f", 10);
                  this.obstacles.splice(i, 1);
                  continue;
                }
              } else {
                const dot = o.vx * nx + o.vy * ny;
                if (dot < 0) {
                  const spd = Math.hypot(o.vx, o.vy);
                  const strength = (1 - (segDist - safeR) / (deflectR - safeR)) * 5.2 * dt;
                  o.vx += nx * spd * strength;
                  o.vy += ny * spd * strength;
                  const newSpd = Math.hypot(o.vx, o.vy) || 1;
                  o.vx = (o.vx / newSpd) * spd;
                  o.vy = (o.vy / newSpd) * spd;
                  o.moveDir = Math.atan2(o.vy, o.vx);
                }
              }
            } else if ((o.targetFade ?? 1) < 1) {
              o.targetFade = Math.min(1, o.targetFade + dt * 1.5);
            }
          }
        } else if (o.kind === "windmill") {
          o.orbitAngle += o.orbitSpeed * rotMult * dt;
          o.x = o.cx + Math.cos(o.orbitAngle) * o.orbitR;
          o.y = o.cy + Math.sin(o.orbitAngle) * o.orbitR;
        }
        const gap = this.obstacleGap(p, o);
        if (gap < minGap) minGap = gap;
        if (gap < 0) {
          if (invulnActive || nitroActive) {
            this.spawnBurst(p.x, p.y, o.geom?.neon || "#ff2a5f", 18);
            this.obstacles.splice(i, 1);
            this.aberration = Math.max(this.aberration, 0.7);
            smashed = true;
          } else if (shield) {
            this.spawnBurst(p.x, p.y, "#42f5ff", 20);
            this.obstacles.splice(i, 1);
            this.aberration = Math.max(this.aberration, 0.95);
            shieldSaved = true;
          } else {
            crashed = true;
            this.aberration = 1.0;
            this.spawnBurst(p.x, p.y, "#ff2a5f", 26);
            break;
          }
        } else if (gap < 34 && !(o.nearMissCd > 0) && !invulnActive) {
          o.nearMissCd = o.kind === "windmill" || o.kind === "line" ? 1.25 : 2.6;
          nearMiss = true;
          this.comboCount++;
          this.comboMult = this.comboCount >= 10 ? 5 : this.comboCount >= 6 ? 4 : this.comboCount >= 3 ? 3 : 2;
          this.comboTimer = this.comboMaxTime;
          const perkMult = this.perk === "classic" ? 1.15 : 1;
          const pts = Math.round(25 * this.comboMult * perkMult * scoreEventMult);
          nearMissScore += pts;
          this.aberration = Math.max(this.aberration, 0.65);
          this.spawnBurst((p.x + o.x) * 0.5, (p.y + o.y) * 0.5, "#ff9f43", 9);
          this.addPopup(`ВПРИТИРКУ ×${this.comboMult} · +${pts}`, this.comboMult >= 4 ? "#ffd15b" : "#ff9f43", p.x, p.y - 24);
        }
      }

      // Подгоняющая зона сзади в портале ERROR
      if (!crashed && this.portalMode) {
        const chaserSpeed = Math.max(228, speed * 0.8 + Math.min(this.time * 2.5, 28));
        this.chaserY -= chaserSpeed * dt;
        // Мягкий rubber-band, чтобы стена всегда держала в тонусе, но не телепортировалась на игрока
        if (this.chaserY - p.y > 460) this.chaserY = p.y + 460;
        if (p.y + p.radius >= this.chaserY) {
          if (invulnActive || nitroActive) {
            this.chaserY = p.y + 185;
          } else if (shield) {
            shieldSaved = true;
            this.chaserY = p.y + 245;
            this.spawnBurst(p.x, p.y + 12, "#42f5ff", 22);
            this.addPopup("ЩИТ ОТТОЛКНУЛ СТЕНУ!", "#42f5ff", p.x, p.y - 26);
          } else {
            crashed = true;
            this.aberration = 1.0;
            this.spawnBurst(p.x, p.y, "#ff2a5f", 28);
          }
        }
      }

      if (!crashed && this.hunterDrone) {
        const dRes = this.updateHunterDrone(dt, p, speed, { shield, nitroActive, invulnActive });
        if (dRes.crashed) crashed = true;
        if (dRes.shieldSaved) shieldSaved = true;
        if (dRes.smashed) smashed = true;
        if (dRes.droneDestroyed) droneDestroyed = true;
        bonusScore += dRes.bonusScore;
        bonusCoins += dRes.bonusCoins;
      }

      const targetDanger = !crashed && (minGap < 85 || stormActive)
        ? clamp(Math.max(1 - minGap / 85, stormActive ? 0.45 : 0), 0, 1)
        : 0;
      this.dangerProximity += (targetDanger - this.dangerProximity) * (1 - Math.exp(-10 * dt));

      let coinsCollected = 0;
      let pickedPowerup = null;
      const pullRadius = magnetActive ? 270 : microMagnet ? 120 : 0;

      for (let i = 0; i < this.pickups.length; i++) {
        const it = this.pickups[i];
        if (it.taken) continue;
        const dx = p.x - it.x;
        const dy = p.y - it.y;
        const dist = Math.hypot(dx, dy);
        if (it.type === "coin" && pullRadius > 0 && dist < pullRadius && dist > 1) {
          const pull = (magnetActive ? 560 : 290) * dt;
          it.x += (dx / dist) * pull;
          it.y += (dy / dist) * pull;
        }
        if (dist < p.radius + it.r + 4) {
          it.taken = true;
          if (it.type === "coin") {
            coinsCollected += isOverload ? 2 : 1;
            this.spawnBurst(it.x, it.y, "#ffd15b", 6);
          } else {
            pickedPowerup = it.type;
            this.spawnBurst(it.x, it.y, "#78f5ff", 12);
          }
        }
      }

      let targetReached = false;
      let targetScore = 0;
      let targetCoins = 0;
      let portalCompleted = false;
      let goalCompleted = false;
      if (this.portalMode) {
        if (!crashed && p.y <= this.finishY) {
          portalCompleted = true;
          this.glitchFlash = 1.0;
          this.spawnBurst(p.x, this.finishY, "#ffd86b", 30);
        }
      } else if (!crashed && Math.hypot(p.x - this.target.x, p.y - this.target.y) < p.radius + this.target.radius) {
        targetReached = true;
        this.checkpoints++;
        const mult = this.comboTimer > 0 ? this.comboMult : 1;
        const syncRatio = this.syncMaxTime > 0 ? clamp(this.syncTimer / this.syncMaxTime, 0, 1) : 0;
        const syncScoreMult = syncRatio > 0 ? 1 + syncRatio * 0.5 : 1;
        const syncCoins = syncRatio > 0 ? 2 : 0;

        targetScore = Math.round((150 + this.checkpoints * 25) * (1 + (mult - 1) * 0.25) * syncScoreMult * scoreEventMult);
        targetCoins = (5 + (mult >= 3 ? 2 : 0) + syncCoins) * (isOverload ? 2 : 1);

        if (this.comboTimer > 0) this.comboTimer = this.comboMaxTime;
        this.glitchFlash = 1;
        this.aberration = Math.max(this.aberration, 0.85);
        this.spawnBurst(this.target.x, this.target.y, "#00f0ff", 28);
        this.addPopup(
          mult > 1 ? `ЦЕЛЬ #${this.checkpoints} ×${mult} · +${targetScore}` : `ЦЕЛЬ #${this.checkpoints} · +${targetScore}`,
          "#00f0ff",
          this.target.x,
          this.target.y - 18
        );
        if (syncRatio > 0) {
          this.addPopup(
            `СИНХРОНИЗАЦИЯ ${this.syncTimer.toFixed(1)}с · +${syncCoins * (isOverload ? 2 : 1)} ●`,
            "#ffd15b",
            this.target.x,
            this.target.y - 42
          );
        }

        if (this.goalTargets > 0 && this.checkpoints >= this.goalTargets) {
          goalCompleted = true;
          this.addPopup("ТРАССА ПРОЙДЕНА!", "#68ffc3", this.target.x, this.target.y - 44);
        } else {
          if (this.checkpoints % 5 === 0) {
            this.startOverflowEvent();
            overflowStarted = true;
          }
          this.spawnNextTarget(false);
        }
      }

      if (!this.portalMode) this.populateField(false);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.age += dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.rot += pt.vrot * dt;
        pt.vx *= Math.exp(-3 * dt);
        pt.vy *= Math.exp(-3 * dt);
        if (pt.age >= pt.life) this.particles.splice(i, 1);
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.age += dt;
        pop.y -= 38 * dt;
        if (pop.age >= 1.0) this.popups.splice(i, 1);
      }
      for (let i = this.tapRipples.length - 1; i >= 0; i--) {
        this.tapRipples[i].age += dt;
        if (this.tapRipples[i].age >= 0.38) this.tapRipples.splice(i, 1);
      }

      return {
        distanceDelta,
        extraScoreDelta,
        speed: 11 + speed / 26,
        coinsCollected,
        pickedPowerup,
        targetReached,
        targetScore,
        targetCoins,
        bonusScore,
        bonusCoins,
        overflowStarted,
        stormTriggered,
        droneDestroyed,
        nearMiss,
        nearMissScore,
        wallBumped,
        portalCompleted,
        goalCompleted,
        shieldSaved,
        smashed,
        crashed
      };
    }

    /* ---------- Рендер разрушенного неонового мира, препятствий и глайдера ---------- */
    render(ctx, w, h, frame) {
      const skin = frame.skin || { light: "#38efff", accent: "#ff4ad7", body: "#173c64", exhaust: "#ffb04c" };
      const p = this.player;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const zoom = this.cam.zoom || 1;
      const invZ = 1 / zoom;
      const vw = w * invZ;
      const vh = h * invZ;
      const sx = (wx) => cx + (wx - this.cam.x);
      const sy = (wy) => cy + (wy - this.cam.y);
      const isInversion = this.overflowEvent?.type === "inversion";

      if (!this.bgGrad || this.bgGradW !== w || this.bgGradH !== h) {
        this.bgGradW = w;
        this.bgGradH = h;
        const g = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.08, cx, cy, Math.max(w, h) * 0.78);
        g.addColorStop(0, "#100726");
        g.addColorStop(0.55, "#070414");
        g.addColorStop(1, "#030109");
        this.bgGrad = g;

        const gInv = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.08, cx, cy, Math.max(w, h) * 0.78);
        gInv.addColorStop(0, "#05222b");
        gInv.addColorStop(0.55, "#021017");
        gInv.addColorStop(1, "#010509");
        this.bgGradInv = gInv;
      }

      ctx.setTransform(ctx.canvas.width / Math.max(1, w), 0, 0, ctx.canvas.height / Math.max(1, h), 0, 0);
      ctx.save();
      ctx.fillStyle = isInversion ? this.bgGradInv : this.bgGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      if (frame.shake > 0) {
        ctx.translate(Math.sin(frame.time * 110) * frame.shake * 8, Math.cos(frame.time * 95) * frame.shake * 6);
      }
      ctx.translate(cx, cy);
      ctx.scale(zoom, zoom);
      ctx.translate(-cx, -cy);

      // 1. Многослойный параллакс-фон и разрушенная неоновая 2D-сетка
      this.drawBrokenGrid(ctx, w, h, frame, vw, vh, isInversion);

      if (this.portalMode) {
        this.drawCorridor(ctx, w, h, sx, sy, frame, vw, vh);
      }

      // 2. Цель (объёмный неоновый маяк + дуга таймера синхронизации — только вне портала)
      const syncFrac = this.syncMaxTime > 0 ? clamp(this.syncTimer / this.syncMaxTime, 0, 1) : 0;
      const syncCol = syncFrac <= 0 ? "#ff2a5f" : syncFrac < 0.25 ? "#ff2a5f" : syncFrac < 0.5 ? "#ff9f43" : "#00f0ff";
      if (!this.portalMode) {
      const tx = sx(this.target.x);
      const ty = sy(this.target.y);
      const pulse = 1 + 0.1 * Math.sin(frame.time * 6);

      ctx.save();
      ctx.translate(tx, ty);
      const auraR = this.target.radius * 2.1 * pulse;
      ctx.drawImage(this.getGlowSprite("#00f0ff", "44", "14"), -auraR, -auraR, auraR * 2, auraR * 2);

      if (syncFrac > 0) {
        ctx.strokeStyle = syncCol;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, this.target.radius * 1.82, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * syncFrac);
        ctx.stroke();
      }

      ctx.save();
      ctx.rotate(-frame.time * 0.9);
      ctx.strokeStyle = "#ff4ad7";
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, this.target.radius * 1.56 * pulse, 0, TAU);
      ctx.stroke();
      ctx.restore();

      ctx.rotate(frame.time * 1.45);
      ctx.strokeStyle = "#00f0ff";
      ctx.lineWidth = 2.4;
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.arc(0, 0, this.target.radius * 1.24 * pulse, 0, TAU);
      ctx.stroke();

      const tr = this.target.radius * 0.86 * pulse;
      if (!frame.reducedMotion) {
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = "#ff2a5f";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(2.5, -tr); ctx.lineTo(tr + 2.5, 0); ctx.lineTo(2.5, tr); ctx.lineTo(-tr + 2.5, 0);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.globalAlpha = 0.96;
      ctx.fillStyle = "#00f0ff2e";
      ctx.strokeStyle = "#78f5ff";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -tr);
      ctx.lineTo(tr, 0);
      ctx.lineTo(0, tr);
      ctx.lineTo(-tr, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, 5.5 * pulse, 0, TAU);
      ctx.fill();
      ctx.restore();
      }

      // 3. Монеты и бонусы
      const visPadX = (vw - w) * 0.5 + 56;
      const visPadY = (vh - h) * 0.5 + 56;
      const isOverload = this.overflowEvent?.type === "overload";
      for (let i = 0; i < this.pickups.length; i++) {
        const it = this.pickups[i];
        if (it.taken) continue;
        const ix = sx(it.x);
        const iy = sy(it.y);
        if (ix < -visPadX || ix > w + visPadX || iy < -visPadY || iy > h + visPadY) continue;
        if (it.type === "coin") {
          const r = it.r * (isOverload ? 1.85 : 1.62);
          const spin = 0.28 + 0.72 * Math.abs(Math.cos(frame.time * 3.4 + it.x * 0.04));
          ctx.drawImage(this.coinSprite, ix - r * spin, iy - r, r * 2 * spin, r * 2);
        } else {
          const col = it.type === "shield" ? "#42f5ff" : it.type === "magnet" ? "#ff5fd2" : "#ffd15b";
          const sprite = this.powerupSprites[it.type];
          const pulseR = it.r * (1.85 + 0.1 * Math.sin(frame.time * 6));
          if (sprite) {
            ctx.drawImage(sprite, ix - pulseR, iy - pulseR, pulseR * 2, pulseR * 2);
          }
          ctx.save();
          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.82;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(ix, iy, it.r * 1.48, it.r * 0.65, frame.time * 2.4 + it.x * 0.02, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 4. Разбитые неоновые препятствия
      for (let i = 0; i < this.obstacles.length; i++) {
        const o = this.obstacles[i];
        const ox = sx(o.x);
        const oy = sy(o.y);
        const pad = (o.kind === "line" ? o.len * 0.6 + 60 : o.kind === "windmill" ? o.bladeLen + o.orbitR + 60 : 180) + Math.max(visPadX, visPadY);
        if (ox < -pad || ox > w + pad || oy < -pad || oy > h + pad) continue;
        if (o.kind === "windmill") {
          this.drawWindmill(ctx, o, ox, oy, sx(o.cx), sy(o.cy), frame, isInversion);
        } else if (o.kind === "line") {
          this.drawLaserLine(ctx, o, ox, oy, frame, isInversion);
        } else {
          this.drawBrokenObstacle(ctx, o, ox, oy, frame, isInversion);
        }
      }

      // 5. Сужающийся неоновый след глайдера (батчами по 5 полос вместо 144 stroke-вызовов)
      const px = sx(p.x);
      const py = sy(p.y);
      const primaryCol = frame.nitroTimer > 0 ? "#ffd15b" : isInversion ? "#7dffb3" : skin.light;
      if (this.trail.length > 1) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const n = this.trail.length;
        const bands = 5;
        for (let band = 0; band < bands; band++) {
          const iStart = Math.max(1, Math.floor((band * n) / bands) + 1);
          const iEnd = band === bands - 1 ? n : Math.floor(((band + 1) * n) / bands);
          if (iStart > iEnd) continue;
          const frac = (band + 0.7) / bands;
          ctx.beginPath();
          for (let i = iStart; i <= iEnd; i++) {
            const a = this.trail[i - 1];
            const b = i === n ? p : this.trail[i];
            ctx.moveTo(sx(a.x), sy(a.y));
            ctx.lineTo(sx(b.x), sy(b.y));
          }
          ctx.strokeStyle = primaryCol;
          ctx.globalAlpha = frac * frac * 0.26;
          ctx.lineWidth = 2 + frac * 14;
          ctx.stroke();

          ctx.globalAlpha = frac * 0.85;
          ctx.lineWidth = 1.2 + frac * 4.2;
          ctx.stroke();

          ctx.strokeStyle = "#ffffff";
          ctx.globalAlpha = frac * frac * 0.8;
          ctx.lineWidth = 0.6 + frac * 1.5;
          ctx.stroke();
        }
        ctx.restore();
      }

      // 6. Частицы и осколки
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const a = 1 - pt.age / pt.life;
        const ptx = sx(pt.x);
        const pty = sy(pt.y);
        ctx.globalAlpha = a;
        ctx.fillStyle = pt.color;
        if (pt.shard) {
          ctx.save();
          ctx.translate(ptx, pty);
          ctx.rotate(pt.rot);
          ctx.beginPath();
          ctx.moveTo(pt.size, 0);
          ctx.lineTo(-pt.size * 0.7, -pt.size * 0.6);
          ctx.lineTo(-pt.size * 0.4, pt.size * 0.7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillRect(ptx - pt.size * 0.5, pty - pt.size * 0.5, pt.size, pt.size);
        }
      }
      ctx.globalAlpha = 1;

      // 6.5 Дрон-охотник
      if (this.hunterDrone) {
        this.drawHunterDrone(ctx, sx(this.hunterDrone.x), sy(this.hunterDrone.y), px, py, frame);
      }

      // 7. Проработанный неоновый 2D-глайдер (10 моделей) + RGB-глитч
      const crash = clamp(frame.crashTime / 1.05, 0, 1);
      const perf = window.NG_PERF || { tier: 3, halo: true };
      const rgbPower = frame.reducedMotion || perf.tier <= 1 ? 0 : clamp(this.aberration + this.dangerProximity * 0.45 + this.glitchFlash * 0.65, 0, 1);
      if (crash < 0.98) {
        if (rgbPower > 0.14) {
          const shift = 2.5 + rgbPower * 6.5;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.24 * rgbPower;
          this.drawGlider(ctx, px - shift, py, frame, { model: skin.model, light: "#00f0ff", accent: "#00f0ff", body: "#003044", exhaust: "#00f0ff" }, crash);
          this.drawGlider(ctx, px + shift, py, frame, { model: skin.model, light: "#ff2a5f", accent: "#ff2a5f", body: "#440018", exhaust: "#ff2a5f" }, crash);
          ctx.restore();
        }
        this.drawGlider(ctx, px, py, frame, skin, crash);
      }

      if (this.portalMode) {
        this.drawChaserFirewall(ctx, w, h, sx, sy, frame, vw, vh);
      }

      // 8. Направляющая стрелка к цели + дистанция и таймер синхронизации
      if (!this.portalMode) {
      const dxT = this.target.x - p.x;
      const dyT = this.target.y - p.y;
      const distT = Math.hypot(dxT, dyT);
      if (distT > 74 && crash < 0.5) {
        const angT = Math.atan2(dyT, dxT);
        const orbitR = 58;
        const ax = px + Math.cos(angT) * orbitR;
        const ay = py + Math.sin(angT) * orbitR;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(angT);
        ctx.fillStyle = syncCol + "44";
        ctx.beginPath();
        ctx.moveTo(17, 0);
        ctx.lineTo(-9, -11);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-9, 11);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = syncCol;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(-7, -8.5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-7, 8.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        const meters = Math.max(1, Math.round(distT / 20));
        const timerLabel = this.syncTimer > 0 ? ` · ${this.syncTimer.toFixed(1)}с` : " · ШТОРМ";
        ctx.fillStyle = this.syncTimer > 0 && syncFrac >= 0.25 ? "#9ef9ff" : "#ff859d";
        ctx.font = "700 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${meters} м${timerLabel}`, px + Math.cos(angT) * (orbitR + 24), py + Math.sin(angT) * (orbitR + 24));
      }
      }

      // 9. Всплывающий текст
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < this.popups.length; i++) {
        const pop = this.popups[i];
        ctx.globalAlpha = clamp(1 - pop.age, 0, 1);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, sx(pop.x), sy(pop.y));
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      // 9.2 Индикатор Дрона-охотника у края экрана
      if (this.hunterDrone && crash < 0.5) {
        const dxD = this.hunterDrone.x - p.x;
        const dyD = this.hunterDrone.y - p.y;
        const screenDX = dxD * zoom;
        const screenDY = dyD * zoom;
        if (Math.abs(screenDX) > w * 0.48 || Math.abs(screenDY) > h * 0.48) {
          const angD = Math.atan2(screenDY, screenDX);
          const margin = 36;
          const maxRx = w * 0.5 - margin;
          const maxRy = h * 0.5 - margin;
          const scaleEdge = Math.min(
            Math.abs(maxRx / (Math.cos(angD) || 1e-4)),
            Math.abs(maxRy / (Math.sin(angD) || 1e-4))
          );
          const ix = cx + Math.cos(angD) * scaleEdge;
          const iy = cy + Math.sin(angD) * scaleEdge;
          ctx.save();
          ctx.translate(ix, iy);
          ctx.rotate(angD);
          ctx.globalAlpha = 0.72 + 0.28 * Math.sin(frame.time * 14);
          ctx.fillStyle = "#ff2a5f";
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(12, 0);
          ctx.lineTo(-8, -7);
          ctx.lineTo(-4, 0);
          ctx.lineTo(-8, 7);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // 9.5 Линии скорости и глитч-полосы RGB
      if (!frame.reducedMotion) {
        this.drawSpeedLines(ctx, w, h, frame);
        if (rgbPower > 0.12) this.drawGlitchFx(ctx, w, h, frame, rgbPower);
      }

      // 10. Визуализация управления
      if (frame.state === "playing") {
        if (this.controlMode === "joystick") this.drawJoystickOverlay(ctx, w, h, frame);
        else this.drawSteerOverlay(ctx, w, h, frame);
      }

      if (this.glitchFlash > 0) {
        ctx.fillStyle = isInversion ? "#7dffb3" : "#00f0ff";
        ctx.globalAlpha = this.glitchFlash * 0.16;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }
      if (frame.flash > 0) {
        ctx.fillStyle = "#ff224c";
        ctx.globalAlpha = frame.flash * 0.34;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }

      ctx.restore();
      this.drawHud(ctx, w, h, frame);
    }

    drawCorridor(ctx, w, h, sx, sy, frame, vw, vh) {
      const c = this.corridor;
      if (!c || c.nodes.length < 2) return;
      const topVisY = this.cam.y - vh * 0.65;
      const botVisY = this.cam.y + vh * 0.65;

      let iStart = Math.max(0, Math.floor((c.startY - botVisY) / c.stepY) - 1);
      let iEnd = Math.min(c.nodes.length - 1, Math.ceil((c.startY - topVisY) / c.stepY) + 1);
      if (iStart >= iEnd) return;

      const farLeft = sx(this.cam.x - vw * 0.9);
      const farRight = sx(this.cam.x + vw * 0.9);

      // 1. Затемнённые стенки каньона снаружи коридора (Data Wing стиль)
      ctx.save();
      ctx.fillStyle = "#080418e6";
      ctx.beginPath();
      ctx.moveTo(farLeft, sy(c.nodes[iStart].y));
      for (let i = iStart; i <= iEnd; i++) ctx.lineTo(sx(c.nodes[i].left), sy(c.nodes[i].y));
      ctx.lineTo(farLeft, sy(c.nodes[iEnd].y));
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(farRight, sy(c.nodes[iStart].y));
      for (let i = iStart; i <= iEnd; i++) ctx.lineTo(sx(c.nodes[i].right), sy(c.nodes[i].y));
      ctx.lineTo(farRight, sy(c.nodes[iEnd].y));
      ctx.closePath();
      ctx.fill();

      // 2. Направляющие шевроны на полу коридора (вверх к выходу)
      ctx.strokeStyle = "#78f5ff26";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = iStart; i <= iEnd; i += 2) {
        const n = c.nodes[i];
        if (n.y < this.finishY + 40 || n.y > 160) continue;
        const cx = sx(n.cx);
        const cy = sy(n.y);
        const sz = Math.min(26, (n.right - n.left) * 0.16);
        ctx.moveTo(cx - sz, cy + sz * 0.55);
        ctx.lineTo(cx, cy - sz * 0.45);
        ctx.lineTo(cx + sz, cy + sz * 0.55);
      }
      ctx.stroke();

      // 3. Неоновые контуры левой и правой стены
      const drawWallLine = (prop, col) => {
        ctx.beginPath();
        for (let i = iStart; i <= iEnd; i++) {
          const x = sx(c.nodes[i][prop]);
          const y = sy(c.nodes[i].y);
          if (i === iStart) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1;
        ctx.stroke();
      };
      drawWallLine("left", "#00f0ff");
      drawWallLine("right", "#ff4ad7");
      ctx.globalAlpha = 1;

      // 4. Случайные геометрические барьеры на стенах (Data Wing бамперы)
      for (let i = 0; i < c.bumpers.length; i++) {
        const b = c.bumpers[i];
        if (b.yBot < topVisY - 40 || b.yTop > botVisY + 40) continue;
        const dir = b.side < 0 ? 1 : -1;
        const bTop = this.getCorridorBounds(b.yTop);
        const bBot = this.getCorridorBounds(b.yBot);
        const xTop = sx(b.side < 0 ? bTop.left : bTop.right);
        const xBot = sx(b.side < 0 ? bBot.left : bBot.right);
        const xMid = (xTop + xBot) * 0.5;
        const y0 = sy(b.yTop);
        const y1 = sy(b.yBot);
        const hLen = y1 - y0;
        const d = b.depth * dir;

        let pts;
        if (b.shape === "tooth") {
          pts = [[xTop, y0], [xMid + d, y0 + hLen * 0.5], [xBot, y1]];
        } else if (b.shape === "wedge") {
          pts = [[xTop, y0], [xMid + d, y0 + hLen * 0.72], [xBot, y1]];
        } else if (b.shape === "bevel") {
          pts = [[xTop, y0], [xMid + d, y0 + hLen * 0.22], [xMid + d, y0 + hLen * 0.78], [xBot, y1]];
        } else {
          pts = [[xTop, y0], [xMid + d, y0 + hLen * 0.14], [xMid + d, y0 + hLen * 0.86], [xBot, y1]];
        }

        tracePoly(ctx, pts);
        ctx.fillStyle = b.side < 0 ? "#092136ee" : "#240a2eee";
        ctx.fill();
        ctx.strokeStyle = b.color;
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.globalAlpha = 0.98;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // 5. Выходная арка портала (финишная линия вверху коридора)
      if (this.finishY >= topVisY - 100 && this.finishY <= botVisY + 100) {
        const fb = this.getCorridorBounds(this.finishY);
        const lx = sx(fb.left);
        const rx = sx(fb.right);
        const fy = sy(this.finishY);
        const pulse = 0.78 + 0.22 * Math.sin(frame.time * 9);

        const grad = ctx.createLinearGradient(0, fy - 52, 0, fy + 26);
        grad.addColorStop(0, "#ffd86b00");
        grad.addColorStop(0.55, "#ffd86b66");
        grad.addColorStop(0.75, "#ffffffcc");
        grad.addColorStop(1, "#00f0ff00");
        ctx.fillStyle = grad;
        ctx.fillRect(lx, fy - 52, rx - lx, 78);

        ctx.strokeStyle = "#ffd86b";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lx, fy);
        ctx.lineTo(rx, fy);
        ctx.stroke();

        ctx.fillStyle = "#fff9e0";
        ctx.globalAlpha = pulse;
        ctx.font = "900 16px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText("★ ВЫХОД ИЗ PORTAL ERROR ★", (lx + rx) * 0.5, fy - 10);
      }

      ctx.restore();
    }

    drawChaserFirewall(ctx, w, h, sx, sy, frame, vw, vh) {
      const cy = sy(this.chaserY);
      const botY = sy(this.cam.y + vh * 0.7);
      if (cy > botY + 80) return;

      const leftX = sx(this.cam.x - vw * 0.7);
      const rightX = sx(this.cam.x + vw * 0.7);
      const spanW = rightX - leftX;
      const pulse = 0.75 + 0.25 * Math.sin(frame.time * 16);

      ctx.save();
      const grad = ctx.createLinearGradient(0, cy - 36, 0, cy + 160);
      grad.addColorStop(0, "#ff2a5f00");
      grad.addColorStop(0.22, "#ff2a5f55");
      grad.addColorStop(0.32, "#ff2a5fcc");
      grad.addColorStop(1, "#2a020ef2");
      ctx.fillStyle = grad;
      ctx.fillRect(leftX, cy - 36, spanW, Math.max(220, botY - cy + 120));

      // Яркая лазерная кромка преследующей стены
      ctx.strokeStyle = "#ff2a5f";
      ctx.globalAlpha = 0.45 * pulse;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(leftX, cy);
      ctx.lineTo(rightX, cy);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#fff0f4";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(leftX, cy);
      ctx.lineTo(rightX, cy);
      ctx.stroke();
      ctx.restore();
    }

    drawHunterDrone(ctx, dx, dy, px, py, frame) {
      const drone = this.hunterDrone;
      const t = frame.time;
      const dist = Math.hypot(px - dx, py - dy);
      const lockStrength = clamp(1 - dist / 460, 0.2, 1);

      ctx.save();
      ctx.strokeStyle = "#ff2a5f";
      ctx.globalAlpha = 0.2 + 0.35 * lockStrength;
      ctx.lineWidth = 1.2 + lockStrength * 1.4;
      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = -t * 90;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.save();
      ctx.translate(dx, dy);

      ctx.drawImage(this.getGlowSprite("#ff2a5f", "66", "22"), -34, -34, 68, 68);

      ctx.save();
      ctx.rotate(t * 6.5);
      ctx.strokeStyle = "#ff9f43";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU;
        ctx.arc(0, 0, 20, a, a + 1.05);
      }
      ctx.stroke();
      ctx.restore();

      ctx.rotate(drone.angle);
      ctx.fillStyle = "#220612";
      ctx.strokeStyle = "#ff2a5f";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(19, 0);
      ctx.lineTo(-8, -13);
      ctx.lineTo(-14, -6);
      ctx.lineTo(-11, 0);
      ctx.lineTo(-14, 6);
      ctx.lineTo(-8, 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(4, 0, 3.6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ff2a5f";
      ctx.beginPath();
      ctx.arc(4.8, 0, 2, 0, TAU);
      ctx.fill();

      ctx.restore();
    }

    drawBrokenGrid(ctx, w, h, frame, vw = w, vh = h, isInversion = false) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const halfW = vw * 0.5;
      const halfH = vh * 0.5;

      const pScale = 0.45;
      const pCamX = this.cam.x * pScale;
      const pCamY = this.cam.y * pScale;
      const pGrid = 180;
      const pStartCol = Math.floor((pCamX - halfW) / pGrid) - 1;
      const pEndCol = pStartCol + Math.ceil(vw / pGrid) + 3;
      const pStartRow = Math.floor((pCamY - halfH) / pGrid) - 1;
      const pEndRow = pStartRow + Math.ceil(vh / pGrid) + 3;

      ctx.strokeStyle = isInversion ? "#00f0ff28" : "#2b4d8a22";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = pStartCol; c <= pEndCol; c++) {
        const x = cx + c * pGrid - pCamX;
        ctx.moveTo(x, cy - halfH - pGrid);
        ctx.lineTo(x, cy + halfH + pGrid);
      }
      for (let r = pStartRow; r <= pEndRow; r++) {
        const y = cy + r * pGrid - pCamY;
        ctx.moveTo(cx - halfW - pGrid, y);
        ctx.lineTo(cx + halfW + pGrid, y);
      }
      ctx.stroke();

      const drawGridCodes = (window.NG_PERF ? window.NG_PERF.tier : 3) >= 2;
      if (drawGridCodes) {
        const errCodes = isInversion
          ? ["INV_0xFF", "OVERFLOW", "X35_BOOST", "0x00F0", "SYS_FLIP", "SYNC_OK"]
          : ["ERR_0x4F", "SEG_FAULT", "NULL_PTR", "0xFF0A", "SYNC_ERR", "MEM_LEAK"];
        ctx.font = "600 10px monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        for (let c = pStartCol; c <= pEndCol; c++) {
          for (let r = pStartRow; r <= pEndRow; r++) {
            const sh = Math.abs((c * 2654435761) ^ (r * 1597334677)) % 19;
            if (sh !== 0 && sh !== 5 && sh !== 12) continue;
            const x = cx + c * pGrid - pCamX;
            const y = cy + r * pGrid - pCamY;
            if (sh === 0) {
              ctx.fillStyle = isInversion ? "#7dffb312" : "#ff2a5f0f";
              ctx.fillRect(x + 6, y + 6, pGrid - 12, pGrid - 12);
              ctx.strokeStyle = isInversion ? "#7dffb32e" : "#ff2a5f24";
              ctx.strokeRect(x + 6, y + 6, pGrid - 12, pGrid - 12);
            } else if (sh === 5) {
              ctx.fillStyle = "#00f0ff0d";
              ctx.fillRect(x + 12, y + 12, pGrid * 0.55, pGrid * 0.35);
            }
            const txtCol = isInversion
              ? (sh === 0 ? "#7dffb348" : "#56f8ff44")
              : (sh === 0 ? "#ff4a7538" : "#56d8ff34");
            const spr = this.getCodeSprite(errCodes[Math.abs(c + r * 3) % errCodes.length], txtCol);
            ctx.drawImage(spr, x + 12, y + 9);
          }
        }
      }

      const grid = 88;
      const startCol = Math.floor((this.cam.x - halfW) / grid) - 1;
      const endCol = startCol + Math.ceil(vw / grid) + 3;
      const startRow = Math.floor((this.cam.y - halfH) / grid) - 1;
      const endRow = startRow + Math.ceil(vh / grid) + 3;

      ctx.strokeStyle = isInversion ? "#00f0ff34" : this.stormTimer > 0 ? "#ff2a5f44" : "#ff2a5f26";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = startCol; c <= endCol; c++) {
        const x = cx + c * grid - this.cam.x;
        for (let r = startRow; r < endRow; r++) {
          const hash = Math.abs((c * 73856093) ^ (r * 19349663)) % 11;
          if (hash === 0 || hash === 4) continue;
          const y0 = cy + r * grid - this.cam.y;
          ctx.moveTo(x, y0);
          ctx.lineTo(x, y0 + grid);
        }
      }
      for (let r = startRow; r <= endRow; r++) {
        const y = cy + r * grid - this.cam.y;
        for (let c = startCol; c < endCol; c++) {
          const hash = Math.abs((c * 83492791) ^ (r * 2971215073)) % 11;
          if (hash === 1 || hash === 7) continue;
          const x0 = cx + c * grid - this.cam.x;
          ctx.moveTo(x0, y);
          ctx.lineTo(x0 + grid, y);
        }
      }
      ctx.stroke();

      for (let c = startCol; c <= endCol; c++) {
        for (let r = startRow; r <= endRow; r++) {
          const h2 = Math.abs((c * 19349663) ^ (r * 83492791)) % 23;
          if (h2 !== 0 && h2 !== 1) continue;
          const x = cx + c * grid - this.cam.x;
          const y = cy + r * grid - this.cam.y;
          ctx.fillStyle = isInversion
            ? (h2 === 0 ? "#7dffb34a" : "#00f0ff4a")
            : (h2 === 0 ? "#00f0ff3a" : "#ff2a5f40");
          ctx.fillRect(x - 2, y - 2, 4, 4);
        }
      }
    }

    drawSpeedLines(ctx, w, h, frame) {
      const nitro = frame.nitroTimer > 0;
      const rush = clamp((this.currentSpeed - 300) / 170, 0, 1) + (nitro ? 0.55 : 0);
      if (rush < 0.08) return;
      const p = this.player;
      const dirX = -Math.cos(p.angle);
      const dirY = -Math.sin(p.angle);
      const count = nitro ? 18 : 11;
      const alpha = clamp(rush * 0.24, 0, 0.34);
      ctx.save();
      ctx.strokeStyle = nitro ? "#ffd86b" : "#78f5ff";
      ctx.lineWidth = nitro ? 1.8 : 1.25;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const seed = i * 19.37;
        const phase = (this.time * (2.4 + (i % 4) * 0.55) + seed) % 1;
        const edgeAng = (i / count) * TAU + Math.sin(seed) * 0.3;
        const rad = Math.min(w, h) * (0.36 + (i % 3) * 0.12);
        const bx = w * 0.5 + Math.cos(edgeAng) * rad + dirX * (phase - 0.5) * 240;
        const by = h * 0.5 + Math.sin(edgeAng) * rad + dirY * (phase - 0.5) * 240;
        const len = 22 + rush * 38;
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + dirX * len, by + dirY * len);
      }
      ctx.stroke();
      ctx.restore();
    }

    drawGlitchFx(ctx, w, h, frame, power) {
      ctx.save();
      const bands = power > 0.6 ? 5 : 2;
      const tKey = Math.floor(frame.time * 28);
      for (let i = 0; i < bands; i++) {
        const hash = Math.abs(((tKey + i * 31) * 2654435761) | 0);
        const y = (hash % Math.max(1, Math.floor(h)));
        const bh = 2 + (hash % 5);
        const shift = ((hash % 17) - 8) * power * 1.4;
        ctx.globalAlpha = 0.14 * power;
        ctx.fillStyle = "#00f0ff";
        ctx.fillRect(shift, y, w, bh);
        ctx.fillStyle = "#ff2a5f";
        ctx.fillRect(-shift, y + 1, w, Math.max(1, bh - 1));
      }
      ctx.fillStyle = "#ff2a5f1c";
      const bandY = ((frame.time * 115) % (h + 60)) - 30;
      ctx.fillRect(0, bandY, w, 3);
      ctx.restore();
    }

    drawShards(ctx, shards, mainCol, time, reducedMotion) {
      for (let i = 0; i < shards.length; i++) {
        const sh = shards[i];
        const bob = reducedMotion ? 0 : Math.sin(time * 3.2 + sh.phase) * 2.8;
        const drift = reducedMotion ? 0 : Math.cos(time * 2.1 + sh.phase) * 1.8;
        const col = sh.cyan ? "#00f0ff" : mainCol;
        ctx.save();
        ctx.translate(sh.x + drift, sh.y + bob);
        ctx.rotate(sh.rot + (reducedMotion ? 0 : Math.sin(time * 1.5 + sh.phase) * 0.25));
        ctx.fillStyle = "#16071c";
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sh.sz, 0);
        ctx.lineTo(-sh.sz * 0.6, -sh.sz * 0.65);
        ctx.lineTo(-sh.sz * 0.35, sh.sz * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    /* ---------- Рендер длинной движущейся неоновой линии ---------- */
    drawLaserLine(ctx, o, ox, oy, frame, isInversion = false) {
      const g = o.geom;
      const col = isInversion ? "#7dffb3" : g.neon;
      const t = frame.time;
      const half = o.len * 0.5;
      const fade = o.targetFade ?? 1;
      const flicker = (frame.reducedMotion ? 1 : 0.86 + 0.14 * Math.sin(t * 22 + o.seed)) * fade;
      const relMove = Math.sin(o.moveDir - o.rot) >= 0 ? 1 : -1;

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(o.rot);
      ctx.globalAlpha = fade;

      const wakeDepth = 34;
      ctx.fillStyle = this.getWakeGradient(ctx, col, relMove);
      ctx.fillRect(-half, relMove > 0 ? -wakeDepth : 0, o.len, wakeDepth);

      if (!frame.reducedMotion) {
        ctx.strokeStyle = isInversion ? "#ff2a5f55" : "#00f0ff44";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-half, -2.5);
        ctx.lineTo(half, -2.5);
        ctx.stroke();
      }

      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-half, 0);
      ctx.lineTo(half, 0);
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.24 * flicker;
      ctx.lineWidth = 18;
      ctx.stroke();

      ctx.globalAlpha = 0.85 * flicker;
      ctx.lineWidth = 7;
      ctx.stroke();

      ctx.strokeStyle = "#fff4fa";
      ctx.globalAlpha = 0.96 * fade;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      if (!frame.reducedMotion) {
        ctx.strokeStyle = "#00f0ff";
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.78 * fade;
        for (let i = 0; i < g.glitches.length; i++) {
          const gl = g.glitches[i];
          const gx = gl.pos * o.len;
          const jitter = Math.sin(t * 32 + gl.phase) * 5.5;
          ctx.beginPath();
          ctx.moveTo(gx - gl.w * 0.5, 0);
          ctx.lineTo(gx, jitter);
          ctx.lineTo(gx + gl.w * 0.5, 0);
          ctx.stroke();
        }
        ctx.globalAlpha = fade;
      }

      for (let side = -1; side <= 1; side += 2) {
        const ex = side * half;
        ctx.fillStyle = "#1b0618";
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ex + side * 11, 0);
        ctx.lineTo(ex - side * 5, -9);
        ctx.lineTo(ex - side * 9, -3);
        ctx.lineTo(ex - side * 9, 4);
        ctx.lineTo(ex - side * 4, 9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(ex, 0, 3, 0, TAU);
        ctx.fill();
      }

      this.drawShards(ctx, g.shards, col, t, frame.reducedMotion);
      ctx.restore();
    }

    /* ---------- Рендер движущейся по кругу мельницы ---------- */
    drawWindmill(ctx, o, ox, oy, anchorX, anchorY, frame, isInversion = false) {
      const g = o.geom;
      const col = isInversion ? "#00f0ff" : g.neon;
      const t = frame.time;
      const flicker = frame.reducedMotion ? 1 : 0.88 + 0.12 * Math.sin(t * 16 + o.seed);

      ctx.save();
      ctx.strokeStyle = col + "33";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 8]);
      ctx.beginPath();
      ctx.arc(anchorX, anchorY, o.orbitR, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = col + "55";
      ctx.beginPath();
      ctx.arc(anchorX, anchorY, 3.2, 0, TAU);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(ox, oy);

      ctx.strokeStyle = col + "1c";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, o.bladeLen, 0, TAU);
      ctx.stroke();

      ctx.rotate(o.rot);

      const step = TAU / o.blades;
      for (let b = 0; b < o.blades; b++) {
        const notch = g.bladeNotches[b];
        const L = o.bladeLen;
        const bw = o.bladeW * 0.5;
        ctx.save();
        ctx.rotate(b * step);

        if (!frame.reducedMotion) {
          ctx.fillStyle = "#00f0ff22";
          ctx.beginPath();
          ctx.moveTo(o.hubR * 0.6, -bw * 0.8);
          ctx.lineTo(L, -2);
          ctx.lineTo(o.hubR * 0.6, bw * 0.8);
          ctx.closePath();
          ctx.fill();
        }

        const bPts = [
          [o.hubR * 0.72, -bw],
          [L * notch.t1, -bw * 0.88],
          [L * notch.t1 + 4, -bw * 0.88 + notch.chip],
          [L * notch.t1 + 10, -bw * 0.72],
          [L, -1.5],
          [L * 0.94, 3.5],
          [L * notch.t2 + 7, bw * 0.55],
          [L * notch.t2, bw * 0.55 - notch.chip * 0.8],
          [L * notch.t2 - 6, bw * 0.75],
          [o.hubR * 0.72, bw]
        ];

        tracePoly(ctx, bPts);
        ctx.fillStyle = this.getBladeGradient(ctx, col, isInversion, o.hubR, L);
        ctx.fill();

        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.34 * flicker;
        ctx.lineWidth = 5.5;
        ctx.stroke();
        ctx.globalAlpha = 0.98;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.strokeStyle = "#fff0f5cc";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(o.hubR * 0.85, 0);
        ctx.lineTo(L * 0.88, 0);
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(L - 1, 0, 2.2, 0, TAU);
        ctx.fill();

        ctx.restore();
      }

      ctx.fillStyle = isInversion ? "#05202a" : "#1a0616";
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        const rr = o.hubR * (k % 2 === 0 ? 1 : 0.86);
        const hx = Math.cos(a) * rr;
        const hy = Math.sin(a) * rr;
        if (k === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const hubR = o.hubR * 0.78;
      ctx.drawImage(this.getCoreGlowSprite(col), -hubR, -hubR, hubR * 2, hubR * 2);

      this.drawShards(ctx, g.shards, col, t, frame.reducedMotion);
      ctx.restore();
    }

    drawBrokenObstacle(ctx, o, ox, oy, frame, isInversion = false) {
      const g = o.geom;
      const t = frame.time;
      const flicker = frame.reducedMotion ? 1 : 0.88 + 0.12 * Math.sin(t * 14 + o.seed);
      const glitchJolt = !frame.reducedMotion && Math.sin(t * 9.3 + o.seed * 3) > 0.94 ? 2.5 : 0;

      ctx.save();
      ctx.translate(ox + glitchJolt, oy);
      ctx.rotate(o.rot);

      if (o.kind === "block") {
        const col = isInversion ? "#7dffb3" : g.neon;
        if (!frame.reducedMotion) {
          ctx.save();
          ctx.translate(3, -2);
          tracePoly(ctx, g.poly);
          ctx.fillStyle = "#00f0ff26";
          ctx.fill();
          ctx.restore();
        }

        tracePoly(ctx, g.poly);
        ctx.fillStyle = isInversion ? "#041a22" : "#140514";
        ctx.fill();
        const blockGlowR = Math.max(o.w, o.h) * 0.52;
        ctx.drawImage(this.getGlowSprite(col, "48", "14"), -blockGlowR, -blockGlowR, blockGlowR * 2, blockGlowR * 2);

        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let c = 0; c < g.cracks.length; c++) {
          const pts = g.cracks[c];
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.45 * flicker;
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.globalAlpha = 0.95 * flicker;
          ctx.strokeStyle = "#fff0f7";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        tracePoly(ctx, g.poly);
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.34 * flicker;
        ctx.lineWidth = 6.5;
        ctx.stroke();
        ctx.globalAlpha = 0.98;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.strokeStyle = "#ffffffaa";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(g.poly[0][0], g.poly[0][1]);
        ctx.lineTo(g.poly[1][0], g.poly[1][1]);
        ctx.lineTo(g.poly[2][0], g.poly[2][1]);
        ctx.stroke();

        this.drawShards(ctx, g.shards, col, t, frame.reducedMotion);
      } else if (o.kind === "spike") {
        const col = isInversion ? "#00f0ff" : g.neon;
        const breathe = frame.reducedMotion ? 0 : Math.sin(t * 5 + o.seed) * 1.4;
        const sep = g.sep + breathe;
        const dx = Math.cos(g.splitAngle) * sep;
        const dy = Math.sin(g.splitAngle) * sep;

        const coreR = o.r * 0.76;
        ctx.drawImage(this.getCoreGlowSprite(col), -coreR, -coreR, coreR * 2, coreR * 2);

        const halves = [
          { pts: g.halfA, ox: dx, oy: dy },
          { pts: g.halfB, ox: -dx, oy: -dy }
        ];
        for (let hIdx = 0; hIdx < 2; hIdx++) {
          const hItem = halves[hIdx];
          ctx.save();
          ctx.translate(hItem.ox, hItem.oy);
          tracePoly(ctx, hItem.pts);
          ctx.fillStyle = isInversion ? "#042029" : "#1d0514";
          ctx.fill();
          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.35 * flicker;
          ctx.lineWidth = 5.5;
          ctx.stroke();
          ctx.globalAlpha = 0.98;
          ctx.lineWidth = 2.1;
          ctx.stroke();

          ctx.strokeStyle = "#9ef9ffcc";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(hItem.pts[3][0], hItem.pts[3][1]);
          ctx.lineTo(hItem.pts[4][0], hItem.pts[4][1]);
          ctx.stroke();
          ctx.restore();
        }

        this.drawShards(ctx, g.shards, col, t, frame.reducedMotion);
      } else {
        const col = isInversion ? "#7dffb3" : g.neon;
        const halves = [g.leftPoly, g.rightPoly];

        ctx.save();
        const midX = g.breakX;
        const zig1 = frame.reducedMotion ? 3 : Math.sin(t * 36 + o.seed) * 6;
        const zig2 = frame.reducedMotion ? -3 : Math.cos(t * 44 + o.seed) * 6;
        ctx.beginPath();
        ctx.moveTo(g.lx1, 0);
        ctx.lineTo(midX - 3, zig1);
        ctx.lineTo(midX + 3, zig2);
        ctx.lineTo(g.rx0, 0);
        ctx.strokeStyle = "#00f0ff";
        ctx.globalAlpha = 0.48;
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();

        for (let hIdx = 0; hIdx < 2; hIdx++) {
          const pts = halves[hIdx];
          if (!frame.reducedMotion) {
            ctx.save();
            ctx.translate(2, -1.5);
            tracePoly(ctx, pts);
            ctx.fillStyle = "#ff2a5f33";
            ctx.fill();
            ctx.restore();
          }
          tracePoly(ctx, pts);
          ctx.fillStyle = isInversion ? "#052229" : "#220c08";
          ctx.fill();
          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.34 * flicker;
          ctx.lineWidth = 5.5;
          ctx.stroke();
          ctx.globalAlpha = 0.98;
          ctx.lineWidth = 2.1;
          ctx.stroke();
        }

        ctx.fillStyle = "#fff4d2";
        ctx.beginPath();
        ctx.arc(g.lx1, 0, 2.6, 0, TAU);
        ctx.arc(g.rx0, 0, 2.6, 0, TAU);
        ctx.fill();

        this.drawShards(ctx, g.shards, col, t, frame.reducedMotion);
      }

      ctx.restore();
    }

    /* ---------- 11. Уникальные 2D-силуэты всех 10 моделей гаража ---------- */
    drawGliderJets(ctx, offsets, startX, jetLen, exhaustCol, width = 3.6) {
      const spr = this.getJetSprite(exhaustCol);
      for (let j = 0; j < offsets.length; j++) {
        const jy = offsets[j];
        ctx.drawImage(spr, startX - jetLen, jy - width, jetLen, width * 2);
      }
    }

    drawGlider(ctx, px, py, frame, skin, crash) {
      const p = this.player;
      const model = skin.model || "classic";
      const nitro = frame.nitroTimer > 0;
      const mainCol = nitro ? "#ffd15b" : skin.light;
      const accentCol = nitro ? "#ff7854" : skin.accent;
      const exhaustCol = nitro ? "#fff3a4" : (skin.exhaust || "#ffb04c");
      const blink = frame.invulnTimer > 0 && !nitro ? 0.42 + 0.58 * Math.abs(Math.sin(frame.time * 24)) : 1;
      const alpha = (1 - crash) * blink;

      const bank = clamp(p.bank, -1, 1);
      const topW = 16.5 * (1 - bank * 0.16);
      const botW = 16.5 * (1 + bank * 0.16);
      const flicker = 0.85 + 0.22 * Math.sin(frame.time * 42) + 0.12 * Math.cos(frame.time * 67);
      const jetLen = (nitro ? 24 : 15) * flicker;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.angle);
      ctx.globalAlpha = alpha;
      ctx.lineJoin = "round";

      ctx.drawImage(this.getGlowSprite(mainCol, "44", "16"), -38, -38, 76, 76);

      const strokeNeon = () => {
        ctx.strokeStyle = mainCol;
        ctx.globalAlpha = alpha * 0.34;
        ctx.lineWidth = 5.5;
        ctx.stroke();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      };

      const drawWheel = (wx, wy, rx, ry) => {
        ctx.fillStyle = "#080c1a";
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(wx, wy, rx, ry, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = "#ffffffaa";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(wx - rx * 0.55, wy);
        ctx.lineTo(wx + rx * 0.55, wy);
        ctx.stroke();
      };

      if (model === "bike") {
        this.drawGliderJets(ctx, [0], -16, jetLen * 1.15, exhaustCol, 4.2);
        drawWheel(14, -bank * 1.2, 7.5, 3.4);
        drawWheel(-12, bank * 1.2, 8.2, 3.8);

        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.lineTo(7, -6.5 * (1 - bank * 0.12));
        ctx.lineTo(-14, -7.5 * (1 - bank * 0.12));
        ctx.lineTo(-18, 0);
        ctx.lineTo(-14, 7.5 * (1 + bank * 0.12));
        ctx.lineTo(7, 6.5 * (1 + bank * 0.12));
        ctx.closePath();
        ctx.fillStyle = "#101b3b";
        ctx.fill();
        strokeNeon();

        ctx.fillStyle = accentCol;
        ctx.beginPath();
        ctx.ellipse(1, 0, 8, 3.4, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(2.5, 0, 4.2, 1.6, 0, 0, TAU);
        ctx.fill();
      } else if (model === "sport") {
        this.drawGliderJets(ctx, [-5.5, 5.5], -16, jetLen * 0.95, exhaustCol, 3.0);
        drawWheel(10, -10.5, 5.2, 2.8);
        drawWheel(10, 10.5, 5.2, 2.8);
        drawWheel(-10, -11.2, 5.6, 3.0);
        drawWheel(-10, 11.2, 5.6, 3.0);

        ctx.beginPath();
        ctx.moveTo(22, -6);
        ctx.lineTo(22, 6);
        ctx.lineTo(13, 10.5);
        ctx.lineTo(-17, 11);
        ctx.lineTo(-17, -11);
        ctx.lineTo(13, -10.5);
        ctx.closePath();
        ctx.fillStyle = "#161133";
        ctx.fill();
        strokeNeon();

        ctx.fillStyle = accentCol;
        ctx.beginPath();
        ctx.moveTo(9, -6.5);
        ctx.lineTo(9, 6.5);
        ctx.lineTo(-3, 7.5);
        ctx.lineTo(-3, -7.5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#0b1228";
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.8;
        ctx.fillRect(-20, -13.5, 4, 27);
        ctx.strokeRect(-20, -13.5, 4, 27);
      } else if (model === "formula") {
        this.drawGliderJets(ctx, [0], -17, jetLen * 1.15, exhaustCol, 4.2);
        ctx.strokeStyle = "#9ef9ff88";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(11, -12); ctx.lineTo(11, 12);
        ctx.moveTo(-11, -13.5); ctx.lineTo(-11, 13.5);
        ctx.stroke();

        drawWheel(11, -12.5, 5.4, 3.1);
        drawWheel(11, 12.5, 5.4, 3.1);
        drawWheel(-11, -13.8, 6.4, 3.6);
        drawWheel(-11, 13.8, 6.4, 3.6);

        ctx.fillStyle = "#101c3d";
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.6;
        ctx.fillRect(18, -13, 4.2, 26);
        ctx.strokeRect(18, -13, 4.2, 26);

        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(14, -3.5);
        ctx.lineTo(4, -8.5);
        ctx.lineTo(-15, -8.5);
        ctx.lineTo(-17, 0);
        ctx.lineTo(-15, 8.5);
        ctx.lineTo(4, 8.5);
        ctx.lineTo(14, 3.5);
        ctx.closePath();
        ctx.fillStyle = "#0e2242";
        ctx.fill();
        strokeNeon();

        ctx.fillStyle = accentCol;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.5, 2.8, 0, 0, TAU);
        ctx.fill();

        ctx.fillStyle = "#101c3d";
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.8;
        ctx.fillRect(-20.5, -12, 4.5, 24);
        ctx.strokeRect(-20.5, -12, 4.5, 24);
      } else if (model === "monster") {
        this.drawGliderJets(ctx, [-5.5, 5.5], -16, jetLen * 0.95, exhaustCol, 3.4);
        drawWheel(10, -13.5, 6.8, 4.0);
        drawWheel(10, 13.5, 6.8, 4.0);
        drawWheel(-10, -13.5, 6.8, 4.0);
        drawWheel(-10, 13.5, 6.8, 4.0);

        ctx.beginPath();
        ctx.moveTo(20, -8);
        ctx.lineTo(20, 8);
        ctx.lineTo(14, 11);
        ctx.lineTo(-17, 11);
        ctx.lineTo(-17, -11);
        ctx.lineTo(14, -11);
        ctx.closePath();
        ctx.fillStyle = "#132218";
        ctx.fill();
        strokeNeon();

        ctx.fillStyle = accentCol;
        ctx.fillRect(3, -8.5, 2.6, 17);
        ctx.strokeStyle = "#ffffffcc";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-8, -7, 11, 14);
      } else if (model === "ufo") {
        this.drawGliderJets(ctx, [-7, 0, 7], -13, jetLen * 0.95, exhaustCol, 3.0);
        const rX = 18.5;
        const rY = 18.5 * (1 - Math.abs(bank) * 0.08);
        ctx.beginPath();
        ctx.ellipse(0, 0, rX, rY, 0, 0, TAU);
        ctx.fillStyle = "#102833";
        ctx.fill();
        strokeNeon();

        for (let i = 0; i < 6; i++) {
          const a = frame.time * 2.4 + (i / 6) * TAU;
          const bx = Math.cos(a) * (rX - 3.6);
          const by = Math.sin(a) * (rY - 3.6);
          ctx.fillStyle = i % 2 === 0 ? accentCol : "#ffffff";
          ctx.beginPath();
          ctx.arc(bx, by, 1.8, 0, TAU);
          ctx.fill();
        }

        ctx.fillStyle = accentCol + "66";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(1, 0, 7.6, 0, TAU);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(3, -2, 2.2, 0, TAU);
        ctx.fill();
      } else if (model === "catamaran") {
        this.drawGliderJets(ctx, [-topW * 0.62, botW * 0.62], -15, jetLen * 1.05, exhaustCol, 3.4);

        ctx.fillStyle = "#101b3a";
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.6;
        ctx.fillRect(-9, -topW * 0.65, 11, (topW + botW) * 0.65);
        ctx.strokeRect(-9, -topW * 0.65, 11, (topW + botW) * 0.65);

        const hulls = [
          { yOut: -topW * 0.92, yIn: -topW * 0.36 },
          { yOut: botW * 0.92, yIn: botW * 0.36 }
        ];
        for (let hIdx = 0; hIdx < 2; hIdx++) {
          const hItem = hulls[hIdx];
          const yMid = (hItem.yOut + hItem.yIn) * 0.5;
          ctx.beginPath();
          ctx.moveTo(23, yMid);
          ctx.lineTo(13, hItem.yOut);
          ctx.lineTo(-16, hItem.yOut);
          ctx.lineTo(-14, hItem.yIn);
          ctx.lineTo(14, hItem.yIn);
          ctx.closePath();
          ctx.fillStyle = "#0e1938";
          ctx.fill();
          strokeNeon();
        }

        ctx.fillStyle = accentCol;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(-2, 0, 9.5, 4.2, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
      } else if (model === "delta") {
        this.drawGliderJets(ctx, [-topW * 0.35, botW * 0.35], -13, jetLen, exhaustCol, 3.6);
        ctx.beginPath();
        ctx.moveTo(23, 0);
        ctx.lineTo(-14, -topW * 1.12);
        ctx.lineTo(-14, botW * 1.12);
        ctx.closePath();
        ctx.fillStyle = "#0c1430";
        ctx.fill();
        strokeNeon();

        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(21, 0);
        ctx.lineTo(-14, 0);
        ctx.stroke();

        ctx.fillStyle = accentCol;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
      } else if (model === "manta") {
        this.drawGliderJets(ctx, [-topW * 0.45, botW * 0.45], -12, jetLen, exhaustCol, 3.5);
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.quadraticCurveTo(8, -topW * 0.55, 4, -topW * 1.2);
        ctx.lineTo(-14, -topW * 0.92);
        ctx.lineTo(-9, 0);
        ctx.lineTo(-14, botW * 0.92);
        ctx.lineTo(4, botW * 1.2);
        ctx.quadraticCurveTo(8, botW * 0.55, 20, 0);
        ctx.closePath();
        ctx.fillStyle = "#132042";
        ctx.fill();
        strokeNeon();

        ctx.fillStyle = accentCol;
        ctx.beginPath();
        ctx.ellipse(2, 0, 7.5, 3.6, 0, 0, TAU);
        ctx.fill();
      } else if (model === "dart") {
        this.drawGliderJets(ctx, [0], -16, jetLen * 1.25, exhaustCol, 4.4);
        ctx.beginPath();
        ctx.moveTo(26, 0);
        ctx.lineTo(10, -4.5);
        ctx.lineTo(12, -8.5 * (1 - bank * 0.12));
        ctx.lineTo(5, -5.5);
        ctx.lineTo(-16, -topW * 0.78);
        ctx.lineTo(-13, 0);
        ctx.lineTo(-16, botW * 0.78);
        ctx.lineTo(5, 5.5);
        ctx.lineTo(12, 8.5 * (1 + bank * 0.12));
        ctx.lineTo(10, 4.5);
        ctx.closePath();
        ctx.fillStyle = "#0e1d26";
        ctx.fill();
        strokeNeon();

        ctx.fillStyle = accentCol;
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(0, -3.2);
        ctx.lineTo(-4, 0);
        ctx.lineTo(0, 3.2);
        ctx.closePath();
        ctx.fill();
      } else {
        this.drawGliderJets(ctx, [-topW * 0.34, botW * 0.34], -10, jetLen, exhaustCol, 3.6);

        if (!frame.reducedMotion) {
          ctx.fillStyle = "#ff2a5f42";
          ctx.beginPath();
          ctx.moveTo(22, -1.2);
          ctx.lineTo(-17, -topW - 1.2);
          ctx.lineTo(-10, -1.2);
          ctx.lineTo(-17, botW - 1.2);
          ctx.closePath();
          ctx.fill();
        }

        ctx.fillStyle = "#111a36";
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(6, -topW * 0.45);
        ctx.lineTo(-19, -topW * 1.06);
        ctx.lineTo(-15, -topW * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(6, botW * 0.45);
        ctx.lineTo(-19, botW * 1.06);
        ctx.lineTo(-15, botW * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const hullGrad = ctx.createLinearGradient(24, 0, -16, 0);
        hullGrad.addColorStop(0, "#21365e");
        hullGrad.addColorStop(0.45, "#0d1632");
        hullGrad.addColorStop(1, "#060918");

        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(-15.5, -topW);
        ctx.lineTo(-8.5, 0);
        ctx.lineTo(-15.5, botW);
        ctx.closePath();
        ctx.fillStyle = hullGrad;
        ctx.fill();

        ctx.fillStyle = "#ffffff1c";
        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(-15.5, -topW);
        ctx.lineTo(-8.5, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#00000038";
        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(-8.5, 0);
        ctx.lineTo(-15.5, botW);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(-15.5, -topW);
        ctx.lineTo(-8.5, 0);
        ctx.lineTo(-15.5, botW);
        ctx.closePath();
        strokeNeon();

        ctx.strokeStyle = "#ffffffcc";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(8, -topW * 0.4);
        ctx.lineTo(24, 0);
        ctx.lineTo(8, botW * 0.4);
        ctx.stroke();

        ctx.strokeStyle = mainCol;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-7, 0);
        ctx.lineTo(21, 0);
        ctx.stroke();

        ctx.fillStyle = accentCol;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-3, -5.8);
        ctx.lineTo(-6.5, 0);
        ctx.lineTo(-3, 5.8);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(7.2, 0);
        ctx.lineTo(-1.8, -2.6);
        ctx.lineTo(-4.2, 0);
        ctx.lineTo(-1.8, 2.6);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(-15.5, -topW, 2.1, 0, TAU);
        ctx.arc(-15.5, botW, 2.1, 0, TAU);
        ctx.fill();
      }

      if (frame.shield) {
        const sr = 29 + Math.sin(frame.time * 7) * 1.5;
        ctx.strokeStyle = "#42f5ff";
        ctx.fillStyle = "#42f5ff1a";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(2, 0, sr, 0, TAU);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = "#ffffffaa";
        ctx.lineWidth = 1.4;
        const a0 = frame.time * 3;
        ctx.beginPath();
        ctx.arc(2, 0, sr + 3, a0, a0 + 1.1);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(2, 0, sr + 3, a0 + Math.PI, a0 + Math.PI + 1.1);
        ctx.stroke();
      }

      ctx.restore();
    }

    drawJoystickOverlay(ctx, w, h, frame) {
      const ins = frame.safeInsets || { bottom: 0, left: 0 };
      const jx = this.joy.active ? this.joy.ox : Math.max(76, ins.left + 74);
      const jy = this.joy.active ? this.joy.oy : h - Math.max(88, ins.bottom + 84);
      const kx = this.joy.active ? this.joy.x : jx;
      const ky = this.joy.active ? this.joy.y : jy;
      ctx.save();
      ctx.globalAlpha = this.joy.active ? 0.8 : 0.3;
      ctx.strokeStyle = "#78f5ff";
      ctx.fillStyle = "#0c143066";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(jx, jy, this.joy.maxR, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#78f5ff";
      ctx.beginPath();
      ctx.arc(kx, ky, 21, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    drawSteerOverlay(ctx, w, h, frame) {
      const ins = frame.safeInsets || { bottom: 0, left: 0, right: 0 };
      const dir = this.steerDir;
      const hintAlpha = this.time < 4.0 ? clamp((4.0 - this.time) / 1.2, 0, 1) * 0.65 : 0;

      if (dir < -0.1) {
        const g = ctx.createLinearGradient(0, 0, w * 0.18, 0);
        g.addColorStop(0, "#78f5ff30");
        g.addColorStop(1, "#78f5ff00");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w * 0.18, h);
      } else if (dir > 0.1) {
        const g = ctx.createLinearGradient(w, 0, w * 0.82, 0);
        g.addColorStop(0, "#78f5ff30");
        g.addColorStop(1, "#78f5ff00");
        ctx.fillStyle = g;
        ctx.fillRect(w * 0.82, 0, w * 0.18, h);
      }

      for (let i = 0; i < this.tapRipples.length; i++) {
        const rp = this.tapRipples[i];
        const t = rp.age / 0.38;
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.55;
        ctx.strokeStyle = "#78f5ff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 12 + t * 36, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      const cy = h - Math.max(48, ins.bottom + 38);
      const padX = Math.max(30, ins.left + 28);
      const padR = w - Math.max(30, ins.right + 28);

      ctx.save();
      ctx.font = "700 13px system-ui, sans-serif";
      ctx.textBaseline = "middle";

      const leftOn = dir < -0.1;
      ctx.globalAlpha = leftOn ? 0.92 : Math.max(0.24, hintAlpha);
      ctx.fillStyle = leftOn ? "#78f5ff" : "#cfeaff";
      ctx.textAlign = "left";
      ctx.fillText(hintAlpha > 0.05 ? "◀ ЖМИ СЛЕВА" : "◀", padX, cy);

      const rightOn = dir > 0.1;
      ctx.globalAlpha = rightOn ? 0.92 : Math.max(0.24, hintAlpha);
      ctx.fillStyle = rightOn ? "#78f5ff" : "#cfeaff";
      ctx.textAlign = "right";
      ctx.fillText(hintAlpha > 0.05 ? "ЖМИ СПРАВА ▶" : "▶", padR, cy);
      ctx.restore();
    }

    drawHud(ctx, w, h, frame) {
      const ins = frame.safeInsets || { top: 0, left: 0, right: 0 };
      const pad = Math.max(12, Math.min(w, h) * 0.034);
      const padTop = Math.max(6, Math.round(pad * 0.4)) + ins.top;
      const padLeft = pad + ins.left;
      const padRight = pad + ins.right;
      const fs = clamp(Math.round(Math.min(w, h) * 0.048), 18, 34);
      const subFs = Math.round(fs * 0.61);

      ctx.save();
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#e8f6ff";
      ctx.font = `700 ${fs}px system-ui, sans-serif`;
      ctx.fillText(String(frame.score), padLeft, padTop);

      ctx.font = `600 ${subFs}px system-ui, sans-serif`;
      ctx.fillStyle = "#ffdf78";
      ctx.fillText(`● ${frame.coins}`, padLeft, padTop + fs * 1.1);

      let leftY = padTop + fs * 1.85;
      if (frame.shield) {
        ctx.fillStyle = "#42f5ff";
        ctx.fillText(frame.infiniteShield ? "🛡 Щит ∞" : "🛡 Щит", padLeft, leftY);
        leftY += subFs * 1.3;
      }
      if (frame.magnetTimer > 0) {
        ctx.fillStyle = "#ff5fd2";
        ctx.fillText(`🧲 ${Math.ceil(frame.magnetTimer)}с`, padLeft, leftY);
        leftY += subFs * 1.3;
      }
      if (frame.nitroTimer > 0) {
        ctx.fillStyle = "#ffd15b";
        ctx.fillText(`⚡ ${Math.ceil(frame.nitroTimer)}с`, padLeft, leftY);
      }

      if (this.overflowEvent && frame.state !== "over") {
        const ev = this.overflowEvent;
        const evFrac = clamp(ev.timer / ev.maxTimer, 0, 1);
        const bannerW = Math.min(w * 0.44, 196);
        const bannerH = 34;
        const bx = w * 0.5 - bannerW * 0.5;
        const by = padTop + 48;

        ctx.fillStyle = "#0b1229cc";
        ctx.strokeStyle = ev.color;
        ctx.lineWidth = 1.4;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.textAlign = "center";
        ctx.fillStyle = ev.color;
        ctx.font = `800 ${Math.max(11, Math.round(subFs * 0.85))}px system-ui, sans-serif`;
        ctx.fillText(`${ev.title} · ${ev.sub}`, w * 0.5, by + 5);

        ctx.fillStyle = "#27334e";
        ctx.fillRect(bx + 8, by + bannerH - 8, bannerW - 16, 4);
        ctx.fillStyle = ev.color;
        ctx.fillRect(bx + 8, by + bannerH - 8, (bannerW - 16) * evFrac, 4);
      }

      ctx.textAlign = "right";
      ctx.font = `600 ${subFs}px system-ui, sans-serif`;
      ctx.fillStyle = "#e8f6ff";
      ctx.fillText(`Рекорд ${frame.best}`, w - padRight, padTop);
      const barW = Math.min(w * 0.24, 118);
      if (this.portalMode) {
        const remPx = Math.max(0, this.player.y - this.finishY);
        const remM = Math.ceil(remPx / 20);
        const prog = clamp(1 - remPx / Math.max(1, this.corridorLength), 0, 1);
        ctx.fillStyle = "#ffd86b";
        ctx.fillText(`🌀 ПОРТАЛ ERROR · ${remM} м`, w - padRight, padTop + fs * 0.85);
        let rightY = padTop + fs * 1.55;
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - barW, rightY, barW, 5);
        ctx.fillStyle = "#ffd86b";
        ctx.fillRect(w - padRight - barW, rightY, barW * prog, 5);
        rightY += 12;
        const chaserGap = Math.max(0, Math.round((this.chaserY - this.player.y) / 20));
        if (chaserGap <= 11) {
          ctx.fillStyle = "#ff2a5f";
          ctx.font = `800 ${Math.round(subFs * 0.92)}px system-ui, sans-serif`;
          ctx.fillText(`⚠ СТЕНА СЗАДИ · ${chaserGap} м`, w - padRight, rightY + 2);
        }
        ctx.restore();
        return;
      }
      ctx.fillStyle = "#ff2a5f";
      let rightY = padTop + fs * 1.55;
      if (this.goalTargets > 0) {
        const shownCp = Math.min(this.checkpoints, this.goalTargets);
        ctx.fillText(`ERROR · Цели: ${shownCp} / ${this.goalTargets}`, w - padRight, padTop + fs * 0.85);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - barW, rightY, barW, 5);
        ctx.fillStyle = "#ff2a5f";
        ctx.fillRect(w - padRight - barW, rightY, barW * clamp(this.checkpoints / this.goalTargets, 0, 1), 5);
        rightY += 12;
      } else {
        ctx.fillText(`ERROR · Цели: ${this.checkpoints}`, w - padRight, padTop + fs * 0.85);
      }

      if (frame.best > 0 && frame.state !== "over") {
        const rFrac = clamp(frame.score / frame.best, 0, 1);
        const beaten = frame.score >= frame.best;
        const nearRec = rFrac >= 0.75;
        ctx.fillStyle = beaten || nearRec ? "#ffd86b" : "#9ef9ff";
        ctx.font = `700 ${Math.round(subFs * 0.92)}px system-ui, sans-serif`;
        ctx.fillText(beaten ? "★ НОВЫЙ РЕКОРД!" : `До рекорда ${frame.best - frame.score}`, w - padRight, rightY);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.1, barW, 4);
        ctx.fillStyle = beaten || nearRec ? "#ffd86b" : "#78f5ff";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.1, barW * rFrac, 4);
        rightY += subFs * 1.78;
      }

      if (this.syncTimer > 0) {
        const sFrac = clamp(this.syncTimer / this.syncMaxTime, 0, 1);
        const sCol = sFrac < 0.25 ? "#ff2a5f" : sFrac < 0.5 ? "#ff9f43" : "#00f0ff";
        ctx.fillStyle = sCol;
        ctx.font = `700 ${Math.round(subFs * 0.96)}px system-ui, sans-serif`;
        ctx.fillText(`СИНХР. ${this.syncTimer.toFixed(1)}с`, w - padRight, rightY);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW, 4);
        ctx.fillStyle = sCol;
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW * sFrac, 4);
        rightY += subFs * 1.85;
      } else if (this.stormTimer > 0) {
        const stFrac = clamp(this.stormTimer / 6.5, 0, 1);
        ctx.fillStyle = "#ff2a5f";
        ctx.font = `800 ${Math.round(subFs * 0.96)}px system-ui, sans-serif`;
        ctx.fillText(`⚠ ШТОРМ ${this.stormTimer.toFixed(1)}с`, w - padRight, rightY);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW, 4);
        ctx.fillStyle = "#ff2a5f";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW * stFrac, 4);
        rightY += subFs * 1.85;
      }

      if (this.comboTimer > 0 && this.comboMult > 1) {
        const frac = clamp(this.comboTimer / this.comboMaxTime, 0, 1);
        const col = this.comboMult >= 4 ? "#ffd15b" : "#ff9f43";
        ctx.fillStyle = col;
        ctx.font = `800 ${Math.round(subFs * 1.08)}px system-ui, sans-serif`;
        ctx.fillText(`КОМБО ×${this.comboMult}`, w - padRight, rightY);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW, 4);
        ctx.fillStyle = col;
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW * frac, 4);
      }
      ctx.restore();
    }
  }

  window.NG_ERROR_MODE = { ErrorMode };
})();

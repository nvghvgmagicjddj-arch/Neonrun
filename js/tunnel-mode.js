(() => {
  const TAU = Math.PI * 2;
  const SIDES = 12;
  const BASE_RADIUS = 4.2;
  const NEAR_Z = 1.2;
  const FAR_Z = 84;
  const PLAYER_Z = 7.2;
  const PLAYER_R = 0.42;
  const LAYER_DEPTH = 500;

  const DEPTH_LAYERS = [
    {
      name: "Неоновый спуск",
      ringRhythm: [1, 0.38, 0.28, 0.38],
      bg: "#040312",
      wallA: "#0c122d",
      wallB: "#150e38",
      ring: "#00f0ff",
      accent: "#ff4ad7",
      rib: "#5278c7",
      core: "#78f5ff",
      streak: "#9de9ff",
      fog: "#0b1030",
      glitch: 0,
      reactor: false
    },
    {
      name: "Энерго-реактор",
      ringRhythm: [1, 1, 0.16, 0.12, 0.17, 0.22],
      bg: "#140409",
      wallA: "#260b12",
      wallB: "#1c0815",
      ring: "#ff9f43",
      accent: "#ff2a5f",
      rib: "#d95b43",
      core: "#ffd15b",
      streak: "#ffcf7a",
      fog: "#2c0912",
      glitch: 0,
      reactor: true
    },
    {
      name: "Крио-шахта",
      ringRhythm: [1, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3],
      bg: "#030d18",
      wallA: "#091d33",
      wallB: "#0e2945",
      ring: "#78f5ff",
      accent: "#dff6ff",
      rib: "#6db8f0",
      core: "#e8fbff",
      streak: "#d8f4ff",
      fog: "#0a223b",
      glitch: 0,
      reactor: false
    },
    {
      name: "Глитч-ядро",
      ringRhythm: [1, 0.16, 0.78, 0.24, 0.43],
      bg: "#0a0216",
      wallA: "#18072c",
      wallB: "#0c162b",
      ring: "#c04aff",
      accent: "#68ffc3",
      rib: "#ff4ad7",
      core: "#ff2a5f",
      streak: "#e09eff",
      fog: "#1d0733",
      glitch: 1,
      reactor: false
    }
  ];

  DEPTH_LAYERS.forEach((layer, idx) => { layer.idx = idx; });
  const byDepth = (a, b) => b.z - a.z;

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const smoothstep = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  };

  function bakeRing(color, accent) {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 192;
    const g = sprite.getContext("2d");
    g.beginPath();
    for (let side = 0; side < SIDES; side++) {
      const angle = side * TAU / SIDES;
      const x = 96 + Math.cos(angle) * 88;
      const y = 96 + Math.sin(angle) * 88;
      if (side === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.lineJoin = "round";
    g.strokeStyle = color + (accent ? "65" : "46");
    g.lineWidth = accent ? 11 : 8;
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = accent ? 3.2 : 2;
    g.stroke();
    return sprite;
  }

  function pointToSegmentDist(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
    return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
  }

  /* ==================== Режим «Туннель 360°» (прокачанное падение: камера, 3D-графика, шлюзы и лазеры) ==================== */
  class TunnelMode {
    constructor(container) {
      this.container = container;
      this.active = false;
      this.keys = { left: false, right: false, up: false, down: false };
      this.drag = { active: false, id: null, lastX: 0, lastY: 0, dx: 0, dy: 0 };
      this.lastViewport = { w: 600, h: 600 };

      this.onPointerDown = this.onPointerDown.bind(this);
      this.onPointerMove = this.onPointerMove.bind(this);
      this.onPointerUp = this.onPointerUp.bind(this);
      this.onKeyDown = this.onKeyDown.bind(this);
      this.onKeyUp = this.onKeyUp.bind(this);

      if (container) {
        container.addEventListener("pointerdown", this.onPointerDown);
      }
      window.addEventListener("pointermove", this.onPointerMove);
      window.addEventListener("pointerup", this.onPointerUp);
      window.addEventListener("pointercancel", this.onPointerUp);
      window.addEventListener("keydown", this.onKeyDown);
      window.addEventListener("keyup", this.onKeyUp);

      const shared = window.NG?.createSharedSprites ? window.NG.createSharedSprites() : null;
      this.coinSprite = shared ? shared.coin : null;
      this.powerupSprites = shared ? shared.powerups : null;

      this.streaks = Array.from({ length: 28 }, (_, i) => ({
        angle: (i / 28) * TAU + (i % 3) * 0.09,
        radialFrac: 0.72 + (i % 5) * 0.062,
        offset: (i * 3.7) % 36
      }));

      this.edgeLines = Array.from({ length: 18 }, (_, i) => ({
        angle: (i / 18) * TAU + (i % 2) * 0.14,
        phase: (i * 0.37) % 1,
        len: 0.14 + (i % 4) * 0.045
      }));

      // Предвыделенные буферы и кэш спрайтов градиентов (zero-alloc в цикле рендера)
      this._maxRings = 24;
      this._ringX = new Float32Array(this._maxRings * SIDES);
      this._ringY = new Float32Array(this._maxRings * SIDES);
      this._ringZ = new Float32Array(this._maxRings);
      this._ringIdx = new Int32Array(this._maxRings);
      this._ringR = new Float32Array(this._maxRings);
      this._cosS = new Float32Array(SIDES);
      this._sinS = new Float32Array(SIDES);
      this._farItems = [];
      this._nearItems = [];
      this._itemPool = [];
      this._coreSprites = new Map();
      this._fogSprites = new Map();
      this._pillarSprites = new Map();
      this._ringSprites = DEPTH_LAYERS.map(pal => [bakeRing(pal.ring, false), bakeRing(pal.reactor ? pal.core : pal.accent, true)]);
      for (const pal of DEPTH_LAYERS) {
        this.getCoreSprite(pal.core, pal.accent, pal.fog, pal.bg);
        this.getFogSprite(pal.fog);
      }

      this.reset();
    }

    setActive(flag) {
      this.active = Boolean(flag);
      if (!this.active) this.releaseInput();
    }

    releaseInput() {
      this.drag.active = false;
      this.drag.id = null;
      this.drag.dx = 0;
      this.drag.dy = 0;
      this.keys.left = false;
      this.keys.right = false;
      this.keys.up = false;
      this.keys.down = false;
    }

    onPointerDown(e) {
      if (!this.active) return;
      if (e.target.closest?.("button, #menu, #overlay")) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (this.drag.active) return;
      this.drag.active = true;
      this.drag.id = e.pointerId;
      this.drag.lastX = e.clientX;
      this.drag.lastY = e.clientY;
      this.drag.dx = 0;
      this.drag.dy = 0;
    }

    onPointerMove(e) {
      if (!this.active || !this.drag.active || e.pointerId !== this.drag.id) return;
      this.drag.dx += e.clientX - this.drag.lastX;
      this.drag.dy += e.clientY - this.drag.lastY;
      this.drag.lastX = e.clientX;
      this.drag.lastY = e.clientY;
    }

    onPointerUp(e) {
      if (!this.drag.active || e.pointerId !== this.drag.id) return;
      this.drag.active = false;
      this.drag.id = null;
      this.drag.dx = 0;
      this.drag.dy = 0;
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

    getKeyInput() {
      let ix = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
      let iy = (this.keys.down ? 1 : 0) - (this.keys.up ? 1 : 0);
      if (ix === 0 && iy === 0 && navigator.getGamepads) {
        const pads = navigator.getGamepads();
        for (let i = 0; i < pads.length; i++) {
          const pad = pads[i];
          if (pad && pad.connected) {
            const ax = pad.axes[0] || 0;
            const ay = pad.axes[1] || 0;
            if (Math.hypot(ax, ay) > 0.18) {
              ix = ax;
              iy = ay;
              break;
            }
            const dl = pad.buttons[14]?.pressed ? -1 : 0;
            const dr = pad.buttons[15]?.pressed ? 1 : 0;
            const du = pad.buttons[12]?.pressed ? -1 : 0;
            const dd = pad.buttons[13]?.pressed ? 1 : 0;
            if (dl || dr || du || dd) {
              ix = dl + dr;
              iy = du + dd;
              break;
            }
          }
        }
      }
      const len = Math.hypot(ix, iy);
      if (len > 1) {
        ix /= len;
        iy /= len;
      }
      return { ix, iy };
    }

    reset({ perk = "classic", portalMode = false, portalLength = 0, goal = 0 } = {}) {
      this.perk = perk || "classic";
      this.portalMode = Boolean(portalMode);
      this.portalLength = portalMode ? Math.max(200, Number(portalLength) || 420) : 0;
      this.goal = !portalMode && goal > 0 ? Number(goal) : 0;
      this.time = 0;
      this.distance = 0;
      this.speed = 15;
      this.curveSeed = Math.random() * TAU;
      this.layerIndex = 0;
      this.player = {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        bank: 0,
        pitch: 0
      };
      this.cam = { x: 0, y: 0, twist: 0, curvX: 0, curvY: 0, roll: 0 };
      this.fx = { shake: 0, pulseFlash: 0, pulseColor: "#78f5ff", fovKick: 0 };
      this.items = [];
      this.particles = [];
      this.popups = [];
      this.trail = [];
      this.nextWaveD = 30;
      this.waveIndex = 0;
      this.lastPowerupWave = 0;
      this.lastSafe = { x: 0, y: 0 };
      this.sparkTimer = 0;
      this.releaseInput();
    }

    resetMenuDemo() {
      this.reset({ perk: "classic", portalMode: false, goal: 0 });
      this.speed = 16;
      while (this.nextWaveD < FAR_Z) this.spawnWave(this.speed);
    }

    updateMenuDemo(dt) {
      this.time += dt;
      this.speed = 16.5;
      this.distance += this.speed * dt;
      while (this.nextWaveD < this.distance + FAR_Z) this.spawnWave(this.speed);

      const t = this.time;
      this.cam.x = Math.sin(t * 0.52) * 0.65;
      this.cam.y = Math.cos(t * 0.41) * 0.5;
      this.cam.twist += dt * 0.12;
      this.cam.roll = Math.sin(t * 0.45) * 0.08;
      this.cam.curvX = Math.sin(this.distance * 0.0085 + this.curveSeed) * 0.0034;
      this.cam.curvY = Math.cos(this.distance * 0.0072 + this.curveSeed * 1.3) * 0.0026;

      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;
        if (it.rotSpeed) it.rot += it.rotSpeed * dt;
        if (it.type === "mover") {
          it.phase += it.freq * dt;
          const off = Math.sin(it.phase) * it.amp;
          it.x = it.cx + Math.cos(it.axis) * off;
          it.y = it.cy + Math.sin(it.axis) * off;
        }
      }
      const minD = this.distance - 6;
      let wIdx = 0;
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (!it.taken && it.d > minD) this.items[wIdx++] = it;
      }
      this.items.length = wIdx;
    }

    renderMenuDemo(ctx, w, h, frame) {
      this.lastViewport.w = w;
      this.lastViewport.h = h;
      const pal = this.getDepthPalette(this.distance);
      ctx.setTransform(ctx.canvas.width / Math.max(1, w), 0, 0, ctx.canvas.height / Math.max(1, h), 0, 0);
      ctx.save();
      const cx = w * 0.5;
      const cy = h * 0.5;
      if (!frame.reducedMotion && Math.abs(this.cam.roll) > 0.001) {
        ctx.translate(cx, cy);
        ctx.rotate(this.cam.roll);
        ctx.translate(-cx, -cy);
      }
      const focal = Math.min(w, h) * 0.74;

      ctx.fillStyle = pal.bg;
      ctx.fillRect(-w * 0.15, -h * 0.15, w * 1.3, h * 1.3);
      const vp = this.project(0, 0, FAR_Z, cx, cy, focal);
      const coreR = Math.min(w, h) * 0.55;
      const source = DEPTH_LAYERS[pal.idx];
      ctx.drawImage(this.getCoreSprite(source.core, source.accent, source.fog, source.bg), vp.x - coreR, vp.y - coreR, coreR * 2, coreR * 2);

      this.drawTunnelShell(ctx, cx, cy, focal, frame, 0, pal);
      if (!frame.reducedMotion) this.drawFallStreaks(ctx, cx, cy, focal, frame, pal);

      const offset = PLAYER_Z - this.distance;
      const farItems = this._farItems;
      const pool = this._itemPool;
      farItems.length = 0;
      let poolIdx = 0;
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;
        const z = offset + it.d;
        if (z <= NEAR_Z || z >= FAR_Z) continue;
        let rec = pool[poolIdx];
        if (!rec) { rec = { it: null, z: 0, danger: false, isObst: false }; pool[poolIdx] = rec; }
        poolIdx++;
        rec.it = it; rec.z = z; rec.danger = false; rec.isObst = false;
        farItems.push(rec);
      }
      farItems.sort(byDepth);
      for (let i = 0; i < farItems.length; i++) {
        this.drawItem(ctx, farItems[i].it, farItems[i].z, cx, cy, focal, frame, false);
      }
      ctx.restore();
    }

    revive(grace = 2.0) {
      this.items = this.items.filter(
        (it) => it.type === "coin" || it.type === "shield" || it.type === "magnet" || it.type === "nitro" || it.d > this.distance + 30
      );
      this.nextWaveD = Math.max(this.nextWaveD, this.distance + 32);
      this.player.x = 0;
      this.player.y = 0;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.bank = 0;
      this.player.pitch = 0;
      this.cam.roll = 0;
      this.fx.shake = 0;
      this.fx.pulseFlash = 0;
      this.lastSafe = { x: 0, y: 0 };
      this.trail.length = 0;
      this.releaseInput();
      this.addPopup("Второй шанс!", "#ffd15b", 0, -0.4);
      return grace;
    }

    /* ---------- Геометрия изогнутой и сужающейся шахты + слои глубины ---------- */
    getRadiusAt(d) {
      if (d <= 110) return BASE_RADIUS;
      const wave = Math.sin(d * 0.015 + this.curveSeed * 0.7) * 0.5 + 0.5;
      const narrow = smoothstep((wave - 0.62) / 0.38);
      return BASE_RADIUS - narrow * 0.92;
    }

    getCurveOffset(z) {
      const dz = z - PLAYER_Z;
      const factor = dz >= 0 ? dz * dz : -dz * dz * 0.35;
      return {
        x: this.cam.curvX * factor,
        y: this.cam.curvY * factor
      };
    }

    getDepthPalette(d = this.distance) {
      const mix = window.NG_MODELS?.mixHex;
      const pos = Math.max(0, d) / LAYER_DEPTH;
      const idx = Math.floor(pos) % DEPTH_LAYERS.length;
      const nextIdx = (idx + 1) % DEPTH_LAYERS.length;
      const rem = pos - Math.floor(pos);
      const t = rem > 0.86 ? smoothstep((rem - 0.86) / 0.14) : 0;
      const A = DEPTH_LAYERS[idx];
      const B = DEPTH_LAYERS[nextIdx];
      if (!mix || t <= 0.001) return A;
      return {
        idx,
        name: t > 0.5 ? B.name : A.name,
        bg: mix(A.bg, B.bg, t),
        wallA: mix(A.wallA, B.wallA, t),
        wallB: mix(A.wallB, B.wallB, t),
        ring: mix(A.ring, B.ring, t),
        accent: mix(A.accent, B.accent, t),
        rib: mix(A.rib, B.rib, t),
        core: mix(A.core, B.core, t),
        streak: mix(A.streak, B.streak, t),
        fog: mix(A.fog, B.fog, t),
        glitch: A.glitch + (B.glitch - A.glitch) * t,
        reactor: t > 0.5 ? B.reactor : A.reactor
      };
    }

    addPopup(text, color = "#78f5ff", wx = null, wy = null) {
      if (this.popups.length >= 8) this.popups.shift();
      this.popups.push({
        text,
        color,
        x: wx === null ? this.player.x : wx,
        y: wy === null ? this.player.y - 0.5 : wy,
        age: 0
      });
    }

    spawnBurst(wx, wy, d, color, count = 12) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + Math.random() * 0.4;
        const spd = 1.6 + Math.random() * 4.4;
        this.particles.push({
          x: wx,
          y: wy,
          d,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          vd: (Math.random() - 0.35) * 6,
          life: 0.4 + Math.random() * 0.25,
          age: 0,
          size: 2.4 + Math.random() * 3.4,
          color
        });
      }
    }

    /* ---------- Точный зазор между глайдером и препятствием (коллизии + индикатор курса) ---------- */
    getGateHalfGap(it) {
      const distAhead = it.d - this.distance;
      // Створки плавно смыкаются по мере приближения, но оставляют проходимую щель
      const progress = smoothstep(1 - distAhead / 52);
      return it.openHalf - (it.openHalf - it.minHalf) * progress;
    }

    itemGapForPlayer(it, px, py) {
      if (it.type === "pillar" || it.type === "mover") {
        return Math.hypot(px - it.x, py - it.y) - (PLAYER_R + it.r * 0.9);
      }
      if (it.type === "beam") {
        return pointToSegmentDist(px, py, it.ax, it.ay, it.bx, it.by) - (PLAYER_R + it.thick);
      }
      if (it.type === "aperture") {
        return (it.hr - PLAYER_R * 0.85) - Math.hypot(px - it.hx, py - it.hy);
      }
      if (it.type === "gate") {
        // Проекция позиции игрока на нормаль створок шлюза
        const proj = px * it.nx + py * it.ny - it.centerOffset;
        const halfGap = this.getGateHalfGap(it);
        return (halfGap - PLAYER_R * 0.85) - Math.abs(proj);
      }
      if (it.type === "lasergrid") {
        // Лазеры смертельны после телеграфа (за ~26 м до игрока)
        const active = (it.d - this.distance) <= 28;
        if (!active) return 999;
        let minG = 999;
        for (let k = 0; k < it.lines.length; k++) {
          const ln = it.lines[k];
          const g = pointToSegmentDist(px, py, ln.ax, ln.ay, ln.bx, ln.by) - (PLAYER_R + it.thick);
          if (g < minG) minG = g;
        }
        return minG;
      }
      if (it.type === "turbine") {
        const R = it.radius || this.getRadiusAt(it.d);
        let gap = Math.hypot(px, py) - (PLAYER_R + it.hubR * 0.9);
        const step = TAU / it.blades;
        for (let b = 0; b < it.blades; b++) {
          const a = it.rot + b * step;
          const bx = Math.cos(a) * R;
          const by = Math.sin(a) * R;
          const bg = pointToSegmentDist(px, py, 0, 0, bx, by) - (PLAYER_R + it.thick);
          if (bg < gap) gap = bg;
        }
        return gap;
      }
      return 999;
    }

    /* ---------- Генератор препятствий (включая шлюзы и лазерную сетку) ---------- */
    pickNextSafePoint(d) {
      const prev = this.lastSafe;
      const playR = this.getRadiusAt(d) - 0.54;
      const maxR = Math.max(0.8, playR - 0.58);
      for (let attempt = 0; attempt < 16; attempt++) {
        const ang = Math.random() * TAU;
        const dist = 0.75 + Math.random() * 2.2;
        const nx = prev.x + Math.cos(ang) * dist;
        const ny = prev.y + Math.sin(ang) * dist;
        if (Math.hypot(nx, ny) <= maxR) {
          return { x: nx, y: ny };
        }
      }
      const plen = Math.hypot(prev.x, prev.y);
      if (plen > maxR && plen > 1e-4) {
        return { x: (prev.x / plen) * maxR * 0.6, y: (prev.y / plen) * maxR * 0.6 };
      }
      return { x: prev.x * 0.4, y: prev.y * 0.4 };
    }

    spawnWave(speed) {
      const d = this.nextWaveD;
      const maxGoal = this.portalMode ? this.portalLength : this.goal;
      if (maxGoal > 0 && d > maxGoal - 38) {
        this.nextWaveD = maxGoal + 100;
        return;
      }
      const firstItem = this.items.length;
      this.waveIndex++;
      const R = this.getRadiusAt(d);
      const playR = R - 0.52;
      const narrowFrac = clamp((BASE_RADIUS - R) / 0.92, 0, 1);
      const pal = this.getDepthPalette(d);
      const diff = Math.min(1, this.waveIndex / 30);
      const minGap = Math.max(15.5, speed * 0.9);
      const prevSafe = this.lastSafe;
      const safe = this.pickNextSafePoint(d);
      const safeClear = Math.max(1.06, 1.24 - diff * 0.14 - narrowFrac * 0.08);
      const roll = Math.random();
      let nextStep = minGap;

      const turbineBoost = pal.reactor ? 0.08 : 0;

      if (this.waveIndex === 1 || roll < 0.25) {
        // 1. Поле объёмных 3D-блоков
        const maxCnt = narrowFrac > 0.4 ? 7 : 10;
        const targetCount = this.waveIndex === 1 ? 5 : Math.min(maxCnt, 5 + Math.floor(diff * 4));
        const placed = [];
        let guard = 0;
        while (placed.length < targetCount && guard < 90) {
          guard++;
          const r = Math.sqrt(Math.random()) * (R - 0.52);
          const a = Math.random() * TAU;
          const bx = Math.cos(a) * r;
          const by = Math.sin(a) * r;
          const br = 0.4 + Math.random() * 0.34;
          if (Math.hypot(bx - safe.x, by - safe.y) < br + safeClear) continue;
          let overlap = false;
          for (let j = 0; j < placed.length; j++) {
            const o = placed[j];
            if (Math.hypot(bx - o.x, by - o.y) < br + o.r + 0.3) {
              overlap = true;
              break;
            }
          }
          if (overlap) continue;
          const shape = Math.random() < 0.55 ? "box" : "hex";
          const col = placed.length % 3 === 0 ? "#ff3b5c" : placed.length % 3 === 1 ? pal.accent : "#ff9f43";
          const item = {
            type: "pillar",
            d: d + (Math.random() - 0.5) * 2.2,
            x: bx,
            y: by,
            r: br,
            depth: 1.8 + Math.random() * 1.4,
            rot: Math.random() * TAU,
            rotSpeed: (Math.random() - 0.5) * 1.3,
            shape,
            color: col,
            taken: false,
            nearMissed: false
          };
          placed.push(item);
          this.items.push(item);
        }
        this.addCoinPath(d - minGap * 0.55, d + 1.5, prevSafe, safe, 4);
      } else if (roll < 0.40) {
        // 2. Пересекающиеся 3D-балки
        const barCount = diff > 0.45 && narrowFrac < 0.5 ? 3 : 2;
        const baseAngle = Math.random() * Math.PI;
        const created = [];
        for (let b = 0; b < barCount; b++) {
          const ang = baseAngle + (b * Math.PI) / barCount + (Math.random() - 0.5) * 0.35;
          const nx = -Math.sin(ang);
          const ny = Math.cos(ang);
          const safeProj = safe.x * nx + safe.y * ny;
          let offset = 0;
          let ok = false;
          for (let tries = 0; tries < 14; tries++) {
            const cand = (Math.random() * 2 - 1) * (R - 0.8);
            if (Math.abs(cand - safeProj) >= safeClear + 0.24) {
              offset = cand;
              ok = true;
              break;
            }
          }
          if (!ok) continue;
          const halfLen = Math.sqrt(Math.max(0.5, R * R - offset * offset));
          const cx = nx * offset;
          const cy = ny * offset;
          created.push(b);
          this.items.push({
            type: "beam",
            d: d + b * 0.6,
            ax: cx - Math.cos(ang) * halfLen,
            ay: cy - Math.sin(ang) * halfLen,
            bx: cx + Math.cos(ang) * halfLen,
            by: cy + Math.sin(ang) * halfLen,
            thick: 0.27,
            depth: 1.2,
            color: b % 2 === 0 ? pal.accent : "#ff9f43",
            taken: false,
            nearMissed: false
          });
        }
        if (created.length === 0) {
          this.items.push({
            type: "pillar",
            d,
            x: -safe.x * 0.7,
            y: -safe.y * 0.7,
            r: 0.72,
            depth: 1.8,
            rot: 0,
            rotSpeed: 0.8,
            shape: "hex",
            color: "#ff3b5c",
            taken: false,
            nearMissed: false
          });
        }
        this.addCoinPath(d - minGap * 0.5, d + 1.5, prevSafe, safe, 4);
      } else if (roll < 0.55) {
        // 3. Стена-диафрагма с круглым окном
        const holeR = clamp(Math.min(1.38 - diff * 0.2, R - 1.15), 1.08, 1.4);
        const maxH = Math.max(0.25, R - holeR - 0.32);
        const hLen = Math.hypot(safe.x, safe.y);
        const fx = hLen > maxH && hLen > 0 ? (safe.x / hLen) * maxH : safe.x;
        const fy = hLen > maxH && hLen > 0 ? (safe.y / hLen) * maxH : safe.y;
        safe.x = fx;
        safe.y = fy;
        this.items.push({
          type: "aperture",
          d,
          radius: R,
          hx: fx,
          hy: fy,
          hr: holeR,
          depth: 0.9,
          color: "#ff3b5c",
          passed: false,
          taken: false,
          nearMissed: false
        });
        this.addCoinPath(d - minGap * 0.5, d + 2.0, prevSafe, safe, 4);
        nextStep = minGap * 1.12;
      } else if (roll < 0.70) {
        // 4. НОВОЕ: Смыкающийся шлюз (две створки сходятся к проёму)
        const ang = Math.random() * Math.PI;
        const nx = Math.cos(ang);
        const ny = Math.sin(ang);
        const maxOff = Math.max(0.4, R - 1.75);
        const centerOffset = clamp(safe.x * nx + safe.y * ny, -maxOff, maxOff);
        // Корректируем безопасную точку, чтобы лежала ровно в щели
        const tang = -safe.x * ny + safe.y * nx;
        const clampedTang = clamp(tang, -(playR - 0.4), playR - 0.4);
        safe.x = nx * centerOffset - ny * clampedTang;
        safe.y = ny * centerOffset + nx * clampedTang;
        const minHalf = clamp(1.06 - diff * 0.16, 0.88, 1.06);
        this.items.push({
          type: "gate",
          d,
          radius: R,
          nx,
          ny,
          tx: -ny,
          ty: nx,
          centerOffset,
          openHalf: R * 0.82,
          minHalf,
          depth: 1.0,
          color: "#ff9f43",
          passed: false,
          taken: false,
          nearMissed: false
        });
        this.addCoinPath(d - minGap * 0.5, d + 2.0, prevSafe, safe, 4);
        nextStep = minGap * 1.12;
      } else if (roll < 0.84 - turbineBoost) {
        // 5. НОВОЕ: Лазерная сетка с телеграфом (пунктир -> вспышка лучей)
        const lineCount = diff > 0.45 ? 4 : 3;
        const baseAng = Math.random() * Math.PI;
        const lines = [];
        for (let k = 0; k < lineCount; k++) {
          const ang = baseAng + (k % 2 === 0 ? 0 : Math.PI * 0.5) + (Math.random() - 0.5) * 0.25;
          const nx = -Math.sin(ang);
          const ny = Math.cos(ang);
          const safeProj = safe.x * nx + safe.y * ny;
          let off = 0;
          let ok = false;
          for (let tries = 0; tries < 14; tries++) {
            const cand = (Math.random() * 2 - 1) * (R - 0.65);
            if (Math.abs(cand - safeProj) >= safeClear + 0.18) {
              off = cand;
              ok = true;
              break;
            }
          }
          if (!ok) continue;
          const halfLen = Math.sqrt(Math.max(0.5, R * R - off * off));
          const cx = nx * off;
          const cy = ny * off;
          lines.push({
            ax: cx - Math.cos(ang) * halfLen,
            ay: cy - Math.sin(ang) * halfLen,
            bx: cx + Math.cos(ang) * halfLen,
            by: cy + Math.sin(ang) * halfLen
          });
        }
        if (lines.length > 0) {
          this.items.push({
            type: "lasergrid",
            d,
            lines,
            thick: 0.2,
            depth: 0.7,
            color: "#ff2a5f",
            taken: false,
            nearMissed: false
          });
          this.addCoinPath(d - minGap * 0.5, d + 1.5, prevSafe, safe, 4);
          nextStep = minGap * 1.08;
        } else {
          this.items.push({
            type: "pillar",
            d,
            x: -safe.x * 0.7,
            y: -safe.y * 0.7,
            r: 0.7,
            depth: 1.8,
            rot: 0,
            rotSpeed: 0.9,
            shape: "hex",
            color: "#ff3b5c",
            taken: false,
            nearMissed: false
          });
        }
      } else if (roll < 0.93) {
        // 6. Вращающаяся 3D-турбина
        const blades = (diff > 0.55 || pal.reactor) && narrowFrac < 0.5 ? 3 : 2;
        const rotSpeed = (Math.random() < 0.5 ? -1 : 1) * (0.75 + diff * 0.65);
        this.items.push({
          type: "turbine",
          d,
          radius: R,
          blades,
          rot: Math.random() * TAU,
          rotSpeed,
          thick: 0.29,
          hubR: 0.55,
          depth: 1.2,
          color: "#ff9f43",
          taken: false,
          nearMissed: false
        });
        const safeAng = Math.atan2(safe.y, safe.x);
        const safeDist = clamp(Math.hypot(safe.x, safe.y), 1.45, Math.max(1.5, playR - 0.35));
        safe.x = Math.cos(safeAng) * safeDist;
        safe.y = Math.sin(safeAng) * safeDist;
        this.addCoinPath(d - minGap * 0.48, d - 2.0, prevSafe, safe, 4);
        nextStep = minGap * 1.15;
      } else {
        // 7. Дрейфующие энерго-ядра
        const count = 4 + Math.floor(diff * 3);
        for (let i = 0; i < count; i++) {
          const a = (i / count) * TAU + Math.random() * 0.4;
          const r = 1.0 + Math.random() * Math.max(0.5, R - 1.75);
          const ox = Math.cos(a) * r;
          const oy = Math.sin(a) * r;
          const br = 0.45 + Math.random() * 0.22;
          if (Math.hypot(ox - safe.x, oy - safe.y) < br + safeClear) continue;
          const orbitA = Math.random() * TAU;
          this.items.push({
            type: "mover",
            d: d + (Math.random() - 0.5) * 2.6,
            cx: ox,
            cy: oy,
            x: ox,
            y: oy,
            amp: 0.4 + Math.random() * 0.42,
            axis: orbitA,
            phase: Math.random() * TAU,
            freq: 1.7 + Math.random() * 1.2,
            r: br,
            depth: 1.4,
            color: pal.accent,
            taken: false,
            nearMissed: false
          });
        }
        this.addCoinPath(d - minGap * 0.5, d + 1.5, prevSafe, safe, 4);
      }

      if (this.waveIndex - this.lastPowerupWave >= 5 && Math.random() < 0.46) {
        const kinds = ["shield", "magnet", "nitro"];
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        this.items.push({
          type: kind,
          d: d + nextStep * 0.5,
          x: safe.x * 0.65,
          y: safe.y * 0.65,
          r: 0.52,
          taken: false
        });
        this.lastPowerupWave = this.waveIndex;
      }

      for (let i = firstItem; i < this.items.length; i++) {
        const item = this.items[i];
        if (item.type !== "pillar" && item.type !== "mover") continue;
        const sides = item.type === "mover" ? 8 : item.shape === "box" ? 4 : 6;
        item.sprite = this.getPillarSprite(sides, item.color || "#ff3b5c");
        item.dangerSprite = this.getPillarSprite(sides, "#ff1e4d", true);
      }

      this.lastSafe = safe;
      this.nextWaveD = d + nextStep;
    }

    addCoinPath(d0, d1, p0, p1, count) {
      for (let i = 0; i < count; i++) {
        const t = count > 1 ? i / (count - 1) : 0.5;
        this.items.push({
          type: "coin",
          d: d0 + (d1 - d0) * t,
          x: p0.x + (p1.x - p0.x) * t,
          y: p0.y + (p1.y - p0.y) * t,
          r: 0.36,
          taken: false
        });
      }
    }

    /* ---------- Обновление физики, динамичной камеры и коллизий ---------- */
    update(dt, opts = {}) {
      const {
        baseSpeed = 14,
        shield = false,
        magnetActive = false,
        nitroActive = false,
        invulnActive = false,
        microMagnet = false
      } = opts;

      this.time += dt;
      const speed = baseSpeed + (nitroActive ? 8.5 : 0);
      this.speed = speed;
      const prevD = this.distance;
      this.distance += speed * dt;
      const distanceDelta = this.distance - prevD;

      const nextLayerNum = Math.floor(this.distance / LAYER_DEPTH);
      if (nextLayerNum > this.layerIndex) {
        this.layerIndex = nextLayerNum;
        const layer = DEPTH_LAYERS[nextLayerNum % DEPTH_LAYERS.length];
        this.fx.pulseFlash = 0.65;
        this.fx.pulseColor = layer.ring;
        this.addPopup(`СЛОЙ ${nextLayerNum + 1} · ${layer.name.toUpperCase()}`, layer.ring, 0, -0.9);
      }

      const maxGoal = this.portalMode ? this.portalLength : this.goal;
      while (this.nextWaveD < this.distance + FAR_Z && (maxGoal <= 0 || this.nextWaveD <= maxGoal - 38)) {
        this.spawnWave(speed);
      }

      const p = this.player;
      const prevX = p.x;
      const prevY = p.y;
      const localPlayR = this.getRadiusAt(this.distance) - 0.52;

      if (this.drag.active && (this.drag.dx !== 0 || this.drag.dy !== 0)) {
        const minDim = Math.max(260, Math.min(this.lastViewport.w, this.lastViewport.h));
        const sens = (BASE_RADIUS * 2.35) / minDim;
        p.x += this.drag.dx * sens;
        p.y += this.drag.dy * sens;
        this.drag.dx = 0;
        this.drag.dy = 0;
      }

      const { ix, iy } = this.getKeyInput();
      const agility = this.perk === "bike" ? 11.2 : this.perk === "ufo" ? 10.6 : 9.4;
      if (ix !== 0 || iy !== 0) {
        const ease = 1 - Math.exp(-15 * dt);
        p.vx += (ix * agility - p.vx) * ease;
        p.vy += (iy * agility - p.vy) * ease;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else {
        p.vx *= Math.exp(-14 * dt);
        p.vy *= Math.exp(-14 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      const distFromCenter = Math.hypot(p.x, p.y);
      if (distFromCenter > localPlayR) {
        const s = localPlayR / distFromCenter;
        p.x *= s;
        p.y *= s;
      }

      const instVx = dt > 1e-4 ? (p.x - prevX) / dt : 0;
      const instVy = dt > 1e-4 ? (p.y - prevY) / dt : 0;
      const bankTarget = clamp(instVx / 9.0, -1, 1);
      const pitchTarget = clamp(instVy / 9.0, -1, 1);
      p.bank += (bankTarget - p.bank) * (1 - Math.exp(-13 * dt));
      p.pitch += (pitchTarget - p.pitch) * (1 - Math.exp(-13 * dt));

      // Динамичная камера: плавный крен (roll) туннеля при манёврах + 3D-изгиб + затухание эффектов
      const camEase = 1 - Math.exp(-8 * dt);
      this.cam.x += (p.x * 0.34 - this.cam.x) * camEase;
      this.cam.y += (p.y * 0.34 - this.cam.y) * camEase;
      this.cam.twist += dt * 0.085;
      const rollTarget = -p.bank * 0.14;
      this.cam.roll += (rollTarget - this.cam.roll) * (1 - Math.exp(-9 * dt));

      this.fx.shake = Math.max(0, this.fx.shake - dt * 2.2);
      this.fx.pulseFlash = Math.max(0, this.fx.pulseFlash - dt * 2.6);
      this.fx.fovKick = Math.max(0, this.fx.fovKick - dt * 2.8);

      const bendMask = smoothstep((this.distance - 30) / 80);
      const targetCurvX = bendMask * (Math.sin(this.distance * 0.0082 + this.curveSeed) * 0.0038 + Math.cos(this.distance * 0.016 + this.curveSeed * 1.7) * 0.0018);
      const targetCurvY = bendMask * (Math.cos(this.distance * 0.007 + this.curveSeed * 1.3) * 0.003 + Math.sin(this.distance * 0.0145 + this.curveSeed * 0.5) * 0.0014);
      const curvEase = 1 - Math.exp(-3.5 * dt);
      this.cam.curvX += (targetCurvX - this.cam.curvX) * curvEase;
      this.cam.curvY += (targetCurvY - this.cam.curvY) * curvEase;

      this.trail.push({ x: p.x, y: p.y, d: this.distance, t: this.time });
      if (this.trail.length > 22) this.trail.shift();

      this.sparkTimer += dt;
      if (this.sparkTimer >= 0.045) {
        this.sparkTimer = 0;
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 0.25,
          y: p.y + (Math.random() - 0.5) * 0.25,
          d: this.distance - 0.35,
          vx: (Math.random() - 0.5) * 0.9,
          vy: (Math.random() - 0.5) * 0.9,
          vd: -speed * 0.4,
          life: 0.22,
          age: 0,
          size: 2.2,
          color: nitroActive ? "#ffd15b" : "#78f5ff"
        });
      }

      let coinsCollected = 0;
      let pickedPowerup = null;
      let nearMiss = false;
      let cleanPass = false;
      let crashed = false;
      let shieldSaved = false;
      let smashed = false;

      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;

        if (it.rotSpeed) it.rot += it.rotSpeed * dt;
        if (it.type === "mover") {
          it.phase += it.freq * dt;
          const off = Math.sin(it.phase) * it.amp;
          it.x = it.cx + Math.cos(it.axis) * off;
          it.y = it.cy + Math.sin(it.axis) * off;
        }

        if (it.type === "coin") {
          const dz = it.d - this.distance;
          if ((magnetActive || microMagnet) && dz >= -1.5 && dz <= (magnetActive ? 17 : 8.5)) {
            const dist2d = Math.hypot(p.x - it.x, p.y - it.y);
            if (magnetActive || dist2d < 2.2) {
              const pull = 1 - Math.exp(-(magnetActive ? 16 : 10) * dt);
              it.x += (p.x - it.x) * pull;
              it.y += (p.y - it.y) * pull;
            }
          }
          if (it.d >= prevD - 0.95 && it.d <= this.distance + 0.95) {
            if (Math.hypot(p.x - it.x, p.y - it.y) < PLAYER_R + it.r + 0.28) {
              it.taken = true;
              coinsCollected++;
              this.spawnBurst(it.x, it.y, it.d, "#ffd15b", 5);
            }
          }
          continue;
        }

        if (it.type === "shield" || it.type === "magnet" || it.type === "nitro") {
          if (it.d >= prevD - 1.1 && it.d <= this.distance + 1.1) {
            if (Math.hypot(p.x - it.x, p.y - it.y) < PLAYER_R + it.r + 0.35) {
              it.taken = true;
              pickedPowerup = it.type;
              this.fx.pulseFlash = 0.5;
              this.fx.pulseColor = "#78f5ff";
              this.spawnBurst(it.x, it.y, it.d, "#78f5ff", 10);
            }
          }
          continue;
        }

        const halfD = (it.depth || 1.1) * 0.5;
        if (it.d + halfD >= prevD - 0.3 && it.d - halfD <= this.distance + 0.3) {
          const gap = this.itemGapForPlayer(it, p.x, p.y);
          if ((it.type === "aperture" || it.type === "gate") && gap >= 0 && !it.passed && this.distance >= it.d) {
            it.passed = true;
            cleanPass = true;
            this.fx.pulseFlash = 0.55;
            this.fx.pulseColor = "#78f5ff";
            this.fx.fovKick = 0.45;
            this.fx.shake = Math.max(this.fx.shake, 0.16);
            this.spawnBurst(p.x, p.y, it.d, "#78f5ff", 14);
          }

          if (gap < 0) {
            if (invulnActive || nitroActive) {
              it.taken = true;
              smashed = true;
              this.fx.shake = Math.max(this.fx.shake, 0.32);
              this.spawnBurst(p.x, p.y, it.d, "#ffd15b", 16);
            } else if (shield) {
              it.taken = true;
              shieldSaved = true;
              this.fx.shake = Math.max(this.fx.shake, 0.38);
              this.spawnBurst(p.x, p.y, it.d, "#42f5ff", 18);
              this.addPopup("Щит спас!", "#42f5ff");
            } else {
              crashed = true;
              this.spawnBurst(p.x, p.y, this.distance, "#ff3b5c", 24);
              break;
            }
          } else if (gap < 0.48 && !it.nearMissed && !invulnActive) {
            it.nearMissed = true;
            nearMiss = true;
            this.fx.shake = Math.max(this.fx.shake, 0.22);
            this.fx.pulseFlash = Math.max(this.fx.pulseFlash, 0.42);
            this.fx.pulseColor = "#ff9f43";
            this.fx.fovKick = Math.max(this.fx.fovKick, 0.35);
            this.addPopup("Впритирку +15", "#ff9f43");
          }
        }
      }

      const minD = this.distance - 6;
      let writeIdx = 0;
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (!it.taken && it.d > minD) this.items[writeIdx++] = it;
      }
      this.items.length = writeIdx;

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.age += dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.d += pt.vd * dt;
        if (pt.age >= pt.life) this.particles.splice(i, 1);
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        this.popups[i].age += dt;
        if (this.popups[i].age >= 0.95) this.popups.splice(i, 1);
      }

      const portalCompleted = this.portalMode && !crashed && this.distance >= this.portalLength;
      const goalCompleted = this.goal > 0 && !crashed && this.distance >= this.goal;
      return {
        distanceDelta,
        speed,
        coinsCollected,
        pickedPowerup,
        nearMiss,
        cleanPass,
        shieldSaved,
        smashed,
        crashed,
        portalCompleted,
        goalCompleted
      };
    }

    getCoreSprite(coreCol, accentCol, fogCol, bgCol) {
      const key = `${coreCol}|${accentCol}|${fogCol}|${bgCol}`;
      let spr = this._coreSprites.get(key);
      if (spr) return spr;
      if (this._coreSprites.size > 12) this._coreSprites.clear();
      spr = document.createElement("canvas");
      spr.width = spr.height = 128;
      const g = spr.getContext("2d");
      const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      grad.addColorStop(0, "#ffffffaa");
      grad.addColorStop(0.14, coreCol + "88");
      grad.addColorStop(0.38, accentCol + "3c");
      grad.addColorStop(0.72, fogCol + "28");
      grad.addColorStop(1, bgCol + "00");
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      this._coreSprites.set(key, spr);
      return spr;
    }

    getFogSprite(fogCol) {
      let spr = this._fogSprites.get(fogCol);
      if (spr) return spr;
      if (this._fogSprites.size > 12) this._fogSprites.clear();
      spr = document.createElement("canvas");
      spr.width = spr.height = 128;
      const g = spr.getContext("2d");
      const grad = g.createRadialGradient(64, 64, 6, 64, 64, 64);
      grad.addColorStop(0, fogCol + "cc");
      grad.addColorStop(0.45, fogCol + "66");
      grad.addColorStop(1, fogCol + "00");
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      this._fogSprites.set(fogCol, spr);
      return spr;
    }

    /* ---------- 3D-проекция с учётом изгиба шахты ---------- */
    project(wx, wy, z, cx, cy, focal) {
      const off = this.getCurveOffset(z);
      const scale = focal / z;
      return {
        x: cx + (wx + off.x - this.cam.x) * scale,
        y: cy + (wy + off.y - this.cam.y) * scale,
        scale
      };
    }

    render(ctx, w, h, frame) {
      this.lastViewport.w = w;
      this.lastViewport.h = h;
      const { drawShipModel } = window.NG_MODELS;
      const skin = frame.skin || { light: "#38efff", accent: "#ff4ad7", body: "#173c64", exhaust: "#ffb04c" };
      const beat = frame.reducedMotion ? 0 : (frame.beatPulse || 0);
      const pal = this.getDepthPalette(this.distance);
      const detailedEffects = window.NG_PERF?.halo !== false;

      ctx.setTransform(ctx.canvas.width / Math.max(1, w), 0, 0, ctx.canvas.height / Math.max(1, h), 0, 0);
      ctx.save();

      const totalShake = frame.reducedMotion ? 0 : Math.max(frame.shake || 0, this.fx.shake);
      if (totalShake > 0) {
        ctx.translate(Math.sin(frame.time * 115) * totalShake * 7.5, Math.cos(frame.time * 95) * totalShake * 5.5);
      }

      const cx = w * 0.5;
      const cy = h * 0.5;

      // Динамичный крен камеры (roll) всего туннеля при манёврах
      if (!frame.reducedMotion && Math.abs(this.cam.roll) > 0.001) {
        ctx.translate(cx, cy);
        ctx.rotate(this.cam.roll);
        ctx.translate(-cx, -cy);
      }

      // Лёгкий зум FOV от скорости, нитро и пролёта впритирку/сквозь окна
      const speedRatio = frame.reducedMotion ? 0 : smoothstep((this.speed - 14) / 22);
      const nitroWarp = frame.nitroTimer > 0 && !frame.reducedMotion ? 0.095 : 0;
      const kickWarp = frame.reducedMotion ? 0 : this.fx.fovKick * 0.065;
      const focal = Math.min(w, h) * (0.76 / (1 + speedRatio * 0.075 + nitroWarp + kickWarp));

      // 1. Фон слоя глубины + объёмное свечение ядра в изогнутой глубине
      ctx.fillStyle = pal.bg;
      ctx.fillRect(-w * 0.15, -h * 0.15, w * 1.3, h * 1.3);

      const vp = this.project(0, 0, FAR_Z, cx, cy, focal);
      const coreR = Math.min(w, h) * (0.22 + beat * 0.055) * 2.5;
      const source = DEPTH_LAYERS[pal.idx];
      const coreSpr = this.getCoreSprite(source.core, source.accent, source.fog, source.bg);
      ctx.drawImage(coreSpr, vp.x - coreR, vp.y - coreR, coreR * 2, coreR * 2);

      // 2. Прокачанные стены 12-гранной трубы (панели, бегущие световые полосы и туман)
      this.drawTunnelShell(ctx, cx, cy, focal, frame, beat, pal);

      // 2.5 Линии ветра / падения внутри трубы
      if (detailedEffects && !frame.reducedMotion) {
        this.drawFallStreaks(ctx, cx, cy, focal, frame, pal);
      }

      // 2.8 Светящийся выход из портала 360° (в режиме портала из классики)
      const finishDist = this.portalMode ? this.portalLength : this.goal;
      if (finishDist > 0) {
        const exitZ = PLAYER_Z + (finishDist - this.distance);
        if (exitZ > NEAR_Z && exitZ < FAR_Z) {
          const eAlpha = clamp((FAR_Z - exitZ) / 26, 0, 1);
          const pulse = 0.78 + 0.22 * Math.sin(frame.time * 10);
          const R = this.getRadiusAt(finishDist);
          const center = this.project(0, 0, exitZ, cx, cy, focal);
          const er = R * center.scale;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const g = ctx.createRadialGradient(center.x, center.y, er * 0.08, center.x, center.y, er * 1.15);
          g.addColorStop(0, "#ffffffdd");
          g.addColorStop(0.45, "#ffd86b99");
          g.addColorStop(0.85, "#c04aff44");
          g.addColorStop(1, "#c04aff00");
          ctx.globalAlpha = eAlpha * (0.48 + 0.24 * pulse);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(center.x, center.y, er * 1.15, 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = eAlpha;
          ctx.strokeStyle = "#ffd86b";
          ctx.lineWidth = Math.max(2, center.scale * 0.11);
          ctx.beginPath();
          for (let s = 0; s <= SIDES; s++) {
            const a = this.cam.twist + (s / SIDES) * TAU;
            const pt = this.project(Math.cos(a) * R, Math.sin(a) * R, exitZ, cx, cy, focal);
            if (s === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // 3. Сортировка объектов по глубине Z + поиск ближайшей волны и препятствий на курсе
      const offset = PLAYER_Z - this.distance;
      const farItems = this._farItems;
      const nearItems = this._nearItems;
      const pool = this._itemPool;
      farItems.length = 0;
      nearItems.length = 0;
      let poolIdx = 0;
      let nearestWaveD = Infinity;
      const px = this.player.x;
      const py = this.player.y;

      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;
        const z = offset + it.d;
        if (z <= NEAR_Z || z >= FAR_Z) continue;
        const isObst = it.type !== "coin" && it.type !== "shield" && it.type !== "magnet" && it.type !== "nitro";
        let danger = false;
        if (isObst && z >= PLAYER_Z - 0.4) {
          if (it.d < nearestWaveD && z <= PLAYER_Z + 46) nearestWaveD = it.d;
          if (z <= PLAYER_Z + 44 && this.itemGapForPlayer(it, px, py) < 0.08) {
            danger = true;
          }
        }
        let rec = pool[poolIdx];
        if (!rec) { rec = { it: null, z: 0, danger: false, isObst: false }; pool[poolIdx] = rec; }
        poolIdx++;
        rec.it = it; rec.z = z; rec.danger = z >= PLAYER_Z ? danger : false; rec.isObst = isObst;
        if (z >= PLAYER_Z) farItems.push(rec);
        else nearItems.push(rec);
      }
      farItems.sort(byDepth);
      nearItems.sort(byDepth);

      let nearestDanger = false;
      if (nearestWaveD < Infinity) {
        for (let i = 0; i < farItems.length; i++) {
          const rec = farItems[i];
          if (rec.isObst && rec.danger && Math.abs(rec.it.d - nearestWaveD) < 3.5) {
            nearestDanger = true;
            break;
          }
        }
      }

      for (let i = 0; i < farItems.length; i++) {
        this.drawItem(ctx, farItems[i].it, farItems[i].z, cx, cy, focal, frame, farItems[i].danger);
      }

      // 3.5 Проекция прицела глайдера на плоскость ближайшей волны препятствий
      if (nearestWaveD < Infinity && frame.crashTime === 0) {
        const nz = offset + nearestWaveD;
        if (nz > PLAYER_Z + 0.5 && nz < FAR_Z) {
          this.drawCourseReticle(ctx, nz, cx, cy, focal, frame, nearestDanger);
        }
      }

      // 4. Неоновый след глайдера
      this.drawTrail(ctx, cx, cy, focal, skin, frame);

      // 5. Частицы
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const z = offset + pt.d;
        if (z <= NEAR_Z || z >= FAR_Z) continue;
        const pos = this.project(pt.x, pt.y, z, cx, cy, focal);
        ctx.globalAlpha = clamp(1 - pt.age / pt.life, 0, 1);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pos.x - pt.size * 0.5, pos.y - pt.size * 0.5, pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // 6. 3D-глайдер игрока
      this.drawPlayer(ctx, cx, cy, focal, frame, drawShipModel);

      // 7. Ближние объекты
      for (let i = 0; i < nearItems.length; i++) {
        this.drawItem(ctx, nearItems[i].it, nearItems[i].z, cx, cy, focal, frame, false);
      }

      // 8. Всплывающий текст
      ctx.font = "700 17px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < this.popups.length; i++) {
        const pop = this.popups[i];
        const t = pop.age / 0.95;
        const pos = this.project(pop.x, pop.y, PLAYER_Z, cx, cy, focal);
        ctx.globalAlpha = clamp(1 - t * t, 0, 1);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pos.x, pos.y - t * 44);
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      // 9. Экранные эффекты (speed-lines по краям, вспышка впритирку/окна, RGB-глитч)
      if (!frame.reducedMotion) {
        if (detailedEffects) this.drawSpeedEdgeLines(ctx, w, h, frame, pal, speedRatio);
        if (detailedEffects && pal.glitch > 0.05) this.drawGlitchLayerFx(ctx, w, h, frame, pal.glitch);
        if (this.fx.pulseFlash > 0.01) {
          const pf = this.fx.pulseFlash;
          const edgeW = Math.max(26, w * 0.15);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = pf * 0.32;
          const gL = ctx.createLinearGradient(0, 0, edgeW, 0);
          gL.addColorStop(0, this.fx.pulseColor);
          gL.addColorStop(1, this.fx.pulseColor + "00");
          ctx.fillStyle = gL;
          ctx.fillRect(0, 0, edgeW, h);
          const gR = ctx.createLinearGradient(w, 0, w - edgeW, 0);
          gR.addColorStop(0, this.fx.pulseColor);
          gR.addColorStop(1, this.fx.pulseColor + "00");
          ctx.fillStyle = gR;
          ctx.fillRect(w - edgeW, 0, edgeW, h);
          ctx.restore();
        }
      }

      if (frame.flash > 0) {
        ctx.fillStyle = "#ff224c";
        ctx.globalAlpha = frame.flash * 0.34;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }

      this.drawHud(ctx, w, h, frame, pal);
    }

    drawSpeedEdgeLines(ctx, w, h, frame, pal, speedRatio) {
      const intensity = Math.max(speedRatio, frame.nitroTimer > 0 ? 1 : 0, this.fx.fovKick * 1.4);
      if (intensity < 0.08) return;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.hypot(cx, cy);
      const col = frame.nitroTimer > 0 ? "#ffd86b" : pal.streak;

      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = frame.nitroTimer > 0 ? 2.1 : 1.4;
      ctx.globalAlpha = clamp(intensity * 0.36, 0, 0.45);
      ctx.beginPath();
      for (let i = 0; i < this.edgeLines.length; i++) {
        const el = this.edgeLines[i];
        const p = (el.phase + this.time * (1.8 + intensity * 1.6)) % 1;
        const r0 = maxR * (0.58 + p * 0.35);
        const r1 = r0 + maxR * el.len * (0.6 + intensity * 0.7);
        const ca = Math.cos(el.angle);
        const sa = Math.sin(el.angle);
        ctx.moveTo(cx + ca * r0, cy + sa * r0);
        ctx.lineTo(cx + ca * r1, cy + sa * r1);
      }
      ctx.stroke();
      ctx.restore();
    }

    drawCourseReticle(ctx, nz, cx, cy, focal, frame, isDanger) {
      const pPos = this.project(this.player.x, this.player.y, PLAYER_Z, cx, cy, focal);
      const tPos = this.project(this.player.x, this.player.y, nz, cx, cy, focal);
      const r = Math.max(6, PLAYER_R * tPos.scale);
      const pulse = 0.65 + 0.35 * Math.sin(frame.time * 22);
      const col = isDanger ? "#ff2a5f" : "#78f5ff";

      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = isDanger ? 0.36 * pulse : 0.14;
      ctx.lineWidth = isDanger ? 1.6 : 1.0;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(pPos.x, pPos.y);
      ctx.lineTo(tPos.x, tPos.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.globalAlpha = isDanger ? 0.92 : 0.42;
      ctx.strokeStyle = col;
      ctx.lineWidth = isDanger ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.arc(tPos.x, tPos.y, r, 0, TAU);
      ctx.stroke();

      if (isDanger) {
        const cr = r * 0.55;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(tPos.x - cr, tPos.y - cr);
        ctx.lineTo(tPos.x + cr, tPos.y + cr);
        ctx.moveTo(tPos.x + cr, tPos.y - cr);
        ctx.lineTo(tPos.x - cr, tPos.y + cr);
        ctx.stroke();
      } else {
        const tk = r * 0.45;
        ctx.beginPath();
        ctx.moveTo(tPos.x - r - tk, tPos.y); ctx.lineTo(tPos.x - r, tPos.y);
        ctx.moveTo(tPos.x + r, tPos.y); ctx.lineTo(tPos.x + r + tk, tPos.y);
        ctx.moveTo(tPos.x, tPos.y - r - tk); ctx.lineTo(tPos.x, tPos.y - r);
        ctx.moveTo(tPos.x, tPos.y + r); ctx.lineTo(tPos.x, tPos.y + r + tk);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawGlitchLayerFx(ctx, w, h, frame, strength) {
      const tKey = Math.floor(frame.time * 18);
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const hash = Math.abs(((tKey + i * 37) * 2654435761) | 0);
        if ((hash % 5) !== 0) continue;
        const y = hash % Math.max(1, Math.floor(h));
        const bh = 2 + (hash % 4);
        const shift = ((hash % 15) - 7) * strength;
        ctx.globalAlpha = 0.085 * strength;
        ctx.fillStyle = "#68ffc3";
        ctx.fillRect(shift, y, w, bh);
        ctx.fillStyle = "#ff2a5f";
        ctx.fillRect(-shift, y + 1, w, Math.max(1, bh - 1));
      }
      ctx.restore();
    }

    drawTunnelShell(ctx, cx, cy, focal, frame, beat, pal) {
      const detailedShell = window.NG_PERF?.halo !== false;
      const segLen = detailedShell ? 5.2 : 8.0;
      const base = Math.floor(this.distance / segLen);
      const frac = this.distance - base * segLen;
      const twist = this.cam.twist;
      const rx = this._ringX;
      const ry = this._ringY;
      const rz = this._ringZ;
      const rIdxArr = this._ringIdx;
      const rRadArr = this._ringR;
      const cosS = this._cosS;
      const sinS = this._sinS;
      for (let s = 0; s < SIDES; s++) {
        const a = twist + (s / SIDES) * TAU;
        cosS[s] = Math.cos(a);
        sinS[s] = Math.sin(a);
      }

      const camX = this.cam.x;
      const camY = this.cam.y;
      const curvX = this.cam.curvX;
      const curvY = this.cam.curvY;
      let rCount = 0;

      const addRing = (z, ringIdx) => {
        if (rCount >= this._maxRings) return;
        const R = this.getRadiusAt(this.distance + (z - PLAYER_Z));
        const dz = z - PLAYER_Z;
        const factor = dz >= 0 ? dz * dz : -dz * dz * 0.35;
        const offX = curvX * factor - camX;
        const offY = curvY * factor - camY;
        const scale = focal / z;
        const baseOff = rCount * SIDES;
        for (let s = 0; s < SIDES; s++) {
          rx[baseOff + s] = cx + (cosS[s] * R + offX) * scale;
          ry[baseOff + s] = cy + (sinS[s] * R + offY) * scale;
        }
        rz[rCount] = z;
        rIdxArr[rCount] = ringIdx;
        rRadArr[rCount] = R;
        rCount++;
      };

      addRing(NEAR_Z, -1);
      for (let i = 0, z = segLen - frac; z < FAR_Z; i++, z += segLen) {
        if (z <= NEAR_Z + 0.08) continue;
        addRing(z, base + i);
      }
      addRing(FAR_Z, -2);

      // 1. Грани-панели туннеля: батчинг в 2 fill() на кольцо вместо 12 (идентичная графика)
      for (let r = rCount - 1; r > 0; r--) {
        const fOff = r * SIDES;
        const nOff = (r - 1) * SIDES;
        const nearZ = rz[r - 1];
        const depthT = clamp(nearZ / FAR_Z, 0, 1);
        const fade = clamp(1 - depthT, 0.08, 1);
        const ringIdx = rIdxArr[r - 1];
        const evenChecker = (ringIdx & 1) === 0;

        // Чётные грани (wallA)
        ctx.globalAlpha = (evenChecker ? 0.56 : 0.42) * fade;
        ctx.fillStyle = pal.wallA;
        ctx.beginPath();
        for (let s = 0; s < SIDES; s += 2) {
          const sn = s + 1;
          ctx.moveTo(rx[nOff + s], ry[nOff + s]);
          ctx.lineTo(rx[nOff + sn], ry[nOff + sn]);
          ctx.lineTo(rx[fOff + sn], ry[fOff + sn]);
          ctx.lineTo(rx[fOff + s], ry[fOff + s]);
          ctx.closePath();
        }
        ctx.fill();

        // Нечётные грани (wallB)
        ctx.globalAlpha = (evenChecker ? 0.42 : 0.56) * fade;
        ctx.fillStyle = pal.wallB;
        ctx.beginPath();
        for (let s = 1; s < SIDES; s += 2) {
          const sn = (s + 1) % SIDES;
          ctx.moveTo(rx[nOff + s], ry[nOff + s]);
          ctx.lineTo(rx[nOff + sn], ry[nOff + sn]);
          ctx.lineTo(rx[fOff + sn], ry[fOff + sn]);
          ctx.lineTo(rx[fOff + s], ry[fOff + s]);
          ctx.closePath();
        }
        ctx.fill();

        // Бегущие световые неоновые полосы (2 батча по цвету: accent и ring)
        if (detailedShell && ringIdx >= 0 && depthT < 0.72) {
          ctx.globalAlpha = (1 - depthT / 0.72) * (0.28 + beat * 0.22);
          ctx.lineWidth = Math.max(1.2, (focal / Math.max(2, nearZ)) * 0.055);
          for (let pass = 0; pass < 2; pass++) {
            let any = false;
            ctx.beginPath();
            for (let s = 0; s < SIDES; s++) {
              if (((ringIdx + s) % 3) !== 0) continue;
              const isAcc = (s & 3) === 0;
              if ((pass === 0) !== isAcc) continue;
              const sn = (s + 1) % SIDES;
              ctx.moveTo((rx[nOff + s] + rx[nOff + sn]) * 0.5, (ry[nOff + s] + ry[nOff + sn]) * 0.5);
              ctx.lineTo((rx[fOff + s] + rx[fOff + sn]) * 0.5, (ry[fOff + s] + ry[fOff + sn]) * 0.5);
              any = true;
            }
            if (any) {
              ctx.strokeStyle = pass === 0 ? pal.accent : pal.ring;
              ctx.stroke();
            }
          }
        }
      }

      // 2. Бегущие кольца глубины
      const rings = this._ringSprites[pal.idx];
      const rhythm = DEPTH_LAYERS[pal.idx].ringRhythm;
      for (let r = 1; r < rCount - 1; r++) {
        const z = rz[r];
        const radius = rRadArr[r] * focal / z;
        const strength = rhythm[rIdxArr[r] % rhythm.length];
        const isAccent = strength >= 0.75;
        const off = r * SIDES;
        ctx.globalAlpha = (1 - z / FAR_Z) * strength * (0.72 + beat * 0.24);
        if (radius > Math.min(cx, cy) * 1.5) {
          // Крупные кольца у камеры дешевле рисовать тонким контуром.
          ctx.strokeStyle = isAccent ? (pal.reactor ? pal.core : pal.accent) : pal.ring;
          ctx.lineWidth = Math.max(1, focal / z * (isAccent ? 0.052 : 0.025));
          ctx.beginPath();
          ctx.moveTo(rx[off], ry[off]);
          for (let side = 1; side < SIDES; side++) ctx.lineTo(rx[off + side], ry[off + side]);
          ctx.closePath();
          ctx.stroke();
        } else {
          const extent = radius * 96 / 88;
          ctx.save();
          ctx.translate(rx[off] - cosS[0] * radius, ry[off] - sinS[0] * radius);
          ctx.rotate(twist);
          ctx.drawImage(rings[isAccent ? 1 : 0], -extent, -extent, extent * 2, extent * 2);
          ctx.restore();
        }
      }

      // 3. Изогнутые продольные рёбра
      ctx.strokeStyle = pal.rib;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let s = 0; s < SIDES; s++) {
        ctx.moveTo(rx[s], ry[s]);
        for (let r = 1; r < rCount; r++) ctx.lineTo(rx[r * SIDES + s], ry[r * SIDES + s]);
      }
      ctx.stroke();

      // 4. Кэшированный глубинный туман (без createRadialGradient каждый кадр)
      const farR = rRadArr[rCount - 1];
      const fogCenter = this.project(0, 0, FAR_Z, cx, cy, focal);
      const fogR = Math.max(24, farR * (focal / FAR_Z) * 3.8);
      ctx.globalAlpha = 1;
      ctx.drawImage(this.getFogSprite(DEPTH_LAYERS[pal.idx].fog), fogCenter.x - fogR, fogCenter.y - fogR, fogR * 2, fogR * 2);
    }

    drawFallStreaks(ctx, cx, cy, focal, frame, pal) {
      const nitro = frame.nitroTimer > 0;
      ctx.save();
      ctx.strokeStyle = nitro ? "#ffd86b" : pal.streak;
      ctx.globalAlpha = nitro ? 0.36 : 0.18;
      ctx.lineWidth = nitro ? 1.8 : 1.15;
      ctx.beginPath();
      for (let i = 0; i < this.streaks.length; i++) {
        const st = this.streaks[i];
        const z = NEAR_Z + (((st.offset - this.distance * 1.45) % 36) + 36) % 36;
        const zEnd = z + (nitro ? 3.4 : 2.1);
        const r0 = this.getRadiusAt(this.distance + (z - PLAYER_Z)) * st.radialFrac;
        const r1 = this.getRadiusAt(this.distance + (zEnd - PLAYER_Z)) * st.radialFrac;
        const a = st.angle + this.cam.twist;
        const p0 = this.project(Math.cos(a) * r0, Math.sin(a) * r0, z, cx, cy, focal);
        const p1 = this.project(Math.cos(a) * r1, Math.sin(a) * r1, zEnd, cx, cy, focal);
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    getPillarSprite(sides, color, danger = false) {
      const key = sides + color + danger;
      const cached = this._pillarSprites.get(key);
      if (cached) return cached;
      const sprite = document.createElement("canvas");
      sprite.width = sprite.height = 96;
      const g = sprite.getContext("2d");
      g.translate(48, 48);
      const outline = radius => {
        g.beginPath();
        for (let i = 0; i < sides; i++) {
          const a = i * TAU / sides + Math.PI * 0.25;
          const x = Math.cos(a) * radius;
          const y = Math.sin(a) * radius;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
      };
      outline(40);
      g.fillStyle = danger ? "#3a0716" : "#150826";
      g.fill();
      g.strokeStyle = color;
      g.lineWidth = danger ? 6 : 4;
      g.stroke();
      outline(22.4);
      g.strokeStyle = "#ffffff88";
      g.lineWidth = 2;
      g.stroke();
      g.beginPath();
      g.arc(0, 0, 8, 0, TAU);
      g.fillStyle = danger ? "#ff8fa8" : "#ffffff";
      g.fill();
      // После смены палитры старые спрайты живут только у оставшихся в кадре объектов.
      if (this._pillarSprites.size >= 32) this._pillarSprites.delete(this._pillarSprites.keys().next().value);
      this._pillarSprites.set(key, sprite);
      return sprite;
    }

    drawItem(ctx, it, z, cx, cy, focal, frame, danger = false) {
      const farFade = smoothstep((FAR_Z - z) / (FAR_Z * 0.38));
      const nearFade = clamp((z - NEAR_Z) / 1.0, 0, 1);
      const alpha = farFade * nearFade;
      if (alpha <= 0.01) return;
      const dPulse = danger ? (0.55 + 0.45 * Math.sin(frame.time * 22)) : 0;

      if (it.type === "coin") {
        const pos = this.project(it.x, it.y, z, cx, cy, focal);
        const r = pos.scale * 0.48;
        const spin = 0.28 + 0.72 * Math.abs(Math.cos(frame.time * 3.5 + it.d));
        ctx.globalAlpha = alpha;
        if (this.coinSprite) {
          ctx.drawImage(this.coinSprite, pos.x - r * spin, pos.y - r, r * 2 * spin, r * 2);
        } else {
          ctx.fillStyle = "#ffd15b";
          ctx.beginPath();
          ctx.ellipse(pos.x, pos.y, r * spin, r, 0, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        return;
      }

      if (it.type === "shield" || it.type === "magnet" || it.type === "nitro") {
        const bob = Math.sin(frame.time * 4.8 + it.d) * 0.14;
        const pos = this.project(it.x, it.y + bob, z, cx, cy, focal);
        const r = pos.scale * 0.78;
        ctx.globalAlpha = alpha;
        const spr = this.powerupSprites?.[it.type];
        if (spr) ctx.drawImage(spr, pos.x - r, pos.y - r, r * 2, r * 2);
        ctx.globalAlpha = 1;
        return;
      }

      if (it.type === "pillar" || it.type === "mover") {
        const frontZ = Math.max(NEAR_Z, z - (it.depth || 1.6) * 0.5);
        const pos = this.project(it.x, it.y, frontZ, cx, cy, focal);
        const radius = it.r * pos.scale * 1.2;
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(it.rot || 0);
        ctx.globalAlpha = alpha * (danger ? 0.78 + dPulse * 0.22 : 1);
        ctx.drawImage(danger ? it.dangerSprite : it.sprite, -radius, -radius, radius * 2, radius * 2);
        ctx.restore();
        return;
      }

      if (it.type === "beam") {
        // Объёмная 3D-балка (передний + задний край)
        const halfD = (it.depth || 1.1) * 0.5;
        const frontZ = Math.max(NEAR_Z, z - halfD);
        const backZ = z + halfD;
        const paF = this.project(it.ax, it.ay, frontZ, cx, cy, focal);
        const pbF = this.project(it.bx, it.by, frontZ, cx, cy, focal);
        const paB = this.project(it.ax, it.ay, backZ, cx, cy, focal);
        const pbB = this.project(it.bx, it.by, backZ, cx, cy, focal);
        const lw = Math.max(3, it.thick * 2 * paF.scale);
        const col = danger ? "#ff1e4d" : (it.color || "#ff2bd6");

        ctx.save();
        ctx.lineCap = "round";
        // Объёмная глубина балки
        ctx.globalAlpha = alpha * 0.34;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(paF.x, paF.y); ctx.lineTo(pbF.x, pbF.y);
        ctx.lineTo(pbB.x, pbB.y); ctx.lineTo(paB.x, paB.y);
        ctx.closePath();
        ctx.fill();

        ctx.globalAlpha = alpha * (danger ? 0.52 * dPulse : 0.32);
        ctx.strokeStyle = col;
        ctx.lineWidth = lw * (danger ? 2.1 : 1.65);
        ctx.beginPath();
        ctx.moveTo(paF.x, paF.y);
        ctx.lineTo(pbF.x, pbF.y);
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = "#1b092c";
        ctx.lineWidth = lw;
        ctx.stroke();

        ctx.strokeStyle = danger && dPulse > 0.78 ? "#ffffff" : col;
        ctx.lineWidth = Math.max(1.8, lw * (danger ? 0.58 : 0.44));
        ctx.stroke();

        ctx.strokeStyle = "#ffffffdd";
        ctx.lineWidth = Math.max(1, lw * 0.14);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (it.type === "gate") {
        // НОВОЕ: Смыкающийся шлюз — две массивные створки с неоновой кромкой
        const R = it.radius || this.getRadiusAt(it.d);
        const halfGap = this.getGateHalfGap(it);
        const col = danger ? "#ff1e4d" : (it.color || "#ff9f43");
        const span = R * 1.15;

        ctx.save();
        // Обрезаем створки по круглому сечению трубы
        ctx.beginPath();
        const twist = this.cam.twist;
        for (let s = 0; s < SIDES; s++) {
          const a = twist + (s / SIDES) * TAU;
          const pt = this.project(Math.cos(a) * R, Math.sin(a) * R, z, cx, cy, focal);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();
        ctx.clip();

        for (const side of [-1, 1]) {
          const innerOff = it.centerOffset + side * halfGap;
          const outerOff = it.centerOffset + side * (R * 1.35);
          const p0 = this.project(it.nx * innerOff - it.tx * span, it.ny * innerOff - it.ty * span, z, cx, cy, focal);
          const p1 = this.project(it.nx * innerOff + it.tx * span, it.ny * innerOff + it.ty * span, z, cx, cy, focal);
          const p2 = this.project(it.nx * outerOff + it.tx * span, it.ny * outerOff + it.ty * span, z, cx, cy, focal);
          const p3 = this.project(it.nx * outerOff - it.tx * span, it.ny * outerOff - it.ty * span, z, cx, cy, focal);

          ctx.globalAlpha = alpha * (danger ? 0.86 : 0.76);
          ctx.fillStyle = danger ? "#3a0718" : "#1c0e2a";
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
          ctx.closePath();
          ctx.fill();

          // Светящаяся кромка створки
          ctx.globalAlpha = alpha * (danger ? 0.55 * dPulse : 0.35);
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(4, p0.scale * 0.16);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
          ctx.stroke();

          ctx.globalAlpha = alpha;
          ctx.strokeStyle = danger && dPulse > 0.75 ? "#ffffff" : col;
          ctx.lineWidth = Math.max(2, p0.scale * 0.065);
          ctx.stroke();

          ctx.strokeStyle = "#ffffffdd";
          ctx.lineWidth = Math.max(1, p0.scale * 0.02);
          ctx.stroke();
        }
        ctx.restore();
        return;
      }

      if (it.type === "lasergrid") {
        // НОВОЕ: Лазерная сетка — сначала пунктир-телеграф, затем яркие смертельные лучи
        const distAhead = it.d - this.distance;
        const active = distAhead <= 28;
        const col = danger ? "#ff1e4d" : (it.color || "#ff2a5f");
        const pulse = 0.65 + 0.35 * Math.sin(frame.time * 26);

        ctx.save();
        ctx.lineCap = "round";
        for (let k = 0; k < it.lines.length; k++) {
          const ln = it.lines[k];
          const pa = this.project(ln.ax, ln.ay, z, cx, cy, focal);
          const pb = this.project(ln.bx, ln.by, z, cx, cy, focal);
          if (!active) {
            ctx.globalAlpha = alpha * 0.55 * pulse;
            ctx.strokeStyle = "#ffd15b";
            ctx.lineWidth = Math.max(1.4, pa.scale * 0.04);
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            const lw = Math.max(2.5, it.thick * 2 * pa.scale);
            ctx.globalAlpha = alpha * 0.42 * pulse;
            ctx.strokeStyle = col;
            ctx.lineWidth = lw * 2.2;
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
            ctx.stroke();

            ctx.globalAlpha = alpha;
            ctx.strokeStyle = col;
            ctx.lineWidth = lw * 0.72;
            ctx.stroke();

            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = Math.max(1.2, lw * 0.24);
            ctx.stroke();
          }
        }
        ctx.restore();
        return;
      }

      if (it.type === "aperture") {
        const hole = this.project(it.hx, it.hy, z, cx, cy, focal);
        const hr = it.hr * hole.scale;
        const twist = this.cam.twist;
        const R = it.radius || this.getRadiusAt(it.d);

        ctx.save();
        ctx.beginPath();
        for (let s = 0; s < SIDES; s++) {
          const a = twist + (s / SIDES) * TAU;
          const pt = this.project(Math.cos(a) * R, Math.sin(a) * R, z, cx, cy, focal);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();
        if (hr > 1) {
          ctx.moveTo(hole.x + hr, hole.y);
          ctx.arc(hole.x, hole.y, hr, 0, TAU, true);
        }

        ctx.globalAlpha = alpha * (danger ? 0.82 : 0.74);
        ctx.fillStyle = danger ? "#3a0718" : "#220824";
        ctx.fill("evenodd");

        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = danger ? "#ff1e4d" : (it.color || "#ff3b5c");
        ctx.lineWidth = Math.max(1.5, hole.scale * (danger ? 0.08 : 0.05));
        ctx.beginPath();
        for (let s = 0; s <= SIDES; s++) {
          const a = twist + (s / SIDES) * TAU;
          const pt = this.project(Math.cos(a) * R, Math.sin(a) * R, z, cx, cy, focal);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();

        // Вращающееся сегментированное кольцо-ориентир вокруг окна
        const ringCol = danger ? (dPulse > 0.7 ? "#ff1e4d" : "#ffd15b") : "#78f5ff";
        ctx.strokeStyle = ringCol;
        ctx.globalAlpha = alpha * (danger ? 0.55 * dPulse : 0.35);
        ctx.lineWidth = Math.max(4, hole.scale * 0.16);
        ctx.beginPath();
        ctx.arc(hole.x, hole.y, hr, 0, TAU);
        ctx.stroke();

        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(1.8, hole.scale * 0.06);
        ctx.stroke();

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(1, hole.scale * 0.02);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (it.type === "turbine") {
        const R = it.radius || this.getRadiusAt(it.d);
        const halfD = (it.depth || 1.2) * 0.5;
        const frontZ = Math.max(NEAR_Z, z - halfD);
        const backZ = z + halfD;
        const hubF = this.project(0, 0, frontZ, cx, cy, focal);
        const hubB = this.project(0, 0, backZ, cx, cy, focal);
        const col = danger ? "#ff1e4d" : (it.color || "#ff9f43");
        const lw = Math.max(3, it.thick * 2 * hubF.scale);
        const step = TAU / it.blades;

        ctx.save();
        ctx.lineCap = "round";
        for (let b = 0; b < it.blades; b++) {
          const a = it.rot + b * step;
          const tipF = this.project(Math.cos(a) * R, Math.sin(a) * R, frontZ, cx, cy, focal);
          const tipB = this.project(Math.cos(a) * R, Math.sin(a) * R, backZ, cx, cy, focal);

          // 3D-грань лопасти
          ctx.globalAlpha = alpha * 0.34;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(hubF.x, hubF.y); ctx.lineTo(tipF.x, tipF.y);
          ctx.lineTo(tipB.x, tipB.y); ctx.lineTo(hubB.x, hubB.y);
          ctx.closePath();
          ctx.fill();

          ctx.globalAlpha = alpha * (danger ? 0.5 * dPulse : 0.3);
          ctx.strokeStyle = col;
          ctx.lineWidth = lw * (danger ? 2.1 : 1.6);
          ctx.beginPath();
          ctx.moveTo(hubF.x, hubF.y);
          ctx.lineTo(tipF.x, tipF.y);
          ctx.stroke();

          ctx.globalAlpha = alpha * 0.94;
          ctx.strokeStyle = "#220c14";
          ctx.lineWidth = lw;
          ctx.stroke();

          ctx.strokeStyle = danger && dPulse > 0.78 ? "#ffffff" : col;
          ctx.lineWidth = Math.max(1.6, lw * (danger ? 0.56 : 0.42));
          ctx.stroke();

          ctx.strokeStyle = "#fff5e0";
          ctx.lineWidth = Math.max(1, lw * 0.14);
          ctx.stroke();
        }

        const hr = it.hubR * hubF.scale;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#1c091c";
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1.6, hubF.scale * 0.055);
        ctx.beginPath();
        ctx.arc(hubF.x, hubF.y, hr, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffffcc";
        ctx.beginPath();
        ctx.arc(hubF.x, hubF.y, Math.max(1.5, hr * 0.25), 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    drawTrail(ctx, cx, cy, focal, skin, frame) {
      if (this.trail.length < 2) return;
      const offset = PLAYER_Z - this.distance;
      const col = frame.nitroTimer > 0 ? "#ffd15b" : skin.light;
      ctx.save();
      ctx.lineCap = "round";
      for (let i = 1; i < this.trail.length; i++) {
        const a = this.trail[i - 1];
        const b = this.trail[i];
        const za = offset + a.d;
        const zb = offset + b.d;
        if (za <= NEAR_Z || zb <= NEAR_Z) continue;
        const pa = this.project(a.x, a.y, za, cx, cy, focal);
        const pb = this.project(b.x, b.y, zb, cx, cy, focal);
        const frac = i / this.trail.length;
        ctx.strokeStyle = col;
        ctx.globalAlpha = frac * 0.68;
        ctx.lineWidth = 1.5 + frac * 6.5;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawPlayer(ctx, cx, cy, focal, frame, drawShipModel) {
      const p = this.player;
      const crash = clamp(frame.crashTime / 1.05, 0, 1);
      if (crash >= 0.96 || !frame.ship) return;

      const blink = frame.invulnTimer > 0 && frame.nitroTimer <= 0
        ? (0.42 + 0.58 * Math.abs(Math.sin(frame.time * 24)))
        : 1;
      const pos = this.project(p.x, p.y, PLAYER_Z, cx, cy, focal);
      const shipW = pos.scale * 1.46;

      ctx.save();
      ctx.globalAlpha = (1 - crash * 0.88) * blink;
      drawShipModel(ctx, pos.x, pos.y, shipW, frame.ship, {
        yaw: p.bank * 0.34 + crash * 2.1,
        roll: -p.bank * 0.72 + crash * 3.6,
        pitch: -0.18 + p.pitch * 0.38 + crash * 2.0,
        view: 0,
        thrust: (1 - crash) * (frame.nitroTimer > 0 ? 1.35 : 0.92),
        time: frame.time
      });

      if (crash === 0 && (frame.shield || frame.magnetTimer > 0)) {
        ctx.globalCompositeOperation = "lighter";
        if (frame.magnetTimer > 0) {
          ctx.strokeStyle = "#ff5fd2";
          ctx.lineWidth = 2;
          const mp = (frame.time * 1.9) % 1;
          ctx.globalAlpha = (1 - mp) * 0.5;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, shipW * (0.45 + mp * 0.5), 0, TAU);
          ctx.stroke();
        }
        if (frame.shield) {
          ctx.globalAlpha = 0.85;
          ctx.strokeStyle = "#42f5ff";
          ctx.fillStyle = "#42f5ff1a";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, shipW * 0.62, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.restore();
    }

    drawHud(ctx, w, h, frame, pal) {
      const ins = frame.safeInsets || { top: 0, left: 0, right: 0, bottom: 0 };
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

      ctx.textAlign = "right";
      ctx.fillStyle = "#e8f6ff";
      ctx.fillText(`Рекорд ${frame.best}`, w - padRight, padTop);
      let rightY = padTop + fs * 0.82;
      if (this.portalMode) {
        const remM = Math.max(0, Math.ceil(this.portalLength - this.distance));
        const prog = clamp(this.distance / Math.max(1, this.portalLength), 0, 1);
        ctx.fillStyle = "#ffd86b";
        ctx.fillText(`🌀 360° ×2 · ${remM} м`, w - padRight, rightY);
        const barW = Math.min(w * 0.24, 130);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW, 4.5);
        ctx.fillStyle = "#c04aff";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW * prog, 4.5);
        rightY += subFs * 1.75;
      } else if (this.goal > 0) {
        const shownDist = Math.min(Math.floor(this.distance), this.goal);
        const prog = clamp(this.distance / Math.max(1, this.goal), 0, 1);
        ctx.fillStyle = pal.ring;
        ctx.fillText(`${shownDist} / ${this.goal} м`, w - padRight, rightY);
        const barW = Math.min(w * 0.24, 130);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW, 4.5);
        ctx.fillStyle = pal.ring;
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW * prog, 4.5);
        rightY += subFs * 1.75;
      } else {
        ctx.fillStyle = pal.ring;
        ctx.fillText(`Глубина ${Math.floor(this.distance)} м`, w - padRight, rightY);
        rightY += subFs * 1.3;
        ctx.fillStyle = pal.accent;
        ctx.fillText(pal.name, w - padRight, rightY);
      }
      if (this.getRadiusAt(this.distance + 18) < BASE_RADIUS - 0.45 && frame.state === "playing") {
        rightY += subFs * 1.3;
        ctx.fillStyle = "#ffd15b";
        ctx.fillText("⚠ СУЖЕНИЕ", w - padRight, rightY);
      }

      if (this.drag.active && frame.state === "playing" && this.container) {
        const rect = this.container.getBoundingClientRect();
        const tx = this.drag.lastX - rect.left;
        const ty = this.drag.lastY - rect.top;
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = "#78f5ff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tx, ty, 24, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = "#78f5ff";
        ctx.beginPath();
        ctx.arc(tx, ty, 5, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ==================== Встроенный сегмент «Туннель 360°» (10 дорожек по кругу со стандартной генерацией) ==================== */
  const TUBE_LANES = 10;
  const TUBE_SECTOR = TAU / TUBE_LANES;
  const TUBE_RADIUS = 4.2;
  const TUBE_NEAR_Z = 1.25;
  const TUBE_FAR_Z = 82;
  const TUBE_PLAYER_Z = 7.0;
  const wrapAngleDiff = (from, to) => ((to - from + Math.PI) % TAU + TAU) % TAU - Math.PI;

  const TUBE_OBS_SPECS = {
    step:    { y0: 0,    y1: 0.48, depth: 3.0, color: "#38efff" },
    barrier: { y0: 0,    y1: 0.9,  depth: 1.1, color: "#ff9f43" },
    beam:    { y0: 0.62, y1: 2.15, depth: 1.1, color: "#c04aff" },
    block:   { y0: 0,    y1: 2.55, depth: 1.25, color: "#ff3b5c" }
  };

  const TUBE_SPRITE_SCALE = 32;
  const tubeObstacleSprites = {};
  for (const [type, spec] of Object.entries(TUBE_OBS_SPECS)) {
    const a = TUBE_SECTOR * 0.46;
    const c = Math.cos(a), sin = Math.sin(a);
    const outer = TUBE_RADIUS - spec.y0;
    const inner = TUBE_RADIUS - spec.y1;
    const halfW = Math.ceil((TUBE_RADIUS * sin + 0.12) * TUBE_SPRITE_SCALE);
    const minY = Math.floor((inner * c - 0.12) * TUBE_SPRITE_SCALE);
    const maxY = Math.ceil((TUBE_RADIUS * c + 0.12) * TUBE_SPRITE_SCALE);
    const canvas = document.createElement("canvas");
    canvas.width = halfW * 2;
    canvas.height = maxY - minY;
    const g = canvas.getContext("2d");
    g.setTransform(TUBE_SPRITE_SCALE, 0, 0, TUBE_SPRITE_SCALE, halfW, -minY);
    g.strokeStyle = spec.color;
    g.lineWidth = 0.05;
    if (type === "beam") {
      g.globalAlpha = 0.65;
      g.beginPath();
      g.moveTo(-TUBE_RADIUS * sin, TUBE_RADIUS * c);
      g.lineTo(-outer * sin, outer * c);
      g.moveTo(TUBE_RADIUS * sin, TUBE_RADIUS * c);
      g.lineTo(outer * sin, outer * c);
      g.stroke();
      g.globalAlpha = 1;
    }
    g.beginPath();
    g.moveTo(-outer * sin, outer * c);
    g.lineTo(outer * sin, outer * c);
    g.lineTo(inner * sin, inner * c);
    g.lineTo(-inner * sin, inner * c);
    g.closePath();
    const face = g.createLinearGradient(0, inner * c, 0, outer * c);
    face.addColorStop(0, spec.color + "9c");
    face.addColorStop(1, "#190c2b");
    g.fillStyle = face;
    g.fill();
    g.stroke();
    g.strokeStyle = "#ffffffdd";
    g.lineWidth = type === "block" ? 0.026 : 0.065;
    g.beginPath();
    g.moveTo(-inner * sin, inner * c);
    g.lineTo(inner * sin, inner * c);
    g.stroke();
    tubeObstacleSprites[type] = { canvas, x: -halfW / TUBE_SPRITE_SCALE, y: minY / TUBE_SPRITE_SCALE,
      w: canvas.width / TUBE_SPRITE_SCALE, h: canvas.height / TUBE_SPRITE_SCALE };
  }

  function drawTubeObstacleSprite(ctx, type, cx, cy, angle, scale, alpha) {
    const sprite = tubeObstacleSprites[type];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite.canvas, sprite.x * scale, sprite.y * scale, sprite.w * scale, sprite.h * scale);
    ctx.restore();
  }

  class Tube360Section {
    constructor() {
      const shared = window.NG?.createSharedSprites ? window.NG.createSharedSprites() : null;
      this.coinSprite = shared ? shared.coin : null;
      this.powerupSprites = shared ? shared.powerups : null;
      this.reset();
      this._farItems = [];
      this._nearItems = [];
      this._itemPool = [];
      this._coreSprite = null;
      this._fogSprite = null;
      this._wallCos = new Float64Array(TUBE_LANES + 1);
      this._wallSin = new Float64Array(TUBE_LANES + 1);
      this._wallNear = Array.from({ length: TUBE_LANES + 1 }, () => ({ x: 0, y: 0 }));
      this._wallFar = Array.from({ length: TUBE_LANES + 1 }, () => ({ x: 0, y: 0 }));
    }

    reset({ perk = "classic", length = 300, startLane = 0 } = {}) {
      this.perk = perk || "classic";
      this.time = 0;
      this.distance = 0;
      this.length = length;
      this.speed = 14;
      const lane = ((startLane % TUBE_LANES) + TUBE_LANES) % TUBE_LANES;
      this.player = {
        lane,
        targetAngle: lane * TUBE_SECTOR,
        camAngle: lane * TUBE_SECTOR,
        shipAngle: lane * TUBE_SECTOR,
        bank: 0,
        y: 0,
        vy: 0,
        isAirborne: false,
        sliding: false,
        slideTimer: 0,
        slideBlend: 0,
        slideOnLanding: false,
        trickTime: null,
        trickDuration: 0.48,
        flightRate: 1
      };
      this.items = [];
      this.particles = [];
      this.popups = [];
      this.trail = [];
      this.nextRowD = 30;
      this.rowIndex = 0;
      this.lastPowerupRow = 0;
      this.lastSafeLane = lane;
      this.sparkTimer = 0;
    }

    prewarm(speed = 18) {
      while (this.nextRowD < TUBE_FAR_Z && this.nextRowD <= this.length - 36) {
        this.spawnRow(speed);
      }
    }

    syncEntryLane(startLane = 0) {
      const lane = ((startLane % TUBE_LANES) + TUBE_LANES) % TUBE_LANES;
      this.player.lane = lane;
      this.player.targetAngle = lane * TUBE_SECTOR;
      this.player.camAngle = lane * TUBE_SECTOR;
      this.player.shipAngle = lane * TUBE_SECTOR;
      this.player.bank = 0;
    }

    revive(grace = 2.0) {
      this.items = this.items.filter(
        (it) => it.type === "coin" || it.type === "shield" || it.type === "magnet" || it.type === "nitro" || it.d > this.distance + 28
      );
      this.nextRowD = Math.max(this.nextRowD, this.distance + 30);
      const p = this.player;
      p.y = 0;
      p.vy = 0;
      p.isAirborne = false;
      p.sliding = false;
      p.slideTimer = 0;
      p.slideBlend = 0;
      p.slideOnLanding = false;
      p.trickTime = null;
      p.flightRate = 1;
      p.bank = 0;
      this.trail.length = 0;
      this.addPopup("Второй шанс!", "#ffd15b");
      return grace;
    }

    addPopup(text, color = "#78f5ff") {
      if (this.popups.length >= 8) this.popups.shift();
      this.popups.push({ text, color, age: 0 });
    }

    spawnBurst(angle, radial, d, color, count = 12) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + Math.random() * 0.4;
        const spd = 1.6 + Math.random() * 4.2;
        this.particles.push({
          angle,
          radial,
          d,
          va: Math.cos(a) * spd * 0.35,
          vr: Math.sin(a) * spd,
          vd: (Math.random() - 0.3) * 5,
          life: 0.42 + Math.random() * 0.25,
          age: 0,
          size: 2.4 + Math.random() * 3.2,
          color
        });
      }
    }

    moveLeft() {
      const p = this.player;
      p.lane = (p.lane + 1) % TUBE_LANES;
      p.targetAngle = p.lane * TUBE_SECTOR;
      p.bank = -1;
    }

    moveRight() {
      const p = this.player;
      p.lane = (p.lane + TUBE_LANES - 1) % TUBE_LANES;
      p.targetAngle = p.lane * TUBE_SECTOR;
      p.bank = 1;
    }

    jump() {
      const p = this.player;
      const cfg = window.NG?.CONFIG?.player || { jumpVelocity: 11.4, gravity: 32, trickDuration: 0.48, trickFlightMultiplier: 1.24 };
      if (!p.isAirborne) {
        p.isAirborne = true;
        p.vy = cfg.jumpVelocity;
        p.sliding = false;
        p.slideTimer = 0;
        p.slideOnLanding = false;
        p.trickTime = null;
        p.flightRate = 1;
        return "jump";
      }
      if (p.trickTime === null && !p.slideOnLanding && p.y > 0.25) {
        p.trickTime = 0;
        p.trickDuration = cfg.trickDuration || 0.48;
        p.flightRate = 0.82;
        return "trick";
      }
      return null;
    }

    slide() {
      const p = this.player;
      const cfg = window.NG?.CONFIG?.player || { fastFallVelocity: 22, slideDuration: 0.65 };
      if (p.isAirborne) {
        p.vy = Math.min(p.vy, -(cfg.fastFallVelocity || 22));
        p.flightRate = 1;
        p.slideOnLanding = true;
        return "fastFall";
      }
      p.sliding = true;
      p.slideTimer = cfg.slideDuration || 0.65;
      p.slideOnLanding = false;
      return "slide";
    }

    spawnRow(speed) {
      const d = this.nextRowD;
      if (d > this.length - 36) {
        this.nextRowD = this.length + 100;
        return;
      }
      this.rowIndex++;
      const gap = Math.max(17.0, Math.min(38, speed * 1.08));

      // Выбираем безопасную дорожку рядом с предыдущей (сдвиг -1, 0 или +1 по кругу)
      const shift = Math.floor(Math.random() * 3) - 1;
      const freeLane = (this.lastSafeLane + shift + TUBE_LANES) % TUBE_LANES;
      const freeSet = new Set([freeLane]);
      // Оставляем 2–4 свободные дорожки из 10, остальные заполняем стандартными препятствиями классики
      const extraFree = 1 + Math.floor(Math.random() * 3);
      while (freeSet.size < 1 + extraFree) {
        freeSet.add(Math.floor(Math.random() * TUBE_LANES));
      }

      const kinds = ["step", "barrier", "beam", "block"];
      for (let l = 0; l < TUBE_LANES; l++) {
        if (freeSet.has(l)) continue;
        const type = kinds[Math.floor(Math.random() * kinds.length)];
        const spec = TUBE_OBS_SPECS[type];
        this.items.push({
          type,
          lane: l,
          d,
          angle: l * TUBE_SECTOR,
          y0: spec.y0,
          y1: spec.y1,
          depth: spec.depth,
          color: spec.color,
          taken: false,
          nearMissed: false
        });
      }

      // Линия монет по свободной дорожке (как в классике)
      if (Math.random() < 0.72) {
        for (let k = 0; k < 4; k++) {
          const cd = d + gap * 0.16 + k * 1.65;
          if (cd > this.length - 14) break;
          this.items.push({
            type: "coin",
            lane: freeLane,
            d: cd,
            angle: freeLane * TUBE_SECTOR,
            y: 0.55,
            taken: false
          });
        }
      }

      // Периодический бонус на свободной дорожке
      if (this.rowIndex - this.lastPowerupRow >= 4 && d + gap * 0.55 < this.length - 22 && Math.random() < 0.4) {
        const pKinds = ["shield", "magnet", "nitro"];
        const pKind = pKinds[Math.floor(Math.random() * pKinds.length)];
        this.items.push({
          type: pKind,
          lane: freeLane,
          d: d + gap * 0.55,
          angle: freeLane * TUBE_SECTOR,
          y: 0.65,
          taken: false
        });
        this.lastPowerupRow = this.rowIndex;
      }

      this.lastSafeLane = freeLane;
      this.nextRowD = d + gap;
    }

    update(dt, opts = {}) {
      const {
        baseSpeed = 14,
        shield = false,
        magnetActive = false,
        nitroActive = false,
        invulnActive = false,
        microMagnet = false
      } = opts;

      const cfg = window.NG?.CONFIG?.player || { gravity: 32, height: 1.0, slideHeight: 0.45, slideDuration: 0.65 };
      this.time += dt;
      const speed = baseSpeed + (nitroActive ? 6.0 : 0);
      this.speed = speed;
      const prevD = this.distance;
      this.distance += speed * dt;
      const distanceDelta = this.distance - prevD;

      while (this.nextRowD < this.distance + TUBE_FAR_Z && this.nextRowD <= this.length - 36) {
        this.spawnRow(speed);
      }

      const p = this.player;
      const turnRate = this.perk === "bike" ? 18 : 14;
      const diff = wrapAngleDiff(p.camAngle, p.targetAngle);
      p.camAngle += diff * (1 - Math.exp(-turnRate * dt));
      p.shipAngle = p.camAngle;

      p.bank *= Math.exp(-10 * dt);
      if (Math.abs(p.bank) < 0.004) p.bank = 0;

      // Физика прыжка, кувырка и подката (как в классике)
      let landed = false;
      let landedTrick = false;
      let landImpact = 0;

      if (p.isAirborne) {
        if (p.trickTime !== null && p.trickTime < p.trickDuration) {
          p.trickTime = Math.min(p.trickDuration, p.trickTime + dt);
        }
        const fDt = dt * p.flightRate;
        const grav = cfg.gravity * (this.perk === "ufo" ? 0.85 : 1);
        p.y += p.vy * fDt - 0.5 * grav * fDt * fDt;
        p.vy -= grav * fDt;
        if (p.y <= 0) {
          landed = true;
          landedTrick = p.trickTime !== null && p.trickTime >= p.trickDuration - 0.03;
          landImpact = clamp(-p.vy / 12, 0, 1);
          p.y = 0;
          p.vy = 0;
          p.isAirborne = false;
          p.trickTime = null;
          p.flightRate = 1;
          if (p.slideOnLanding) {
            p.sliding = true;
            p.slideTimer = cfg.slideDuration || 0.65;
            p.slideOnLanding = false;
          }
        }
      } else if (p.sliding) {
        p.slideTimer -= dt;
        if (p.slideTimer <= 0) {
          p.slideTimer = 0;
          p.sliding = false;
        }
      }
      const slideTarget = p.sliding ? 1 : 0;
      p.slideBlend += (slideTarget - p.slideBlend) * (1 - Math.exp(-16 * dt));

      const playerRadial = TUBE_RADIUS - 0.42 - p.y;
      const pHeight = p.sliding ? (cfg.slideHeight || 0.45) : (cfg.height || 1.0);

      this.trail.push({ angle: p.shipAngle, radial: playerRadial, d: this.distance, t: this.time });
      if (this.trail.length > 20) this.trail.shift();

      this.sparkTimer += dt;
      if (this.sparkTimer >= 0.05) {
        this.sparkTimer = 0;
        this.particles.push({
          angle: p.shipAngle + (Math.random() - 0.5) * 0.1,
          radial: playerRadial,
          d: this.distance - 0.3,
          va: (Math.random() - 0.5) * 0.35,
          vr: (Math.random() - 0.5) * 0.5,
          vd: -speed * 0.35,
          life: 0.24,
          age: 0,
          size: 2.2,
          color: nitroActive ? "#ffd15b" : "#78f5ff"
        });
      }

      let coinsCollected = 0;
      let pickedPowerup = null;
      let nearMiss = false;
      let crashed = false;
      let shieldSaved = false;
      let smashed = false;

      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;

        if (it.type === "coin") {
          const dz = it.d - this.distance;
          if ((magnetActive || microMagnet) && dz >= -1.5 && dz <= (magnetActive ? 16 : 8)) {
            const adiff = Math.abs(wrapAngleDiff(it.angle, p.shipAngle));
            if (magnetActive || adiff <= TUBE_SECTOR * 1.45) {
              const pull = 1 - Math.exp(-(magnetActive ? 15 : 9) * dt);
              it.angle += wrapAngleDiff(it.angle, p.shipAngle) * pull;
              it.y += (p.y + 0.4 - it.y) * pull;
            }
          }
          if (it.d >= prevD - 0.9 && it.d <= this.distance + 0.9) {
            if (Math.abs(wrapAngleDiff(it.angle, p.shipAngle)) < TUBE_SECTOR * 0.58 && Math.abs(it.y - (p.y + 0.45)) < 1.1) {
              it.taken = true;
              coinsCollected++;
              this.spawnBurst(it.angle, TUBE_RADIUS - 0.42 - it.y, it.d, "#ffd15b", 5);
            }
          }
          continue;
        }

        if (it.type === "shield" || it.type === "magnet" || it.type === "nitro") {
          if (it.d >= prevD - 1.0 && it.d <= this.distance + 1.0) {
            if (Math.abs(wrapAngleDiff(it.angle, p.shipAngle)) < TUBE_SECTOR * 0.62 && Math.abs(it.y - (p.y + 0.5)) < 1.35) {
              it.taken = true;
              pickedPowerup = it.type;
              this.spawnBurst(it.angle, TUBE_RADIUS - 0.42 - it.y, it.d, "#78f5ff", 10);
            }
          }
          continue;
        }

        // Стандартная проверка коллизий с учётом высоты прыжка (y) и подката (pHeight)
        const halfD = (it.depth || 1.2) * 0.5;
        if (it.d + halfD >= prevD - 0.3 && it.d - halfD <= this.distance + 0.3) {
          const adiff = Math.abs(wrapAngleDiff(it.angle, p.shipAngle));
          if (adiff < TUBE_SECTOR * 0.44) {
            const overlapY = p.y < it.y1 - 0.04 && (p.y + pHeight) > it.y0 + 0.04;
            if (overlapY) {
              if (invulnActive || nitroActive) {
                it.taken = true;
                smashed = true;
                this.spawnBurst(it.angle, TUBE_RADIUS - 0.7, it.d, "#ffd15b", 14);
              } else if (shield) {
                it.taken = true;
                shieldSaved = true;
                this.spawnBurst(it.angle, TUBE_RADIUS - 0.7, it.d, "#42f5ff", 16);
                this.addPopup("Щит спас!", "#42f5ff");
              } else {
                crashed = true;
                this.spawnBurst(p.shipAngle, playerRadial, this.distance, "#ff3b5c", 22);
                break;
              }
            } else if (!it.nearMissed && !invulnActive && (it.type === "barrier" || it.type === "beam")) {
              const closeOver = it.type === "barrier" && p.y >= it.y1 - 0.04 && p.y - it.y1 < 1.2;
              const underBeam = it.type === "beam" && (p.y + pHeight) <= it.y0 + 0.04;
              if (closeOver || underBeam) {
                it.nearMissed = true;
                nearMiss = true;
                this.addPopup("Впритирку +15", "#ff9f43");
              }
            }
          }
        }
      }

      const minD = this.distance - 6;
      let writeIdx = 0;
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (!it.taken && it.d > minD) this.items[writeIdx++] = it;
      }
      this.items.length = writeIdx;

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.age += dt;
        pt.angle += pt.va * dt;
        pt.radial += pt.vr * dt;
        pt.d += pt.vd * dt;
        if (pt.age >= pt.life) this.particles.splice(i, 1);
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        this.popups[i].age += dt;
        if (this.popups[i].age >= 0.95) this.popups.splice(i, 1);
      }

      const completed = !crashed && this.distance >= this.length;
      return {
        distanceDelta,
        speed,
        coinsCollected,
        pickedPowerup,
        nearMiss,
        landed,
        landedTrick,
        landImpact,
        shieldSaved,
        smashed,
        crashed,
        completed
      };
    }

    project(angle, radial, z, cx, cy, focal) {
      const rel = angle - this.player.camAngle + Math.PI * 0.5;
      const scale = focal / z;
      return {
        x: cx + Math.cos(rel) * radial * scale,
        y: cy + Math.sin(rel) * radial * scale,
        scale
      };
    }

    render(ctx, w, h, frame) {
      const { drawShipModel } = window.NG_MODELS;
      const skin = frame.skin || { light: "#38efff", accent: "#ff4ad7", body: "#173c64", exhaust: "#ffb04c" };
      const beat = frame.reducedMotion ? 0 : (frame.beatPulse || 0);

      ctx.setTransform(ctx.canvas.width / Math.max(1, w), 0, 0, ctx.canvas.height / Math.max(1, h), 0, 0);
      ctx.save();

      if (frame.shake > 0) {
        ctx.translate(Math.sin(frame.time * 110) * frame.shake * 7, Math.cos(frame.time * 90) * frame.shake * 5);
      }

      const cx = w * 0.5;
      const cy = h * 0.45;
      if (!frame.reducedMotion && Math.abs(this.player.bank) > 0.005) {
        ctx.translate(cx, cy);
        ctx.rotate(-this.player.bank * 0.065);
        ctx.translate(-cx, -cy);
      }
      const speedRatio = frame.reducedMotion ? 0 : smoothstep((this.speed - 14) / 22);
      const nitroWarp = frame.nitroTimer > 0 && !frame.reducedMotion ? 0.085 : 0;
      const focal = Math.min(w, h) * (0.82 / (1 + speedRatio * 0.055 + nitroWarp));

      const exitZ = TUBE_PLAYER_Z + (this.length - this.distance);
      const shellFarZ = clamp(exitZ, TUBE_NEAR_Z + 0.2, TUBE_FAR_Z);

      // Задний фон: глубина туннеля или открытое небо классической трассы за выходом
      const { sampleDayPalette } = window.NG;
      if (exitZ < TUBE_FAR_Z && sampleDayPalette) {
        const pal = sampleDayPalette(frame.dayPhase ?? 0.45, frame.level);
        const sky = ctx.createLinearGradient(0, 0, 0, cy);
        sky.addColorStop(0, pal.sky[0]);
        sky.addColorStop(0.55, pal.sky[2]);
        sky.addColorStop(1, pal.sky[3]);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, cy + 2);
        const gnd = ctx.createLinearGradient(0, cy, 0, h);
        gnd.addColorStop(0, pal.road[0]);
        gnd.addColorStop(0.45, pal.road[1]);
        gnd.addColorStop(1, pal.road[2]);
        ctx.fillStyle = gnd;
        ctx.fillRect(0, cy, w, h - cy);
        const roadEdgeL = cx - (focal / Math.max(2.5, exitZ)) * 2.2;
        const roadEdgeR = cx + (focal / Math.max(2.5, exitZ)) * 2.2;
        ctx.fillStyle = pal.road[1];
        ctx.beginPath();
        ctx.moveTo(cx - 2, cy);
        ctx.lineTo(cx + 2, cy);
        ctx.lineTo(roadEdgeR, h);
        ctx.lineTo(roadEdgeL, h);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = "#040311";
        ctx.fillRect(0, 0, w, h);
        if (!this._coreSprite) {
          const c = document.createElement("canvas");
          c.width = c.height = 128;
          const g = c.getContext("2d");
          const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
          grad.addColorStop(0, "#78f5ff55");
          grad.addColorStop(0.32, "#ff4ad72a");
          grad.addColorStop(0.7, "#1a0a3818");
          grad.addColorStop(1, "#04031100");
          g.fillStyle = grad;
          g.fillRect(0, 0, 128, 128);
          this._coreSprite = c;
        }
        const coreR = Math.min(w, h) * (0.22 + beat * 0.04) * 2.1;
        ctx.drawImage(this._coreSprite, cx - coreR, cy - coreR, coreR * 2, coreR * 2);
      }

      // 10 дорожек по кругу (десятиугольная труба)
      const segLen = window.NG_PERF?.halo === false ? 10 : 5;
      const base = Math.floor(this.distance / segLen);
      const frac = this.distance - base * segLen;

      const cos = this._wallCos;
      const sin = this._wallSin;
      const near = this._wallNear;
      const far = this._wallFar;
      const nearScale = focal / TUBE_NEAR_Z;
      const farScale = focal / shellFarZ;
      for (let lane = 0; lane <= TUBE_LANES; lane++) {
        const angle = (lane - 0.5) * TUBE_SECTOR - this.player.camAngle + Math.PI * 0.5;
        cos[lane] = Math.cos(angle) * TUBE_RADIUS;
        sin[lane] = Math.sin(angle) * TUBE_RADIUS;
        near[lane].x = cx + cos[lane] * nearScale;
        near[lane].y = cy + sin[lane] * nearScale;
        far[lane].x = cx + cos[lane] * farScale;
        far[lane].y = cy + sin[lane] * farScale;
      }
      for (let l = 0; l < TUBE_LANES; l++) {
        const p0n = near[l], p1n = near[l + 1];
        const p0f = far[l], p1f = far[l + 1];

        const isActive = l === this.player.lane;
        ctx.fillStyle = isActive
          ? "#183163ee"
          : (l % 2 === 0 ? "#080e26f2" : "#100c2ef2");
        ctx.beginPath();
        ctx.moveTo(p0n.x, p0n.y);
        ctx.lineTo(p1n.x, p1n.y);
        ctx.lineTo(p1f.x, p1f.y);
        ctx.lineTo(p0f.x, p0f.y);
        ctx.closePath();
        ctx.fill();

        // Световая направляющая полоса по центру активной и каждой 2-й дорожки
        if (isActive || l % 2 === 0) {
          const midA = l * TUBE_SECTOR;
          const mn = this.project(midA, TUBE_RADIUS, TUBE_NEAR_Z, cx, cy, focal);
          const mf = this.project(midA, TUBE_RADIUS, shellFarZ, cx, cy, focal);
          ctx.strokeStyle = isActive ? skin.light : "#3a5ca8";
          ctx.globalAlpha = isActive ? (0.34 + beat * 0.2) : 0.14;
          ctx.lineWidth = isActive ? 2.4 : 1.1;
          ctx.beginPath();
          ctx.moveTo(mn.x, mn.y);
          ctx.lineTo(mf.x, mf.y);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      for (let i = 0, z = segLen - frac; z < shellFarZ; i++, z += segLen) {
        if (z < TUBE_NEAR_Z) continue;
        const alpha = clamp(1 - z / TUBE_FAR_Z, 0, 1);
        const isAccent = ((base + i) & 3) === 0;
        ctx.strokeStyle = isAccent ? "#ff4ad7" : "#00f0ff";
        ctx.globalAlpha = alpha * (isAccent ? (0.48 + beat * 0.25) : 0.24);
        ctx.lineWidth = Math.max(1, (focal / z) * (isAccent ? 0.045 : 0.025));
        ctx.beginPath();
        const scale = focal / z;
        ctx.moveTo(cx + cos[0] * scale, cy + sin[0] * scale);
        for (let l = 1; l <= TUBE_LANES; l++) ctx.lineTo(cx + cos[l] * scale, cy + sin[l] * scale);
        ctx.stroke();
      }

      ctx.lineWidth = 1.6;
      for (let l = 0; l < TUBE_LANES; l++) {
        const pn = near[l], pf = far[l];
        const touchesActive = l === this.player.lane || l === (this.player.lane + 1) % TUBE_LANES;
        ctx.strokeStyle = touchesActive ? "#78f5ff" : "#4b6eb8";
        ctx.globalAlpha = touchesActive ? (0.85 + beat * 0.15) : 0.34;
        ctx.beginPath();
        ctx.moveTo(pn.x, pn.y);
        ctx.lineTo(pf.x, pf.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Мягкий глубинный туман в конце трубы (если выход ещё далеко)
      if (exitZ >= TUBE_FAR_Z) {
        if (!this._fogSprite) {
          const c = document.createElement("canvas");
          c.width = c.height = 128;
          const g = c.getContext("2d");
          const grad = g.createRadialGradient(64, 64, 6, 64, 64, 64);
          grad.addColorStop(0, "#0b1236cc");
          grad.addColorStop(0.5, "#0b123655");
          grad.addColorStop(1, "#0b123600");
          g.fillStyle = grad;
          g.fillRect(0, 0, 128, 128);
          this._fogSprite = c;
        }
        const fogR = Math.max(24, TUBE_RADIUS * (focal / TUBE_FAR_Z) * 3.8);
        ctx.drawImage(this._fogSprite, cx - fogR, cy - fogR, fogR * 2, fogR * 2);
      }

      // Кромка открытого выхода из трубы
      if (exitZ > TUBE_NEAR_Z && exitZ < TUBE_FAR_Z) {
        const eAlpha = clamp((TUBE_FAR_Z - exitZ) / 22, 0, 1);
        ctx.save();
        ctx.globalAlpha = eAlpha;
        ctx.strokeStyle = "#78f5ff";
        ctx.lineWidth = Math.max(2, (focal / exitZ) * 0.09);
        ctx.beginPath();
        const scale = focal / exitZ;
        ctx.moveTo(cx + cos[0] * scale, cy + sin[0] * scale);
        for (let l = 1; l <= TUBE_LANES; l++) ctx.lineTo(cx + cos[l] * scale, cy + sin[l] * scale);
        ctx.stroke();
        ctx.restore();
      }

      const offset = TUBE_PLAYER_Z - this.distance;
      const farItems = this._farItems;
      const nearItems = this._nearItems;
      const pool = this._itemPool;
      farItems.length = 0;
      nearItems.length = 0;
      let poolIdx = 0;
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;
        const z = offset + it.d;
        if (z <= TUBE_NEAR_Z || z >= TUBE_FAR_Z) continue;
        let rec = pool[poolIdx];
        if (!rec) { rec = { it: null, z: 0 }; pool[poolIdx] = rec; }
        poolIdx++;
        rec.it = it; rec.z = z;
        if (z >= TUBE_PLAYER_Z) farItems.push(rec);
        else nearItems.push(rec);
      }
      farItems.sort(byDepth);
      nearItems.sort(byDepth);

      for (let i = 0; i < farItems.length; i++) this.drawItem(ctx, farItems[i].it, farItems[i].z, cx, cy, focal, frame);

      // След глайдера
      if (this.trail.length > 1) {
        const col = frame.nitroTimer > 0 ? "#ffd15b" : skin.light;
        ctx.save();
        ctx.lineCap = "round";
        for (let i = 1; i < this.trail.length; i++) {
          const a = this.trail[i - 1], b = this.trail[i];
          const za = offset + a.d, zb = offset + b.d;
          if (za <= TUBE_NEAR_Z || zb <= TUBE_NEAR_Z) continue;
          const pa = this.project(a.angle, a.radial, za, cx, cy, focal);
          const pb = this.project(b.angle, b.radial, zb, cx, cy, focal);
          const fracT = i / this.trail.length;
          ctx.strokeStyle = col;
          ctx.globalAlpha = fracT * 0.7;
          ctx.lineWidth = 1.5 + fracT * 6;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const z = offset + pt.d;
        if (z <= TUBE_NEAR_Z || z >= TUBE_FAR_Z) continue;
        const pos = this.project(pt.angle, pt.radial, z, cx, cy, focal);
        ctx.globalAlpha = clamp(1 - pt.age / pt.life, 0, 1);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pos.x - pt.size * 0.5, pos.y - pt.size * 0.5, pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // 3D-глайдер
      const p = this.player;
      const crash = clamp(frame.crashTime / 1.05, 0, 1);
      if (crash < 0.96 && frame.ship) {
        const blink = frame.invulnTimer > 0 && frame.nitroTimer <= 0 ? (0.42 + 0.58 * Math.abs(Math.sin(frame.time * 24))) : 1;
        const playerRadial = TUBE_RADIUS - 0.42 - p.y + p.slideBlend * 0.14;
        const pos = this.project(p.shipAngle, playerRadial, TUBE_PLAYER_Z, cx, cy, focal);
        const shipW = pos.scale * 1.48;
        const trickSpin = p.trickTime !== null ? (p.trickTime / p.trickDuration) * TAU : 0;
        ctx.save();
        ctx.globalAlpha = (1 - crash * 0.88) * blink;
        drawShipModel(ctx, pos.x, pos.y, shipW, frame.ship, {
          yaw: p.bank * 0.25 + crash * 2.1,
          roll: -p.bank * 0.65 + crash * 3.6,
          pitch: trickSpin + p.slideBlend * 0.24 + (p.isAirborne ? -Math.tanh(p.vy / 8) * 0.2 : 0) + crash * 2.0,
          view: 0,
          thrust: (1 - crash) * (frame.nitroTimer > 0 ? 1.35 : 0.88),
          time: frame.time
        });
        if (crash === 0 && frame.shield) {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.85;
          ctx.strokeStyle = "#42f5ff";
          ctx.fillStyle = "#42f5ff1a";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, shipW * 0.62, 0, TAU);
          ctx.fill();
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
        }
        ctx.restore();
      }

      for (let i = 0; i < nearItems.length; i++) this.drawItem(ctx, nearItems[i].it, nearItems[i].z, cx, cy, focal, frame);

      ctx.font = "700 17px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < this.popups.length; i++) {
        const pop = this.popups[i];
        const t = pop.age / 0.95;
        ctx.globalAlpha = clamp(1 - t * t, 0, 1);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, cx, cy + TUBE_RADIUS * (focal / TUBE_PLAYER_Z) * 0.45 - t * 48);
      }
      ctx.globalAlpha = 1;

      if (frame.flash > 0) {
        ctx.fillStyle = "#ff224c";
        ctx.globalAlpha = frame.flash * 0.34;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }

      ctx.restore();
      this.drawHud(ctx, w, h, frame);
    }

    drawItem(ctx, it, z, cx, cy, focal, frame) {
      const farFade = clamp((TUBE_FAR_Z - z) / (TUBE_FAR_Z * 0.32), 0, 1);
      const nearFade = clamp((z - TUBE_NEAR_Z) / 1.1, 0, 1);
      const alpha = farFade * nearFade;
      if (alpha <= 0.01) return;

      if (it.type === "coin") {
        const pos = this.project(it.angle, TUBE_RADIUS - 0.42 - it.y, z, cx, cy, focal);
        const r = pos.scale * 0.52;
        const spin = 0.26 + 0.74 * Math.abs(Math.cos(frame.time * 3.5 + it.d));
        ctx.globalAlpha = alpha;
        if (this.coinSprite) ctx.drawImage(this.coinSprite, pos.x - r * spin, pos.y - r, r * 2 * spin, r * 2);
        ctx.globalAlpha = 1;
        return;
      }
      if (it.type === "shield" || it.type === "magnet" || it.type === "nitro") {
        const bob = Math.sin(frame.time * 4.8 + it.d) * 0.16;
        const pos = this.project(it.angle, TUBE_RADIUS - 0.42 - (it.y + bob), z, cx, cy, focal);
        const r = pos.scale * 0.78;
        ctx.globalAlpha = alpha;
        const spr = this.powerupSprites?.[it.type];
        if (spr) ctx.drawImage(spr, pos.x - r, pos.y - r, r * 2, r * 2);
        ctx.globalAlpha = 1;
        return;
      }

      const frontZ = Math.max(TUBE_NEAR_Z, z - (it.depth || 1.2) * 0.5);
      drawTubeObstacleSprite(ctx, it.type, cx, cy, it.angle - this.player.camAngle, focal / frontZ, alpha);
    }

    drawHud(ctx, w, h, frame) {
      const ins = frame.safeInsets || { top: 0, left: 0, right: 0, bottom: 0 };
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

      ctx.textAlign = "right";
      ctx.fillStyle = "#e8f6ff";
      ctx.fillText(`Рекорд ${frame.best}`, w - padRight, padTop);
      let rightY = padTop + fs * 0.78;
      if (frame.best > 0 && frame.state !== "over") {
        const ratio = clamp(frame.score / frame.best, 0, 1);
        const barW = Math.min(w * 0.25, 134);
        const beaten = frame.score >= frame.best;
        const nearRec = ratio >= 0.75;
        ctx.fillStyle = beaten || nearRec ? "#ffd86b" : "#9ef9ff";
        ctx.fillText(beaten ? "★ НОВЫЙ РЕКОРД!" : `До рекорда ${frame.best - frame.score}`, w - padRight, rightY);
        ctx.fillStyle = "#27334e";
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW, 4);
        ctx.fillStyle = beaten || nearRec ? "#ffd86b" : (frame.skin?.light || "#78f5ff");
        ctx.fillRect(w - padRight - barW, rightY + subFs * 1.15, barW * ratio, 4);
        rightY += subFs * 1.72;
      }
      if (window.NG?.timeOfDayLabel) {
        ctx.fillStyle = "#d8e9ffbb";
        ctx.fillText(window.NG.timeOfDayLabel(frame.dayPhase ?? 0.45), w - padRight, rightY);
      }
      ctx.restore();
    }
  }

  window.NG_TUNNEL_MODE = { TunnelMode, Tube360Section, drawTubeObstacleSprite };
})();

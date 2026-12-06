(() => {
  window.NG = window.NG || {};
  const { CONFIG, clamp, laneToX, GRID3X3, POWERUP_TYPES } = window.NG;
  /* ==================== Игрок: Coyote Time + Jump Buffer ==================== */
  var PlayerState = Object.freeze({
    RUN: "run",
    JUMP: "jump",
    SLIDE: "slide"
  });

  var Player = class {
    constructor() {
      this.reset();
    }
    reset(gridMode = false, perk = "classic") {
      this.gridMode = gridMode;
      this.perk = perk || "classic";
      this.lane = CONFIG.player.startLane;
      this.altLane = 1;
      this.altChanged = 0;
      this.x = laneToX(this.lane);
      this.y = gridMode ? GRID3X3.levelsY[this.altLane] : 0;
      this.vy = 0;
      this.state = PlayerState.RUN;
      this.surface = null;
      this.surfaceHeight = 0;
      this.lastSurfaceHeight = 0;
      this.jumpOrigin = 0;
      this.jumping = false;
      this.flightRate = 1;
      this.slideTimer = 0;
      this.slideOnLanding = false;
      this.trickTime = null;
      this.trickDuration = CONFIG.player.trickDuration;
      this.jumped = false;
      this.landed = false;
      this.landedTrick = false;
      this.tricked = false;
      this.slid = false;
      this.fastFell = false;
      this.laneChanged = 0;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.tilt = 0;
      this.bankVelocity = 0;
      this.visualPitch = 0;
      this.hoverOffset = 0;
      this.hoverVelocity = 0;
      this.slideBlend = 0;
      this.landImpact = 0;
      this.flipResidual = 0;
    }
    get isAirborne() {
      return this.state === PlayerState.JUMP;
    }
    get trickAngle() {
      return this.trickTime === null ? 0 : this.trickTime / this.trickDuration * Math.PI * 2;
    }
    get flipAngle() {
      if (this.trickTime === null) return 0;
      const spin = clamp(this.trickAngle / (Math.PI * 2), 0, 1);
      const eased = spin * spin * (3 - 2 * spin);
      return Math.PI * 2 * (0.28 * spin + 0.72 * eased);
    }
    timeToGround() {
      const g = CONFIG.player.gravity * (this.perk === "ufo" ? 0.85 : 1);
      const height = Math.max(0, this.y - this.surfaceHeight);
      return (this.vy + Math.sqrt(Math.max(0, this.vy * this.vy + 2 * g * height))) / g;
    }
    startTrick() {
      if (!this.jumping || this.trickTime !== null || this.slideOnLanding) return;
      const cfg = CONFIG.player;
      const remaining = this.timeToGround();
      if (remaining <= 0) return;
      const extra = 2 * cfg.jumpVelocity / cfg.gravity * (cfg.trickFlightMultiplier - 1);
      this.flightRate = remaining / (remaining + extra);
      this.trickDuration = Math.min(cfg.trickDuration, remaining + extra);
      this.trickTime = 0;
      this.tricked = true;
    }
    moveLeft() {
      this.changeLane(-1);
    }
    moveRight() {
      this.changeLane(1);
    }
    changeLane(direction) {
      const nextLane = clamp(this.lane + direction, 0, CONFIG.track.laneCount - 1);
      if (nextLane !== this.lane) {
        this.lane = nextLane;
        this.laneChanged = direction;
      }
    }
    moveUp() {
      this.changeAlt(1);
    }
    moveDown() {
      this.changeAlt(-1);
    }
    changeAlt(direction) {
      const nextAlt = clamp(this.altLane + direction, 0, 2);
      if (nextAlt !== this.altLane) {
        this.altLane = nextAlt;
        this.altChanged = direction;
      }
    }
    jump() {
      if (!this.isAirborne || this.coyoteTimer > 0) {
        this.startJump();
        return;
      }
      // Если игрок падает близко к земле — буферизуем прыжок на приземление; иначе крутим кувырок
      if (this.vy < -3 && this.y - this.surfaceHeight < 0.75) {
        this.jumpBufferTimer = CONFIG.player.jumpBufferTime;
      } else {
        this.startTrick();
      }
    }
    slide() {
      if (this.isAirborne) {
        this.vy = Math.min(this.vy, -CONFIG.player.fastFallVelocity);
        this.flightRate = 1;
        this.slideOnLanding = true;
        this.jumpBufferTimer = 0;
        this.fastFell = true;
        return;
      }
      this.startSlide();
    }
    startJump() {
      this.jumped = true;
      this.jumpOrigin = this.y;
      this.jumping = true;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.flightRate = 1;
      this.trickTime = null;
      this.state = PlayerState.JUMP;
      this.vy = CONFIG.player.jumpVelocity;
      this.slideTimer = 0;
      this.slideOnLanding = false;
    }
    startSlide() {
      this.state = PlayerState.SLIDE;
      this.slideTimer = CONFIG.player.slideDuration;
      this.slideOnLanding = false;
      this.slid = true;
    }
    land(height) {
      const cfg = CONFIG.player;
      this.landed = true;
      this.landedTrick = this.trickTime !== null && this.trickTime >= this.trickDuration - 1e-7;
      if (this.trickTime !== null && !this.landedTrick) {
        const angle = this.flipAngle;
        this.flipResidual = angle > Math.PI ? angle - Math.PI * 2 : angle;
      }
      this.trickTime = null;
      this.jumping = false;
      this.coyoteTimer = 0;
      this.flightRate = 1;
      this.landImpact = clamp(-this.vy / cfg.jumpVelocity, 0, 1);
      this.hoverVelocity -= 2.4 * this.landImpact;
      this.y = height;
      this.vy = 0;
      this.state = PlayerState.RUN;
      if (this.slideOnLanding) {
        this.startSlide();
      } else if (this.jumpBufferTimer > 0) {
        this.startJump();
      }
      this.slideOnLanding = false;
    }
    update(dt, findSurface) {
      const cfg = CONFIG.player;
      if (this.coyoteTimer > 0) this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

      const targetX = laneToX(this.lane);
      const dx = targetX - this.x;
      const lRate = cfg.laneChangeRate * (this.perk === "bike" ? 1.25 : 1);
      this.x += dx * (1 - Math.exp(-lRate * dt));
      if (Math.abs(targetX - this.x) < 1e-3) this.x = targetX;
      const tiltTarget = clamp(dx / CONFIG.track.laneWidth, -1, 1) * cfg.tiltMax;
      this.bankVelocity += ((tiltTarget - this.tilt) * 250 - this.bankVelocity * 21) * dt;
      this.tilt += this.bankVelocity * dt;
      if (this.gridMode) {
        const targetY = GRID3X3.levelsY[this.altLane];
        const dy = targetY - this.y;
        const vRate = cfg.laneChangeRate * (this.perk === "ufo" ? 1.25 : 1);
        this.y += dy * (1 - Math.exp(-vRate * dt));
        if (Math.abs(targetY - this.y) < 1e-3) this.y = targetY;
        const pitchTarget = clamp(-dy / GRID3X3.cellStepY, -1, 1) * 0.28;
        this.visualPitch += (pitchTarget - this.visualPitch) * (1 - Math.exp(-14 * dt));
        this.hoverVelocity += (-145 * this.hoverOffset - 13 * this.hoverVelocity) * dt;
        this.hoverOffset += this.hoverVelocity * dt;
        this.surface = null;
        this.surfaceHeight = 0;
        this.slideBlend = 0;
        return;
      }
      const pitchTarget = this.isAirborne ? -0.22 * Math.tanh(this.vy / 8) : 0;
      this.visualPitch += (pitchTarget - this.visualPitch) * (1 - Math.exp(-12 * dt));
      this.hoverVelocity += (-145 * this.hoverOffset - 13 * this.hoverVelocity) * dt;
      this.hoverOffset += this.hoverVelocity * dt;
      this.landImpact = Math.max(0, this.landImpact - dt / cfg.landRecoverTime);
      this.flipResidual *= Math.exp(-15 * dt);
      if (Math.abs(this.flipResidual) < 1e-3) this.flipResidual = 0;
      this.updateAltitude(dt, findSurface?.(this.x));
      if (this.state === PlayerState.SLIDE) {
        this.slideTimer -= dt;
        if (this.slideTimer <= 0) {
          this.slideTimer = 0;
          this.state = PlayerState.RUN;
        }
      }
      const slideTarget = this.state === PlayerState.SLIDE ? 1 : 0;
      this.slideBlend += (slideTarget - this.slideBlend) * (1 - Math.exp(-cfg.slideBlendRate * dt));
    }
    updateAltitude(dt, floor) {
      const cfg = CONFIG.player;
      const previousY = this.y;
      const surface = floor?.item ?? null;
      const height = floor?.height ?? 0;
      const previousHeight = floor?.previousHeight ?? 0;
      const followsRamp = surface === this.surface && previousY >= previousHeight - 1e-4;
      this.surface = surface;
      this.surfaceHeight = height;
      if (!this.isAirborne) {
        if (height >= this.y) {
          const lowStep = floor?.sideEntry && height - this.y <= cfg.height * 0.5;
          if (height === this.y || followsRamp || floor?.entry || lowStep) {
            this.y = height;
            this.lastSurfaceHeight = height;
          }
          return;
        }
        // Съезд с платформы: запоминаем высоту блока и даём окно coyoteTime (в т.ч. для перестройки с блока на блок)
        this.lastSurfaceHeight = this.y;
        this.state = PlayerState.JUMP;
        this.slideTimer = 0;
        this.coyoteTimer = cfg.coyoteTime;
      }
      // Плавная перестройка с блока на соседний блок без падения в узкий зазор между полосами
      if (!this.jumping && this.coyoteTimer > 0 && floor?.sideEntry && height > 0) {
        const stepUp = height - this.y;
        if (stepUp <= cfg.height * 0.5 && height <= this.lastSurfaceHeight + cfg.height * 0.5) {
          this.y = height;
          this.vy = 0;
          this.state = PlayerState.RUN;
          this.coyoteTimer = 0;
          this.lastSurfaceHeight = height;
          return;
        }
      }
      if (this.trickTime !== null && this.trickTime < this.trickDuration) {
        const airTime = this.timeToGround() / this.flightRate;
        this.trickTime = Math.min(this.trickDuration, this.trickTime + Math.min(dt, airTime));
      }
      const flightDt = dt * this.flightRate;
      const grav = cfg.gravity * (this.perk === "ufo" ? 0.85 : 1);
      this.y += this.vy * flightDt - 0.5 * grav * flightDt * flightDt;
      this.vy -= grav * flightDt;
      const sideStepLanding =
        floor?.sideEntry &&
        height > 0 &&
        this.vy <= 0 &&
        height - this.y <= cfg.height * 0.45 &&
        previousY >= height - cfg.height * 0.45;
      if (this.y <= height && ((previousY >= previousHeight - 1e-4 && (this.vy < 0 || height > previousHeight)) || sideStepLanding)) {
        this.lastSurfaceHeight = height;
        this.land(height);
      }
    }
    getHitbox() {
      const cfg = CONFIG.player;
      return {
        x: this.x,
        y: this.y,
        width: cfg.width,
        height: this.state === PlayerState.SLIDE ? cfg.slideHeight : cfg.height,
        lane: this.lane
      };
    }
  };


  /* ==================== Препятствия и ПАТТЕРНЫ СПАВНА ==================== */
  var O = CONFIG.obstacles;
  var TYPES = {
    step: { y0: 0, y1: 0.48, depth: 3.2, color: "step" },
    barrier: { y0: 0, y1: 0.9, color: "barrier" },
    beam: { y0: 0.6, y1: 2.4, color: "beam" },
    block: { y0: 0, y1: 2.6, color: "block" }
  };
  var PLATFORMS = {
    train: { ramp: 10, length: 30, w: 1.92, y1: 2.08 },
    cargo: { ramp: 0, length: 19, w: 1.88, y1: 1.15 }
  };
  var isPlatform = (item) => item.type === "train" || item.type === "cargo";
  var isPowerup = (item) => item.type === "shield" || item.type === "magnet" || item.type === "nitro";
  var isSolid = (item) => item.type !== "coin" && item.type !== "beam" && !isPowerup(item);
  function platformHeight(item, distance) {
    return item.ramp ? item.y1 * Math.max(0, Math.min(1, (distance - item.d) / item.ramp)) : item.y1;
  }
  function overSurface(item, x) {
    const margin = CONFIG.player.width * (isPlatform(item) ? 0.12 : 0.5);
    return Math.abs(x - item.x) < item.w / 2 + margin;
  }

  // Минимальная дистанция с учётом времени реакции человека (>= 0.25 сек) и манёвра
  function reactionDistance(speed, maneuverTime = 0) {
    return speed * (O.minReactionTime + maneuverTime);
  }
  function fallDuration(height) {
    return height > 0 ? Math.sqrt(2 * height / CONFIG.player.gravity) : 0;
  }
  function platformExitGap(height, speed, gap) {
    const minRecovery = speed * (fallDuration(height) + O.minReactionTime + O.laneSwitchTime);
    return Math.max(12, gap * 0.7, minRecovery);
  }
  function obstaclePassProfile(item) {
    if (!item) return { mode: "run", y: 0, actionCost: 0 };
    switch (item.type) {
      case "step": return { mode: "step", y: item.y1, actionCost: 0.06 };
      case "barrier": return { mode: "jump", y: 0, actionCost: 0.24 };
      case "beam": return { mode: "slide", y: 0, actionCost: 0.22 };
      case "train": return item.oncoming ? null : { mode: "ramp", y: item.y1, actionCost: 0.08 };
      case "cargo": return { mode: "jump", y: item.y1, actionCost: 0.24 };
      default: return null; // block непроходим по прямой
    }
  }
  function minHumanTransitionTime(prev, next) {
    const laneDiff = Math.abs(next.lane - prev.lane);
    const sameRoof = prev.platform && prev.platform === next.platform && laneDiff === 0;
    if (sameRoof) return 0;
    const needsDecision = laneDiff > 0 || (next.mode !== "run" && next.mode !== prev.mode);
    const reaction = needsDecision ? O.minReactionTime : 0;
    const laneTime = laneDiff * O.laneSwitchTime;
    const dropTime = prev.y > next.y + 0.05 ? fallDuration(prev.y - next.y) : 0;
    const switchActionPenalty =
      (prev.mode === "jump" && next.mode === "slide") ||
      (prev.mode === "slide" && next.mode === "jump") ? 0.12 : 0;
    return reaction + laneTime + dropTime + next.actionCost + switchActionPenalty;
  }

  // Библиотека продуманных паттернов трассы (масштабируются под скорость для >= 0.3 сек реакции)
  function mulberry32(a) {
    return () => {
      a |= 0;
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var SPAWN_PATTERNS = [
    {
      name: "slalom-walls",
      minDiff: 1.5,
      weight: 3,
      span: (gap, speed) => Math.max(gap * 0.9, reactionDistance(speed, 0.34)) + 6,
      build(world, d, gap, lanes, speed) {
        const [a, b, c] = lanes;
        world.addObstacle("block", d, a);
        world.addObstacle("barrier", d, b);
        world.addCoinLine(d, d + 5.2, c, 0, 4);

        const d2 = d + Math.max(gap * 0.9, reactionDistance(speed, 0.34));
        world.addObstacle("block", d2, c);
        world.addObstacle("beam", d2, b);
        world.addCoinLine(d2, d2 + 5.2, a, 0, 4);
        return d2 + gap;
      }
    },
    {
      name: "high-low-combo",
      minDiff: 2.5,
      weight: 3,
      span: () => 4,
      build(world, d, gap, lanes) {
        const [a, b, c] = lanes;
        world.addObstacle("barrier", d, a);
        world.addObstacle("beam", d, b);
        world.addObstacle("block", d, c);
        world.addCoin(d - 1.6, laneToX(a), 0.35);
        world.addCoin(d, laneToX(a), 1.45);
        world.addCoin(d + 1.6, laneToX(a), 0.35);
        world.addCoin(d, laneToX(b), 0.05);
        return d + gap * 1.05;
      }
    },
    {
      name: "step-bridge",
      minDiff: 1.0,
      weight: 2.5,
      span: () => 8,
      build(world, d, gap, lanes) {
        const [a, b, c] = lanes;
        world.addObstacle("step", d, a);
        world.addObstacle("step", d + 5.2, a);
        world.addObstacle("barrier", d + 2.6, b);
        world.addObstacle("block", d + 2.6, c);
        world.addCoin(d, laneToX(a), 0.55);
        world.addCoin(d + 2.6, laneToX(a), 1.15);
        world.addCoin(d + 5.2, laneToX(a), 0.55);
        return d + 5.2 + gap;
      }
    },
    {
      name: "train-express",
      minDiff: 1.2,
      weight: 2.8,
      span: () => PLATFORMS.train.length + 2,
      build(world, d, gap, lanes, speed) {
        const [a, b, c] = lanes;
        const train = world.addPlatform("train", d, a);
        if (!train) return d + gap;
        const off1 = 5;
        const off2 = Math.max(16, off1 + reactionDistance(speed, 0.24));
        const off3 = off2 + reactionDistance(speed, 0.28);
        world.addObstacle("block", d + off1, b);
        if (off2 < train.length - 3) world.addObstacle("beam", d + off2, c);
        if (off3 < train.length - 1) world.addObstacle("barrier", d + off3, b);
        for (let off = train.ramp + 2; off < train.length - 1; off += 2.8) {
          world.addCoin(d + off, train.x, train.y1);
        }
        return train.end + platformExitGap(train.y1, speed, gap);
      }
    },
    {
      name: "cargo-hop",
      minDiff: 2.2,
      weight: 2.4,
      span: (gap, speed) => Math.min(16, Math.max(12, 4 + reactionDistance(speed, 0.22))) + PLATFORMS.cargo.length + 2,
      build(world, d, gap, lanes, speed) {
        // Контейнеры всегда на соседних полосах, чтобы с первого можно было перепрыгнуть на второй
        const outer = world.rand() < 0.5 ? [0, 2] : [2, 0];
        const [a, b, c] = world.rand() < 0.5 ? [outer[0], 1, outer[1]] : [1, outer[0], outer[1]];
        const shift = Math.min(16, Math.max(12, 4 + reactionDistance(speed, 0.22)));
        const cargo1 = world.addPlatform("cargo", d, a);
        const cargo2 = world.addPlatform("cargo", d + shift, b);
        if (!cargo1 || !cargo2) return d + gap;
        world.addObstacle("block", d + 4, c);
        for (let off = 2.5; off < cargo1.length - 2; off += 3.2) {
          world.addCoin(d + off, cargo1.x, cargo1.y1);
        }
        for (let off = 2.5; off < cargo2.length - 2; off += 3.2) {
          world.addCoin(d + shift + off, cargo2.x, cargo2.y1);
        }
        return cargo2.end + platformExitGap(cargo2.y1, speed, gap);
      }
    },
    {
      name: "twin-tunnel",
      minDiff: 3.5,
      weight: 2.2,
      span: (gap, speed) => Math.max(gap * 0.9, reactionDistance(speed, 0.42)) + 2,
      build(world, d, gap, lanes, speed) {
        const [a, b, c] = lanes;
        world.addObstacle("beam", d, a);
        world.addObstacle("beam", d, b);
        world.addObstacle("block", d, c);
        world.addCoinLine(d, d + 4.5, a, 0, 3);
        const d2 = d + Math.max(gap * 0.9, reactionDistance(speed, 0.42));
        world.addObstacle("block", d2, a);
        world.addObstacle("barrier", d2, b);
        world.addObstacle("barrier", d2, c);
        return d2 + gap;
      }
    }
  ];

  var World = class {
    constructor() {
      this._mpDistance = 0;
      this._mpPrevious = 0;
      this._mpPreviousX = 0;
      this._floorResult = { item: null, height: 0, previousHeight: 0, entry: false, sideEntry: false };
      this._findSurfaceBound = this._findSurface.bind(this);
      this.reset(0);
    }
    reset(distance, gapTime = O.gapTime, goal = 0, mode = "classic", opts = {}) {
      this.mode = mode;
      this.gapTime = gapTime;
      this.goal = goal || Infinity;
      this.rand = opts.seed ? mulberry32(opts.seed) : Math.random;
      // Фиксированная трасса (обучающие трассы Классики): одинаковая раскладка у всех игроков,
      // не зависит от текущей скорости, паттернов и случайных событий; между препятствиями >= fixedReaction секунд
      this.fixed = Boolean(opts.fixed);
      this.speedAt = typeof opts.speedAt === "function" ? opts.speedAt : null;
      this.fixedReaction = opts.reaction || 2;
      this.items = [];
      this.tubes = [];
      this.lastTubeEnd = 0;
      this.portalDist = 0;
      this.nextRow = distance + O.firstRowAt;
      if (this.fixed && this.speedAt) {
        this.nextRow = Math.max(this.nextRow, distance + this.speedAt(distance) * this.fixedReaction + 8);
      }
      this.rowIndex = 0;
      this.coins = 0;
      this.nearMisses = 0;
      this.lastPattern = "";
      this.lastPowerupRow = 0;
      this.lastSafeCells = [{ x: 1, y: 1 }];
      this.safeStates = Array.from({ length: CONFIG.track.laneCount }, (_, lane) => ({
        lane,
        y: 0,
        mode: "run",
        readyD: distance,
        endD: distance,
        platform: null
      }));
      if (opts.ftue && mode === "classic") {
        // Скриптовые первые 150 м интерактивного обучения (FTUE)
        this.addObstacle("block", 40, 1);
        this.addCoinLine(32, 46, 0, 0, 5);
        for (let l = 0; l < 3; l++) this.addObstacle("barrier", 75, l);
        this.addCoin(73.2, laneToX(0), 0.35);
        this.addCoin(75, laneToX(0), 1.45);
        this.addCoin(76.8, laneToX(0), 0.35);
        for (let l = 0; l < 3; l++) this.addObstacle("beam", 110, l);
        this.addCoinLine(106, 114, 1, 0, 4);
        for (let l = 0; l < 3; l++) this.addObstacle("barrier", 142, l);
        this.addCoin(140, laneToX(1), 0.5);
        this.addCoin(142, laneToX(1), 1.75);
        this.addCoin(144, laneToX(1), 0.5);
        this.nextRow = 172;
        this.rowIndex = 4;
      }
    }
    addObstacle(type, d, lane) {
      if (d + 3 >= this.goal) return null;
      const item = {
        type,
        d,
        lane,
        x: laneToX(lane),
        w: 1.7,
        ...TYPES[type],
        taken: false,
        nearMissed: false
      };
      this.items.push(item);
      return item;
    }
    addPlatform(type, d, lane, oncomingSpeed = 0) {
      const spec = PLATFORMS[type];
      if (d + spec.length + 3 >= this.goal) return null;
      const item = {
        type,
        ...spec,
        ramp: oncomingSpeed > 0 ? 0 : spec.ramp,
        d,
        lane,
        x: laneToX(lane),
        end: d + spec.length,
        oncoming: oncomingSpeed > 0,
        oncomingSpeed,
        nearMissed: true
      };
      this.items.push(item);
      return item;
    }
    addCoin(d, x, height = 0) {
      if (d >= this.goal - 2) return;
      this.items.push({ type: "coin", d, x, w: 1, y0: height + 0.4, y1: height + 1.4, taken: false });
    }
    addPowerup(type, d, lane, height = 0) {
      if (d >= this.goal - 14) return;
      this.items.push({ type, d, lane, x: laneToX(lane), w: 1.25, y0: height + 0.35, y1: height + 1.65, taken: false });
    }
    maybeSpawnPowerup(d, lane, height = 0) {
      const cfg = CONFIG.powerups;
      if (this.rowIndex < 2 || this.rowIndex - this.lastPowerupRow < cfg.minRowGap) return;
      if (this.rand() > cfg.spawnChance) return;
      const pool = this.fixed ? POWERUP_TYPES.filter((t) => t !== "nitro") : POWERUP_TYPES;
      const type = pool[Math.floor(this.rand() * pool.length)];
      this.addPowerup(type, d, lane, height);
      this.lastPowerupRow = this.rowIndex;
    }
    clearAhead(distance, range = 28) {
      for (const it of this.items) {
        if (it.type === "coin" || isPowerup(it)) continue;
        const start = it.d - (it.depth ?? O.depth) / 2;
        const end = it.end ?? (it.d + (it.depth ?? O.depth) / 2);
        const limit = it.oncoming ? distance + range + 55 : distance + range;
        if (end >= distance - 6 && start <= limit) {
          it.taken = true;
        }
      }
      this.items = this.items.filter((it) => !it.taken);
      this.tubes = this.tubes.filter((t) => t.entered || t.d > distance + range + 10);
      const clearEnd = distance + range;
      this.nextRow = Math.max(this.nextRow, clearEnd + 6);
      this.lastSafeCells = [{ x: 1, y: 1 }];
      this.safeStates = Array.from({ length: CONFIG.track.laneCount }, (_, lane) => ({
        lane,
        y: 0,
        mode: "run",
        readyD: clearEnd,
        endD: clearEnd,
        platform: null
      }));
    }
    clearAllAhead(distance, safeRange = 24) {
      for (const it of this.items) {
        const end = it.end ?? (it.d + (it.depth ?? O.depth) / 2);
        if (end >= distance - 6) it.taken = true;
      }
      this.items = this.items.filter((it) => !it.taken);
      this.tubes = this.tubes.filter((t) => t.entered || t.d > distance + safeRange + 10);
      const clearEnd = distance + safeRange;
      this.nextRow = clearEnd;
      this.lastSafeCells = [{ x: 1, y: 1 }];
      this.safeStates = Array.from({ length: CONFIG.track.laneCount }, (_, lane) => ({
        lane,
        y: 0,
        mode: "run",
        readyD: clearEnd,
        endD: clearEnd,
        platform: null
      }));
    }
    addCoinLine(dStart, dEnd, lane, height = 0, count = 4) {
      const x = laneToX(lane);
      for (let i = 0; i < count; i++) {
        const t = count > 1 ? i / (count - 1) : 0;
        this.addCoin(dStart + (dEnd - dStart) * t, x, height);
      }
    }
    verifyHumanPassable(candidates, speed, playerDist = 0) {
      const threats = candidates.filter((it) => it.type !== "coin" && !isPowerup(it));
      if (threats.length === 0) return { ok: true, safeStates: this.safeStates };

      const minD = Math.min(...threats.map((it) => it.d));
      const maxD = Math.max(...threats.map((it) => it.end ?? it.d));
      // Учитываем активные платформы (включая встречные поезда, движущиеся навстречу игроку)
      const activeContext = this.items.filter(
        (it) => isPlatform(it) && !candidates.includes(it) && (it.oncoming ? it.end > minD - 1 : (it.end > minD - 1 && it.d < maxD + 1))
      );
      const allThreats = [...activeContext, ...threats];

      // Группируем точки принятия решений по продольной дистанции (кластеры <= 1.6 м)
      const rawPoints = threats.map((it) => it.d).sort((a, b) => a - b);
      const checkpoints = [];
      for (const p of rawPoints) {
        if (!checkpoints.length || p - checkpoints[checkpoints.length - 1] > 1.6) {
          checkpoints.push(p);
        }
      }

      const laneCount = CONFIG.track.laneCount;
      let states = this.safeStates;

      for (const cp of checkpoints) {
        const laneItems = new Array(laneCount).fill(null);
        const dtToCp = Math.max(0, cp - playerDist) / Math.max(1, speed);
        for (const it of allThreats) {
          const oncomingShift = it.oncoming && it.oncomingSpeed > 0 ? it.oncomingSpeed * dtToCp : 0;
          const start = isPlatform(it) ? it.d - oncomingShift : it.d - (it.depth ?? O.depth) / 2 - 0.8;
          const end = isPlatform(it) ? it.end - oncomingShift : it.d + (it.depth ?? O.depth) / 2 + 0.8;
          if (cp >= start && cp <= end) {
            const lane = it.lane ?? Math.round(it.x / CONFIG.track.laneWidth + (laneCount - 1) / 2);
            if (lane >= 0 && lane < laneCount) {
              if (!laneItems[lane] || (it.y1 ?? 0) > (laneItems[lane].y1 ?? 0)) {
                laneItems[lane] = it;
              }
            }
          }
        }

        const nextStates = [];
        for (let lane = 0; lane < laneCount; lane++) {
          const item = laneItems[lane];
          const profile = obstaclePassProfile(item);
          if (!profile) continue;

          let bestPrev = null;
          let bestEndD = Infinity;
          let bestReadyD = cp;
          for (const prev of states) {
            const samePlatform = Boolean(item && prev.platform && prev.platform === item && prev.lane === lane);
            if (!samePlatform) {
              // Заезд сбоку в корпус высокого поезда или контейнера без высоты запрещён
              if (item && isPlatform(item) && cp > item.d + 1.5) {
                const hAtCp = platformHeight(item, cp);
                if (prev.y < hAtCp - 0.45 && !(item.type === "cargo" && hAtCp <= 1.25)) continue;
              }
              const nextCand = {
                lane,
                y: profile.y,
                mode: profile.mode,
                actionCost: profile.actionCost,
                platform: item && isPlatform(item) ? item : null
              };
              const departD = prev.platform && cp <= prev.endD ? prev.readyD : prev.endD;
              const availableTime = (cp - departD) / Math.max(1, speed);
              const requiredTime = minHumanTransitionTime(prev, nextCand);
              if (availableTime + 1e-4 < requiredTime) continue;

              // При перестроении через 2 полосы проверяем, что центральная полоса не перекрыта стеной
              if (Math.abs(lane - prev.lane) === 2) {
                const midItem = laneItems[1];
                if (midItem && (midItem.type === "block" || (isPlatform(midItem) && platformHeight(midItem, cp) > Math.max(prev.y, profile.y) + 0.5))) {
                  continue;
                }
              }
            }

            const endD = item
              ? (isPlatform(item) ? item.end : item.d + (item.depth ?? O.depth) / 2)
              : cp;
            const readyD = samePlatform ? prev.readyD : cp;
            if (!bestPrev || endD < bestEndD) {
              bestPrev = prev;
              bestEndD = endD;
              bestReadyD = readyD;
            }
          }

          if (bestPrev) {
            nextStates.push({
              lane,
              y: profile.y,
              mode: bestPrev.platform === item && item ? "run" : profile.mode,
              readyD: bestReadyD,
              endD: bestEndD,
              platform: item && isPlatform(item) ? item : null
            });
          }
        }

        if (nextStates.length === 0) return { ok: false };
        states = nextStates;
      }

      return { ok: true, safeStates: states };
    }
    spawnSafeFallbackRow(d, gap, speed) {
      const n = CONFIG.track.laneCount;
      const anchor = this.safeStates[0] ?? { lane: 1, y: 0, mode: "run", endD: d - gap, platform: null };
      const safeLane = anchor.lane;
      const otherLanes = Array.from({ length: n }, (_, l) => l).filter((l) => l !== safeLane);
      const blockedLane = otherLanes[Math.floor(this.rand() * otherLanes.length)];
      this.addObstacle("barrier", d, blockedLane);
      const maxCoinD = Math.min(this.goal - 2, d + gap - 3.5);
      for (let k = 0; k < 4; k++) {
        const position = d + gap * 0.15 + k * 1.6;
        if (position <= maxCoinD) this.addCoin(position, laneToX(safeLane));
      }
      this.safeStates = Array.from({ length: n }, (_, lane) => ({
        lane,
        y: 0,
        mode: lane === blockedLane ? "jump" : "run",
        readyD: d,
        endD: d + O.depth / 2,
        platform: null
      }));
      this.rowIndex++;
      this.nextRow = d + Math.max(gap, reactionDistance(speed, 0.35));
    }
    _findSurface(x) {
      const distance = this._mpDistance;
      const previous = this._mpPrevious;
      const previousX = this._mpPreviousX;
      const items = this.items;
      let found = false;
      const res = this._floorResult;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.taken || !isSolid(item) || !overSurface(item, x)) continue;
        const halfDepth = (item.depth ?? O.depth) / 2;
        const start = item.end === void 0 ? item.d - halfDepth : item.d;
        const end = item.end ?? item.d + halfDepth;
        if (distance < start || distance >= end) continue;
        const height = platformHeight(item, distance);
        if (found && res.height >= height) continue;
        const onSameSurface = overSurface(item, previousX);
        const entry = item.ramp > 0 && onSameSurface && previous <= start;
        const span = distance - previous;
        const frontTime = previous < start && Math.abs(span) > 1e-6 ? (start - previous) / span : 0;
        const sideEntry = !overSurface(item, previousX + (x - previousX) * frontTime);
        const previousHeight = onSameSurface && (previous >= start || entry) ? platformHeight(item, previous) : height;
        res.item = item;
        res.height = height;
        res.previousHeight = previousHeight;
        res.entry = entry;
        res.sideEntry = sideEntry;
        found = true;
      }
      return found ? res : null;
    }
    advanceOncoming(dt) {
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;
        if (it.oncoming && it.oncomingSpeed > 0) {
          const shift = it.oncomingSpeed * dt;
          it.d -= shift;
          it.end -= shift;
        } else if (it.gridMove) {
          it.movePhase += it.moveSpeed * dt;
          const s = 0.5 - 0.5 * Math.cos(it.movePhase);
          if (it.moveAxis === "x") {
            it.x = it.moveFrom + (it.moveTo - it.moveFrom) * s;
            it.lane = Math.round(it.x / CONFIG.track.laneWidth + (CONFIG.track.laneCount - 1) / 2);
          } else {
            const baseY = it.moveFrom + (it.moveTo - it.moveFrom) * s;
            it.y0 = baseY;
            it.y1 = baseY + GRID3X3.cellHeight;
            it.altLane = clamp(Math.round(baseY / GRID3X3.cellStepY), 0, 2);
          }
        }
      }
    }
    movePlayer(player, dt, distance, previous) {
      this.advanceOncoming(dt);
      if (this.mode === "grid3x3") {
        player.update(dt, null);
        return;
      }
      this._mpDistance = distance;
      this._mpPrevious = previous;
      this._mpPreviousX = player.x;
      player.update(dt, this._findSurfaceBound);
    }
    update(distance, prevDistance, speed, player, dt = 0.016, magnetActive = false, invulnActive = false, shieldActive = false, microMagnet = false, allowOncoming = true, allowTube = true) {
      const cam = CONFIG.camera;
      while (this.nextRow < distance + cam.farZ && this.nextRow < this.goal - 8) {
        if (this.mode === "grid3x3") this.spawnGridWave(speed);
        else if (this.fixed) this.spawnRowFixed(speed);
        else this.spawnRow(speed, distance, allowOncoming, allowTube);
      }
      const hb = player.getHitbox();
      let crashed = this.mode === "grid3x3" ? false : hb.y < player.surfaceHeight - 1e-4;
      let justNearMissed = false;
      let pickedPowerup = null;
      let shieldSaved = false;
      let smashed = false;

      if (magnetActive || microMagnet) {
        const pull = 1 - Math.exp(-(magnetActive ? 15 : 10) * dt);
        const maxAhead = magnetActive ? 16 : 7.5;
        for (const it of this.items) {
          if (it.taken || it.type !== "coin") continue;
          if (it.d >= distance - 1.5 && it.d <= distance + maxAhead) {
            if (!magnetActive && Math.abs(it.x - hb.x) > 3.1) continue;
            it.x += (hb.x - it.x) * pull;
            const midY = (it.y0 + it.y1) * 0.5;
            const targetY = hb.y + hb.height * 0.5;
            const dy = (targetY - midY) * pull;
            it.y0 += dy;
            it.y1 += dy;
          }
        }
      }

      for (const it of this.items) {
        if (it.taken) continue;
        if (this.mode === "grid3x3") {
          if (it.d >= prevDistance - O.depth / 2 && it.d <= distance + O.depth / 2) {
            if (it.type === "coin" || isPowerup(it)) {
              const overlapX = Math.abs(it.x - hb.x) < (it.w + hb.width) * 0.58;
              const overlapY = hb.y < it.y1 && hb.y + hb.height > it.y0;
              if (overlapX && overlapY) {
                it.taken = true;
                if (it.type === "coin") this.coins++;
                else pickedPowerup = it.type;
              }
            } else {
              const overlapX = Math.abs(it.x - hb.x) < (it.w + hb.width) * 0.42;
              const overlapY = hb.y + 0.14 < it.y1 && hb.y + 0.86 > it.y0;
              if (overlapX && overlapY) {
                if (invulnActive) {
                  it.taken = true;
                  smashed = true;
                } else {
                  crashed = true;
                }
              }
            }
          }
          continue;
        }
        if (!isSolid(it) && it.d >= prevDistance - O.depth / 2 && it.d <= distance + O.depth / 2) {
          const overlapX = Math.abs(it.x - hb.x) < (it.w + hb.width) / 2;
          const overlapY = hb.y < it.y1 && hb.y + hb.height > it.y0;
          if (overlapX && overlapY) {
            if (it.type === "coin") {
              it.taken = true;
              this.coins++;
            } else if (isPowerup(it)) {
              it.taken = true;
              pickedPowerup = it.type;
            } else {
              if (invulnActive) {
                it.taken = true;
              } else {
                crashed = true;
              }
            }
            continue;
          }
        }
      }

      if (crashed && (invulnActive || shieldActive)) {
        if (invulnActive) {
          crashed = false;
          smashed = true;
          for (const it of this.items) {
            if (!it.taken && !isPlatform(it) && it.type !== "coin" && !isPowerup(it) && Math.abs(it.d - distance) < 3.5 && Math.abs(it.x - hb.x) < 1.6) {
              it.taken = true;
            }
          }
        } else if (shieldActive) {
          crashed = false;
          shieldSaved = true;
          for (const it of this.items) {
            if (!it.taken && !isPlatform(it) && it.type !== "coin" && !isPowerup(it) && it.d >= distance - 2.5 && it.d <= distance + 8) {
              it.taken = true;
            }
          }
        }
        if (player.surface && !isPlatform(player.surface)) {
          player.surface.taken = true;
          player.surface = null;
          player.surfaceHeight = 0;
        } else if (player.y < player.surfaceHeight) {
          player.y = player.surfaceHeight;
          player.vy = Math.max(0, player.vy);
        }
      }

      if (!crashed) {
        for (const it of this.items) {
          if (it.taken || it.nearMissed || (it.type !== "barrier" && it.type !== "beam")) continue;
          if (prevDistance <= it.d && distance > it.d && Math.abs(it.x - hb.x) < (it.w + hb.width) * 0.5) {
            const closeOverBarrier = it.type === "barrier" && hb.y >= it.y1 - 1e-4 && hb.y - it.y1 < 1.25;
            const underBeam = it.type === "beam" && hb.y + hb.height <= it.y0 + 1e-4;
            if (closeOverBarrier || underBeam) {
              it.nearMissed = true;
              this.nearMisses++;
              justNearMissed = true;
            }
          }
        }
      }
      const minD = distance + cam.nearZ - cam.playerZ - 2;
      let active = 0;
      for (const item of this.items) {
        if (!item.taken && (item.end ?? item.d) > minD) this.items[active++] = item;
      }
      this.items.length = active;
      if (this.tubes.length) {
        let tActive = 0;
        for (const t of this.tubes) {
          if (t.end > minD) this.tubes[tActive++] = t;
        }
        this.tubes.length = tActive;
      }
      return { crashed, nearMiss: justNearMissed, pickedPowerup, shieldSaved, smashed };
    }
    spawnGridWave(speed) {
      const d = this.nextRow;
      const progress = Math.min(1, this.rowIndex / 28);
      const minBlock = progress < 0.25 ? 4 : 5;
      const maxBlock = progress < 0.4 ? 6 : 7;
      const blockCount = minBlock + Math.floor(this.rand() * (maxBlock - minBlock + 1));
      const openCount = Math.max(2, 9 - blockCount);

      const prevSafe = this.lastSafeCells.length ? this.lastSafeCells : [{ x: 1, y: 1 }];
      const anchor = prevSafe[Math.floor(this.rand() * prevSafe.length)];
      const reachable = [];
      for (let x = 0; x < 3; x++) {
        for (let y = 0; y < 3; y++) {
          if (Math.abs(x - anchor.x) + Math.abs(y - anchor.y) <= 1) {
            reachable.push({ x, y });
          }
        }
      }
      const firstSafe = reachable[Math.floor(this.rand() * reachable.length)];
      const safeSet = new Set([`${firstSafe.x},${firstSafe.y}`]);
      const safeList = [firstSafe];

      while (safeList.length < openCount) {
        const rx = Math.floor(this.rand() * 3);
        const ry = Math.floor(this.rand() * 3);
        const key = `${rx},${ry}`;
        if (!safeSet.has(key)) {
          safeSet.add(key);
          safeList.push({ x: rx, y: ry });
        }
      }
      this.lastSafeCells = safeList;

      // В заблокированные ячейки ставим неоновые барьеры (СТОП)
      const waveBlocks = [];
      for (let y = 0; y < 3; y++) {
        const y0 = GRID3X3.cellBottoms[y];
        const y1 = y0 + GRID3X3.cellHeight;
        for (let x = 0; x < 3; x++) {
          if (safeSet.has(`${x},${y}`)) continue;
          const blk = {
            type: "block",
            d,
            lane: x,
            altLane: y,
            x: laneToX(x),
            w: 1.88,
            y0,
            y1,
            depth: O.depth,
            color: "block",
            taken: false,
            nearMissed: true
          };
          this.items.push(blk);
          waveBlocks.push(blk);
        }
      }

      // После 15-й волны: редкие движущиеся ячейки-барьеры (никогда не перекрывают firstSafe)
      if (this.rowIndex >= 15 && safeList.length >= 2 && this.rand() < 0.3) {
        const candidates = [];
        for (const blk of waveBlocks) {
          const dirs = [
            { dx: 1, dy: 0, axis: "x" },
            { dx: -1, dy: 0, axis: "x" },
            { dx: 0, dy: 1, axis: "y" },
            { dx: 0, dy: -1, axis: "y" }
          ];
          for (const dir of dirs) {
            const nx = blk.lane + dir.dx;
            const ny = blk.altLane + dir.dy;
            if (nx < 0 || nx > 2 || ny < 0 || ny > 2) continue;
            if (!safeSet.has(`${nx},${ny}`)) continue;
            if (nx === firstSafe.x && ny === firstSafe.y) continue;
            candidates.push({ blk, nx, ny, axis: dir.axis });
          }
        }
        if (candidates.length > 0) {
          const pick = candidates[Math.floor(this.rand() * candidates.length)];
          const blk = pick.blk;
          blk.gridMove = true;
          blk.moveAxis = pick.axis;
          blk.color = "beam";
          blk.movePhase = this.rand() * Math.PI * 2;
          blk.moveSpeed = 2.4 + this.rand() * 1.1;
          if (pick.axis === "x") {
            blk.moveFrom = laneToX(blk.lane);
            blk.moveTo = laneToX(pick.nx);
          } else {
            blk.moveFrom = GRID3X3.cellBottoms[blk.altLane];
            blk.moveTo = GRID3X3.cellBottoms[pick.ny];
          }
        }
      }

      this.rowIndex++;
      const spacing = Math.max(15, speed * this.gapTime, reactionDistance(speed, 0.34));

      // Диагональный «туннель из монет» между волнами (~38%) или монета в свободной ячейке
      if (this.rowIndex > 1 && this.rand() < 0.38) {
        const leadDist = Math.min(spacing * 0.62, 11.5);
        const steps = 4;
        for (let i = 0; i < steps; i++) {
          const t = i / (steps - 1);
          const cx = laneToX(anchor.x) + (laneToX(firstSafe.x) - laneToX(anchor.x)) * t;
          const cy = GRID3X3.cellBottoms[anchor.y] + (GRID3X3.cellBottoms[firstSafe.y] - GRID3X3.cellBottoms[anchor.y]) * t + 0.12;
          this.addCoin(d - leadDist * (1 - t), cx, cy);
        }
      } else if (this.rand() < 0.82) {
        const coinCell = safeList[Math.floor(this.rand() * safeList.length)];
        this.addCoin(d, laneToX(coinCell.x), GRID3X3.cellBottoms[coinCell.y] + 0.12);
      }
      const powerCell = safeList.length > 1 ? safeList[1] : safeList[0];
      if (powerCell) {
        this.maybeSpawnPowerup(d, powerCell.x, GRID3X3.cellBottoms[powerCell.y] + 0.08);
      }

      this.nextRow = d + spacing;
    }
    spawnRowFixed(fallbackSpeed) {
      const d = this.nextRow;
      const speed = this.speedAt ? this.speedAt(d) : fallbackSpeed;
      this.spawnRow(speed, 0, false, false);
      let lastEnd = d;
      for (const it of this.items) {
        if (it.type === "coin" || isPowerup(it)) continue;
        lastEnd = Math.max(lastEnd, it.end ?? it.d);
      }
      const speedAfter = this.speedAt ? this.speedAt(lastEnd) : speed;
      // Минимум fixedReaction секунд (на скорости в этой точке трассы) между группами препятствий
      this.nextRow = Math.max(this.nextRow, lastEnd + speedAfter * this.fixedReaction + O.depth);
    }
    spawnRow(speed, playerDist = 0, allowOncoming = true, allowTube = true) {
      const d = this.nextRow;
      const n = CONFIG.track.laneCount;
      const lanes = Array.from({ length: n }, (_, lane) => lane);
      for (let i = n - 1; i > 0; i--) {
        const next = Math.floor(this.rand() * (i + 1));
        [lanes[i], lanes[next]] = [lanes[next], lanes[i]];
      }
      const minHumanGap = reactionDistance(speed, O.laneSwitchTime * 2 + 0.16);
      const gap = Math.max(Math.min(Math.max(speed * this.gapTime, O.minGap), O.maxGap), minHumanGap);
      const difficultyRow = this.rowIndex / CONFIG.speed.difficultyTimeScale;
      const snapshotLen = this.items.length;

      // Вводные платформы на старте уровня для знакомства с механикой
      if (this.rowIndex === 1 || this.rowIndex === 3) {
        const platform = this.rowIndex === 1 ? "train" : "cargo";
        if (d + PLATFORMS[platform].length + 5 < this.goal) {
          const item = this.addPlatform(platform, d, lanes[0]);
          if (item) {
            const spacing = platform === "train" ? 3.2 : 1.9;
            for (let offset = item.ramp + 2.3; offset < item.length - 1; offset += spacing) {
              this.addCoin(d + offset, item.x, item.y1);
            }
            const check = this.verifyHumanPassable(this.items.slice(snapshotLen), speed, playerDist);
            if (check.ok) {
              this.safeStates = check.safeStates;
              this.rowIndex++;
              this.nextRow = item.end + platformExitGap(item.y1, speed, gap);
              return;
            }
            this.items.length = snapshotLen;
          }
        }
      }

      // Вариант генерации трассы: 8-гранный туннель 360° (появляется случайно после 1 500 м)
      if (this.mode === "classic" && allowOncoming && allowTube && d >= 1500 && d - this.lastTubeEnd >= 320 && d + 380 < this.goal && this.lastPattern !== "tube360") {
        const portalConflict = this.portalDist > 0 && this.portalDist >= d - 70 && this.portalDist <= d + 420;
        if (!portalConflict && this.rand() < 0.24) {
          const length = Math.round(240 + this.rand() * 140);
          const startD = d + 10;
          const endD = startD + length;
          this.tubes.push({ d: startD, end: endD, length, entered: false, completed: false });
          this.lastTubeEnd = endD;
          this.lastPattern = "tube360";
          const exitGap = Math.max(gap * 1.35, reactionDistance(speed, 0.55));
          this.safeStates = Array.from({ length: n }, (_, lane) => ({
            lane,
            y: 0,
            mode: "run",
            readyD: endD,
            endD,
            platform: null
          }));
          this.rowIndex += 2;
          this.nextRow = endD + exitGap;
          return;
        }
      }

      // Встречный неоновый поезд на высоких дистанциях (с упреждением: точка встречи ровно в d, 2 полосы свободны)
      if (allowOncoming && d > 260 && d + 85 < this.goal && this.lastPattern !== "oncoming-train" && this.rand() < 0.13) {
        const trainLane = lanes[0];
        const coinLane = lanes[1];
        const oncomingSpeed = Math.min(13, 5.5 + speed * 0.22);
        const approachTime = Math.max(0, d - playerDist) / Math.max(1, speed);
        const leadDist = d + oncomingSpeed * approachTime;
        const train = this.addPlatform("train", leadDist, trainLane, oncomingSpeed);
        if (train) {
          this.addCoinLine(d + 2, d + 16, coinLane, 0, 5);
          this.lastPattern = "oncoming-train";
          const passSpan = Math.max(gap * 1.15, 24, PLATFORMS.train.length * speed / (speed + oncomingSpeed) + 6);
          this.safeStates = Array.from({ length: n }, (_, lane) => ({
            lane,
            y: 0,
            mode: "run",
            readyD: d + passSpan * 0.75,
            endD: d + passSpan * 0.75,
            platform: null
          })).filter((s) => s.lane !== trainLane);
          this.rowIndex++;
          this.nextRow = d + passSpan;
          return;
        }
      }

      // Использование тематических паттернов спавна (~58% рядов после разгона) с проверкой проходимости
      const availablePatterns = SPAWN_PATTERNS.filter(
        (p) => difficultyRow >= p.minDiff && p.name !== this.lastPattern && d + p.span(gap, speed) < this.goal - 5
      );
      if (!this.fixed && availablePatterns.length > 0 && this.rand() < 0.58) {
        const totalWeight = availablePatterns.reduce((acc, p) => acc + p.weight, 0);
        let roll = this.rand() * totalWeight;
        let chosen = availablePatterns[0];
        for (const p of availablePatterns) {
          roll -= p.weight;
          if (roll <= 0) {
            chosen = p;
            break;
          }
        }
        const nextD = chosen.build(this, d, gap, lanes, speed);
        const candidates = this.items.slice(snapshotLen);
        const check = this.verifyHumanPassable(candidates, speed, playerDist);
        if (check.ok) {
          this.safeStates = check.safeStates;
          this.lastPattern = chosen.name;
          const safeAnchor = check.safeStates[0];
          if (safeAnchor) this.maybeSpawnPowerup(nextD - gap * 0.45, safeAnchor.lane, 0);
          this.nextRow = nextD;
          this.items.sort((a, b) => a.d - b.d);
          this.rowIndex += 2;
          return;
        }
        // Если паттерн не прошёл проверку на проходимость — откатываем и строим безопасный ряд
        this.items.length = snapshotLen;
      }

      // Классический процедурный ряд с гарантированным свободным коридором и проверкой проходимости
      const free = lanes.pop();
      const hard = Math.min(0.7, 0.15 + difficultyRow * 0.02);
      const count = this.rand() < hard ? Math.min(2, lanes.length) : 1;
      for (const lane of lanes.slice(0, count)) {
        const keys = difficultyRow < 3 ? ["step", "barrier"] : ["step", "barrier", "beam", "block"];
        const type = keys[Math.floor(this.rand() * keys.length)];
        this.addObstacle(type, d, lane);
      }
      if (this.rand() < O.coinChance) {
        const maxCoinD = Math.min(this.goal - 2, d + gap - 3.5);
        for (let k = 0; k < (this.fixed ? 14 : 5); k++) {
          const position = d + gap * 0.2 + k * 1.6;
          if (position <= maxCoinD) this.addCoin(position, laneToX(free));
        }
      }
      const check = this.verifyHumanPassable(this.items.slice(snapshotLen), speed, playerDist);
      if (check.ok) {
        this.safeStates = check.safeStates;
        this.maybeSpawnPowerup(d + gap * 0.55, free, 0);
        this.items.sort((a, b) => a.d - b.d);
        this.rowIndex++;
        this.nextRow += gap;
      } else {
        this.items.length = snapshotLen;
        this.spawnSafeFallbackRow(d, gap, speed);
      }
    }
  };

  Object.assign(window.NG, {
    PlayerState,
    Player,
    TYPES,
    PLATFORMS,
    isPlatform,
    isPowerup,
    isSolid,
    platformHeight,
    overSurface,
    World
  });
})();

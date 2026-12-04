(() => {
  const TAU = Math.PI * 2;
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

  /* ==================== Однополосный боковой режим (2.5D Side-Scroller) ==================== */
  class SideMode {
    constructor() {
      const shared = window.NG?.createSharedSprites ? window.NG.createSharedSprites() : null;
      this.coinSprite = shared ? shared.coin : null;
      this.powerupSprites = shared ? shared.powerups : null;
      this.bgSeed = this.makeBackdrop();
      this.reset();
    }

    makeBackdrop() {
      let s = 4091;
      const rand = () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
      };
      const stars = Array.from({ length: 64 }, () => ({
        x: rand(),
        y: rand() * 0.56,
        sz: 0.9 + rand() * 1.6,
        a: 0.35 + rand() * 0.65,
        phase: rand() * TAU
      }));
      const buildRidge = (count, minH, maxH) =>
        Array.from({ length: count }, () => minH + rand() * (maxH - minH));
      const monoliths = Array.from({ length: 14 }, (_, i) => ({
        x: i / 14 + rand() * 0.05,
        w: 0.012 + rand() * 0.016,
        h: 0.05 + rand() * 0.095,
        lit: i % 2 === 0
      }));
      return {
        stars,
        ridges: [
          buildRidge(24, 0.06, 0.2),
          buildRidge(28, 0.04, 0.14),
          buildRidge(32, 0.025, 0.09)
        ],
        monoliths
      };
    }

    reset({ perk = "classic" } = {}) {
      this.perk = perk || "classic";
      this.time = 0;
      this.distance = 0;
      this.speed = 12;
      this.player = {
        y: 0,
        vy: 0,
        height: 1.05,
        slideHeight: 0.48,
        width: 1.35,
        isAirborne: false,
        jumping: false,
        sliding: false,
        slideTimer: 0,
        slideBlend: 0,
        slideOnLanding: false,
        coyoteTimer: 0,
        jumpBufferTimer: 0,
        trickTime: null,
        trickDuration: 0.34,
        flightRate: 1,
        flipResidual: 0,
        visualPitch: 0,
        surfaceHeight: 0,
        surface: null,
        landImpact: 0
      };
      this.camY = 0;
      this.camZoom = 1;
      this.items = [];
      this.particles = [];
      this.popups = [];
      this.trail = [];
      this.nextSpawnX = 28;
      this.waveIndex = 0;
      this.lastPowerupWave = 0;
      this.sparkTimer = 0;
    }

    revive(grace = 2.0) {
      const p = this.player;
      this.items = this.items.filter(
        (it) => it.type === "coin" || it.type === "shield" || it.type === "magnet" || it.type === "nitro" || it.x > this.distance + 22
      );
      this.nextSpawnX = Math.max(this.nextSpawnX, this.distance + 26);
      p.y = 0;
      p.vy = 0;
      p.isAirborne = false;
      p.jumping = false;
      p.sliding = false;
      p.slideTimer = 0;
      p.slideBlend = 0;
      p.slideOnLanding = false;
      p.trickTime = null;
      p.flightRate = 1;
      p.flipResidual = 0;
      p.surface = null;
      p.surfaceHeight = 0;
      this.trail.length = 0;
      this.addPopup("Второй шанс!", "#ffd15b", this.distance, 1.5);
      return grace;
    }

    addPopup(text, color, wx, wy) {
      if (this.popups.length >= 8) this.popups.shift();
      this.popups.push({ text, color, x: wx, y: wy, age: 0 });
    }

    spawnBurst(wx, wy, color, count = 12) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + Math.random() * 0.45;
        const spd = 2.5 + Math.random() * 7.5;
        this.particles.push({
          x: wx,
          y: wy,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd + 1.5,
          life: 0.4 + Math.random() * 0.3,
          age: 0,
          size: 2.5 + Math.random() * 3.5,
          color
        });
      }
    }

    /* ---------- Управление (прыжок, кувырок, подкат, пикирование) ---------- */
    jump() {
      const p = this.player;
      if (!p.isAirborne || p.coyoteTimer > 0) {
        this.startJump();
        return "jump";
      }
      if (p.vy < -3 && p.y - p.surfaceHeight < 0.85) {
        p.jumpBufferTimer = 0.13;
        return null;
      }
      if (p.jumping && p.trickTime === null && !p.slideOnLanding) {
        const grav = 42 * (this.perk === "ufo" ? 0.85 : 1);
        const height = Math.max(0, p.y - p.surfaceHeight);
        const remaining = (p.vy + Math.sqrt(Math.max(0, p.vy * p.vy + 2 * grav * height))) / grav;
        if (remaining > 0.05) {
          const extra = 0.24;
          p.flightRate = remaining / (remaining + extra);
          p.trickDuration = Math.min(0.34, remaining + extra);
          p.trickTime = 0;
          return "trick";
        }
      }
      return null;
    }

    startJump() {
      const p = this.player;
      p.isAirborne = true;
      p.jumping = true;
      p.sliding = false;
      p.slideTimer = 0;
      p.slideOnLanding = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
      p.flightRate = 1;
      p.trickTime = null;
      p.vy = 14.4;
    }

    slide() {
      const p = this.player;
      const fastFallVel = this.perk === "bike" ? 31 : 26;
      if (p.isAirborne) {
        p.vy = Math.min(p.vy, -fastFallVel);
        p.flightRate = 1;
        p.slideOnLanding = true;
        p.jumpBufferTimer = 0;
        return "fastFall";
      }
      this.startSlide();
      return "slide";
    }

    startSlide() {
      const p = this.player;
      p.sliding = true;
      p.slideTimer = this.perk === "bike" ? 0.58 : 0.68;
      p.slideOnLanding = false;
    }

    getFlipAngle() {
      const p = this.player;
      if (p.trickTime === null) return 0;
      const spin = clamp(p.trickTime / p.trickDuration, 0, 1);
      const eased = spin * spin * (3 - 2 * spin);
      return TAU * (0.28 * spin + 0.72 * eased);
    }

    /* ---------- Генератор волн и движущихся навстречу деталей ---------- */
    spawnWave(speed) {
      const x = this.nextSpawnX;
      this.waveIndex++;
      const diff = Math.min(1, this.waveIndex / 28);
      const minReactGap = Math.max(11.5, speed * 0.44);
      const roll = Math.random();

      let span = 0;
      let guideCoins = true;

      const meetTime = Math.max(0.25, (x - this.distance) / Math.max(8, speed));

      if (this.waveIndex === 1) {
        // Вводный катящийся энерго-ролик (встречается с игроком точно в центре дуги монет)
        const vx = -(3.8 + speed * 0.14);
        const meetX = x + 2.0;
        const lead = Math.abs(vx) * Math.max(0.25, (meetX - this.distance) / Math.max(8, speed));
        this.items.push({
          type: "roller",
          x: meetX + lead,
          y: 0,
          r: 0.56,
          vx,
          rot: 0,
          nearMissed: false,
          taken: false
        });
        this.addCoinArc(x - 1.5, x + 5.5, 0.5, 2.2, 5);
        span = 6;
        guideCoins = false;
      } else if (roll < 0.24) {
        // 1. Катящийся энерго-ролик / диск-пила навстречу
        const vx = -(4.2 + speed * (0.14 + diff * 0.1));
        const r = 0.52 + Math.random() * 0.14;
        const lead = Math.abs(vx) * meetTime;
        this.items.push({
          type: "roller",
          x: x + lead,
          y: 0,
          r,
          vx,
          rot: 0,
          nearMissed: false,
          taken: false
        });
        this.addCoinArc(x - 2.6, x + 2.6, 0.55, 2.25, 5);
        span = 5.5;
        guideCoins = false;
      } else if (roll < 0.46) {
        // 2. Мини-дрон перехватчик навстречу (верхний — подкат, или нижний — прыжок)
        const high = Math.random() < 0.68;
        const vx = -(5.0 + speed * (0.16 + diff * 0.12));
        const lead = Math.abs(vx) * meetTime;
        const y = high ? 1.05 : 0.48;
        this.items.push({
          type: "drone",
          x: x + lead,
          y,
          w: 1.35,
          h: 0.68,
          vx,
          high,
          phase: Math.random() * TAU,
          nearMissed: false,
          taken: false
        });
        if (high) {
          this.addCoinLine(x - 2.6, x + 2.6, 0.35, 4);
        } else {
          this.addCoinArc(x - 2.6, x + 2.6, 0.55, 2.3, 5);
        }
        span = 5.5;
        guideCoins = false;
      } else if (roll < 0.64) {
        // 3. Прыгающая плазма-сфера (хоппер) навстречу
        const vx = -(3.4 + speed * (0.12 + diff * 0.08));
        const lead = Math.abs(vx) * meetTime;
        this.items.push({
          type: "hopper",
          x: x + lead,
          y: 0.45,
          r: 0.46,
          vx,
          amp: 2.15 + Math.random() * 0.45,
          freq: 2.3 + Math.random() * 0.5,
          phase: Math.random() * TAU,
          nearMissed: false,
          taken: false
        });
        this.addCoinLine(x - 2.2, x + 2.2, 0.42, 4);
        span = 6.0;
        guideCoins = false;
      } else if (roll < 0.78) {
        // 4. Встречный мини-шаттл (можно перепрыгнуть или запрыгнуть на крышу)
        const vx = -(4.5 + speed * 0.14);
        const len = 4.6 + Math.random() * 1.8;
        const h = 0.92;
        const lead = Math.abs(vx) * meetTime;
        this.items.push({
          type: "shuttle",
          x: x + lead,
          y: 0,
          w: len,
          h,
          vx,
          nearMissed: false,
          taken: false
        });
        this.addCoinLine(x - 0.5, x + len * 0.65, h + 0.55, 4);
        span = len + 3.0;
        guideCoins = false;
      } else if (roll < 0.9) {
        // 5. Неоновая эстакада с рампой (верхний ярус + монеты сверху + нижняя угроза)
        const ramp = 4.8;
        const deckLen = 11 + Math.random() * 6;
        const h = 2.05;
        this.items.push({
          type: "platform",
          x,
          y: 0,
          ramp,
          w: ramp + deckLen,
          h,
          taken: false
        });
        this.addCoinLine(x + ramp + 1.2, x + ramp + deckLen - 1.2, h + 0.55, 5);
        // Под платформой катится ролик — встречается точно под серединой эстакады
        const rVx = -(3.2 + speed * 0.1);
        const underX = x + ramp + deckLen * 0.55;
        const rLead = Math.abs(rVx) * Math.max(0.25, (underX - this.distance) / Math.max(8, speed));
        this.items.push({
          type: "roller",
          x: underX + rLead,
          y: 0,
          r: 0.52,
          vx: rVx,
          rot: 0,
          nearMissed: false,
          taken: false
        });
        span = ramp + deckLen + 4.0;
        guideCoins = false;
      } else {
        // 6. Классический статичный барьер (прыжок) или лазерная балка (подкат)
        const isBeam = Math.random() < 0.5;
        if (isBeam) {
          this.items.push({
            type: "beam",
            x,
            y0: 0.72,
            y1: 2.35,
            w: 1.5,
            nearMissed: false,
            taken: false
          });
          this.addCoinLine(x - 2.0, x + 2.8, 0.32, 4);
        } else {
          this.items.push({
            type: "barrier",
            x,
            y0: 0,
            y1: 0.95,
            w: 1.15,
            nearMissed: false,
            taken: false
          });
          this.addCoinArc(x - 2.2, x + 2.6, 0.5, 2.15, 5);
        }
        span = 3.5;
        guideCoins = false;
      }

      // Периодический спавн бонуса (щит, магнит, нитро) в безопасной зоне
      if (this.waveIndex - this.lastPowerupWave >= 5 && Math.random() < 0.42) {
        const kinds = ["shield", "magnet", "nitro"];
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        this.items.push({
          type: kind,
          x: x + span + minReactGap * 0.48,
          y: 1.15,
          r: 0.52,
          taken: false
        });
        this.lastPowerupWave = this.waveIndex;
      } else if (guideCoins && Math.random() < 0.5) {
        this.addCoinLine(x, x + 4.5, 0.55, 3);
      }

      const gap = minReactGap * (0.95 + Math.random() * 0.35);
      this.nextSpawnX = x + span + gap;
    }

    addCoinLine(x0, x1, y, count) {
      for (let i = 0; i < count; i++) {
        const t = count > 1 ? i / (count - 1) : 0;
        this.items.push({
          type: "coin",
          x: x0 + (x1 - x0) * t,
          y,
          r: 0.38,
          taken: false
        });
      }
    }

    addCoinArc(x0, x1, yBase, yPeak, count) {
      for (let i = 0; i < count; i++) {
        const t = count > 1 ? i / (count - 1) : 0.5;
        const arc = Math.sin(t * Math.PI);
        this.items.push({
          type: "coin",
          x: x0 + (x1 - x0) * t,
          y: yBase + (yPeak - yBase) * arc,
          r: 0.38,
          taken: false
        });
      }
    }

    /* ---------- Основной шаг физики ---------- */
    update(dt, opts = {}) {
      const {
        baseSpeed = 12,
        shield = false,
        magnetActive = false,
        nitroActive = false,
        invulnActive = false,
        microMagnet = false
      } = opts;

      this.time += dt;
      const speed = baseSpeed + (nitroActive ? 7.5 : 0);
      this.speed = speed;
      const prevDist = this.distance;
      this.distance += speed * dt;
      const distanceDelta = this.distance - prevDist;

      while (this.nextSpawnX < this.distance + 42) {
        this.spawnWave(speed);
      }

      // Двигаем встречные объекты
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;
        if (it.vx) it.x += it.vx * dt;
        if (it.type === "roller") {
          it.rot += (it.vx || -5) * 1.9 * dt;
        } else if (it.type === "hopper") {
          it.phase += it.freq * dt;
          it.y = it.r + Math.abs(Math.sin(it.phase)) * it.amp;
        }
      }

      // Поиск опорной поверхности под игроком (земля, платформа или крыша встречного шаттла)
      const p = this.player;
      const prevY = p.y;
      let floorH = 0;
      let floorItem = null;
      const px = this.distance;

      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;
        if (it.type === "platform") {
          if (px >= it.x - 0.35 && px <= it.x + it.w + 0.35) {
            const hAt = px < it.x + it.ramp
              ? it.h * clamp((px - it.x) / it.ramp, 0, 1)
              : it.h;
            if (prevY >= hAt - 0.55 || (px < it.x + it.ramp && prevY <= hAt + 0.25)) {
              if (hAt > floorH) {
                floorH = hAt;
                floorItem = it;
              }
            }
          }
        } else if (it.type === "shuttle") {
          if (px >= it.x - 0.5 && px <= it.x + it.w + 0.5 && prevY >= it.h - 0.42) {
            if (it.h > floorH) {
              floorH = it.h;
              floorItem = it;
            }
          }
        }
      }

      p.surfaceHeight = floorH;
      p.surface = floorItem;

      if (p.coyoteTimer > 0) p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
      if (p.jumpBufferTimer > 0) p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);

      let landed = false;
      let landedTrick = false;
      let landImpact = 0;
      let jumpedAuto = false;

      if (!p.isAirborne) {
        if (floorH >= p.y - 0.02) {
          p.y = floorH;
        } else {
          p.isAirborne = true;
          p.sliding = false;
          p.slideTimer = 0;
          p.coyoteTimer = 0.09;
        }
      }

      if (p.isAirborne) {
        if (p.trickTime !== null && p.trickTime < p.trickDuration) {
          p.trickTime = Math.min(p.trickDuration, p.trickTime + dt);
        }
        const fDt = dt * p.flightRate;
        const grav = 42 * (this.perk === "ufo" ? 0.85 : 1);
        p.y += p.vy * fDt - 0.5 * grav * fDt * fDt;
        p.vy -= grav * fDt;

        if (p.y <= floorH && p.vy <= 0) {
          p.y = floorH;
          landImpact = clamp(-p.vy / 14.4, 0, 1);
          p.landImpact = landImpact;
          p.vy = 0;
          p.isAirborne = false;
          landed = true;
          landedTrick = p.trickTime !== null && p.trickTime >= p.trickDuration - 0.02;
          if (p.trickTime !== null && !landedTrick) {
            const ang = this.getFlipAngle();
            p.flipResidual = ang > Math.PI ? ang - TAU : ang;
          }
          p.trickTime = null;
          p.jumping = false;
          p.flightRate = 1;
          p.coyoteTimer = 0;
          if (p.slideOnLanding) {
            this.startSlide();
          } else if (p.jumpBufferTimer > 0) {
            this.startJump();
            jumpedAuto = true;
          }
          p.slideOnLanding = false;
        }
      }

      if (p.sliding) {
        p.slideTimer -= dt;
        if (p.slideTimer <= 0) {
          p.slideTimer = 0;
          p.sliding = false;
        }
      }
      const slideTarget = p.sliding ? 1 : 0;
      p.slideBlend += (slideTarget - p.slideBlend) * (1 - Math.exp(-26 * dt));
      p.flipResidual *= Math.exp(-15 * dt);
      if (Math.abs(p.flipResidual) < 0.002) p.flipResidual = 0;
      const pitchTarget = p.isAirborne ? clamp(p.vy * 0.032, -0.36, 0.36) : -p.slideBlend * 0.18;
      p.visualPitch += (pitchTarget - p.visualPitch) * (1 - Math.exp(-14 * dt));

      // Камера плавно следит за высотой и скоростью
      const targetCamY = Math.max(0, p.y * 0.42);
      this.camY += (targetCamY - this.camY) * (1 - Math.exp(-7 * dt));
      const speedNorm = clamp((speed - 12) / 24, 0, 1);
      const targetZoom = clamp(1 - speedNorm * 0.1 - (nitroActive ? 0.06 : 0), 0.82, 1.0);
      this.camZoom += (targetZoom - this.camZoom) * (1 - Math.exp(-4.5 * dt));

      // След двигателя и искры
      this.trail.push({ x: px - 0.65, y: p.y + 0.42 - p.slideBlend * 0.16, t: this.time });
      if (this.trail.length > 26) this.trail.shift();
      this.sparkTimer += dt;
      if (this.sparkTimer >= 0.05) {
        this.sparkTimer = 0;
        this.particles.push({
          x: px - 0.72,
          y: p.y + 0.38 - p.slideBlend * 0.14 + (Math.random() - 0.5) * 0.15,
          vx: -speed * 0.35 - Math.random() * 2,
          vy: (Math.random() - 0.5) * 1.4,
          life: 0.24,
          age: 0,
          size: 2.2,
          color: nitroActive ? "#ffd15b" : "#78f5ff"
        });
      }

      // Коллизии, монеты, бонусы и «Впритирку»
      const hbX0 = px - 0.48;
      const hbX1 = px + 0.48;
      const hbY0 = p.y + 0.06;
      const hbY1 = p.y + (p.sliding ? p.slideHeight : p.height);
      const hbMidY = (hbY0 + hbY1) * 0.5;

      let coinsCollected = 0;
      let pickedPowerup = null;
      let nearMiss = false;
      let crashed = false;
      let shieldSaved = false;
      let smashed = false;

      const pullR = magnetActive ? 8.5 : microMagnet ? 3.8 : 0;

      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;

        if (it.type === "coin") {
          const dx = px - it.x;
          const dy = hbMidY - it.y;
          const dist = Math.hypot(dx, dy);
          if (pullR > 0 && dist < pullR && dist > 0.05) {
            const pull = (magnetActive ? 22 : 11) * dt;
            it.x += (dx / dist) * pull;
            it.y += (dy / dist) * pull;
          }
          if (dist < it.r + 0.62) {
            it.taken = true;
            coinsCollected++;
            this.spawnBurst(it.x, it.y, "#ffd15b", 5);
          }
          continue;
        }

        if (it.type === "shield" || it.type === "magnet" || it.type === "nitro") {
          const dist = Math.hypot(px - it.x, hbMidY - it.y);
          if (dist < it.r + 0.7) {
            it.taken = true;
            pickedPowerup = it.type;
            this.spawnBurst(it.x, it.y, "#78f5ff", 10);
          }
          continue;
        }

        if (it.type === "platform") continue;

        let hit = false;
        let closePass = false;

        if (it.type === "roller" || it.type === "hopper") {
          const cy = it.type === "roller" ? it.r : it.y;
          const cx = clamp(it.x, hbX0, hbX1);
          const cyClamp = clamp(cy, hbY0, hbY1);
          const dist = Math.hypot(it.x - cx, cy - cyClamp);
          if (dist < it.r * 0.84) {
            hit = true;
          } else if (!it.nearMissed && it.x < px - 0.15 && it.x > px - 1.6 && dist < it.r + 1.1) {
            closePass = true;
          }
        } else if (it.type === "drone") {
          const dX0 = it.x - it.w * 0.44;
          const dX1 = it.x + it.w * 0.44;
          const dY0 = it.y - it.h * 0.42;
          const dY1 = it.y + it.h * 0.42;
          if (hbX1 > dX0 && hbX0 < dX1 && hbY1 > dY0 && hbY0 < dY1) {
            hit = true;
          } else if (!it.nearMissed && it.x < px - 0.2 && it.x > px - 1.8 && Math.abs(hbMidY - it.y) < 1.35) {
            closePass = true;
          }
        } else if (it.type === "shuttle") {
          const sX0 = it.x;
          const sX1 = it.x + it.w;
          const sY1 = it.h - 0.14;
          if (hbX1 > sX0 + 0.1 && hbX0 < sX1 - 0.1 && hbY0 < sY1 && p.surface !== it) {
            hit = true;
          }
        } else if (it.type === "barrier" || it.type === "beam") {
          const bX0 = it.x - it.w * 0.45;
          const bX1 = it.x + it.w * 0.45;
          if (hbX1 > bX0 && hbX0 < bX1 && hbY1 > it.y0 && hbY0 < it.y1) {
            hit = true;
          } else if (!it.nearMissed && it.x < px - 0.15 && it.x > px - 1.5) {
            if (it.type === "barrier" && hbY0 >= it.y1 - 0.05 && hbY0 - it.y1 < 1.2) closePass = true;
            if (it.type === "beam" && hbY1 <= it.y0 + 0.05) closePass = true;
          }
        }

        if (hit) {
          if (invulnActive || nitroActive) {
            it.taken = true;
            smashed = true;
            this.spawnBurst(it.x, hbMidY, "#ffd15b", 14);
          } else if (shield) {
            it.taken = true;
            shieldSaved = true;
            this.spawnBurst(it.x, hbMidY, "#42f5ff", 16);
            this.addPopup("Щит спас!", "#42f5ff", px, p.y + 1.4);
          } else {
            crashed = true;
            this.spawnBurst(px, hbMidY, "#ff3b5c", 22);
            break;
          }
        } else if (closePass) {
          it.nearMissed = true;
          nearMiss = true;
          this.addPopup("Впритирку +15", "#ff9f43", px, p.y + 1.35);
        }
      }

      // Очистка прошедших объектов
      const minX = this.distance - 14;
      let writeIdx = 0;
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        const endX = it.w ? it.x + it.w : it.x + 1;
        if (!it.taken && endX > minX) this.items[writeIdx++] = it;
      }
      this.items.length = writeIdx;

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.age += dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy -= 12 * dt;
        if (pt.age >= pt.life) this.particles.splice(i, 1);
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.age += dt;
        pop.y += 1.4 * dt;
        if (pop.age >= 0.95) this.popups.splice(i, 1);
      }

      return {
        distanceDelta,
        speed,
        coinsCollected,
        pickedPowerup,
        nearMiss,
        landed,
        landedTrick,
        landImpact,
        jumpedAuto,
        shieldSaved,
        smashed,
        crashed
      };
    }

    /* ---------- 2.5D Боковой рендер ---------- */
    render(ctx, w, h, frame) {
      const { sampleDayPalette, timeOfDayLabel } = window.NG;
      const { drawShipModel } = window.NG_MODELS;
      const pal = sampleDayPalette ? sampleDayPalette(frame.dayPhase ?? 0.25, frame.level) : null;
      const skin = frame.skin || { light: "#38efff", accent: "#ff4ad7", body: "#173c64", exhaust: "#ffb04c" };

      ctx.setTransform(ctx.canvas.width / Math.max(1, w), 0, 0, ctx.canvas.height / Math.max(1, h), 0, 0);
      ctx.save();

      if (frame.shake > 0) {
        ctx.translate(Math.sin(frame.time * 110) * frame.shake * 7, Math.cos(frame.time * 90) * frame.shake * 5);
      }

      const groundScreenY = h * 0.78;
      const unit = clamp(Math.min(w / 22, h / 11.5), 24, 62) * this.camZoom;
      const playerScreenX = w * 0.23;
      const toX = (wx) => playerScreenX + (wx - this.distance) * unit;
      const toY = (wy) => groundScreenY - (wy - this.camY) * unit;

      // 1. Небо и смена дня и ночи
      const sky = ctx.createLinearGradient(0, 0, 0, groundScreenY);
      if (pal) {
        sky.addColorStop(0, pal.sky[0]);
        sky.addColorStop(0.4, pal.sky[1]);
        sky.addColorStop(0.78, pal.sky[2]);
        sky.addColorStop(1, pal.sky[3]);
      } else {
        sky.addColorStop(0, "#080721");
        sky.addColorStop(1, "#351562");
      }
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, groundScreenY + 2);

      // Звёзды ночью
      if (pal && pal.night > 0.15) {
        ctx.fillStyle = "#dceeff";
        for (let i = 0; i < this.bgSeed.stars.length; i++) {
          const st = this.bgSeed.stars[i];
          const tw = 0.65 + 0.35 * Math.sin(frame.time * 2.4 + st.phase);
          ctx.globalAlpha = pal.night * st.a * tw;
          ctx.fillRect(st.x * w, st.y * groundScreenY, st.sz, st.sz);
        }
        ctx.globalAlpha = 1;
      }

      // Солнце / луна
      if (pal) {
        const sunAng = (frame.dayPhase ?? 0.25) * TAU;
        const elev = Math.sin(sunAng);
        const sunR = Math.min(w, h) * 0.11;
        const cx = w * 0.72;
        const cy = groundScreenY - Math.max(-0.15, Math.abs(elev)) * groundScreenY * 0.56;
        const halo = ctx.createRadialGradient(cx, cy, sunR * 0.2, cx, cy, sunR * 3.2);
        halo.addColorStop(0, (pal.night > 0.55 ? "#9ec4ff" : pal.halo) + "55");
        halo.addColorStop(1, "#00000000");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, sunR * 3.2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = pal.night > 0.55 ? "#e6f2ff" : pal.sun[0];
        ctx.beginPath();
        ctx.arc(cx, cy, sunR * 0.78, 0, TAU);
        ctx.fill();
      }

      // 2. 3 слоя параллакс-гор и монолитов
      const ridgeSpeeds = [0.06, 0.14, 0.28];
      for (let layer = 0; layer < 3; layer++) {
        const pts = this.bgSeed.ridges[layer];
        const segW = w / 10;
        const scroll = (this.distance * ridgeSpeeds[layer] * unit) % (pts.length * segW);
        ctx.fillStyle = pal ? pal.mountains[layer] : "#1d1438";
        ctx.beginPath();
        ctx.moveTo(0, groundScreenY);
        for (let x = -segW; x <= w + segW * 2; x += segW) {
          const idx = Math.floor((x + scroll) / segW);
          const wrap = ((idx % pts.length) + pts.length) % pts.length;
          const peakH = pts[wrap] * h;
          ctx.lineTo(x - ((scroll % segW + segW) % segW), groundScreenY - peakH);
        }
        ctx.lineTo(w, groundScreenY);
        ctx.closePath();
        ctx.fill();
      }

      // Монолиты на горизонте
      const monoScroll = (this.distance * 0.35 * unit) % w;
      ctx.fillStyle = pal ? pal.monolith : "#150e2e";
      for (let i = 0; i < this.bgSeed.monoliths.length; i++) {
        const m = this.bgSeed.monoliths[i];
        let mx = ((m.x * w - monoScroll) % w + w) % w;
        const mw = m.w * w;
        const mh = m.h * h;
        ctx.fillRect(mx, groundScreenY - mh, mw, mh);
        if (m.lit) {
          ctx.fillStyle = "#00f0ff55";
          ctx.fillRect(mx + mw * 0.45, groundScreenY - mh * 0.78, 2, mh * 0.28);
          ctx.fillStyle = pal ? pal.monolith : "#150e2e";
        }
      }

      // 3. Неоновая трасса (пол с 2.5D перспективой)
      const gY = toY(0);
      const groundGrad = ctx.createLinearGradient(0, gY, 0, h);
      if (pal) {
        groundGrad.addColorStop(0, pal.road[0]);
        groundGrad.addColorStop(0.35, pal.road[1]);
        groundGrad.addColorStop(1, pal.road[2]);
      } else {
        groundGrad.addColorStop(0, "#1c1338");
        groundGrad.addColorStop(1, "#090716");
      }
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, gY, w, h - gY + 2);

      // Бегущие линии сетки на земле
      ctx.strokeStyle = "#00f0ff33";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const stepW = unit * 2.2;
      const offX = ((this.distance * unit) % stepW + stepW) % stepW;
      for (let sx = -offX; sx < w + stepW; sx += stepW) {
        ctx.moveTo(sx, gY);
        ctx.lineTo(sx - (h - gY) * 0.55, h);
      }
      for (let k = 1; k <= 3; k++) {
        const ly = gY + (h - gY) * (k * k / 11);
        ctx.moveTo(0, ly);
        ctx.lineTo(w, ly);
      }
      ctx.stroke();

      // Яркая неоновая кромка трассы
      ctx.strokeStyle = "#00f0ff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, gY);
      ctx.lineTo(w, gY);
      ctx.stroke();
      ctx.strokeStyle = "#ffffffaa";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, gY);
      ctx.lineTo(w, gY);
      ctx.stroke();

      // 4. Объекты трассы: эстакады, движущиеся детали, барьеры, монеты, бонусы
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;
        const sx = toX(it.x);
        if (sx < -unit * 10 || sx > w + unit * 6) continue;

        if (it.type === "platform") {
          const x0 = sx;
          const xRamp = toX(it.x + it.ramp);
          const x1 = toX(it.x + it.w);
          const yTop = toY(it.h);
          const yBot = toY(0);
          ctx.fillStyle = "#12213bee";
          ctx.beginPath();
          ctx.moveTo(x0, yBot);
          ctx.lineTo(xRamp, yTop);
          ctx.lineTo(x1, yTop);
          ctx.lineTo(x1, yTop + unit * 0.32);
          ctx.lineTo(xRamp, yTop + unit * 0.32);
          ctx.lineTo(x0 + unit * 0.6, yBot);
          ctx.closePath();
          ctx.fill();
          // Опоры эстакады
          ctx.fillStyle = "#19355c";
          ctx.fillRect(xRamp + unit * 0.5, yTop + unit * 0.32, unit * 0.28, yBot - (yTop + unit * 0.32));
          ctx.fillRect(x1 - unit * 0.8, yTop + unit * 0.32, unit * 0.28, yBot - (yTop + unit * 0.32));
          // Неоновый верхний край
          ctx.strokeStyle = "#54f5ff";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x0, yBot);
          ctx.lineTo(xRamp, yTop);
          ctx.lineTo(x1, yTop);
          ctx.stroke();
        } else if (it.type === "roller") {
          // Катящийся неоновый диск-пила
          const r = it.r * unit;
          const cy = toY(it.r);
          ctx.save();
          ctx.translate(sx, cy);
          ctx.rotate(it.rot);
          ctx.fillStyle = "#26081a";
          ctx.strokeStyle = "#ff2bd6";
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          const teeth = 8;
          for (let t = 0; t < teeth * 2; t++) {
            const a = (t / (teeth * 2)) * TAU;
            const rad = t % 2 === 0 ? r : r * 0.76;
            if (t === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
            else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = "#ffd15b";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.38, 0, TAU);
          ctx.stroke();
          ctx.restore();
        } else if (it.type === "drone") {
          // Мини-дрон перехватчик с красным лучом-сканером
          const cy = toY(it.y);
          const dw = it.w * unit;
          const dh = it.h * unit;
          ctx.save();
          ctx.translate(sx, cy);
          // Луч-сканер влево
          const scan = ctx.createLinearGradient(-dw * 0.4, 0, -dw * 2.2, 0);
          scan.addColorStop(0, "#ff3b5c88");
          scan.addColorStop(1, "#ff3b5c00");
          ctx.fillStyle = scan;
          ctx.beginPath();
          ctx.moveTo(-dw * 0.4, -dh * 0.15);
          ctx.lineTo(-dw * 2.2, -dh * 0.48);
          ctx.lineTo(-dw * 2.2, dh * 0.48);
          ctx.lineTo(-dw * 0.4, dh * 0.15);
          ctx.closePath();
          ctx.fill();
          // Корпус дрона
          ctx.fillStyle = "#1b0b24";
          ctx.strokeStyle = "#ff9f43";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-dw * 0.5, 0);
          ctx.lineTo(-dw * 0.12, -dh * 0.48);
          ctx.lineTo(dw * 0.46, -dh * 0.25);
          ctx.lineTo(dw * 0.5, dh * 0.25);
          ctx.lineTo(-dw * 0.12, dh * 0.48);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ff3b5c";
          ctx.beginPath();
          ctx.arc(-dw * 0.2, 0, dh * 0.2, 0, TAU);
          ctx.fill();
          ctx.restore();
        } else if (it.type === "hopper") {
          // Прыгающая плазма-сфера
          const r = it.r * unit;
          const cy = toY(it.y);
          const gy = toY(0);
          // Тень на земле
          ctx.fillStyle = "#ff5fd244";
          ctx.beginPath();
          ctx.ellipse(sx, gy + 2, r * 0.9, r * 0.22, 0, 0, TAU);
          ctx.fill();
          // Сфера
          ctx.fillStyle = "#2b0a2e";
          ctx.strokeStyle = "#ff5fd2";
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(sx, cy, r, 0, TAU);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(sx - r * 0.22, cy - r * 0.22, r * 0.28, 0, TAU);
          ctx.fill();
        } else if (it.type === "shuttle") {
          // Встречный мини-шаттл
          const sw = it.w * unit;
          const sh = it.h * unit;
          const yTop = toY(it.h);
          // Свет фар впереди
          const beam = ctx.createLinearGradient(sx, yTop + sh * 0.55, sx - unit * 3.5, yTop + sh * 0.55);
          beam.addColorStop(0, "#ffd15b77");
          beam.addColorStop(1, "#ffd15b00");
          ctx.fillStyle = beam;
          ctx.fillRect(sx - unit * 3.5, yTop + sh * 0.25, unit * 3.5, sh * 0.65);

          ctx.fillStyle = "#2a0e1d";
          ctx.strokeStyle = "#ff3b5c";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(sx, yTop + sh);
          ctx.lineTo(sx + unit * 0.55, yTop);
          ctx.lineTo(sx + sw, yTop);
          ctx.lineTo(sx + sw, yTop + sh);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Верхняя посадочная полоса (подсказка, что можно запрыгнуть)
          ctx.strokeStyle = "#54f5ff";
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(sx + unit * 0.55, yTop);
          ctx.lineTo(sx + sw, yTop);
          ctx.stroke();
        } else if (it.type === "barrier") {
          const bw = it.w * unit;
          const yTop = toY(it.y1);
          const yBot = toY(it.y0);
          ctx.fillStyle = "#2b0d2d";
          ctx.strokeStyle = "#ff2bd6";
          ctx.lineWidth = 2.4;
          ctx.fillRect(sx - bw * 0.5, yTop, bw, yBot - yTop);
          ctx.strokeRect(sx - bw * 0.5, yTop, bw, yBot - yTop);
        } else if (it.type === "beam") {
          const bw = it.w * unit;
          const yTop = toY(it.y1);
          const yBot = toY(it.y0);
          const yG = toY(0);
          ctx.fillStyle = "#ff9f4355";
          ctx.fillRect(sx - bw * 0.45, yBot, 4, yG - yBot);
          ctx.fillStyle = "#2b160d";
          ctx.strokeStyle = "#ff9f43";
          ctx.lineWidth = 2.4;
          ctx.fillRect(sx - bw * 0.5, yTop, bw, yBot - yTop);
          ctx.strokeRect(sx - bw * 0.5, yTop, bw, yBot - yTop);
        } else if (it.type === "coin") {
          const r = it.r * unit * 1.35;
          const cy = toY(it.y);
          const spin = 0.28 + 0.72 * Math.abs(Math.cos(frame.time * 3.5 + it.x));
          if (this.coinSprite) {
            ctx.drawImage(this.coinSprite, sx - r * spin, cy - r, r * 2 * spin, r * 2);
          } else {
            ctx.fillStyle = "#ffd15b";
            ctx.beginPath();
            ctx.ellipse(sx, cy, r * spin, r, 0, 0, TAU);
            ctx.fill();
          }
        } else if (it.type === "shield" || it.type === "magnet" || it.type === "nitro") {
          const r = it.r * unit * 1.5;
          const cy = toY(it.y + Math.sin(frame.time * 4.5 + it.x) * 0.14);
          const spr = this.powerupSprites?.[it.type];
          if (spr) ctx.drawImage(spr, sx - r, cy - r, r * 2, r * 2);
        }
      }

      // 4.5 Телеграфы у правого края экрана для быстрых встречных деталей
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken || !it.vx) continue;
        const sx = toX(it.x);
        if (sx <= w + 6 || sx > w + unit * 16) continue;
        const warnY = clamp(toY(it.type === "roller" || it.type === "shuttle" ? 0.6 : it.y), 64, gY - 18);
        const pulse = 0.55 + 0.45 * Math.sin(frame.time * 18);
        ctx.save();
        ctx.globalAlpha = pulse;
        if (it.type === "drone") {
          ctx.strokeStyle = "#ff3b5c66";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([7, 7]);
          ctx.beginPath();
          ctx.moveTo(w - 34, warnY);
          ctx.lineTo(w * 0.45, warnY);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.fillStyle = "#2b0714dd";
        ctx.strokeStyle = it.type === "drone" ? "#ff9f43" : "#ff3b5c";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(w - 24, warnY, 13, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 14px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", w - 24, warnY + 0.5);
        ctx.restore();
      }

      // 5. Неоновый след глайдера
      if (this.trail.length > 1) {
        const col = frame.nitroTimer > 0 ? "#ffd15b" : skin.light;
        ctx.save();
        ctx.lineCap = "round";
        for (let i = 1; i < this.trail.length; i++) {
          const a = this.trail[i - 1];
          const b = this.trail[i];
          const frac = i / this.trail.length;
          ctx.strokeStyle = col;
          ctx.globalAlpha = frac * 0.72;
          ctx.lineWidth = 1.5 + frac * 6.5;
          ctx.beginPath();
          ctx.moveTo(toX(a.x), toY(a.y));
          ctx.lineTo(toX(b.x), toY(b.y));
          ctx.stroke();
        }
        ctx.restore();
      }

      // 6. Частицы
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        ctx.globalAlpha = clamp(1 - pt.age / pt.life, 0, 1);
        ctx.fillStyle = pt.color;
        ctx.fillRect(toX(pt.x) - pt.size * 0.5, toY(pt.y) - pt.size * 0.5, pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // 7. 3D-глайдер в профиль (все 31 скин и 10 моделей работают из коробки!)
      const p = this.player;
      const crash = clamp(frame.crashTime / 1.05, 0, 1);
      const blink = frame.invulnTimer > 0 && frame.nitroTimer <= 0 ? (0.42 + 0.58 * Math.abs(Math.sin(frame.time * 24))) : 1;
      const py = toY(p.y + 0.45 - p.slideBlend * 0.16);
      if (crash < 0.96 && frame.ship) {
        ctx.save();
        ctx.globalAlpha = (1 - crash * 0.88) * blink;
        const flip = this.getFlipAngle() + p.flipResidual;
        drawShipModel(ctx, playerScreenX, py, unit * 1.95, frame.ship, {
          yaw: Math.PI * 0.5,
          pitch: -(p.visualPitch + flip + crash * 2.8),
          roll: p.slideBlend * 0.22 + crash * 3.2,
          view: -0.06,
          thrust: (1 - crash) * (frame.nitroTimer > 0 ? 1.3 : 0.85),
          time: frame.time
        });
        if (frame.shield && crash === 0) {
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = "#42f5ff";
          ctx.fillStyle = "#42f5ff1a";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(playerScreenX, py, unit * 0.92, 0, TAU);
          ctx.fill();
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
        }
        ctx.restore();
      }

      // 8. Быстрые детали на переднем плане (усиливают ощущение скорости)
      if (!frame.reducedMotion) {
        const fgStep = w * 0.55;
        const fgOff = ((this.distance * 1.65 * unit) % fgStep + fgStep) % fgStep;
        ctx.fillStyle = "#040614aa";
        for (let fx = w - fgOff; fx > -40; fx -= fgStep) {
          ctx.fillRect(fx, gY + (h - gY) * 0.25, 10, h - gY);
        }
      }

      // 9. Всплывающий текст
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < this.popups.length; i++) {
        const pop = this.popups[i];
        ctx.globalAlpha = clamp(1 - pop.age / 0.95, 0, 1);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, toX(pop.x), toY(pop.y));
      }
      ctx.globalAlpha = 1;

      if (frame.flash > 0) {
        ctx.fillStyle = "#ff224c";
        ctx.globalAlpha = frame.flash * 0.34;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }

      ctx.restore();
      this.drawHud(ctx, w, h, frame, timeOfDayLabel);
    }

    drawHud(ctx, w, h, frame, timeOfDayLabel) {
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

      ctx.textAlign = "right";
      ctx.fillStyle = "#e8f6ff";
      ctx.fillText(`Рекорд ${frame.best}`, w - padRight, padTop);
      let rightY = padTop + fs * 0.85;
      ctx.fillStyle = "#78f5ff";
      ctx.fillText("1 ПОЛОСА · ВИД СБОКУ", w - padRight, rightY);
      rightY += subFs * 1.35;
      if (timeOfDayLabel) {
        ctx.fillStyle = "#d8e9ffbb";
        ctx.fillText(timeOfDayLabel(frame.dayPhase ?? 0.25), w - padRight, rightY);
      }

      if (this.time < 3.8 && frame.state === "playing") {
        ctx.globalAlpha = clamp((3.8 - this.time) / 1.0, 0, 1) * 0.88;
        ctx.textAlign = "center";
        ctx.fillStyle = "#cfeaff";
        ctx.font = "700 13px system-ui, sans-serif";
        ctx.fillText("↑ Прыжок / Кувырок  ·  ↓ Подкат / Пикирование", w * 0.5, h - Math.max(36, (ins.bottom || 0) + 28));
      }
      ctx.restore();
    }
  }

  window.NG_SIDE_MODE = { SideMode };
})();

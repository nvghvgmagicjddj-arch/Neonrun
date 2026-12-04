(() => {
  window.NG = window.NG || {};
  const { CONFIG } = window.NG;
  /* ==================== Ввод и буферизация команд ==================== */
  var Action = Object.freeze({
    LEFT: "left",
    RIGHT: "right",
    JUMP: "jump",
    SLIDE: "slide",
    PAUSE: "pause",
    RESTART: "restart",
    TAP: "tap",
    TOUCH_TAP: "touch-tap",
    MUTE: "mute",
    MUSIC: "music"
  });

  var Input = class {
    constructor(target) {
      this.target = target;
      this.listeners = new Set();
      this.keyMap = new Map();
      this.pointer = null;
      this.gridMode = false;
      this.errorMode = false;
      this.touchMode = "swipe";
      this.lastTap = { time: -Infinity, x: 0, y: 0 };
      this.gpPrev = { x: 0, y: 0, jump: false, slide: false, pause: false };
      for (const [action, codes] of Object.entries(CONFIG.controls.keys)) {
        for (const code of codes) this.keyMap.set(code, action);
      }
      this.onKeyDown = this.onKeyDown.bind(this);
      this.onPointerDown = this.onPointerDown.bind(this);
      this.onPointerMove = this.onPointerMove.bind(this);
      this.onPointerUp = this.onPointerUp.bind(this);
      this.onContextMenu = (e) => e.preventDefault();
      window.addEventListener("keydown", this.onKeyDown);
      target.addEventListener("pointerdown", this.onPointerDown);
      target.addEventListener("pointermove", this.onPointerMove);
      target.addEventListener("pointerup", this.onPointerUp);
      target.addEventListener("pointercancel", this.onPointerUp);
      target.addEventListener("contextmenu", this.onContextMenu);
    }
    setGridMode(flag) {
      this.gridMode = Boolean(flag);
    }
    setErrorMode(flag) {
      this.errorMode = Boolean(flag);
    }
    setTouchMode(mode) {
      this.touchMode = mode === "joystick" ? "joystick" : "swipe";
    }
    onAction(callback) {
      this.listeners.add(callback);
      return () => this.listeners.delete(callback);
    }
    emit(action) {
      for (const callback of this.listeners) callback(action);
    }
    destroy() {
      window.removeEventListener("keydown", this.onKeyDown);
      this.target.removeEventListener("pointerdown", this.onPointerDown);
      this.target.removeEventListener("pointermove", this.onPointerMove);
      this.target.removeEventListener("pointerup", this.onPointerUp);
      this.target.removeEventListener("pointercancel", this.onPointerUp);
      this.target.removeEventListener("contextmenu", this.onContextMenu);
      this.listeners.clear();
    }
    pollGamepad() {
      if (!navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      let pad = null;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) {
          pad = pads[i];
          break;
        }
      }
      if (!pad) return;
      const dead = 0.42;
      const axX = pad.axes[0] ?? 0;
      const axY = pad.axes[1] ?? 0;
      const dLeft = pad.buttons[14]?.pressed;
      const dRight = pad.buttons[15]?.pressed;
      const dUp = pad.buttons[12]?.pressed;
      const dDown = pad.buttons[13]?.pressed;
      const dirX = dRight || axX > dead ? 1 : (dLeft || axX < -dead ? -1 : 0);
      const dirY = dUp || axY < -dead ? 1 : (dDown || axY > dead ? -1 : 0);
      const btnJump = Boolean(pad.buttons[0]?.pressed);
      const btnSlide = Boolean(pad.buttons[1]?.pressed);
      const btnPause = Boolean(pad.buttons[9]?.pressed);

      if (!this.errorMode) {
        if (dirX !== this.gpPrev.x) {
          if (dirX === -1) this.emit(Action.LEFT);
          else if (dirX === 1) this.emit(Action.RIGHT);
        }
        if (dirY !== this.gpPrev.y) {
          if (dirY === 1) this.emit(Action.JUMP);
          else if (dirY === -1) this.emit(Action.SLIDE);
        }
        if (btnJump && !this.gpPrev.jump) this.emit(Action.JUMP);
        if (btnSlide && !this.gpPrev.slide) this.emit(Action.SLIDE);
      }
      if (btnPause && !this.gpPrev.pause) this.emit(Action.PAUSE);

      this.gpPrev.x = dirX;
      this.gpPrev.y = dirY;
      this.gpPrev.jump = btnJump;
      this.gpPrev.slide = btnSlide;
      this.gpPrev.pause = btnPause;
    }
    onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target?.closest?.("select, input, textarea")) return;
      if (e.target?.closest?.("button") && [" ", "Spacebar", "Enter"].includes(e.key)) return;
      const legacyCode = e.key === " " || e.key === "Spacebar" ? "Space" : e.key;
      const action = this.keyMap.get(e.code) ?? this.keyMap.get(legacyCode);
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      if (this.errorMode && (action === "left" || action === "right" || action === "jump" || action === "slide")) return;
      this.emit(action);
    }
    onPointerDown(e) {
      if (this.errorMode) return;
      if (e.target.closest?.("button, #menu, #overlay")) return;
      if (this.pointer) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      this.pointer = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        anchorX: e.clientX,
        anchorY: e.clientY,
        startTime: performance.now(),
        moved: false,
        vLock: 0
      };
      try {
        this.target.setPointerCapture(e.pointerId);
      } catch {
      }
    }
    onPointerMove(e) {
      if (this.errorMode) return;
      const p = this.pointer;
      if (!p || p.id !== e.pointerId) return;
      if (this.touchMode === "swipe") {
        if (p.moved) return;
        const dx = e.clientX - p.startX;
        const dy = e.clientY - p.startY;
        if (Math.hypot(dx, dy) < CONFIG.controls.swipeThreshold) return;
        p.moved = true;
        if (Math.abs(dx) >= Math.abs(dy)) {
          this.emit(dx > 0 ? Action.RIGHT : Action.LEFT);
        } else {
          this.emit(dy < 0 ? Action.JUMP : Action.SLIDE);
        }
        return;
      }
      // Невидимый плавающий джойстик: точка касания — центр, смещение переключает полосы и высоту без отрыва пальца
      const step = Math.max(24, Math.min(44, Math.min(window.innerWidth, window.innerHeight) * 0.075));
      let dx = e.clientX - p.anchorX;
      let dy = e.clientY - p.anchorY;

      while (dx >= step) {
        this.emit(Action.RIGHT);
        p.anchorX += step;
        dx -= step;
        p.moved = true;
      }
      while (dx <= -step) {
        this.emit(Action.LEFT);
        p.anchorX -= step;
        dx += step;
        p.moved = true;
      }

      if (this.gridMode) {
        while (dy <= -step) {
          this.emit(Action.JUMP);
          p.anchorY -= step;
          dy += step;
          p.moved = true;
        }
        while (dy >= step) {
          this.emit(Action.SLIDE);
          p.anchorY += step;
          dy -= step;
          p.moved = true;
        }
      } else {
        if (dy <= -step && p.vLock !== 1) {
          this.emit(Action.JUMP);
          p.vLock = 1;
          p.anchorY = e.clientY;
          p.moved = true;
        } else if (dy >= step && p.vLock !== -1) {
          this.emit(Action.SLIDE);
          p.vLock = -1;
          p.anchorY = e.clientY;
          p.moved = true;
        } else if (p.vLock !== 0 && Math.abs(dy) < step * 0.4) {
          p.vLock = 0;
        }
      }
    }
    onPointerUp(e) {
      if (this.errorMode) return;
      const p = this.pointer;
      if (!p || p.id !== e.pointerId) return;
      this.pointer = null;
      try {
        this.target.releasePointerCapture(e.pointerId);
      } catch {
      }
      if (e.type === "pointercancel" || p.moved) return;
      const cfg = CONFIG.controls;
      const now = performance.now();
      const dist = Math.hypot(e.clientX - p.startX, e.clientY - p.startY);
      if (now - p.startTime > cfg.tapMaxTime || dist > cfg.tapMoveTolerance) return;
      this.emit(e.pointerType === "touch" ? Action.TOUCH_TAP : Action.TAP);
      const sinceLastTap = now - this.lastTap.time;
      const distFromLastTap = Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y);
      if (sinceLastTap <= cfg.doubleTapInterval && distFromLastTap <= cfg.doubleTapDistance) {
        this.lastTap.time = -Infinity;
        this.emit(cfg.doubleTapAction);
      } else {
        this.lastTap = { time: now, x: e.clientX, y: e.clientY };
      }
    }
  };

  Object.assign(window.NG, { Action, Input });
})();

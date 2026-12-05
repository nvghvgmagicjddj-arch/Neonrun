(() => {
  const STEP = 0.2; // 5 кадров/сек — компактно для ссылки и плавно при интерполяции
  const VERSION = 1;
  const MAX_FRAMES = 900; // до 3 минут записи
  const GHOST_TRACK_SEED = 202612;
  const GHOST_TRACK_GOAL = 1000;

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

  function toBase64Url(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function fromBase64Url(str) {
    let s = str.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
    const utf8 = unescape(encodeURIComponent(str));
    const arr = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i++) arr[i] = utf8.charCodeAt(i);
    return arr;
  }

  function decodeUtf8(bytes) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(bytes);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(bin));
  }

  function skinIdToIndex(skinId) {
    const skins = window.NG?.SKINS || [];
    const idx = skins.findIndex((s) => s.id === skinId);
    return idx >= 0 && idx < 255 ? idx : 0;
  }

  function skinIndexToId(idx) {
    const skins = window.NG?.SKINS || [];
    return skins[idx]?.id || "neon";
  }

  /* ==================== Кодирование / декодирование ссылки ==================== */
  function encodeGhost(ghost) {
    if (!ghost || !Array.isArray(ghost.frames) || ghost.frames.length < 2) return "";
    const cleanName = String(ghost.name || "Игрок").trim().slice(0, 16) || "Игрок";
    let nameBytes = encodeUtf8(cleanName);
    if (nameBytes.length > 48) nameBytes = nameBytes.subarray(0, 48);

    const frames = ghost.frames.slice(0, MAX_FRAMES);
    const totalBytes = 13 + nameBytes.length + frames.length * 4;
    const buf = new Uint8Array(totalBytes);
    const view = new DataView(buf.buffer);

    let off = 0;
    buf[off++] = VERSION;
    buf[off++] = skinIdToIndex(ghost.skinId);
    view.setUint32(off, (Number(ghost.seed) || GHOST_TRACK_SEED) >>> 0, false);
    off += 4;
    view.setUint32(off, Math.max(1000, Math.round(Number(ghost.timeMs) || 60000)) >>> 0, false);
    off += 4;
    buf[off++] = nameBytes.length;
    buf.set(nameBytes, off);
    off += nameBytes.length;
    view.setUint16(off, frames.length, false);
    off += 2;

    let prevD = 0;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const dd = clamp(Math.round((f.d - prevD) * 10), 0, 255);
      prevD += dd / 10;
      const qx = clamp(Math.round((f.x + 4) * 30), 0, 255);
      const qy = clamp(Math.round(f.y * 30), 0, 255);
      const flags = (f.flags || 0) & 0x07;
      buf[off++] = dd;
      buf[off++] = qx;
      buf[off++] = qy;
      buf[off++] = flags;
    }

    return toBase64Url(buf);
  }

  function extractToken(rawInput) {
    if (!rawInput || typeof rawInput !== "string") return "";
    const s = rawInput.trim();
    const match = s.match(/(?:^|[#?&])ghost=([A-Za-z0-9_-]+)/);
    if (match) return match[1];
    if (/^[A-Za-z0-9_-]{16,}$/.test(s)) return s;
    return "";
  }

  function decodeGhost(rawInput) {
    try {
      const token = extractToken(rawInput);
      if (!token) return null;
      const buf = fromBase64Url(token);
      if (buf.length < 17) return null;
      const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

      let off = 0;
      const ver = buf[off++];
      if (ver !== VERSION) return null;
      const skinIdx = buf[off++];
      const seed = view.getUint32(off, false);
      off += 4;
      const timeMs = view.getUint32(off, false);
      off += 4;
      const nameLen = buf[off++];
      if (off + nameLen + 2 > buf.length) return null;
      const name = decodeUtf8(buf.subarray(off, off + nameLen)).trim().slice(0, 16) || "Друг";
      off += nameLen;
      const frameCount = view.getUint16(off, false);
      off += 2;
      if (frameCount < 2 || frameCount > MAX_FRAMES || off + frameCount * 4 > buf.length) return null;

      const frames = new Array(frameCount);
      let d = 0;
      for (let i = 0; i < frameCount; i++) {
        const dd = buf[off++];
        const qx = buf[off++];
        const qy = buf[off++];
        const flags = buf[off++];
        d += dd / 10;
        frames[i] = {
          d,
          x: qx / 30 - 4,
          y: qy / 30,
          flags
        };
      }

      return {
        id: `gh_${seed}_${timeMs}_${name.slice(0, 6)}`,
        name,
        skinId: skinIndexToId(skinIdx),
        seed,
        timeMs,
        distance: Math.round(d),
        frames,
        token
      };
    } catch {
      return null;
    }
  }

  function buildGhostLink(ghost, vkAppId = null) {
    const token = ghost?.token || encodeGhost(ghost);
    if (!token) return "";
    const params = new URLSearchParams(window.location.search);
    const appId = vkAppId || params.get("vk_app_id");
    if (appId) {
      return `https://vk.com/app${appId}#ghost=${token}`;
    }
    const base = window.location.href.split("#")[0];
    return `${base}#ghost=${token}`;
  }

  function extractGhostFromHash() {
    const hash = window.location.hash || "";
    const search = window.location.search || "";
    const fromHash = decodeGhost(hash);
    if (fromHash) return fromHash;
    return decodeGhost(search);
  }

  function formatGhostTime(timeMs) {
    const sec = Math.max(0, Number(timeMs) || 0) / 1000;
    return `${sec.toFixed(2)} с`;
  }

  /* ==================== Запись заезда ==================== */
  class GhostRecorder {
    constructor() {
      this.reset();
    }
    reset() {
      this.frames = [];
      this.nextSampleTime = 0;
    }
    sample(runTime, distance, player, nitroActive = false) {
      if (this.frames.length >= MAX_FRAMES) return;
      if (runTime + 1e-6 < this.nextSampleTime) return;
      const flags =
        (player.slideBlend > 0.35 ? 1 : 0) |
        (player.trickTime !== null ? 2 : 0) |
        (nitroActive ? 4 : 0);
      this.frames.push({
        d: Math.max(0, distance),
        x: player.x,
        y: Math.max(0, player.y),
        flags
      });
      this.nextSampleTime += STEP;
      if (this.nextSampleTime < runTime) {
        this.nextSampleTime = Math.ceil(runTime / STEP) * STEP;
      }
    }
    finish({ name = "Игрок", skinId = "neon", totalTime = 0, distance = 0, player = null, seed = GHOST_TRACK_SEED } = {}) {
      if (player && this.frames.length < MAX_FRAMES) {
        const last = this.frames[this.frames.length - 1];
        if (!last || Math.abs(distance - last.d) > 0.2) {
          this.frames.push({
            d: Math.max(0, distance),
            x: player.x,
            y: Math.max(0, player.y),
            flags: 0
          });
        }
      }
      const ghost = {
        id: `self_${seed}_${Date.now().toString(36)}`,
        name: String(name || "Игрок").trim().slice(0, 16) || "Игрок",
        skinId,
        seed,
        timeMs: Math.max(1000, Math.round(totalTime * 1000)),
        distance: Math.round(distance),
        frames: this.frames.slice()
      };
      ghost.token = encodeGhost(ghost);
      return ghost;
    }
  }

  /* ==================== Воспроизведение призрака ==================== */
  class GhostPlayer {
    constructor(ghost = null) {
      this.ghost = null;
      this.setGhost(ghost);
    }
    setGhost(ghost) {
      this.ghost = ghost && Array.isArray(ghost.frames) && ghost.frames.length >= 2 ? ghost : null;
    }
    getStateAt(runTime) {
      const g = this.ghost;
      if (!g) return null;
      const frames = g.frames;
      const maxTime = (frames.length - 1) * STEP;
      if (runTime <= 0) {
        const f = frames[0];
        return {
          d: f.d,
          x: f.x,
          y: f.y,
          tilt: 0,
          slide: Boolean(f.flags & 1),
          trick: Boolean(f.flags & 2),
          nitro: Boolean(f.flags & 4),
          finished: false,
          name: g.name,
          skinId: g.skinId,
          timeMs: g.timeMs
        };
      }
      if (runTime >= maxTime) {
        const f = frames[frames.length - 1];
        return {
          d: f.d,
          x: f.x,
          y: f.y,
          tilt: 0,
          slide: false,
          trick: false,
          nitro: false,
          finished: true,
          name: g.name,
          skinId: g.skinId,
          timeMs: g.timeMs
        };
      }
      const pos = runTime / STEP;
      const i0 = Math.floor(pos);
      const i1 = Math.min(frames.length - 1, i0 + 1);
      const t = pos - i0;
      const a = frames[i0];
      const b = frames[i1];
      const dx = b.x - a.x;
      return {
        d: a.d + (b.d - a.d) * t,
        x: a.x + dx * t,
        y: a.y + (b.y - a.y) * t,
        tilt: clamp(dx * 0.22, -0.36, 0.36),
        slide: Boolean((t < 0.5 ? a.flags : b.flags) & 1),
        trick: Boolean((t < 0.5 ? a.flags : b.flags) & 2),
        nitro: Boolean((t < 0.5 ? a.flags : b.flags) & 4),
        finished: false,
        name: g.name,
        skinId: g.skinId,
        timeMs: g.timeMs
      };
    }
  }

  /* ==================== Встроенные призраки-чемпионы (Бронза / Серебро / Золото) ==================== */
  function makeBotGhost({ id, name, skinId, targetTimeSec, seed = GHOST_TRACK_SEED, goal = GHOST_TRACK_GOAL, phase = 0 }) {
    const count = Math.ceil(targetTimeSec / STEP) + 1;
    const frames = new Array(count);
    const laneW = 2.2;
    for (let i = 0; i < count; i++) {
      const t = Math.min(targetTimeSec, i * STEP);
      const frac = t / targetTimeSec;
      // Плавный разгон, имитирующий реальную физику трассы
      const easedDist = goal * (0.78 * frac + 0.22 * frac * frac);
      const laneWave = Math.sin(t * 0.65 + phase) + 0.45 * Math.sin(t * 1.45 + phase * 2);
      const lane = laneWave > 0.55 ? 2 : laneWave < -0.55 ? 0 : 1;
      const x = (lane - 1) * laneW;
      const jumpCycle = (t + phase) % 4.6;
      const y = jumpCycle < 0.55 ? Math.sin((jumpCycle / 0.55) * Math.PI) * 1.9 : 0;
      frames[i] = { d: easedDist, x, y, flags: y > 1.3 ? 2 : 0 };
    }
    const ghost = {
      id,
      name,
      skinId,
      seed,
      timeMs: Math.round(targetTimeSec * 1000),
      distance: goal,
      builtin: true,
      frames
    };
    ghost.token = encodeGhost(ghost);
    return ghost;
  }

  const BUILTIN_GHOSTS = [
    makeBotGhost({ id: "bot_bronze", name: "Бронзовый бот", skinId: "neon", targetTimeSec: 58.0, phase: 0.4 }),
    makeBotGhost({ id: "bot_silver", name: "Серебряный бот", skinId: "chrome", targetTimeSec: 50.5, phase: 1.7 }),
    makeBotGhost({ id: "bot_gold", name: "Золотой бот", skinId: "gold", targetTimeSec: 44.5, phase: 2.9 })
  ];

  window.NG_GHOST = {
    STEP,
    GHOST_TRACK_SEED,
    GHOST_TRACK_GOAL,
    GhostRecorder,
    GhostPlayer,
    encodeGhost,
    decodeGhost,
    buildGhostLink,
    extractGhostFromHash,
    formatGhostTime,
    BUILTIN_GHOSTS
  };
})();

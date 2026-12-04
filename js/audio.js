(() => {
  window.NG = window.NG || {};
  /* ==================== Синтезатор звука (Web Audio API) ==================== */
  class SoundEngine {
    constructor(enabled = true, musicEnabled = true) {
      this.enabled = enabled;
      this.musicEnabled = musicEnabled;
      this.ctx = null;
      this.master = null;
      this.engineOsc = null;
      this.engineSub = null;
      this.engineGain = null;
      this.engineFilter = null;
      this.musicFilter = null;
      this.musicGain = null;
      this.musicNextTime = 0;
      this.musicStep = 0;
      this.noiseBuffer = null;
      this.coinStreak = 0;
      this.lastCoinTime = 0;
      this.lastBeatTime = -10;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.34;
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -14;
        this.compressor.knee.value = 12;
        this.compressor.ratio.value = 6;
        this.compressor.attack.value = 0.004;
        this.compressor.release.value = 0.15;
        this.master.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer();
        this.setupEngineHum();
        this.setupMusicBus();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    init(forMusic = false) {
      if (forMusic ? !this.musicEnabled : !this.enabled) return false;
      return this.ensureContext();
    }

    unlock() {
      if (!this.enabled && !this.musicEnabled) return false;
      return this.ensureContext();
    }

    suspend() {
      if (this.ctx && this.ctx.state === "running") this.ctx.suspend().catch(() => {});
    }

    setupMusicBus() {
      const now = this.ctx.currentTime;
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = "lowpass";
      this.musicFilter.frequency.setValueAtTime(340, now);
      this.musicFilter.Q.setValueAtTime(1.8, now);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.setValueAtTime(0.0001, now);

      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.master);
    }

    setMusicEnabled(flag) {
      this.musicEnabled = flag;
      if (!flag) {
        this.updateMusic(false);
      } else {
        this.init(true);
      }
    }

    updateMusic(active, speed = 11, musicCfg = null) {
      if (active && this.musicEnabled && !this.ctx) {
        this.init(true);
      }
      if (!this.ctx || !this.musicGain || !this.musicFilter) return;
      const now = this.ctx.currentTime;
      if (!this.musicEnabled || !active || this.ctx.state !== "running") {
        this.musicGain.gain.setTargetAtTime(0.0001, now, 0.08);
        this.musicNextTime = 0;
        return;
      }
      const normSpeed = Math.max(0, Math.min(1, (speed - 10) / 17));
      const cutoff = 300 + normSpeed * 620;
      this.musicFilter.frequency.setTargetAtTime(cutoff, now, 0.12);
      this.musicGain.gain.setTargetAtTime(0.24, now, 0.12);

      const bpmBase = musicCfg?.bpmBase ?? 112;
      const bpm = bpmBase + normSpeed * 16;
      const stepDur = 60 / bpm / 2;
      if (this.musicNextTime === 0 || this.musicNextTime < now - 0.15) {
        this.musicNextTime = now + 0.02;
      }
      const bassRoots = musicCfg?.roots ?? [55.0, 43.65, 65.41, 49.0];
      const arpOffsets = musicCfg?.arp ?? [0, 12, 7, 12, 3, 12, 7, 10];
      const bassWave = musicCfg?.bassWave ?? "sawtooth";
      const arpWave = musicCfg?.arpWave ?? "triangle";
      while (this.musicNextTime < now + 0.14) {
        const t = this.musicNextTime;
        const step = this.musicStep;
        const bar = Math.floor(step / 8) % bassRoots.length;
        const beat = step % 8;
        const root = bassRoots[bar];

        const bass = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        bass.type = bassWave;
        bass.frequency.setValueAtTime(beat % 2 === 1 ? root * 2 : root, t);
        bGain.gain.setValueAtTime(0.001, t);
        bGain.gain.linearRampToValueAtTime(0.25, t + 0.012);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.9);
        bass.connect(bGain);
        bGain.connect(this.musicFilter);
        bass.start(t);
        bass.stop(t + stepDur * 0.95);

        if (beat % 2 === 0 || normSpeed > 0.3) {
          const semi = arpOffsets[beat % arpOffsets.length];
          const arpFreq = root * 4 * Math.pow(2, semi / 12);
          const arp = this.ctx.createOscillator();
          const aGain = this.ctx.createGain();
          arp.type = arpWave;
          arp.frequency.setValueAtTime(arpFreq, t);
          aGain.gain.setValueAtTime(0.001, t);
          aGain.gain.linearRampToValueAtTime(0.09, t + 0.01);
          aGain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.78);
          arp.connect(aGain);
          aGain.connect(this.musicFilter);
          arp.start(t);
          arp.stop(t + stepDur * 0.82);
        }

        if (beat === 0 || beat === 4) {
          this.lastBeatTime = t;
          const kick = this.ctx.createOscillator();
          const kGain = this.ctx.createGain();
          kick.type = "sine";
          kick.frequency.setValueAtTime(118, t);
          kick.frequency.exponentialRampToValueAtTime(38, t + 0.09);
          kGain.gain.setValueAtTime(0.24, t);
          kGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
          kick.connect(kGain);
          kGain.connect(this.master);
          kick.start(t);
          kick.stop(t + 0.12);
        }

        this.musicStep = (this.musicStep + 1) % 32;
        this.musicNextTime += stepDur;
      }
    }

    getBeatPulse() {
      if (!this.ctx || !this.musicEnabled || this.ctx.state !== "running") return 0;
      const dt = this.ctx.currentTime - this.lastBeatTime;
      if (dt < 0 || dt > 0.2) return 0;
      const k = 1 - dt / 0.2;
      return k * k;
    }

    playCountdown(go = false) {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(go ? 880 : 523.25, now);
      if (go) osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.12);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.22 : 0.12));
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + (go ? 0.24 : 0.13));
    }

    createNoiseBuffer() {
      const length = this.ctx.sampleRate * 1.2;
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      return buffer;
    }

    setupEngineHum() {
      const now = this.ctx.currentTime;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = "lowpass";
      this.engineFilter.frequency.setValueAtTime(160, now);
      this.engineFilter.Q.setValueAtTime(2.2, now);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.setValueAtTime(0.0001, now);

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = "sawtooth";
      this.engineOsc.frequency.setValueAtTime(62, now);

      this.engineSub = this.ctx.createOscillator();
      this.engineSub.type = "triangle";
      this.engineSub.frequency.setValueAtTime(31, now);

      this.engineOsc.connect(this.engineFilter);
      this.engineSub.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);

      this.engineOsc.start(now);
      this.engineSub.start(now);
    }

    updateEngine(active, speed = 11, airborne = false, sliding = false) {
      if (!this.ctx || !this.engineGain) return;
      const now = this.ctx.currentTime;
      if (!this.enabled || !active || this.ctx.state !== "running") {
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
        return;
      }
      const normSpeed = Math.max(0, Math.min(1, (speed - 10) / 18));
      const baseFreq = 58 + normSpeed * 44 + (airborne ? 12 : 0) - (sliding ? 9 : 0);
      const cutoff = 150 + normSpeed * 260 + (airborne ? 90 : 0);
      const vol = 0.045 + normSpeed * 0.035;
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.07);
      this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.07);
      this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
      this.engineGain.gain.setTargetAtTime(vol, now, 0.09);
    }

    setEnabled(flag) {
      this.enabled = flag;
      if (!flag) {
        this.updateEngine(false);
      } else {
        this.init(false);
      }
    }

    playLane(dir = 1) {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      const startFreq = dir > 0 ? 290 : 330;
      const endFreq = dir > 0 ? 430 : 235;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.085);

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    playJump() {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.16);

      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    playTrick() {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + idx * 0.036;
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.17);
      });
    }

    playSlide(fastFall = false) {
      if (!this.init() || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(fastFall ? 1200 : 850, now);
      filter.frequency.exponentialRampToValueAtTime(280, now + 0.2);
      filter.Q.value = 1.6;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(now);
      src.stop(now + 0.23);
    }

    playLand(impact = 0.5) {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(135 + impact * 40, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.11);

      gain.gain.setValueAtTime(0.15 + impact * 0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.13);
    }

    playCoin(streak = null, delay = 0) {
      if (!this.init()) return;
      const now = this.ctx.currentTime + Math.max(0, delay);
      if (Number.isFinite(streak)) {
        this.coinStreak = Math.max(0, Math.min(streak, 10));
      } else if (now - this.lastCoinTime < 0.85) {
        this.coinStreak = Math.min(this.coinStreak + 1, 10);
      } else {
        this.coinStreak = 0;
      }
      this.lastCoinTime = now;

      const semitoneBoost = Math.pow(2, this.coinStreak / 12);
      const f1 = 880 * semitoneBoost;
      const f2 = 1318.5 * semitoneBoost;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f1, now);
      osc.frequency.setValueAtTime(f2, now + 0.045);

      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    playNearMiss() {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    playCrash() {
      this.updateEngine(false);
      this.updateMusic(false);
      if (!this.init()) return;
      const now = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.48);
      oscGain.gain.setValueAtTime(0.32, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.connect(oscGain);
      oscGain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.52);

      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(1600, now);
        filter.frequency.exponentialRampToValueAtTime(120, now + 0.55);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.34, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.master);
        src.start(now);
        src.stop(now + 0.58);
      }
    }

    playWin() {
      this.updateEngine(false);
      this.updateMusic(false);
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      chord.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.065;
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.4);
      });
    }

    playUi() {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.045);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.06);
    }

    playPowerup(kind) {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const seq = kind === "nitro" ? [587.33, 880, 1174.66] : kind === "magnet" ? [493.88, 659.25, 987.77] : [440, 659.25, 880];
      seq.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.045;
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.22);
      });
    }

    playShieldBreak() {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.26);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.3);
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "highpass";
        filter.frequency.setValueAtTime(1400, now);
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.16, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.master);
        src.start(now);
        src.stop(now + 0.24);
      }
    }

    playBuy() {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      [659.25, 987.77, 1318.5].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.05;
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.24);
      });
    }

    playError() {
      if (!this.init()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(135, now + 0.14);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.17);
    }
  }

  window.NG.SoundEngine = SoundEngine;
})();

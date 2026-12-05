(() => {
  window.NG = window.NG || {};
  /* ==================== Адаптивное качество (PERF) ====================
     4 уровня: 0 low · 1 mid · 2 high · 3 ultra (= визуал v15 без изменений).
     Сначала снижается то, что глазом почти не видно (разрешение canvas, частота
     пересчёта неба, blur в CSS, второстепенные ореолы), потом — частота кадров.
     Уровень растёт обратно, если устройство держит 60 FPS с запасом. */
  var PERF_TIERS = [
    { name: "low",   maxDpr: 1.0,  pixels: 0.72e6, skyScale: 0.65, skyInterval: 0.5,  fpsCap: 60, halo: false, trailGlow: false, blur: false, shipLod: 1, faceStroke: false, screenWash: false },
    { name: "mid",   maxDpr: 1.2,  pixels: 1.25e6, skyScale: 0.85, skyInterval: 0.25, fpsCap: 60, halo: true,  trailGlow: false, blur: false, shipLod: 0, faceStroke: true,  screenWash: false },
    { name: "high",  maxDpr: 1.45, pixels: 1.85e6, skyScale: 1,    skyInterval: 0.36, fpsCap: 60, halo: true,  trailGlow: true,  blur: false, shipLod: 0, faceStroke: true,  screenWash: true  },
    { name: "ultra", maxDpr: 1.65, pixels: 2304e3, skyScale: 1,    skyInterval: 0.32, fpsCap: 0,  halo: true,  trailGlow: true,  blur: true,  shipLod: 0, faceStroke: true,  screenWash: true  }
  ];
  var PERF = Object.assign({ tier: 3, minStep: 0 }, PERF_TIERS[3]);
  window.NG_PERF = PERF;
  var PerfGov = (() => {
    const KEY = "ng_perf_tier";
    const mem = navigator.deviceMemory || 4;
    const cores = navigator.hardwareConcurrency || 4;
    let tier = mem <= 2 || cores <= 2 ? 1 : mem <= 4 || cores <= 4 ? 2 : 3;
    try {
      const saved = parseInt(localStorage.getItem(KEY), 10);
      if (saved >= 0 && saved <= 3) tier = Math.min(tier, saved);
    } catch (e) { /* storage недоступен — не страшно */ }
    const forced = /[?&]perf=([0-3])\b/.exec(location.search);
    let fixed = false;
    if (forced) { tier = +forced[1]; fixed = true; }
    let onChange = null, settle = 1500, upgrades = 0, locked = fixed, good = 0, bad = 0, sum = 0;
    const win = [];
    function apply(next) {
      tier = next;
      Object.assign(PERF, PERF_TIERS[tier], { tier, minStep: PERF_TIERS[tier].fpsCap ? 1000 / PERF_TIERS[tier].fpsCap : 0 });
      if (document.body) document.body.classList.toggle("perf-lite", !PERF.blur);
      if (onChange) onChange();
    }
    function persist() { try { localStorage.setItem(KEY, String(tier)); } catch (e) { /* ignore */ } }
    function reset(ms) { win.length = 0; sum = 0; good = 0; bad = 0; settle = ms; }
    // dt — интервал между вызовами requestAnimationFrame (мс), включая пропущенные нами кадры
    function tick(dt) {
      if (fixed) return;
      if (dt <= 0 || dt > 250) { win.length = 0; sum = 0; settle = Math.max(settle, 800); return; } // переключение вкладки, GC
      if (settle > 0) { settle -= dt; return; }
      win.push(dt); sum += dt;
      if (win.length < 60) return;
      const sorted = win.slice().sort((a, b) => a - b);
      const nominal = Math.min(17.5, Math.max(7, sorted[6]));   // ≈ период развёртки экрана
      const avg = sum / win.length, p90 = sorted[54];
      win.length = 0; sum = 0;
      if (avg > nominal * 1.3) {
        good = 0;
        if (++bad >= 2 && tier > 0) {
          if (upgrades > 0) locked = true;                      // неудачная попытка роста — больше не пробуем
          apply(tier - 1); persist(); reset(1200);
        }
      } else {
        bad = 0;
        if (avg < nominal * 1.08 && p90 < nominal * 1.4) good++; else good = 0;
        if (!locked && good >= 6 && tier < 3 && upgrades < 3) { // ~6 с стабильного запаса
          upgrades++; apply(tier + 1); persist(); reset(1200);
        }
      }
    }
    apply(tier);
    return {
      tick,
      bind(fn) { onChange = fn; },
      get tier() { return tier; },
      set(t) { fixed = true; apply(Math.max(0, Math.min(3, t | 0))); }
    };
  })();

  Object.assign(window.NG, { PERF_TIERS, PERF, PerfGov });
})();

(() => {
  window.NG = window.NG || {};
  // Адаптивное качество для общего бюджета 33,3 мс на кадр.
  var PERF_TIERS = [
    { name: "low",   maxDpr: 1,    pixels: 1.0e6, skyScale: 0.8,  skyInterval: 0.65, halo: false, trailGlow: false, blur: false, shipLod: 1, faceStroke: false, screenWash: false },
    { name: "mid",   maxDpr: 1.5,  pixels: 2.0e6, skyScale: 1, skyInterval: 0.25, halo: true,  trailGlow: false, blur: false, shipLod: 0, faceStroke: true,  screenWash: false },
    { name: "high",  maxDpr: 2,    pixels: 3.2e6, skyScale: 1,    skyInterval: 0.36, halo: true,  trailGlow: true,  blur: false, shipLod: 0, faceStroke: true,  screenWash: true  },
    { name: "ultra", maxDpr: 2,    pixels: 4.2e6, skyScale: 1,    skyInterval: 0.32, halo: true,  trailGlow: true,  blur: true,  shipLod: 0, faceStroke: true,  screenWash: true  }
  ];
  var PERF = Object.assign({ tier: 3, resolutionScale: 1 }, PERF_TIERS[3]);
  window.NG_PERF = PERF;
  var PerfGov = (() => {
    const KEY = "ng_perf_tier";
    const mem = navigator.deviceMemory || 4;
    const cores = navigator.hardwareConcurrency || 4;
    const mobile = window.matchMedia("(pointer: coarse)").matches;
    let tier = mem <= 2 || cores <= 2 ? 0 : mobile ? 1 : mem <= 4 || cores <= 4 ? 2 : 3;
    try {
      const saved = parseInt(localStorage.getItem(KEY), 10);
      if (saved >= 0 && saved <= 3) tier = Math.min(tier, saved);
    } catch (e) { /* storage недоступен — не страшно */ }
    const forced = /[?&]perf=([0-3])\b/.exec(location.search);
    let fixed = false;
    if (forced) { tier = +forced[1]; fixed = true; }
    const scales = [1, 0.9, 0.8];
    let resolutionStep = 0;
    let onChange = null, lastFrame = null, settle = 1000, good = 0, bad = 0;
    const intervals = [];
    function apply(next) {
      tier = next;
      Object.assign(PERF, PERF_TIERS[tier], { tier, resolutionScale: scales[resolutionStep] });
      if (document.body) document.body.classList.toggle("perf-lite", !PERF.blur);
      if (onChange) onChange();
    }
    function reset(ms = 1000) {
      lastFrame = null;
      intervals.length = 0;
      good = bad = 0;
      settle = ms;
    }
    function tick(timestamp) {
      if (fixed) return;
      const dt = timestamp - (lastFrame ?? timestamp);
      lastFrame = timestamp;
      if (dt <= 0) return;
      if (settle > 0) { settle -= dt; return; }
      intervals.push(Math.min(dt, 300));
      const severe = intervals.length === 12 && intervals.filter(ms => ms >= 50).length >= 6;
      if (!severe && intervals.length < 45) return;
      const slow = intervals.filter(ms => ms > 43).length;
      const mean = intervals.reduce((sum, ms) => sum + ms, 0) / intervals.length;
      intervals.length = 0;
      if (severe || slow >= 5 || mean > 36) {
        good = 0;
        if (++bad < 2 && !severe) return;
        // Сначала уменьшаем число пикселей, сохраняя свет и декор текущего профиля.
        if (resolutionStep < scales.length - 1) {
          resolutionStep++;
          apply(tier);
          reset();
        } else if (tier > 0) {
          apply(tier - 1);
          try { localStorage.setItem(KEY, String(tier)); } catch (e) { /* storage может быть недоступен */ }
          reset();
        }
      } else {
        bad = 0;
        if (slow > 1 || mean > 34.5) { good = 0; return; }
        if (++good >= 8 && (resolutionStep > 0 || tier < 3)) {
          if (resolutionStep > 0) {
            resolutionStep--;
            apply(tier);
          } else {
            apply(tier + 1);
            try { localStorage.setItem(KEY, String(tier)); } catch (e) { /* storage может быть недоступен */ }
          }
          reset();
        }
      }
    }
    apply(tier);
    return {
      tick,
      reset,
      bind(fn) { onChange = fn; },
      get tier() { return tier; },
      set(t) { fixed = true; resolutionStep = 0; apply(Math.max(0, Math.min(3, t | 0))); }
    };
  })();

  Object.assign(window.NG, { PERF_TIERS, PERF, PerfGov });
})();

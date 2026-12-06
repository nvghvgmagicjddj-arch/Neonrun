(() => {
  window.NG = window.NG || {};
  /* ==================== Интеграция ВК Игры (VK Bridge) ==================== */
  var VKIntegration = class {
    constructor(container) {
      this.container = container;
      this.bridge = null;
      this.ready = false;
      this.rewardReady = false;
      this.interstitialReady = false;
      this.cloudKey = "neon_glider_v1";
      this.saveTimer = null;
      this.pendingPayload = null;
      this.saving = false;
      this.retryMs = 1000;
      this.onAdStateChange = null;
      this.onAdStart = null;
      this.onAdEnd = null;
    }
    async init(onCloudData, hooks = {}) {
      this.onCloudData = onCloudData;
      this.getProfile = hooks.getProfile;
      this.onAdStateChange = hooks.onAdState || null;
      this.onAdStart = hooks.onAdStart || null;
      this.onAdEnd = hooks.onAdEnd || null;
      let bridge = window.vkBridge;
      if (!bridge || typeof bridge.send !== "function") {
        if (window.__vkBridgeReady) {
          try {
            bridge = await withTimeout(window.__vkBridgeReady, 6000);
          } catch {
            bridge = window.vkBridge;
          }
        } else {
          await new Promise((resolve) => {
            if (document.readyState === "complete") resolve();
            else window.addEventListener("load", resolve, { once: true });
          });
          bridge = window.vkBridge;
        }
      }
      if (!bridge || typeof bridge.send !== "function") return;
      this.bridge = bridge;
      try {
        if (typeof bridge.subscribe === "function") {
          bridge.subscribe((event) => {
            const type = event?.detail?.type;
            const data = event?.detail?.data;
            if (type === "VKWebAppUpdateConfig" && data?.insets) {
              this.applyInsets(data.insets);
              hooks.onInsets?.();
            } else if (type === "VKWebAppViewHide") {
              hooks.onHide?.();
            } else if (type === "VKWebAppViewRestore") {
              hooks.onRestore?.();
            }
          });
        }
        await withTimeout(bridge.send("VKWebAppInit"), 8000);
        this.ready = true;
        this.refreshAds();
        const cloud = await this.loadCloud();
        if (cloud && onCloudData) onCloudData(cloud);
        if (this.getProfile) this.saveCloud(this.getProfile());
      } catch {
        this.ready = false;
      }
    }
    async checkAd(adFormat) {
      if (!this.ready || !this.bridge) return false;
      try {
        const res = await withTimeout(this.bridge.send("VKWebAppCheckNativeAds", { ad_format: adFormat }), 8000);
        const ok = Boolean(res?.result);
        if (adFormat === "reward") this.rewardReady = ok;
        else if (adFormat === "interstitial") this.interstitialReady = ok;
        this.onAdStateChange?.(adFormat, ok);
        return ok;
      } catch {
        if (adFormat === "reward") this.rewardReady = false;
        else if (adFormat === "interstitial") this.interstitialReady = false;
        this.onAdStateChange?.(adFormat, false);
        return false;
      }
    }
    refreshAds() {
      if (!this.ready) return;
      this.checkAd("reward");
      this.checkAd("interstitial");
    }
    applyInsets(insets) {
      if (!this.container || !insets) return;
      const set = (name, val) => {
        if (Number.isFinite(val)) this.container.style.setProperty(name, `${Math.max(0, val)}px`);
      };
      set("--vk-inset-top", insets.top);
      set("--vk-inset-right", insets.right);
      set("--vk-inset-bottom", insets.bottom);
      set("--vk-inset-left", insets.left);
    }
    async loadCloud(strict = false) {
      if (!this.ready || !this.bridge) return null;
      try {
        const res = await withTimeout(this.bridge.send("VKWebAppStorageGet", { keys: [this.cloudKey] }), 8000);
        const raw = res?.keys?.find((k) => k.key === this.cloudKey)?.value;
        return raw ? JSON.parse(raw) : null;
      } catch (error) {
        if (strict) throw error;
        return null;
      }
    }
    saveCloud(payload) {
      this.pendingPayload = payload;
      if (!this.ready || !this.bridge || this.saving || this.saveTimer !== null) return;
      this.saveTimer = setTimeout(() => this.flushCloud(), 450);
    }
    serializeCloudPayload(payload) {
      // VKWebAppStorageSet имеет жёсткий лимит 4096 байт на ключ:
      // исключаем тяжёлые токены призраков (они хранятся в localStorage).
      const cloudObj = { ...payload };
      delete cloudObj.savedGhosts;
      const encoder = new TextEncoder();
      const bytes = value => encoder.encode(value).byteLength;
      let raw = JSON.stringify(cloudObj);
      if (bytes(raw) > 4096 && Array.isArray(cloudObj.missions)) {
        cloudObj.missions = cloudObj.missions.map(({ type, scope, target, progress, reward, done }) => ({
          type, scope, target, progress, reward, done
        }));
        raw = JSON.stringify(cloudObj);
      }
      if (bytes(raw) > 4096) {
        delete cloudObj.missions;
        raw = JSON.stringify(cloudObj);
      }
      return bytes(raw) <= 4096 ? raw : null;
    }
    async flushCloud() {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      if (!this.pendingPayload || !this.ready || !this.bridge || this.saving) return;
      this.saving = true;
      let failed = false;
      try {
        if (this.onCloudData && this.getProfile) {
          const cloud = await this.loadCloud(true);
          if (cloud) this.onCloudData(cloud);
          this.pendingPayload = this.getProfile();
        }
        const payload = this.pendingPayload;
        const value = this.serializeCloudPayload(payload);
        if (!value) return;
        const response = await withTimeout(this.bridge.send("VKWebAppStorageSet", { key: this.cloudKey, value }), 8000);
        if (response?.result === false) throw new Error("VK storage rejected the save");
        if (this.pendingPayload === payload) this.pendingPayload = null;
        this.retryMs = 1000;
      } catch {
        failed = true;
      } finally {
        this.saving = false;
        if (this.pendingPayload && (failed || this.serializeCloudPayload(this.pendingPayload))) {
          this.saveTimer = setTimeout(() => this.flushCloud(), failed ? this.retryMs : 450);
          if (failed) this.retryMs = Math.min(this.retryMs * 2, 30000);
        }
      }
    }
    async showInterstitial() {
      if (!this.ready || !this.bridge) return false;
      let muted = false;
      try {
        const available = this.interstitialReady || await this.checkAd("interstitial");
        if (!available) return false;
        muted = true;
        this.onAdStart?.("interstitial");
        const res = await withTimeout(this.bridge.send("VKWebAppShowNativeAds", { ad_format: "interstitial" }), 120000);
        this.checkAd("interstitial");
        return Boolean(res?.result);
      } catch {
        return false;
      } finally {
        if (muted) this.onAdEnd?.("interstitial");
      }
    }
    async showRewarded() {
      if (!this.ready || !this.bridge) return false;
      let muted = false;
      try {
        const available = this.rewardReady || await this.checkAd("reward");
        if (!available) return false;
        muted = true;
        this.onAdStart?.("reward");
        const res = await withTimeout(this.bridge.send("VKWebAppShowNativeAds", { ad_format: "reward" }), 120000);
        this.checkAd("reward");
        return Boolean(res?.result);
      } catch {
        return false;
      } finally {
        if (muted) this.onAdEnd?.("reward");
      }
    }
    async showLeaderboard(score) {
      if (!this.ready || !this.bridge) return false;
      try {
        await withTimeout(this.bridge.send("VKWebAppShowLeaderBoardBox", { user_result: Math.max(0, Math.floor(score || 0)) }), 15000);
        return true;
      } catch {
        return false;
      }
    }
    async addToFavorites() {
      if (!this.ready || !this.bridge) return false;
      try {
        const res = await withTimeout(this.bridge.send("VKWebAppAddToFavorites"), 15000);
        return Boolean(res?.result);
      } catch {
        return false;
      }
    }
    async inviteFriend() {
      if (!this.ready || !this.bridge) return false;
      try {
        await withTimeout(this.bridge.send("VKWebAppShowInviteBox", {}), 20000);
        return true;
      } catch {
        return false;
      }
    }
    async shareStory(blobDataUrl) {
      if (!this.ready || !this.bridge) return false;
      try {
        await withTimeout(this.bridge.send("VKWebAppShowStoryBox", { background_type: "image", blob: blobDataUrl }), 25000);
        return true;
      } catch {
        return false;
      }
    }
    async getUserName() {
      if (!this.ready || !this.bridge) return "Игрок";
      try {
        const u = await withTimeout(this.bridge.send("VKWebAppGetUserInfo"), 5000);
        return (u?.first_name || "Игрок").slice(0, 16);
      } catch {
        return "Игрок";
      }
    }
    async shareLink(link) {
      if (this.ready && this.bridge) {
        try {
          await withTimeout(this.bridge.send("VKWebAppShare", { link }), 20000);
          return "vk";
        } catch {
        }
      }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(link);
          return "copied";
        }
      } catch {
      }
      window.prompt("Скопируйте ссылку-вызов и отправьте другу:", link);
      return "prompt";
    }
  };

  // Защита от «вечного» ожидания VK Bridge: иначе зависший промис блокирует кнопки экрана результата.
  function withTimeout(promise, ms) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }

  Object.assign(window.NG, { VKIntegration, withTimeout });
})();

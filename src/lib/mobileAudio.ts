import type { AudioPipelineState, DspSettings } from "./tauri";

class MobileAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private title: string | null = null;
  private artist: string | null = null;
  private artworkUrl: string | null = null;
  private durationHintMs: number | null = null;
  private lastError: string | null = null;
  private isBuffering = false;
  private started = false;
  private userVolume = 1;
  private fadeGain = 1;
  private muted = false;
  private speed = 1;
  private callbacks: {
    onPlay?: () => void;
    onPause?: () => void;
    onNext?: () => void;
    onPrev?: () => void;
    onSeekMs?: (ms: number) => void;
  } = {};

  private ensureElement(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const el = new Audio();
    el.preload = "auto";
    el.setAttribute("playsinline", "true");
    el.volume = Math.max(0, Math.min(1, this.userVolume * this.fadeGain));
    el.muted = this.muted;
    el.playbackRate = this.speed;

    el.addEventListener("waiting", () => {
      this.isBuffering = true;
    });
    el.addEventListener("playing", () => {
      this.isBuffering = false;
      this.lastError = null;
      this.syncMediaSessionPlaybackState();
    });
    el.addEventListener("pause", () => {
      this.syncMediaSessionPlaybackState();
    });
    el.addEventListener("ended", () => {
      this.started = false;
      this.isBuffering = false;
      this.syncMediaSessionPlaybackState();
    });
    el.addEventListener("error", () => {
      this.isBuffering = false;
      this.started = false;
      const code = el.error?.code;
      const src = el.currentSrc || el.src;
      const baseMsg =
        (el.error?.message || "Android audio playback error") +
        (code ? ` (media error code ${code}, src ${src})` : "");
      this.lastError = baseMsg;
      if (src) {
        void this.diagnoseStreamUrl(src).then((diag) => {
          if (diag && this.lastError === baseMsg) {
            this.lastError = `${baseMsg} ${diag}`;
          }
        });
      }
    });

    this.audio = el;
    this.registerMediaSessionHandlers();
    return el;
  }

  setCallbacks(cbs: typeof this.callbacks) {
    this.callbacks = cbs;
    this.registerMediaSessionHandlers();
  }

  private registerMediaSessionHandlers() {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.setActionHandler("play", () => this.callbacks.onPlay?.());
      ms.setActionHandler("pause", () => this.callbacks.onPause?.());
      ms.setActionHandler("nexttrack", () => this.callbacks.onNext?.());
      ms.setActionHandler("previoustrack", () => this.callbacks.onPrev?.());
      ms.setActionHandler("seekto", (details) => {
        if (typeof details.seekTime === "number") {
          const targetMs = Math.max(0, Math.round(details.seekTime * 1000));
          this.seekMs(targetMs);
          this.callbacks.onSeekMs?.(targetMs);
        }
      });
    } catch {
      // Some WebView implementations throw for unsupported handlers
    }
  }

  setTrackArtwork(url: string | null) {
    this.artworkUrl = url;
    this.syncMediaSessionMetadata();
  }

  private syncMediaSessionMetadata() {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (typeof MediaMetadata === "undefined") return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.title || "FungChord",
        artist: this.artist || "FungChord Mobile",
        album: "FungChord",
        artwork: this.artworkUrl
          ? [{ src: this.artworkUrl, sizes: "512x512", type: "image/jpeg" }]
          : [],
      });
    } catch {
      // Ignore MediaMetadata errors on older WebViews
    }
  }

  private syncMediaSessionPlaybackState() {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const el = this.audio;
    if (!el || !this.started) {
      navigator.mediaSession.playbackState = "none";
      return;
    }
    navigator.mediaSession.playbackState = el.paused ? "paused" : "playing";
  }

  private async diagnoseStreamUrl(url: string): Promise<string> {
    if (!url || typeof fetch === "undefined") return "";
    const probeRange = async (range: string, label: string): Promise<{ text: string; total: number | null }> => {
      const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ac ? window.setTimeout(() => ac.abort(), 4500) : null;
      try {
        const res = await fetch(url, {
          headers: { Range: range },
          signal: ac?.signal,
        });
        const up = res.headers.get("x-upstream-status") || "-";
        const ct = res.headers.get("content-type") || "-";
        const cr = res.headers.get("content-range") || "-";
        const m = /\/(\d+)$/.exec(cr);
        const total = m ? Number(m[1]) : null;
        let extra = "";
        if (!res.ok) {
          try {
            extra = ` "${(await res.text()).trim().slice(0, 80)}"`;
          } catch {
            // ignore
          }
        }
        return { text: `${label}=${res.status}/up:${up} ct=${ct} cr=${cr}${extra}`, total };
      } catch (e) {
        return { text: `${label}=fetchErr(${String(e)})`, total: null };
      } finally {
        if (timer !== null) window.clearTimeout(timer);
      }
    };
    const p0 = await probeRange("bytes=0-1", "p0");
    const tailPos = p0.total && p0.total > 1200000 ? p0.total - 1024 : 1048576;
    const ptail = await probeRange(`bytes=${tailPos}-${tailPos + 1}`, "ptail");
    return `[${p0.text}; ${ptail.text}]`;
  }

  async playUrl(
    url: string,
    title?: string | null,
    artist?: string | null,
    durationHintMs?: number | null
  ): Promise<AudioPipelineState> {
    const el = this.ensureElement();
    this.title = title ?? null;
    this.artist = artist ?? null;
    this.durationHintMs = durationHintMs ?? null;
    this.lastError = null;
    this.isBuffering = true;
    this.started = true;
    el.src = url;
    el.volume = Math.max(0, Math.min(1, this.userVolume * this.fadeGain));
    el.muted = this.muted;
    el.playbackRate = this.speed;
    this.syncMediaSessionMetadata();
    try {
      await el.play();
      this.isBuffering = false;
    } catch (e) {
      this.isBuffering = false;
      const diag = await this.diagnoseStreamUrl(url);
      this.lastError = `${String(e)} ${diag} (src ${url})`;
    }
    this.syncMediaSessionPlaybackState();
    return this.getState();
  }

  pause(): AudioPipelineState {
    if (this.audio && this.started) {
      this.audio.pause();
      this.syncMediaSessionPlaybackState();
    }
    return this.getState();
  }

  async resume(): Promise<AudioPipelineState> {
    if (this.audio && this.started) {
      try {
        await this.audio.play();
        this.lastError = null;
      } catch (e) {
        this.lastError = String(e);
      }
      this.syncMediaSessionPlaybackState();
    }
    return this.getState();
  }

  stop(): AudioPipelineState {
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute("src");
      this.audio.load();
    }
    this.started = false;
    this.isBuffering = false;
    this.syncMediaSessionPlaybackState();
    return this.getState();
  }

  seekMs(ms: number): AudioPipelineState {
    if (this.audio && this.started) {
      this.audio.currentTime = Math.max(0, ms / 1000);
    }
    return this.getState();
  }

  applyDsp(dsp: DspSettings) {
    this.userVolume = Math.max(0, Math.min(1, dsp.volume ?? 1));
    this.muted = Boolean(dsp.muted);
    this.speed = Math.max(0.5, Math.min(2, dsp.playbackSpeed ?? 1));
    if (this.audio) {
      this.audio.volume = Math.max(0, Math.min(1, this.userVolume * this.fadeGain));
      this.audio.muted = this.muted;
      this.audio.playbackRate = this.speed;
    }
  }

  setFadeGain(gain: number) {
    this.fadeGain = Math.max(0, Math.min(1, gain));
    if (this.audio) {
      this.audio.volume = Math.max(0, Math.min(1, this.userVolume * this.fadeGain));
    }
  }

  getState(): AudioPipelineState {
    const el = this.audio;
    const isPlaying = Boolean(el && this.started && !el.ended);
    const isPaused = Boolean(el && this.started && el.paused && !el.ended);
    const durMs =
      el && Number.isFinite(el.duration) && el.duration > 0
        ? Math.round(el.duration * 1000)
        : this.durationHintMs;
    const posMs = el ? Math.round((el.currentTime || 0) * 1000) : 0;

    return {
      isPlaying,
      isPaused,
      isBuffering: this.isBuffering,
      title: this.title,
      artist: this.artist,
      positionMs: posMs,
      durationMs: durMs,
      sourceCodec: "AAC / Opus (Android WebView)",
      sourceSampleRateHz: 48000,
      sourceChannels: 2,
      sourceBitsPerSample: 16,
      sourceIsLossless: false,
      outputSampleRateHz: 48000,
      outputBitsPerSample: 16,
      outputIsFloat: false,
      deviceName: "Android MediaSession Audio",
      requestedMode: "shared",
      effectiveMode: "shared",
      bitPerfectRequested: false,
      bitPerfectActive: false,
      dspBypass: false,
      resampling: false,
      loudnessGainDb: 0,
      fallbackReason: null,
      lastError: this.lastError,
    };
  }
}

export const mobileAudio = new MobileAudioEngine();

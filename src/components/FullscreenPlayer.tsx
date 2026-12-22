import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { artworkAmbientColors, formatMs, highResArtwork } from "../lib/artwork";
import type { AudioPipelineState, LyricsResult, SearchTrackResult } from "../lib/tauri";
import {
  AddQueueIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  EarbudsIcon,
  InfoCircleIcon,
  LyricsIcon,
  MoreDotsIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlayNextIcon,
  PlaylistAddIcon,
  PrevIcon,
  QueueAutoIcon,
  QueueIcon,
  RadioIcon,
  ShuffleIcon,
  SlidersIcon,
  SmartphoneIcon,
  StarIcon,
  TrashIcon,
  UserIcon,
  VolumeIcon,
  VolumeLowIcon,
  ZapBoltIcon,
} from "./Icons";
import { LyricsView } from "./LyricsView";
import { TrackArt } from "./TrackArt";

export type FullscreenLayoutMode = "classic" | "centered" | "video";
type MobileNowPlayingTab = "cover" | "lyrics" | "queue";

interface FullscreenPlayerProps {
  open: boolean;
  layout: FullscreenLayoutMode;
  onChangeLayout: (mode: FullscreenLayoutMode) => void;
  onClose: () => void;
  track: SearchTrackResult | null;
  audioState: AudioPipelineState;
  lyrics: LyricsResult | null;
  lyricsLoading: boolean;
  videoUrl: string | null;
  volume: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeekMs: (ms: number) => void;
  onVolumeChange: (val: number) => void;
  sourceLabel?: string;
  liked?: boolean;
  onToggleLike?: () => void;
  onOpenArtist?: () => void;
  onOpenAlbum?: () => void;
  onAddToPlaylist?: (e: MouseEvent) => void;
  onStartRadio?: () => void;
  onPlayNext?: () => void;
  onAddToQueue?: () => void;
  downloaded?: boolean;
  onDownload?: () => void;
  onDeleteDownload?: () => void;
  onOpenSongInfo?: () => void;
  sleepTimerLabel?: string;
  onCycleSleepTimer?: () => void;
  queue?: SearchTrackResult[];
  onPlayQueueIndex?: (idx: number) => void;
  autoAdvance?: boolean;
  onToggleAutoAdvance?: () => void;
  crossfadeSecs?: number;
  onCycleCrossfade?: () => void;
  onShuffleQueue?: () => void;
  audioDeviceLabel?: string;
}

export function FullscreenPlayer(props: FullscreenPlayerProps) {
  const [isMobile, setIsMobile] = createSignal(
    typeof window !== "undefined" ? window.innerWidth <= 900 : false
  );
  const [mobileTab, setMobileTab] = createSignal<MobileNowPlayingTab>("cover");
  const [moreMenuOpen, setMoreMenuOpen] = createSignal(false);
  let dragStartY = 0;

  onMount(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 900);
    window.addEventListener("resize", onResize);
    onCleanup(() => window.removeEventListener("resize", onResize));
  });

  createEffect(() => {
    if (props.open) {
      setMobileTab("cover");
      setMoreMenuOpen(false);
    }
  });

  const artwork = createMemo(() => highResArtwork(props.track?.thumbnailUrl, 720));
  const palette = createMemo(() =>
    artworkAmbientColors(`${props.track?.videoId ?? ""}:${props.track?.title ?? "FungChord"}`)
  );

  const isPlaying = () => props.audioState.isPlaying && !props.audioState.isPaused;
  const isBuffering = () => props.audioState.isBuffering;
  const durationMs = () => props.audioState.durationMs ?? 0;
  const remainingMs = () =>
    durationMs() > 0 ? Math.max(0, durationMs() - props.audioState.positionMs) : 0;

  const currentLyricCaption = createMemo(() => {
    const lines = props.lyrics?.lines;
    if (!lines || lines.length === 0) {
      if (props.lyrics?.plainLyrics?.trim()) {
        return props.lyrics.plainLyrics.trim().split(/\r?\n/).find((l) => l.trim()) || null;
      }
      return null;
    }
    const pos = props.audioState.positionMs;
    let active = "";
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].timeMs <= pos + 180) active = lines[i].text;
      else break;
    }
    return active || lines[0]?.text || null;
  });

  const lyricPreviewText = createMemo(() => {
    if (props.lyricsLoading) return "Loading lyrics...";
    return currentLyricCaption() || (props.lyrics?.found ? "Instrumental" : "View Lyrics");
  });

  const isMobileNowPlaying = () => isMobile() && props.layout !== "video";

  return (
    <Show when={props.open}>
      <div
        classList={{
          "fullscreen-overlay": true,
          "mobile-np-shell": isMobileNowPlaying(),
        }}
        role="dialog"
        aria-label="Now Playing"
      >
        {/* Dynamic Artwork Blurred Mesh Backdrop (exact heavy-blur artwork aesthetic) */}
        <div
          class="mesh-backdrop"
          style={{
            "background-image": `radial-gradient(circle at 18% 22%, ${palette()[0]}55 0%, transparent 58%), radial-gradient(circle at 82% 76%, ${palette()[1]}88 0%, transparent 62%), linear-gradient(155deg, ${palette()[2]} 0%, #09090b 100%)`,
          }}
        >
          <Show when={artwork()}>
            <img
              class="mobile-np-blur-bg"
              src={artwork()!}
              alt=""
              referrerPolicy="no-referrer"
              onError={(e) => (e.currentTarget.style.display = "none")}
            />
            <img
              class="mesh-art mesh-art-a"
              src={artwork()!}
              alt=""
              referrerPolicy="no-referrer"
              onError={(e) => (e.currentTarget.style.display = "none")}
            />
            <img
              class="mesh-art mesh-art-b"
              src={artwork()!}
              alt=""
              referrerPolicy="no-referrer"
              onError={(e) => (e.currentTarget.style.display = "none")}
            />
          </Show>
          <div class="mesh-scrim" />
        </div>

        {/* MOBILE BITCHORD-STYLE NOW PLAYING (Cover / Lyrics / Queue + Vertical Liquid Glass 3-dots Menu) */}
        <Show when={isMobileNowPlaying()}>
          <div class="mobile-np-root">
            {/* Swipe-down pill handle */}
            <div
              class="mobile-np-drag-zone"
              onTouchStart={(e) => {
                dragStartY = e.touches[0]?.clientY ?? 0;
              }}
              onTouchEnd={(e) => {
                const endY = e.changedTouches[0]?.clientY ?? 0;
                if (endY - dragStartY > 65) props.onClose();
              }}
              onClick={props.onClose}
              title="Tap or swipe down to close"
            >
              <span class="mobile-np-pill" />
              <Show when={mobileTab() === "cover"}>
                <span class="mobile-np-source">
                  {props.sourceLabel || "Playing from FungChord"}
                </span>
              </Show>
            </div>

            {/* Cover View: edge-to-edge top artwork fading seamlessly into blurred artwork below */}
            <Show when={mobileTab() === "cover"}>
              <div class="mobile-np-cover-stage">
                <div class="mobile-np-hero-art">
                  <TrackArt
                    url={props.track?.thumbnailUrl}
                    videoId={props.track?.videoId}
                    title={props.track?.title}
                    size={720}
                    loading="eager"
                  />
                </div>

                {/* Border row: Title + Clickable Artist left | Star + 3-dots right */}
                <div class="mobile-np-track-row">
                  <div class="mobile-np-track-text">
                    <h2 class="mobile-np-title">{props.track?.title ?? "No Track Playing"}</h2>
                    <button
                      type="button"
                      class="mobile-np-artist-btn"
                      onClick={() => props.onOpenArtist?.()}
                      title="Open Artist Profile"
                    >
                      {props.track?.artist ?? "Choose a song"}
                    </button>
                  </div>
                  <div class="mobile-np-track-actions">
                    <button
                      type="button"
                      classList={{ "mobile-np-icon-btn": true, liked: Boolean(props.liked) }}
                      onClick={() => props.onToggleLike?.()}
                      aria-label="Like"
                    >
                      <StarIcon size={24} filled={Boolean(props.liked)} />
                    </button>
                    <button
                      type="button"
                      class="mobile-np-icon-btn"
                      onClick={() => setMoreMenuOpen(true)}
                      aria-label="More options"
                    >
                      <MoreDotsIcon size={24} />
                    </button>
                  </div>
                </div>
              </div>
            </Show>

            {/* Compact Header for Lyrics & Queue subviews */}
            <Show when={mobileTab() !== "cover"}>
              <div class="mobile-np-compact-header">
                <button
                  type="button"
                  class="mobile-np-compact-thumb"
                  onClick={() => setMobileTab("cover")}
                  title="Back to Artwork"
                >
                  <TrackArt
                    url={props.track?.thumbnailUrl}
                    videoId={props.track?.videoId}
                    title={props.track?.title}
                    size={160}
                    loading="eager"
                  />
                </button>
                <div class="mobile-np-track-text">
                  <div class="mobile-np-compact-title">
                    {props.track?.title ?? "No Track Playing"}
                  </div>
                  <button
                    type="button"
                    class="mobile-np-artist-btn compact"
                    onClick={() => props.onOpenArtist?.()}
                  >
                    {props.track?.artist ?? ""}
                  </button>
                </div>
                <div class="mobile-np-track-actions">
                  <button
                    type="button"
                    classList={{ "mobile-np-icon-btn": true, liked: Boolean(props.liked) }}
                    onClick={() => props.onToggleLike?.()}
                    aria-label="Like"
                  >
                    <StarIcon size={20} filled={Boolean(props.liked)} />
                  </button>
                  <button
                    type="button"
                    class="mobile-np-icon-btn"
                    onClick={() => setMoreMenuOpen(true)}
                    aria-label="More options"
                  >
                    <MoreDotsIcon size={20} />
                  </button>
                </div>
              </div>
            </Show>

            {/* Fullscreen Lyrics Subview */}
            <Show when={mobileTab() === "lyrics"}>
              <div class="mobile-np-mid-scroll">
                <LyricsView
                  lyrics={props.lyrics}
                  loading={props.lyricsLoading}
                  positionMs={props.audioState.positionMs}
                  variant="fullscreen"
                  onSeekMs={props.onSeekMs}
                />
              </div>
            </Show>

            {/* Up Next Queue Subview */}
            <Show when={mobileTab() === "queue"}>
              <div class="mobile-np-mid-scroll queue-view">
                <div class="mobile-np-queue-pills">
                  <button
                    type="button"
                    class="mobile-np-qpill"
                    onClick={() => props.onShuffleQueue?.()}
                    title="Shuffle Queue"
                  >
                    <ShuffleIcon size={18} />
                  </button>
                  <button
                    type="button"
                    classList={{ "mobile-np-qpill": true, active: Boolean(props.autoAdvance) }}
                    onClick={() => props.onToggleAutoAdvance?.()}
                    title="Autoplay Radio"
                  >
                    ∞
                  </button>
                  <button
                    type="button"
                    classList={{ "mobile-np-qpill": true, active: (props.crossfadeSecs ?? 0) > 0 }}
                    onClick={() => props.onCycleCrossfade?.()}
                    title="Crossfade"
                  >
                    {(props.crossfadeSecs ?? 0) > 0 ? `${props.crossfadeSecs}s` : "Mix"}
                  </button>
                </div>

                <div class="mobile-np-queue-head">
                  <div>
                    <div class="mobile-np-qtitle">Continue Playing</div>
                    <div class="mobile-np-qsub">
                      {props.autoAdvance ? "From AutoPlay" : "Manual Queue"}
                    </div>
                  </div>
                </div>

                <div class="mobile-np-queue-list">
                  <Show
                    when={(props.queue?.length ?? 0) > 0}
                    fallback={
                      <p class="secondary" style={{ "font-size": "13px", margin: "10px 0" }}>
                        Queue is empty. Play a song or start radio.
                      </p>
                    }
                  >
                    <For each={props.queue ?? []}>
                      {(item, idx) => (
                        <button
                          type="button"
                          class="mobile-np-qrow"
                          onClick={() => props.onPlayQueueIndex?.(idx())}
                        >
                          <TrackArt
                            class="row-thumb"
                            url={item.thumbnailUrl}
                            videoId={item.videoId}
                            title={item.title}
                            size={120}
                          />
                          <div class="row-text">
                            <div class="row-title">{item.title}</div>
                            <div class="row-sub">{item.artist}</div>
                          </div>
                        </button>
                      )}
                    </For>
                  </Show>
                </div>
              </div>
            </Show>

            {/* Shared Bottom Player Controls (Lyric Strip + Scrubber + Transport + Volume + 3-icon Bar) */}
            <div class="mobile-np-controls">
              <Show when={mobileTab() === "cover" || mobileTab() === "queue"}>
                <button
                  type="button"
                  class="mobile-np-lyric-strip"
                  onClick={() => setMobileTab("lyrics")}
                >
                  <span class="mobile-np-lyric-line">{lyricPreviewText()}</span>
                  <ChevronRightIcon size={14} class="mobile-np-lyric-chev" />
                </button>
              </Show>

              <div class="mobile-np-scrubber">
                <input
                  type="range"
                  class="thin-range"
                  min={0}
                  max={Math.max(1, durationMs())}
                  value={Math.min(props.audioState.positionMs, Math.max(1, durationMs()))}
                  style={{
                    "--pct": `${durationMs() > 0 ? Math.min(100, (props.audioState.positionMs / durationMs()) * 100) : 0}%`,
                  }}
                  onInput={(e) => props.onSeekMs(Number(e.currentTarget.value))}
                />
                <div class="fullscreen-time-row">
                  <span>{formatMs(props.audioState.positionMs)}</span>
                  <span>
                    {durationMs() > 0 ? `-${formatMs(remainingMs())}` : "--:--"}
                  </span>
                </div>
              </div>

              <div class="mobile-np-transport">
                <button
                  type="button"
                  classList={{
                    "transport-btn": true,
                    dimmed: !props.queue || props.queue.length <= 1,
                  }}
                  onClick={props.onPrev}
                  aria-label="Previous"
                >
                  <PrevIcon size={42} />
                </button>
                <button
                  type="button"
                  class="transport-btn mobile-play-clean"
                  onClick={props.onTogglePlay}
                  aria-label="Play / Pause"
                >
                  {isPlaying() ? (
                    <PauseIcon size={72} />
                  ) : isBuffering() ? (
                    <span class="btn-dots">...</span>
                  ) : (
                    <PlayIcon size={72} />
                  )}
                </button>
                <button type="button" class="transport-btn" onClick={props.onNext} aria-label="Next">
                  <NextIcon size={42} />
                </button>
              </div>

              <div class="mobile-np-volume">
                <VolumeLowIcon size={15} />
                <input
                  type="range"
                  class="thin-range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={props.volume}
                  style={{ "--pct": `${Math.round(props.volume * 100)}%` }}
                  onInput={(e) => props.onVolumeChange(Number(e.currentTarget.value))}
                />
                <VolumeIcon size={16} />
              </div>

              <div class="mobile-np-bottom-bar">
                <button
                  type="button"
                  classList={{ "mobile-np-bar-btn": true, active: mobileTab() === "lyrics" }}
                  onClick={() => setMobileTab((t) => (t === "lyrics" ? "cover" : "lyrics"))}
                  aria-label="Lyrics"
                >
                  <LyricsIcon size={21} />
                </button>
                <button
                  type="button"
                  class="mobile-np-device-btn"
                  onClick={() => props.onChangeLayout("video")}
                  title="Audio Output / Switch to Video"
                  aria-label="Audio Output"
                >
                  {/(tws|buds|head|ear|bt|bluetooth)/i.test(props.audioDeviceLabel || "") ? (
                    <EarbudsIcon size={25} />
                  ) : (
                    <SmartphoneIcon size={20} />
                  )}
                </button>
                <button
                  type="button"
                  classList={{ "mobile-np-bar-btn": true, active: mobileTab() === "queue" }}
                  onClick={() => setMobileTab((t) => (t === "queue" ? "cover" : "queue"))}
                  aria-label="Up Next"
                >
                  {props.autoAdvance !== false ? (
                    <QueueAutoIcon size={22} />
                  ) : (
                    <QueueIcon size={21} />
                  )}
                </button>
              </div>
              <div class="mobile-np-output-caption">
                {props.audioDeviceLabel || "Speaker"}
              </div>
            </div>

            {/* Vertical Liquid Glass 3-Dots Card Menu (exact match to BitChord 05_np_3dots_card.png) */}
            <Show when={moreMenuOpen()}>
              <div
                class="mobile-np-menu-scrim"
                onClick={() => setMoreMenuOpen(false)}
              >
                <div
                  class="mobile-np-glass-card"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    class="mobile-np-card-like-top"
                    onClick={() => {
                      props.onToggleLike?.();
                      setMoreMenuOpen(false);
                    }}
                  >
                    <StarIcon size={24} filled={Boolean(props.liked)} />
                    <span>{props.liked ? "Liked" : "Like"}</span>
                  </button>

                  <div class="mobile-np-card-div" />

                  <button
                    type="button"
                    class="mobile-np-card-row"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      props.onChangeLayout("video");
                    }}
                  >
                    <ZapBoltIcon size={19} />
                    <span>Convert to video</span>
                  </button>
                  <button
                    type="button"
                    class="mobile-np-card-row"
                    onClick={(e) => {
                      setMoreMenuOpen(false);
                      props.onAddToPlaylist?.(e);
                    }}
                  >
                    <PlaylistAddIcon size={19} />
                    <span>Add to playlist</span>
                  </button>

                  <div class="mobile-np-card-div" />

                  <button
                    type="button"
                    class="mobile-np-card-row"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      props.onStartRadio?.();
                    }}
                  >
                    <RadioIcon size={19} />
                    <span>Start radio</span>
                  </button>
                  <button
                    type="button"
                    class="mobile-np-card-row"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      props.onPlayNext?.();
                    }}
                  >
                    <PlayNextIcon size={19} />
                    <span>Play next</span>
                  </button>
                  <button
                    type="button"
                    class="mobile-np-card-row"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      props.onAddToQueue?.();
                    }}
                  >
                    <AddQueueIcon size={19} />
                    <span>Add to queue</span>
                  </button>
                  <Show
                    when={props.downloaded}
                    fallback={
                      <button
                        type="button"
                        class="mobile-np-card-row"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          props.onDownload?.();
                        }}
                      >
                        <DownloadIcon size={19} />
                        <span>Save to Downloads</span>
                      </button>
                    }
                  >
                    <div class="mobile-np-card-row saved">
                      <CheckIcon size={19} />
                      <span style={{ flex: 1 }}>Saved to Downloads</span>
                      <button
                        type="button"
                        class="mobile-np-del-btn"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          props.onDeleteDownload?.();
                        }}
                      >
                        <TrashIcon size={15} /> Delete
                      </button>
                    </div>
                  </Show>

                  <div class="mobile-np-card-div" />

                  <button
                    type="button"
                    class="mobile-np-card-row two-line"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      props.onOpenAlbum?.();
                    }}
                  >
                    <SlidersIcon size={19} />
                    <div class="mobile-np-card-col">
                      <span>Open album</span>
                      <small>{props.track?.title ?? ""}</small>
                    </div>
                  </button>
                  <button
                    type="button"
                    class="mobile-np-card-row two-line"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      props.onOpenArtist?.();
                    }}
                  >
                    <UserIcon size={19} />
                    <div class="mobile-np-card-col">
                      <span>Open artist</span>
                      <small>{props.track?.artist ?? ""}</small>
                    </div>
                  </button>
                  <button
                    type="button"
                    class="mobile-np-card-row"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      props.onOpenSongInfo?.();
                    }}
                  >
                    <InfoCircleIcon size={19} />
                    <span>Song Info</span>
                  </button>

                  <div class="mobile-np-card-div" />

                  <button
                    type="button"
                    class="mobile-np-card-row two-line"
                    onClick={() => {
                      props.onCycleSleepTimer?.();
                    }}
                  >
                    <SlidersIcon size={19} />
                    <div class="mobile-np-card-col">
                      <span>Sleep timer</span>
                      <Show when={props.sleepTimerLabel}>
                        <small>{props.sleepTimerLabel}</small>
                      </Show>
                    </div>
                  </button>
                </div>
              </div>
            </Show>
          </div>
        </Show>

        {/* DESKTOP / VIDEO NOW PLAYING (Original Desktop untouched) */}
        <Show when={!isMobileNowPlaying()}>
          <header class="fullscreen-header">
            <div class="fullscreen-layout-pills" role="tablist">
              <button
                type="button"
                classList={{ active: props.layout === "classic" }}
                onClick={() => props.onChangeLayout("classic")}
              >
                Classic
              </button>
              <button
                type="button"
                classList={{ active: props.layout === "centered" }}
                onClick={() => props.onChangeLayout("centered")}
              >
                Centered
              </button>
              <button
                type="button"
                classList={{ active: props.layout === "video" }}
                onClick={() => props.onChangeLayout("video")}
              >
                Video
              </button>
            </div>

            <div class="fullscreen-header-meta">
              <Show when={props.audioState.bitPerfectActive}>
                <span class="meta-badge accent">Bit-Perfect</span>
              </Show>
              <Show when={props.audioState.sourceCodec}>
                <span class="meta-badge">
                  {props.audioState.sourceCodec} ·{" "}
                  {props.audioState.outputSampleRateHz
                    ? `${(props.audioState.outputSampleRateHz / 1000).toFixed(1)} kHz`
                    : "WASAPI"}
                </span>
              </Show>
              <button
                type="button"
                class="fullscreen-close-btn"
                onClick={() => {
                  if (isMobile() && props.layout === "video") {
                    props.onChangeLayout("classic");
                  } else {
                    props.onClose();
                  }
                }}
                title="Collapse Now Playing (Esc)"
              >
                <ChevronDownIcon size={20} />
              </button>
            </div>
          </header>

          <Show when={props.layout === "classic"}>
            <div class="fullscreen-classic-grid">
              <div class="fullscreen-left-stage">
                <div class="fullscreen-art-frame">
                  <TrackArt
                    url={props.track?.thumbnailUrl}
                    videoId={props.track?.videoId}
                    title={props.track?.title}
                    size={720}
                    loading="eager"
                  />
                </div>

                <div class="fullscreen-track-meta">
                  <h2>{props.track?.title ?? "No Track Playing"}</h2>
                  <p>{props.track?.artist ?? "Choose a song from Home or Search"}</p>
                </div>

                <div class="fullscreen-scrubber">
                  <input
                    type="range"
                    class="thin-range"
                    min={0}
                    max={Math.max(1, durationMs())}
                    value={Math.min(props.audioState.positionMs, Math.max(1, durationMs()))}
                    style={{
                      "--pct": `${durationMs() > 0 ? Math.min(100, (props.audioState.positionMs / durationMs()) * 100) : 0}%`,
                    }}
                    onInput={(e) => props.onSeekMs(Number(e.currentTarget.value))}
                  />
                  <div class="fullscreen-time-row">
                    <span>{formatMs(props.audioState.positionMs)}</span>
                    <span>{durationMs() > 0 ? `-${formatMs(remainingMs())}` : "--:--"}</span>
                  </div>
                </div>

                <div class="fullscreen-transport">
                  <button type="button" class="transport-btn" onClick={props.onPrev} title="Previous">
                    <PrevIcon size={24} />
                  </button>
                  <button
                    type="button"
                    class="transport-btn primary-round"
                    onClick={props.onTogglePlay}
                    title="Play / Pause"
                  >
                    {isPlaying() ? (
                      <PauseIcon size={24} />
                    ) : isBuffering() ? (
                      <span class="btn-dots">...</span>
                    ) : (
                      <PlayIcon size={24} />
                    )}
                  </button>
                  <button type="button" class="transport-btn" onClick={props.onNext} title="Next">
                    <NextIcon size={24} />
                  </button>
                </div>

                <div class="fullscreen-volume-row">
                  <VolumeIcon size={16} />
                  <input
                    type="range"
                    class="thin-range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={props.volume}
                    style={{ "--pct": `${Math.round(props.volume * 100)}%` }}
                    onInput={(e) => props.onVolumeChange(Number(e.currentTarget.value))}
                  />
                </div>
              </div>

              <div class="fullscreen-right-lyrics">
                <LyricsView
                  lyrics={props.lyrics}
                  loading={props.lyricsLoading}
                  positionMs={props.audioState.positionMs}
                  variant="fullscreen"
                  onSeekMs={props.onSeekMs}
                />
              </div>
            </div>
          </Show>

          <Show when={props.layout === "centered"}>
            <div class="fullscreen-centered-stage">
              <div class="fullscreen-art-frame large">
                <TrackArt
                  url={props.track?.thumbnailUrl}
                  videoId={props.track?.videoId}
                  title={props.track?.title}
                  size={720}
                  loading="eager"
                />
              </div>

              <div class="fullscreen-track-meta centered">
                <h2>{props.track?.title ?? "No Track Playing"}</h2>
                <p>{props.track?.artist ?? "Choose a song from Home or Search"}</p>
              </div>

              <Show when={currentLyricCaption()}>
                <div class="centered-lyric-caption">{currentLyricCaption()}</div>
              </Show>

              <div class="fullscreen-scrubber wide">
                <input
                  type="range"
                  class="thin-range"
                  min={0}
                  max={Math.max(1, durationMs())}
                  value={Math.min(props.audioState.positionMs, Math.max(1, durationMs()))}
                  style={{
                    "--pct": `${durationMs() > 0 ? Math.min(100, (props.audioState.positionMs / durationMs()) * 100) : 0}%`,
                  }}
                  onInput={(e) => props.onSeekMs(Number(e.currentTarget.value))}
                />
                <div class="fullscreen-time-row">
                  <span>{formatMs(props.audioState.positionMs)}</span>
                  <span>{durationMs() > 0 ? `-${formatMs(remainingMs())}` : "--:--"}</span>
                </div>
              </div>

              <div class="fullscreen-transport">
                <button type="button" class="transport-btn" onClick={props.onPrev}>
                  <PrevIcon size={26} />
                </button>
                <button type="button" class="transport-btn primary-round" onClick={props.onTogglePlay}>
                  {isPlaying() ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
                </button>
                <button type="button" class="transport-btn" onClick={props.onNext}>
                  <NextIcon size={26} />
                </button>
              </div>
            </div>
          </Show>

          <Show when={props.layout === "video"}>
            <div class="fullscreen-video-stage">
              <Show
                when={props.videoUrl}
                fallback={
                  <div class="video-unavailable">
                    <p class="lyrics-empty-title">No Video Stream Attached</p>
                    <p class="secondary">
                      Start a YouTube Music track to stream its hardware-decoded video companion.
                    </p>
                  </div>
                }
              >
                <video
                  class="fullscreen-video-el"
                  src={props.videoUrl!}
                  controls
                  muted
                  playsinline
                  autoplay
                />
              </Show>
              <div class="fullscreen-video-caption">
                <strong>{props.track?.title ?? "Music Video"}</strong>
                <span>{props.track?.artist ?? ""}</span>
              </div>
            </div>
          </Show>
        </Show>
      </div>
    </Show>
  );
}

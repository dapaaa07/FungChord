import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import type { AudioPipelineState, SearchTrackResult, YtResolvedPlayback } from "../lib/tauri";
import {
  AddQueueIcon,
  BrokenHeartIcon,
  CheckIcon,
  ChevronLeftIcon,
  DownloadIcon,
  InfoCircleIcon,
  PlayNextIcon,
  PlaylistAddIcon,
  PlusIcon,
  RadioIcon,
  ShareBoxIcon,
  StarIcon,
} from "./Icons";
import { TrackArt } from "./TrackArt";

export interface TrackContextPlaylist {
  id: string;
  name: string;
  tracks: SearchTrackResult[];
}

export interface TrackContextMenuState {
  track: SearchTrackResult;
  x: number;
  y: number;
}

interface TrackContextMenuProps {
  menu: TrackContextMenuState | null;
  liked: boolean;
  disliked: boolean;
  playlists: TrackContextPlaylist[];
  onClose: () => void;
  onLike: (track: SearchTrackResult) => void;
  onDislike: (track: SearchTrackResult) => void;
  onShare: (track: SearchTrackResult) => void;
  onAddToPlaylist: (playlistId: string, track: SearchTrackResult) => void;
  onCreatePlaylistWithTrack: (name: string, track: SearchTrackResult) => void;
  onStartRadio: (track: SearchTrackResult) => void;
  onPlayNext: (track: SearchTrackResult) => void;
  onAddToQueue: (track: SearchTrackResult) => void;
  onDownload: (track: SearchTrackResult) => void;
  onSongInfo: (track: SearchTrackResult) => void;
}

export function TrackContextMenu(props: TrackContextMenuProps) {
  const [playlistView, setPlaylistView] = createSignal(false);
  const [newPlName, setNewPlName] = createSignal("");
  let menuRef: HTMLDivElement | undefined;

  createEffect(() => {
    if (props.menu) {
      setPlaylistView(false);
      setNewPlName("");
    }
  });

  createEffect(() => {
    if (!props.menu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef && !menuRef.contains(e.target as Node)) {
        props.onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        props.onClose();
      }
    };
    const onWheelOrScroll = () => {
      // Keep menu open if scrolling inside the playlist picker itself
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      void onWheelOrScroll;
    });
  });

  const coords = createMemo(() => {
    const m = props.menu;
    if (!m) return { left: "0px", top: "0px" };
    const menuW = 266;
    const menuH = playlistView() ? 360 : 396;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(10, Math.min(m.x, vw - menuW - 12));
    const top = Math.max(10, Math.min(m.y, vh - menuH - 12));
    return { left: `${left}px`, top: `${top}px` };
  });

  const isLocalTrack = () => Boolean(props.menu?.track.videoId?.startsWith("local:"));

  return (
    <Show when={props.menu}>
      {(m) => (
        <div
          ref={menuRef}
          class="track-ctx-menu"
          style={coords()}
          role="menu"
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Show
            when={!playlistView()}
            fallback={
              <div class="track-ctx-playlists">
                <button
                  type="button"
                  class="track-ctx-back"
                  onClick={() => setPlaylistView(false)}
                >
                  <ChevronLeftIcon size={15} />
                  <span>Add to playlist</span>
                </button>
                <div class="track-ctx-divider" />
                <form
                  class="track-ctx-new-pl"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = newPlName().trim();
                    if (!name) return;
                    props.onCreatePlaylistWithTrack(name, m().track);
                    props.onClose();
                  }}
                >
                  <input
                    type="text"
                    placeholder="New playlist name..."
                    value={newPlName()}
                    onInput={(e) => setNewPlName(e.currentTarget.value)}
                    autofocus
                  />
                  <button type="submit" title="Create playlist">
                    <PlusIcon size={14} />
                  </button>
                </form>
                <div class="track-ctx-pl-scroll">
                  <Show
                    when={props.playlists.length > 0}
                    fallback={
                      <div class="track-ctx-empty">No playlists yet. Type above to create one.</div>
                    }
                  >
                    <For each={props.playlists}>
                      {(pl) => {
                        const already = () =>
                          pl.tracks.some((t) => t.videoId === m().track.videoId);
                        return (
                          <button
                            type="button"
                            class="track-ctx-item"
                            onClick={() => {
                              props.onAddToPlaylist(pl.id, m().track);
                              props.onClose();
                            }}
                          >
                            <span class="track-ctx-item-icon">
                              {already() ? <CheckIcon size={15} /> : <PlaylistAddIcon size={15} />}
                            </span>
                            <span class="track-ctx-item-label">
                              {pl.name}
                              <small> · {pl.tracks.length}</small>
                            </span>
                          </button>
                        );
                      }}
                    </For>
                  </Show>
                </div>
              </div>
            }
          >
            {/* Top Quick Actions: Like · Dislike · Share */}
            <div class="track-ctx-quick-row">
              <button
                type="button"
                classList={{ "track-ctx-quick-btn": true, liked: props.liked }}
                onClick={() => {
                  props.onLike(m().track);
                  props.onClose();
                }}
              >
                <StarIcon size={20} filled={props.liked} />
                <span>{props.liked ? "Liked" : "Like"}</span>
              </button>
              <button
                type="button"
                classList={{ "track-ctx-quick-btn": true, disliked: props.disliked }}
                onClick={() => {
                  props.onDislike(m().track);
                  props.onClose();
                }}
              >
                <BrokenHeartIcon size={20} />
                <span>{props.disliked ? "Disliked" : "Dislike"}</span>
              </button>
              <button
                type="button"
                class="track-ctx-quick-btn"
                onClick={() => {
                  props.onShare(m().track);
                  props.onClose();
                }}
              >
                <ShareBoxIcon size={20} />
                <span>Share</span>
              </button>
            </div>

            <div class="track-ctx-divider" />

            <button
              type="button"
              class="track-ctx-item"
              onClick={() => setPlaylistView(true)}
            >
              <span class="track-ctx-item-icon">
                <PlaylistAddIcon size={17} />
              </span>
              <span class="track-ctx-item-label">Add to playlist</span>
            </button>

            <div class="track-ctx-divider" />

            <button
              type="button"
              class="track-ctx-item"
              onClick={() => {
                props.onStartRadio(m().track);
                props.onClose();
              }}
            >
              <span class="track-ctx-item-icon">
                <RadioIcon size={17} />
              </span>
              <span class="track-ctx-item-label">Start radio</span>
            </button>

            <div class="track-ctx-divider" />

            <button
              type="button"
              class="track-ctx-item"
              onClick={() => {
                props.onPlayNext(m().track);
                props.onClose();
              }}
            >
              <span class="track-ctx-item-icon">
                <PlayNextIcon size={17} />
              </span>
              <span class="track-ctx-item-label">Play next</span>
            </button>

            <div class="track-ctx-divider" />

            <button
              type="button"
              class="track-ctx-item"
              onClick={() => {
                props.onAddToQueue(m().track);
                props.onClose();
              }}
            >
              <span class="track-ctx-item-icon">
                <AddQueueIcon size={17} />
              </span>
              <span class="track-ctx-item-label">Add to queue</span>
            </button>

            <Show when={!isLocalTrack() && Boolean(m().track.videoId)}>
              <div class="track-ctx-divider" />
              <button
                type="button"
                class="track-ctx-item"
                onClick={() => {
                  props.onDownload(m().track);
                  props.onClose();
                }}
              >
                <span class="track-ctx-item-icon">
                  <DownloadIcon size={17} />
                </span>
                <span class="track-ctx-item-label">Download</span>
              </button>
            </Show>

            <div class="track-ctx-divider" />

            <button
              type="button"
              class="track-ctx-item"
              onClick={() => {
                props.onSongInfo(m().track);
                props.onClose();
              }}
            >
              <span class="track-ctx-item-icon">
                <InfoCircleIcon size={17} />
              </span>
              <span class="track-ctx-item-label">Song Info</span>
            </button>
          </Show>
        </div>
      )}
    </Show>
  );
}

interface SongInfoModalProps {
  track: SearchTrackResult | null;
  currentTrackId?: string | null;
  audioState: AudioPipelineState;
  resolvedPlayback: YtResolvedPlayback | null;
  onClose: () => void;
  onShare: (track: SearchTrackResult) => void;
  onDownload: (track: SearchTrackResult) => void;
}

export function SongInfoModal(props: SongInfoModalProps) {
  const isCurrentlyPlaying = () =>
    Boolean(props.track?.videoId) && props.track?.videoId === props.currentTrackId;

  return (
    <Show when={props.track}>
      {(t) => (
        <div class="modal-backdrop" onClick={props.onClose}>
          <div class="addon-modal-card song-info-modal" onClick={(e) => e.stopPropagation()}>
            <div class="song-info-hero">
              <TrackArt
                class="song-info-art"
                url={t().thumbnailUrl}
                videoId={t().videoId}
                title={t().title}
                size={360}
              />
              <div style={{ "min-width": 0, flex: 1 }}>
                <h3 class="addon-modal-title" style={{ "margin-bottom": "4px" }}>
                  {t().title}
                </h3>
                <div class="secondary" style={{ "font-size": "13.5px" }}>
                  {t().artist || "Unknown Artist"}
                </div>
                <Show when={t().subtitle}>
                  <div class="secondary" style={{ "font-size": "12px", "margin-top": "3px" }}>
                    {t().subtitle}
                  </div>
                </Show>
              </div>
            </div>

            <div class="song-info-meta-list">
              <div class="kv-row">
                <span>Track ID</span>
                <code>{t().videoId || "N/A"}</code>
              </div>
              <Show when={t().duration}>
                <div class="kv-row">
                  <span>Duration</span>
                  <strong>{t().duration}</strong>
                </div>
              </Show>
              <Show when={isCurrentlyPlaying() && props.resolvedPlayback?.resolvedSource}>
                {(src) => (
                  <div class="kv-row">
                    <span>Source</span>
                    <strong>{src().qualityLabel}</strong>
                  </div>
                )}
              </Show>
              <Show when={isCurrentlyPlaying() && props.audioState.sourceCodec}>
                <div class="kv-row">
                  <span>Audio Stream</span>
                  <strong>
                    {props.audioState.sourceCodec} ·{" "}
                    {props.audioState.sourceSampleRateHz
                      ? `${(props.audioState.sourceSampleRateHz / 1000).toFixed(1)} kHz`
                      : "--"}
                    {props.audioState.sourceIsLossless ? " (Lossless)" : ""}
                  </strong>
                </div>
              </Show>
            </div>

            <div class="addon-modal-actions" style={{ "margin-top": "16px" }}>
              <button
                type="button"
                class="addon-action-btn"
                onClick={() => props.onShare(t())}
              >
                Copy Link
              </button>
              <Show when={!t().videoId?.startsWith("local:") && Boolean(t().videoId)}>
                <button
                  type="button"
                  class="addon-action-btn"
                  onClick={() => {
                    props.onDownload(t());
                    props.onClose();
                  }}
                >
                  Download
                </button>
              </Show>
              <button
                type="button"
                class="addon-action-btn primary"
                onClick={props.onClose}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </Show>
  );
}

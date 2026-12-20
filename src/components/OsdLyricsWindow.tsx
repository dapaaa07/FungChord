import { Show, createSignal, onCleanup, onMount } from "solid-js";
import { listen } from "@tauri-apps/api/event";
import { osdLyricsToggle } from "../lib/tauri";

interface OsdLyricsPayload {
  title: string;
  artist: string;
  line: string;
  nextLine: string;
  isPlaying: boolean;
}

export function OsdLyricsWindow() {
  const [payload, setPayload] = createSignal<OsdLyricsPayload>({
    title: "FungChord Desktop",
    artist: "Waiting for playback...",
    line: "FungChord Floating Lyrics",
    nextLine: "Play a track to show synchronized desktop lyrics",
    isPlaying: false,
  });

  onMount(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    const p = listen<OsdLyricsPayload>("osd://lyrics-state", (ev) => {
      if (ev.payload) {
        setPayload(ev.payload);
      }
    });
    onCleanup(() => {
      void p.then((u) => u());
    });
  });

  return (
    <div class="osd-lyrics-shell" data-tauri-drag-region>
      <div class="osd-lyrics-header" data-tauri-drag-region>
        <span class="osd-track-badge" data-tauri-drag-region>
          <span class="osd-dot" classList={{ active: payload().isPlaying }} />
          <strong>{payload().title || "FungChord"}</strong>
          <Show when={payload().artist}>
            <span class="osd-artist">· {payload().artist}</span>
          </Show>
        </span>
        <button
          type="button"
          class="osd-close-btn"
          title="Close Floating Lyrics"
          onClick={() => void osdLyricsToggle(false)}
        >
          Close
        </button>
      </div>
      <div class="osd-active-line" data-tauri-drag-region>
        {payload().line || "..."}
      </div>
      <Show when={payload().nextLine}>
        <div class="osd-next-line" data-tauri-drag-region>
          {payload().nextLine}
        </div>
      </Show>
    </div>
  );
}

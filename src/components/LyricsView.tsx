import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { lyricsTranslate, type LyricsResult } from "../lib/tauri";
import { hasPhoneticScript, romanizeLine } from "../lib/romanize";

interface LyricsViewProps {
  lyrics: LyricsResult | null;
  loading: boolean;
  positionMs: number;
  variant: "panel" | "fullscreen";
  onSeekMs: (ms: number) => void;
}

export function LyricsView(props: LyricsViewProps) {
  let containerRef: HTMLDivElement | undefined;
  let lastScrolledIndex = -1;
  let scrollAnimRaf: number | undefined;
  let manualScrollUntil = 0;

  const [romanizeOn, setRomanizeOn] = createSignal(false);
  const [translateLang, setTranslateLang] = createSignal<"off" | "en" | "id">("off");
  const [translating, setTranslating] = createSignal(false);
  const [translatedLines, setTranslatedLines] = createSignal<string[]>([]);
  const [translateError, setTranslateError] = createSignal("");
  const translationCache = new Map<string, string[]>();

  const isReducedMotion = () => {
    const root = document.documentElement;
    return (
      root.getAttribute("data-reduce-motion") === "1" ||
      root.getAttribute("data-potato-mode") === "1"
    );
  };

  const smoothScrollToTarget = (targetTop: number) => {
    if (!containerRef) return;
    if (isReducedMotion()) {
      containerRef.scrollTop = targetTop;
      return;
    }

    if (scrollAnimRaf !== undefined) {
      cancelAnimationFrame(scrollAnimRaf);
      scrollAnimRaf = undefined;
    }

    const startTop = containerRef.scrollTop;
    const distance = targetTop - startTop;
    if (Math.abs(distance) < 1) return;

    const startTime = performance.now();
    // Fluid Apple-like spring deceleration (~520ms)
    const durationMs = Math.min(640, Math.max(360, Math.abs(distance) * 1.15));

    const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 4.2);

    const step = (now: number) => {
      if (!containerRef) return;
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      containerRef.scrollTop = startTop + distance * easeOutQuint(progress);
      if (progress < 1) {
        scrollAnimRaf = requestAnimationFrame(step);
      } else {
        scrollAnimRaf = undefined;
      }
    };

    scrollAnimRaf = requestAnimationFrame(step);
  };

  onCleanup(() => {
    if (scrollAnimRaf !== undefined) {
      cancelAnimationFrame(scrollAnimRaf);
    }
  });

  const activeIndex = createMemo(() => {
    const lines = props.lyrics?.lines;
    if (!lines || lines.length === 0) return -1;
    const pos = props.positionMs;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].timeMs <= pos + 200) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  });

  createEffect(() => {
    // Reset scroll tracker and cached translations when track/lyrics payload changes
    props.lyrics;
    lastScrolledIndex = -1;
    manualScrollUntil = 0;
    setTranslatedLines([]);
    setTranslateError("");
    if (translateLang() !== "off") {
      void runTranslate(translateLang() as "en" | "id");
    }
  });

  const lyricsHasPhonetic = createMemo(() => {
    const lines = props.lyrics?.lines;
    if (lines?.length) return lines.some((l) => hasPhoneticScript(l.text));
    return hasPhoneticScript(props.lyrics?.plainLyrics || "");
  });

  const runTranslate = async (lang: "off" | "en" | "id") => {
    setTranslateLang(lang);
    setTranslateError("");
    if (lang === "off") {
      setTranslatedLines([]);
      return;
    }
    const cur = props.lyrics;
    if (!cur?.found) return;
    const rawLines =
      cur.lines.length > 0
        ? cur.lines.map((l) => l.text)
        : (cur.plainLyrics || "").split("\n");
    if (rawLines.length === 0) return;

    const cacheKey = `${cur.trackName}|${cur.source}|${lang}|${rawLines[0] ?? ""}`;
    const hit = translationCache.get(cacheKey);
    if (hit) {
      setTranslatedLines(hit);
      return;
    }
    setTranslating(true);
    try {
      const out = await lyricsTranslate(rawLines, lang);
      translationCache.set(cacheKey, out);
      setTranslatedLines(out);
    } catch (e) {
      setTranslateError(String(e));
    } finally {
      setTranslating(false);
    }
  };

  createEffect(() => {
    const idx = activeIndex();
    if (idx < 0 || idx === lastScrolledIndex || !containerRef) return;
    lastScrolledIndex = idx;
    if (Date.now() < manualScrollUntil) return;

    const el = containerRef.querySelector<HTMLElement>(`[data-lyric-idx="${idx}"]`);
    if (!el) return;

    const anchorRatio = props.variant === "fullscreen" ? 0.38 : 0.42;
    const containerRect = containerRef.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const offsetInside = elRect.top - containerRect.top + containerRef.scrollTop;
    const maxScroll = Math.max(0, containerRef.scrollHeight - containerRef.clientHeight);
    const targetTop = Math.min(
      maxScroll,
      Math.max(0, offsetInside - containerRef.clientHeight * anchorRatio + el.offsetHeight * 0.5)
    );
    smoothScrollToTarget(targetTop);
  });

  return (
    <div
      class={
        props.variant === "fullscreen"
          ? "lyrics-stage lyrics-stage-fullscreen"
          : "lyrics-stage lyrics-stage-panel"
      }
      ref={containerRef}
      onWheel={() => {
        manualScrollUntil = Date.now() + 2600;
      }}
    >
      <Show when={props.loading}>
        <div class="lyrics-empty">
          <div class="spinner" />
          <p class="secondary">Fetching synced lyrics across providers...</p>
        </div>
      </Show>

      <Show when={!props.loading && (!props.lyrics || !props.lyrics.found)}>
        <div class="lyrics-empty">
          <p class="lyrics-empty-title">No Lyrics Available</p>
          <p class="secondary">
            Play any song to fetch line-synced or plain lyrics automatically.
          </p>
        </div>
      </Show>

      <Show when={!props.loading && props.lyrics?.found && props.lyrics.instrumental}>
        <div class="lyrics-empty">
          <p class="lyrics-empty-title">Instrumental</p>
          <p class="secondary">This track is marked instrumental ({props.lyrics?.source}).</p>
        </div>
      </Show>

      <Show when={!props.loading && (props.lyrics?.lines.length ?? 0) > 0}>
        <div class="lyrics-tools-bar">
          <div class="lyrics-source-pill" style={{ opacity: 0.72 }}>
            {props.lyrics!.source}
            {props.lyrics!.wordSynced ? " · Word-synced" : " · Synced"}
          </div>
          <div class="lyrics-tool-chips">
            <Show when={lyricsHasPhonetic()}>
              <button
                type="button"
                classList={{ "lyrics-mini-chip": true, active: romanizeOn() }}
                onClick={() => setRomanizeOn((v) => !v)}
                title="Show Kana / Hangul Romanization"
              >
                Romaji
              </button>
            </Show>
            <button
              type="button"
              classList={{ "lyrics-mini-chip": true, active: translateLang() === "id" }}
              disabled={translating()}
              onClick={() => void runTranslate(translateLang() === "id" ? "off" : "id")}
              title="Translate lyrics to Indonesian"
            >
              {translating() && translateLang() === "id" ? "..." : "ID"}
            </button>
            <button
              type="button"
              classList={{ "lyrics-mini-chip": true, active: translateLang() === "en" }}
              disabled={translating()}
              onClick={() => void runTranslate(translateLang() === "en" ? "off" : "en")}
              title="Translate lyrics to English"
            >
              {translating() && translateLang() === "en" ? "..." : "EN"}
            </button>
          </div>
        </div>
        <Show when={translateError()}>
          <div class="secondary" style={{ "font-size": "11px", "margin-bottom": "8px", color: "#fca5a5" }}>
            {translateError()}
          </div>
        </Show>
        <div class="lyrics-lines">
          <For each={props.lyrics?.lines ?? []}>
            {(line, idx) => {
              const dist = () => {
                const a = activeIndex();
                return a < 0 ? 3 : Math.abs(idx() - a);
              };
              const isActive = () => idx() === activeIndex();
              const isPast = () => idx() < activeIndex();
              const isNear = () => dist() === 1;
              const isFar = () => dist() >= 3;
              const romaji = () => (romanizeOn() ? romanizeLine(line.text) : null);
              const tlLine = () =>
                translateLang() !== "off" ? translatedLines()[idx()]?.trim() : "";
              return (
                <button
                  type="button"
                  data-lyric-idx={idx()}
                  classList={{
                    "lyric-line": true,
                    active: isActive(),
                    past: isPast(),
                    near: isNear(),
                    far: isFar(),
                  }}
                  onClick={() => {
                    manualScrollUntil = 0;
                    props.onSeekMs(line.timeMs);
                  }}
                  title="Jump to this line"
                >
                  <div>{line.text || "..."}</div>
                  <Show when={romaji()}>
                    <div class="lyric-sub lyric-romaji">{romaji()}</div>
                  </Show>
                  <Show when={tlLine() && tlLine() !== line.text.trim()}>
                    <div class="lyric-sub lyric-translation">{tlLine()}</div>
                  </Show>
                </button>
              );
            }}
          </For>
        </div>
      </Show>

      <Show
        when={
          !props.loading &&
          props.lyrics?.found &&
          !props.lyrics.instrumental &&
          (props.lyrics.lines.length ?? 0) === 0 &&
          !!props.lyrics.plainLyrics
        }
      >
        <div class="lyrics-plain-box">
          <div class="lyrics-source-pill">
            {props.lyrics?.source || "Plain Lyrics"} · Plain
          </div>
          <pre class="lyrics-plain">{props.lyrics?.plainLyrics}</pre>
        </div>
      </Show>
    </div>
  );
}

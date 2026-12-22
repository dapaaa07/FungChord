import { listen } from "@tauri-apps/api/event";
import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { FullscreenPlayer, type FullscreenLayoutMode } from "./components/FullscreenPlayer";
import {
  BitChordLogoIcon,
  BlendContrastIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloudIcon,
  DatabaseIcon,
  DiscordIcon,
  DownloadIcon,
  DropletBlurIcon,
  ExpandIcon,
  FungChordLogoIcon,
  GaugeIcon,
  GlobeIcon,
  HistoryIcon,
  HomeIcon,
  InfoCircleIcon,
  LibraryStackIcon,
  LocalShelfIcon,
  LyricsIcon,
  MoodBlueIcon,
  MoodEnergyIcon,
  MoodFocusIcon,
  MoodRelaxIcon,
  MoodSparkleIcon,
  MoreDotsIcon,
  NewGridIcon,
  NextIcon,
  PaletteBrushIcon,
  PauseIcon,
  PlayCircleIcon,
  PlayIcon,
  PlusIcon,
  PrevIcon,
  PuzzleIcon,
  QueueIcon,
  RadioIcon,
  RefreshIcon,
  RunnerMotionIcon,
  SearchIcon,
  SettingsIcon,
  ShuffleIcon,
  SlidersIcon,
  SmartphoneIcon,
  SpeakerIcon,
  SpotifyIcon,
  StarIcon,
  TrashIcon,
  UserIcon,
  UsersGroupIcon,
  VolumeIcon,
  WaveformIcon,
  WifiWaveIcon,
  ZapBoltIcon,
} from "./components/Icons";
import { LyricsView } from "./components/LyricsView";
import {
  ImportSpotifyModal,
  NewPlaylistModal,
  QuickSearchModal,
  ShortcutsModal,
} from "./components/Modals";
import {
  SongInfoModal,
  TrackContextMenu,
  type TrackContextMenuState,
} from "./components/TrackContextMenu";
import { TrackArt } from "./components/TrackArt";
import { type RgbColor, extractDominantColor, formatMs } from "./lib/artwork";
import {
  type AddonSourceConfig,
  type AddonTestResult,
  type AppUpdateInfo,
  type ArtistPageResult,
  type AudioDeviceInfo,
  type AudioOutputMode,
  type AudioPipelineState,
  type AudioQuality,
  type CrossControlCommand,
  type CrossControlStatus,
  type DiscordRpcStatus,
  type DownloadedTrackInfo,
  type DspSettings,
  type EngineStatus,
  type HomeShelf,
  type LocalHostStatus,
  type LyricsProviderConfig,
  type LyricsProviderTestResult,
  type LyricsResult,
  type MoodGenreSection,
  type MoodGenreTile,
  type PartySessionView,
  type PerfTrimResult,
  type PlayerClientProfile,
  type ProcessPerfMetrics,
  type SearchFilter,
  type SearchSuggestionsResult,
  type SearchTrackResult,
  type SongCacheStats,
  type SpotifyPlaylist,
  type SpotifyTrack,
  type TrackProbeResult,
  type UpdateProgressEvent,
  type YtResolvedPlayback,
  appCheckUpdate, appCancelUpdate,
  appDownloadAndInstallUpdate,
  audioGetDsp,
  audioGetState,
  audioPause,
  audioPlayFile,
  audioPlayUrl,
  audioResume,
  audioSeekMs,
  audioSetFadeGain,
  audioSetOutputConfig,
  audioStop,
  audioUpdateDsp,
  crossControlStart,
  crossControlStatus,
  crossControlStop,
  crossControlUpdateState,
  discordProbeIpc,
  discordUpdatePresence,
  downloadsDefaultDir,
  downloadsDeleteFile,
  downloadsListFiles,
  downloadsOpenInExplorer,
  downloadsPickFolder,
  downloadsSaveTrack,
  fetchArtworkDataUrl,
  getEngineStatus,
  isAndroidRuntime,
  listAudioDevices,
  lyricsGet,
  lyricsTestProvider,
  openExternalUrl,
  osSetMediaKeys,
  osSetTrayBehavior,
  osdLyricsToggle,
  osdLyricsUpdate,
  partyControl,
  partyCreate,
  partyHostStart,
  partyHostStatus,
  partyHostStop,
  partyJoin,
  partyLeave,
  partyStatus,
  perfApplyMode,
  perfGetMetrics,
  probeLocalAudio,
  scrobbleDispatch,
  scrobbleLastFmAuth,
  scrobbleValidateListenBrainz,
  scrobbleValidateResonance,
  setWindowTheme,
  sourceTestAddon,
  spotifyCompleteSignin,
  spotifyGetPlaylists,
  spotifyGetPlaylistTracks,
  spotifyOpenSignin,
  spotifySessionStatus,
  spotifySetCookie,
  spotifySignout,
  storageClearSongCache,
  storageEnforceCacheLimit,
  storageGetSongCacheStats,
  ytBrowseCategoryTracks,
  ytCompleteSignin,
  ytDeviceCancel,
  ytDevicePoll,
  ytDeviceStart,
  type YtDeviceCode,
  ytGetArtistPage,
  ytGetHomeShelves,
  ytGetMoodsAndGenres,
  ytGetSearchSuggestions,
  ytGetUpNext,
  ytOpenSignin,
  ytResolveAndProxy,
  ytSearchSongs,
  ytSessionStatus,
  ytSetCookie,
  ytSignout,
} from "./lib/tauri";
import { mobileAudio } from "./lib/mobileAudio";
import { exit as exitApp, onBackButtonPress } from "@tauri-apps/api/app";
import "./styles/astra.css";

type NavPage =
  | "home"
  | "explore"
  | "search"
  | "artist"
  | "radio"
  | "library"
  | "history"
  | "downloads"
  | "local"
  | "audio"
  | "settings";

type AstraTheme = "dark" | "pitch_black" | "light";
type SidePanelTab = "queue" | "lyrics";
type LibraryTab = "playlists" | "albums" | "artists" | "subscriptions";
type LibrarySort = "default" | "az" | "plays";

interface LocalPlaylist {
  id: string;
  name: string;
  subtitle: string;
  tracks: SearchTrackResult[];
}

interface ListenStats {
  totalSecs: number;
  totalPlays: number;
  artists: Record<string, { plays: number; secs: number }>;
  songs: Record<
    string,
    {
      videoId: string;
      title: string;
      artist: string;
      thumbnailUrl: string | null;
      plays: number;
      secs: number;
    }
  >;
}

const EQ_BAND_LABELS = ["32", "64", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];
const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Warm Bass": [4.5, 4, 2.5, 1, 0, -0.5, 0, 1, 1.5, 1],
  "Vocal Clarity": [-2, -1, 0, 1.5, 3, 3.5, 2.5, 1.5, 0.5, 0],
  Electronic: [5, 4, 1.5, 0, -1, 1, 2.5, 3.5, 4, 3.5],
};

const STARTER_PICKS: SearchTrackResult[] = [
  {
    videoId: "7_lZzb13nGw",
    title: "Sambutlah",
    artist: "The Jeblogs",
    duration: "5:02",
    thumbnailUrl: "https://i.ytimg.com/vi/7_lZzb13nGw/hqdefault.jpg",
  },
  {
    videoId: "dQw4w9WgXcQ",
    title: "Never Gonna Give You Up",
    artist: "Rick Astley",
    duration: "3:33",
    thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  },
  {
    videoId: "5qap5aO4i9A",
    title: "lofi hip hop radio",
    artist: "Lofi Girl",
    duration: "Live",
    thumbnailUrl: "https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg",
  },
];

const INITIAL_AUDIO_STATE: AudioPipelineState = {
  isPlaying: false,
  isPaused: false,
  isBuffering: false,
  title: null,
  artist: null,
  positionMs: 0,
  durationMs: null,
  sourceCodec: null,
  sourceSampleRateHz: null,
  sourceChannels: null,
  sourceBitsPerSample: null,
  sourceIsLossless: null,
  outputSampleRateHz: null,
  outputBitsPerSample: null,
  outputIsFloat: null,
  deviceName: null,
  requestedMode: "shared",
  effectiveMode: "shared",
  bitPerfectRequested: false,
  bitPerfectActive: false,
  dspBypass: false,
  resampling: false,
  loudnessGainDb: 0,
  fallbackReason: null,
  lastError: null,
};

function parseDurationHintMs(duration?: string | null): number | null {
  if (!duration) return null;
  const parts = duration.trim().split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
  if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  return null;
}

function greetingText(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good Morning";
  if (hr < 18) return "Good Afternoon";
  return "Good Evening";
}

function loadInitialHistory(): SearchTrackResult[] {
  try {
    return JSON.parse(localStorage.getItem("bitchord_history") || "[]");
  } catch {
    return [];
  }
}

function loadInitialPlaylists(): LocalPlaylist[] {
  try {
    return JSON.parse(localStorage.getItem("bitchord_playlists") || "[]");
  } catch {
    return [];
  }
}

function loadInitialStats(): ListenStats {
  try {
    const parsed = JSON.parse(localStorage.getItem("bitchord_listen_stats") || "null");
    if (parsed && typeof parsed.totalSecs === "number") return parsed;
  } catch {
    // fallback empty
  }
  return { totalSecs: 0, totalPlays: 0, artists: {}, songs: {} };
}

function loadInitialSearchQueries(): string[] {
  try {
    return JSON.parse(localStorage.getItem("bitchord_search_queries") || "[]");
  } catch {
    return [];
  }
}

interface SubscribedArtist {
  browseId: string;
  name: string;
  avatarUrl: string | null;
}

function loadInitialSubscribedArtists(): SubscribedArtist[] {
  try {
    return JSON.parse(localStorage.getItem("bitchord_subscribed_artists") || "[]");
  } catch {
    return [];
  }
}

function loadInitialAudioQuality(): AudioQuality {
  const saved = localStorage.getItem("bitchord_audio_quality");
  if (saved === "low" || saved === "medium" || saved === "high" || saved === "lossless") {
    return saved;
  }
  return "lossless";
}

function loadInitialAddonSources(): AddonSourceConfig[] {
  try {
    const parsed = JSON.parse(localStorage.getItem("bitchord_addon_sources") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const AUDIO_QUALITY_OPTIONS: { id: AudioQuality; label: string; sub: string }[] = [
  { id: "low", label: "Low", sub: "~64 kbps · smallest download" },
  { id: "medium", label: "Medium", sub: "Best available · ~171 kbps Opus" },
  { id: "high", label: "High", sub: "JioSaavn up to 320kbps, YouTube fallback" },
  {
    id: "lossless",
    label: "Lossless",
    sub: "Your addons + JioSaavn, bit-exact where available",
  },
];

function audioQualityLabel(q: AudioQuality): string {
  return AUDIO_QUALITY_OPTIONS.find((item) => item.id === q)?.label ?? "Lossless";
}

const DEFAULT_LYRICS_PROVIDERS: LyricsProviderConfig[] = [
  {
    id: "lrc_red",
    name: "lrc.red",
    kind: "builtin",
    enabled: true,
    detail: "Apple timings by recording, syllable by syllable",
    wordSynced: true,
  },
  {
    id: "bini_lyrics",
    name: "BiniLyrics",
    kind: "builtin",
    enabled: true,
    detail: "Apple Music TTML matched on the recording itself",
    wordSynced: true,
  },
  {
    id: "better_lyrics",
    name: "BetterLyrics",
    kind: "builtin",
    enabled: true,
    detail: "Apple Music timings, word by word",
    wordSynced: true,
  },
  {
    id: "better_lyrics_portato",
    name: "BetterLyrics Portato",
    kind: "builtin",
    enabled: true,
    detail: "QQ Music karaoke timings through BetterLyrics",
    wordSynced: true,
  },
  {
    id: "lyrics_plus",
    name: "LyricsPlus",
    kind: "builtin",
    enabled: true,
    detail: "Syllable by syllable, on community mirrors",
    wordSynced: true,
  },
  {
    id: "unison",
    name: "Unison",
    kind: "builtin",
    enabled: true,
    detail: "Contributed by listeners, so it has what nobody licensed",
    wordSynced: true,
  },
  {
    id: "kugou",
    name: "KuGou",
    kind: "builtin",
    enabled: true,
    detail: "Whole lines, strong outside the English catalogue",
    wordSynced: false,
  },
  {
    id: "lrclib",
    name: "LRCLIB",
    kind: "builtin",
    enabled: true,
    detail: "Whole lines only, and always up",
    wordSynced: false,
  },
];

function loadInitialLyricsProviders(): LyricsProviderConfig[] {
  try {
    const raw = JSON.parse(localStorage.getItem("bitchord_lyrics_providers") || "null");
    if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_LYRICS_PROVIDERS;
    const byId = new Map(DEFAULT_LYRICS_PROVIDERS.map((p) => [p.id, p]));
    const restored: LyricsProviderConfig[] = [];
    for (const item of raw) {
      if (item && item.kind === "custom" && item.url) {
        restored.push(item);
      } else if (item && byId.has(item.id)) {
        restored.push({ ...byId.get(item.id)!, enabled: item.enabled !== false });
      }
    }
    for (const def of DEFAULT_LYRICS_PROVIDERS) {
      if (!restored.some((r) => r.id === def.id)) {
        restored.push(def);
      }
    }
    return restored;
  } catch {
    return DEFAULT_LYRICS_PROVIDERS;
  }
}

export function App() {
  // Navigation & Theme
  const [page, setPage] = createSignal<NavPage>("home");
  const [navHistory, setNavHistory] = createSignal<NavPage[]>(["home"]);
  const [navIndex, setNavIndex] = createSignal(0);
  const [sidebarCollapsed, setSidebarCollapsed] = createSignal(
    localStorage.getItem("bitchord_sidebar_collapsed") === "1"
  );
  const [playlistsOpen, setPlaylistsOpen] = createSignal(true);
  const [theme, setTheme] = createSignal<AstraTheme>(
    (localStorage.getItem("bitchord_theme") as AstraTheme) || "dark"
  );

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("bitchord_sidebar_collapsed", next ? "1" : "0");
      return next;
    });
  };

  // Side Panel & Fullscreen Now Playing
  const [sidePanelOpen, setSidePanelOpen] = createSignal(false);
  const [sidePanelTab, setSidePanelTab] = createSignal<SidePanelTab>("queue");
  const [fullscreenOpen, setFullscreenOpen] = createSignal(false);
  const [fullscreenLayout, setFullscreenLayout] =
    createSignal<FullscreenLayoutMode>("classic");

  // Modals
  const [quickSearchOpen, setQuickSearchOpen] = createSignal(false);
  const [shortcutsOpen, setShortcutsOpen] = createSignal(false);
  const [newPlaylistOpen, setNewPlaylistOpen] = createSignal(false);
  const [importPlaylistOpen, setImportPlaylistOpen] = createSignal(false);

  // Library UI State & Listening Stats
  const [libraryTab, setLibraryTab] = createSignal<LibraryTab>("playlists");
  const [libraryFilter, setLibraryFilter] = createSignal("");
  const [librarySort, setLibrarySort] = createSignal<LibrarySort>("default");
  const [playlists, setPlaylists] = createSignal<LocalPlaylist[]>(loadInitialPlaylists());
  const [selectedPlaylistId, setSelectedPlaylistId] = createSignal<string | null>(null);
  const [listenStats, setListenStats] = createSignal<ListenStats>(loadInitialStats());

  // Discovery / Search / History
  const [homeShelves, setHomeShelves] = createSignal<HomeShelf[]>([]);
  const [homeLoading, setHomeLoading] = createSignal(false);
  const [exploreShelves, setExploreShelves] = createSignal<HomeShelf[]>([]);
  const [exploreLoading, setExploreLoading] = createSignal(false);
  const [moodSections, setMoodSections] = createSignal<MoodGenreSection[]>([]);
  const [moodsLoading, setMoodsLoading] = createSignal(false);
  const [accountFrequentTracks, setAccountFrequentTracks] = createSignal<SearchTrackResult[]>([]);
  const [activeCategoryTitle, setActiveCategoryTitle] = createSignal<string | null>(null);
  const [searchQuery, setSearchQuery] = createSignal("");
  const [searchFilter, setSearchFilter] = createSignal<SearchFilter>("all");
  const [searchResults, setSearchResults] = createSignal<SearchTrackResult[]>([]);
  const [searchLoading, setSearchLoading] = createSignal(false);
  const [searchFocused, setSearchFocused] = createSignal(false);
  const [searchQueryHistory, setSearchQueryHistory] = createSignal<string[]>(
    loadInitialSearchQueries()
  );
  const [liveSuggestions, setLiveSuggestions] = createSignal<SearchSuggestionsResult>({
    queries: [],
    items: [],
  });
  const [suggestionsLoading, setSuggestionsLoading] = createSignal(false);
  const [artistData, setArtistData] = createSignal<ArtistPageResult | null>(null);
  const [artistLoading, setArtistLoading] = createSignal(false);
  const [artistOriginTab, setArtistOriginTab] = createSignal<NavPage>("search");
  const [artistDominantRgb, setArtistDominantRgb] = createSignal<RgbColor | null>(null);
  const [settingsSearch, setSettingsSearch] = createSignal("");
  const [settingsSection, setSettingsSection] = createSignal<string | null>(null);
  const [directSourceStream, setDirectSourceStream] = createSignal(true);
  const [audioQuality, setAudioQuality] = createSignal<AudioQuality>(
    loadInitialAudioQuality()
  );
  const [jiosaavnEnabled, setJiosaavnEnabled] = createSignal<boolean>(
    localStorage.getItem("bitchord_jiosaavn_enabled") !== "0"
  );
  const [addonSources, setAddonSources] = createSignal<AddonSourceConfig[]>(
    loadInitialAddonSources()
  );
  const [addSourceModalOpen, setAddSourceModalOpen] = createSignal(false);
  const [addonUrlInput, setAddonUrlInput] = createSignal("");
  const [addonNameInput, setAddonNameInput] = createSignal("");
  const [addonTestResult, setAddonTestResult] = createSignal<AddonTestResult | null>(null);
  const [addonTesting, setAddonTesting] = createSignal(false);
  const [autoAdvanceEnabled, setAutoAdvanceEnabled] = createSignal(true);
  const [crossfadeSecs, setCrossfadeSecs] = createSignal<number>(
    Number(localStorage.getItem("bitchord_crossfade_secs") || "0") || 0
  );
  const [sleepTimerMode, setSleepTimerMode] = createSignal<"off" | "track" | "timer">("off");
  const [sleepEndAtMs, setSleepEndAtMs] = createSignal<number | null>(null);
  const [sleepRemainingLabel, setSleepRemainingLabel] = createSignal("");
  const [minimizeToTray, setMinimizeToTray] = createSignal<boolean>(
    localStorage.getItem("bitchord_minimize_to_tray") === "1"
  );
  const [mediaKeysEnabled, setMediaKeysEnabled] = createSignal<boolean>(
    localStorage.getItem("bitchord_media_keys") !== "0"
  );
  const [osdLyricsOpen, setOsdLyricsOpen] = createSignal(false);
  const [crossStatus, setCrossStatus] = createSignal<CrossControlStatus | null>(null);
  const [crossPortInput, setCrossPortInput] = createSignal(
    localStorage.getItem("bitchord_cross_port") || "9753"
  );
  const [crossAutoStart, setCrossAutoStart] = createSignal(
    localStorage.getItem("bitchord_cross_autostart") === "1"
  );
  const [crossBusy, setCrossBusy] = createSignal(false);
  const [crossMsg, setCrossMsg] = createSignal("");
  const [backupStatusMsg, setBackupStatusMsg] = createSignal("");
  const [updateNotifEnabled, setUpdateNotifEnabled] = createSignal<boolean>(
    localStorage.getItem("bitchord_update_notif") !== "0"
  );
  const [autoInstallUpdates, setAutoInstallUpdates] = createSignal<boolean>(
    localStorage.getItem("bitchord_auto_install_updates") !== "0"
  );
  const [updateChecking, setUpdateChecking] = createSignal(false);
  const [updateInstalling, setUpdateInstalling] = createSignal(false);
  const [updateInfo, setUpdateInfo] = createSignal<AppUpdateInfo | null>(null);
  const [updateProgress, setUpdateProgress] = createSignal<UpdateProgressEvent | null>(null);
  const [updateError, setUpdateError] = createSignal("");
  const [updateBannerDismissed, setUpdateBannerDismissed] = createSignal(false);
  const [showGplNotice, setShowGplNotice] = createSignal(false);
  const [trackContextMenu, setTrackContextMenu] =
    createSignal<TrackContextMenuState | null>(null);
  const [songInfoTrack, setSongInfoTrack] = createSignal<SearchTrackResult | null>(null);
  const [likedTrackIds, setLikedTrackIds] = createSignal<string[]>(
    (() => {
      try {
        return JSON.parse(localStorage.getItem("bitchord_liked_tracks") || "[]");
      } catch {
        return [];
      }
    })()
  );
  const [dislikedTrackIds, setDislikedTrackIds] = createSignal<string[]>(
    (() => {
      try {
        return JSON.parse(localStorage.getItem("bitchord_disliked_tracks") || "[]");
      } catch {
        return [];
      }
    })()
  );
  const [actionToast, setActionToast] = createSignal("");
  const [explicitContentAllowed, setExplicitContentAllowed] = createSignal(true);
  const [appLanguage, setAppLanguage] = createSignal("English");
  const [subscribedArtists, setSubscribedArtists] = createSignal<SubscribedArtist[]>(
    loadInitialSubscribedArtists()
  );
  const [historyTracks, setHistoryTracks] = createSignal<SearchTrackResult[]>(
    loadInitialHistory()
  );

  // Playback, Queue & Lyrics
  const [currentTrack, setCurrentTrack] = createSignal<SearchTrackResult | null>(null);
  const [queue, setQueue] = createSignal<SearchTrackResult[]>([]);
  const [playedStack, setPlayedStack] = createSignal<SearchTrackResult[]>([]);
  const [resolvingTrack, setResolvingTrack] = createSignal(false);
  const [resolvedPlayback, setResolvedPlayback] =
    createSignal<YtResolvedPlayback | null>(null);
  const [lyrics, setLyrics] = createSignal<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = createSignal(false);

  // Engine & Audio State
  const [engineStatus, setEngineStatus] = createSignal<EngineStatus | null>(null);
  const [audioState, setAudioState] =
    createSignal<AudioPipelineState>(INITIAL_AUDIO_STATE);
  const [devices, setDevices] = createSignal<AudioDeviceInfo[]>([]);
  const [selectedDevice, setSelectedDevice] = createSignal<string | null>(null);
  const [outputMode, setOutputMode] = createSignal<AudioOutputMode>("shared");
  const [dsp, setDsp] = createSignal<DspSettings>({
    volume: 1,
    muted: false,
    bitPerfect: false,
    eqEnabled: false,
    preampDb: 0,
    bandGainsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    spatialEnabled: false,
    loudnessNormEnabled: true,
    targetLufs: -14,
    playbackSpeed: 1,
  });

  // Local Files & YouTube Session
  const [localPath, setLocalPath] = createSignal("");
  const [probeResult, setProbeResult] = createSignal<TrackProbeResult | null>(null);
  const [statusError, setStatusError] = createSignal("");
  const [ytSignedIn, setYtSignedIn] = createSignal(false);
  const [ytAccountName, setYtAccountName] = createSignal<string | null>(null);
  const [ytAccountAvatar, setYtAccountAvatar] = createSignal<string | null>(null);
  const [ytSigninAwaiting, setYtSigninAwaiting] = createSignal(false);
  const [ytDeviceCode, setYtDeviceCode] = createSignal<YtDeviceCode | null>(null);
  const [ytDevicePolling, setYtDevicePolling] = createSignal(false);
  let ytDevicePollTimer: number | undefined;
  const [ytCookieInput, setYtCookieInput] = createSignal("");
  const [ytCookieMsg, setYtCookieMsg] = createSignal("");
  const [clientProfile, setClientProfile] =
    createSignal<PlayerClientProfile>("auto");
  const [usePoToken, setUsePoToken] = createSignal(false);

  // Account & Integrations (Spotify, Discord RPC, ListenBrainz, Resonance Custom Server, Last.fm)
  const [spotifyConnected, setSpotifyConnected] = createSignal(false);
  const [spotifySigninAwaiting, setSpotifySigninAwaiting] = createSignal(false);
  const [spotifyCookieInput, setSpotifyCookieInput] = createSignal(
    localStorage.getItem("bitchord_spotify_spdc") || ""
  );
  const [spotifyPlaylists, setSpotifyPlaylists] = createSignal<SpotifyPlaylist[]>([]);
  const [spotifyLoading, setSpotifyLoading] = createSignal(false);
  const [spotifyMsg, setSpotifyMsg] = createSignal("");
  const [selectedSpotifyPlaylist, setSelectedSpotifyPlaylist] =
    createSignal<SpotifyPlaylist | null>(null);
  const [selectedSpotifyTracks, setSelectedSpotifyTracks] = createSignal<SpotifyTrack[]>([]);
  const [spotifyPlaylistLoading, setSpotifyPlaylistLoading] = createSignal(false);

  const [discordEnabled, setDiscordEnabled] = createSignal(
    localStorage.getItem("bitchord_discord_enabled") === "1"
  );
  const [discordShowButtons, setDiscordShowButtons] = createSignal(
    localStorage.getItem("bitchord_discord_buttons") !== "0"
  );
  const [discordStatus, setDiscordStatus] = createSignal<DiscordRpcStatus>({
    connected: false,
    mode: "ipc",
    message: "Not connected",
  });

  const [listenBrainzEnabled, setListenBrainzEnabled] = createSignal(
    localStorage.getItem("bitchord_lb_enabled") === "1"
  );
  const [listenBrainzToken, setListenBrainzToken] = createSignal(
    localStorage.getItem("bitchord_lb_token") || ""
  );
  const [listenBrainzUsername, setListenBrainzUsername] = createSignal(
    localStorage.getItem("bitchord_lb_user") || ""
  );
  const [listenBrainzMsg, setListenBrainzMsg] = createSignal("");

  const [resonanceEnabled, setResonanceEnabled] = createSignal(
    localStorage.getItem("bitchord_res_enabled") === "1"
  );
  const [resonanceServer, setResonanceServer] = createSignal(
    localStorage.getItem("bitchord_res_server") || ""
  );
  const [resonanceUsername, setResonanceUsername] = createSignal(
    localStorage.getItem("bitchord_res_user") || ""
  );
  const [resonanceApiKey, setResonanceApiKey] = createSignal(
    localStorage.getItem("bitchord_res_key") || ""
  );
  const [resonanceMsg, setResonanceMsg] = createSignal("");

  const [lastFmEnabled, setLastFmEnabled] = createSignal(
    localStorage.getItem("bitchord_lfm_enabled") === "1"
  );
  const [lastFmApiKey, setLastFmApiKey] = createSignal(
    localStorage.getItem("bitchord_lfm_apikey") || ""
  );
  const [lastFmSecret, setLastFmSecret] = createSignal(
    localStorage.getItem("bitchord_lfm_secret") || ""
  );
  const [lastFmSessionKey, setLastFmSessionKey] = createSignal(
    localStorage.getItem("bitchord_lfm_sk") || ""
  );
  const [lastFmUsername, setLastFmUsername] = createSignal(
    localStorage.getItem("bitchord_lfm_user") || ""
  );
  const [lastFmPassword, setLastFmPassword] = createSignal("");
  const [lastFmMsg, setLastFmMsg] = createSignal("");

  // Performance & Potato Mode MVP
  const [reduceAnimation, setReduceAnimation] = createSignal(
    localStorage.getItem("bitchord_perf_reduce_motion") === "1"
  );
  const [reduceBlur, setReduceBlur] = createSignal(
    localStorage.getItem("bitchord_perf_reduce_blur") === "1"
  );
  const [disableBlend, setDisableBlend] = createSignal(
    localStorage.getItem("bitchord_perf_disable_blend") === "1"
  );
  const [potatoMode, setPotatoMode] = createSignal(
    localStorage.getItem("bitchord_perf_potato_mode") === "1"
  );
  const [perfTrimInfo, setPerfTrimInfo] = createSignal<PerfTrimResult | null>(null);
  const [perfMetrics, setPerfMetrics] = createSignal<ProcessPerfMetrics | null>(null);

  // Listen Together (Rust Client + Optional Built-in Rust Axum Host Server)
  const [partyServerUrl, setPartyServerUrl] = createSignal(
    localStorage.getItem("bitchord_party_server") || "https://api.bitchord.kushagrasingh.in"
  );
  const [partyJoinCode, setPartyJoinCode] = createSignal("");
  const [partyDisplayName, setPartyDisplayName] = createSignal(
    localStorage.getItem("bitchord_party_name") || ""
  );
  const [partyBusy, setPartyBusy] = createSignal(false);
  const [partyMsg, setPartyMsg] = createSignal("");
  const [partyView, setPartyView] = createSignal<PartySessionView | null>(null);
  const [localHostStatus, setLocalHostStatus] = createSignal<LocalHostStatus>({
    running: false,
    url: null,
    lanUrl: null,
    port: null,
  });

  // Downloads Folder Configuration & Offline Files
  const [downloadsDir, setDownloadsDir] = createSignal(
    localStorage.getItem("bitchord_downloads_dir") || ""
  );
  const [downloadsDirDraft, setDownloadsDirDraft] = createSignal(
    localStorage.getItem("bitchord_downloads_dir") || ""
  );
  const [downloadedFiles, setDownloadedFiles] = createSignal<DownloadedTrackInfo[]>([]);
  const [downloadsMsg, setDownloadsMsg] = createSignal("");
  const [downloadingVideoId, setDownloadingVideoId] = createSignal<string | null>(null);

  // Song Cache Limit
  const initialCacheMb = Number(localStorage.getItem("bitchord_song_cache_limit_mb") ?? "512");
  const [songCacheLimitMb, setSongCacheLimitMb] = createSignal<number>(
    Number.isFinite(initialCacheMb) && initialCacheMb >= 0 ? initialCacheMb : 512
  );
  const [songCacheStats, setSongCacheStats] = createSignal<SongCacheStats | null>(null);

  // Lyrics Providers (BitChord Waterfall + Custom HTTP Providers)
  const [lyricsProviders, setLyricsProviders] = createSignal<LyricsProviderConfig[]>(
    loadInitialLyricsProviders()
  );
  const [addLyricsProvOpen, setAddLyricsProvOpen] = createSignal(false);
  const [lyricsProvNameInput, setLyricsProvNameInput] = createSignal("");
  const [lyricsProvUrlInput, setLyricsProvUrlInput] = createSignal("");
  const [lyricsProvTestResult, setLyricsProvTestResult] =
    createSignal<LyricsProviderTestResult | null>(null);
  const [lyricsProvTesting, setLyricsProvTesting] = createSignal(false);

  const getPartyDeviceId = () => {
    let id = localStorage.getItem("bitchord_device_id");
    if (!id) {
      id = `win-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem("bitchord_device_id", id);
    }
    return id;
  };

  let prevWasPlaying = false;
  let manualStopLock = false;
  let activePlayReqId = 0;
  let advancingAuto = false;
  let retriedWebRemixForVideoId: string | null = null;
  let scrobbledTrackKey: string | null = null;
  let suggestionTimer: number | undefined;
  let suggestionReqSeq = 0;

  const saveSearchQueryHistory = (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    const next = [
      clean,
      ...searchQueryHistory().filter((item) => item.toLowerCase() !== clean.toLowerCase()),
    ].slice(0, 15);
    setSearchQueryHistory(next);
    localStorage.setItem("bitchord_search_queries", JSON.stringify(next));
  };

  const removeSearchQueryHistory = (q: string) => {
    const next = searchQueryHistory().filter(
      (item) => item.toLowerCase() !== q.toLowerCase()
    );
    setSearchQueryHistory(next);
    localStorage.setItem("bitchord_search_queries", JSON.stringify(next));
  };

  const refreshSongCacheStats = async () => {
    try {
      setSongCacheStats(await storageGetSongCacheStats());
    } catch {
      // ignore
    }
  };

  const openSpotifyPlaylist = async (pl: SpotifyPlaylist) => {
    setSelectedPlaylistId(null);
    setSelectedSpotifyPlaylist(pl);
    setLibraryTab("playlists");
    navigate("library");
    setSpotifyPlaylistLoading(true);
    try {
      const tracks = await spotifyGetPlaylistTracks(pl.id);
      setSelectedSpotifyTracks(tracks);
    } catch (e) {
      setStatusError(String(e));
      setSelectedSpotifyTracks([]);
    } finally {
      setSpotifyPlaylistLoading(false);
    }
  };

  const playSpotifyTrack = async (sp: SpotifyTrack) => {
    setResolvingTrack(true);
    setStatusError("");
    try {
      const q = `${sp.title} ${sp.artist}`.trim();
      const hits = await ytSearchSongs(q, "songs");
      const first = hits[0] ?? (await ytSearchSongs(q, "all"))[0];
      if (!first || !first.videoId) {
        setStatusError(`No YouTube Music match found for "${sp.title}"`);
        return;
      }
      await playTrack({
        ...first,
        thumbnailUrl: sp.imageUrl || first.thumbnailUrl,
      });
    } catch (e) {
      setStatusError(String(e));
    } finally {
      setResolvingTrack(false);
    }
  };

  const updateSongCacheLimit = async (limitMb: number) => {
    setSongCacheLimitMb(limitMb);
    localStorage.setItem("bitchord_song_cache_limit_mb", String(limitMb));
    try {
      setSongCacheStats(await storageEnforceCacheLimit(limitMb));
    } catch {
      // ignore
    }
  };

  const persistLyricsProviders = (next: LyricsProviderConfig[]) => {
    setLyricsProviders(next);
    localStorage.setItem("bitchord_lyrics_providers", JSON.stringify(next));
  };

  const toggleLyricsProvider = (id: string) => {
    persistLyricsProviders(
      lyricsProviders().map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p))
    );
  };

  const moveLyricsProvider = (idx: number, dir: -1 | 1) => {
    const list = [...lyricsProviders()];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    persistLyricsProviders(list);
  };

  const removeLyricsProvider = (id: string) => {
    persistLyricsProviders(lyricsProviders().filter((p) => p.id !== id));
  };

  const openAddLyricsProviderModal = () => {
    setLyricsProvNameInput("");
    setLyricsProvUrlInput("");
    setLyricsProvTestResult(null);
    setAddLyricsProvOpen(true);
  };

  const handleTestLyricsProvider = async () => {
    const url = lyricsProvUrlInput().trim();
    if (!url) return;
    const name = lyricsProvNameInput().trim() || "Custom Lyrics";
    setLyricsProvTesting(true);
    setLyricsProvTestResult(null);
    try {
      setLyricsProvTestResult(await lyricsTestProvider(name, url));
    } catch (e) {
      setLyricsProvTestResult({
        ok: false,
        lineCount: 0,
        synced: false,
        message: String(e),
      });
    } finally {
      setLyricsProvTesting(false);
    }
  };

  const handleSaveLyricsProvider = () => {
    const url = lyricsProvUrlInput().trim();
    if (!url) return;
    const name = lyricsProvNameInput().trim() || "Custom Lyrics";
    const entry: LyricsProviderConfig = {
      id: `custom-lyrics-${Date.now()}`,
      name,
      kind: "custom",
      enabled: true,
      url,
      detail: `Custom HTTP endpoint · ${url}`,
      wordSynced: false,
    };
    persistLyricsProviders([entry, ...lyricsProviders()]);
    setAddLyricsProvOpen(false);
  };

  const refreshDownloadsList = async (dirOverride?: string) => {
    const dir = (dirOverride ?? downloadsDir()).trim();
    if (!dir) return;
    try {
      const files = await downloadsListFiles(dir);
      setDownloadedFiles(files);
    } catch (e) {
      setDownloadsMsg(String(e));
    }
  };

  const updateDownloadsFolder = async (dir: string) => {
    const clean = dir.trim();
    if (!clean) return;
    setDownloadsDir(clean);
    setDownloadsDirDraft(clean);
    localStorage.setItem("bitchord_downloads_dir", clean);
    setDownloadsMsg(`Downloads folder saved: ${clean}`);
    await refreshDownloadsList(clean);
  };

  const handleBrowseDownloadsFolder = async () => {
    setDownloadsMsg("");
    try {
      const picked = await downloadsPickFolder(downloadsDir() || null);
      if (picked) {
        await updateDownloadsFolder(picked);
      }
    } catch (e) {
      setDownloadsMsg(String(e));
    }
  };

  const handleOpenDownloadsExplorer = async (pathOverride?: string, selectFile = false) => {
    setDownloadsMsg("");
    try {
      let target = (pathOverride ?? downloadsDir()).trim();
      if (!target) {
        target = await downloadsDefaultDir();
        await updateDownloadsFolder(target);
      }
      await downloadsOpenInExplorer(target, selectFile);
    } catch (e) {
      setDownloadsMsg(String(e));
    }
  };

  const handleDownloadTrack = async (track: SearchTrackResult) => {
    if (!track.videoId || downloadingVideoId()) return;
    setDownloadingVideoId(track.videoId);
    setDownloadsMsg(`Downloading "${track.title}"...`);
    try {
      let dir = downloadsDir().trim();
      if (!dir) {
        dir = await downloadsDefaultDir();
        await updateDownloadsFolder(dir);
      }
      const durMs = parseDurationHintMs(track.duration);
      const saved = await downloadsSaveTrack({
        targetDir: dir,
        videoId: track.videoId,
        title: track.title,
        artist: track.artist,
        durationSec: durMs ? Math.round(durMs / 1000) : null,
        clientProfile: clientProfile(),
        usePotoken: usePoToken(),
        quality: audioQuality(),
        jiosaavnEnabled: jiosaavnEnabled(),
        addons: addonSources(),
      });
      setDownloadsMsg(`Saved: ${saved.fileName}`);
      await refreshDownloadsList(dir);
    } catch (e) {
      setDownloadsMsg(`Download failed: ${String(e)}`);
    } finally {
      setDownloadingVideoId(null);
    }
  };

  const playDownloadedTrack = async (item: DownloadedTrackInfo) => {
    setStatusError("");
    manualStopLock = true;
    setCurrentTrack({
      videoId: `local:${item.filePath}`,
      title: item.fileName.replace(/\.[^.]+$/, ""),
      artist: "Offline Download",
      duration: null,
      thumbnailUrl: null,
    });
    try {
      const next = await audioPlayFile(
        item.filePath,
        item.fileName.replace(/\.[^.]+$/, ""),
        "Offline Download"
      );
      manualStopLock = false;
      setAudioState(next);
      if (next.lastError) setStatusError(next.lastError);
    } catch (e) {
      manualStopLock = false;
      setStatusError(String(e));
    }
  };

  const syncDiscordPresence = (
    trackOverride?: SearchTrackResult | null,
    isPlayingOverride?: boolean,
    posMsOverride?: number,
    durMsOverride?: number | null
  ) => {
    if (!discordEnabled()) {
      void discordUpdatePresence(null).catch(() => {});
      return;
    }
    const active = trackOverride !== undefined ? trackOverride : currentTrack();
    const st = audioState();
    const playing =
      isPlayingOverride !== undefined
        ? isPlayingOverride
        : st.isPlaying && !st.isPaused;
    if (!active || !playing) {
      void discordUpdatePresence(null)
        .then(setDiscordStatus)
        .catch(() => {});
      return;
    }
    const qualityStr =
      resolvedPlayback()?.resolvedSource?.qualityLabel ??
      audioQualityLabel(audioQuality());
    void discordUpdatePresence({
      title: active.title,
      artist: active.artist,
      artworkUrl: active.thumbnailUrl ?? null,
      videoId: active.videoId || null,
      positionMs: posMsOverride ?? st.positionMs ?? 0,
      durationMs: durMsOverride ?? st.durationMs ?? null,
      qualityLabel: qualityStr,
      isPlaying: true,
      showButtons: discordShowButtons(),
    })
      .then(setDiscordStatus)
      .catch(() => {});
  };

  const dispatchTrackScrobble = (
    track: SearchTrackResult,
    playingNow: boolean,
    durationMs: number | null
  ) => {
    if (
      !listenBrainzEnabled() &&
      !resonanceEnabled() &&
      !lastFmEnabled()
    ) {
      return;
    }
    const cleanArtist =
      track.artist.replace(/\s*-\s*Topic$/i, "").trim() || "Unknown Artist";
    void scrobbleDispatch({
      artist: cleanArtist,
      title: track.title,
      album: null,
      durationMs,
      playingNow,
      listenbrainzEnabled: listenBrainzEnabled() && !!listenBrainzToken().trim(),
      listenbrainzToken: listenBrainzToken().trim() || null,
      resonanceEnabled:
        resonanceEnabled() &&
        !!resonanceServer().trim() &&
        !!resonanceUsername().trim() &&
        !!resonanceApiKey().trim(),
      resonanceServer: resonanceServer().trim() || null,
      resonanceUsername: resonanceUsername().trim() || null,
      resonanceApiKey: resonanceApiKey().trim() || null,
      lastfmEnabled:
        lastFmEnabled() &&
        !!lastFmApiKey().trim() &&
        !!lastFmSecret().trim() &&
        !!lastFmSessionKey().trim(),
      lastfmApiKey: lastFmApiKey().trim() || null,
      lastfmSecret: lastFmSecret().trim() || null,
      lastfmSessionKey: lastFmSessionKey().trim() || null,
    }).catch(() => {});
  };

  const selectAudioQuality = (q: AudioQuality) => {
    setAudioQuality(q);
    localStorage.setItem("bitchord_audio_quality", q);
  };

  const toggleJioSaavnSource = () => {
    setJiosaavnEnabled((prev) => {
      const next = !prev;
      localStorage.setItem("bitchord_jiosaavn_enabled", next ? "1" : "0");
      return next;
    });
  };

  const persistAddons = (next: AddonSourceConfig[]) => {
    setAddonSources(next);
    localStorage.setItem("bitchord_addon_sources", JSON.stringify(next));
  };

  const toggleAddonEnabled = (id: string) => {
    persistAddons(
      addonSources().map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
    );
  };

  const moveAddonPriority = (idx: number, dir: -1 | 1) => {
    const list = [...addonSources()];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    persistAddons(list);
  };

  const removeAddonSource = (id: string) => {
    persistAddons(addonSources().filter((a) => a.id !== id));
  };

  const openAddSourceModal = () => {
    setAddonUrlInput("");
    setAddonNameInput("");
    setAddonTestResult(null);
    setAddSourceModalOpen(true);
  };

  const handleTestAddonUrl = async () => {
    const raw = addonUrlInput().trim();
    if (!raw) return;
    setAddonTesting(true);
    setAddonTestResult(null);
    try {
      const res = await sourceTestAddon(raw);
      setAddonTestResult(res);
      if (res.ok && !addonNameInput().trim() && res.name) {
        setAddonNameInput(res.name);
      }
    } catch (e) {
      setAddonTestResult({
        ok: false,
        normalizedUrl: raw,
        id: "",
        name: "",
        version: "",
        resources: [],
        trackCountProbe: null,
        supportsLossless: false,
        qualityOptions: [],
        message: String(e),
      });
    } finally {
      setAddonTesting(false);
    }
  };

  const handleSaveAddonSource = async () => {
    const raw = addonUrlInput().trim();
    if (!raw) return;
    setAddonTesting(true);
    try {
      const currentRes = addonTestResult();
      const tested =
        currentRes && currentRes.ok && currentRes.normalizedUrl
          ? currentRes
          : await sourceTestAddon(raw);
      setAddonTestResult(tested);
      if (!tested.ok) {
        return;
      }
      const cleanName = addonNameInput().trim() || tested.name || "Addon Server";
      const existingIdx = addonSources().findIndex(
        (a) => a.url === tested.normalizedUrl || a.id === tested.id
      );
      const entry: AddonSourceConfig = {
        id: tested.id || `addon-${Date.now()}`,
        name: cleanName,
        url: tested.normalizedUrl,
        enabled: true,
        version: tested.version || undefined,
        supportsLossless: tested.supportsLossless,
        qualityOptions: tested.qualityOptions,
      };
      if (existingIdx >= 0) {
        const next = [...addonSources()];
        next[existingIdx] = entry;
        persistAddons(next);
      } else {
        persistAddons([...addonSources(), entry]);
      }
      setAddSourceModalOpen(false);
    } catch (e) {
      setAddonTestResult({
        ok: false,
        normalizedUrl: raw,
        id: "",
        name: "",
        version: "",
        resources: [],
        trackCountProbe: null,
        supportsLossless: false,
        qualityOptions: [],
        message: String(e),
      });
    } finally {
      setAddonTesting(false);
    }
  };

  const handleSearchInput = (val: string) => {
    setSearchQuery(val);
    setSearchFocused(true);
    if (!val.trim() && !activeCategoryTitle()) {
      setSearchResults([]);
    }
    if (suggestionTimer !== undefined) {
      window.clearTimeout(suggestionTimer);
    }
    const trimmed = val.trim();
    if (!trimmed) {
      suggestionReqSeq += 1;
      setSuggestionsLoading(false);
      setLiveSuggestions({ queries: [], items: [] });
      return;
    }
    // Debounce 260ms before requesting live suggestions from YouTube Music
    setSuggestionsLoading(true);
    suggestionTimer = window.setTimeout(async () => {
      const mySeq = ++suggestionReqSeq;
      try {
        const res = await ytGetSearchSuggestions(trimmed);
        if (mySeq === suggestionReqSeq) {
          setLiveSuggestions(res);
        }
      } catch {
        if (mySeq === suggestionReqSeq) {
          setLiveSuggestions({ queries: [], items: [] });
        }
      } finally {
        if (mySeq === suggestionReqSeq) {
          setSuggestionsLoading(false);
        }
      }
    }, 260);
  };

  const navigate = (next: NavPage) => {
    if (next === page()) return;
    const trimmed = navHistory().slice(0, navIndex() + 1);
    setNavHistory([...trimmed, next]);
    setNavIndex(trimmed.length);
    setPage(next);
    document.querySelector(".main-scroll")?.scrollTo({ top: 0 });
  };

  const goBack = () => {
    const idx = navIndex();
    if (idx <= 0) return;
    setNavIndex(idx - 1);
    setPage(navHistory()[idx - 1]);
    document.querySelector(".main-scroll")?.scrollTo({ top: 0 });
  };

  const goForward = () => {
    const idx = navIndex();
    if (idx >= navHistory().length - 1) return;
    setNavIndex(idx + 1);
    setPage(navHistory()[idx + 1]);
  };

  createEffect(() => {
    const t = theme();
    document.documentElement.setAttribute("data-theme", t);
    localStorage.setItem("bitchord_theme", t);
    if (!potatoMode()) {
      setWindowTheme(t !== "light").catch(() => {});
    }
  });

  createEffect(() => {
    const potato = potatoMode();
    const motion = reduceAnimation() || potato;
    const blur = reduceBlur() || potato;
    const blend = disableBlend() || potato;
    const root = document.documentElement;
    root.setAttribute("data-reduce-motion", motion ? "1" : "0");
    root.setAttribute("data-reduce-blur", blur ? "1" : "0");
    root.setAttribute("data-disable-blend", blend ? "1" : "0");
    root.setAttribute("data-potato-mode", potato ? "1" : "0");
    if (blend) {
      setArtistDominantRgb(null);
    }
  });

  const applyPotatoMode = async (next: boolean) => {
    setPotatoMode(next);
    localStorage.setItem("bitchord_perf_potato_mode", next ? "1" : "0");
    if (next) {
      // Aggressive frontend RAM/DOM cache trim
      setLiveSuggestions({ queries: [], items: [] });
      if (page() !== "search") {
        setSearchResults([]);
      }
      if (page() !== "artist") {
        setArtistData(null);
      }
      setQueue((q) => q.slice(0, 20));
    }
    try {
      const res = await perfApplyMode(next, theme() !== "light");
      setPerfTrimInfo(res);
    } catch {
      // non-fatal
    }
  };

  const loadHome = async () => {
    setHomeLoading(true);
    try {
      const shelves = await ytGetHomeShelves("FEmusic_home");
      setHomeShelves(shelves);
    } catch (e) {
      setStatusError(String(e));
    } finally {
      setHomeLoading(false);
    }
  };

  const loadExplore = async () => {
    setExploreLoading(true);
    try {
      const shelves = await ytGetHomeShelves("FEmusic_explore");
      setExploreShelves(shelves);
    } catch (e) {
      setStatusError(String(e));
    } finally {
      setExploreLoading(false);
    }
  };

  const loadSearchBrowse = async (signedInOverride?: boolean) => {
    setMoodsLoading(true);
    const isSigned = signedInOverride ?? ytSignedIn();
    try {
      const [sections, accountHist] = await Promise.all([
        ytGetMoodsAndGenres(),
        isSigned
          ? ytGetHomeShelves("FEmusic_history").catch(() => [] as HomeShelf[])
          : Promise.resolve([] as HomeShelf[]),
      ]);
      setMoodSections(sections);
      if (isSigned) {
        const flat = accountHist.flatMap((s) => s.items);
        setAccountFrequentTracks(flat);
      } else {
        setAccountFrequentTracks([]);
      }
    } catch {
      // Keep existing cached sections on transient network errors
    } finally {
      setMoodsLoading(false);
    }
  };

  const runSearch = async (filterOverride?: SearchFilter) => {
    const q = searchQuery().trim();
    if (!q) {
      setSearchResults([]);
      setActiveCategoryTitle(null);
      return;
    }
    saveSearchQueryHistory(q);
    setSearchFocused(false);
    const activeFilter = filterOverride ?? searchFilter();
    setActiveCategoryTitle(null);
    setSearchLoading(true);
    try {
      const hits = await ytSearchSongs(q, activeFilter);
      setSearchResults(hits);
    } catch (e) {
      setStatusError(String(e));
    } finally {
      setSearchLoading(false);
    }
  };

  const toggleArtistSubscription = (artist: SubscribedArtist) => {
    const exists = subscribedArtists().some((a) => a.browseId === artist.browseId);
    const next = exists
      ? subscribedArtists().filter((a) => a.browseId !== artist.browseId)
      : [artist, ...subscribedArtists()];
    setSubscribedArtists(next);
    localStorage.setItem("bitchord_subscribed_artists", JSON.stringify(next));
  };

  const openArtistPage = async (
    browseId?: string | null,
    fallbackName?: string,
    fallbackAvatar?: string | null
  ) => {
    setSearchFocused(false);
    const curPage = page();
    if (curPage !== "artist") {
      setArtistOriginTab(curPage);
    }
    navigate("artist");
    setArtistLoading(true);
    setArtistDominantRgb(null);
    setArtistData({
      browseId: browseId || "",
      name: fallbackName || "Artist",
      avatarUrl: fallbackAvatar ?? null,
      bannerUrl: fallbackAvatar ?? null,
      subscribers: null,
      monthlyListeners: null,
      description: null,
      topSongs: [],
      shelves: [],
    });

    if (fallbackAvatar && !(disableBlend() || potatoMode())) {
      void extractDominantColor(fallbackAvatar, fetchArtworkDataUrl).then((rgb) => {
        if (rgb) setArtistDominantRgb(rgb);
      });
    }

    try {
      if (browseId) {
        const res = await ytGetArtistPage(browseId);
        // If InnerTube header only returned a wide banner (no separate square foreground), prefer square search avatar
        const hasDedicatedForeground =
          Boolean(res.avatarUrl) && res.avatarUrl !== res.bannerUrl;
        const resolvedAvatar = hasDedicatedForeground
          ? res.avatarUrl!
          : fallbackAvatar || res.avatarUrl || null;
        const resolvedBanner = res.bannerUrl || resolvedAvatar;

        setArtistData({
          ...res,
          name: res.name !== "Artist" ? res.name : fallbackName || res.name,
          avatarUrl: resolvedAvatar,
          bannerUrl: resolvedBanner,
        });
        const sampleSrc = resolvedAvatar || resolvedBanner;
        if (sampleSrc && !(disableBlend() || potatoMode())) {
          void extractDominantColor(sampleSrc, fetchArtworkDataUrl).then((rgb) => {
            if (rgb) setArtistDominantRgb(rgb);
          });
        }
      } else if (fallbackName) {
        const hits = await ytSearchSongs(fallbackName, "all");
        const thumb = fallbackAvatar ?? hits[0]?.thumbnailUrl ?? null;
        setArtistData({
          browseId: "",
          name: fallbackName,
          avatarUrl: thumb,
          bannerUrl: thumb,
          subscribers: null,
          monthlyListeners: null,
          description: null,
          topSongs: hits.filter((h) => Boolean(h.videoId)).slice(0, 9),
          shelves: [],
        });
        if (thumb && !(disableBlend() || potatoMode())) {
          void extractDominantColor(thumb, fetchArtworkDataUrl).then((rgb) => {
            if (rgb) setArtistDominantRgb(rgb);
          });
        }
      }
    } catch (e) {
      setStatusError(String(e));
    } finally {
      setArtistLoading(false);
    }
  };

  const openSearchItem = async (item: SearchTrackResult) => {
    saveSearchQueryHistory(item.title);
    setSearchFocused(false);
    if (
      item.kind === "artist" ||
      (!item.videoId && item.browseId && item.browseId.startsWith("UC"))
    ) {
      await openArtistPage(item.browseId, item.title, item.thumbnailUrl);
      return;
    }
    await playTrack(item);
  };

  const openMoodGenreTile = async (tile: MoodGenreTile) => {
    setSearchQuery("");
    setActiveCategoryTitle(tile.title);
    setSearchLoading(true);
    try {
      const hits = await ytBrowseCategoryTracks(tile.browseId, tile.params, tile.title);
      setSearchResults(hits);
    } catch (e) {
      setStatusError(String(e));
    } finally {
      setSearchLoading(false);
    }
  };

  const pushHistory = (track: SearchTrackResult) => {
    const next = [
      track,
      ...historyTracks().filter((t) => t.videoId !== track.videoId),
    ].slice(0, 40);
    setHistoryTracks(next);
    localStorage.setItem("bitchord_history", JSON.stringify(next));

    // Increment real play count in local listening stats
    const cur = listenStats();
    const artistKey = track.artist.replace(/\s*-\s*Topic$/i, "").trim() || "Unknown Artist";
    const prevArtist = cur.artists[artistKey] ?? { plays: 0, secs: 0 };
    const prevSong = cur.songs[track.videoId] ?? {
      videoId: track.videoId,
      title: track.title,
      artist: artistKey,
      thumbnailUrl: track.thumbnailUrl,
      plays: 0,
      secs: 0,
    };
    const updatedStats: ListenStats = {
      totalSecs: cur.totalSecs,
      totalPlays: cur.totalPlays + 1,
      artists: {
        ...cur.artists,
        [artistKey]: { plays: prevArtist.plays + 1, secs: prevArtist.secs },
      },
      songs: {
        ...cur.songs,
        [track.videoId]: {
          ...prevSong,
          thumbnailUrl: prevSong.thumbnailUrl || track.thumbnailUrl,
          plays: prevSong.plays + 1,
        },
      },
    };
    setListenStats(updatedStats);
    localStorage.setItem("bitchord_listen_stats", JSON.stringify(updatedStats));
  };

  const createPlaylist = (name: string, tracks: SearchTrackResult[] = [], subtitle = "Saved locally") => {
    const item: LocalPlaylist = {
      id: `pl-${Date.now()}`,
      name,
      subtitle,
      tracks,
    };
    const next = [item, ...playlists()];
    setPlaylists(next);
    localStorage.setItem("bitchord_playlists", JSON.stringify(next));
    setSelectedPlaylistId(item.id);
    return item;
  };

  const addTrackToPlaylist = (playlistId: string, track: SearchTrackResult) => {
    const next = playlists().map((pl) =>
      pl.id === playlistId && !pl.tracks.some((t) => t.videoId === track.videoId)
        ? { ...pl, tracks: [...pl.tracks, track] }
        : pl
    );
    setPlaylists(next);
    localStorage.setItem("bitchord_playlists", JSON.stringify(next));
  };

  let toastTimer: number | undefined;
  const showActionToast = (msg: string) => {
    setActionToast(msg);
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => setActionToast(""), 2400);
  };

  const openTrackMenu = (track: SearchTrackResult, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement | null;
    const rect = target?.getBoundingClientRect();
    const isZeroCoords = e.clientX === 0 && e.clientY === 0;
    const x = isZeroCoords && rect ? rect.right - 220 : e.clientX;
    const y = isZeroCoords && rect ? rect.bottom + 6 : e.clientY;
    setTrackContextMenu({ track, x, y });
  };

  const toggleLikeTrack = (track: SearchTrackResult) => {
    if (!track.videoId) return;
    const exists = likedTrackIds().includes(track.videoId);
    const nextLiked = exists
      ? likedTrackIds().filter((id) => id !== track.videoId)
      : [track.videoId, ...likedTrackIds()];
    setLikedTrackIds(nextLiked);
    localStorage.setItem("bitchord_liked_tracks", JSON.stringify(nextLiked));
    if (!exists && dislikedTrackIds().includes(track.videoId)) {
      const nextDis = dislikedTrackIds().filter((id) => id !== track.videoId);
      setDislikedTrackIds(nextDis);
      localStorage.setItem("bitchord_disliked_tracks", JSON.stringify(nextDis));
    }
    showActionToast(exists ? "Removed from Likes" : "Liked song");
  };

  const toggleDislikeTrack = (track: SearchTrackResult) => {
    if (!track.videoId) return;
    const exists = dislikedTrackIds().includes(track.videoId);
    const nextDis = exists
      ? dislikedTrackIds().filter((id) => id !== track.videoId)
      : [track.videoId, ...dislikedTrackIds()];
    setDislikedTrackIds(nextDis);
    localStorage.setItem("bitchord_disliked_tracks", JSON.stringify(nextDis));
    if (!exists && likedTrackIds().includes(track.videoId)) {
      const nextLiked = likedTrackIds().filter((id) => id !== track.videoId);
      setLikedTrackIds(nextLiked);
      localStorage.setItem("bitchord_liked_tracks", JSON.stringify(nextLiked));
    }
    showActionToast(exists ? "Removed dislike" : "Disliked song");
    if (!exists && currentTrack()?.videoId === track.videoId && queue().length > 0) {
      void playNextInQueue();
    }
  };

  const shareTrackLink = async (track: SearchTrackResult) => {
    const shareText =
      track.videoId && !track.videoId.startsWith("local:")
        ? `https://music.youtube.com/watch?v=${track.videoId}`
        : `${track.title}${track.artist ? ` — ${track.artist}` : ""}`;
    try {
      await navigator.clipboard?.writeText(shareText);
      showActionToast("Link copied to clipboard");
    } catch {
      showActionToast(shareText);
    }
  };

  const playNextTrackInQueue = (track: SearchTrackResult) => {
    setQueue((prev) => [track, ...prev.filter((q) => q.videoId !== track.videoId)]);
    showActionToast(`"${track.title}" will play next`);
  };

  const startTrackRadio = async (track: SearchTrackResult) => {
    setQueue([]);
    showActionToast(`Starting radio for "${track.title}"`);
    await playTrack(track);
  };

  const importPlaylistByQuery = async (name: string, rawQuery: string) => {
    const cleaned = rawQuery.includes("spotify.com") ? name : rawQuery;
    try {
      const hits = await ytSearchSongs(cleaned);
      createPlaylist(name, hits.slice(0, 12), "Imported mix");
    } catch {
      createPlaylist(name, [], "Imported playlist");
    }
  };

  const loadLyricsForTrack = async (track: SearchTrackResult, durMs?: number | null) => {
    setLyricsLoading(true);
    setLyrics(null);
    try {
      const res = await lyricsGet(
        track.title,
        track.artist,
        durMs ?? parseDurationHintMs(track.duration),
        lyricsProviders()
      );
      setLyrics(res);
    } catch {
      setLyrics(null);
    } finally {
      setLyricsLoading(false);
    }
  };

  const playTrack = async (
    track: SearchTrackResult,
    options?: { skipPrevPush?: boolean; keepQueue?: boolean; fromPartySync?: boolean; seekAfterStartMs?: number }
  ) => {
    // Handle Album / Mix / Playlist cards that carry browseId or playlistId instead of a direct videoId
    if (!track.videoId && (track.browseId || track.playlistId)) {
      setResolvingTrack(true);
      setStatusError("");
      try {
        const targetBrowse =
          track.browseId ||
          (track.playlistId!.startsWith("VL")
            ? track.playlistId!
            : `VL${track.playlistId!}`);
        const list = await ytBrowseCategoryTracks(targetBrowse, null, track.title);
        if (list.length > 0) {
          setQueue(list.slice(1));
          await playTrack(list[0], { keepQueue: true });
          return;
        }
        setStatusError(`No playable tracks found inside "${track.title}"`);
      } catch (e) {
        setStatusError(String(e));
      } finally {
        setResolvingTrack(false);
      }
      return;
    }

    const previous = currentTrack();
    if (!options?.skipPrevPush && previous && previous.videoId !== track.videoId) {
      setPlayedStack((s) => [...s.slice(-24), previous]);
    }

    const reqId = ++activePlayReqId;
    manualStopLock = true;
    prevWasPlaying = false;
    setResolvingTrack(true);
    setStatusError("");
    setCurrentTrack(track);
    pushHistory(track);
    // Stop previous track immediately so switching songs cuts old audio cleanly
    // and frees the previous StreamProxy HTTP socket before resolving the next one.
    void audioStop().catch(() => {});

    // Fetch LrcLib lyrics in parallel without blocking playback start
    void loadLyricsForTrack(track);

    // Fetch Up Next Radio queue in parallel unless caller explicitly keeps current queue slice
    if (!options?.keepQueue) {
      ytGetUpNext(track.videoId)
        .then((items) => {
          const filtered = items.filter((i) => i.videoId !== track.videoId);
          if (filtered.length > 0) setQueue(filtered);
        })
        .catch(() => {});
    }

    try {
      const durationMsHint = parseDurationHintMs(track.duration);
      const durationSecHint = durationMsHint ? Math.round(durationMsHint / 1000) : null;
      const resolved = await ytResolveAndProxy(
        track.videoId,
        clientProfile(),
        usePoToken(),
        {
          title: track.title,
          artist: track.artist,
          durationSec: durationSecHint,
          quality: audioQuality(),
          jiosaavnEnabled: jiosaavnEnabled(),
          addons: addonSources(),
          spatialEnabled: dsp().spatialEnabled,
          potatoMode: potatoMode(),
          cacheLimitMb: songCacheLimitMb(),
        }
      );
      if (reqId !== activePlayReqId) return;
      setResolvedPlayback(resolved);

      const finalTrack: SearchTrackResult = {
        ...track,
        title: resolved.player.title || track.title,
        artist: resolved.player.author || track.artist,
      };
      setCurrentTrack(finalTrack);
      mobileAudio.setTrackArtwork(finalTrack.thumbnailUrl ?? null);
      retriedWebRemixForVideoId = null;

      if (resolved.cachedFilePath || resolved.proxiedAudioUrl) {
        const bestAudio = resolved.player.audioFormats[0];
        const durationHint = resolved.player.lengthSeconds
          ? Number(resolved.player.lengthSeconds) * 1000
          : parseDurationHintMs(track.duration);
        const cf = crossfadeSecs();
        if (cf > 0) {
          void audioSetFadeGain(0.25);
        } else {
          void audioSetFadeGain(1.0);
        }
        const state =
          resolved.cachedFilePath && !isAndroidRuntime()
            ? await audioPlayFile(
                resolved.cachedFilePath,
                finalTrack.title,
                finalTrack.artist
              )
            : await (async () => {
              const urls = [
                resolved.proxiedAudioUrl!,
                ...(resolved.proxiedAudioFallbackUrls ?? []),
              ];
              let st = await audioPlayUrl(
                urls[0],
                finalTrack.title,
                finalTrack.artist,
                bestAudio?.loudnessDb ?? null,
                Number.isFinite(durationHint) ? durationHint : null
              );
              for (const fallbackUrl of urls.slice(1)) {
                if (reqId !== activePlayReqId || !st.lastError) break;
                st = await audioPlayUrl(
                  fallbackUrl,
                  finalTrack.title,
                  finalTrack.artist,
                  bestAudio?.loudnessDb ?? null,
                  Number.isFinite(durationHint) ? durationHint : null
                );
              }
              return st;
            })();
        if (reqId !== activePlayReqId) return;
        manualStopLock = false;
        setAudioState(state);
        if (cf > 0 && !state.lastError) {
          const steps = 12;
          const totalFadeInMs = Math.min(cf, 3) * 1000;
          for (let i = 1; i <= steps; i++) {
            window.setTimeout(
              () => void audioSetFadeGain(0.25 + (0.75 * i) / steps),
              Math.round((totalFadeInMs * i) / steps)
            );
          }
        }
        if (state.lastError) {
          const probe = resolved.resolvedSource?.fallbackReason;
          setStatusError(probe ? `${state.lastError} (${probe})` : state.lastError);
        } else {
          scrobbledTrackKey = null;
          if (options?.seekAfterStartMs && options.seekAfterStartMs > 1500) {
            await audioSeekMs(options.seekAfterStartMs);
          }
          const durMs =
            state.durationMs ??
            (Number.isFinite(durationHint) ? durationHint : null);
          syncDiscordPresence(finalTrack, true, options?.seekAfterStartMs ?? 0, durMs);
          dispatchTrackScrobble(finalTrack, true, durMs);
          if (!options?.fromPartySync && partyView()?.active) {
            void partyControl({
              type: "control",
              action: "setTrack",
              track: {
                videoId: finalTrack.videoId,
                title: finalTrack.title,
                artist: finalTrack.artist,
                thumbnailUrl: finalTrack.thumbnailUrl ?? null,
                durationMs: durMs ?? 0,
                fromAutoplay: false,
              },
              positionMs: 0,
              isPlaying: true,
            }).catch(() => {});
          }
        }
      } else {
      if (reqId === activePlayReqId) {
        manualStopLock = false;
        setStatusError(
          resolved.player.playabilityReason ||
            `Stream unavailable (${resolved.player.playabilityStatus})`
        );
      }
      }
    } catch (e) {
      if (reqId === activePlayReqId) {
        manualStopLock = false;
        setStatusError(String(e));
      }
    } finally {
      if (reqId === activePlayReqId) {
        setResolvingTrack(false);
      }
    }
  };

  const addToQueue = (track: SearchTrackResult) => {
    setQueue((prev) =>
      prev.some((q) => q.videoId === track.videoId) ? prev : [...prev, track]
    );
    setSidePanelOpen(true);
    setSidePanelTab("queue");
  };

  const playNextInQueue = async () => {
    const q = queue();
    if (q.length === 0) return;
    const [next, ...rest] = q;
    setQueue(rest);
    await playTrack(next, { keepQueue: rest.length > 0 });
  };

  const playPrevTrack = async () => {
    const stack = playedStack();
    if (stack.length === 0) {
      await audioSeekMs(0);
      return;
    }
    const prev = stack[stack.length - 1];
    setPlayedStack(stack.slice(0, -1));
    if (currentTrack()) {
      setQueue((q) => [currentTrack()!, ...q]);
    }
    await playTrack(prev, { skipPrevPush: true, keepQueue: true });
  };

  const togglePlayPause = async () => {
    const st = audioState();
    if (st.isPlaying && !st.isPaused) {
      const next = await audioPause();
      setAudioState(next);
      syncDiscordPresence(currentTrack(), false);
      if (partyView()?.active) {
        void partyControl({ type: "control", action: "pause", positionMs: next.positionMs }).catch(() => {});
      }
    } else if (st.isPlaying && st.isPaused) {
      const next = await audioResume();
      setAudioState(next);
      if (!next.isPlaying && !next.isBuffering && currentTrack()) {
        await playTrack(currentTrack()!, { skipPrevPush: true, keepQueue: true });
        return;
      }
      syncDiscordPresence(currentTrack(), true, next.positionMs, next.durationMs);
      if (partyView()?.active) {
        void partyControl({ type: "control", action: "play", positionMs: next.positionMs }).catch(() => {});
      }
    } else if (currentTrack()) {
      await playTrack(currentTrack()!, { skipPrevPush: true, keepQueue: true });
    } else {
      await playTrack(STARTER_PICKS[0]);
    }
  };

  const setSleepTimer = (mode: "off" | "track" | "timer", minutes = 0) => {
    setSleepTimerMode(mode);
    if (mode === "timer" && minutes > 0) {
      setSleepEndAtMs(Date.now() + minutes * 60_000);
      setSleepRemainingLabel(`${minutes}:00`);
    } else if (mode === "track") {
      setSleepEndAtMs(null);
      setSleepRemainingLabel("End track");
    } else {
      setSleepEndAtMs(null);
      setSleepRemainingLabel("");
      void audioSetFadeGain(1.0);
    }
  };

  const toggleOsdLyrics = async (nextOpen?: boolean) => {
    const target = nextOpen ?? !osdLyricsOpen();
    try {
      const opened = await osdLyricsToggle(target);
      setOsdLyricsOpen(opened);
    } catch (e) {
      setStatusError(String(e));
    }
  };

  const pushCrossSnapshot = async (st?: AudioPipelineState) => {
    const cs = crossStatus();
    if (!cs?.running) return;
    const audio = st ?? audioState();
    const cur = currentTrack();
    try {
      await crossControlUpdateState({
        title: cur?.title ?? audio.title ?? null,
        artist: cur?.artist ?? audio.artist ?? null,
        thumbnailUrl: cur?.thumbnailUrl ?? null,
        videoId: cur?.videoId ?? null,
        isPlaying: audio.isPlaying,
        isPaused: audio.isPaused,
        positionMs: audio.positionMs,
        durationMs: activeDurationMs(),
        volume: dsp().volume,
        playbackSpeed: dsp().playbackSpeed ?? 1,
        queue: queue().slice(0, 20).map((t) => ({
          videoId: t.videoId,
          title: t.title,
          artist: t.artist,
          duration: t.duration ?? null,
          thumbnailUrl: t.thumbnailUrl ?? null,
        })),
      });
    } catch {
      // Ignore transient push errors
    }
  };

  const handleCrossControlCommand = async (cmd: CrossControlCommand) => {
    switch (cmd.action) {
      case "toggle_play":
        await togglePlayPause();
        break;
      case "play":
        if (audioState().isPlaying && audioState().isPaused) {
          setAudioState(await audioResume());
        } else if (!audioState().isPlaying) {
          await togglePlayPause();
        }
        break;
      case "pause":
        if (audioState().isPlaying && !audioState().isPaused) {
          setAudioState(await audioPause());
        }
        break;
      case "next":
        await playNextInQueue();
        break;
      case "prev":
        await playPrevTrack();
        break;
      case "seek_ms": {
        const ms = Number(cmd.value);
        if (Number.isFinite(ms)) {
          setAudioState(await audioSeekMs(ms));
        }
        break;
      }
      case "set_volume": {
        const vol = Number(cmd.value);
        if (Number.isFinite(vol)) {
          await applyDsp({ volume: Math.max(0, Math.min(1, vol)) });
        }
        break;
      }
      case "play_queue_index": {
        const idx = Number(cmd.value);
        const q = queue();
        if (Number.isInteger(idx) && idx >= 0 && idx < q.length) {
          const picked = q[idx];
          const remaining = q.filter((_, i) => i !== idx);
          setQueue(remaining);
          await playTrack(picked, { keepQueue: remaining.length > 0 });
        }
        break;
      }
    }
    void pushCrossSnapshot();
  };

  const installAvailableUpdate = async (info?: AppUpdateInfo | null) => {
    const target = info ?? updateInfo();
    if (!target?.downloadUrl || updateInstalling()) return;
    setUpdateInstalling(true);
    setUpdateError("");
    setUpdateProgress({
      stage: "downloading",
      downloadedBytes: 0,
      totalBytes: target.assetSizeBytes ?? 0,
      percent: 0,
      message: `Preparing download for v${target.latestVersion}...`,
    });
    try {
      await appDownloadAndInstallUpdate(target);
    } catch (e) {
      setUpdateError(String(e));
      setUpdateInstalling(false);
    }
  };

  const checkForUpdates = async (silentAuto = false) => {
    if (updateChecking()) return;
    setUpdateChecking(true);
    if (!silentAuto) setUpdateError("");
    try {
      const info = await appCheckUpdate();
      setUpdateInfo(info);
      if (info.checkError && !silentAuto) {
        setUpdateError(info.checkError);
      }
      if (info.updateAvailable) {
        if (updateNotifEnabled()) {
          setUpdateBannerDismissed(false);
        }
        if (autoInstallUpdates() && info.downloadUrl) {
          void installAvailableUpdate(info);
        }
      }
    } catch (e) {
      if (!silentAuto) setUpdateError(String(e));
    } finally {
      setUpdateChecking(false);
    }
  };

  let lastPartyAppliedSeq = -1;
  let lastPartyTrackId = "";

  const applyIncomingPartyUpdate = async (view: PartySessionView) => {
    setPartyView(view);
    if (!view.active || !view.party) {
      lastPartyAppliedSeq = -1;
      lastPartyTrackId = "";
      return;
    }
    const pb = view.party.playback;
    if (view.party.queue?.items?.length) {
      const idx = view.party.queue.index >= 0 ? view.party.queue.index : 0;
      const upcoming = view.party.queue.items.slice(idx + 1).map((t) => ({
        videoId: t.videoId,
        title: t.title,
        artist: t.artist,
        duration: t.durationMs > 0 ? formatMs(t.durationMs) : null,
        thumbnailUrl: t.thumbnailUrl ?? null,
      }));
      setQueue(upcoming);
    }

    if (pb.seq <= lastPartyAppliedSeq) {
      return;
    }
    lastPartyAppliedSeq = pb.seq;

    if (pb.track && pb.track.videoId) {
      const targetPos = Math.max(0, view.computedPositionMs);
      if (pb.track.videoId !== currentTrack()?.videoId && pb.track.videoId !== lastPartyTrackId) {
        lastPartyTrackId = pb.track.videoId;
        await playTrack(
          {
            videoId: pb.track.videoId,
            title: pb.track.title,
            artist: pb.track.artist,
            duration: pb.track.durationMs > 0 ? formatMs(pb.track.durationMs) : null,
            thumbnailUrl: pb.track.thumbnailUrl ?? null,
          },
          { keepQueue: true, fromPartySync: true, seekAfterStartMs: targetPos }
        );
        if (!pb.isPlaying) {
          setAudioState(await audioPause());
        }
        return;
      }

      const st = audioState();
      if (st.isPlaying) {
        if (pb.isPlaying && st.isPaused) {
          setAudioState(await audioResume());
        } else if (!pb.isPlaying && !st.isPaused) {
          setAudioState(await audioPause());
        }
        if (Math.abs((st.positionMs ?? 0) - targetPos) > 1600) {
          setAudioState(await audioSeekMs(targetPos));
        }
      }
    }
  };

  const applyDsp = async (patch: Partial<DspSettings>) => {
    const next = { ...dsp(), ...patch };
    setDsp(next);
    try {
      const saved = await audioUpdateDsp(next);
      setDsp(saved);
    } catch (e) {
      setStatusError(String(e));
    }
  };

  const applyOutputConfig = async (mode: AudioOutputMode, dev?: string | null) => {
    setOutputMode(mode);
    setSelectedDevice(dev ?? null);
    try {
      const next = await audioSetOutputConfig(mode, dev ?? null);
      setAudioState(next);
      if (next.lastError) setStatusError(next.lastError);
    } catch (e) {
      setStatusError(String(e));
    }
  };

  const stopDevicePolling = () => {
    if (ytDevicePollTimer !== undefined) {
      window.clearTimeout(ytDevicePollTimer);
      ytDevicePollTimer = undefined;
    }
    setYtDevicePolling(false);
  };

  const cancelDeviceSignin = async () => {
    stopDevicePolling();
    setYtDeviceCode(null);
    setYtSigninAwaiting(false);
    await ytDeviceCancel().catch(() => {});
  };

  // OAuth device flow is the primary sign-in on every platform: show a
  // code, user approves at youtube.com/activate, and we poll until Google
  // hands back a token. No cookie/SAPISID is required; pasting a cookie in
  // Settings stays an optional fallback only.
  const startDeviceSignin = async () => {
    const code = await ytDeviceStart();
    setYtDeviceCode(code);
    setYtSigninAwaiting(true);
    setYtDevicePolling(true);
    const deadline = Date.now() + code.expiresInSecs * 1000;
    const poll = async () => {
      if (Date.now() > deadline) {
        stopDevicePolling();
        setYtDeviceCode(null);
        setYtSigninAwaiting(false);
        setStatusError("Kode aktivasi kedaluwarsa. Klik Sign in lagi untuk kode baru.");
        return;
      }
      try {
        const res = await ytDevicePoll();
        if (res.status === "signed_in" && res.session) {
          stopDevicePolling();
          setYtDeviceCode(null);
          setYtSigninAwaiting(false);
          setYtSignedIn(res.session.signedIn);
          setYtAccountName(res.session.accountName ?? null);
          setYtAccountAvatar(res.session.avatarUrl ?? null);
          void loadHome();
          void loadSearchBrowse(res.session.signedIn);
          return;
        }
      } catch (e) {
        stopDevicePolling();
        setYtDeviceCode(null);
        setYtSigninAwaiting(false);
        setStatusError(String(e));
        return;
      }
      ytDevicePollTimer = window.setTimeout(poll, code.intervalSecs * 1000);
    };
    ytDevicePollTimer = window.setTimeout(poll, code.intervalSecs * 1000);
  };

  const startSignin = async () => {
    setStatusError("");
    try {
      await startDeviceSignin();
    } catch (e) {
      setStatusError(String(e));
    }
  };

  const deviceSigninPanel = () => (
    <Show when={ytDeviceCode()}>
      {(code) => (
        <div class="device-signin-panel" style={{ "margin-top": "12px" }}>
          <p class="secondary">
            Buka{" "}
            <button
              type="button"
              class="pill-btn"
              onClick={() => void openExternalUrl(code().verificationUrl)}
            >
              {code().verificationUrl.replace("https://", "")}
            </button>{" "}
            lalu masukkan kode ini:
          </p>
          <p
            style={{
              "font-size": "28px",
              "font-weight": "700",
              "letter-spacing": "3px",
              margin: "8px 0",
            }}
          >
            {code().userCode}
          </p>
          <p class="secondary" style={{ "font-size": "12px" }}>
            {ytDevicePolling()
              ? "Menunggu persetujuan… halaman ini otomatis lanjut setelah kamu approve."
              : ""}
          </p>
          <button type="button" class="pill-btn" onClick={() => void cancelDeviceSignin()}>
            Batal
          </button>
        </div>
      )}
    </Show>
  );

  const finishSignin = async () => {
    try {
      const st = await ytCompleteSignin();
      setYtSignedIn(st.signedIn);
      setYtAccountName(st.accountName ?? null);
      setYtAccountAvatar(st.avatarUrl ?? null);
      setYtSigninAwaiting(false);
      void loadHome();
      void loadSearchBrowse(st.signedIn);
    } catch (e) {
      setStatusError(String(e));
    }
  };

  const signOutYt = async () => {
    const st = await ytSignout();
    setYtSignedIn(st.signedIn);
    setYtAccountName(null);
    setYtAccountAvatar(null);
    void loadHome();
    void loadSearchBrowse(false);
  };

  const openPanelTab = (tab: SidePanelTab) => {
    if (sidePanelOpen() && sidePanelTab() === tab) {
      setSidePanelOpen(false);
    } else {
      setSidePanelTab(tab);
      setSidePanelOpen(true);
    }
  };

  onMount(async () => {
    try {
      const [status, initialAudio, devList, dspCfg, ytSt] = await Promise.all([
        getEngineStatus(),
        audioGetState(),
        listAudioDevices(),
        audioGetDsp(),
        ytSessionStatus(),
      ]);
      setEngineStatus(status);
      setAudioState(initialAudio);
      setDevices(devList);
      setDsp(dspCfg);
      setYtSignedIn(ytSt.signedIn);
      setYtAccountName(ytSt.accountName ?? null);
      setYtAccountAvatar(ytSt.avatarUrl ?? null);

      let sp = await spotifySessionStatus();
      const savedSpDc = localStorage.getItem("bitchord_spotify_spdc");
      if (sp.connected) {
        setSpotifyConnected(true);
        spotifyGetPlaylists().then(setSpotifyPlaylists).catch(() => {});
      } else if (savedSpDc) {
        const spRes = await spotifySetCookie(savedSpDc);
        setSpotifyConnected(spRes.connected);
        if (spRes.connected) {
          spotifyGetPlaylists().then(setSpotifyPlaylists).catch(() => {});
        }
      } else {
        setSpotifyConnected(false);
      }
      if (discordEnabled()) {
        const dr = await discordProbeIpc();
        setDiscordStatus(dr);
      }
      if (potatoMode()) {
        const res = await perfApplyMode(true, theme() !== "light");
        setPerfTrimInfo(res);
      }
      const [hostSt, pSt] = await Promise.all([partyHostStatus(), partyStatus()]);
      setLocalHostStatus(hostSt);
      if (pSt.active) {
        setPartyView(pSt);
      }

      let activeDlDir = downloadsDir().trim();
      if (!activeDlDir) {
        activeDlDir = await downloadsDefaultDir();
        setDownloadsDir(activeDlDir);
        setDownloadsDirDraft(activeDlDir);
        localStorage.setItem("bitchord_downloads_dir", activeDlDir);
      }
      await refreshDownloadsList(activeDlDir);
      await refreshSongCacheStats();
      osSetTrayBehavior(minimizeToTray()).catch(() => {});
      osSetMediaKeys(mediaKeysEnabled()).catch(() => {});
      if (crossAutoStart()) {
        const p = Number(crossPortInput()) || 9753;
        crossControlStart(p).then(setCrossStatus).catch(() => {});
      } else {
        crossControlStatus().then(setCrossStatus).catch(() => {});
      }

      window.setTimeout(() => {
        void checkForUpdates(true);
      }, 2500);
    } catch (e) {
      setStatusError(String(e));
    }

    void loadHome();
    void loadExplore();
    void loadSearchBrowse(ytSignedIn());

    let lastStatFlushAt = Date.now();
    let lastTickAt = Date.now();
    let pendingSecs = 0;
    let lastCrossPushAt = 0;
    let lastOsdKey = "";
    let pollTimeoutId: number | undefined;
    let disposed = false;

    const tick = async () => {
      if (disposed) return;
      const nowTick = Date.now();
      const elapsedSec = Math.min(2, Math.max(0.1, (nowTick - lastTickAt) / 1000));
      lastTickAt = nowTick;

      try {
        const next = await audioGetState();
        const isActivelyPlaying = next.isPlaying && !next.isPaused;
        const finishedCleanly =
          prevWasPlaying && !next.isPlaying && !next.isPaused && !next.isBuffering;
        prevWasPlaying = isActivelyPlaying;
        setAudioState(next);

        if (isActivelyPlaying && !next.isBuffering) {
          pendingSecs += elapsedSec;
          const now = Date.now();
          if (now - lastStatFlushAt >= 3000 && pendingSecs >= 1) {
            const delta = Math.floor(pendingSecs);
            pendingSecs -= delta;
            lastStatFlushAt = now;
            const active = currentTrack();
            const cur = listenStats();
            const nextArtists = { ...cur.artists };
            const nextSongs = { ...cur.songs };
            if (active) {
              const aKey =
                active.artist.replace(/\s*-\s*Topic$/i, "").trim() || "Unknown Artist";
              const aPrev = nextArtists[aKey] ?? { plays: 1, secs: 0 };
              nextArtists[aKey] = { ...aPrev, secs: aPrev.secs + delta };
              const sPrev = nextSongs[active.videoId] ?? {
                videoId: active.videoId,
                title: active.title,
                artist: aKey,
                thumbnailUrl: active.thumbnailUrl,
                plays: 1,
                secs: 0,
              };
              nextSongs[active.videoId] = { ...sPrev, secs: sPrev.secs + delta };
            }
            const flushed: ListenStats = {
              totalSecs: cur.totalSecs + delta,
              totalPlays: cur.totalPlays,
              artists: nextArtists,
              songs: nextSongs,
            };
            setListenStats(flushed);
            localStorage.setItem("bitchord_listen_stats", JSON.stringify(flushed));
          }

          const active = currentTrack();
          if (active && next.durationMs && next.durationMs >= 30_000) {
            const thresholdMs = Math.min(Math.max(next.durationMs * 0.5, 30_000), 180_000);
            if (next.positionMs >= thresholdMs && scrobbledTrackKey !== active.videoId) {
              scrobbledTrackKey = active.videoId;
              dispatchTrackScrobble(active, false, next.durationMs);
            }
          }
        }

        if (next.lastError) {
          setStatusError(next.lastError);
          // Automatic fallback: if Auto resolved VISIONOS and stream URL got 403, retry once with WEB_REMIX + PoToken
          const active = currentTrack();
          const res = resolvedPlayback();
          if (
            clientProfile() === "auto" &&
            res?.player.clientUsed === "VISIONOS" &&
            active &&
            retriedWebRemixForVideoId !== active.videoId &&
            next.lastError.includes("403")
          ) {
            retriedWebRemixForVideoId = active.videoId;
            const retryReqId = activePlayReqId;
            try {
              setResolvingTrack(true);
              const durHintMs = parseDurationHintMs(active.duration);
              const fallbackRes = await ytResolveAndProxy(
                active.videoId,
                "web_remix",
                true,
                {
                  title: active.title,
                  artist: active.artist,
                  durationSec: durHintMs ? Math.round(durHintMs / 1000) : null,
                  quality: audioQuality(),
                  jiosaavnEnabled: false,
                  addons: [],
                  spatialEnabled: dsp().spatialEnabled,
                  potatoMode: potatoMode(),
                }
              );
              if (retryReqId !== activePlayReqId) return;
              setResolvedPlayback(fallbackRes);
              if (fallbackRes.proxiedAudioUrl) {
                setStatusError("");
                const dur = fallbackRes.player.lengthSeconds
                  ? Number(fallbackRes.player.lengthSeconds) * 1000
                  : parseDurationHintMs(active.duration);
                const retriedState = await audioPlayUrl(
                  fallbackRes.proxiedAudioUrl,
                  fallbackRes.player.title || active.title,
                  fallbackRes.player.author || active.artist,
                  fallbackRes.player.audioFormats[0]?.loudnessDb ?? null,
                  Number.isFinite(dur) ? dur : null
                );
                if (retryReqId !== activePlayReqId) return;
                setAudioState(retriedState);
              }
            } finally {
              if (retryReqId === activePlayReqId) {
                setResolvingTrack(false);
              }
            }
          }
        }

        // Smooth Crossfade fade-out approaching EOF + Sleep Timer countdown + Cross Control / OSD sync
        const stMode = sleepTimerMode();
        if (stMode === "timer" && sleepEndAtMs()) {
          const remMs = sleepEndAtMs()! - Date.now();
          if (remMs <= 0) {
            setSleepTimer("off");
            if (isActivelyPlaying) {
              setAudioState(await audioPause());
              syncDiscordPresence(currentTrack(), false);
            }
            void audioSetFadeGain(1.0);
          } else {
            const totalSec = Math.ceil(remMs / 1000);
            const m = Math.floor(totalSec / 60);
            const s = totalSec % 60;
            setSleepRemainingLabel(`${m}:${String(s).padStart(2, "0")}`);
            if (remMs <= 5000 && isActivelyPlaying) {
              void audioSetFadeGain(Math.max(0.05, remMs / 5000));
            }
          }
        } else if (crossfadeSecs() > 0 && isActivelyPlaying && !next.isBuffering && queue().length > 0) {
          const totalDur = next.durationMs ?? activeDurationMs();
          if (totalDur > 0) {
            const remMs = totalDur - next.positionMs;
            const cfMs = crossfadeSecs() * 1000;
            if (remMs > 0 && remMs <= cfMs) {
              void audioSetFadeGain(Math.max(0.15, Math.min(1, remMs / cfMs)));
            }
          }
        }

        if (crossStatus()?.running && Date.now() - lastCrossPushAt >= 850) {
          lastCrossPushAt = Date.now();
          void pushCrossSnapshot(next);
        }

        if (osdLyricsOpen()) {
          const cur = currentTrack();
          const lines = lyrics()?.lines ?? [];
          let activeIdx = -1;
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].timeMs <= next.positionMs + 200) activeIdx = i;
            else break;
          }
          const curLine =
            activeIdx >= 0
              ? lines[activeIdx]?.text || "♪"
              : lines.length > 0
              ? "…"
              : lyrics()?.plainLyrics?.split("\n")[0] || "Instrumental / No synced lyrics";
          const nextLine = activeIdx >= 0 && activeIdx + 1 < lines.length ? lines[activeIdx + 1]?.text || "" : "";
          const osdKey = `${cur?.videoId ?? ""}|${activeIdx}|${isActivelyPlaying}|${curLine}`;
          if (osdKey !== lastOsdKey) {
            lastOsdKey = osdKey;
            void osdLyricsUpdate({
              title: cur?.title || next.title || "FungChord",
              artist: cur?.artist || next.artist || "",
              line: curLine,
              nextLine,
              isPlaying: isActivelyPlaying,
            });
          }
        }

        if (
          finishedCleanly &&
          !next.lastError &&
          !manualStopLock &&
          !advancingAuto
        ) {
          if (sleepTimerMode() === "track") {
            setSleepTimer("off");
          } else if (autoAdvanceEnabled() && queue().length > 0) {
            advancingAuto = true;
            try {
              await playNextInQueue();
            } finally {
              advancingAuto = false;
            }
          }
        }
      } catch {
        // Ignore transient poll glitches while audio worker switches
      } finally {
        if (!disposed) {
          pollTimeoutId = window.setTimeout(() => void tick(), potatoMode() ? 950 : 280);
        }
      }
    };

    pollTimeoutId = window.setTimeout(() => void tick(), potatoMode() ? 950 : 280);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickSearchOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "b" || e.key === "\\")) {
        e.preventDefault();
        toggleSidebar();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        openPanelTab("lyrics");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "u") {
        e.preventDefault();
        openPanelTab("queue");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "ArrowRight") {
        e.preventDefault();
        void playNextInQueue();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "ArrowLeft") {
        e.preventDefault();
        void playPrevTrack();
        return;
      }
      if (e.key === "Escape") {
        if (quickSearchOpen()) setQuickSearchOpen(false);
        else if (shortcutsOpen()) setShortcutsOpen(false);
        else if (fullscreenOpen()) setFullscreenOpen(false);
        return;
      }
      if (!isTyping && e.code === "Space") {
        e.preventDefault();
        void togglePlayPause();
        return;
      }
      if (!isTyping && (e.key.toLowerCase() === "f" || e.key === "F11")) {
        e.preventDefault();
        setFullscreenOpen((v) => !v);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    mobileAudio.setCallbacks({
      onPlay: () => void togglePlayPause(),
      onPause: () => void togglePlayPause(),
      onNext: () => void playNextInQueue(),
      onPrev: () => void playPrevTrack(),
    });
    const unlistenPartyPromise = listen<PartySessionView>("party://update", (ev) => {
      void applyIncomingPartyUpdate(ev.payload);
    });
    const unlistenMediaKeyPromise = listen<string>("os://media-key", (ev) => {
      const act = ev.payload;
      if (act === "play_pause") void togglePlayPause();
      else if (act === "next") void playNextInQueue();
      else if (act === "prev") void playPrevTrack();
      else if (act === "stop") {
        manualStopLock = true;
        void audioStop().then(setAudioState);
      }
    });
    const unlistenCrossPromise = listen<CrossControlCommand>("cross://command", (ev) => {
      if (ev.payload) void handleCrossControlCommand(ev.payload);
    });
    const unlistenUpdaterPromise = listen<UpdateProgressEvent>("updater://progress", (ev) => {
      if (ev.payload) setUpdateProgress(ev.payload);
    });
    const unlistenAuthPromise = listen<string>("auth://updated", async (ev) => {
      try {
        const [ytSt, sp] = await Promise.all([ytSessionStatus(), spotifySessionStatus()]);
        setYtSignedIn(ytSt.signedIn);
        setYtAccountName(ytSt.accountName ?? null);
        setYtAccountAvatar(ytSt.avatarUrl ?? null);
        if (ytSt.signedIn && (ev.payload === "youtube" || ev.payload === "startup")) {
          setYtSigninAwaiting(false);
          void loadHome();
          void loadSearchBrowse(true);
        }
        setSpotifyConnected(sp.connected);
        if (sp.connected) {
          setSpotifySigninAwaiting(false);
          spotifyGetPlaylists().then(setSpotifyPlaylists).catch(() => {});
        }
      } catch {
        // Ignore transient startup auth sync error
      }
    });

    // Android hardware/gesture back: close the topmost UI layer first,
    // then walk the in-app navigation history, and only exit at the root.
    // Registering this listener replaces Tauri's default back handling,
    // so the root case must exit explicitly.
    const handleAndroidBack = (): boolean => {
      if (trackContextMenu()) { setTrackContextMenu(null); return true; }
      if (songInfoTrack()) { setSongInfoTrack(null); return true; }
      if (quickSearchOpen()) { setQuickSearchOpen(false); return true; }
      if (shortcutsOpen()) { setShortcutsOpen(false); return true; }
      if (newPlaylistOpen()) { setNewPlaylistOpen(false); return true; }
      if (importPlaylistOpen()) { setImportPlaylistOpen(false); return true; }
      if (addSourceModalOpen()) { setAddSourceModalOpen(false); return true; }
      if (showGplNotice()) { setShowGplNotice(false); return true; }
      if (fullscreenOpen()) { setFullscreenOpen(false); return true; }
      if (sidePanelOpen()) { setSidePanelOpen(false); return true; }
      if (selectedSpotifyPlaylist()) { setSelectedSpotifyPlaylist(null); return true; }
      if (selectedPlaylistId()) { setSelectedPlaylistId(null); return true; }
      if (settingsSection()) { setSettingsSection(null); return true; }
      if (navIndex() > 0) { goBack(); return true; }
      if (page() !== "home") { navigate("home"); return true; }
      return false;
    };
    const unlistenBackPromise = isAndroidRuntime()
      ? onBackButtonPress(() => {
          if (!handleAndroidBack()) {
            void exitApp(0);
          }
        }).catch(() => null)
      : Promise.resolve(null);

    onCleanup(() => {
      disposed = true;
      stopDevicePolling();
      if (pollTimeoutId !== undefined) window.clearTimeout(pollTimeoutId);
      if (suggestionTimer !== undefined) window.clearTimeout(suggestionTimer);
      window.removeEventListener("keydown", onKeyDown);
      void unlistenPartyPromise.then((unlisten) => unlisten());
      void unlistenMediaKeyPromise.then((unlisten) => unlisten());
      void unlistenCrossPromise.then((unlisten) => unlisten());
      void unlistenUpdaterPromise.then((unlisten) => unlisten());
      void unlistenAuthPromise.then((unlisten) => unlisten());
      void unlistenBackPromise.then((listener) => listener?.unregister());
    });
  });

  const pageTitle = () => {
    switch (page()) {
      case "home":
        return "Home";
      case "explore":
        return "New";
      case "search":
        return "Search";
      case "artist":
        return artistData()?.name || "Artist";
      case "radio":
        return "Radio";
      case "library":
        return "Library";
      case "history":
        return "History";
      case "downloads":
        return "Downloads";
      case "local":
        return "Local Music";
      case "audio":
        return "Audio Engine & DSP";
      case "settings":
        return "Settings";
    }
  };

  const renderShelfRow = (shelf: HomeShelf) => {
    let rowRef: HTMLDivElement | undefined;
    const titleLower = shelf.title.toLowerCase();
    const isMatrix =
      titleLower.includes("quick picks") ||
      titleLower.includes("song mixes") ||
      titleLower === "trending" ||
      titleLower.includes("trending songs");
    const isWideVideo =
      titleLower.includes("video") || titleLower.includes("listen together");

    if (isMatrix) {
      return (
        <section class="shelf-section">
          <div class="shelf-header">
            <h3>{shelf.title}</h3>
          </div>
          <div class="songs-matrix-grid">
            <For each={shelf.items.slice(0, 16)}>
              {(item) => {
                const isCurrent = () => currentTrack()?.videoId === item.videoId;
                return (
                  <div
                    classList={{ "matrix-song-row": true, active: isCurrent() }}
                    onClick={() => void playTrack(item)}
                    onContextMenu={(e) => openTrackMenu(item, e)}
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
                    <button
                      type="button"
                      class="matrix-more-btn"
                      title="Track Options"
                      onClick={(e) => openTrackMenu(item, e)}
                    >
                      ···
                    </button>
                  </div>
                );
              }}
            </For>
          </div>
        </section>
      );
    }

    return (
      <section class="shelf-section">
        <div class="shelf-header">
          <h3>{shelf.title}</h3>
          <button
            type="button"
            class="shelf-scroll-btn"
            title="Scroll Right"
            onClick={() => rowRef?.scrollBy({ left: 420, behavior: "smooth" })}
          >
            <ChevronRightIcon size={15} />
          </button>
        </div>
        <div class="shelf-row" ref={rowRef}>
          <For each={shelf.items}>
            {(item) => {
              const isCurrent = () =>
                Boolean(item.videoId) && currentTrack()?.videoId === item.videoId;
              return (
                <div
                  classList={{
                    "track-card": true,
                    wide: isWideVideo,
                    playing: isCurrent(),
                  }}
                  onClick={() => void playTrack(item)}
                  onContextMenu={(e) => openTrackMenu(item, e)}
                >
                  <div classList={{ "track-card-art-wrap": true, wide: isWideVideo }}>
                    <TrackArt
                      url={item.thumbnailUrl}
                      videoId={item.videoId}
                      title={item.title}
                      size={isWideVideo ? 480 : 360}
                    />
                    <button
                      type="button"
                      class="card-queue-btn"
                      title="Track Options"
                      onClick={(e) => openTrackMenu(item, e)}
                    >
                      <MoreDotsIcon size={14} />
                    </button>
                    <div class="card-play-overlay">
                      <PlayIcon size={16} />
                    </div>
                  </div>
                  <div class="track-card-title">{item.title}</div>
                  <div class="track-card-sub">{item.subtitle || item.artist}</div>
                </div>
              );
            }}
          </For>
        </div>
      </section>
    );
  };

  const isOverlayHomePanel = () =>
    sidePanelOpen() && (page() === "home" || page() === "explore" || page() === "radio");

  const activeDurationMs = () =>
    audioState().durationMs ?? parseDurationHintMs(currentTrack()?.duration) ?? 0;

  return (
    <div classList={{ "astra-shell": true, "sidebar-collapsed": sidebarCollapsed() }}>
      {/* FungChord Left Sidebar */}
      <aside class="astra-sidebar">
        <div class="sidebar-brand">
          <button
            type="button"
            class="brand-left brand-mark-btn"
            onClick={() => (sidebarCollapsed() ? toggleSidebar() : navigate("home"))}
            title="FungChord"
          >
            <FungChordLogoIcon size={25} />
            <span class="brand-name">FungChord</span>
          </button>
          <button
            type="button"
            class="sidebar-collapse-btn"
            onClick={toggleSidebar}
            title={sidebarCollapsed() ? "Expand Sidebar (Ctrl+B)" : "Minimize Sidebar (Ctrl+B)"}
          >
            {sidebarCollapsed() ? <ChevronRightIcon size={15} /> : <ChevronLeftIcon size={15} />}
          </button>
        </div>

        <div class="sidebar-scroll">
          <div class="nav-section">
            <button
              type="button"
              classList={{
                "nav-item": true,
                active:
                  page() === "home" ||
                  (page() === "artist" && artistOriginTab() === "home"),
              }}
              title="Home"
              onClick={() => navigate("home")}
            >
              <HomeIcon /> <span class="nav-text">Home</span>
            </button>
            <button
              type="button"
              classList={{
                "nav-item": true,
                active:
                  page() === "explore" ||
                  (page() === "artist" && artistOriginTab() === "explore"),
              }}
              title="New"
              onClick={() => navigate("explore")}
            >
              <NewGridIcon /> <span class="nav-text">New</span>
            </button>
            <button
              type="button"
              classList={{
                "nav-item": true,
                active:
                  page() === "search" ||
                  (page() === "artist" && artistOriginTab() === "search"),
              }}
              title="Search (Ctrl+K for Quick Search)"
              onClick={() => navigate("search")}
            >
              <SearchIcon /> <span class="nav-text">Search</span>
            </button>
            <button
              type="button"
              classList={{ "nav-item": true, active: page() === "radio" }}
              title="Radio"
              onClick={() => navigate("radio")}
            >
              <RadioIcon /> <span class="nav-text">Radio</span>
            </button>
            <button
              type="button"
              classList={{
                "nav-item": true,
                active:
                  page() === "library" ||
                  (page() === "artist" && artistOriginTab() === "library"),
              }}
              title="Library"
              onClick={() => navigate("library")}
            >
              <LibraryStackIcon /> <span class="nav-text">Library</span>
            </button>
          </div>

          <div class="sidebar-divider" />

          <div class="nav-section">
            <button
              type="button"
              classList={{ "nav-item": true, active: page() === "history" }}
              title="History"
              onClick={() => navigate("history")}
            >
              <HistoryIcon /> <span class="nav-text">History</span>
            </button>
            <button
              type="button"
              classList={{ "nav-item": true, active: page() === "downloads" }}
              title="Downloads"
              onClick={() => navigate("downloads")}
            >
              <DownloadIcon /> <span class="nav-text">Downloads</span>
            </button>
            <button
              type="button"
              classList={{ "nav-item": true, active: page() === "local" }}
              title="Local Music"
              onClick={() => navigate("local")}
            >
              <LocalShelfIcon /> <span class="nav-text">Local Music</span>
            </button>
          </div>

          <div class="sidebar-divider" />

          <div class="playlists-block">
            <button
              type="button"
              class="playlists-header-btn"
              onClick={() => setPlaylistsOpen((v) => !v)}
            >
              <span>Playlists</span>
              <span classList={{ "playlists-chevron": true, closed: !playlistsOpen() }}>
                <ChevronDownIcon size={14} />
              </span>
            </button>
            <Show when={playlistsOpen()}>
              <Show
                when={playlists().length > 0 || spotifyPlaylists().length > 0}
                fallback={<p class="playlists-empty">Your playlists will appear here</p>}
              >
                <div class="sidebar-playlists-list">
                  <For each={playlists()}>
                    {(pl) => (
                      <button
                        type="button"
                        classList={{
                          "nav-item": true,
                          compact: true,
                          active:
                            page() === "library" &&
                            !selectedSpotifyPlaylist() &&
                            selectedPlaylistId() === pl.id,
                        }}
                        onClick={() => {
                          setSelectedSpotifyPlaylist(null);
                          setSelectedPlaylistId(pl.id);
                          setLibraryTab("playlists");
                          navigate("library");
                        }}
                      >
                        <span class="nav-text">{pl.name}</span>
                        <span class="sidebar-pl-count">{pl.tracks.length}</span>
                      </button>
                    )}
                  </For>
                  <For each={spotifyPlaylists()}>
                    {(sp) => (
                      <button
                        type="button"
                        classList={{
                          "nav-item": true,
                          compact: true,
                          active:
                            page() === "library" &&
                            selectedSpotifyPlaylist()?.id === sp.id,
                        }}
                        title={`${sp.name}${sp.owner ? ` · ${sp.owner}` : ""} (Spotify)`}
                        onClick={() => void openSpotifyPlaylist(sp)}
                      >
                        <SpotifyIcon size={13} />
                        <span class="nav-text">{sp.name}</span>
                      </button>
                    )}
                  </For>
                </div>
              </Show>
            </Show>
          </div>
        </div>

        <div class="sidebar-footer">
          <button
            type="button"
            class="sidebar-account-btn"
            title={
              ytSignedIn()
                ? `${ytAccountName() || "Google"} · Account`
                : "Guest · Sign in or open Settings"
            }
            onClick={() => navigate("settings")}
          >
            <div class="sidebar-account-avatar">
              <Show
                when={ytSignedIn() && ytAccountAvatar()}
                fallback={<UserIcon size={16} />}
              >
                <img
                  src={ytAccountAvatar()!}
                  alt=""
                  referrerPolicy="no-referrer"
                />
              </Show>
            </div>
            <div class="sidebar-account-text">
              <div class="sidebar-account-name">
                {ytSignedIn() ? ytAccountName() || "Account" : "Guest"}
              </div>
              <div class="sidebar-account-sub">
                {ytSignedIn() ? "Account" : "Sign in"}
              </div>
            </div>
          </button>

          <button
            type="button"
            classList={{
              "nav-item": true,
              compact: true,
              active: page() === "settings" || page() === "audio",
            }}
            title="Settings"
            onClick={() => navigate("settings")}
          >
            <SettingsIcon /> <span class="nav-text">Settings</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area + Top Bar + Side Panel + Floating Dock */}
      <div class="astra-workspace">
        <header class="astra-topbar">
          <div class="mobile-app-header">
            <Show
              when={page() === "artist"}
              fallback={<div />}
            >
              <button
                type="button"
                class="mobile-circle-chrome"
                title="Back"
                onClick={goBack}
              >
                <ChevronLeftIcon size={20} />
              </button>
            </Show>
            <div class="mobile-top-right-cluster">
              <Show when={page() === "library"}>
                <button
                  type="button"
                  class="mobile-circle-chrome"
                  title="History"
                  onClick={() => navigate("history")}
                >
                  <HistoryIcon size={18} />
                </button>
              </Show>
              <button
                type="button"
                class="mobile-avatar-btn"
                title="Account & Settings"
                onClick={() => { setSettingsSection(null); navigate("settings"); }}
              >
                <Show when={ytSignedIn() && ytAccountAvatar()} fallback={<span class="mobile-avatar-fallback">F</span>}>
                  <img src={ytAccountAvatar()!} alt="" />
                </Show>
              </button>
            </div>
          </div>
          <div class="topbar-left">
            <div class="history-btns">
              <button
                type="button"
                class="icon-square-btn"
                disabled={navIndex() <= 0}
                onClick={goBack}
                title="Back"
              >
                <ChevronLeftIcon />
              </button>
              <button
                type="button"
                class="icon-square-btn"
                disabled={navIndex() >= navHistory().length - 1}
                onClick={goForward}
                title="Forward"
              >
                <ChevronRightIcon />
              </button>
            </div>
            <div class="topbar-title-group">
              <h1>{pageTitle()}</h1>
            </div>
          </div>

          <div class="topbar-actions">
            <button
              type="button"
              classList={{
                "panel-toggle-btn": true,
                active: sidePanelOpen() && sidePanelTab() === "lyrics",
              }}
              onClick={() => openPanelTab("lyrics")}
            >
              <LyricsIcon size={14} /> Lyrics
            </button>
            <button
              type="button"
              classList={{
                "panel-toggle-btn": true,
                active: sidePanelOpen() && sidePanelTab() === "queue",
              }}
              onClick={() => openPanelTab("queue")}
            >
              <QueueIcon size={14} /> Up Next
            </button>
            <button
              type="button"
              class="panel-toggle-btn shortcuts-help-btn"
              onClick={() => setShortcutsOpen(true)}
              title="Keyboard Shortcuts (Ctrl+/)"
            >
              ?
            </button>
          </div>
        </header>

        <div class="workspace-stage">
          <main
            classList={{
              "main-scroll": true,
              "home-with-glass-panel": isOverlayHomePanel(),
            }}
          >
            {/* HOME VIEW (BitChord Original Editorial Layout) */}
            <Show when={page() === "home"}>
              {(() => {
                const personalizedRecent = () => {
                  if (ytSignedIn()) {
                    const acct = accountFrequentTracks();
                    if (acct.length > 0) return acct.slice(0, 16);
                  } else {
                    const songList = Object.values(listenStats().songs)
                      .sort((a, b) => b.plays - a.plays || b.secs - a.secs)
                      .map((s) => ({
                        videoId: s.videoId,
                        title: s.title,
                        artist: s.artist,
                        duration: null,
                        thumbnailUrl: s.thumbnailUrl,
                      }));
                    const merged = [...historyTracks()];
                    for (const s of songList) {
                      if (!merged.some((m) => m.videoId === s.videoId)) merged.push(s);
                    }
                    if (merged.length > 0) return merged.slice(0, 16);
                  }
                  return homeShelves().flatMap((s) => s.items).slice(0, 16);
                };

                const topArtistName = () => {
                  if (ytSignedIn()) {
                    return (
                      accountFrequentTracks()[0]?.artist ||
                      homeShelves()[0]?.items[0]?.artist ||
                      "My"
                    );
                  }
                  const artists = Object.entries(listenStats().artists);
                  if (artists.length > 0) {
                    artists.sort((a, b) => b[1].plays - a[1].plays || b[1].secs - a[1].secs);
                    return artists[0][0];
                  }
                  return historyTracks()[0]?.artist || "My";
                };

                const featuredPick = () =>
                  homeShelves()[0]?.items[0] ?? personalizedRecent()[0] ?? STARTER_PICKS[0];

                const startStation = async (seedQuery: string) => {
                  try {
                    const hits = await ytSearchSongs(seedQuery);
                    if (hits.length > 0) {
                      setQueue(hits.slice(1));
                      await playTrack(hits[0], { keepQueue: true });
                    }
                  } catch (e) {
                    setStatusError(String(e));
                  }
                };

                const openHomeMood = async (label: string, query: string) => {
                  navigate("search");
                  setSearchQuery(query);
                  setActiveCategoryTitle(label);
                  setSearchLoading(true);
                  try {
                    setSearchResults(await ytSearchSongs(query));
                  } finally {
                    setSearchLoading(false);
                  }
                };

                return (
                  <div class="home-page">
                    <div class="mobile-home-brand-row">
                      <FungChordLogoIcon size={38} />
                      <button
                        type="button"
                        class="replay-year-pill"
                        onClick={() => navigate("library")}
                        title="Your Listening Experience"
                      >
                        REPLAY&apos;26 ▶
                      </button>
                    </div>
                    <Show when={!ytSignedIn()}>
                      <div class="home-signin-banner" onClick={startSignin}>
                        <div class="home-signin-title">Sign in to YouTube Music</div>
                        <button
                          type="button"
                          class="home-signin-google-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            startSignin();
                          }}
                        >
                          <span class="google-g-mark">G</span>
                          <span>Sign in with Google</span>
                        </button>
                      </div>
                    </Show>
                    <div class="mobile-mood-chips">
                      <For each={[["Sleep","sleep calm ambient"],["Relax","relaxing chill acoustic"],["Energize","energize workout hits"],["Romance","romantic love songs"],["Sad","sad indie melancholic"],["Feel good","feel good upbeat hits"],["Focus","focus instrumental lofi"],["Commute","commute drive hits"]] as const}>
                        {(chip) => (
                          <button type="button" class="mobile-mood-chip" onClick={() => void openHomeMood(chip[0], chip[1])}>{chip[0]}</button>
                        )}
                      </For>
                    </div>
                    <div class="home-hero clean">
                      <h2>Home</h2>
                      <button type="button" class="pill-btn" onClick={() => void loadHome()}>
                        <RefreshIcon size={14} /> {homeLoading() ? "Refreshing..." : "Refresh"}
                      </button>
                    </div>

                    {/* Top Picks for You (3:4 BitChord Editorial Cards with Blurred Extended Art) */}
                    <section class="shelf-section">
                      <div class="shelf-header">
                        <h3>Top Picks for You</h3>
                      </div>
                      <div class="top-picks-grid">
                        {/* Card 1: Featured / New Release (1:1 Art dissolving into Blurred Copy) */}
                        <div
                          class="top-pick-card art-pick"
                          onClick={() => void playTrack(featuredPick())}
                        >
                          <Show when={featuredPick().thumbnailUrl}>
                            <img
                              class="top-pick-blur-ext"
                              src={featuredPick().thumbnailUrl!}
                              alt=""
                              referrerPolicy="no-referrer"
                            />
                          </Show>
                          <div class="top-pick-art">
                            <TrackArt
                              url={featuredPick().thumbnailUrl}
                              videoId={featuredPick().videoId}
                              title={featuredPick().title}
                              size={544}
                              loading="eager"
                            />
                          </div>
                          <div class="top-pick-scrim" />
                          <div class="top-pick-content">
                            <span class="top-pick-kicker">
                              {ytSignedIn() ? "For You" : `New from ${featuredPick().artist}`}
                            </span>
                            <div class="top-pick-title">{featuredPick().title}</div>
                            <div class="top-pick-sub">
                              {featuredPick().subtitle || featuredPick().artist}
                            </div>
                          </div>
                        </div>

                        {/* Card 2: Personalized Artist/Personal Station */}
                        <div
                          class="top-pick-card personal-pick"
                          onClick={() => void startStation(topArtistName())}
                        >
                          <FungChordLogoIcon size={20} class="top-pick-wave" />
                          <div class="top-pick-content">
                            <span class="top-pick-kicker">Made for You</span>
                            <div class="top-pick-title">{topArtistName()}&apos;s Station</div>
                            <div class="top-pick-sub">Continuous personalized mix</div>
                          </div>
                        </div>

                        {/* Card 3: Discovery Station */}
                        <div
                          class="top-pick-card discovery-pick"
                          onClick={() => void startStation(`${topArtistName()} indie alternative`)}
                        >
                          <FungChordLogoIcon size={20} class="top-pick-wave" />
                          <div class="top-pick-content">
                            <span class="top-pick-kicker">Made for You</span>
                            <div class="top-pick-title">Discovery Station</div>
                            <div class="top-pick-sub">New tracks tuned to your plays</div>
                          </div>
                        </div>

                        {/* Card 4: Mood for You - Feel Good */}
                        <div
                          class="top-pick-card mood-gold-pick"
                          onClick={() => void openHomeMood("Feel Good", "feel good upbeat hits")}
                        >
                          <FungChordLogoIcon size={20} class="top-pick-wave" />
                          <div class="top-pick-center-art">
                            <MoodSparkleIcon size={118} />
                          </div>
                          <div class="top-pick-content">
                            <span class="top-pick-kicker">Mood for You</span>
                            <div class="top-pick-title">Feel Good</div>
                            <div class="top-pick-sub">Bright, upbeat songs to lift the day.</div>
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* Recents (4x4 Compact Song Matrix matching Guest localStorage or Signed-In Account) */}
                    <Show when={personalizedRecent().length > 0}>
                      <section class="shelf-section">
                        <div class="shelf-header">
                          <h3>Recents</h3>
                        </div>
                        <div class="songs-matrix-grid">
                          <For each={personalizedRecent()}>
                            {(item) => {
                              const isCurrent = () => currentTrack()?.videoId === item.videoId;
                              return (
                                <div
                                  classList={{ "matrix-song-row": true, active: isCurrent() }}
                                  onClick={() => void playTrack(item)}
                                  onContextMenu={(e) => openTrackMenu(item, e)}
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
                                  <button
                                    type="button"
                                    class="matrix-more-btn"
                                    title="Track Options"
                                    onClick={(e) => openTrackMenu(item, e)}
                                  >
                                    ···
                                  </button>
                                </div>
                              );
                            }}
                          </For>
                        </div>
                      </section>
                    </Show>

                    {/* Find Your Mood (5 Big Vibrant Geometric Mood Cards) */}
                    <section class="shelf-section">
                      <div class="shelf-header">
                        <h3>Find Your Mood</h3>
                        <button
                          type="button"
                          class="text-link-btn"
                          onClick={() => navigate("search")}
                        >
                          Show all
                        </button>
                      </div>
                      <div class="find-mood-grid">
                        <div
                          class="mood-square-card mood-energy"
                          onClick={() => void openHomeMood("Energy", "energy workout hits")}
                        >
                          <BitChordLogoIcon size={18} class="mood-wave" />
                          <div class="mood-center-svg">
                            <MoodEnergyIcon size={94} />
                          </div>
                          <span class="mood-square-title">Energy</span>
                        </div>

                        <div
                          class="mood-square-card mood-relax"
                          onClick={() => void openHomeMood("Relax", "relaxing chill acoustic")}
                        >
                          <BitChordLogoIcon size={18} class="mood-wave" />
                          <div class="mood-center-svg">
                            <MoodRelaxIcon size={94} />
                          </div>
                          <span class="mood-square-title">Relax</span>
                        </div>

                        <div
                          class="mood-square-card mood-blue"
                          onClick={() => void openHomeMood("Feeling Blue", "melancholic sad indie")}
                        >
                          <BitChordLogoIcon size={18} class="mood-wave" />
                          <div class="mood-center-svg">
                            <MoodBlueIcon size={94} />
                          </div>
                          <span class="mood-square-title">Feeling Blue</span>
                        </div>

                        <div
                          class="mood-square-card mood-feelgood"
                          onClick={() => void openHomeMood("Feel Good", "feel good upbeat hits")}
                        >
                          <BitChordLogoIcon size={18} class="mood-wave" />
                          <div class="mood-center-svg">
                            <MoodSparkleIcon size={94} />
                          </div>
                          <span class="mood-square-title">Feel Good</span>
                        </div>

                        <div
                          class="mood-square-card mood-focus"
                          onClick={() => void openHomeMood("Focus", "focus instrumental lofi")}
                        >
                          <BitChordLogoIcon size={18} class="mood-wave" />
                          <div class="mood-center-svg">
                            <MoodFocusIcon size={94} />
                          </div>
                          <span class="mood-square-title">Focus</span>
                        </div>
                      </div>
                    </section>

                    {/* Live InnerTube Personalized Home Shelves (Listen again, Song mixes, Music videos, Trending, Mixed for you, etc.) */}
                    <Show when={homeLoading() && homeShelves().length === 0}>
                      <div class="astra-card">
                        <div class="spinner" />
                        <p class="secondary" style={{ "text-align": "center", margin: 0 }}>
                          Loading YouTube Music shelves...
                        </p>
                      </div>
                    </Show>

                    <For each={homeShelves()}>{renderShelfRow}</For>
                  </div>
                );
              })()}
            </Show>

            {/* ARTIST DETAIL PAGE (BitChord Original Editorial Artist View) */}
            <Show when={page() === "artist"}>
              {(() => {
                const art = () => artistData();
                const isSubscribed = () =>
                  Boolean(art()?.browseId) &&
                  subscribedArtists().some((a) => a.browseId === art()!.browseId);
                const latestRelease = () => {
                  const shelves = art()?.shelves ?? [];
                  const singles = shelves.find((s) =>
                    s.title.toLowerCase().includes("single")
                  );
                  const albums = shelves.find((s) =>
                    s.title.toLowerCase().includes("album")
                  );
                  return singles?.items[0] ?? albums?.items[0] ?? null;
                };
                const isSimilarArtistsShelf = (title: string) => {
                  const l = title.toLowerCase();
                  return l.includes("fans might also") || l.includes("similar artist");
                };
                const playArtistTop = (shuffle = false) => {
                  const songs = art()?.topSongs ?? [];
                  if (songs.length === 0) return;
                  const ordered = shuffle
                    ? [...songs].sort(() => Math.random() - 0.5)
                    : songs;
                  setQueue(ordered.slice(1));
                  void playTrack(ordered[0], { keepQueue: ordered.length > 1 });
                };

                const rgb = () => artistDominantRgb() ?? { r: 58, g: 58, b: 64 };
                const backdropPhoto = () => art()?.bannerUrl || art()?.avatarUrl;

                return (
                  <div class="artist-page">
                    {/* Seamless Top-to-Bottom Dynamic Dominant Color + Ultra-Blurred Artist Photo Backdrop */}
                    <div
                      class="artist-ambient-backdrop"
                      style={{
                        background: `linear-gradient(180deg, rgba(${rgb().r}, ${rgb().g}, ${rgb().b}, 0.68) 0%, rgba(${rgb().r}, ${rgb().g}, ${rgb().b}, 0.34) 44%, rgba(${rgb().r}, ${rgb().g}, ${rgb().b}, 0.08) 76%, transparent 100%)`,
                      }}
                    >
                      <Show when={backdropPhoto()}>
                        <img
                          class="artist-hero-blur"
                          src={backdropPhoto()!}
                          alt=""
                          referrerPolicy="no-referrer"
                          onError={(e) => (e.currentTarget.style.display = "none")}
                        />
                      </Show>
                      <div class="artist-backdrop-fade" />
                    </div>

                    {/* Borderless Centered Hero */}
                    <div class="artist-hero">
                      <div class="artist-hero-inner">
                        <div class="artist-hero-avatar">
                          <TrackArt
                            url={art()?.avatarUrl}
                            videoId={art()?.browseId}
                            title={art()?.name ?? "A"}
                            size={400}
                            loading="eager"
                          />
                        </div>
                        <h2 class="artist-hero-name">{art()?.name ?? "Artist"}</h2>

                        <div class="artist-hero-actions">
                          <button
                            type="button"
                            classList={{ "artist-action-orb": true, active: isSubscribed() }}
                            title={isSubscribed() ? "Subscribed Artist" : "Add to Subscriptions"}
                            onClick={() => {
                              const cur = art();
                              if (!cur) return;
                              toggleArtistSubscription({
                                browseId: cur.browseId || `name:${cur.name}`,
                                name: cur.name,
                                avatarUrl: cur.avatarUrl,
                              });
                            }}
                          >
                            <StarIcon size={17} filled={isSubscribed()} />
                          </button>
                          <button
                            type="button"
                            class="artist-play-orb"
                            title="Play Top Songs"
                            onClick={() => playArtistTop(false)}
                          >
                            <PlayIcon size={20} />
                          </button>
                          <button
                            type="button"
                            class="artist-action-orb"
                            title="Shuffle Artist Songs"
                            onClick={() => playArtistTop(true)}
                          >
                            <ShuffleIcon size={17} />
                          </button>
                        </div>
                      </div>
                    </div>

                    <Show when={artistLoading() && (art()?.topSongs.length ?? 0) === 0}>
                      <div class="astra-card">
                        <div class="spinner" />
                        <p class="secondary" style={{ "text-align": "center", margin: 0 }}>
                          Loading artist catalog...
                        </p>
                      </div>
                    </Show>

                    {/* Latest Release + 3x3 Top Songs Hero Row */}
                    <Show when={latestRelease() || (art()?.topSongs.length ?? 0) > 0}>
                      <div class="artist-top-split">
                        <Show when={latestRelease()}>
                          <div class="artist-latest-col">
                            <h3 class="search-sec-title">Latest Release</h3>
                            <div
                              class="latest-release-card"
                              onClick={() => void openSearchItem(latestRelease()!)}
                            >
                              <div class="latest-release-art">
                                <TrackArt
                                  url={latestRelease()!.thumbnailUrl}
                                  videoId={latestRelease()!.videoId}
                                  title={latestRelease()!.title}
                                  size={360}
                                />
                              </div>
                              <div class="latest-release-meta">
                                <span class="row-sub">
                                  {latestRelease()!.subtitle || "Release"}
                                </span>
                                <div class="latest-release-title">
                                  {latestRelease()!.title}
                                </div>
                                <span class="row-sub">{latestRelease()!.artist}</span>
                              </div>
                            </div>
                          </div>
                        </Show>

                        <Show when={(art()?.topSongs.length ?? 0) > 0}>
                          <div class="artist-songs-col">
                            <h3 class="search-sec-title">Top Songs</h3>
                            <div class="artist-songs-matrix">
                              <For each={(art()?.topSongs ?? []).slice(0, 9)}>
                                {(song) => (
                                  <div
                                    classList={{
                                      "matrix-song-row": true,
                                      active:
                                        Boolean(song.videoId) &&
                                        currentTrack()?.videoId === song.videoId,
                                    }}
                                    onClick={() => void openSearchItem(song)}
                                    onContextMenu={(e) => openTrackMenu(song, e)}
                                  >
                                    <TrackArt
                                      class="row-thumb"
                                      url={song.thumbnailUrl}
                                      videoId={song.videoId}
                                      title={song.title}
                                      size={120}
                                    />
                                    <div class="row-text">
                                      <div class="row-title">{song.title}</div>
                                      <div class="row-sub">
                                        {song.subtitle || song.artist}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      class="matrix-more-btn"
                                      title="Track Options"
                                      onClick={(e) => openTrackMenu(song, e)}
                                    >
                                      ···
                                    </button>
                                  </div>
                                )}
                              </For>
                            </div>
                          </div>
                        </Show>
                      </div>
                    </Show>

                    {/* Albums, Singles & EPs, Music Videos, Live Performances, Featured on, Playlists, Similar Artists */}
                    <For each={art()?.shelves ?? []}>
                      {(shelf) => {
                        if (isSimilarArtistsShelf(shelf.title)) {
                          return (
                            <section class="shelf-section">
                              <div class="shelf-header">
                                <h3>Similar Artists</h3>
                              </div>
                              <div class="shelf-row">
                                <For each={shelf.items}>
                                  {(sim) => (
                                    <div
                                      class="artist-circle-card fixed-rail"
                                      onClick={() =>
                                        void openArtistPage(
                                          sim.browseId,
                                          sim.title,
                                          sim.thumbnailUrl
                                        )
                                      }
                                    >
                                      <div class="artist-circle-art">
                                        <TrackArt
                                          url={sim.thumbnailUrl}
                                          videoId={sim.videoId || sim.browseId}
                                          title={sim.title}
                                          size={240}
                                        />
                                      </div>
                                      <div class="artist-circle-name">{sim.title}</div>
                                    </div>
                                  )}
                                </For>
                              </div>
                            </section>
                          );
                        }
                        return renderShelfRow(shelf);
                      }}
                    </For>

                    {/* Subscribers & Monthly Listeners Badges */}
                    <Show when={art()?.subscribers || art()?.monthlyListeners}>
                      <div class="artist-stats-badges">
                        <Show when={art()?.subscribers}>
                          <span class="artist-stat-pill">
                            {art()!.subscribers} subscribers
                          </span>
                        </Show>
                        <Show when={art()?.monthlyListeners}>
                          <span class="artist-stat-pill">
                            {art()!.monthlyListeners}
                          </span>
                        </Show>
                      </div>
                    </Show>
                  </div>
                );
              })()}
            </Show>

            {/* NEW / EXPLORE VIEW (BitChord Original 2-Col MoodGenreSleeve Cards + New Shelves) */}
            <Show when={page() === "explore"}>
              {(() => {
                const moodSleeves = [
                  { title: "Chill", color: "#8BAEFF", query: "chill lofi hits", idx: 0 },
                  { title: "Commute", color: "#D9A400", query: "commute road trip hits", idx: 1 },
                  { title: "Energize", color: "#C8B86A", query: "energize pump up pop", idx: 2 },
                  { title: "Feel good", color: "#7BD98E", query: "feel good sunshine indie", idx: 3 },
                  { title: "Focus", color: "#8E8E93", query: "focus instrumental study", idx: 4 },
                  { title: "Gaming", color: "#54575C", query: "gaming soundtrack hits", idx: 5 },
                  { title: "Party", color: "#9B6BFF", query: "party dance club", idx: 6 },
                  { title: "Romance", color: "#B80F0A", query: "romantic love songs", idx: 7 },
                  { title: "Sad", color: "#6C6F75", query: "sad melancholic acoustic", idx: 8 },
                  { title: "Sleep", color: "#5835B0", query: "sleep peaceful ambient", idx: 9 },
                ];
                const poolThumbs = () => {
                  const list = [
                    ...exploreShelves().flatMap((s) => s.items),
                    ...homeShelves().flatMap((s) => s.items),
                    ...STARTER_PICKS,
                  ]
                    .map((i) => i.thumbnailUrl)
                    .filter((u): u is string => Boolean(u));
                  return list;
                };
                return (
                  <div class="explore-page-wrap">
                    <div class="explore-title-bar">
                      <h2 class="display-page-title">Explore</h2>
                      <button type="button" class="pill-btn subtle" onClick={() => void loadExplore()}>
                        <RefreshIcon size={14} /> {exploreLoading() ? "Loading..." : "Refresh"}
                      </button>
                    </div>

                    <div class="explore-mood-grid">
                      <For each={moodSleeves}>
                        {(m) => {
                          const thumb = () => {
                            const thumbs = poolThumbs();
                            return thumbs.length > 0 ? thumbs[m.idx % thumbs.length] : null;
                          };
                          return (
                            <button
                              type="button"
                              class="mood-sleeve-card"
                              style={{ "--sleeve-color": m.color }}
                              onClick={async () => {
                                navigate("search");
                                setSearchQuery(m.query);
                                setActiveCategoryTitle(m.title);
                                setSearchLoading(true);
                                try {
                                  setSearchResults(await ytSearchSongs(m.query));
                                } finally {
                                  setSearchLoading(false);
                                }
                              }}
                            >
                              <div class="mood-sleeve-stripe" />
                              <div class="mood-sleeve-art-pane">
                                <Show when={thumb()}>
                                  <img
                                    src={thumb()!}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                    onError={(e) => (e.currentTarget.style.display = "none")}
                                  />
                                </Show>
                                <div class="mood-sleeve-duotone" />
                              </div>
                              <div class="mood-sleeve-shade" />
                              <span class="mood-sleeve-title">{m.title}</span>
                            </button>
                          );
                        }}
                      </For>
                    </div>

                    <Show when={exploreShelves().length > 0}>
                      <div class="explore-shelves-tail">
                        <For each={exploreShelves()}>{renderShelfRow}</For>
                      </div>
                    </Show>
                  </div>
                );
              })()}
            </Show>

            {/* RADIO VIEW */}
            <Show when={page() === "radio"}>
              <div class="home-hero">
                <div>
                  <h2>Radio</h2>
                  <p>Endless YouTube Music stations &amp; continuous mix queues.</p>
                </div>
                <button
                  type="button"
                  class="pill-btn primary"
                  onClick={() => void playTrack(currentTrack() ?? STARTER_PICKS[0])}
                >
                  Start Station
                </button>
              </div>
              {renderShelfRow({
                title: "Featured Stations",
                items: homeShelves()[0]?.items ?? STARTER_PICKS,
              })}
            </Show>

            {/* LIBRARY VIEW (BitChord Original Style) */}
            <Show when={page() === "library"}>
              {(() => {
                const stats = () => listenStats();
                const topArtist = () => {
                  const entries = Object.entries(stats().artists);
                  if (entries.length === 0) return null;
                  entries.sort((a, b) => b[1].plays - a[1].plays || b[1].secs - a[1].secs);
                  return { name: entries[0][0], ...entries[0][1] };
                };
                const topSong = () => {
                  const entries = Object.values(stats().songs);
                  if (entries.length === 0) return null;
                  entries.sort((a, b) => b.plays - a.plays || b.secs - a.secs);
                  return entries[0];
                };
                const recentOrSecondArtist = () => {
                  const entries = Object.entries(stats().artists);
                  if (entries.length > 1) {
                    entries.sort((a, b) => b[1].secs - a[1].secs);
                    return { name: entries[1][0], ...entries[1][1] };
                  }
                  return topArtist();
                };
                const cycleSort = () =>
                  setLibrarySort((s) =>
                    s === "default" ? "az" : s === "az" ? "plays" : "default"
                  );
                const selectedPl = () =>
                  playlists().find((p) => p.id === selectedPlaylistId()) ?? null;

                const filteredPlaylists = () => {
                  const q = libraryFilter().trim().toLowerCase();
                  let list = playlists().filter(
                    (p) =>
                      !q ||
                      p.name.toLowerCase().includes(q) ||
                      p.subtitle.toLowerCase().includes(q)
                  );
                  if (librarySort() === "az") {
                    list = [...list].sort((a, b) => a.name.localeCompare(b.name));
                  } else if (librarySort() === "plays") {
                    list = [...list].sort((a, b) => b.tracks.length - a.tracks.length);
                  }
                  return list;
                };

                const filteredHistory = () => {
                  const q = libraryFilter().trim().toLowerCase();
                  let list = historyTracks().filter(
                    (t) =>
                      !q ||
                      t.title.toLowerCase().includes(q) ||
                      t.artist.toLowerCase().includes(q)
                  );
                  if (librarySort() === "az") {
                    list = [...list].sort((a, b) => a.title.localeCompare(b.title));
                  } else if (librarySort() === "plays") {
                    const s = stats().songs;
                    list = [...list].sort(
                      (a, b) => (s[b.videoId]?.plays ?? 0) - (s[a.videoId]?.plays ?? 0)
                    );
                  }
                  return list;
                };

                return (
                  <div class="library-page">
                    <h2 class="display-page-title mobile-library-top-title">Library</h2>
                    {/* Header Row: Library + Pill Tabs + Search + Sort */}
                    <div class="library-header-row">
                      <div class="library-header-left">
                        <h2 class="library-heading">Library</h2>
                        <div class="library-tabs" role="tablist">
                          {(
                            [
                              ["playlists", "Playlists"],
                              ["albums", "Albums"],
                              ["artists", "Artists"],
                              ["subscriptions", "Subscriptions"],
                            ] as [LibraryTab, string][]
                          ).map(([id, label]) => (
                            <button
                              type="button"
                              classList={{ active: libraryTab() === id }}
                              onClick={() => {
                                setSelectedPlaylistId(null);
                                setLibraryTab(id);
                              }}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div class="library-header-right">
                        <div class="library-search-pill">
                          <SearchIcon size={14} />
                          <input
                            type="text"
                            value={libraryFilter()}
                            onInput={(e) => setLibraryFilter(e.currentTarget.value)}
                            placeholder="Search..."
                          />
                        </div>
                        <button type="button" class="library-sort-pill" onClick={cycleSort}>
                          Sort:{" "}
                          {librarySort() === "default"
                            ? "Default"
                            : librarySort() === "az"
                              ? "A-Z"
                              : "Most Played"}
                        </button>
                      </div>
                    </div>

                    {/* 4 Listening Stats Bento Cards (BitChord Replay Style) */}
                    <div class="stats-bento-grid">
                      <div class="stat-bento-card tone-teal">
                        <div class="stat-card-top">
                          <span class="stat-label">YOUR LISTENING EXPERIENCE</span>
                          <FungChordLogoIcon size={18} class="stat-brand-mark" />
                        </div>
                        <div class="stat-value">
                          {Math.max(0, Math.round(stats().totalSecs / 60)).toLocaleString()}
                        </div>
                        <div class="stat-metric-cap">MINUTES LISTENED</div>
                        <div class="stat-sub">
                          <span class="stat-tag">FUNGCHORD LISTENER</span>
                          <span>{stats().totalPlays} plays · All time</span>
                        </div>
                      </div>

                      <div class="stat-bento-card tone-taupe">
                        <div class="stat-card-top">
                          <span class="stat-label">YOUR LISTENING EXPERIENCE</span>
                          <FungChordLogoIcon size={18} class="stat-brand-mark" />
                        </div>
                        <div class="stat-value">
                          {topArtist()?.name ?? "No plays yet"}
                        </div>
                        <div class="stat-metric-cap">TOP ARTIST</div>
                        <div class="stat-sub">
                          <span class="stat-tag">FUNGCHORD LISTENER</span>
                          <span>
                            {topArtist()
                              ? `${Math.round(topArtist()!.secs / 60)} mins · ${topArtist()!.plays} plays`
                              : "Start listening to track"}
                          </span>
                        </div>
                      </div>

                      <div class="stat-bento-card tone-ocean">
                        <div class="stat-card-top">
                          <span class="stat-label">YOUR LISTENING EXPERIENCE</span>
                          <FungChordLogoIcon size={18} class="stat-brand-mark" />
                        </div>
                        <div class="stat-value">
                          {topSong()?.title ?? "No plays yet"}
                        </div>
                        <div class="stat-metric-cap">TOP SONG</div>
                        <div class="stat-sub">
                          <span class="stat-tag">FUNGCHORD LISTENER</span>
                          <span>
                            {topSong()
                              ? `${topSong()!.artist} · ${topSong()!.plays} play${topSong()!.plays === 1 ? "" : "s"}`
                              : "Plays appear here"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* BitChord Original Library Device Links List */}
                    <div class="library-links-list">
                      <button
                        type="button"
                        class="library-link-row"
                        onClick={() => navigate("downloads")}
                      >
                        <DownloadIcon size={20} />
                        <span>Downloads</span>
                        <ChevronRightIcon size={18} />
                      </button>
                      <button
                        type="button"
                        class="library-link-row"
                        onClick={() => navigate("local")}
                      >
                        <LocalShelfIcon size={20} />
                        <span>Local music</span>
                        <ChevronRightIcon size={18} />
                      </button>
                      <button
                        type="button"
                        class="library-link-row"
                        onClick={() => setImportPlaylistOpen(true)}
                      >
                        <SpotifyIcon size={20} />
                        <span>Spotify</span>
                        <ChevronRightIcon size={18} />
                      </button>
                    </div>

                    {/* Selected Playlist Detail */}
                    <Show when={libraryTab() === "playlists" && selectedPl()}>
                      <div class="astra-card">
                        <div class="shelf-header">
                          <div>
                            <h3 style={{ margin: 0 }}>{selectedPl()!.name}</h3>
                            <p class="secondary" style={{ margin: "2px 0 0", "font-size": "12.5px" }}>
                              {selectedPl()!.tracks.length} tracks · {selectedPl()!.subtitle}
                            </p>
                          </div>
                          <div class="chip-row">
                            <Show when={currentTrack()}>
                              <button
                                type="button"
                                class="pill-btn"
                                onClick={() =>
                                  addTrackToPlaylist(selectedPl()!.id, currentTrack()!)
                                }
                              >
                                + Add Now Playing
                              </button>
                            </Show>
                            <button
                              type="button"
                              class="pill-btn primary"
                              disabled={selectedPl()!.tracks.length === 0}
                              onClick={() => {
                                const tracks = selectedPl()!.tracks;
                                if (tracks.length === 0) return;
                                setQueue(tracks.slice(1));
                                void playTrack(tracks[0], { keepQueue: tracks.length > 1 });
                              }}
                            >
                              Play All
                            </button>
                            <button
                              type="button"
                              class="pill-btn"
                              onClick={() => setSelectedPlaylistId(null)}
                            >
                              Back
                            </button>
                          </div>
                        </div>

                        <Show
                          when={selectedPl()!.tracks.length > 0}
                          fallback={
                            <p class="secondary">
                              Playlist is empty. Play any song and click &quot;+ Add Now Playing&quot;.
                            </p>
                          }
                        >
                          <div class="track-list" style={{ "margin-top": "10px" }}>
                            <For each={selectedPl()!.tracks}>
                              {(track) => (
                                <div
                                  class="track-row"
                                  onClick={() => void playTrack(track)}
                                  onContextMenu={(e) => openTrackMenu(track, e)}
                                >
                                  <TrackArt
                                    class="row-thumb"
                                    url={track.thumbnailUrl}
                                    videoId={track.videoId}
                                    title={track.title}
                                    size={120}
                                  />
                                  <div class="row-text">
                                    <div class="row-title">{track.title}</div>
                                    <div class="row-sub">{track.artist}</div>
                                  </div>
                                  <span class="row-duration">{track.duration ?? ""}</span>
                                  <button
                                    type="button"
                                    class="row-icon-btn"
                                    title="Track Options"
                                    onClick={(e) => openTrackMenu(track, e)}
                                  >
                                    <MoreDotsIcon size={14} />
                                  </button>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>
                    </Show>

                    {/* Selected Spotify Playlist Detail */}
                    <Show when={libraryTab() === "playlists" && selectedSpotifyPlaylist()}>
                      {(spPl) => (
                        <div class="astra-card">
                          <div class="shelf-header">
                            <div style={{ display: "flex", "align-items": "center", gap: "12px" }}>
                              <SpotifyIcon size={24} />
                              <div>
                                <h3 style={{ margin: 0 }}>{spPl().name}</h3>
                                <p class="secondary" style={{ margin: "2px 0 0", "font-size": "12.5px" }}>
                                  {spotifyPlaylistLoading()
                                    ? "Loading Spotify tracks..."
                                    : `${selectedSpotifyTracks().length} tracks · Spotify Library`}
                                </p>
                              </div>
                            </div>
                            <div class="chip-row">
                              <button
                                type="button"
                                class="pill-btn primary"
                                disabled={selectedSpotifyTracks().length === 0 || resolvingTrack()}
                                onClick={() => {
                                  const first = selectedSpotifyTracks()[0];
                                  if (first) void playSpotifyTrack(first);
                                }}
                              >
                                Play First
                              </button>
                              <button
                                type="button"
                                class="pill-btn"
                                onClick={() => setSelectedSpotifyPlaylist(null)}
                              >
                                Back
                              </button>
                            </div>
                          </div>

                          <Show when={spotifyPlaylistLoading()}>
                            <p class="secondary" style={{ "margin-top": "10px" }}>
                              Fetching tracks from Spotify...
                            </p>
                          </Show>

                          <Show when={!spotifyPlaylistLoading() && selectedSpotifyTracks().length > 0}>
                            <div class="track-list" style={{ "margin-top": "10px" }}>
                              <For each={selectedSpotifyTracks()}>
                                {(track) => (
                                  <div class="track-row" onClick={() => void playSpotifyTrack(track)}>
                                    <TrackArt
                                      class="row-thumb"
                                      url={track.imageUrl}
                                      videoId={track.id}
                                      title={track.title}
                                      size={120}
                                    />
                                    <div class="row-text">
                                      <div class="row-title">{track.title}</div>
                                      <div class="row-sub">
                                        {track.artist}
                                        {track.album ? ` · ${track.album}` : ""}
                                      </div>
                                    </div>
                                    <span class="row-duration">
                                      {track.durationMs > 0 ? formatMs(track.durationMs) : ""}
                                    </span>
                                  </div>
                                )}
                              </For>
                            </div>
                          </Show>
                        </div>
                      )}
                    </Show>

                    {/* Playlists Tab Grid */}
                    <Show when={libraryTab() === "playlists" && !selectedPl() && !selectedSpotifyPlaylist()}>
                      <div class="library-cards-grid">
                        <div
                          class="library-square-card"
                          onClick={() => setNewPlaylistOpen(true)}
                        >
                          <div class="library-action-box">
                            <PlusIcon size={34} />
                          </div>
                          <div class="track-card-title">New playlist</div>
                          <div class="track-card-sub">
                            {ytSignedIn() ? "Saved to library" : "Saved locally"}
                          </div>
                        </div>

                        <div
                          class="library-square-card"
                          onClick={() => setImportPlaylistOpen(true)}
                        >
                          <div class="library-action-box">
                            <SpotifyIcon size={40} />
                          </div>
                          <div class="track-card-title">Import Spotify</div>
                          <div class="track-card-sub">From a playlist link</div>
                        </div>

                        <For each={filteredPlaylists()}>
                          {(pl) => (
                            <div
                              class="library-square-card"
                              onClick={() => {
                                setSelectedSpotifyPlaylist(null);
                                setSelectedPlaylistId(pl.id);
                              }}
                            >
                              <div class="library-action-box has-art">
                                <TrackArt
                                  url={pl.tracks[0]?.thumbnailUrl}
                                  videoId={pl.tracks[0]?.videoId}
                                  title={pl.name}
                                  size={360}
                                />
                              </div>
                              <div class="track-card-title">{pl.name}</div>
                              <div class="track-card-sub">
                                {pl.tracks.length} tracks · {pl.subtitle}
                              </div>
                            </div>
                          )}
                        </For>

                        <For each={spotifyPlaylists()}>
                          {(sp) => (
                            <div
                              class="library-square-card"
                              onClick={() => void openSpotifyPlaylist(sp)}
                            >
                              <div class="library-action-box has-art">
                                <TrackArt
                                  url={sp.imageUrl}
                                  videoId={sp.id}
                                  title={sp.name}
                                  size={360}
                                />
                              </div>
                              <div class="track-card-title">{sp.name}</div>
                              <div class="track-card-sub">
                                {sp.owner ? `Spotify · ${sp.owner}` : "Spotify Library"}
                              </div>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>

                    {/* Albums Tab */}
                    <Show when={libraryTab() === "albums"}>
                      <div class="library-cards-grid">
                        <For each={filteredHistory()}>
                          {(track) => (
                            <div
                              class="library-square-card"
                              onClick={() => void playTrack(track)}
                              onContextMenu={(e) => openTrackMenu(track, e)}
                            >
                              <div class="library-action-box has-art">
                                <TrackArt
                                  url={track.thumbnailUrl}
                                  videoId={track.videoId}
                                  title={track.title}
                                  size={360}
                                />
                              </div>
                              <div class="track-card-title">{track.title}</div>
                              <div class="track-card-sub">{track.artist}</div>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>

                    {/* Artists Tab */}
                    <Show when={libraryTab() === "artists"}>
                      <div class="track-list">
                        <For
                          each={Object.entries(stats().artists).filter(
                            ([name]) =>
                              !libraryFilter().trim() ||
                              name.toLowerCase().includes(libraryFilter().trim().toLowerCase())
                          )}
                        >
                          {([name, info]) => (
                            <div
                              class="track-row"
                              onClick={() => {
                                setSearchQuery(name);
                                navigate("search");
                                void runSearch();
                              }}
                            >
                              <div class="row-text">
                                <div class="row-title">{name}</div>
                                <div class="row-sub">
                                  {info.plays} plays · {Math.round(info.secs / 60)} mins listened
                                </div>
                              </div>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>

                    {/* Subscriptions Tab */}
                    <Show when={libraryTab() === "subscriptions"}>
                      <Show
                        when={subscribedArtists().length > 0}
                        fallback={
                          <div class="astra-card">
                            <h3>Subscriptions</h3>
                            <p class="secondary" style={{ margin: 0 }}>
                              Open any artist page and click the star icon to follow artists here.
                            </p>
                          </div>
                        }
                      >
                        <div class="artist-circle-grid">
                          <For each={subscribedArtists()}>
                            {(sub) => (
                              <div
                                class="artist-circle-card"
                                onClick={() =>
                                  void openArtistPage(sub.browseId, sub.name, sub.avatarUrl)
                                }
                              >
                                <div class="artist-circle-art">
                                  <TrackArt
                                    url={sub.avatarUrl}
                                    videoId={sub.browseId}
                                    title={sub.name}
                                    size={240}
                                  />
                                </div>
                                <div class="artist-circle-name">{sub.name}</div>
                                <div class="artist-circle-sub">Artist</div>
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    </Show>

                    {/* Google Sign-In CTA Footer matching BitChord Original */}
                    <Show when={!ytSignedIn()}>
                      <div class="library-signin-cta">
                        <p>
                          Sign in to your Google account to see your liked songs, playlists, and YouTube Music history.
                        </p>
                        <Show
                          when={ytSigninAwaiting()}
                          fallback={
                            <button
                              type="button"
                              class="library-signin-btn"
                              onClick={startSignin}
                            >
                              Sign in
                            </button>
                          }
                        >
                          <Show when={!ytDeviceCode()}>
                            <button
                              type="button"
                              class="library-signin-btn"
                              onClick={finishSignin}
                            >
                              Complete Sign-in
                            </button>
                          </Show>
                        </Show>
                        {deviceSigninPanel()}
                      </div>
                    </Show>
                  </div>
                );
              })()}
            </Show>

            {/* DOWNLOADS VIEW */}
            <Show when={page() === "downloads"}>
              <div class="astra-card">
                <div class="shelf-header" style={{ "margin-bottom": "8px" }}>
                  <h3>Downloads</h3>
                  <div class="chip-row">
                    <Show when={currentTrack() && currentTrack()!.videoId && !currentTrack()!.videoId.startsWith("local:")}>
                      <button
                        type="button"
                        class="pill-btn primary"
                        disabled={downloadingVideoId() !== null}
                        onClick={() => void handleDownloadTrack(currentTrack()!)}
                      >
                        {downloadingVideoId() ? "Downloading..." : `Download "${currentTrack()!.title}"`}
                      </button>
                    </Show>
                    <button
                      type="button"
                      class="pill-btn"
                      onClick={() => void handleOpenDownloadsExplorer()}
                    >
                      Open in File Explorer
                    </button>
                    <button
                      type="button"
                      class="pill-btn"
                      onClick={() => {
                        setSettingsSection("Downloads");
                        navigate("settings");
                      }}
                    >
                      Configure Folder
                    </button>
                  </div>
                </div>
                <p class="secondary" style={{ "font-size": "12.5px" }}>
                  Folder: <strong>{downloadsDir() || "Loading..."}</strong>
                </p>
                <Show when={downloadsMsg()}>
                  <div class="addon-test-status" style={{ "margin-top": "10px" }}>
                    {downloadsMsg()}
                  </div>
                </Show>
              </div>

              <div class="astra-card" style={{ "margin-top": "16px" }}>
                <div class="shelf-header">
                  <h3>Saved Music ({downloadedFiles().length})</h3>
                  <button
                    type="button"
                    class="pill-btn"
                    onClick={() => void refreshDownloadsList()}
                  >
                    Refresh
                  </button>
                </div>
                <Show
                  when={downloadedFiles().length > 0}
                  fallback={
                    <p class="secondary">
                      No downloaded audio files found in this folder yet. Play a song and click the Download button on the player bar to save it offline.
                    </p>
                  }
                >
                  <div class="settings-group-card" style={{ "margin-top": "10px" }}>
                    <For each={downloadedFiles()}>
                      {(file) => (
                        <div class="settings-row" onClick={() => void playDownloadedTrack(file)}>
                          <span class="settings-row-icon"><DownloadIcon size={16} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">{file.fileName}</div>
                            <div class="settings-row-sub">
                              {file.ext.toUpperCase()} · {(file.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                            </div>
                          </div>
                          <div class="chip-row" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              class="pill-btn"
                              onClick={() => void handleOpenDownloadsExplorer(file.filePath, true)}
                            >
                              Show in Explorer
                            </button>
                            <button
                              type="button"
                              class="source-icon-btn danger"
                              title="Delete file"
                              onClick={async () => {
                                await downloadsDeleteFile(file.filePath);
                                await refreshDownloadsList();
                              }}
                            >
                              <TrashIcon size={14} />
                            </button>
                          </div>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            </Show>

            {/* SEARCH VIEW (BitChord Original Centered Pill + Adaptive Frequently Played + Moods & Genres) */}
            <Show when={page() === "search"}>
              {(() => {
                const frequentTracks = () => {
                  if (ytSignedIn()) {
                    const acct = accountFrequentTracks();
                    if (acct.length > 0) return acct.slice(0, 14);
                    return homeShelves().flatMap((s) => s.items).slice(0, 14);
                  }
                  const songMap = Object.values(listenStats().songs);
                  if (songMap.length > 0) {
                    return [...songMap]
                      .sort((a, b) => b.plays - a.plays || b.secs - a.secs)
                      .slice(0, 14)
                      .map((s) => ({
                        videoId: s.videoId,
                        title: s.title,
                        artist: s.artist,
                        duration: null,
                        thumbnailUrl: s.thumbnailUrl,
                      }));
                  }
                  return historyTracks().slice(0, 14);
                };

                const artworkPool = () => {
                  const freq = frequentTracks();
                  const fallback = homeShelves().flatMap((s) => s.items);
                  const merged = [...freq, ...fallback];
                  const seen = new Set<string>();
                  return merged.filter((t) => {
                    if (seen.has(t.videoId)) return false;
                    seen.add(t.videoId);
                    return true;
                  });
                };

                const rankAndDecorateSections = () => {
                  const freq = frequentTracks();
                  const keywords = freq
                    .map((t) => `${t.title} ${t.artist}`.toLowerCase())
                    .join(" ");
                  const pool = artworkPool();
                  let artCursor = 0;

                  return moodSections().map((sec) => {
                    const scored = sec.items.map((tile, origIdx) => {
                      const tokens = tile.title
                        .toLowerCase()
                        .split(/[^a-z0-9]+/)
                        .filter((w) => w.length >= 3);
                      let score = 0;
                      for (const tk of tokens) {
                        if (keywords.includes(tk)) score += 10;
                      }
                      const matchedTrack =
                        freq.find((t) =>
                          tokens.some(
                            (tk) =>
                              t.title.toLowerCase().includes(tk) ||
                              t.artist.toLowerCase().includes(tk)
                          )
                        ) ??
                        (pool.length > 0 ? pool[artCursor++ % pool.length] : undefined);
                      return { tile, origIdx, score, matchedTrack };
                    });
                    scored.sort((a, b) => b.score - a.score || a.origIdx - b.origIdx);
                    return {
                      title: sec.title,
                      items: scored,
                    };
                  });
                };

                const showResultsList = () =>
                  searchResults().length > 0 || activeCategoryTitle() !== null || searchLoading();

                const isAllMixedMode = () =>
                  searchFilter() === "all" && !activeCategoryTitle();

                const partitionedResults = () => {
                  const all = searchResults();
                  const topResult = all[0] ?? null;
                  const rest = topResult ? all.slice(1) : [];

                  const artists = all.filter((i) => i.kind === "artist");
                  const albums = all.filter((i) => i.kind === "album");
                  const playlistsRes = all.filter((i) => i.kind === "playlist");
                  const videos = all.filter((i) => i.kind === "video");
                  const songs = rest.filter(
                    (i) => i.kind === "song" || (!i.kind && Boolean(i.videoId))
                  );
                  const heroSongs = (songs.length > 0 ? songs : rest.filter((i) => Boolean(i.videoId))).slice(0, 4);

                  return {
                    topResult,
                    heroSongs,
                    artists: artists.filter((a) => a !== topResult),
                    albums: albums.filter((a) => a !== topResult),
                    playlistsRes: playlistsRes.filter((p) => p !== topResult),
                    videos: videos.filter((v) => v !== topResult),
                  };
                };

                const matchingQueryHistory = () => {
                  const q = searchQuery().trim().toLowerCase();
                  if (!q) return searchQueryHistory().slice(0, 8);
                  return searchQueryHistory()
                    .filter((h) => h.toLowerCase().includes(q))
                    .slice(0, 5);
                };

                const showSuggestionPopover = () => {
                  if (!searchFocused()) return false;
                  const q = searchQuery().trim();
                  if (!q) return matchingQueryHistory().length > 0;
                  return (
                    matchingQueryHistory().length > 0 ||
                    liveSuggestions().queries.length > 0 ||
                    liveSuggestions().items.length > 0 ||
                    suggestionsLoading()
                  );
                };

                return (
                  <div class="search-browse-page">
                    <form
                      class="search-pill-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void runSearch();
                      }}
                    >
                      <div class="search-input-anchor">
                        <div class="search-pill-box">
                          <SearchIcon size={16} />
                          <input
                            type="text"
                            value={searchQuery()}
                            onFocus={() => setSearchFocused(true)}
                            onBlur={() => setSearchFocused(false)}
                            onInput={(e) => handleSearchInput(e.currentTarget.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setSearchFocused(false);
                              }
                            }}
                            placeholder="Artists, Songs, Lyrics, and More"
                          />
                          <Show when={searchQuery().trim() || showResultsList()}>
                            <button
                              type="button"
                              class="search-clear-btn"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                handleSearchInput("");
                                setSearchResults([]);
                                setActiveCategoryTitle(null);
                                setSearchFilter("all");
                              }}
                            >
                              Clear
                            </button>
                          </Show>
                        </div>

                        <Show when={showSuggestionPopover()}>
                          <div class="search-suggestions-popover">
                            {/* Matching / Empty Recent Search History */}
                            <Show when={matchingQueryHistory().length > 0}>
                              <div class="sug-section-head">
                                <span>Recent searches</span>
                                <Show when={!searchQuery().trim()}>
                                  <button
                                    type="button"
                                    class="sug-clear-all"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                      setSearchQueryHistory([]);
                                      localStorage.removeItem("bitchord_search_queries");
                                    }}
                                  >
                                    Clear all
                                  </button>
                                </Show>
                              </div>
                              <For each={matchingQueryHistory()}>
                                {(histQ) => (
                                  <div
                                    class="sug-row"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                      setSearchQuery(histQ);
                                      void runSearch();
                                    }}
                                  >
                                    <HistoryIcon size={14} />
                                    <span class="sug-query-text">{histQ}</span>
                                    <button
                                      type="button"
                                      class="sug-remove-btn"
                                      title="Remove from search history"
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        removeSearchQueryHistory(histQ);
                                      }}
                                    >
                                      ×
                                    </button>
                                  </div>
                                )}
                              </For>
                            </Show>

                            {/* Live Text Autocomplete Suggestions */}
                            <Show when={searchQuery().trim() && liveSuggestions().queries.length > 0}>
                              <div class="sug-section-head">
                                <span>Suggestions</span>
                              </div>
                              <For each={liveSuggestions().queries}>
                                {(sugQ) => (
                                  <div
                                    class="sug-row"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                      setSearchQuery(sugQ);
                                      void runSearch();
                                    }}
                                  >
                                    <SearchIcon size={14} />
                                    <span class="sug-query-text">{sugQ}</span>
                                  </div>
                                )}
                              </For>
                            </Show>

                            {/* Direct Entities (Songs, Artists, Albums, Playlists, Videos) */}
                            <Show when={searchQuery().trim() && liveSuggestions().items.length > 0}>
                              <div class="sug-section-head">
                                <span>Jump directly to</span>
                              </div>
                              <For each={liveSuggestions().items}>
                                {(item) => (
                                  <div
                                    class="sug-entity-row"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => void openSearchItem(item)}
                                  >
                                    <TrackArt
                                      class={
                                        item.kind === "artist"
                                          ? "row-thumb sug-artist-thumb"
                                          : "row-thumb"
                                      }
                                      url={item.thumbnailUrl}
                                      videoId={item.videoId}
                                      title={item.title}
                                      size={120}
                                    />
                                    <div class="row-text">
                                      <div class="row-title">{item.title}</div>
                                      <div class="row-sub">
                                        {item.subtitle || item.artist}
                                      </div>
                                    </div>
                                    <Show when={item.kind}>
                                      <span class="kind-pill">{item.kind}</span>
                                    </Show>
                                  </div>
                                )}
                              </For>
                            </Show>

                            <Show
                              when={
                                suggestionsLoading() &&
                                liveSuggestions().queries.length === 0 &&
                                liveSuggestions().items.length === 0
                              }
                            >
                              <div class="sug-loading">Finding suggestions...</div>
                            </Show>
                          </div>
                        </Show>
                      </div>

                      <Show when={showResultsList() && !activeCategoryTitle()}>
                        <div class="search-filter-bar" role="tablist">
                          {(
                            [
                              ["all", "All"],
                              ["songs", "Songs"],
                              ["videos", "Videos"],
                              ["albums", "Albums"],
                              ["artists", "Artists"],
                              ["playlists", "Playlists"],
                            ] as [SearchFilter, string][]
                          ).map(([f, label]) => (
                            <button
                              type="button"
                              classList={{
                                "filter-pill": true,
                                active: searchFilter() === f,
                              }}
                              onClick={() => {
                                setSearchFilter(f);
                                if (searchQuery().trim()) {
                                  void runSearch(f);
                                }
                              }}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </Show>
                    </form>

                    <Show when={showResultsList()}>
                      <Show when={activeCategoryTitle()}>
                        <div class="shelf-header" style={{ "margin-bottom": "14px" }}>
                          <h3>{activeCategoryTitle()!}</h3>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => {
                              setSearchResults([]);
                              setActiveCategoryTitle(null);
                              setSearchQuery("");
                            }}
                          >
                            Browse Moods &amp; Genres
                          </button>
                        </div>
                      </Show>

                      <Show when={searchLoading()}>
                        <div class="astra-card">
                          <div class="spinner" />
                          <p class="secondary" style={{ "text-align": "center", margin: 0 }}>
                            Searching...
                          </p>
                        </div>
                      </Show>

                      {/* Varied Editorial Layout for "All" Search Results */}
                      <Show when={!searchLoading() && isAllMixedMode() && searchResults().length > 0}>
                        {(() => {
                          const p = partitionedResults();
                          return (
                            <div class="search-all-sections">
                              {/* Hero 2-Column Row: Top Result Card + Top 4 Songs */}
                              <div class="search-hero-grid">
                                <Show when={p.topResult}>
                                  <div class="search-col">
                                    <h3 class="search-sec-title">Top result</h3>
                                    <div
                                      class="top-result-card"
                                      onClick={() => void openSearchItem(p.topResult!)}
                                    >
                                      <div
                                        classList={{
                                          "top-result-art": true,
                                          round: p.topResult!.kind === "artist",
                                        }}
                                      >
                                        <TrackArt
                                          url={p.topResult!.thumbnailUrl}
                                          videoId={p.topResult!.videoId}
                                          title={p.topResult!.title}
                                          size={240}
                                          loading="eager"
                                        />
                                      </div>
                                      <div class="top-result-meta">
                                        <div class="top-result-title">{p.topResult!.title}</div>
                                        <div class="top-result-sub">
                                          {p.topResult!.subtitle || p.topResult!.artist}
                                        </div>
                                      </div>
                                      <div class="top-result-actions">
                                        <Show when={Boolean(p.topResult!.videoId)}>
                                          <button
                                            type="button"
                                            class="row-icon-btn"
                                            title="Track Options"
                                            onClick={(e) => openTrackMenu(p.topResult!, e)}
                                          >
                                            <MoreDotsIcon size={14} />
                                          </button>
                                        </Show>
                                        <button
                                          type="button"
                                          class="top-result-play-orb"
                                          title="Open / Play"
                                        >
                                          <PlayIcon size={18} />
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                </Show>

                                <Show when={p.heroSongs.length > 0}>
                                  <div class="search-col">
                                    <h3 class="search-sec-title">Songs</h3>
                                    <div class="track-list">
                                      <For each={p.heroSongs}>
                                        {(track) => (
                                          <div
                                            classList={{
                                              "track-row": true,
                                              active:
                                                Boolean(track.videoId) &&
                                                currentTrack()?.videoId === track.videoId,
                                            }}
                                            onClick={() => void openSearchItem(track)}
                                            onContextMenu={(e) => openTrackMenu(track, e)}
                                          >
                                            <TrackArt
                                              class="row-thumb"
                                              url={track.thumbnailUrl}
                                              videoId={track.videoId}
                                              title={track.title}
                                              size={120}
                                            />
                                            <div class="row-text">
                                              <div class="row-title">{track.title}</div>
                                              <div class="row-sub">{track.artist}</div>
                                            </div>
                                            <span class="row-duration">{track.duration ?? ""}</span>
                                            <button
                                              type="button"
                                              class="row-icon-btn"
                                              title="Track Options"
                                              onClick={(e) => openTrackMenu(track, e)}
                                            >
                                              <MoreDotsIcon size={14} />
                                            </button>
                                          </div>
                                        )}
                                      </For>
                                    </div>
                                  </div>
                                </Show>
                              </div>

                              {/* Artists: Circular Portrait Grid */}
                              <Show when={p.artists.length > 0}>
                                <section class="shelf-section">
                                  <div class="shelf-header">
                                    <h3>Artists</h3>
                                  </div>
                                  <div class="artist-circle-grid">
                                    <For each={p.artists.slice(0, 6)}>
                                      {(art) => (
                                        <div
                                          class="artist-circle-card"
                                          onClick={() => void openSearchItem(art)}
                                        >
                                          <div class="artist-circle-art">
                                            <TrackArt
                                              url={art.thumbnailUrl}
                                              videoId={art.videoId}
                                              title={art.title}
                                              size={240}
                                            />
                                          </div>
                                          <div class="artist-circle-name">{art.title}</div>
                                          <div class="artist-circle-sub">Artist</div>
                                        </div>
                                      )}
                                    </For>
                                  </div>
                                </section>
                              </Show>

                              {/* Albums: Square Album Shelf */}
                              <Show when={p.albums.length > 0}>
                                <section class="shelf-section">
                                  <div class="shelf-header">
                                    <h3>Albums</h3>
                                  </div>
                                  <div class="shelf-row">
                                    <For each={p.albums}>
                                      {(alb) => (
                                        <div
                                          class="track-card"
                                          onClick={() => void openSearchItem(alb)}
                                        >
                                          <div class="track-card-art-wrap">
                                            <TrackArt
                                              url={alb.thumbnailUrl}
                                              videoId={alb.videoId}
                                              title={alb.title}
                                              size={360}
                                            />
                                            <div class="card-play-overlay">
                                              <PlayIcon size={16} />
                                            </div>
                                          </div>
                                          <div class="track-card-title">{alb.title}</div>
                                          <div class="track-card-sub">
                                            {alb.subtitle || alb.artist}
                                          </div>
                                        </div>
                                      )}
                                    </For>
                                  </div>
                                </section>
                              </Show>

                              {/* Videos: 16:9 Widescreen Cards */}
                              <Show when={p.videos.length > 0}>
                                <section class="shelf-section">
                                  <div class="shelf-header">
                                    <h3>Videos</h3>
                                  </div>
                                  <div class="shelf-row">
                                    <For each={p.videos}>
                                      {(vid) => (
                                        <div
                                          class="track-card wide"
                                          onClick={() => void openSearchItem(vid)}
                                        >
                                          <div class="track-card-art-wrap wide">
                                            <TrackArt
                                              url={vid.thumbnailUrl}
                                              videoId={vid.videoId}
                                              title={vid.title}
                                              size={480}
                                            />
                                            <div class="card-play-overlay">
                                              <PlayIcon size={16} />
                                            </div>
                                          </div>
                                          <div class="track-card-title">{vid.title}</div>
                                          <div class="track-card-sub">
                                            {vid.artist}
                                            {vid.duration ? ` · ${vid.duration}` : ""}
                                          </div>
                                        </div>
                                      )}
                                    </For>
                                  </div>
                                </section>
                              </Show>

                              {/* Playlists: Wide Horizontal Glass Banner Cards */}
                              <Show when={p.playlistsRes.length > 0}>
                                <section class="shelf-section">
                                  <div class="shelf-header">
                                    <h3>Playlists</h3>
                                  </div>
                                  <div class="playlist-banner-grid">
                                    <For each={p.playlistsRes}>
                                      {(pl) => (
                                        <div
                                          class="playlist-banner-card"
                                          onClick={() => void openSearchItem(pl)}
                                        >
                                          <TrackArt
                                            class="playlist-banner-art"
                                            url={pl.thumbnailUrl}
                                            videoId={pl.videoId}
                                            title={pl.title}
                                            size={180}
                                          />
                                          <div class="row-text">
                                            <div class="row-title">{pl.title}</div>
                                            <div class="row-sub">
                                              {pl.subtitle || pl.artist}
                                            </div>
                                          </div>
                                          <span class="kind-pill">Playlist</span>
                                        </div>
                                      )}
                                    </For>
                                  </div>
                                </section>
                              </Show>
                            </div>
                          );
                        })()}
                      </Show>

                      {/* Focused Filter Mode (Songs / Videos / Albums / Artists / Playlists / Category) */}
                      <Show when={!searchLoading() && (!isAllMixedMode() || searchResults().length === 0)}>
                        <Show when={searchFilter() === "artists" && !activeCategoryTitle()}>
                          <div class="artist-circle-grid">
                            <For each={searchResults()}>
                              {(art) => (
                                <div
                                  class="artist-circle-card"
                                  onClick={() => void openSearchItem(art)}
                                >
                                  <div class="artist-circle-art">
                                    <TrackArt
                                      url={art.thumbnailUrl}
                                      videoId={art.videoId}
                                      title={art.title}
                                      size={240}
                                    />
                                  </div>
                                  <div class="artist-circle-name">{art.title}</div>
                                  <div class="artist-circle-sub">
                                    {art.subtitle || "Artist"}
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>

                        <Show when={searchFilter() === "videos" && !activeCategoryTitle()}>
                          <div class="videos-wrap-grid">
                            <For each={searchResults()}>
                              {(vid) => (
                                <div
                                  class="track-card wide-fluid"
                                  onClick={() => void openSearchItem(vid)}
                                >
                                  <div class="track-card-art-wrap wide-fluid">
                                    <TrackArt
                                      url={vid.thumbnailUrl}
                                      videoId={vid.videoId}
                                      title={vid.title}
                                      size={480}
                                    />
                                    <div class="card-play-overlay">
                                      <PlayIcon size={16} />
                                    </div>
                                  </div>
                                  <div class="track-card-title">{vid.title}</div>
                                  <div class="track-card-sub">
                                    {vid.artist}
                                    {vid.duration ? ` · ${vid.duration}` : ""}
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>

                        <Show when={(searchFilter() === "albums" || searchFilter() === "playlists") && !activeCategoryTitle()}>
                          <div class="library-cards-grid">
                            <For each={searchResults()}>
                              {(item) => (
                                <div
                                  class="library-square-card"
                                  onClick={() => void openSearchItem(item)}
                                >
                                  <div class="library-action-box has-art">
                                    <TrackArt
                                      url={item.thumbnailUrl}
                                      videoId={item.videoId}
                                      title={item.title}
                                      size={360}
                                    />
                                  </div>
                                  <div class="track-card-title">{item.title}</div>
                                  <div class="track-card-sub">
                                    {item.subtitle || item.artist}
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>

                        <Show
                          when={
                            activeCategoryTitle() !== null ||
                            searchFilter() === "songs" ||
                            searchResults().length === 0
                          }
                        >
                          <div class="track-list">
                            <For each={searchResults()}>
                              {(track) => (
                                <div
                                  classList={{
                                    "track-row": true,
                                    active:
                                      Boolean(track.videoId) &&
                                      currentTrack()?.videoId === track.videoId,
                                  }}
                                  onClick={() => void openSearchItem(track)}
                                  onContextMenu={(e) => openTrackMenu(track, e)}
                                >
                                  <TrackArt
                                    class="row-thumb"
                                    url={track.thumbnailUrl}
                                    videoId={track.videoId}
                                    title={track.title}
                                    size={120}
                                  />
                                  <div class="row-text">
                                    <div class="row-title">{track.title}</div>
                                    <div class="row-sub">
                                      {track.subtitle || track.artist}
                                    </div>
                                  </div>
                                  <Show when={track.kind}>
                                    <span class="kind-pill">{track.kind}</span>
                                  </Show>
                                  <span class="row-duration">{track.duration ?? ""}</span>
                                  <Show when={Boolean(track.videoId)}>
                                    <button
                                      type="button"
                                      class="row-icon-btn"
                                      title="Track Options"
                                      onClick={(e) => openTrackMenu(track, e)}
                                    >
                                      <MoreDotsIcon size={14} />
                                    </button>
                                  </Show>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>
                      </Show>
                    </Show>

                    <Show when={!showResultsList()}>
                      <Show when={frequentTracks().length > 0}>
                        {renderShelfRow({
                          title: "Frequently played",
                          items: frequentTracks(),
                        })}
                      </Show>

                      <Show when={moodsLoading() && moodSections().length === 0}>
                        <div class="astra-card">
                          <div class="spinner" />
                          <p class="secondary" style={{ "text-align": "center", margin: 0 }}>
                            Loading Moods &amp; Genres...
                          </p>
                        </div>
                      </Show>

                      <For each={rankAndDecorateSections()}>
                        {(sec) => (
                          <section class="shelf-section">
                            <div class="shelf-header">
                              <h3>{sec.title}</h3>
                            </div>
                            <div class="moods-grid">
                              <For each={sec.items}>
                                {(entry) => (
                                  <button
                                    type="button"
                                    class="mood-tile"
                                    onClick={() => void openMoodGenreTile(entry.tile)}
                                  >
                                    <Show when={entry.matchedTrack}>
                                      <div class="mood-tile-art">
                                        <TrackArt
                                          url={entry.matchedTrack!.thumbnailUrl}
                                          videoId={entry.matchedTrack!.videoId}
                                          title={entry.tile.title}
                                          size={360}
                                        />
                                      </div>
                                    </Show>
                                    <div
                                      class="mood-tile-tint"
                                      style={{
                                        background: `linear-gradient(135deg, ${entry.tile.colorHex}cc 0%, ${entry.tile.colorHex}70 55%, rgba(12, 12, 16, 0.86) 100%)`,
                                      }}
                                    />
                                    <span class="mood-tile-label">{entry.tile.title}</span>
                                  </button>
                                )}
                              </For>
                            </div>
                          </section>
                        )}
                      </For>
                    </Show>
                  </div>
                );
              })()}
            </Show>

            {/* HISTORY VIEW */}
            <Show when={page() === "history"}>
              <div class="astra-card">
                <div class="shelf-header">
                  <h3>Recently Played</h3>
                  <Show when={historyTracks().length > 0}>
                    <button
                      type="button"
                      class="pill-btn"
                      onClick={() => {
                        setHistoryTracks([]);
                        localStorage.removeItem("bitchord_history");
                      }}
                    >
                      Clear History
                    </button>
                  </Show>
                </div>
                <Show
                  when={historyTracks().length > 0}
                  fallback={
                    <p class="secondary">
                      Tracks you play appear here for one-click replay.
                    </p>
                  }
                >
                  <div class="track-list">
                    <For each={historyTracks()}>
                      {(track) => (
                        <div
                          classList={{
                            "track-row": true,
                            active: currentTrack()?.videoId === track.videoId,
                          }}
                          onClick={() => void playTrack(track)}
                          onContextMenu={(e) => openTrackMenu(track, e)}
                        >
                          <TrackArt
                            class="row-thumb"
                            url={track.thumbnailUrl}
                            videoId={track.videoId}
                            title={track.title}
                            size={120}
                          />
                          <div class="row-text">
                            <div class="row-title">{track.title}</div>
                            <div class="row-sub">{track.artist}</div>
                          </div>
                          <span class="row-duration">{track.duration ?? ""}</span>
                          <button
                            type="button"
                            class="row-icon-btn"
                            title="Track Options"
                            onClick={(e) => openTrackMenu(track, e)}
                          >
                            <MoreDotsIcon size={14} />
                          </button>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            </Show>

            {/* LOCAL AUDIO VIEW */}
            <Show when={page() === "local"}>
              <div class="astra-card">
                <h3>Play &amp; Probe Local Audio (FLAC / WAV / MP3 / M4A / OGG)</h3>
                <p class="secondary">
                  Decoded in Rust via Symphonia with zero-copy routing into WASAPI Shared or Exclusive.
                </p>
                <div class="search-bar-hero" style={{ "margin-top": "12px" }}>
                  <div class="search-input-wrap">
                    <LocalShelfIcon size={16} />
                    <input
                      type="text"
                      value={localPath()}
                      onInput={(e) => setLocalPath(e.currentTarget.value)}
                      placeholder="C:\\Users\\Lenovo\\Music\\track.flac"
                    />
                  </div>
                  <button
                    type="button"
                    class="pill-btn"
                    onClick={async () => {
                      if (!localPath().trim()) return;
                      try {
                        setProbeResult(await probeLocalAudio(localPath().trim()));
                      } catch (e) {
                        setStatusError(String(e));
                      }
                    }}
                  >
                    Probe
                  </button>
                  <button
                    type="button"
                    class="pill-btn primary"
                    onClick={async () => {
                      if (!localPath().trim()) return;
                      manualStopLock = true;
                      try {
                        const st = await audioPlayFile(
                          localPath().trim(),
                          localPath().split(/[\\/]/).pop() || "Local Track",
                          "Local Audio File"
                        );
                        manualStopLock = false;
                        setAudioState(st);
                        setCurrentTrack({
                          videoId: `local:${localPath()}`,
                          title: localPath().split(/[\\/]/).pop() || "Local Track",
                          artist: "Local Audio File",
                          duration: null,
                          thumbnailUrl: null,
                        });
                      } catch (e) {
                        manualStopLock = false;
                        setStatusError(String(e));
                      }
                    }}
                  >
                    Play Local
                  </button>
                </div>

                <Show when={probeResult()}>
                  <div class="kv-row">
                    <span>Codec</span>
                    <strong>{probeResult()!.codec}</strong>
                  </div>
                  <div class="kv-row">
                    <span>Sample Rate / Channels</span>
                    <strong>
                      {probeResult()!.sampleRateHz ?? "-"} Hz · {probeResult()!.channels ?? "-"} ch
                    </strong>
                  </div>
                </Show>
              </div>
            </Show>

            {/* AUDIO & DSP VIEW */}
            <Show when={page() === "audio"}>
              <div class="astra-grid-2">
                <div class="astra-card">
                  <h3>WASAPI Output Device</h3>
                  <p class="secondary">
                    Active: {audioState().deviceName ?? "System Default"} ({audioState().effectiveMode})
                  </p>
                  <div class="chip-row" style={{ "margin-bottom": "12px" }}>
                    <button
                      type="button"
                      classList={{ chip: true, active: outputMode() === "shared" }}
                      onClick={() => void applyOutputConfig("shared", selectedDevice())}
                    >
                      WASAPI Shared
                    </button>
                    <button
                      type="button"
                      classList={{ chip: true, active: outputMode() === "wasapi_exclusive" }}
                      onClick={() =>
                        void applyOutputConfig("wasapi_exclusive", selectedDevice())
                      }
                    >
                      WASAPI Exclusive
                    </button>
                  </div>
                  <div class="chip-row">
                    <button
                      type="button"
                      classList={{ chip: true, active: selectedDevice() === null }}
                      onClick={() => void applyOutputConfig(outputMode(), null)}
                    >
                      Default Device
                    </button>
                    <For each={devices()}>
                      {(dev) => (
                        <button
                          type="button"
                          classList={{ chip: true, active: selectedDevice() === dev.name }}
                          onClick={() => void applyOutputConfig(outputMode(), dev.name)}
                        >
                          {dev.name}
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <div class="astra-card">
                  <h3>Signal Processing Chain</h3>
                  <div class="kv-row">
                    <span>Bit-Perfect Mode (Bypass DSP)</span>
                    <button
                      type="button"
                      classList={{ chip: true, active: dsp().bitPerfect }}
                      onClick={() => void applyDsp({ bitPerfect: !dsp().bitPerfect })}
                    >
                      {dsp().bitPerfect ? "Enabled" : "Off"}
                    </button>
                  </div>
                  <div class="kv-row">
                    <span>-14 LUFS Loudness Normalization</span>
                    <button
                      type="button"
                      classList={{ chip: true, active: dsp().loudnessNormEnabled }}
                      onClick={() =>
                        void applyDsp({
                          loudnessNormEnabled: !dsp().loudnessNormEnabled,
                        })
                      }
                    >
                      {dsp().loudnessNormEnabled ? "Active" : "Off"}
                    </button>
                  </div>
                  <div class="kv-row">
                    <span>Spatial Audio</span>
                    <button
                      type="button"
                      classList={{ chip: true, active: dsp().spatialEnabled }}
                      onClick={() =>
                        void applyDsp({ spatialEnabled: !dsp().spatialEnabled })
                      }
                    >
                      {dsp().spatialEnabled ? "Wide" : "Off"}
                    </button>
                  </div>
                  <div class="kv-row">
                    <span>Preamp ({dsp().preampDb.toFixed(1)} dB)</span>
                    <input
                      type="range"
                      min={-12}
                      max={6}
                      step={0.5}
                      value={dsp().preampDb}
                      onInput={(e) =>
                        void applyDsp({ preampDb: Number(e.currentTarget.value) })
                      }
                      style={{ width: "140px", "accent-color": "var(--nav-accent)" }}
                    />
                  </div>
                </div>
              </div>

              <div class="astra-card">
                <div class="shelf-header">
                  <h3>10-Band Parametric Equalizer</h3>
                  <div class="chip-row">
                    <button
                      type="button"
                      classList={{ chip: true, active: dsp().eqEnabled }}
                      onClick={() => void applyDsp({ eqEnabled: !dsp().eqEnabled })}
                    >
                      {dsp().eqEnabled ? "EQ Active" : "EQ Bypassed"}
                    </button>
                    <For each={Object.entries(EQ_PRESETS)}>
                      {([name, gains]) => (
                        <button
                          type="button"
                          class="chip"
                          onClick={() =>
                            void applyDsp({ eqEnabled: true, bandGainsDb: [...gains] })
                          }
                        >
                          {name}
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <div class="eq-grid">
                  <For each={EQ_BAND_LABELS}>
                    {(freq, idx) => (
                      <div class="eq-band">
                        <span class="eq-gain">
                          {dsp().bandGainsDb[idx()] >= 0 ? "+" : ""}
                          {dsp().bandGainsDb[idx()].toFixed(1)}
                        </span>
                        <input
                          class="eq-slider-vertical"
                          type="range"
                          min={-12}
                          max={12}
                          step={0.5}
                          value={dsp().bandGainsDb[idx()]}
                          onInput={(e) => {
                            const gains = [...dsp().bandGainsDb];
                            gains[idx()] = Number(e.currentTarget.value);
                            void applyDsp({ eqEnabled: true, bandGainsDb: gains });
                          }}
                        />
                        <span class="eq-freq">{freq}Hz</span>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            {/* SETTINGS VIEW (Grouped Apple / BitChord Settings Layout) */}
            <Show when={page() === "settings"}>
              {(() => {
                const q = () => settingsSearch().trim().toLowerCase();
                const matches = (text: string) => !q() || text.toLowerCase().includes(q());
                const sec = () => settingsSection();

                const exportBackupJson = () => {
                  const payload = {
                    app: "FungChord",
                    exportedAt: new Date().toISOString(),
                    playlists: playlists(),
                    history: historyTracks(),
                    listenStats: listenStats(),
                    subscribedArtists: subscribedArtists(),
                  };
                  const blob = new Blob([JSON.stringify(payload, null, 2)], {
                    type: "application/json",
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `fungchord-backup-${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setBackupStatusMsg("Backup exported as JSON.");
                };

                const importBackupJson = async (file: File) => {
                  try {
                    const text = await file.text();
                    const parsed = JSON.parse(text) as {
                      playlists?: LocalPlaylist[];
                      history?: SearchTrackResult[];
                      listenStats?: ListenStats;
                      subscribedArtists?: SubscribedArtist[];
                    };
                    let restoredCount = 0;
                    if (Array.isArray(parsed.playlists)) {
                      setPlaylists(parsed.playlists);
                      restoredCount += parsed.playlists.length;
                    }
                    if (Array.isArray(parsed.history)) {
                      setHistoryTracks(parsed.history);
                      restoredCount += parsed.history.length;
                    }
                    if (parsed.listenStats && typeof parsed.listenStats === "object") {
                      setListenStats(parsed.listenStats);
                      localStorage.setItem("bitchord_listen_stats", JSON.stringify(parsed.listenStats));
                    }
                    if (Array.isArray(parsed.subscribedArtists)) {
                      setSubscribedArtists(parsed.subscribedArtists);
                    }
                    setBackupStatusMsg(
                      `Restored backup (${parsed.playlists?.length ?? 0} playlists, ${parsed.history?.length ?? 0} history tracks, ${parsed.subscribedArtists?.length ?? 0} artists).`
                    );
                    if (restoredCount === 0 && !parsed.listenStats) {
                      setBackupStatusMsg("Backup loaded, no library items found in JSON.");
                    }
                  } catch (e) {
                    setBackupStatusMsg(`Failed to import backup: ${String(e)}`);
                  }
                };

                return (
                  <div class="settings-page">
                    <div class="settings-header-bar">
                      <Show
                        when={sec()}
                        fallback={<h2 class="settings-heading">Settings</h2>}
                      >
                        <div class="settings-sub-header">
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => {
                              const parentSections = [
                                "YouTube Music Account",
                                "Spotify",
                                "Discord",
                                "ListenBrainz",
                                "Custom server",
                                "Last.fm",
                              ];
                              setSettingsSection(
                                parentSections.includes(sec() || "")
                                  ? "Account & integrations"
                                  : null
                              );
                            }}
                          >
                            <ChevronLeftIcon size={14} />{" "}
                            {[
                              "YouTube Music Account",
                              "Spotify",
                              "Discord",
                              "ListenBrainz",
                              "Custom server",
                              "Last.fm",
                            ].includes(sec() || "")
                              ? "Account & integrations"
                              : "Settings"}
                          </button>
                          <h2 class="settings-heading">{sec()}</h2>
                        </div>
                      </Show>
                    </div>

                    <Show when={!sec()}>
                      <div class="settings-search-pill">
                        <SearchIcon size={16} />
                        <input
                          type="text"
                          value={settingsSearch()}
                          onInput={(e) => setSettingsSearch(e.currentTarget.value)}
                          placeholder="Search settings"
                        />
                        <Show when={q()}>
                          <button
                            type="button"
                            class="search-clear-btn"
                            onClick={() => setSettingsSearch("")}
                          >
                            Clear
                          </button>
                        </Show>
                      </div>

                      {/* Group 1: Account & Integrations / Social / Cross Control */}
                      <Show
                        when={
                          matches("Account & integrations YouTube Google") ||
                          matches("Listen together Share code") ||
                          matches("Cross Control Settings Android Wi-Fi")
                        }
                      >
                        <div class="settings-group-card">
                          <Show when={matches("Account & integrations YouTube Google")}>
                            <button
                              type="button"
                              class="settings-row"
                              onClick={() => setSettingsSection("Account & integrations")}
                            >
                              <span class="settings-row-icon"><UserIcon size={17} /></span>
                              <div class="settings-row-text">
                                <div class="settings-row-title">Account &amp; integrations</div>
                                <div class="settings-row-sub">
                                  {ytSignedIn()
                                    ? `Signed in as ${ytAccountName() || "Google Account"}`
                                    : "Sign in to sync YouTube Music history & playlists"}
                                </div>
                              </div>
                              <ChevronRightIcon size={15} class="settings-chevron" />
                            </button>
                          </Show>

                          <Show when={matches("Listen together Share code")}>
                            <button
                              type="button"
                              class="settings-row"
                              onClick={() => setSettingsSection("Listen together")}
                            >
                              <span class="settings-row-icon"><UsersGroupIcon size={17} /></span>
                              <div class="settings-row-text">
                                <div class="settings-row-title">Listen together</div>
                                <div class="settings-row-sub">
                                  Share a code and play the same music, in time
                                </div>
                              </div>
                              <Show when={partyView()?.active && partyView()?.code}>
                                <span class="settings-row-value">
                                  Party {partyView()!.code}
                                </span>
                              </Show>
                              <ChevronRightIcon size={15} class="settings-chevron" />
                            </button>
                          </Show>

                          <Show when={matches("Cross Control Settings Android Wi-Fi")}>
                            <button
                              type="button"
                              class="settings-row"
                              onClick={() => setSettingsSection("Cross Control Settings")}
                            >
                              <span class="settings-row-icon"><SmartphoneIcon size={17} /></span>
                              <div class="settings-row-text">
                                <div class="settings-row-title">Cross Control Settings</div>
                                <div class="settings-row-sub">
                                  Control this PC from FungChord Android on Wi-Fi
                                </div>
                              </div>
                              <ChevronRightIcon size={15} class="settings-chevron" />
                            </button>
                          </Show>
                        </div>
                      </Show>

                      {/* Section: AUDIO QUALITY */}
                      <Show
                        when={
                          matches("Music sources order") ||
                          matches("Direct source stream") ||
                          matches("Audio quality Lossless WASAPI EQ") ||
                          matches("Dolby Atmos Spatial Audio")
                        }
                      >
                        <div class="settings-section-label">AUDIO QUALITY</div>
                        <div class="settings-group-card">
                          <Show when={matches("Music sources order")}>
                            <button
                              type="button"
                              class="settings-row"
                              onClick={() => setSettingsSection("Music sources")}
                            >
                              <span class="settings-row-icon"><PuzzleIcon size={17} /></span>
                              <div class="settings-row-text">
                                <div class="settings-row-title">Music sources</div>
                                <div class="settings-row-sub">
                                  Where audio comes from and the order used
                                </div>
                              </div>
                              <ChevronRightIcon size={15} class="settings-chevron" />
                            </button>
                          </Show>

                          <Show when={matches("Direct source stream")}>
                            <div
                              class="settings-row"
                              onClick={() => setDirectSourceStream((v) => !v)}
                            >
                              <span class="settings-row-icon"><WifiWaveIcon size={17} /></span>
                              <div class="settings-row-text">
                                <div class="settings-row-title">Direct source stream</div>
                                <div class="settings-row-sub">
                                  Stream native Symphonia audio directly via local proxy
                                </div>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={directSourceStream()}
                                classList={{ "settings-switch": true, on: directSourceStream() }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDirectSourceStream((v) => !v);
                                }}
                              />
                            </div>
                          </Show>

                          <Show when={matches("Audio quality Lossless High Medium Low")}>
                            <button
                              type="button"
                              class="settings-row"
                              onClick={() => setSettingsSection("Audio quality")}
                            >
                              <span class="settings-row-icon"><SlidersIcon size={17} /></span>
                              <div class="settings-row-text">
                                <div class="settings-row-title">Audio quality</div>
                                <div class="settings-row-sub">
                                  Streaming quality, JioSaavn &amp; lossless addon routing
                                </div>
                              </div>
                              <span class="settings-row-value">
                                {audioQualityLabel(audioQuality())}
                              </span>
                              <ChevronRightIcon size={15} class="settings-chevron" />
                            </button>
                          </Show>

                          <Show when={matches("Dolby Atmos Spatial Audio")}>
                            <div
                              class="settings-row"
                              onClick={() =>
                                void applyDsp({ spatialEnabled: !dsp().spatialEnabled })
                              }
                            >
                              <span class="settings-row-icon"><SpeakerIcon size={17} /></span>
                              <div class="settings-row-text">
                                <div class="settings-row-title">Spatial Audio / Atmos</div>
                                <div class="settings-row-sub">
                                  Play the more immersive, surround soundstage when available
                                </div>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={dsp().spatialEnabled}
                                classList={{ "settings-switch": true, on: dsp().spatialEnabled }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void applyDsp({ spatialEnabled: !dsp().spatialEnabled });
                                }}
                              />
                            </div>
                          </Show>
                        </div>
                      </Show>

                      {/* Group 3: System & Preferences List */}
                      <div class="settings-group-card">
                        <Show when={matches("Downloads Folder Explorer Offline")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => {
                              setDownloadsDirDraft(downloadsDir());
                              setSettingsSection("Downloads");
                              void refreshDownloadsList();
                            }}
                          >
                            <span class="settings-row-icon"><DownloadIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Downloads</div>
                              <div class="settings-row-sub">
                                {downloadsDir() || "Configure save folder & Explorer shortcut"}
                              </div>
                            </div>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Playback")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => setSettingsSection("Playback")}
                          >
                            <span class="settings-row-icon"><PlayCircleIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Playback</div>
                            </div>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Content preferences")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => setSettingsSection("Content preferences")}
                          >
                            <span class="settings-row-icon"><RadioIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Content preferences</div>
                            </div>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Lyrics providers LrcLib BetterLyrics BiniLyrics lrc.red KuGou Unison Custom")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => setSettingsSection("Lyrics providers")}
                          >
                            <span class="settings-row-icon"><LyricsIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Lyrics providers</div>
                            </div>
                            <span class="settings-row-value">
                              {lyricsProviders().filter((p) => p.enabled).length} active
                            </span>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Appearance Theme Dark Light OLED")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => setSettingsSection("Appearance")}
                          >
                            <span class="settings-row-icon"><PaletteBrushIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Appearance</div>
                            </div>
                            <span class="settings-row-value">
                              {theme() === "dark"
                                ? "Dark"
                                : theme() === "pitch_black"
                                  ? "OLED"
                                  : "Light"}
                            </span>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Performance Potato Mode Reduce animation blur blend RAM cache")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => {
                              setSettingsSection("Performance");
                              void perfGetMetrics().then(setPerfMetrics).catch(() => {});
                            }}
                          >
                            <span class="settings-row-icon"><GaugeIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Performance</div>
                            </div>
                            <Show when={potatoMode()}>
                              <span class="settings-row-value">Potato Mode</span>
                            </Show>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Local Music")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => navigate("local")}
                          >
                            <span class="settings-row-icon"><LocalShelfIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Local Music</div>
                            </div>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Storage Cache Song Limit")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => {
                              setSettingsSection("Storage");
                              void refreshSongCacheStats();
                            }}
                          >
                            <span class="settings-row-icon"><DatabaseIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Storage</div>
                            </div>
                            <span class="settings-row-value">
                              {songCacheLimitMb() === 0
                                ? "Cache Off"
                                : songCacheLimitMb() >= 1000000
                                  ? "Unlimited"
                                  : songCacheLimitMb() >= 1024
                                    ? `${(songCacheLimitMb() / 1024).toFixed(0)} GB`
                                    : `${songCacheLimitMb()} MB`}
                            </span>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Backup and Restore")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => setSettingsSection("Backup and Restore")}
                          >
                            <span class="settings-row-icon"><RefreshIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Backup and Restore</div>
                            </div>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Miscellaneous Shortcuts")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => setShortcutsOpen(true)}
                          >
                            <span class="settings-row-icon"><SlidersIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Miscellaneous</div>
                            </div>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Language Bahasa English")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => setSettingsSection("Language")}
                          >
                            <span class="settings-row-icon"><GlobeIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Language</div>
                            </div>
                            <span class="settings-row-value">{appLanguage()}</span>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("Window & system Mica Sidebar")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => setSettingsSection("Window & system")}
                          >
                            <span class="settings-row-icon"><SettingsIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">Window &amp; system</div>
                            </div>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>

                        <Show when={matches("About FungChord BitChord Rust GPL License Credits")}>
                          <button
                            type="button"
                            class="settings-row"
                            onClick={() => setSettingsSection("About FungChord")}
                          >
                            <span class="settings-row-icon"><InfoCircleIcon size={17} /></span>
                            <div class="settings-row-text">
                              <div class="settings-row-title">About FungChord</div>
                              <div class="settings-row-sub">
                                Version, BitChord heritage &amp; GNU GPL-3.0 license
                              </div>
                            </div>
                            <span class="settings-row-value">
                              v{engineStatus()?.version ?? "0.1.1"}
                            </span>
                            <ChevronRightIcon size={15} class="settings-chevron" />
                          </button>
                        </Show>
                      </div>
                    </Show>

                    {/* Sub-pages for Settings */}
                    <Show when={sec() === "Account & integrations"}>
                      <div class="settings-group-card">
                        <button
                          type="button"
                          class="settings-row"
                          onClick={() => setSettingsSection("YouTube Music Account")}
                        >
                          <span class="settings-row-icon"><UserIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">
                              {ytSignedIn() ? ytAccountName() || "YouTube Account" : "Sign in"}
                            </div>
                            <div class="settings-row-sub">Manage YouTube Music accounts</div>
                          </div>
                          <ChevronRightIcon size={15} class="settings-chevron" />
                        </button>
                      </div>

                      <div class="settings-section-label">SPOTIFY</div>
                      <div class="settings-group-card">
                        <button
                          type="button"
                          class="settings-row"
                          onClick={() => setSettingsSection("Spotify")}
                        >
                          <span class="settings-row-icon"><SpotifyIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Spotify</div>
                            <div class="settings-row-sub">
                              {spotifyConnected() ? "Connected" : "Not connected"}
                            </div>
                          </div>
                          <ChevronRightIcon size={15} class="settings-chevron" />
                        </button>
                      </div>
                      <p class="settings-note">
                        Sign in to load your playlists. Playback uses YouTube Music.
                      </p>

                      <div class="settings-section-label">RICH PRESENCE</div>
                      <div class="settings-group-card">
                        <button
                          type="button"
                          class="settings-row"
                          onClick={() => setSettingsSection("Discord")}
                        >
                          <span class="settings-row-icon"><DiscordIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Discord</div>
                            <div class="settings-row-sub">
                              {discordEnabled()
                                ? discordStatus().connected
                                  ? "Connected"
                                  : "Enabled · waiting for Discord"
                                : "Not connected"}
                            </div>
                          </div>
                          <ChevronRightIcon size={15} class="settings-chevron" />
                        </button>
                      </div>
                      <p class="settings-note">
                        Show what you are playing on your Discord profile.
                      </p>

                      <div class="settings-section-label">SCROBBLING</div>
                      <div class="settings-group-card">
                        <div
                          class="settings-row"
                          onClick={() => setSettingsSection("ListenBrainz")}
                        >
                          <span class="settings-row-icon"><CloudIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">ListenBrainz</div>
                            <div class="settings-row-sub">
                              {listenBrainzToken().trim()
                                ? listenBrainzUsername()
                                  ? `Connected as ${listenBrainzUsername()}`
                                  : "Token configured"
                                : "Enter a token to enable"}
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={listenBrainzEnabled()}
                            classList={{ "settings-switch": true, on: listenBrainzEnabled() }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!listenBrainzToken().trim()) {
                                setSettingsSection("ListenBrainz");
                                return;
                              }
                              const next = !listenBrainzEnabled();
                              setListenBrainzEnabled(next);
                              localStorage.setItem("bitchord_lb_enabled", next ? "1" : "0");
                            }}
                          />
                        </div>

                        <div
                          class="settings-row"
                          onClick={() => setSettingsSection("Custom server")}
                        >
                          <span class="settings-row-icon"><CloudIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Custom server</div>
                            <div class="settings-row-sub">
                              {resonanceServer().trim()
                                ? `${resonanceServer().trim()} (${resonanceUsername().trim() || "configured"})`
                                : "Enter an address to enable"}
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={resonanceEnabled()}
                            classList={{ "settings-switch": true, on: resonanceEnabled() }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (
                                !resonanceServer().trim() ||
                                !resonanceUsername().trim() ||
                                !resonanceApiKey().trim()
                              ) {
                                setSettingsSection("Custom server");
                                return;
                              }
                              const next = !resonanceEnabled();
                              setResonanceEnabled(next);
                              localStorage.setItem("bitchord_res_enabled", next ? "1" : "0");
                            }}
                          />
                        </div>

                        <div
                          class="settings-row"
                          style={{
                            opacity: lastFmSessionKey().trim() ? 1 : 0.72,
                          }}
                          onClick={() => setSettingsSection("Last.fm")}
                        >
                          <span class="settings-row-icon"><HistoryIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Last.fm</div>
                            <div class="settings-row-sub">
                              {lastFmSessionKey().trim()
                                ? `Connected as ${lastFmUsername() || "Last.fm user"}`
                                : "This build has no Last.fm API key"}
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={lastFmEnabled()}
                            disabled={!lastFmSessionKey().trim()}
                            classList={{ "settings-switch": true, on: lastFmEnabled() }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!lastFmSessionKey().trim()) {
                                setSettingsSection("Last.fm");
                                return;
                              }
                              const next = !lastFmEnabled();
                              setLastFmEnabled(next);
                              localStorage.setItem("bitchord_lfm_enabled", next ? "1" : "0");
                            }}
                          />
                        </div>
                      </div>
                      <p class="settings-note">
                        Scrobble your listens to Last.fm, ListenBrainz and your own server. Each one works on its own, so you can turn on several.
                      </p>
                    </Show>

                    <Show when={sec() === "YouTube Music Account"}>
                      <div class="astra-card">
                        <h3>YouTube Music &amp; Google Account</h3>
                        <p class="secondary">
                          Sign in to sync your personalized Home shelves, account history, and Google profile.
                        </p>
                        <div class="chip-row" style={{ "margin-top": "12px" }}>
                          <Show when={!ytSignedIn() && !ytSigninAwaiting()}>
                            <button type="button" class="pill-btn primary" onClick={startSignin}>
                              Sign In with YouTube
                            </button>
                          </Show>
                          <Show when={ytSigninAwaiting() && !ytDeviceCode()}>
                            <button type="button" class="pill-btn primary" onClick={finishSignin}>
                              Complete Sign-In
                            </button>
                          </Show>
                          <Show when={ytSignedIn()}>
                            <button type="button" class="pill-btn" onClick={signOutYt}>
                              Sign Out ({ytAccountName() || "Google"})
                            </button>
                          </Show>
                        </div>
                        {deviceSigninPanel()}
                        <div style={{ "margin-top": "14px", display: "flex", gap: "8px" }}>
                          <input
                            type="password"
                            class="addon-input"
                            style={{ height: "38px" }}
                            placeholder="Optional: paste music.youtube.com cookie header (advanced)"
                            value={ytCookieInput()}
                            onInput={(e) => setYtCookieInput(e.currentTarget.value)}
                          />
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={async () => {
                              setYtCookieMsg("");
                              try {
                                const st = await ytSetCookie(ytCookieInput());
                                setYtSignedIn(st.signedIn);
                                setYtAccountName(st.accountName ?? null);
                                setYtAccountAvatar(st.avatarUrl ?? null);
                                setYtCookieMsg(
                                  st.signedIn
                                    ? `Signed in (${st.accountName || "Google"}).`
                                    : "YouTube cookie cleared."
                                );
                                void loadHome();
                                void loadSearchBrowse(st.signedIn);
                              } catch (e) {
                                setYtCookieMsg(String(e));
                              }
                            }}
                          >
                            Save Cookie
                          </button>
                        </div>
                        <Show when={ytCookieMsg()}>
                          <p class="secondary" style={{ "margin-top": "8px", "font-size": "12px" }}>
                            {ytCookieMsg()}
                          </p>
                        </Show>
                      </div>
                    </Show>

                    <Show when={sec() === "Spotify"}>
                      <div class="astra-card">
                        <h3>Spotify Web Player Integration</h3>
                        <p class="secondary">
                          Sign in to load your Spotify library &amp; Liked Songs playlists. Playback resolves automatically via YouTube Music or your configured lossless addons.
                        </p>
                        <div class="chip-row" style={{ "margin-top": "12px" }}>
                          <Show when={!spotifyConnected() && !spotifySigninAwaiting()}>
                            <button
                              type="button"
                              class="pill-btn primary"
                              onClick={async () => {
                                setSpotifyMsg("");
                                try {
                                  await spotifyOpenSignin();
                                  setSpotifySigninAwaiting(true);
                                } catch (e) {
                                  setSpotifyMsg(String(e));
                                }
                              }}
                            >
                              Sign In with Spotify
                            </button>
                          </Show>
                          <Show when={spotifySigninAwaiting()}>
                            <button
                              type="button"
                              class="pill-btn primary"
                              onClick={async () => {
                                try {
                                  const res = await spotifyCompleteSignin();
                                  setSpotifyConnected(res.connected);
                                  if (res.spDc) {
                                    localStorage.setItem("bitchord_spotify_spdc", res.spDc);
                                    setSpotifyCookieInput(res.spDc);
                                  }
                                  setSpotifySigninAwaiting(false);
                                  setSpotifyMsg("Spotify connected! Loading your playlists...");
                                  setSpotifyLoading(true);
                                  const pls = await spotifyGetPlaylists();
                                  setSpotifyPlaylists(pls);
                                  setSpotifyMsg(`Loaded ${pls.length} Spotify playlists to sidebar & Library.`);
                                } catch (e) {
                                  setSpotifyMsg(String(e));
                                } finally {
                                  setSpotifyLoading(false);
                                }
                              }}
                            >
                              Complete Spotify Sign-In
                            </button>
                          </Show>
                          <Show when={spotifyConnected()}>
                            <button
                              type="button"
                              class="pill-btn primary"
                              disabled={spotifyLoading()}
                              onClick={async () => {
                                setSpotifyLoading(true);
                                setSpotifyMsg("");
                                try {
                                  const pls = await spotifyGetPlaylists();
                                  setSpotifyPlaylists(pls);
                                  setSpotifyMsg(`Loaded ${pls.length} Spotify playlists.`);
                                } catch (e) {
                                  setSpotifyMsg(String(e));
                                } finally {
                                  setSpotifyLoading(false);
                                }
                              }}
                            >
                              {spotifyLoading() ? "Loading..." : "Load My Spotify Playlists"}
                            </button>
                            <button
                              type="button"
                              class="pill-btn"
                              onClick={async () => {
                                await spotifySignout();
                                localStorage.removeItem("bitchord_spotify_spdc");
                                setSpotifyCookieInput("");
                                setSpotifyConnected(false);
                                setSpotifyPlaylists([]);
                                setSpotifyMsg("Signed out from Spotify.");
                              }}
                            >
                              Disconnect Spotify
                            </button>
                          </Show>
                        </div>

                        <div style={{ "margin-top": "14px", display: "flex", gap: "8px" }}>
                          <input
                            type="password"
                            class="addon-input"
                            style={{ height: "38px" }}
                            placeholder="Optional: paste Spotify sp_dc cookie"
                            value={spotifyCookieInput()}
                            onInput={(e) => setSpotifyCookieInput(e.currentTarget.value)}
                          />
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={async () => {
                              const raw = spotifyCookieInput().trim();
                              const res = await spotifySetCookie(raw);
                              if (raw) {
                                localStorage.setItem("bitchord_spotify_spdc", raw);
                              } else {
                                localStorage.removeItem("bitchord_spotify_spdc");
                              }
                              setSpotifyConnected(res.connected);
                              if (res.connected) {
                                try {
                                  const pls = await spotifyGetPlaylists();
                                  setSpotifyPlaylists(pls);
                                  setSpotifyMsg(`Saved & loaded ${pls.length} Spotify playlists.`);
                                } catch (e) {
                                  setSpotifyMsg(`Cookie saved, failed loading playlists: ${String(e)}`);
                                }
                              } else {
                                setSpotifyPlaylists([]);
                                setSpotifyMsg("Cookie cleared.");
                              }
                            }}
                          >
                            Save Cookie
                          </button>
                        </div>

                        <Show when={spotifyMsg()}>
                          <div class="addon-test-status" style={{ "margin-top": "12px" }}>
                            {spotifyMsg()}
                          </div>
                        </Show>

                        <Show when={spotifyPlaylists().length > 0}>
                          <div class="settings-group-card" style={{ "margin-top": "14px" }}>
                            <For each={spotifyPlaylists()}>
                              {(pl) => (
                                <button
                                  type="button"
                                  class="settings-row"
                                  onClick={async () => {
                                    setSpotifyLoading(true);
                                    setSpotifyMsg(`Importing "${pl.name}"...`);
                                    try {
                                      const tracks = await spotifyGetPlaylistTracks(pl.id);
                                      if (tracks.length > 0) {
                                        await importPlaylistByQuery(
                                          pl.name,
                                          `${tracks[0].title} ${tracks[0].artist}`
                                        );
                                        setSpotifyMsg(
                                          `Imported "${pl.name}" (${tracks.length} Spotify tracks fetched).`
                                        );
                                      } else {
                                        setSpotifyMsg(`No tracks found in "${pl.name}".`);
                                      }
                                    } catch (e) {
                                      setSpotifyMsg(String(e));
                                    } finally {
                                      setSpotifyLoading(false);
                                    }
                                  }}
                                >
                                  <div class="settings-row-text">
                                    <div class="settings-row-title">{pl.name}</div>
                                    <div class="settings-row-sub">
                                      {pl.owner ? `By ${pl.owner}` : "Spotify Library"}
                                    </div>
                                  </div>
                                  <span class="settings-row-value">Import</span>
                                </button>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>
                    </Show>

                    <Show when={sec() === "Discord"}>
                      <div class="astra-card">
                        <h3>Discord Rich Presence (Local IPC)</h3>
                        <p class="secondary">
                          Broadcasts what you are listening to directly to Discord Desktop running on Windows using BitChord&apos;s app presence (App ID 1543679166967193620) without sharing your Discord password.
                        </p>
                        <div class="kv-row" style={{ "margin-top": "12px" }}>
                          <span>Enable Discord Rich Presence</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={discordEnabled()}
                            classList={{ "settings-switch": true, on: discordEnabled() }}
                            onClick={async () => {
                              const next = !discordEnabled();
                              setDiscordEnabled(next);
                              localStorage.setItem("bitchord_discord_enabled", next ? "1" : "0");
                              if (next) {
                                const st = await discordProbeIpc();
                                setDiscordStatus(st);
                                syncDiscordPresence(currentTrack());
                              } else {
                                setDiscordStatus({
                                  connected: false,
                                  mode: "ipc",
                                  message: "Disabled",
                                });
                                void discordUpdatePresence(null);
                              }
                            }}
                          />
                        </div>
                        <div class="kv-row">
                          <span>Show Listen on YouTube Music button</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={discordShowButtons()}
                            classList={{ "settings-switch": true, on: discordShowButtons() }}
                            onClick={() => {
                              const next = !discordShowButtons();
                              setDiscordShowButtons(next);
                              localStorage.setItem("bitchord_discord_buttons", next ? "1" : "0");
                              syncDiscordPresence(currentTrack());
                            }}
                          />
                        </div>
                        <div class="addon-test-status" style={{ "margin-top": "12px" }}>
                          Status: {discordStatus().message}
                        </div>
                        <div class="chip-row" style={{ "margin-top": "12px" }}>
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={async () => {
                              const st = await discordProbeIpc();
                              setDiscordStatus(st);
                              if (st.connected && discordEnabled()) {
                                syncDiscordPresence(currentTrack());
                              }
                            }}
                          >
                            Test Discord Desktop Connection
                          </button>
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "ListenBrainz"}>
                      <div class="astra-card">
                        <h3>ListenBrainz Scrobbling</h3>
                        <p class="secondary">
                          Submits playing_now and finished listens directly to api.listenbrainz.org/1/submit-listens.
                        </p>
                        <input
                          type="password"
                          class="addon-input"
                          style={{ "margin-top": "12px" }}
                          placeholder="ListenBrainz User Token"
                          value={listenBrainzToken()}
                          onInput={(e) => setListenBrainzToken(e.currentTarget.value)}
                        />
                        <Show when={listenBrainzMsg()}>
                          <div class="addon-test-status" style={{ "margin-top": "10px" }}>
                            {listenBrainzMsg()}
                          </div>
                        </Show>
                        <div class="chip-row" style={{ "margin-top": "12px" }}>
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={async () => {
                              const tok = listenBrainzToken().trim();
                              if (!tok) return;
                              const res = await scrobbleValidateListenBrainz(tok);
                              setListenBrainzMsg(res.message);
                              if (res.ok) {
                                localStorage.setItem("bitchord_lb_token", tok);
                                localStorage.setItem("bitchord_lb_user", res.username || "");
                                localStorage.setItem("bitchord_lb_enabled", "1");
                                setListenBrainzUsername(res.username || "");
                                setListenBrainzEnabled(true);
                              }
                            }}
                          >
                            Validate &amp; Enable
                          </button>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => {
                              localStorage.removeItem("bitchord_lb_token");
                              localStorage.removeItem("bitchord_lb_user");
                              localStorage.setItem("bitchord_lb_enabled", "0");
                              setListenBrainzToken("");
                              setListenBrainzUsername("");
                              setListenBrainzEnabled(false);
                              setListenBrainzMsg("Token cleared.");
                            }}
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "Custom server"}>
                      <div class="astra-card">
                        <h3>Custom Scrobble Server (Resonance)</h3>
                        <p class="secondary">
                          Self-hosted Resonance REST server (/api/v1/users/{"{name}"}/nowplaying &amp; /listens).
                        </p>
                        <div style={{ display: "flex", "flex-direction": "column", gap: "10px", "margin-top": "12px" }}>
                          <input
                            type="text"
                            class="addon-input"
                            placeholder="Server URL (e.g. https://scrobble.example.com)"
                            value={resonanceServer()}
                            onInput={(e) => setResonanceServer(e.currentTarget.value)}
                          />
                          <input
                            type="text"
                            class="addon-input"
                            placeholder="Username"
                            value={resonanceUsername()}
                            onInput={(e) => setResonanceUsername(e.currentTarget.value)}
                          />
                          <input
                            type="password"
                            class="addon-input"
                            placeholder="Bearer API Key"
                            value={resonanceApiKey()}
                            onInput={(e) => setResonanceApiKey(e.currentTarget.value)}
                          />
                        </div>
                        <Show when={resonanceMsg()}>
                          <div class="addon-test-status" style={{ "margin-top": "10px" }}>
                            {resonanceMsg()}
                          </div>
                        </Show>
                        <div class="chip-row" style={{ "margin-top": "12px" }}>
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={async () => {
                              const res = await scrobbleValidateResonance(
                                resonanceServer(),
                                resonanceUsername(),
                                resonanceApiKey()
                              );
                              setResonanceMsg(res.message);
                              if (res.ok) {
                                localStorage.setItem("bitchord_res_server", resonanceServer().trim());
                                localStorage.setItem("bitchord_res_user", resonanceUsername().trim());
                                localStorage.setItem("bitchord_res_key", resonanceApiKey().trim());
                                localStorage.setItem("bitchord_res_enabled", "1");
                                setResonanceEnabled(true);
                              }
                            }}
                          >
                            Test &amp; Enable
                          </button>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => {
                              localStorage.removeItem("bitchord_res_server");
                              localStorage.removeItem("bitchord_res_user");
                              localStorage.removeItem("bitchord_res_key");
                              localStorage.setItem("bitchord_res_enabled", "0");
                              setResonanceServer("");
                              setResonanceUsername("");
                              setResonanceApiKey("");
                              setResonanceEnabled(false);
                              setResonanceMsg("Custom server cleared.");
                            }}
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "Last.fm"}>
                      <div class="astra-card">
                        <h3>Last.fm Scrobbling</h3>
                        <p class="secondary">
                          Community open-source builds do not bundle private Last.fm API secrets. Enter your own Last.fm API Key &amp; Secret to connect your account.
                        </p>
                        <div style={{ display: "flex", "flex-direction": "column", gap: "10px", "margin-top": "12px" }}>
                          <input
                            type="text"
                            class="addon-input"
                            placeholder="Last.fm API Key"
                            value={lastFmApiKey()}
                            onInput={(e) => setLastFmApiKey(e.currentTarget.value)}
                          />
                          <input
                            type="password"
                            class="addon-input"
                            placeholder="Last.fm Shared Secret"
                            value={lastFmSecret()}
                            onInput={(e) => setLastFmSecret(e.currentTarget.value)}
                          />
                          <input
                            type="text"
                            class="addon-input"
                            placeholder="Last.fm Username"
                            value={lastFmUsername()}
                            onInput={(e) => setLastFmUsername(e.currentTarget.value)}
                          />
                          <input
                            type="password"
                            class="addon-input"
                            placeholder="Last.fm Password (used once for session key)"
                            value={lastFmPassword()}
                            onInput={(e) => setLastFmPassword(e.currentTarget.value)}
                          />
                        </div>
                        <Show when={lastFmMsg()}>
                          <div class="addon-test-status" style={{ "margin-top": "10px" }}>
                            {lastFmMsg()}
                          </div>
                        </Show>
                        <div class="chip-row" style={{ "margin-top": "12px" }}>
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={async () => {
                              const res = await scrobbleLastFmAuth(
                                lastFmApiKey(),
                                lastFmSecret(),
                                lastFmUsername(),
                                lastFmPassword()
                              );
                              setLastFmMsg(res.message);
                              if (res.ok) {
                                localStorage.setItem("bitchord_lfm_apikey", lastFmApiKey().trim());
                                localStorage.setItem("bitchord_lfm_secret", lastFmSecret().trim());
                                localStorage.setItem("bitchord_lfm_sk", res.sessionKey);
                                localStorage.setItem("bitchord_lfm_user", res.username);
                                localStorage.setItem("bitchord_lfm_enabled", "1");
                                setLastFmSessionKey(res.sessionKey);
                                setLastFmUsername(res.username);
                                setLastFmPassword("");
                                setLastFmEnabled(true);
                              }
                            }}
                          >
                            Connect Last.fm
                          </button>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => {
                              localStorage.removeItem("bitchord_lfm_sk");
                              localStorage.setItem("bitchord_lfm_enabled", "0");
                              setLastFmSessionKey("");
                              setLastFmEnabled(false);
                              setLastFmMsg("Last.fm disconnected.");
                            }}
                          >
                            Disconnect
                          </button>
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "Downloads"}>
                      <div class="astra-card">
                        <h3>Download Folder</h3>
                        <p class="secondary">
                          Choose where downloaded tracks from FungChord are saved on your computer.
                        </p>
                        <div style={{ display: "flex", gap: "8px", "margin-top": "12px" }}>
                          <input
                            type="text"
                            class="addon-input"
                            style={{ height: "40px" }}
                            value={downloadsDirDraft()}
                            onInput={(e) => setDownloadsDirDraft(e.currentTarget.value)}
                            placeholder="C:\Users\...\Music\FungChord"
                          />
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => void handleBrowseDownloadsFolder()}
                          >
                            Browse...
                          </button>
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={() => void updateDownloadsFolder(downloadsDirDraft())}
                          >
                            Save
                          </button>
                        </div>

                        <div class="chip-row" style={{ "margin-top": "12px" }}>
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={() => void handleOpenDownloadsExplorer()}
                          >
                            Open Folder in File Explorer
                          </button>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={async () => {
                              const def = await downloadsDefaultDir();
                              await updateDownloadsFolder(def);
                            }}
                          >
                            Reset Default
                          </button>
                        </div>

                        <Show when={downloadsMsg()}>
                          <div class="addon-test-status" style={{ "margin-top": "12px" }}>
                            {downloadsMsg()}
                          </div>
                        </Show>
                      </div>

                      <div class="astra-card">
                        <div class="shelf-header">
                          <h3>Downloaded Music ({downloadedFiles().length})</h3>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => void refreshDownloadsList()}
                          >
                            Refresh
                          </button>
                        </div>
                        <Show
                          when={downloadedFiles().length > 0}
                          fallback={
                            <p class="secondary" style={{ margin: "8px 0 0" }}>
                              No audio files inside this folder yet. Downloads follow your Audio quality ({audioQualityLabel(audioQuality())}) &amp; Music sources order.
                            </p>
                          }
                        >
                          <div class="settings-group-card" style={{ "margin-top": "10px" }}>
                            <For each={downloadedFiles()}>
                              {(file) => (
                                <div
                                  class="settings-row"
                                  onClick={() => void playDownloadedTrack(file)}
                                >
                                  <span class="settings-row-icon"><DownloadIcon size={16} /></span>
                                  <div class="settings-row-text">
                                    <div class="settings-row-title">{file.fileName}</div>
                                    <div class="settings-row-sub">
                                      {file.ext.toUpperCase()} · {(file.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                                    </div>
                                  </div>
                                  <div class="chip-row" onClick={(e) => e.stopPropagation()}>
                                    <button
                                      type="button"
                                      class="pill-btn"
                                      onClick={() => void handleOpenDownloadsExplorer(file.filePath, true)}
                                    >
                                      Show in Explorer
                                    </button>
                                    <button
                                      type="button"
                                      class="source-icon-btn danger"
                                      title="Delete file"
                                      onClick={async () => {
                                        await downloadsDeleteFile(file.filePath);
                                        await refreshDownloadsList();
                                      }}
                                    >
                                      <TrashIcon size={14} />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>
                    </Show>

                    <Show when={sec() === "Audio quality"}>
                      <div class="settings-group-card">
                        <For each={AUDIO_QUALITY_OPTIONS}>
                          {(opt) => {
                            const selected = () => audioQuality() === opt.id;
                            return (
                              <button
                                type="button"
                                class="settings-row settings-radio-row"
                                onClick={() => selectAudioQuality(opt.id)}
                              >
                                <div class="settings-row-text">
                                  <div class="settings-row-title">{opt.label}</div>
                                  <div class="settings-row-sub">{opt.sub}</div>
                                </div>
                                <Show when={selected()}>
                                  <span class="settings-check-mark">
                                    <CheckIcon size={17} />
                                  </span>
                                </Show>
                              </button>
                            );
                          }}
                        </For>
                      </div>
                      <p class="settings-note">
                        Audio quality determines which streaming sources can play.
                      </p>
                    </Show>

                    <Show when={sec() === "Lyrics providers"}>
                      <div class="settings-group-card">
                        <For each={lyricsProviders()}>
                          {(prov, idx) => (
                            <div
                              class="settings-row"
                              onClick={() => toggleLyricsProvider(prov.id)}
                            >
                              <span class="source-index-num">{idx() + 1}</span>
                              <span class="settings-row-icon"><LyricsIcon size={16} /></span>
                              <div class="settings-row-text">
                                <div class="settings-row-title">
                                  {prov.name}
                                  {prov.kind === "custom" ? (
                                    <span class="perf-mvp-badge" style={{ "margin-left": "8px" }}>
                                      Custom
                                    </span>
                                  ) : null}
                                </div>
                                <div class="settings-row-sub">
                                  {prov.detail ||
                                    (prov.wordSynced ? "Word-synced" : "Line-synced")}
                                </div>
                              </div>
                              <div
                                class="source-row-controls"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  class="source-icon-btn"
                                  title="Move up priority"
                                  disabled={idx() === 0}
                                  onClick={() => moveLyricsProvider(idx(), -1)}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  class="source-icon-btn"
                                  title="Move down priority"
                                  disabled={idx() === lyricsProviders().length - 1}
                                  onClick={() => moveLyricsProvider(idx(), 1)}
                                >
                                  ↓
                                </button>
                                <Show when={prov.kind === "custom"}>
                                  <button
                                    type="button"
                                    class="source-icon-btn danger"
                                    title="Remove custom provider"
                                    onClick={() => removeLyricsProvider(prov.id)}
                                  >
                                    <TrashIcon size={14} />
                                  </button>
                                </Show>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={prov.enabled}
                                  classList={{ "settings-switch": true, on: prov.enabled }}
                                  onClick={() => toggleLyricsProvider(prov.id)}
                                />
                              </div>
                            </div>
                          )}
                        </For>

                        <button
                          type="button"
                          class="settings-row"
                          onClick={openAddLyricsProviderModal}
                        >
                          <span class="settings-row-icon" style={{ "margin-left": "16px" }}>
                            <PlusIcon size={17} />
                          </span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Add lyrics provider</div>
                            <div class="settings-row-sub">
                              Add a custom HTTP endpoint returning LRC, TTML, JSON, or plain lyrics.
                            </div>
                          </div>
                          <ChevronRightIcon size={15} class="settings-chevron" />
                        </button>
                      </div>

                      <div class="chip-row">
                        <button
                          type="button"
                          class="pill-btn"
                          onClick={() => persistLyricsProviders(DEFAULT_LYRICS_PROVIDERS)}
                        >
                          Reset Default Priority
                        </button>
                        <Show when={currentTrack()}>
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={() => void loadLyricsForTrack(currentTrack()!)}
                          >
                            Reload Lyrics for Current Song
                          </button>
                        </Show>
                      </div>
                      <p class="settings-note">
                        FungChord asks enabled providers in order until synced lyrics are found, falling back to plain lyrics if no timed lines exist.
                      </p>
                    </Show>

                    <Show when={sec() === "Music sources"}>
                      <div class="settings-group-card">
                        <For each={addonSources()}>
                          {(addon, idx) => (
                            <div
                              class="settings-row"
                              onClick={() => toggleAddonEnabled(addon.id)}
                            >
                              <span class="source-index-num">{idx() + 1}</span>
                              <span class="settings-row-icon"><PuzzleIcon size={17} /></span>
                              <div class="settings-row-text">
                                <div class="settings-row-title">{addon.name}</div>
                                <div class="settings-row-sub">
                                  {addon.supportsLossless
                                    ? "Lossless · Addon server"
                                    : "Custom HTTP addon"}
                                  {addon.version ? ` · v${addon.version}` : ""}
                                </div>
                              </div>
                              <div
                                class="source-row-controls"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Show when={addonSources().length > 1}>
                                  <button
                                    type="button"
                                    class="source-icon-btn"
                                    title="Move up priority"
                                    disabled={idx() === 0}
                                    onClick={() => moveAddonPriority(idx(), -1)}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    class="source-icon-btn"
                                    title="Move down priority"
                                    disabled={idx() === addonSources().length - 1}
                                    onClick={() => moveAddonPriority(idx(), 1)}
                                  >
                                    ↓
                                  </button>
                                </Show>
                                <button
                                  type="button"
                                  class="source-icon-btn danger"
                                  title="Remove addon"
                                  onClick={() => removeAddonSource(addon.id)}
                                >
                                  <TrashIcon size={14} />
                                </button>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={addon.enabled}
                                  classList={{ "settings-switch": true, on: addon.enabled }}
                                  onClick={() => toggleAddonEnabled(addon.id)}
                                />
                              </div>
                            </div>
                          )}
                        </For>

                        <div
                          class="settings-row"
                          onClick={toggleJioSaavnSource}
                        >
                          <span class="source-index-num">{addonSources().length + 1}</span>
                          <span class="settings-row-icon"><WaveformIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">JioSaavn</div>
                            <div class="settings-row-sub">High Quality · 320kbps</div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={jiosaavnEnabled()}
                            classList={{ "settings-switch": true, on: jiosaavnEnabled() }}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleJioSaavnSource();
                            }}
                          />
                        </div>

                        <div class="settings-row" style={{ cursor: "default" }}>
                          <span class="source-index-num">{addonSources().length + 2}</span>
                          <span class="settings-row-icon"><PlayCircleIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">YouTube Music</div>
                            <div class="settings-row-sub">Lossy · Full catalogue · Radio</div>
                          </div>
                          <span class="source-always-on">Always on</span>
                        </div>

                        <button
                          type="button"
                          class="settings-row"
                          onClick={openAddSourceModal}
                        >
                          <span class="settings-row-icon" style={{ "margin-left": "16px" }}>
                            <PlusIcon size={17} />
                          </span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Add a source</div>
                            <div class="settings-row-sub">
                              An addon server you host or were given a link to. Searched and streamed over plain HTTP — no code is downloaded or run.
                            </div>
                          </div>
                          <ChevronRightIcon size={15} class="settings-chevron" />
                        </button>
                      </div>

                      <div class="astra-card">
                        <h3>YouTube InnerTube Fallback Profile</h3>
                        <p class="secondary">
                          Used when resolving tracks via YouTube Music fallback or playing Music Videos.
                        </p>
                        <div class="chip-row" style={{ "margin-top": "12px" }}>
                          <For
                            each={
                              [
                                ["auto", "AUTO (Smart)"],
                                ["vision_os", "VISIONOS"],
                                ["web_remix", "WEB_REMIX"],
                                ["android", "ANDROID"],
                                ["android_vr", "ANDROID_VR"],
                                ["ios", "IOS"],
                              ] as [PlayerClientProfile, string][]
                            }
                          >
                            {([p, label]) => (
                              <button
                                type="button"
                                classList={{ chip: true, active: clientProfile() === p }}
                                onClick={() => setClientProfile(p)}
                              >
                                {label}
                              </button>
                            )}
                          </For>
                        </div>
                        <label
                          style={{
                            display: "flex",
                            "align-items": "center",
                            gap: "8px",
                            "margin-top": "14px",
                            "font-size": "13px",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={usePoToken()}
                            onChange={(e) => setUsePoToken(e.currentTarget.checked)}
                          />
                          Force BotGuard PoToken mint on non-WEB_REMIX clients
                        </label>
                      </div>
                    </Show>

                    <Show when={sec() === "Appearance"}>
                      <div class="astra-card">
                        <h3>Visual Astra Theme</h3>
                        <p class="secondary">
                          Choose between Dark, OLED Pitch Black, and Light Liquid Glass themes.
                        </p>
                        <div class="theme-segmented" style={{ "max-width": "320px", "margin-top": "12px" }}>
                          <button
                            type="button"
                            classList={{ active: theme() === "dark" }}
                            onClick={() => setTheme("dark")}
                          >
                            Dark
                          </button>
                          <button
                            type="button"
                            classList={{ active: theme() === "pitch_black" }}
                            onClick={() => setTheme("pitch_black")}
                          >
                            OLED
                          </button>
                          <button
                            type="button"
                            classList={{ active: theme() === "light" }}
                            onClick={() => setTheme("light")}
                          >
                            Light
                          </button>
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "Playback"}>
                      <div class="astra-card">
                        <h3>Playback &amp; Signal Chain</h3>
                        <div class="kv-row">
                          <span>Auto-advance Up Next queue</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: autoAdvanceEnabled() }}
                            onClick={() => setAutoAdvanceEnabled((v) => !v)}
                          />
                        </div>
                        <div class="kv-row">
                          <span>-14 LUFS Loudness Normalization</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: dsp().loudnessNormEnabled }}
                            onClick={() =>
                              void applyDsp({ loudnessNormEnabled: !dsp().loudnessNormEnabled })
                            }
                          />
                        </div>
                        <div class="kv-row">
                          <span>Bit-Perfect Mode (Bypass DSP)</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: dsp().bitPerfect }}
                            onClick={() => void applyDsp({ bitPerfect: !dsp().bitPerfect })}
                          />
                        </div>
                        <div class="kv-row">
                          <span>Playback Speed ({(dsp().playbackSpeed ?? 1).toFixed(2)}×)</span>
                          <div class="chip-row">
                            {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                              <button
                                type="button"
                                classList={{
                                  chip: true,
                                  active: Math.abs((dsp().playbackSpeed ?? 1) - spd) < 0.02,
                                }}
                                onClick={() => void applyDsp({ playbackSpeed: spd })}
                              >
                                {spd}×
                              </button>
                            ))}
                          </div>
                        </div>
                        <div class="kv-row">
                          <span>
                            Smooth Crossfade ({crossfadeSecs() === 0 ? "Off" : `${crossfadeSecs()}s`})
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={8}
                            step={1}
                            value={crossfadeSecs()}
                            onInput={(e) => {
                              const v = Number(e.currentTarget.value);
                              setCrossfadeSecs(v);
                              localStorage.setItem("bitchord_crossfade_secs", String(v));
                              if (v === 0) void audioSetFadeGain(1.0);
                            }}
                            style={{ width: "140px", "accent-color": "var(--nav-accent)" }}
                          />
                        </div>
                        <div class="kv-row" style={{ "align-items": "flex-start", "flex-direction": "column", gap: "8px" }}>
                          <div style={{ display: "flex", width: "100%", "justify-content": "space-between", "align-items": "center" }}>
                            <span>Sleep Timer</span>
                            <Show when={sleepTimerMode() !== "off"}>
                              <strong style={{ color: "var(--nav-accent)", "font-size": "12px" }}>
                                {sleepRemainingLabel() || "Active"}
                              </strong>
                            </Show>
                          </div>
                          <div class="chip-row">
                            <button
                              type="button"
                              classList={{ chip: true, active: sleepTimerMode() === "off" }}
                              onClick={() => setSleepTimer("off")}
                            >
                              Off
                            </button>
                            <button
                              type="button"
                              classList={{ chip: true, active: sleepTimerMode() === "track" }}
                              onClick={() => setSleepTimer("track")}
                            >
                              End of track
                            </button>
                            {[15, 30, 45, 60].map((mins) => (
                              <button
                                type="button"
                                class="chip"
                                onClick={() => setSleepTimer("timer", mins)}
                              >
                                {mins}m
                              </button>
                            ))}
                          </div>
                        </div>
                        <div style={{ "margin-top": "12px" }}>
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={() => navigate("audio")}
                          >
                            Open 10-Band EQ &amp; WASAPI Settings
                          </button>
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "Performance"}>
                      <div class="settings-group-card">
                        <div
                          class="settings-row"
                          onClick={() => {
                            if (potatoMode()) return;
                            const next = !reduceAnimation();
                            setReduceAnimation(next);
                            localStorage.setItem("bitchord_perf_reduce_motion", next ? "1" : "0");
                          }}
                        >
                          <span class="settings-row-icon"><RunnerMotionIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Reduce animation</div>
                            <div class="settings-row-sub">
                              Limit interface motion and transitions.
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={reduceAnimation() || potatoMode()}
                            disabled={potatoMode()}
                            classList={{
                              "settings-switch": true,
                              on: reduceAnimation() || potatoMode(),
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (potatoMode()) return;
                              const next = !reduceAnimation();
                              setReduceAnimation(next);
                              localStorage.setItem("bitchord_perf_reduce_motion", next ? "1" : "0");
                            }}
                          />
                        </div>

                        <div
                          class="settings-row"
                          onClick={() => {
                            if (potatoMode()) return;
                            const next = !reduceBlur();
                            setReduceBlur(next);
                            localStorage.setItem("bitchord_perf_reduce_blur", next ? "1" : "0");
                          }}
                        >
                          <span class="settings-row-icon"><DropletBlurIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Reduce Blur</div>
                            <div class="settings-row-sub">
                              Turn off blur effects across the interface for a lighter, more responsive experience.
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={reduceBlur() || potatoMode()}
                            disabled={potatoMode()}
                            classList={{
                              "settings-switch": true,
                              on: reduceBlur() || potatoMode(),
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (potatoMode()) return;
                              const next = !reduceBlur();
                              setReduceBlur(next);
                              localStorage.setItem("bitchord_perf_reduce_blur", next ? "1" : "0");
                            }}
                          />
                        </div>

                        <div
                          class="settings-row"
                          onClick={() => {
                            if (potatoMode()) return;
                            const next = !disableBlend();
                            setDisableBlend(next);
                            localStorage.setItem("bitchord_perf_disable_blend", next ? "1" : "0");
                          }}
                        >
                          <span class="settings-row-icon"><BlendContrastIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Disable blend effects</div>
                            <div class="settings-row-sub">
                              Shows player icons, text and dark menus in plain white instead of tinting them with the artwork.
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={disableBlend() || potatoMode()}
                            disabled={potatoMode()}
                            classList={{
                              "settings-switch": true,
                              on: disableBlend() || potatoMode(),
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (potatoMode()) return;
                              const next = !disableBlend();
                              setDisableBlend(next);
                              localStorage.setItem("bitchord_perf_disable_blend", next ? "1" : "0");
                            }}
                          />
                        </div>

                        <div
                          class="settings-row"
                          onClick={() => void applyPotatoMode(!potatoMode())}
                        >
                          <span class="settings-row-icon"><ZapBoltIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">
                              Potato Mode
                              <span class="perf-mvp-badge">MVP</span>
                            </div>
                            <div class="settings-row-sub">
                              Extreme performance: turns off all animations, liquid glass &amp; artwork tinting, trims RAM/proxy caches, throttles background polling, and locks lightweight fast streaming.
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={potatoMode()}
                            classList={{ "settings-switch": true, on: potatoMode() }}
                            onClick={(e) => {
                              e.stopPropagation();
                              void applyPotatoMode(!potatoMode());
                            }}
                          />
                        </div>
                      </div>

                      <Show when={potatoMode() && perfTrimInfo()}>
                        {(info) => (
                          <p class="settings-note">
                            Potato Mode active · Polling 950ms · Lightweight AAC stream ·{" "}
                            {info().botguardClosed ? "BotGuard WebView freed · " : ""}
                            {info().clearedStreamTickets > 0
                              ? `${info().clearedStreamTickets} stale stream tickets freed · `
                              : ""}
                            {info().workingSetTrimmed ? "Windows RAM working set trimmed" : "RAM & GPU layers minimized"}
                          </p>
                        )}
                      </Show>

                      <div class="astra-card">
                        <div class="shelf-header">
                          <h3>FungChord Rust Engine Telemetry</h3>
                          <div class="chip-row">
                            <button
                              type="button"
                              class="pill-btn"
                              onClick={async () => {
                                const trim = await perfApplyMode(true, theme() !== "light");
                                setPerfTrimInfo(trim);
                                setPerfMetrics(await perfGetMetrics());
                              }}
                            >
                              Trim RAM Now
                            </button>
                            <button
                              type="button"
                              class="pill-btn"
                              onClick={async () => {
                                setPerfMetrics(await perfGetMetrics());
                              }}
                            >
                              Refresh
                            </button>
                          </div>
                        </div>
                        <div class="kv-row">
                          <span>Platform</span>
                          <strong>{engineStatus()?.platform ?? "windows-x86_64"}</strong>
                        </div>
                        <div class="kv-row">
                          <span>UI Stack</span>
                          <strong>{engineStatus()?.uiStack ?? "Tauri v2 + SolidJS (WebView2)"}</strong>
                        </div>
                        <Show when={perfMetrics()}>
                          {(m) => (
                            <>
                              <div class="kv-row">
                                <span>Rust Core Working Set RAM</span>
                                <strong>{m().workingSetMb.toFixed(1)} MB (Peak {m().peakWorkingSetMb.toFixed(1)} MB)</strong>
                              </div>
                              <div class="kv-row">
                                <span>Private Commit / Uptime</span>
                                <strong>{m().privateMb.toFixed(1)} MB · {m().uptimeSecs}s</strong>
                              </div>
                            </>
                          )}
                        </Show>
                        <div class="kv-row">
                          <span>Local Stream Proxy</span>
                          <strong>{engineStatus()?.streamProxyUrl ?? "-"}</strong>
                        </div>
                        <div class="kv-row">
                          <span>Audio Pipeline</span>
                          <strong>
                            {audioState().isPlaying
                              ? audioState().isPaused
                                ? "Paused"
                                : "Playing"
                              : "Idle"}{" "}
                            · {audioState().sourceCodec ?? "None"}
                          </strong>
                        </div>
                        <Show when={resolvedPlayback()}>
                          <div class="kv-row">
                            <span>Last Resolve</span>
                            <strong>
                              {resolvedPlayback()!.resolvedSource?.qualityLabel ??
                                resolvedPlayback()!.player.clientUsed}{" "}
                              · {resolvedPlayback()!.player.resolveMs}ms
                            </strong>
                          </div>
                        </Show>
                      </div>
                    </Show>

                    <Show when={sec() === "Storage"}>
                      <div class="astra-card">
                        <div class="shelf-header">
                          <h3>Song Cache Limit</h3>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={async () => {
                              setSongCacheStats(await storageClearSongCache());
                            }}
                          >
                            Clear Cache
                          </button>
                        </div>
                        <p class="secondary">
                          Caches streamed songs locally for instant replay and automatically trims oldest tracks when usage passes the limit.
                        </p>

                        <div class="kv-row" style={{ "margin-top": "10px" }}>
                          <span>Current Usage</span>
                          <strong>
                            {((songCacheStats()?.usedBytes ?? 0) / (1024 * 1024)).toFixed(1)} MB ·{" "}
                            {songCacheStats()?.fileCount ?? 0} songs
                          </strong>
                        </div>
                        <Show when={songCacheStats()?.cacheDir}>
                          <div class="secondary" style={{ "font-size": "11.5px", "margin-top": "4px" }}>
                            {songCacheStats()!.cacheDir}
                          </div>
                        </Show>

                        <div class="chip-row" style={{ "margin-top": "12px" }}>
                          <For
                            each={[
                              { mb: 0, label: "Off (0 MB)" },
                              { mb: 128, label: "128 MB" },
                              { mb: 256, label: "256 MB" },
                              { mb: 512, label: "512 MB" },
                              { mb: 1024, label: "1 GB" },
                              { mb: 2048, label: "2 GB" },
                              { mb: 4096, label: "4 GB" },
                              { mb: 1000000, label: "Unlimited" },
                            ]}
                          >
                            {(opt) => (
                              <button
                                type="button"
                                classList={{
                                  chip: true,
                                  active: songCacheLimitMb() === opt.mb,
                                }}
                                onClick={() => void updateSongCacheLimit(opt.mb)}
                              >
                                {opt.label}
                              </button>
                            )}
                          </For>
                        </div>
                      </div>

                      <div class="astra-card">
                        <h3>Local Storage</h3>
                        <div class="kv-row">
                          <span>Listening history ({historyTracks().length} tracks)</span>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => {
                              setHistoryTracks([]);
                              localStorage.removeItem("bitchord_history");
                            }}
                          >
                            Clear
                          </button>
                        </div>
                        <div class="kv-row">
                          <span>Search queries ({searchQueryHistory().length} saved)</span>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => {
                              setSearchQueryHistory([]);
                              localStorage.removeItem("bitchord_search_queries");
                            }}
                          >
                            Clear
                          </button>
                        </div>
                        <div class="kv-row">
                          <span>Custom playlists ({playlists().length})</span>
                          <span class="secondary">{playlists().length} stored</span>
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "Backup and Restore"}>
                      <div class="astra-card">
                        <h3>Backup &amp; Restore</h3>
                        <p class="secondary">
                          Export or restore your playlists, listening stats, history, and subscribed artists as JSON.
                        </p>
                        <div style={{ display: "flex", gap: "10px", "flex-wrap": "wrap", "margin-top": "12px" }}>
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={exportBackupJson}
                          >
                            Export FungChord Backup (.json)
                          </button>
                          <label class="pill-btn" style={{ cursor: "pointer" }}>
                            Restore from Backup (.json)
                            <input
                              type="file"
                              accept=".json,application/json"
                              style={{ display: "none" }}
                              onChange={(e) => {
                                const f = e.currentTarget.files?.[0];
                                if (f) void importBackupJson(f);
                                e.currentTarget.value = "";
                              }}
                            />
                          </label>
                        </div>
                        <Show when={backupStatusMsg()}>
                          <p class="secondary" style={{ "margin-top": "10px", "font-size": "12.5px", color: "var(--nav-accent)" }}>
                            {backupStatusMsg()}
                          </p>
                        </Show>
                      </div>
                    </Show>

                    <Show when={sec() === "Content preferences"}>
                      <div class="astra-card">
                        <h3>Content Preferences</h3>
                        <div class="kv-row">
                          <span>Allow explicit tracks &amp; music videos</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: explicitContentAllowed() }}
                            onClick={() => setExplicitContentAllowed((v) => !v)}
                          />
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "Language"}>
                      <div class="astra-card">
                        <h3>Display Language</h3>
                        <div class="chip-row" style={{ "margin-top": "10px" }}>
                          {["English", "Bahasa Indonesia"].map((lang) => (
                            <button
                              type="button"
                              classList={{ chip: true, active: appLanguage() === lang }}
                              onClick={() => setAppLanguage(lang)}
                            >
                              {lang}
                            </button>
                          ))}
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "Window & system"}>
                      <div class="astra-card">
                        <h3>Window &amp; System</h3>
                        <div class="kv-row">
                          <span>Compact Icon Rail Sidebar</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: sidebarCollapsed() }}
                            onClick={toggleSidebar}
                          />
                        </div>
                        <div class="kv-row">
                          <span>Minimize to System Tray on Close</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: minimizeToTray() }}
                            onClick={() => {
                              const next = !minimizeToTray();
                              setMinimizeToTray(next);
                              localStorage.setItem("bitchord_minimize_to_tray", next ? "1" : "0");
                              void osSetTrayBehavior(next);
                            }}
                          />
                        </div>
                        <div class="kv-row">
                          <span>Global Windows Multimedia Keys (Play/Next/Prev)</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: mediaKeysEnabled() }}
                            onClick={() => {
                              const next = !mediaKeysEnabled();
                              setMediaKeysEnabled(next);
                              localStorage.setItem("bitchord_media_keys", next ? "1" : "0");
                              void osSetMediaKeys(next);
                            }}
                          />
                        </div>
                        <div class="kv-row">
                          <span>Floating Desktop Lyrics Window (Always on Top)</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: osdLyricsOpen() }}
                            onClick={() => void toggleOsdLyrics()}
                          />
                        </div>
                        <div class="kv-row">
                          <span>Software Update Notifications (GitHub Releases)</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: updateNotifEnabled() }}
                            onClick={() => {
                              const next = !updateNotifEnabled();
                              setUpdateNotifEnabled(next);
                              localStorage.setItem("bitchord_update_notif", next ? "1" : "0");
                            }}
                          />
                        </div>
                        <div class="kv-row">
                          <span>Auto-Download &amp; Install Available Updates</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: autoInstallUpdates() }}
                            onClick={() => {
                              const next = !autoInstallUpdates();
                              setAutoInstallUpdates(next);
                              localStorage.setItem("bitchord_auto_install_updates", next ? "1" : "0");
                            }}
                          />
                        </div>
                        <div class="kv-row">
                          <span>Windows DWM Mica Backdrop</span>
                          <strong>{potatoMode() ? "Bypassed (Potato)" : "Enabled"}</strong>
                        </div>
                      </div>
                    </Show>

                    <Show when={sec() === "Listen together"}>
                      <div class="astra-card">
                        <h3>Rust Host Server &amp; Party Endpoint</h3>
                        <p class="secondary">
                          Connect to an existing BitChord Listen Together server or run FungChord&apos;s native Rust Axum party server right on this PC (zero Go dependency).
                        </p>
                        <div style={{ display: "flex", gap: "8px", "margin-top": "12px" }}>
                          <input
                            type="text"
                            class="addon-input"
                            style={{ height: "38px" }}
                            value={partyServerUrl()}
                            onInput={(e) => {
                              setPartyServerUrl(e.currentTarget.value);
                              localStorage.setItem("bitchord_party_server", e.currentTarget.value);
                            }}
                            placeholder="https://api.bitchord.kushagrasingh.in"
                          />
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => {
                              const def = "https://api.bitchord.kushagrasingh.in";
                              setPartyServerUrl(def);
                              localStorage.setItem("bitchord_party_server", def);
                            }}
                          >
                            Default
                          </button>
                        </div>

                        <div class="chip-row" style={{ "margin-top": "10px", "align-items": "center" }}>
                          <Show
                            when={!localHostStatus().running}
                            fallback={
                              <>
                                <button
                                  type="button"
                                  class="pill-btn"
                                  onClick={async () => {
                                    setLocalHostStatus(await partyHostStop());
                                  }}
                                >
                                  Stop Rust Host Server
                                </button>
                                <span class="secondary" style={{ "font-size": "12px" }}>
                                  LAN: {localHostStatus().lanUrl}
                                </span>
                              </>
                            }
                          >
                            <button
                              type="button"
                              class="pill-btn primary"
                              onClick={async () => {
                                setPartyMsg("");
                                try {
                                  const st = await partyHostStart(8765);
                                  setLocalHostStatus(st);
                                  if (st.url) {
                                    setPartyServerUrl(st.url);
                                    localStorage.setItem("bitchord_party_server", st.url);
                                  }
                                } catch (e) {
                                  setPartyMsg(String(e));
                                }
                              }}
                            >
                              Start Local Rust Host Server (:8765)
                            </button>
                          </Show>
                        </div>
                      </div>

                      <Show
                        when={partyView()?.active && partyView()?.party}
                        fallback={
                          <div class="astra-card">
                            <h3>Create or Join a Party</h3>
                            <div style={{ display: "flex", "flex-direction": "column", gap: "10px", "margin-top": "10px" }}>
                              <input
                                type="text"
                                class="addon-input"
                                style={{ height: "38px" }}
                                placeholder={`Your Display Name (default: ${ytAccountName() || "FungChord Listener"})`}
                                value={partyDisplayName()}
                                onInput={(e) => {
                                  setPartyDisplayName(e.currentTarget.value);
                                  localStorage.setItem("bitchord_party_name", e.currentTarget.value);
                                }}
                              />
                              <div class="chip-row">
                                <button
                                  type="button"
                                  class="pill-btn primary"
                                  disabled={partyBusy()}
                                  onClick={async () => {
                                    setPartyBusy(true);
                                    setPartyMsg("");
                                    try {
                                      const name =
                                        partyDisplayName().trim() ||
                                        ytAccountName() ||
                                        "FungChord Listener";
                                      const view = await partyCreate({
                                        serverUrl: partyServerUrl(),
                                        displayName: name,
                                        userId: getPartyDeviceId(),
                                        deviceId: getPartyDeviceId(),
                                        avatarUrl: ytAccountAvatar(),
                                      });
                                      await applyIncomingPartyUpdate(view);
                                      if (currentTrack()) {
                                        const st = audioState();
                                        void partyControl({
                                          type: "control",
                                          action: "setTrack",
                                          track: {
                                            videoId: currentTrack()!.videoId,
                                            title: currentTrack()!.title,
                                            artist: currentTrack()!.artist,
                                            thumbnailUrl: currentTrack()!.thumbnailUrl ?? null,
                                            durationMs: st.durationMs ?? 0,
                                            fromAutoplay: false,
                                          },
                                          positionMs: st.positionMs ?? 0,
                                          isPlaying: st.isPlaying && !st.isPaused,
                                        }).catch(() => {});
                                      }
                                    } catch (e) {
                                      setPartyMsg(String(e));
                                    } finally {
                                      setPartyBusy(false);
                                    }
                                  }}
                                >
                                  {partyBusy() ? "Connecting..." : "Create Party"}
                                </button>
                              </div>

                              <div style={{ display: "flex", gap: "8px", "margin-top": "6px" }}>
                                <input
                                  type="text"
                                  class="addon-input"
                                  style={{ height: "38px", "text-transform": "uppercase", "letter-spacing": "0.14em" }}
                                  maxLength={8}
                                  placeholder="6-char Code (e.g. A7K9P2)"
                                  value={partyJoinCode()}
                                  onInput={(e) => setPartyJoinCode(e.currentTarget.value)}
                                />
                                <button
                                  type="button"
                                  class="pill-btn"
                                  disabled={partyBusy() || partyJoinCode().trim().length < 6}
                                  onClick={async () => {
                                    setPartyBusy(true);
                                    setPartyMsg("");
                                    try {
                                      const name =
                                        partyDisplayName().trim() ||
                                        ytAccountName() ||
                                        "FungChord Listener";
                                      const view = await partyJoin({
                                        serverUrl: partyServerUrl(),
                                        code: partyJoinCode(),
                                        displayName: name,
                                        userId: getPartyDeviceId(),
                                        deviceId: getPartyDeviceId(),
                                        avatarUrl: ytAccountAvatar(),
                                      });
                                      await applyIncomingPartyUpdate(view);
                                    } catch (e) {
                                      setPartyMsg(String(e));
                                    } finally {
                                      setPartyBusy(false);
                                    }
                                  }}
                                >
                                  Join
                                </button>
                              </div>
                            </div>
                          </div>
                        }
                      >
                        {(partySnap) => {
                          const p = partySnap;
                          const isHost = () => Boolean(partyView()!.you?.isHost);
                          return (
                            <>
                              <div class="astra-card">
                                <div class="kv-row">
                                  <div>
                                    <div style={{ "font-size": "12px", color: "var(--secondary)" }}>
                                      LIVE PARTY CODE ({partyView()!.connected ? "Connected" : "Reconnecting"})
                                    </div>
                                    <div style={{ "font-size": "26px", "font-weight": 800, "letter-spacing": "0.12em" }}>
                                      {p().code}
                                    </div>
                                  </div>
                                  <div class="chip-row">
                                    <button
                                      type="button"
                                      class="pill-btn"
                                      onClick={() => {
                                        void navigator.clipboard?.writeText(p().code);
                                        setPartyMsg(`Copied code ${p().code}`);
                                      }}
                                    >
                                      Copy Code
                                    </button>
                                    <button
                                      type="button"
                                      class="pill-btn"
                                      onClick={async () => {
                                        await partyLeave();
                                        setPartyView(null);
                                        setPartyMsg("Left the party.");
                                      }}
                                    >
                                      Leave
                                    </button>
                                  </div>
                                </div>

                                <div class="kv-row">
                                  <span>NTP Clock Sync</span>
                                  <strong>
                                    Offset {partyView()!.clock.offsetMs >= 0 ? "+" : ""}
                                    {partyView()!.clock.offsetMs}ms · RTT{" "}
                                    {partyView()!.clock.bestRttMs ?? "-"}ms
                                  </strong>
                                </div>

                                <Show when={isHost()}>
                                  <div class="kv-row">
                                    <span>Host-only playback control</span>
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={p().hostOnlyControl}
                                      classList={{ "settings-switch": true, on: p().hostOnlyControl }}
                                      onClick={() => {
                                        void partyControl({
                                          type: "control",
                                          action: "setHostOnlyControl",
                                          enabled: !p().hostOnlyControl,
                                        });
                                      }}
                                    />
                                  </div>
                                </Show>
                              </div>

                              <div class="settings-section-label">
                                MEMBERS ({p().members.length}/{p().maxMembers})
                              </div>
                              <div class="settings-group-card">
                                <For each={p().members}>
                                  {(m) => (
                                    <div class="settings-row" style={{ cursor: "default" }}>
                                      <span class="settings-row-icon"><UserIcon size={16} /></span>
                                      <div class="settings-row-text">
                                        <div class="settings-row-title">
                                          {m.displayName}
                                          {m.id === partyView()!.you?.id ? " (You)" : ""}
                                          {m.isHost ? " · Host" : ""}
                                        </div>
                                        <div class="settings-row-sub">
                                          {m.connected ? "Online" : "Grace / reconnecting"}
                                        </div>
                                      </div>
                                      <Show when={isHost() && m.id !== partyView()!.you?.id}>
                                        <button
                                          type="button"
                                          class="pill-btn"
                                          onClick={() =>
                                            void partyControl({
                                              type: "control",
                                              action: "kick",
                                              memberId: m.id,
                                            })
                                          }
                                        >
                                          Kick
                                        </button>
                                      </Show>
                                    </div>
                                  )}
                                </For>
                              </div>

                              <Show when={partyView()!.activities.length > 0}>
                                <div class="astra-card">
                                  <h3>Activity</h3>
                                  <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
                                    <For each={partyView()!.activities.slice(0, 8)}>
                                      {(act) => (
                                        <div class="secondary" style={{ "font-size": "12.5px" }}>
                                          <strong>{act.by}</strong> · {act.detail}
                                        </div>
                                      )}
                                    </For>
                                  </div>
                                </div>
                              </Show>
                            </>
                          );
                        }}
                      </Show>

                      <Show when={partyMsg() || partyView()?.lastError}>
                        <div class="addon-test-status">
                          {partyMsg() || partyView()?.lastError}
                        </div>
                      </Show>
                    </Show>

                    <Show when={sec() === "Cross Control Settings"}>
                      <div class="astra-card">
                        <h3>Cross Control (LAN Remote)</h3>
                        <p class="secondary" style={{ "margin-bottom": "12px" }}>
                          Control FungChord Desktop over Wi-Fi from your phone browser or BitChord Android companion via native Rust Axum HTTP + WebSocket.
                        </p>
                        <div class="kv-row">
                          <span>Remote Server Status</span>
                          <strong>
                            {crossStatus()?.running
                              ? `Running on :${crossStatus()!.port} (${crossStatus()!.connectedClients} connected)`
                              : "Stopped"}
                          </strong>
                        </div>
                        <div class="kv-row">
                          <span>Start automatically when app launches</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: crossAutoStart() }}
                            onClick={() => {
                              const next = !crossAutoStart();
                              setCrossAutoStart(next);
                              localStorage.setItem("bitchord_cross_autostart", next ? "1" : "0");
                            }}
                          />
                        </div>
                        <div style={{ display: "flex", gap: "8px", "margin-top": "10px", "align-items": "center" }}>
                          <input
                            type="number"
                            class="addon-input"
                            style={{ width: "120px", height: "38px" }}
                            value={crossPortInput()}
                            onInput={(e) => {
                              setCrossPortInput(e.currentTarget.value);
                              localStorage.setItem("bitchord_cross_port", e.currentTarget.value);
                            }}
                            placeholder="9753"
                          />
                          <Show
                            when={crossStatus()?.running}
                            fallback={
                              <button
                                type="button"
                                class="pill-btn primary"
                                disabled={crossBusy()}
                                onClick={async () => {
                                  setCrossBusy(true);
                                  setCrossMsg("");
                                  try {
                                    const st = await crossControlStart(Number(crossPortInput()) || 9753);
                                    setCrossStatus(st);
                                    void pushCrossSnapshot();
                                  } catch (e) {
                                    setCrossMsg(String(e));
                                  } finally {
                                    setCrossBusy(false);
                                  }
                                }}
                              >
                                {crossBusy() ? "Starting..." : "Start Cross Control Server"}
                              </button>
                            }
                          >
                            <button
                              type="button"
                              class="pill-btn"
                              disabled={crossBusy()}
                              onClick={async () => {
                                setCrossBusy(true);
                                try {
                                  const st = await crossControlStop();
                                  setCrossStatus(st);
                                } finally {
                                  setCrossBusy(false);
                                }
                              }}
                            >
                              Stop Server
                            </button>
                          </Show>
                        </div>
                        <Show when={crossMsg() || crossStatus()?.lastError}>
                          <p class="secondary" style={{ color: "#fca5a5", "margin-top": "8px" }}>
                            {crossMsg() || crossStatus()?.lastError}
                          </p>
                        </Show>
                        <Show when={crossStatus()?.running && (crossStatus()?.urls?.length ?? 0) > 0}>
                          <div style={{ "margin-top": "12px", display: "flex", "flex-direction": "column", gap: "6px" }}>
                            <div class="secondary" style={{ "font-size": "12px" }}>
                              Open this URL on your phone (same Wi-Fi):
                            </div>
                            <For each={crossStatus()!.urls}>
                              {(u) => (
                                <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
                                  <code style={{ padding: "6px 10px", background: "rgba(255,255,255,0.06)", "border-radius": "8px", "font-size": "12.5px" }}>
                                    {u}
                                  </code>
                                  <button
                                    type="button"
                                    class="pill-btn"
                                    onClick={() => {
                                      void navigator.clipboard?.writeText(u);
                                      setCrossMsg(`Copied ${u}`);
                                    }}
                                  >
                                    Copy
                                  </button>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>
                    </Show>

                    <Show when={sec() === "About FungChord"}>
                      <div class="astra-card about-fungchord-card">
                        <div class="about-hero-top">
                          <FungChordLogoIcon size={52} />
                          <div style={{ flex: 1, "min-width": "180px" }}>
                            <h3 style={{ margin: 0, "font-size": "20px" }}>FungChord</h3>
                            <div class="secondary" style={{ "font-size": "12.5px", "margin-top": "2px" }}>
                              {isAndroidRuntime()
                                ? "Android ARM64 · Rust + Tauri v2 + SolidJS"
                                : "Windows Desktop · Rust + Tauri v2 + SolidJS"}
                            </div>
                            <div class="about-badges">
                              <span class="about-badge brand">
                                v{engineStatus()?.version ?? "0.1.1"}
                              </span>
                              <span class="about-badge">GNU GPL-3.0-only</span>
                              <span class="about-badge">Rust Native Core</span>
                            </div>
                          </div>
                        </div>

                        <p class="secondary" style={{ "font-size": "13px", "line-height": 1.6, margin: 0 }}>
                          <strong>FungChord</strong> adalah penulisan ulang penuh berbasis{" "}
                          <strong>Rust + Tauri v2 + SolidJS</strong> yang merupakan turunan dari proyek
                          open-source <strong>BitChord Desktop Revived</strong> dan{" "}
                          <strong>BitChord Original</strong> (berlisensi <strong>GNU GPL v3.0</strong>).
                          Dirancang agar tetap mempertahankan antarmuka <em>Visual Astra</em> ala Apple Music
                          dengan ukuran installer ringkas, penggunaan RAM rendah, mode{" "}
                          <strong>Potato Mode</strong>, serta audio WASAPI / Mobile MediaSession.
                        </p>

                        <div class="about-actions">
                          <button
                            type="button"
                            class="pill-btn primary"
                            onClick={() =>
                              void openExternalUrl(
                                updateInfo()?.releaseUrl ||
                                  "https://github.com/dapaaa07/FungChord/releases"
                              )
                            }
                          >
                            Release Page
                          </button>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() =>
                              void openExternalUrl("https://github.com/dapaaa07/FungChord")
                            }
                          >
                            GitHub Repository
                          </button>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() =>
                              void openExternalUrl(
                                "https://github.com/dapaaa07/FungChord/blob/main/LICENSE"
                              )
                            }
                          >
                            LICENSE (GPL-3.0)
                          </button>
                        </div>
                      </div>

                      <div class="settings-section-label">HERITAGE &amp; OPEN-SOURCE CREDITS</div>
                      <div class="settings-group-card">
                        <button
                          type="button"
                          class="settings-row"
                          onClick={() =>
                            void openExternalUrl("https://github.com/kushagrasinghx/BitChord")
                          }
                        >
                          <span class="settings-row-icon"><InfoCircleIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Original Upstream: BitChord</div>
                            <div class="settings-row-sub">
                              by kushagrasinghx · Licensed under GNU General Public License v3.0
                            </div>
                          </div>
                          <span class="settings-row-value">GitHub</span>
                          <ChevronRightIcon size={15} class="settings-chevron" />
                        </button>

                        <button
                          type="button"
                          class="settings-row"
                          onClick={() =>
                            void openExternalUrl(
                              "https://github.com/Bntagaaa/BitChord-Desktop-Revived"
                            )
                          }
                        >
                          <span class="settings-row-icon"><InfoCircleIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Desktop Inspiration: BitChord Desktop Revived</div>
                            <div class="settings-row-sub">
                              by Bntagaaa · Community Windows fork (GPL-3.0)
                            </div>
                          </div>
                          <span class="settings-row-value">GitHub</span>
                          <ChevronRightIcon size={15} class="settings-chevron" />
                        </button>

                        <div class="settings-row" style={{ cursor: "default" }}>
                          <span class="settings-row-icon"><SlidersIcon size={17} /></span>
                          <div class="settings-row-text">
                            <div class="settings-row-title">Architecture &amp; Audio Engine</div>
                            <div class="settings-row-sub">
                              Symphonia + WASAPI / cpal (Windows) · StreamProxy + MediaSession (Android)
                            </div>
                          </div>
                          <span class="settings-row-value">Rust 2024</span>
                        </div>
                      </div>

                      <div class="settings-section-label">LICENSE (GNU GPL v3.0)</div>
                      <div class="astra-card">
                        <div class="shelf-header" style={{ "margin-bottom": "8px" }}>
                          <div>
                            <h3 style={{ margin: 0 }}>GNU General Public License v3.0</h3>
                            <div class="secondary" style={{ "font-size": "12px", "margin-top": "2px" }}>
                              SPDX Identifier: GPL-3.0-only · Copyleft Derivative License
                            </div>
                          </div>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() => setShowGplNotice((v) => !v)}
                          >
                            {showGplNotice() ? "Hide Notice" : "Read Notice"}
                          </button>
                        </div>

                        <p class="secondary" style={{ "font-size": "12.5px", "line-height": 1.6, margin: 0 }}>
                          Karena FungChord merupakan proyek turunan dan rewrite dari{" "}
                          <strong>BitChord</strong>, perangkat lunak ini didistribusikan secara bebas
                          di bawah ketentuan <strong>GNU General Public License v3.0</strong>. Setiap
                          distribusi ulang atau modifikasi harus tetap menyertakan sumber terbuka,
                          atribusi asal proyek, dan menggunakan lisensi GPL-3.0 yang sama tanpa
                          garansi (<em>WITHOUT ANY WARRANTY</em>).
                        </p>

                        <div class="about-actions" style={{ "margin-top": "10px" }}>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() =>
                              void openExternalUrl("https://www.gnu.org/licenses/gpl-3.0.html")
                            }
                          >
                            gnu.org/licenses/gpl-3.0
                          </button>
                          <button
                            type="button"
                            class="pill-btn"
                            onClick={() =>
                              void openExternalUrl(
                                "https://github.com/dapaaa07/FungChord/blob/main/LICENSE"
                              )
                            }
                          >
                            Full LICENSE File
                          </button>
                        </div>

                        <Show when={showGplNotice()}>
                          <pre class="about-license-box">{`FungChord — Open-Source Music Client (Derived from BitChord)
Copyright (C) FungChord Contributors
Original BitChord Copyright (C) Kushagra Singh & BitChord Contributors

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

Full text: https://github.com/dapaaa07/FungChord/blob/main/LICENSE`}</pre>
                        </Show>
                      </div>

                      <div class="settings-section-label">SOFTWARE UPDATES</div>

                      <div class="astra-card">
                        <div class="shelf-header">
                          <h3>Software Updates (GitHub Releases)</h3>
                          <button
                            type="button"
                            class="pill-btn primary"
                            disabled={updateChecking() || updateInstalling()}
                            onClick={() => void checkForUpdates(false)}
                          >
                            {updateChecking() ? "Checking..." : "Check for Updates"}
                          </button>
                        </div>

                        <div class="kv-row">
                          <span>Update notifications (notify when a new version is released)</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: updateNotifEnabled() }}
                            onClick={() => {
                              const next = !updateNotifEnabled();
                              setUpdateNotifEnabled(next);
                              localStorage.setItem("bitchord_update_notif", next ? "1" : "0");
                            }}
                          />
                        </div>
                        <div class="kv-row">
                          <span>Auto-download &amp; install when update is found</span>
                          <button
                            type="button"
                            classList={{ "settings-switch": true, on: autoInstallUpdates() }}
                            onClick={() => {
                              const next = !autoInstallUpdates();
                              setAutoInstallUpdates(next);
                              localStorage.setItem("bitchord_auto_install_updates", next ? "1" : "0");
                            }}
                          />
                        </div>

                        <Show when={updateInfo()}>
                          {(info) => (
                            <div style={{ "margin-top": "12px", "border-top": "1px solid var(--divider)", "padding-top": "10px" }}>
                              <div class="kv-row">
                                <span>Installed / Latest Release</span>
                                <strong>
                                  v{info().currentVersion} ·{" "}
                                  {info().updateAvailable
                                    ? `v${info().latestVersion} Available`
                                    : info().releaseTitle}
                                </strong>
                              </div>
                              <Show when={info().updateAvailable && info().releaseNotes}>
                                <pre class="secondary" style={{ "white-space": "pre-wrap", "font-size": "12px", margin: "8px 0" }}>
                                  {info().releaseNotes}
                                </pre>
                              </Show>
                              <Show when={updateProgress()}>
                                {(prog) => (
                                  <div class="update-progress-wrap">
                                    <div class="secondary" style={{ "font-size": "12px", "margin-bottom": "6px" }}>
                                      {prog().message}
                                    </div>
                                    <div class="update-progress-track">
                                      <div
                                        class="update-progress-fill"
                                        style={{ width: `${prog().percent}%` }}
                                      />
                                    </div>
                                  </div>
                                )}
                              </Show>
                              <Show when={info().updateAvailable && info().downloadUrl && !updateInstalling()}>
                                <div style={{ display: "flex", gap: "8px", "margin-top": "10px" }}>
                                  <button
                                    type="button"
                                    class="pill-btn primary"
                                    onClick={() => void installAvailableUpdate(info())}
                                  >
                                    Download &amp; Install v{info().latestVersion}
                                  </button>
                                  <button
                                    type="button"
                                    class="pill-btn"
                                    onClick={() => void openExternalUrl(info().releaseUrl)}
                                  >
                                    View Release Notes
                                  </button>
                                </div>
                              </Show>
                            </div>
                          )}
                        </Show>
                        <Show when={updateError()}>
                          <p class="secondary" style={{ color: "#fca5a5", "margin-top": "8px" }}>
                            {updateError()}
                          </p>
                        </Show>
                      </div>
                    </Show>
                  </div>
                );
              })()}
            </Show>
          </main>

          {/* Right Side Panel (320px Glass Overlay on Home/Explore, Solid on Others) */}
          <Show when={sidePanelOpen()}>
            <aside
              classList={{
                "astra-sidepanel": true,
                "glass-overlay": isOverlayHomePanel(),
              }}
            >
              <div class="sidepanel-header">
                <div class="sidepanel-tabs">
                  <button
                    type="button"
                    classList={{ active: sidePanelTab() === "lyrics" }}
                    onClick={() => setSidePanelTab("lyrics")}
                  >
                    <LyricsIcon size={14} /> Lyrics
                  </button>
                  <button
                    type="button"
                    classList={{ active: sidePanelTab() === "queue" }}
                    onClick={() => setSidePanelTab("queue")}
                  >
                    <QueueIcon size={14} /> Up Next
                  </button>
                </div>
                <Show when={sidePanelTab() === "lyrics"}>
                  <button
                    type="button"
                    classList={{ "lyrics-mini-chip": true, active: osdLyricsOpen() }}
                    onClick={() => void toggleOsdLyrics()}
                    title="Toggle Always-on-Top Floating Desktop Lyrics"
                  >
                    Float OSD
                  </button>
                </Show>
              </div>

              <div class="sidepanel-body">
                <Show when={sidePanelTab() === "queue"}>
                  <Show when={currentTrack()}>
                    <div class="queue-section-label">Now Playing</div>
                    <div class="track-row active">
                      <TrackArt
                        class="row-thumb"
                        url={currentTrack()!.thumbnailUrl}
                        videoId={currentTrack()!.videoId}
                        title={currentTrack()!.title}
                        size={120}
                      />
                      <div class="row-text">
                        <div class="row-title">{currentTrack()!.title}</div>
                        <div class="row-sub">{currentTrack()!.artist}</div>
                      </div>
                    </div>
                  </Show>

                  <div class="queue-section-label">
                    Playing Next ({queue().length})
                  </div>
                  <Show
                    when={queue().length > 0}
                    fallback={
                      <p class="secondary" style={{ "font-size": "12.5px", padding: "6px" }}>
                        Play a track to generate an Up Next YouTube Music radio queue, or click + on any song.
                      </p>
                    }
                  >
                    <div class="track-list">
                      <For each={queue()}>
                        {(item, idx) => (
                          <div
                            class="track-row"
                            onContextMenu={(e) => openTrackMenu(item, e)}
                            onClick={() => {
                              const rest = queue().slice(idx() + 1);
                              setQueue(rest);
                              void playTrack(item, { keepQueue: rest.length > 0 });
                            }}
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
                            <span class="row-duration">{item.duration ?? ""}</span>
                            <button
                              type="button"
                              class="row-icon-btn"
                              title="Track Options"
                              onClick={(e) => openTrackMenu(item, e)}
                            >
                              <MoreDotsIcon size={14} />
                            </button>
                          </div>
                        )}
                      </For>
                    </div>
                  </Show>
                </Show>

                <Show when={sidePanelTab() === "lyrics"}>
                  <LyricsView
                    lyrics={lyrics()}
                    loading={lyricsLoading()}
                    positionMs={audioState().positionMs}
                    variant="panel"
                    onSeekMs={(ms) => void audioSeekMs(ms)}
                  />
                </Show>
              </div>
            </aside>
          </Show>
        </div>

        {/* Floating Apple Music Bottom Dock */}
        <div class="floating-dock-anchor">
          <footer
            class="floating-player-dock"
            onContextMenu={(e) => {
              const cur = currentTrack();
              if (cur) openTrackMenu(cur, e);
            }}
          >
            <div class="dock-left">
              <button
                type="button"
                class="dock-art-btn"
                onClick={() => setFullscreenOpen(true)}
                title="Open Fullscreen Now Playing (F)"
              >
                <TrackArt
                  url={currentTrack()?.thumbnailUrl}
                  videoId={currentTrack()?.videoId}
                  title={currentTrack()?.title ?? "FungChord"}
                  size={160}
                  loading="eager"
                />
              </button>
              <div
                class="dock-meta"
                onClick={() => {
                  if (typeof window !== "undefined" && window.innerWidth <= 900) {
                    setFullscreenOpen(true);
                  }
                }}
              >
                <div class="dock-title-row">
                  <div class="dock-title">
                    {currentTrack()?.title ?? "Not Playing"}
                  </div>
                  <Show when={currentTrack()}>
                    <button
                      type="button"
                      class="dock-icon-btn dock-more-btn"
                      title="Track Options"
                      onClick={(e) => {
                        e.stopPropagation();
                        currentTrack() && openTrackMenu(currentTrack()!, e);
                      }}
                    >
                      <MoreDotsIcon size={14} />
                    </button>
                  </Show>
                </div>
                <div class="dock-sub">
                  {resolvingTrack()
                    ? "Resolving audio stream..."
                    : currentTrack()?.artist ?? "Select any track to start listening"}
                </div>
                <Show when={statusError()}>
                  <div class="dock-error-banner" title={statusError()}>
                    {statusError()}
                  </div>
                </Show>
              </div>
            </div>

            <div class="dock-center">
              <div class="dock-controls">
                <button
                  type="button"
                  class="dock-icon-btn"
                  onClick={() => void playPrevTrack()}
                  title="Previous (Ctrl+Left)"
                >
                  <PrevIcon size={15} />
                </button>
                <button
                  type="button"
                  class="dock-play-btn"
                  onClick={() => void togglePlayPause()}
                  title="Play / Pause (Space)"
                >
                  {audioState().isPlaying && !audioState().isPaused ? (
                    <PauseIcon size={15} />
                  ) : (
                    <PlayIcon size={15} />
                  )}
                </button>
                <button
                  type="button"
                  class="dock-icon-btn"
                  onClick={() => void playNextInQueue()}
                  title="Next (Ctrl+Right)"
                >
                  <NextIcon size={15} />
                </button>
              </div>
              <div class="dock-scrub">
                <span>{formatMs(audioState().positionMs)}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, activeDurationMs())}
                  value={Math.min(audioState().positionMs, Math.max(1, activeDurationMs()))}
                  onInput={(e) => void audioSeekMs(Number(e.currentTarget.value))}
                />
                <span>{activeDurationMs() > 0 ? formatMs(activeDurationMs()) : "--:--"}</span>
              </div>
            </div>

            <div class="dock-right">
              <VolumeIcon size={15} />
              <input
                class="dock-volume"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={dsp().volume}
                onInput={(e) => void applyDsp({ volume: Number(e.currentTarget.value) })}
              />
              <Show when={currentTrack() && currentTrack()!.videoId && !currentTrack()!.videoId.startsWith("local:")}>
                <button
                  type="button"
                  class="dock-icon-btn"
                  disabled={downloadingVideoId() === currentTrack()!.videoId}
                  onClick={() => void handleDownloadTrack(currentTrack()!)}
                  title={
                    downloadingVideoId() === currentTrack()!.videoId
                      ? "Downloading..."
                      : "Download Track to Configured Folder"
                  }
                >
                  <DownloadIcon size={15} />
                </button>
              </Show>
              <button
                type="button"
                classList={{
                  "dock-icon-btn": true,
                  active: sidePanelOpen() && sidePanelTab() === "lyrics",
                }}
                onClick={() => openPanelTab("lyrics")}
                title="Lyrics (Ctrl+L)"
              >
                <LyricsIcon size={15} />
              </button>
              <Show when={sleepTimerMode() !== "off"}>
                <button
                  type="button"
                  class="lyrics-mini-chip active"
                  onClick={() => {
                    navigate("settings");
                    setSettingsSection("Playback");
                  }}
                  title="Sleep Timer Active — click to manage"
                >
                  {sleepRemainingLabel() || "Sleep"}
                </button>
              </Show>
              <button
                type="button"
                classList={{
                  "dock-icon-btn": true,
                  active: sidePanelOpen() && sidePanelTab() === "queue",
                }}
                onClick={() => openPanelTab("queue")}
                title="Up Next Queue (Ctrl+U)"
              >
                <QueueIcon size={15} />
              </button>
              <button
                type="button"
                class="dock-icon-btn"
                onClick={() => setFullscreenOpen(true)}
                title="Fullscreen Now Playing (F)"
              >
                <ExpandIcon size={14} />
              </button>
              <Show when={audioState().isPlaying}>
                <button
                  type="button"
                  class="pill-btn"
                  style={{ padding: "4px 10px", "font-size": "11px" }}
                  onClick={async () => {
                    manualStopLock = true;
                    setAudioState(await audioStop());
                  }}
                >
                  Stop
                </button>
              </Show>
            </div>
          </footer>
        </div>

        {/* Mobile Bottom Navigation Bar (shown automatically on phones <= 768px / Android) */}
        <nav class="mobile-bottom-nav" aria-label="Mobile Navigation">
          <button type="button" classList={{ "mobile-nav-btn": true, active: page() === "home" }} onClick={() => navigate("home")}>
            <HomeIcon size={22} /><span>Home</span>
          </button>
          <button type="button" classList={{ "mobile-nav-btn": true, active: page() === "explore" }} onClick={() => navigate("explore")}>
            <NewGridIcon size={22} /><span>Explore</span>
          </button>
          <button type="button" classList={{ "mobile-nav-btn": true, active: page() === "radio" }} onClick={() => navigate("radio")}>
            <RadioIcon size={22} /><span>Radio</span>
          </button>
          <button type="button" classList={{ "mobile-nav-btn": true, active: page() === "library" }} onClick={() => navigate("library")}>
            <LibraryStackIcon size={22} /><span>Library</span>
          </button>
          <button type="button" classList={{ "mobile-nav-btn": true, active: page() === "search" || (page() === "artist" && artistOriginTab() === "search") }} onClick={() => navigate("search")}>
            <SearchIcon size={22} /><span>Search</span>
          </button>
        </nav>
      </div>

      {/* Fullscreen Now Playing Overlay */}
      <FullscreenPlayer
        open={fullscreenOpen()}
        layout={fullscreenLayout()}
        onChangeLayout={setFullscreenLayout}
        onClose={() => setFullscreenOpen(false)}
        track={currentTrack()}
        audioState={audioState()}
        lyrics={lyrics()}
        lyricsLoading={lyricsLoading()}
        videoUrl={resolvedPlayback()?.proxiedVideoUrl ?? null}
        volume={dsp().volume}
        onTogglePlay={() => void togglePlayPause()}
        onPrev={() => void playPrevTrack()}
        onNext={() => void playNextInQueue()}
        onSeekMs={(ms) => void audioSeekMs(ms)}
        onVolumeChange={(v) => void applyDsp({ volume: v })}
        sourceLabel={`Playing from ${pageTitle()}`}
        liked={Boolean(
          currentTrack()?.videoId && likedTrackIds().includes(currentTrack()!.videoId)
        )}
        onToggleLike={() => {
          const cur = currentTrack();
          if (cur) toggleLikeTrack(cur);
        }}
        onOpenArtist={() => {
          const cur = currentTrack();
          if (!cur?.artist) return;
          setFullscreenOpen(false);
          const artistQuery = cur.artist.replace(/\s*-\s*Topic$/i, "").trim();
          void (async () => {
            try {
              const hits = await ytSearchSongs(artistQuery, "artists");
              const firstArtist = hits.find((h) => Boolean(h.browseId));
              await openArtistPage(
                firstArtist?.browseId ?? null,
                artistQuery,
                firstArtist?.thumbnailUrl ?? cur.thumbnailUrl
              );
            } catch {
              await openArtistPage(null, artistQuery, cur.thumbnailUrl);
            }
          })();
        }}
        onOpenAlbum={() => {
          const cur = currentTrack();
          if (!cur) return;
          setFullscreenOpen(false);
          if (cur.browseId) {
            void openArtistPage(cur.browseId, cur.title, cur.thumbnailUrl);
          } else {
            setSearchQuery(`${cur.title} ${cur.artist}`);
            navigate("search");
            void runSearch("albums");
          }
        }}
        onAddToPlaylist={(e) => {
          const cur = currentTrack();
          if (cur) openTrackMenu(cur, e);
        }}
        onStartRadio={() => {
          const cur = currentTrack();
          if (cur) {
            setFullscreenOpen(false);
            void startTrackRadio(cur);
          }
        }}
        onPlayNext={() => {
          const cur = currentTrack();
          if (cur) playNextTrackInQueue(cur);
        }}
        onAddToQueue={() => {
          const cur = currentTrack();
          if (cur) {
            addToQueue(cur);
            showActionToast("Added to queue");
          }
        }}
        downloaded={Boolean(
          currentTrack()?.videoId &&
            downloadedFiles().some((f) => f.filePath.includes(currentTrack()!.videoId))
        )}
        onDownload={() => {
          const cur = currentTrack();
          if (cur) {
            void handleDownloadTrack(cur);
            showActionToast(`Downloading "${cur.title}"...`);
          }
        }}
        onDeleteDownload={() => {
          const cur = currentTrack();
          if (!cur?.videoId) return;
          const match = downloadedFiles().find((f) => f.filePath.includes(cur.videoId));
          if (match) {
            void downloadsDeleteFile(match.filePath).then(() => refreshDownloadsList(downloadsDir()));
            showActionToast("Deleted from Downloads");
          }
        }}
        onOpenSongInfo={() => {
          const cur = currentTrack();
          if (cur) setSongInfoTrack(cur);
        }}
        sleepTimerLabel={sleepRemainingLabel()}
        onCycleSleepTimer={() => {
          const m = sleepTimerMode();
          if (m === "off") {
            setSleepTimer("timer", 15);
            showActionToast("Sleep timer: 15 min");
          } else if (m === "timer") {
            setSleepTimer("track");
            showActionToast("Sleep timer: End of track");
          } else {
            setSleepTimer("off");
            showActionToast("Sleep timer off");
          }
        }}
        queue={queue()}
        onPlayQueueIndex={(idx) => {
          const q = queue();
          const chosen = q[idx];
          if (!chosen) return;
          const rest = q.slice(idx + 1);
          setQueue(rest);
          void playTrack(chosen, { keepQueue: rest.length > 0 });
        }}
        autoAdvance={autoAdvanceEnabled()}
        onToggleAutoAdvance={() => setAutoAdvanceEnabled((v) => !v)}
        crossfadeSecs={crossfadeSecs()}
        onCycleCrossfade={() => setCrossfadeSecs((v) => (v === 0 ? 4 : v === 4 ? 8 : 0))}
        onShuffleQueue={() => {
          setQueue((prev) => {
            const copy = [...prev];
            for (let i = copy.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [copy[i], copy[j]] = [copy[j], copy[i]];
            }
            return copy;
          });
          showActionToast("Queue shuffled");
        }}
        audioDeviceLabel={isAndroidRuntime() ? "Android Audio" : audioState().deviceName || "Audio"}
      />

      {/* Quick Search Ctrl+K & Shortcuts Help Ctrl+/ */}
      <QuickSearchModal
        open={quickSearchOpen()}
        query={searchQuery()}
        results={searchResults()}
        loading={searchLoading()}
        onClose={() => setQuickSearchOpen(false)}
        onQueryChange={setSearchQuery}
        onSubmitSearch={() => void runSearch("all")}
        onPlayTrack={(t) => {
          if (t.kind === "artist") {
            navigate("search");
          }
          void openSearchItem(t);
        }}
        onQueueTrack={addToQueue}
      />

      <ShortcutsModal
        open={shortcutsOpen()}
        onClose={() => setShortcutsOpen(false)}
      />

      <NewPlaylistModal
        open={newPlaylistOpen()}
        onClose={() => setNewPlaylistOpen(false)}
        onCreate={(name) => createPlaylist(name, currentTrack() ? [currentTrack()!] : [])}
      />

      <ImportSpotifyModal
        open={importPlaylistOpen()}
        onClose={() => setImportPlaylistOpen(false)}
        onImportByQuery={(name, q) => void importPlaylistByQuery(name, q)}
      />

      {/* Add Music Source Addon Modal */}
      <Show when={addSourceModalOpen()}>
        <div
          class="modal-backdrop"
          onClick={() => !addonTesting() && setAddSourceModalOpen(false)}
        >
          <div class="addon-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 class="addon-modal-title">Add a source</h3>
            <input
              type="text"
              class="addon-input"
              value={addonUrlInput()}
              onInput={(e) => {
                setAddonUrlInput(e.currentTarget.value);
                setAddonTestResult(null);
              }}
              placeholder="Addon URL"
              autofocus
            />
            <p class="addon-modal-desc">
              An addon server — FungChord asks it over plain HTTP and runs no code from it. A compatible module index also works and is stored as one.
            </p>
            <input
              type="text"
              class="addon-input"
              value={addonNameInput()}
              onInput={(e) => setAddonNameInput(e.currentTarget.value)}
              placeholder="Name (optional)"
            />
            <Show when={addonTestResult()}>
              {(res) => (
                <div classList={{ "addon-test-status": true, ok: res().ok, err: !res().ok }}>
                  {res().message}
                </div>
              )}
            </Show>
            <div class="addon-modal-actions">
              <button
                type="button"
                class="addon-text-btn muted"
                disabled={addonTesting()}
                onClick={() => setAddSourceModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                class="addon-text-btn"
                disabled={addonTesting() || !addonUrlInput().trim()}
                onClick={() => void handleTestAddonUrl()}
              >
                {addonTesting() ? "Testing..." : "Test"}
              </button>
              <button
                type="button"
                class="addon-text-btn"
                disabled={addonTesting() || !addonUrlInput().trim()}
                onClick={() => void handleSaveAddonSource()}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      </Show>

      {/* Add Custom Lyrics Provider Modal */}
      <Show when={addLyricsProvOpen()}>
        <div
          class="modal-backdrop"
          onClick={() => !lyricsProvTesting() && setAddLyricsProvOpen(false)}
        >
          <div class="addon-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 class="addon-modal-title">Add lyrics provider</h3>
            <input
              type="text"
              class="addon-input"
              value={lyricsProvNameInput()}
              onInput={(e) => setLyricsProvNameInput(e.currentTarget.value)}
              placeholder="Provider Name (e.g. My Lyrics Mirror)"
              autofocus
            />
            <input
              type="text"
              class="addon-input"
              value={lyricsProvUrlInput()}
              onInput={(e) => {
                setLyricsProvUrlInput(e.currentTarget.value);
                setLyricsProvTestResult(null);
              }}
              placeholder="https://example.com/lyrics?title={title}&artist={artist}"
            />
            <p class="addon-modal-desc">
              Supports {"{title}"}, {"{artist}"}, and {"{duration}"} placeholders (or auto query parameters) returning TTML, LRC, JSON, or plain text.
            </p>
            <Show when={lyricsProvTestResult()}>
              {(res) => (
                <div classList={{ "addon-test-status": true, ok: res().ok, err: !res().ok }}>
                  {res().message}
                </div>
              )}
            </Show>
            <div class="addon-modal-actions">
              <button
                type="button"
                class="addon-text-btn muted"
                disabled={lyricsProvTesting()}
                onClick={() => setAddLyricsProvOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                class="addon-text-btn"
                disabled={lyricsProvTesting() || !lyricsProvUrlInput().trim()}
                onClick={() => void handleTestLyricsProvider()}
              >
                {lyricsProvTesting() ? "Testing..." : "Test"}
              </button>
              <button
                type="button"
                class="addon-text-btn"
                disabled={lyricsProvTesting() || !lyricsProvUrlInput().trim()}
                onClick={handleSaveLyricsProvider}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      </Show>

      {/* Liquid Glass Track Context Menu (Right-click / 3-dots) & Song Info Modal */}
      <TrackContextMenu
        menu={trackContextMenu()}
        liked={Boolean(
          trackContextMenu()?.track.videoId &&
            likedTrackIds().includes(trackContextMenu()!.track.videoId)
        )}
        disliked={Boolean(
          trackContextMenu()?.track.videoId &&
            dislikedTrackIds().includes(trackContextMenu()!.track.videoId)
        )}
        playlists={playlists()}
        onClose={() => setTrackContextMenu(null)}
        onLike={toggleLikeTrack}
        onDislike={toggleDislikeTrack}
        onShare={(t) => void shareTrackLink(t)}
        onAddToPlaylist={(plId, t) => {
          addTrackToPlaylist(plId, t);
          showActionToast("Added to playlist");
        }}
        onCreatePlaylistWithTrack={(name, t) => {
          createPlaylist(name, [t]);
          showActionToast(`Created "${name}" & added song`);
        }}
        onStartRadio={(t) => void startTrackRadio(t)}
        onPlayNext={playNextTrackInQueue}
        onAddToQueue={(t) => {
          addToQueue(t);
          showActionToast("Added to queue");
        }}
        onDownload={(t) => {
          void handleDownloadTrack(t);
          showActionToast(`Downloading "${t.title}"...`);
        }}
        onSongInfo={setSongInfoTrack}
      />

      <SongInfoModal
        track={songInfoTrack()}
        currentTrackId={currentTrack()?.videoId}
        audioState={audioState()}
        resolvedPlayback={resolvedPlayback()}
        onClose={() => setSongInfoTrack(null)}
        onShare={(t) => void shareTrackLink(t)}
        onDownload={(t) => void handleDownloadTrack(t)}
      />

      <Show when={actionToast()}>
        <div class="action-toast">{actionToast()}</div>
      </Show>

      {/* Software Update dialog, mirroring BitChord original: once-per-launch
          frosted alert, what's-new notes, hairline stacked actions. */}
      <Show when={updateNotifEnabled() && !updateBannerDismissed() && updateInfo()?.updateAvailable}>
        <div class="update-scrim" onClick={() => setUpdateBannerDismissed(true)}>
          <div class="update-alert" role="alertdialog" aria-label="Software Update" onClick={(e) => e.stopPropagation()}>
            <div class="update-alert-body">
              <div class="update-alert-title">Software Update</div>
              <div class="update-alert-text">
                {updateInstalling()
                  ? `Downloading FungChord v${updateInfo()!.latestVersion}...`
                  : updateError()
                    ? `The update to FungChord v${updateInfo()!.latestVersion} could not be completed.`
                    : `FungChord v${updateInfo()!.latestVersion} is available${updateInfo()!.assetSizeBytes ? ` (${(updateInfo()!.assetSizeBytes! / 1048576).toFixed(1)} MB)` : ""}.`}
              </div>
              <Show when={updateInstalling() || updateError()}>
                <div class="update-hairline-track">
                  <div class="update-hairline-fill" style={{ width: `${updateProgress()?.percent ?? 0}%` }} />
                </div>
              </Show>
              <Show when={updateError()}><div class="update-alert-err">{updateError()}</div></Show>
              <Show when={updateInfo()!.releaseNotes}>
                <div class="update-alert-rule" />
                <div class="update-whats-new">What's New</div>
                <div class="update-notes">{updateInfo()!.releaseNotes}</div>
              </Show>
            </div>
            <div class="update-alert-rule" />
            <Show when={updateInstalling()} fallback={
              <>
                <Show when={updateInfo()!.downloadUrl} fallback={
                  <button class="update-action strong" onClick={() => void openExternalUrl(updateInfo()!.releaseUrl)}>Open Releases Page</button>
                }>
                  <button class="update-action strong" onClick={() => void installAvailableUpdate(updateInfo())}>
                    {updateError() ? "Try Again" : "Download Now"}
                  </button>
                </Show>
                <div class="update-alert-rule" />
                <button class="update-action" onClick={() => setUpdateBannerDismissed(true)}>Remind Me Later</button>
              </>
            }>
              <button class="update-action" onClick={() => { void appCancelUpdate(); setUpdateInstalling(false); }}>Cancel</button>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}

export default App;

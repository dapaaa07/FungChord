import { invoke } from "@tauri-apps/api/core";
import { mobileAudio } from "./mobileAudio";

export const isAndroidRuntime = (): boolean =>
  typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

export interface EngineStatus {
  version: string;
  platform: string;
  uiStack: string;
  videoBackend: string;
  streamProxyUrl: string;
}

export interface AudioDeviceInfo {
  id: string;
  name: string;
  isDefault: boolean;
  defaultSampleRateHz: number | null;
  defaultChannels: number | null;
  supportedModes: AudioOutputMode[];
}

export interface TrackProbeResult {
  codec: string;
  sampleRateHz: number | null;
  channels: number | null;
  bitsPerSample: number | null;
  durationSecs: number | null;
  isLossless: boolean;
}

export type AudioOutputMode = "shared" | "wasapi_exclusive" | "asio";

export interface AudioPipelineState {
  isPlaying: boolean;
  isPaused: boolean;
  isBuffering: boolean;
  title: string | null;
  artist: string | null;
  positionMs: number;
  durationMs: number | null;
  sourceCodec: string | null;
  sourceSampleRateHz: number | null;
  sourceChannels: number | null;
  sourceBitsPerSample: number | null;
  sourceIsLossless: boolean | null;
  outputSampleRateHz: number | null;
  outputBitsPerSample: number | null;
  outputIsFloat: boolean | null;
  deviceName: string | null;
  requestedMode: AudioOutputMode;
  effectiveMode: AudioOutputMode;
  bitPerfectRequested: boolean;
  bitPerfectActive: boolean;
  dspBypass: boolean;
  resampling: boolean;
  loudnessGainDb: number;
  fallbackReason: string | null;
  lastError: string | null;
}

export interface DspSettings {
  volume: number;
  muted: boolean;
  bitPerfect: boolean;
  eqEnabled: boolean;
  preampDb: number;
  bandGainsDb: number[];
  spatialEnabled: boolean;
  loudnessNormEnabled: boolean;
  targetLufs: number;
  playbackSpeed: number;
}

export type SearchFilter =
  | "all"
  | "songs"
  | "videos"
  | "albums"
  | "artists"
  | "playlists";

export interface SearchTrackResult {
  videoId: string;
  title: string;
  artist: string;
  duration: string | null;
  thumbnailUrl: string | null;
  subtitle?: string | null;
  browseId?: string | null;
  playlistId?: string | null;
  kind?: string | null;
}

export interface HomeShelf {
  title: string;
  items: SearchTrackResult[];
}

export interface MoodGenreTile {
  title: string;
  colorHex: string;
  browseId: string;
  params: string | null;
}

export interface MoodGenreSection {
  title: string;
  items: MoodGenreTile[];
}

export interface SearchSuggestionsResult {
  queries: string[];
  items: SearchTrackResult[];
}

export interface ArtistPageResult {
  browseId: string;
  name: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  subscribers: string | null;
  monthlyListeners: string | null;
  description: string | null;
  topSongs: SearchTrackResult[];
  shelves: HomeShelf[];
}

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface LyricsResult {
  found: boolean;
  source: string;
  trackName: string;
  artistName: string;
  instrumental: boolean;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  lines: LyricLine[];
  wordSynced?: boolean;
}

export interface LyricsProviderConfig {
  id: string;
  name: string;
  kind: "builtin" | "custom";
  enabled: boolean;
  url?: string | null;
  detail?: string;
  wordSynced?: boolean;
}

export interface LyricsProviderTestResult {
  ok: boolean;
  lineCount: number;
  synced: boolean;
  message: string;
}

export type PlayerClientProfile =
  | "auto"
  | "vision_os"
  | "web_remix"
  | "android"
  | "android_vr"
  | "ios";

export interface StreamFormatInfo {
  itag: number;
  mimeType: string;
  bitrate: number | null;
  audioSampleRate: string | null;
  audioChannels: number | null;
  width: number | null;
  height: number | null;
  contentLength: string | null;
  loudnessDb: number | null;
  directUrl: string | null;
  hasSignatureCipher: boolean;
  isAudio: boolean;
}

export interface PlayerResolveResult {
  videoId: string;
  clientUsed: string;
  playabilityStatus: string;
  playabilityReason: string | null;
  title: string | null;
  author: string | null;
  lengthSeconds: string | null;
  audioFormats: StreamFormatInfo[];
  videoFormats: StreamFormatInfo[];
  mediaHeaders: Record<string, string>;
  resolveMs: number;
}

export interface PoTokenPair {
  visitorData: string;
  videoId: string;
  playerRequestPoToken: string;
  streamingDataPoToken: string;
  mintDurationMs: number;
}

export type AudioQuality = "low" | "medium" | "high" | "lossless";

export interface AddonQualityOption {
  value: string;
  label: string;
}

export interface AddonSourceConfig {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  pickedQuality?: string | null;
  version?: string;
  supportsLossless?: boolean;
  qualityOptions?: AddonQualityOption[];
}

export interface AddonTestResult {
  ok: boolean;
  normalizedUrl: string;
  id: string;
  name: string;
  version: string;
  resources: string[];
  trackCountProbe: number | null;
  supportsLossless: boolean;
  qualityOptions: AddonQualityOption[];
  message: string;
}

export interface SourceResolutionMeta {
  sourceKind: string;
  sourceName: string;
  codec: string;
  kbps: number | null;
  bitDepth: number | null;
  sampleRateHz: number | null;
  isLossless: boolean;
  qualityLabel: string;
  fallbackReason?: string | null;
}

export interface YtResolvedPlayback {
  player: PlayerResolveResult;
  poToken: PoTokenPair | null;
  proxiedAudioUrl: string | null;
  proxiedAudioFallbackUrls?: string[];
  proxiedVideoUrl: string | null;
  resolvedSource?: SourceResolutionMeta | null;
  cachedFilePath?: string | null;
}

export interface YtSessionStatus {
  signedIn: boolean;
  hasSapisid: boolean;
  accountName: string | null;
  avatarUrl: string | null;
}

export const getEngineStatus = () => invoke<EngineStatus>("get_engine_status");
export const listAudioDevices = () => invoke<AudioDeviceInfo[]>("list_audio_devices");
export const probeLocalAudio = (path: string) =>
  invoke<TrackProbeResult>("probe_local_audio", { path });

export const audioGetState = async (): Promise<AudioPipelineState> =>
  isAndroidRuntime()
    ? mobileAudio.getState()
    : invoke<AudioPipelineState>("audio_get_state");

export async function audioPlayUrl(
  url: string,
  title?: string | null,
  artist?: string | null,
  loudnessDb?: number | null,
  durationHintMs?: number | null
): Promise<AudioPipelineState> {
  if (isAndroidRuntime()) {
    return mobileAudio.playUrl(url, title, artist, durationHintMs);
  }
  await invoke<void>("audio_play_url", {
    url,
    title: title ?? null,
    artist: artist ?? null,
    loudnessDb: loudnessDb ?? null,
    durationHintMs: durationHintMs ?? null,
  });
  return audioGetState();
}

export async function audioPlayFile(
  path: string,
  title?: string | null,
  artist?: string | null
): Promise<AudioPipelineState> {
  if (isAndroidRuntime()) {
    return mobileAudio.getState();
  }
  await invoke<void>("audio_play_file", {
    path,
    title: title ?? null,
    artist: artist ?? null,
  });
  return audioGetState();
}

export async function audioPause(): Promise<AudioPipelineState> {
  if (isAndroidRuntime()) {
    return mobileAudio.pause();
  }
  await invoke<void>("audio_pause");
  return audioGetState();
}

export async function audioResume(): Promise<AudioPipelineState> {
  if (isAndroidRuntime()) {
    return mobileAudio.resume();
  }
  await invoke<void>("audio_resume");
  return audioGetState();
}

export async function audioStop(): Promise<AudioPipelineState> {
  if (isAndroidRuntime()) {
    return mobileAudio.stop();
  }
  await invoke<void>("audio_stop");
  return audioGetState();
}

export async function audioSeekMs(ms: number): Promise<AudioPipelineState> {
  const cleanMs = Math.max(0, Math.round(ms));
  if (isAndroidRuntime()) {
    return mobileAudio.seekMs(cleanMs);
  }
  await invoke<void>("audio_seek_ms", { ms: cleanMs });
  return audioGetState();
}

export async function audioSetOutputConfig(
  mode: AudioOutputMode,
  deviceName?: string | null
): Promise<AudioPipelineState> {
  await invoke<void>("audio_set_output_config", {
    deviceName: deviceName ?? null,
    mode,
  });
  return audioGetState();
}

export const audioGetDsp = () => invoke<DspSettings>("audio_get_dsp");

export async function audioUpdateDsp(settings: DspSettings): Promise<DspSettings> {
  if (isAndroidRuntime()) {
    mobileAudio.applyDsp(settings);
  }
  await invoke<void>("audio_update_dsp", { settings });
  return audioGetDsp();
}

export const audioSetFadeGain = async (gain: number): Promise<void> => {
  if (isAndroidRuntime()) {
    mobileAudio.setFadeGain(gain);
    return;
  }
  return invoke<void>("audio_set_fade_gain", { gain });
};

export const ytSessionStatus = () => invoke<YtSessionStatus>("yt_session_status");
export const ytOpenSignin = () => invoke<void>("yt_open_signin");
export const ytSetCookie = (cookie: string) =>
  invoke<YtSessionStatus>("yt_set_cookie", { cookie });
export const ytCompleteSignin = () => invoke<YtSessionStatus>("yt_complete_signin");
export const ytSignout = () => invoke<YtSessionStatus>("yt_signout");

export interface YtDeviceCode {
  userCode: string;
  verificationUrl: string;
  expiresInSecs: number;
  intervalSecs: number;
}

export interface YtDevicePoll {
  status: "pending" | "signed_in";
  session: YtSessionStatus | null;
}

export const ytDeviceStart = () => invoke<YtDeviceCode>("yt_device_start");
export const ytDevicePoll = () => invoke<YtDevicePoll>("yt_device_poll");
export const ytDeviceCancel = () => invoke<void>("yt_device_cancel");

export const ytSearchSongs = (query: string, filter: SearchFilter = "all") =>
  invoke<SearchTrackResult[]>("yt_search_songs", { query, filter });

export const ytGetSearchSuggestions = (input: string) =>
  invoke<SearchSuggestionsResult>("yt_get_search_suggestions", { input });

export const ytGetHomeShelves = (browseId?: string) =>
  invoke<HomeShelf[]>("yt_get_home_shelves", { browseId: browseId ?? null });

export const ytGetUpNext = (videoId: string) =>
  invoke<SearchTrackResult[]>("yt_get_up_next", { videoId });

export const ytGetArtistPage = (browseId: string) =>
  invoke<ArtistPageResult>("yt_get_artist_page", { browseId });

export const fetchArtworkDataUrl = (url: string) =>
  invoke<string>("fetch_artwork_data_url", { url });

export const ytGetMoodsAndGenres = () =>
  invoke<MoodGenreSection[]>("yt_get_moods_and_genres");

export const ytBrowseCategoryTracks = (
  browseId: string,
  params?: string | null,
  fallbackQuery?: string | null
) =>
  invoke<SearchTrackResult[]>("yt_browse_category_tracks", {
    browseId,
    params: params ?? null,
    fallbackQuery: fallbackQuery ?? null,
  });

export const ytMintPoToken = (videoId: string) =>
  invoke<PoTokenPair>("yt_mint_potoken", { videoId });

export const sourceTestAddon = (url: string) =>
  invoke<AddonTestResult>("source_test_addon", { url });

export const ytResolveAndProxy = (
  videoId: string,
  clientProfile: PlayerClientProfile,
  usePotoken: boolean,
  options?: {
    title?: string | null;
    artist?: string | null;
    durationSec?: number | null;
    quality?: AudioQuality;
    jiosaavnEnabled?: boolean;
    addons?: AddonSourceConfig[];
    spatialEnabled?: boolean;
    potatoMode?: boolean;
    cacheLimitMb?: number;
  }
) =>
  invoke<YtResolvedPlayback>("yt_resolve_and_proxy", {
    videoId,
    clientProfile,
    usePotoken,
    title: options?.title ?? null,
    artist: options?.artist ?? null,
    durationSec: options?.durationSec ?? null,
    quality: options?.quality ?? "lossless",
    jiosaavnEnabled: options?.jiosaavnEnabled ?? true,
    addons: options?.addons ?? [],
    spatialEnabled: options?.spatialEnabled ?? false,
    potatoMode: options?.potatoMode ?? false,
    cacheLimitMb: options?.cacheLimitMb ?? 512,
  });

export interface PerfTrimResult {
  potatoMode: boolean;
  clearedStreamTickets: number;
  botguardClosed: boolean;
  workingSetTrimmed: boolean;
}

export interface ProcessPerfMetrics {
  workingSetMb: number;
  peakWorkingSetMb: number;
  privateMb: number;
  uptimeSecs: number;
}

export const perfApplyMode = (potatoMode: boolean, darkTheme?: boolean) =>
  invoke<PerfTrimResult>("perf_apply_mode", {
    potatoMode,
    darkTheme: darkTheme ?? null,
  });

export const perfGetMetrics = () =>
  invoke<ProcessPerfMetrics>("perf_get_metrics");

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseTitle: string;
  releaseNotes: string;
  releaseUrl: string;
  publishedAt: string | null;
  downloadUrl: string | null;
  assetName: string | null;
  assetSizeBytes: number | null;
  assetSha256: string | null;
  checkError: string | null;
}

export interface UpdateProgressEvent {
  stage: "downloading" | "installing" | "error";
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  message: string;
}

export const appCheckUpdate = (repo?: string | null) =>
  invoke<AppUpdateInfo>("app_check_update", { repo: repo ?? null });

export const appDownloadAndInstallUpdate = (info: AppUpdateInfo) =>
  invoke<string>("app_download_and_install_update", {
    downloadUrl: info.downloadUrl,
    assetName: info.assetName,
    assetSizeBytes: info.assetSizeBytes,
    assetSha256: info.assetSha256,
  });

export const appCancelUpdate = () => invoke<void>("app_cancel_update");

export const openExternalUrl = (url: string) =>
  invoke<void>("open_external_url", { url });

export const lyricsGet = (
  title: string,
  artist: string,
  durationMs?: number | null,
  providers?: LyricsProviderConfig[]
) =>
  invoke<LyricsResult>("lyrics_get", {
    title,
    artist,
    durationMs: durationMs ?? null,
    providers: providers ?? null,
  });

export const lyricsTestProvider = (name: string, url: string) =>
  invoke<LyricsProviderTestResult>("lyrics_test_provider", { name, url });

export const lyricsTranslate = (lines: string[], targetLang: string) =>
  invoke<string[]>("lyrics_translate", { lines, targetLang });

export interface CrossQueueItem {
  videoId: string;
  title: string;
  artist: string;
  duration?: string | null;
  thumbnailUrl?: string | null;
}

export interface CrossControlPlaybackSnapshot {
  title: string | null;
  artist: string | null;
  thumbnailUrl: string | null;
  videoId: string | null;
  isPlaying: boolean;
  isPaused: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  playbackSpeed: number;
  queue: CrossQueueItem[];
}

export interface CrossControlStatus {
  running: boolean;
  port: number;
  urls: string[];
  connectedClients: number;
  lastError: string | null;
}

export interface CrossControlCommand {
  action: string;
  value?: unknown;
}

export const crossControlStatus = () =>
  invoke<CrossControlStatus>("cross_control_status");
export const crossControlStart = (port?: number | null) =>
  invoke<CrossControlStatus>("cross_control_start", { port: port ?? null });
export const crossControlStop = () =>
  invoke<CrossControlStatus>("cross_control_stop");
export const crossControlUpdateState = (snapshot: CrossControlPlaybackSnapshot) =>
  invoke<void>("cross_control_update_state", { snapshot });

export const osSetTrayBehavior = (minimizeToTray: boolean) =>
  invoke<void>("os_set_tray_behavior", { minimizeToTray });
export const osSetMediaKeys = (enabled: boolean) =>
  invoke<void>("os_set_media_keys", { enabled });

export const osdLyricsToggle = (open: boolean) =>
  invoke<boolean>("osd_lyrics_toggle", { open });
export const osdLyricsUpdate = (payload: {
  title: string;
  artist: string;
  line: string;
  nextLine: string;
  isPlaying: boolean;
}) => invoke<void>("osd_lyrics_update", { payload });

export const setWindowTheme = (dark: boolean) =>
  invoke<void>("set_window_theme", { dark });

export interface SpotifySessionStatus {
  connected: boolean;
  spDc?: string | null;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  owner: string | null;
  imageUrl: string | null;
}

export interface SpotifyTrack {
  id: string;
  title: string;
  artist: string;
  album: string | null;
  durationMs: number;
  imageUrl: string | null;
}

export interface DiscordRpcStatus {
  connected: boolean;
  mode: string;
  message: string;
}

export interface DiscordPresenceUpdate {
  title: string;
  artist: string;
  artworkUrl: string | null;
  videoId: string | null;
  positionMs: number;
  durationMs: number | null;
  qualityLabel: string | null;
  isPlaying: boolean;
  showButtons: boolean;
}

export interface ScrobbleValidateResult {
  ok: boolean;
  username: string | null;
  message: string;
}

export interface LastFmSessionResult {
  ok: boolean;
  username: string;
  sessionKey: string;
  message: string;
}

export interface ScrobbleDispatchRequest {
  artist: string;
  title: string;
  album: string | null;
  durationMs: number | null;
  playingNow: boolean;
  listenbrainzEnabled: boolean;
  listenbrainzToken: string | null;
  resonanceEnabled: boolean;
  resonanceServer: string | null;
  resonanceUsername: string | null;
  resonanceApiKey: string | null;
  lastfmEnabled: boolean;
  lastfmApiKey: string | null;
  lastfmSecret: string | null;
  lastfmSessionKey: string | null;
}

export const spotifySessionStatus = () =>
  invoke<SpotifySessionStatus>("spotify_session_status");
export const spotifySetCookie = (spDc: string) =>
  invoke<SpotifySessionStatus>("spotify_set_cookie", { spDc });
export const spotifyOpenSignin = () => invoke<void>("spotify_open_signin");
export const spotifyCompleteSignin = () =>
  invoke<SpotifySessionStatus>("spotify_complete_signin");
export const spotifySignout = () =>
  invoke<SpotifySessionStatus>("spotify_signout");
export const spotifyGetPlaylists = () =>
  invoke<SpotifyPlaylist[]>("spotify_get_playlists");
export const spotifyGetPlaylistTracks = (playlistIdOrUrl: string) =>
  invoke<SpotifyTrack[]>("spotify_get_playlist_tracks", { playlistIdOrUrl });

export const discordProbeIpc = () =>
  invoke<DiscordRpcStatus>("discord_probe_ipc");
export const discordUpdatePresence = (update: DiscordPresenceUpdate | null) =>
  invoke<DiscordRpcStatus>("discord_update_presence", { update });

export const scrobbleValidateListenBrainz = (token: string) =>
  invoke<ScrobbleValidateResult>("scrobble_validate_listenbrainz", { token });
export const scrobbleValidateResonance = (
  server: string,
  username: string,
  apiKey: string
) =>
  invoke<ScrobbleValidateResult>("scrobble_validate_resonance", {
    server,
    username,
    apiKey,
  });
export const scrobbleLastFmAuth = (
  apiKey: string,
  secret: string,
  username: string,
  password: string
) =>
  invoke<LastFmSessionResult>("scrobble_lastfm_auth", {
    apiKey,
    secret,
    username,
    password,
  });
export const scrobbleDispatch = (req: ScrobbleDispatchRequest) =>
  invoke<{ errors: string[] }>("scrobble_dispatch", { req });

export interface PartyTrack {
  videoId: string;
  title: string;
  artist: string;
  thumbnailUrl: string | null;
  durationMs: number;
  fromAutoplay?: boolean;
}

export interface PartyMember {
  id: string;
  userId: string;
  deviceId: string;
  displayName: string;
  avatarUrl: string | null;
  isHost: boolean;
  connected: boolean;
  joinedAtMs: number;
  lastSeenMs: number;
}

export interface PartyPlayback {
  seq: number;
  track: PartyTrack | null;
  queueSeq: number;
  queueLength: number;
  queueIndex: number;
  isPlaying: boolean;
  positionMs: number;
  anchorMs: number;
  effectivePositionMs: number;
  updatedBy: string | null;
  startedBy: string | null;
  startedByName: string | null;
  autoplayEnabled: boolean;
  updatedAtMs: number;
}

export interface PartyQueue {
  seq: number;
  index: number;
  items: PartyTrack[];
}

export interface PartySnapshot {
  code: string;
  createdAtMs: number;
  maxMembers: number;
  hostOnlyControl: boolean;
  members: PartyMember[];
  playback: PartyPlayback;
  queue: PartyQueue;
  serverMs: number;
}

export interface ServerClockState {
  offsetMs: number;
  bestRttMs: number | null;
  sampleCount: number;
}

export interface PartyActivity {
  action: string;
  by: string;
  atMs: number;
  detail: string;
}

export interface PartySessionView {
  active: boolean;
  connected: boolean;
  serverUrl: string;
  code: string | null;
  you: PartyMember | null;
  party: PartySnapshot | null;
  clock: ServerClockState;
  computedPositionMs: number;
  activities: PartyActivity[];
  lastError: string | null;
}

export interface LocalHostStatus {
  running: boolean;
  url: string | null;
  lanUrl: string | null;
  port: number | null;
}

export const partyHostStatus = () =>
  invoke<LocalHostStatus>("party_host_status");
export const partyHostStart = (port?: number) =>
  invoke<LocalHostStatus>("party_host_start", { port: port ?? null });
export const partyHostStop = () => invoke<LocalHostStatus>("party_host_stop");
export const partyStatus = () => invoke<PartySessionView>("party_status");

export const partyCreate = (params: {
  serverUrl: string;
  displayName: string;
  userId: string;
  deviceId: string;
  avatarUrl?: string | null;
  maxMembers?: number;
}) =>
  invoke<PartySessionView>("party_create", {
    serverUrl: params.serverUrl,
    displayName: params.displayName,
    userId: params.userId,
    deviceId: params.deviceId,
    avatarUrl: params.avatarUrl ?? null,
    maxMembers: params.maxMembers ?? 5,
  });

export const partyJoin = (params: {
  serverUrl: string;
  code: string;
  displayName: string;
  userId: string;
  deviceId: string;
  avatarUrl?: string | null;
}) =>
  invoke<PartySessionView>("party_join", {
    serverUrl: params.serverUrl,
    code: params.code,
    displayName: params.displayName,
    userId: params.userId,
    deviceId: params.deviceId,
    avatarUrl: params.avatarUrl ?? null,
  });

export const partyLeave = () => invoke<PartySessionView>("party_leave");
export const partyControl = (payload: Record<string, unknown>) =>
  invoke<void>("party_control", { payload });

export interface DownloadedTrackInfo {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  ext: string;
  modifiedMs: number;
}

export const downloadsDefaultDir = () => invoke<string>("downloads_default_dir");
export const downloadsPickFolder = (initialDir?: string | null) =>
  invoke<string | null>("downloads_pick_folder", { initialDir: initialDir ?? null });
export const downloadsOpenInExplorer = (path: string, selectFile?: boolean) =>
  invoke<void>("downloads_open_in_explorer", {
    path,
    selectFile: selectFile ?? false,
  });
export const downloadsListFiles = (dir: string) =>
  invoke<DownloadedTrackInfo[]>("downloads_list_files", { dir });
export const downloadsDeleteFile = (filePath: string) =>
  invoke<void>("downloads_delete_file", { filePath });

export interface SongCacheStats {
  cacheDir: string;
  fileCount: number;
  usedBytes: number;
}

export const storageGetSongCacheStats = () =>
  invoke<SongCacheStats>("storage_get_song_cache_stats");
export const storageEnforceCacheLimit = (limitMb: number) =>
  invoke<SongCacheStats>("storage_enforce_cache_limit", { limitMb });
export const storageClearSongCache = () =>
  invoke<SongCacheStats>("storage_clear_song_cache");
export const downloadsSaveTrack = (params: {
  targetDir: string;
  videoId: string;
  title: string;
  artist: string;
  durationSec?: number | null;
  clientProfile: PlayerClientProfile;
  usePotoken: boolean;
  quality?: AudioQuality;
  jiosaavnEnabled?: boolean;
  addons?: AddonSourceConfig[];
}) =>
  invoke<DownloadedTrackInfo>("downloads_save_track", {
    targetDir: params.targetDir,
    videoId: params.videoId,
    title: params.title,
    artist: params.artist,
    durationSec: params.durationSec ?? null,
    clientProfile: params.clientProfile,
    usePotoken: params.usePotoken,
    quality: params.quality ?? "lossless",
    jiosaavnEnabled: params.jiosaavnEnabled ?? true,
    addons: params.addons ?? [],
  });

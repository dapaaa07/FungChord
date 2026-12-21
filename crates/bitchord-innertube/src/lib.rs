pub mod botguard;
pub mod cipher;
pub mod client;
pub mod integrations;
pub mod lyrics;
pub mod oauth;
pub mod sources;

pub use botguard::{
    parse_challenge_data, parse_integrity_token_data, u8_list_to_base64url, BotGuardBridge,
    BotGuardError, PoTokenPair,
};
pub use cipher::{CipherError, EjsCipherSolver};
pub use client::{
    AccountProfile, ArtistPageResult, HomeShelf, InnerTubeClient, InnerTubeError,
    MoodGenreSection, MoodGenreTile, PlayerClientProfile, PlayerResolveResult, SearchFilter,
    SearchSuggestionsResult, SearchTrackResult, StreamFormatInfo,
};
pub use integrations::{
    fetch_spotify_playlists, fetch_spotify_playlist_tracks, lastfm_get_mobile_session,
    probe_discord_ipc, submit_lastfm, submit_listenbrainz, submit_resonance,
    update_discord_presence_sync, validate_listenbrainz_token, validate_resonance_server,
    DiscordPresenceUpdate, DiscordRpcStatus, LastFmSessionResult, ScrobbleValidateResult,
    SpotifyPlaylist, SpotifyTrack,
};
pub use lyrics::{
    fetch_lrclib_lyrics, fetch_lyrics_with_providers, test_custom_lyrics_provider,
    translate_lyric_lines, LyricLine, LyricsError, LyricsProviderConfig,
    LyricsProviderTestResult, LyricsResult,
};
pub use sources::{
    resolve_from_addon, resolve_from_jiosaavn, test_addon_server, AddonQualityOption,
    AddonSourceConfig, AddonTestResult, AudioQuality, ResolvedExternalStream, SourceResolutionMeta,
};

pub use oauth::{
    poll_device_token, refresh_access_token, request_device_authorization, DeviceAuthorization,
    DevicePollOutcome, OAuthError, YtOAuthToken,
};

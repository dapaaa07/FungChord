import type { Component } from "solid-js";

type IconProps = { size?: number; class?: string };

export const BitChordLogoIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 24} height={p.size ?? 24} viewBox="0 0 28 24" fill="none" class={p.class}>
    <path
      d="M2.5 5.2C9.5 8.6 18.5 8.6 25.5 5.2"
      stroke="currentColor"
      stroke-width="2.6"
      stroke-linecap="round"
    />
    <path
      d="M4.2 11.4C10.2 14.3 17.8 14.3 23.8 11.4"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
    />
    <path
      d="M6.4 17.4C11.2 19.7 16.8 19.7 21.6 17.4"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
    />
  </svg>
);

export const FungChordLogoIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 26} height={p.size ?? 26} viewBox="0 0 28 28" fill="none" class={p.class}>
    <rect x="0.5" y="0.5" width="27" height="27" rx="7" fill="#FACC15" />
    <path
      d="M5.2 8.8C10.8 12.1 17.2 12.1 22.8 8.8"
      stroke="#09090B"
      stroke-width="2.5"
      stroke-linecap="round"
    />
    <path
      d="M6.7 14.3C11.3 17.0 16.7 17.0 21.3 14.3"
      stroke="#09090B"
      stroke-width="2.4"
      stroke-linecap="round"
    />
    <path
      d="M8.5 19.7C11.9 21.7 16.1 21.7 19.5 19.7"
      stroke="#09090B"
      stroke-width="2.3"
      stroke-linecap="round"
    />
  </svg>
);

export const HomeIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="currentColor" class={p.class}>
    <path d="M11.37 2.27a1 1 0 0 1 1.26 0l8 6.5A1 1 0 0 1 21 9.55V20a1.5 1.5 0 0 1-1.5 1.5h-4.75a.75.75 0 0 1-.75-.75V15a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v5.75a.75.75 0 0 1-.75.75H4.5A1.5 1.5 0 0 1 3 20V9.55a1 1 0 0 1 .37-.78l8-6.5Z" />
  </svg>
);

export const NewGridIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="currentColor" class={p.class}>
    <rect x="3.5" y="3.5" width="7.2" height="7.2" rx="1.6" />
    <rect x="13.3" y="3.5" width="7.2" height="7.2" rx="1.6" />
    <rect x="3.5" y="13.3" width="7.2" height="7.2" rx="1.6" />
    <rect x="13.3" y="13.3" width="7.2" height="7.2" rx="1.6" />
  </svg>
);

export const SearchIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.8-3.8" />
  </svg>
);

export const RadioIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class={p.class}>
    <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
    <path d="M8.5 8.5a5 5 0 0 0 0 7" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M5.6 5.6a9 9 0 0 0 0 12.8" />
    <path d="M18.4 5.6a9 9 0 0 1 0 12.8" />
  </svg>
);

export const LibraryStackIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="currentColor" class={p.class}>
    <rect x="7" y="3" width="10" height="1.8" rx="0.9" opacity="0.55" />
    <rect x="5.5" y="6" width="13" height="2" rx="1" opacity="0.8" />
    <rect x="4.5" y="9.2" width="15" height="11.8" rx="2.4" />
  </svg>
);

export const HistoryIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

export const DownloadIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <path d="M12 4v11" />
    <polyline points="7.5 11.5 12 16 16.5 11.5" />
    <path d="M5 19.5h14" />
  </svg>
);

export const LocalShelfIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class={p.class}>
    <line x1="5" y1="5" x2="5" y2="19" />
    <line x1="9" y1="5" x2="9" y2="19" />
    <line x1="13" y1="5" x2="13" y2="19" />
    <line x1="16.5" y1="5.2" x2="19.5" y2="18.8" />
  </svg>
);

export const SlidersIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <line x1="4" y1="21" x2="4" y2="14" />
    <line x1="4" y1="10" x2="4" y2="3" />
    <line x1="12" y1="21" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12" y2="3" />
    <line x1="20" y1="21" x2="20" y2="16" />
    <line x1="20" y1="12" x2="20" y2="3" />
    <line x1="2" y1="14" x2="6" y2="14" />
    <line x1="10" y1="8" x2="14" y2="8" />
    <line x1="18" y1="16" x2="22" y2="16" />
  </svg>
);

export const SettingsIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.4 1.13H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

export const PlayIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 960 960" fill="currentColor" class={p.class}>
    <path d="M406.6,242.0 L699.6,433.1 A56,56 0 0 1 699.6,526.9 L406.6,718.0 A56,56 0 0 1 320.0,671.0 L320.0,289.0 A56,56 0 0 1 406.6,242.0 Z" />
  </svg>
);

export const PauseIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 960 960" fill="currentColor" class={p.class}>
    <path d="M325,240 L405,240 A40,40 0 0 1 445,280 L445,680 A40,40 0 0 1 405,720 L325,720 A40,40 0 0 1 285,680 L285,280 A40,40 0 0 1 325,240 Z M555,240 L635,240 A40,40 0 0 1 675,280 L675,680 A40,40 0 0 1 635,720 L555,720 A40,40 0 0 1 515,680 L515,280 A40,40 0 0 1 555,240 Z" />
  </svg>
);

export const PrevIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 960 960" fill="currentColor" class={p.class}>
    <path d="M814.2,207.9 L496.7,434.4 A56,56 0 0 0 496.7,525.6 L814.2,752.1 A56,56 0 0 0 902.7,706.5 L902.7,253.5 A56,56 0 0 0 814.2,207.9 Z M398.3,207.9 L80.7,434.4 A56,56 0 0 0 80.7,525.6 L398.3,752.1 A56,56 0 0 0 486.8,706.5 L486.8,253.5 A56,56 0 0 0 398.3,207.9 Z" />
  </svg>
);

export const NextIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 960 960" fill="currentColor" class={p.class}>
    <path d="M144.5,207.9 L462.0,434.4 A56,56 0 0 1 462.0,525.6 L144.5,752.1 A56,56 0 0 1 55.9,706.5 L55.9,253.5 A56,56 0 0 1 144.5,207.9 Z M563.7,207.9 L881.3,434.4 A56,56 0 0 1 881.3,525.6 L563.7,752.1 A56,56 0 0 1 475.2,706.5 L475.2,253.5 A56,56 0 0 1 563.7,207.9 Z" />
  </svg>
);

export const QueueIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class={p.class}>
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="4" y1="12" x2="16" y2="12" />
    <line x1="4" y1="18" x2="13" y2="18" />
    <polygon points="18 14 22 16.5 18 19 18 14" fill="currentColor" stroke="none" />
  </svg>
);

export const LyricsIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <path d="M5 7h10a4 4 0 0 1 4 4v1a4 4 0 0 1-4 4H9l-4 3v-3a4 4 0 0 1-4-4v-1a4 4 0 0 1 4-4Z" />
    <path d="M8 11h6" />
    <path d="M8 13.5h4" />
  </svg>
);

export const ExpandIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 15} height={p.size ?? 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" y1="3" x2="14" y2="10" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </svg>
);

export const ChevronDownIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 18} height={p.size ?? 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

export const ChevronLeftIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polyline points="15 18 9 12 15 6" />
  </svg>
);

export const ChevronRightIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

export const VolumeIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 15} height={p.size ?? 15} viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" fill="none" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" fill="none" />
  </svg>
);

export const VolumeLowIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 15} height={p.size ?? 15} viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polygon points="12 5 7 9 3 9 3 15 7 15 12 19 12 5" />
    <path d="M16.2 9.4a3.6 3.6 0 0 1 0 5.2" fill="none" />
  </svg>
);

export const PlusIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 15} height={p.size ?? 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" class={p.class}>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

export const RefreshIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 15} height={p.size ?? 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polyline points="23 4 23 10 17 10" />
    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
  </svg>
);

export const SidebarIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <line x1="9" y1="4" x2="9" y2="20" />
  </svg>
);

export const SpotifyIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 38} height={p.size ?? 38} viewBox="0 0 24 24" fill="currentColor" class={p.class}>
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2Zm4.58 14.42c-.18.3-.57.39-.86.21-2.36-1.44-5.34-1.77-8.85-.97-.34.08-.68-.13-.76-.47-.08-.34.13-.68.47-.76 3.84-.88 7.13-.5 9.79 1.13.3.18.39.57.21.86Zm1.22-2.72c-.23.37-.71.49-1.08.26-2.7-1.66-6.82-2.14-10.01-1.17-.42.13-.86-.11-.99-.52-.13-.42.11-.86.52-.99 3.65-1.11 8.18-.57 11.3 1.34.37.23.49.71.26 1.08Zm.11-2.83C14.67 8.95 9.33 8.77 6.24 9.71c-.5.15-1.03-.13-1.18-.63-.15-.5.13-1.03.63-1.18 3.55-1.08 9.45-.87 13.18 1.35.45.27.6.85.33 1.3-.27.45-.85.6-1.29.32Z" />
  </svg>
);

export const MoodEnergyIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 92} height={p.size ?? 92} viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" class={p.class}>
    <polygon points="56,14 24,54 48,54 42,86 76,46 52,46" />
  </svg>
);

export const MoodRelaxIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 92} height={p.size ?? 92} viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.8" class={p.class}>
    <ellipse cx="50" cy="70" rx="28" ry="12" />
    <ellipse cx="50" cy="49" rx="21" ry="9.5" />
    <ellipse cx="50" cy="31" rx="14" ry="7.5" />
  </svg>
);

export const MoodBlueIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 92} height={p.size ?? 92} viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" class={p.class}>
    <path d="M26 30 C52 18, 76 28, 72 40 C68 50, 32 48, 34 58 C36 68, 66 64, 64 74 C62 82, 42 82, 44 88" />
  </svg>
);

export const MoodSparkleIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 92} height={p.size ?? 92} viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" class={p.class}>
    <path d="M50 12 Q55 45 88 50 Q55 55 50 88 Q45 55 12 50 Q45 45 50 12 Z" />
  </svg>
);

export const MoodFocusIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 92} height={p.size ?? 92} viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.8" class={p.class}>
    <circle cx="50" cy="50" r="34" />
    <circle cx="50" cy="50" r="22" />
    <circle cx="50" cy="50" r="10" />
  </svg>
);

export const StarIcon: Component<IconProps & { filled?: boolean }> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill={p.filled ? "currentColor" : "none"} stroke="currentColor" stroke-width="2" stroke-linejoin="round" class={p.class}>
    <polygon points="12 2.8 14.9 8.7 21.4 9.6 16.7 14.2 17.8 20.7 12 17.6 6.2 20.7 7.3 14.2 2.6 9.6 9.1 8.7 12 2.8" />
  </svg>
);

export const ShuffleIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polyline points="16 3 21 3 21 8" />
    <line x1="4" y1="20" x2="21" y2="3" />
    <polyline points="21 16 21 21 16 21" />
    <line x1="15" y1="15" x2="21" y2="21" />
    <line x1="4" y1="4" x2="9" y2="9" />
  </svg>
);

export const UserIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 19.5c1.5-3.4 4.2-5 7-5s5.5 1.6 7 5" />
  </svg>
);

export const UsersGroupIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <circle cx="9" cy="8" r="3" />
    <path d="M3.5 19c1-3 3.2-4.5 5.5-4.5s4.5 1.5 5.5 4.5" />
    <circle cx="16.5" cy="9.5" r="2.2" />
    <path d="M16.5 14.5c2 0 3.7 1.2 4.5 3.5" />
  </svg>
);

export const SmartphoneIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
    <line x1="10.5" y1="18.5" x2="13.5" y2="18.5" />
  </svg>
);

export const PuzzleIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <path d="M19 10h-1.2a2.2 2.2 0 0 1 0-4.4H19a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1h-3.6a2.2 2.2 0 0 0-4.4 0H7a1 1 0 0 0-1 1v3.6a2.2 2.2 0 0 0 0 4.4V16a1 1 0 0 0 1 1h3.6a2.2 2.2 0 0 1 4.4 0H19a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1Z" />
  </svg>
);

export const WifiWaveIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" class={p.class}>
    <circle cx="12" cy="18.5" r="1.3" fill="currentColor" stroke="none" />
    <path d="M8.5 15a5 5 0 0 1 7 0" />
    <path d="M5.2 11.5a9.6 9.6 0 0 1 13.6 0" />
    <path d="M2.2 8a14 14 0 0 1 19.6 0" />
  </svg>
);

export const SpeakerIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <rect x="5" y="3" width="14" height="18" rx="2.5" />
    <circle cx="12" cy="14" r="3.5" />
    <circle cx="12" cy="7" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const PlayCircleIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <circle cx="12" cy="12" r="9" />
    <polygon points="10 8.5 16 12 10 15.5 10 8.5" fill="currentColor" stroke="none" />
  </svg>
);

export const PaletteBrushIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <path d="m18.5 3.5-8.2 8.2a3 3 0 0 0-.8 1.5l-.4 1.9 1.9-.4a3 3 0 0 0 1.5-.8l8.2-8.2a1.5 1.5 0 0 0-2.2-2.2Z" />
    <path d="M8.5 15.5c-2 .5-3.5 2-4 4 2.2 0 4.3-.8 5.2-2.6" />
  </svg>
);

export const GaugeIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" class={p.class}>
    <path d="M12 14l3.8-3.8" />
    <path d="M4.6 17a8.5 8.5 0 1 1 14.8 0" />
  </svg>
);

export const DatabaseIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <rect x="4" y="5" width="16" height="14" rx="2.5" />
    <line x1="4" y1="11" x2="20" y2="11" />
    <circle cx="8" cy="15" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const GlobeIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" class={p.class}>
    <circle cx="12" cy="12" r="9" />
    <ellipse cx="12" cy="12" rx="4" ry="9" />
    <line x1="3.5" y1="12" x2="20.5" y2="12" />
  </svg>
);

export const InfoCircleIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" class={p.class}>
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="11" x2="12" y2="16.5" />
    <circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const CheckIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polyline points="5 12.5 10 17.5 19.5 6.5" />
  </svg>
);

export const WaveformIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class={p.class}>
    <line x1="4" y1="10" x2="4" y2="14" />
    <line x1="8" y1="6.5" x2="8" y2="17.5" />
    <line x1="12" y1="4" x2="12" y2="20" />
    <line x1="16" y1="7.5" x2="16" y2="16.5" />
    <line x1="20" y1="10" x2="20" y2="14" />
  </svg>
);

export const TrashIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 15} height={p.size ?? 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </svg>
);

export const DiscordIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="currentColor" class={p.class}>
    <path d="M19.27 5.33A18 18 0 0 0 14.84 4c-.2.35-.43.82-.58 1.2a16.6 16.6 0 0 0-4.52 0A12 12 0 0 0 9.15 4a18.1 18.1 0 0 0-4.43 1.34C1.92 9.5 1.16 13.55 1.54 17.54a18.2 18.2 0 0 0 5.44 2.74c.44-.6.83-1.23 1.16-1.9-.64-.24-1.25-.53-1.82-.87.15-.11.3-.23.44-.35 3.51 1.62 7.33 1.62 10.8 0 .14.12.29.24.44.35-.57.34-1.18.63-1.82.87.33.67.72 1.3 1.16 1.9a18.1 18.1 0 0 0 5.44-2.74c.45-4.63-.77-8.65-3.22-12.21ZM8.68 15.1c-1.06 0-1.94-.97-1.94-2.16 0-1.2.86-2.17 1.94-2.17 1.09 0 1.95.98 1.94 2.17 0 1.19-.85 2.16-1.94 2.16Zm6.64 0c-1.06 0-1.94-.97-1.94-2.16 0-1.2.86-2.17 1.94-2.17 1.09 0 1.95.98 1.94 2.17 0 1.19-.85 2.16-1.94 2.16Z" />
  </svg>
);

export const CloudIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <path d="M17.5 19H7a4.5 4.5 0 0 1-.4-9A5.5 5.5 0 0 1 17.3 9.2 3.8 3.8 0 0 1 17.5 19Z" />
  </svg>
);

export const RunnerMotionIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <circle cx="14.5" cy="5.5" r="2" />
    <path d="M3 9h5M2 13h4M4 17h3" />
    <path d="M10.5 10.5 14 9l2.5 3 3-1" />
    <path d="M13.5 12 11 17l-2.5 3" />
    <path d="M14.5 14.5 17 19" />
  </svg>
);

export const DropletBlurIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <path d="M12 2.8c3.6 4.4 6 8 6 11.2a6 6 0 1 1-12 0c0-3.2 2.4-6.8 6-11.2Z" />
  </svg>
);

export const BlendContrastIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" class={p.class}>
    <circle cx="9.5" cy="12" r="6" />
    <circle cx="14.5" cy="12" r="6" />
  </svg>
);

export const ZapBoltIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polygon points="13 2 4.5 13.5 11.5 13.5 10.5 22 19.5 10 12.5 10 13 2" />
  </svg>
);

export const BrokenHeartIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 18} height={p.size ?? 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    <path d="m12 13-1-2 2-2-1-2.5" />
  </svg>
);

export const ShareBoxIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 18} height={p.size ?? 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
    <polyline points="16 6 12 2 8 6" />
    <line x1="12" y1="2" x2="12" y2="15" />
  </svg>
);

export const PlaylistAddIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <path d="M11 12H3" />
    <path d="M16 6H3" />
    <path d="M11 18H3" />
    <path d="M18 14v6" />
    <path d="M21 17h-6" />
  </svg>
);

export const PlayNextIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <polygon points="4 6 9 9 4 12 4 6" fill="currentColor" stroke="none" />
    <line x1="12" y1="8" x2="20" y2="8" />
    <line x1="4" y1="14" x2="20" y2="14" />
    <line x1="4" y1="19" x2="20" y2="19" />
  </svg>
);

export const AddQueueIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 17} height={p.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <line x1="4" y1="7" x2="20" y2="7" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <line x1="11" y1="17" x2="20" y2="17" />
    <polygon points="4 14 9 17 4 20 4 14" fill="currentColor" stroke="none" />
  </svg>
);

export const MoreDotsIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="currentColor" class={p.class}>
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

export const EarbudsIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 24} height={p.size ?? 24} viewBox="0 0 42.89 42.89" fill="currentColor" class={p.class}>
    <g transform="translate(3.22 9.29)">
      <path d="M12.6367 22.0122C12.6367 22.7154 12.1875 23.0962 11.4453 23.0962L10.459 23.0962C9.7168 23.0962 9.25781 22.7154 9.25781 22.0122L9.25781 14.3491C10.6901 14.2393 11.749 13.9978 12.6367 13.6655ZM26.8359 14.3491L26.8359 22.0122C26.8359 22.7154 26.377 23.0962 25.6348 23.0962L24.6484 23.0962C23.9062 23.0962 23.457 22.7154 23.457 22.0122L23.457 13.6655C24.3448 13.9978 25.4036 14.2393 26.8359 14.3491Z" />
      <path d="M17.168 6.12355C17.168 8.85793 15.5273 10.8111 13.4082 11.9829C12.5075 12.4801 11.527 12.855 9.98236 13.0443C10.2255 12.4658 10.3613 11.7979 10.3613 11.0454C10.3613 8.54269 8.31913 6.03995 5.50116 5.597C5.73334 5.13479 5.97932 4.7512 6.15234 4.53176C7.68555 2.26613 10.0977 1.18215 12.2656 1.21144C15.0098 1.24074 17.168 3.05715 17.168 6.12355ZM29.9414 4.53176C30.1144 4.7512 30.3604 5.13479 30.5926 5.597C27.7746 6.03996 25.7324 8.54269 25.7324 11.0454C25.7324 11.7979 25.8682 12.4658 26.1114 13.0443C24.5667 12.855 23.5863 12.4801 22.6855 11.9829C20.5664 10.8111 18.9258 8.85793 18.9258 6.12355C18.9258 3.05715 21.084 1.24074 23.8281 1.21144C25.9961 1.18215 28.4082 2.26613 29.9414 4.53176ZM13.8477 4.00441L12.0605 5.50832C11.8164 5.7134 11.7871 6.06496 11.9824 6.29934C12.1875 6.55324 12.5488 6.57277 12.7734 6.37746L14.5898 4.87355C14.834 4.66848 14.8438 4.31691 14.6387 4.08254C14.4531 3.82863 14.0918 3.79934 13.8477 4.00441ZM21.4551 4.08254C21.25 4.31691 21.2598 4.66848 21.5039 4.87355L23.3203 6.37746C23.5449 6.57277 23.9062 6.55324 24.1113 6.29934C24.3066 6.06496 24.2773 5.7134 24.0332 5.50832L22.2461 4.00441C22.002 3.79934 21.6406 3.82863 21.4551 4.08254Z" />
      <path d="M5.63477 14.5904C7.57812 14.5904 9.19922 13.3794 9.19922 11.0454C9.19922 8.89699 7.20703 6.68996 4.59961 6.68996C2.45117 6.68996 1.16211 8.36965 1.16211 10.1861C1.16211 12.8032 3.38867 14.5904 5.63477 14.5904ZM5.03906 12.7837C4.6875 13.0864 4.0918 12.7739 3.36914 11.895C2.65625 11.0357 2.46094 10.4204 2.80273 10.1177C3.16406 9.81496 3.75 10.1177 4.47266 10.9966C5.17578 11.8853 5.38086 12.4907 5.03906 12.7837ZM30.459 14.5904C32.7051 14.5904 34.9316 12.8032 34.9316 10.1861C34.9316 8.36965 33.6426 6.68996 31.4941 6.68996C28.8867 6.68996 26.8945 8.89699 26.8945 11.0454C26.8945 13.3794 28.5156 14.5904 30.459 14.5904ZM31.0547 12.7837C30.7129 12.4907 30.918 11.8853 31.6211 10.9966C32.3438 10.1177 32.9297 9.81496 33.291 10.1177C33.6328 10.4204 33.4375 11.0357 32.7246 11.895C32.0117 12.7739 31.4062 13.0864 31.0547 12.7837Z" />
    </g>
  </svg>
);

export const QueueAutoIcon: Component<IconProps> = (p) => (
  <svg width={p.size ?? 20} height={p.size ?? 20} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class={p.class}>
    <circle cx="4.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    <line x1="8.2" y1="6.5" x2="20" y2="6.5" />
    <circle cx="4.5" cy="11.8" r="1.1" fill="currentColor" stroke="none" />
    <line x1="8.2" y1="11.8" x2="18.5" y2="11.8" />
    <circle cx="4.5" cy="17.1" r="1.1" fill="currentColor" stroke="none" />
    <line x1="8.2" y1="17.1" x2="11.8" y2="17.1" />
    <path
      d="M15.4 17.3c0-1 .7-1.6 1.5-1.6.9 0 1.4.8 1.9 1.6.5.8 1 1.6 1.9 1.6.8 0 1.5-.6 1.5-1.6s-.7-1.6-1.5-1.6c-.9 0-1.4.8-1.9 1.6-.5.8-1 1.6-1.9 1.6-.8 0-1.5-.6-1.5-1.6Z"
      stroke-width="1.5"
      stroke-linejoin="round"
    />
  </svg>
);

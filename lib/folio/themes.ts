export type FolioThemeId =
  | "lavender-press"
  | "newsprint"
  | "night-edition"
  | "gazette-mono"
  | "swiss-poster"
  | "forest-ochre"
  | "riso-pastel";

export interface FolioThemeMeta {
  id: FolioThemeId;
  name: string;
  description: string;
  bandColor: string;
  isDark?: boolean;
}

export const FOLIO_THEME_STORAGE_KEY = "folio.theme.v1";
export const DEFAULT_FOLIO_THEME: FolioThemeId = "lavender-press";

export const FOLIO_THEMES: readonly FolioThemeMeta[] = [
  {
    id: "lavender-press",
    name: "Lavender Press",
    description: "Warm lavender paper, electric violet band, and vermilion signal ink.",
    bandColor: "#6C50F6",
  },
  {
    id: "newsprint",
    name: "Newsprint",
    description: "Oatmeal stock, carbon ink band, and maritime navy data series.",
    bandColor: "#1A1714",
  },
  {
    id: "night-edition",
    name: "Night Edition",
    description: "Dark charcoal canvas, amber header band, and high-luminance accents.",
    bandColor: "#F2B84B",
    isDark: true,
  },
  {
    id: "gazette-mono",
    name: "Gazette Mono",
    description: "Pure monochrome broadsheet with crisp halftone contrast.",
    bandColor: "#0A0A0A",
  },
  {
    id: "swiss-poster",
    name: "Swiss Poster",
    description: "Off-white poster ground, signal crimson band, and cobalt series.",
    bandColor: "#D7141A",
  },
  {
    id: "forest-ochre",
    name: "Forest Ochre",
    description: "Linen stock, botanical pine band, and burnt ochre series.",
    bandColor: "#24432E",
  },
  {
    id: "riso-pastel",
    name: "Riso Pastel",
    description: "Cream stock with risograph magenta, cyan, and teal inks.",
    bandColor: "#D6246E",
  },
] as const;

export function isValidFolioTheme(value: string | null | undefined): value is FolioThemeId {
  return FOLIO_THEMES.some((t) => t.id === value);
}

export function getStoredFolioTheme(): FolioThemeId {
  if (typeof window === "undefined") return DEFAULT_FOLIO_THEME;
  try {
    const saved = window.localStorage.getItem(FOLIO_THEME_STORAGE_KEY);
    if (isValidFolioTheme(saved)) return saved;
  } catch {
    // ignore storage failures
  }
  return DEFAULT_FOLIO_THEME;
}

// Theming is applied by the workspace as a data-theme attribute on the
// .folio-root wrapper. Deliberately never touches documentElement, so /report
// and the API keep the app's global appearance tokens.

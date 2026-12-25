// =============================================================================
// Grid Pulse — Centralized Design System
// =============================================================================
// The single source of truth for every reusable design token: colors, borders,
// shadows, radii, typography, spacing, z-index, motion, glows and gradients.
//
// Domain colors that already live in the data layer (team liveries, tyre
// compounds) are NOT re-hardcoded here — they are referenced through helpers so
// there remains exactly one source. UI-role tokens (throttle/brake/status/etc.)
// are defined here so components can import them instead of hardcoding hex.
//
// This module is presentation-only and side-effect free (SSR-safe). It depends
// on the data layer (one direction); the data layer never depends on it.
// =============================================================================

import { TEAMS, getTeam } from "@/lib/data/teams";
import { TYRES, getTyre } from "@/lib/data/tyres";
import type { TeamId, TyreCompound } from "@/lib/data/types";

// -----------------------------------------------------------------------------
// Core F1 palette (UI-role colors). Mirrors the values the component library
// has always used — kept byte-identical so re-export changes nothing visually.
// -----------------------------------------------------------------------------
export const F1_COLORS = {
  racingRed: "#e10600",
  throttle: "#22c55e",
  brake: "#ef4444",
  positive: "#22c55e",
  warning: "#eab308",
  fastest: "#a855f7",
  telemetry: "#00d5ff",
  rival: "#ff8000",
  ers: "#22c55e",
  neutral: "rgba(255,255,255,0.55)",
} as const;

/** Neutral text/surface ramp used across the dark pit-wall UI. */
export const NEUTRALS = {
  bg: "#080a0e",
  bgAlt: "#0c0e12",
  card: "#101319",
  cardAlt: "#151922",
  textPrimary: "#f4f6f9",
  textSecondary: "rgba(255,255,255,0.62)",
  textMuted: "rgba(255,255,255,0.45)",
  textFaint: "rgba(255,255,255,0.28)",
} as const;

// -----------------------------------------------------------------------------
// Semantic status colors
// -----------------------------------------------------------------------------
export const SEMANTIC_COLORS = {
  success: "#22c55e",
  warning: "#ffd60a",
  error: "#ff1e1e",
  danger: "#ef4444",
  info: "#00d5ff",
  neutral: "rgba(255,255,255,0.55)",
} as const;

/** Track-flag / session status colors (green, yellow, SC, VSC, red, chequered). */
export const STATUS_COLORS = {
  green: "#22c55e",
  yellow: "#ffd60a",
  sc: "#ffd60a",
  vsc: "#ffd60a",
  red: "#ff1e1e",
  chequered: "#e5e5e5",
} as const;

// -----------------------------------------------------------------------------
// Sector colors (S1, S2, S3) — used by track maps and sector comparisons.
// -----------------------------------------------------------------------------
export const SECTOR_COLORS = ["#a855f7", "#22c55e", "#eab308"] as const;

// -----------------------------------------------------------------------------
// Weather metric colors
// -----------------------------------------------------------------------------
export const WEATHER_COLORS = {
  temperature: "#ff8700",
  track: "#ff8700",
  humidity: "#00d5ff",
  rain: "#00d5ff",
  wind: "rgba(255,255,255,0.70)",
  cold: "#3b82f6",
  mild: "#facc15",
  hot: "#ef4444",
} as const;

// -----------------------------------------------------------------------------
// RPM shift-light LED bands
// -----------------------------------------------------------------------------
export const RPM_LED = { low: "#22c55e", mid: "#ffd60a", high: "#ff1e1e", off: "#2a2a2a" } as const;

// -----------------------------------------------------------------------------
// Team & tyre colors — referenced from the data layer (single source of truth).
// -----------------------------------------------------------------------------
/** teamId → primary livery color. */
export const TEAM_COLORS = Object.fromEntries(
  Object.values(TEAMS).map((t) => [t.id, t.color]),
) as Record<TeamId, string>;

/** teamId → secondary accent color. */
export const TEAM_ACCENTS = Object.fromEntries(
  Object.values(TEAMS).map((t) => [t.id, t.accent]),
) as Record<TeamId, string>;

/** compound → broadcast color. */
export const TYRE_COLORS = Object.fromEntries(
  Object.values(TYRES).map((t) => [t.compound, t.color]),
) as Record<TyreCompound, string>;

// -----------------------------------------------------------------------------
// Borders
// -----------------------------------------------------------------------------
export const BORDER_COLORS = {
  /** Quiet hairline card border (the `panel` utility). */
  card: "rgba(255,255,255,0.08)",
  cardMuted: "rgba(255,255,255,0.06)",
  faint: "rgba(255,255,255,0.05)",
  subtle: "rgba(255,255,255,0.10)",
  strong: "rgba(255,255,255,0.18)",
} as const;

// -----------------------------------------------------------------------------
// Shadows & glows
// -----------------------------------------------------------------------------
export const SHADOWS = {
  panel: "0 1px 0 rgba(255,255,255,0.02) inset",
  card: "0 1px 4px rgba(0,0,0,0.35)",
  elevated: "0 8px 24px rgba(0,0,0,0.45)",
  glowRed: "0 0 0 1px rgba(225,6,0,0.35)",
  selected: "0 0 0 1px rgba(225,6,0,0.45)",
} as const;

/** Named glow box-shadows for accent halos. */
export const GLOW_COLORS = {
  red: "0 0 20px rgba(255,30,30,0.40)",
  cyan: "0 0 20px rgba(0,213,255,0.35)",
  green: "0 0 20px rgba(34,197,94,0.35)",
  yellow: "0 0 20px rgba(255,214,10,0.35)",
  purple: "0 0 20px rgba(168,85,247,0.35)",
} as const;

// -----------------------------------------------------------------------------
// Radius
// -----------------------------------------------------------------------------
export const RADIUS = {
  sm: "4px",
  md: "6px",
  lg: "8px",
  xl: "10px",
  pill: "9999px",
  /** The `panel` card radius. */
  panel: "10px",
} as const;

// -----------------------------------------------------------------------------
// Typography
// -----------------------------------------------------------------------------
export const FONT_FAMILY = {
  sans: '"Inter", system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;

/** Font sizes in pixels, matching the dense telemetry scale used across the UI. */
export const FONT_SIZE = {
  micro: 9,
  tiny: 10,
  xs: 11,
  sm: 12,
  base: 14,
  md: 16,
  lg: 18,
  xl: 20,
  "2xl": 24,
  "3xl": 30,
  "4xl": 36,
  "5xl": 48,
  "6xl": 60,
} as const;

export const FONT_WEIGHT = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
  black: 900,
} as const;

/** Letter-spacing tokens (uppercase labels vs. tabular numerics). */
export const LETTER_SPACING = {
  tight: "-0.01em",
  normal: "0",
  wide: "0.12em",
  wider: "0.16em",
  widest: "0.18em",
} as const;

// -----------------------------------------------------------------------------
// Spacing (px) — a Tailwind-aligned scale for inline styles / SVG math.
// -----------------------------------------------------------------------------
export const SPACING = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

// -----------------------------------------------------------------------------
// Z-index scale
// -----------------------------------------------------------------------------
export const Z_INDEX = {
  base: 0,
  raised: 10,
  dropdown: 40,
  sticky: 50,
  overlay: 80,
  modal: 100,
  toast: 200,
} as const;

// -----------------------------------------------------------------------------
// Motion — durations (ms). Animations stay subtle per the design language.
// -----------------------------------------------------------------------------
export const DURATION = {
  instant: 0,
  fast: 150,
  base: 200,
  slow: 300,
  slower: 500,
  /** The live-dot pulse cycle. */
  livePulse: 1600,
} as const;

export const EASING = {
  out: "cubic-bezier(0.16, 1, 0.3, 1)",
  inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
} as const;

// -----------------------------------------------------------------------------
// Gradients
// -----------------------------------------------------------------------------
export const GRADIENTS = {
  /** Flat pit-wall surface fallback. */
  panel: "none",
  /** Blue → yellow → red heat ramp (speed / temperature maps). */
  heat: "linear-gradient(90deg, #3b82f6, #facc15, #ef4444)",
  /** Racing-red brand accent. */
  redFade: "linear-gradient(135deg, #e10600, #a30400)",
} as const;

// =============================================================================
// Helper functions
// =============================================================================

/** Convert "#rrggbb" + alpha (0–1) to an rgba() string. Passes through non-hex. */
export function withAlpha(hex: string, alpha: number): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return hex;
  const int = parseInt(match[1], 16);
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Map a 0–100 "health" value to a status color (green → yellow → red). */
export function healthColor(value: number): string {
  if (value >= 80) return SEMANTIC_COLORS.success;
  if (value >= 50) return SEMANTIC_COLORS.warning;
  return SEMANTIC_COLORS.danger;
}

/** Primary livery color for a team. */
export function teamColor(id: TeamId): string {
  return getTeam(id).color;
}

/** Secondary accent color for a team. */
export function teamAccent(id: TeamId): string {
  return getTeam(id).accent;
}

/** A subtle team-tinted gradient (used for hero tiles). */
export function teamGradient(id: TeamId): string {
  const color = getTeam(id).color;
  return `linear-gradient(135deg, ${withAlpha(color, 0.2)}, transparent)`;
}

/** Broadcast color for a tyre compound. */
export function tyreColor(compound: TyreCompound): string {
  return getTyre(compound).color;
}

/** Build a glow box-shadow from a base color. */
export function glow(color: string, blur = 20, alpha = 0.4): string {
  return `0 0 ${blur}px ${withAlpha(color, alpha)}`;
}

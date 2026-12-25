// =============================================================================
// Grid Pulse — Tyre Data
// =============================================================================
// Presentation metadata for every Pirelli compound: label, broadcast color,
// character description, and the normalized token the asset resolver matches
// against the tyre `.png` files. Centralized so no component hardcodes a
// compound color.
// =============================================================================

import { TyreCompound } from "./types";

export interface TyreMeta {
  compound: TyreCompound;
  letter: string;
  label: string;
  color: string;
  textColor: string;
  description: string;
  assetKey: string;
}

export const TYRES: Record<TyreCompound, TyreMeta> = {
  [TyreCompound.Soft]: {
    compound: TyreCompound.Soft,
    letter: "S",
    label: "Soft",
    color: "#ff2d3b",
    textColor: "#ffffff",
    description:
      "Highest grip, fastest warm-up, shortest life — the qualifying and short-stint choice.",
    assetKey: "soft",
  },
  [TyreCompound.Medium]: {
    compound: TyreCompound.Medium,
    letter: "M",
    label: "Medium",
    color: "#ffd60a",
    textColor: "#000000",
    description:
      "The balanced compound trading grip against durability — the common race baseline.",
    assetKey: "medium",
  },
  [TyreCompound.Hard]: {
    compound: TyreCompound.Hard,
    letter: "H",
    label: "Hard",
    color: "#e6e6e6",
    textColor: "#000000",
    description: "Lowest grip but longest life, enabling long stints and one-stop strategies.",
    assetKey: "hard",
  },
  [TyreCompound.Intermediate]: {
    compound: TyreCompound.Intermediate,
    letter: "I",
    label: "Intermediate",
    color: "#3fd64b",
    textColor: "#000000",
    description: "For a damp or drying track — clears standing water at lower depths than the wet.",
    assetKey: "intern",
  },
  [TyreCompound.Wet]: {
    compound: TyreCompound.Wet,
    letter: "W",
    label: "Wet",
    color: "#2f8fff",
    textColor: "#ffffff",
    description: "Full-wet tyre for heavy rain, clearing the most water and resisting aquaplaning.",
    assetKey: "wet",
  },
};

export const TYRE_LIST: readonly TyreMeta[] = Object.values(TYRES);

export function getTyre(compound: TyreCompound): TyreMeta {
  return TYRES[compound];
}

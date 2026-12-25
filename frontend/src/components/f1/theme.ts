// =============================================================================
// F1 Component Library — Design Tokens (re-export shim)
// =============================================================================
// These tokens are now defined centrally in the project design system
// (src/lib/design-system.ts). This module re-exports the subset the component
// library consumes so existing imports (`from "./theme"`) remain unchanged and
// there is a single source of truth — no duplicated color definitions.
// =============================================================================

export { F1_COLORS, SECTOR_COLORS, RPM_LED, healthColor } from "@/lib/design-system";

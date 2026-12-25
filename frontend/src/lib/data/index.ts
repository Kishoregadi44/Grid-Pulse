// =============================================================================
// Grid Pulse — Data Layer Barrel
// =============================================================================
// The single public entry point to the centralized data layer. UI code imports
// exclusively from "@/lib/data" — never from an individual module — so internal
// organization can evolve without touching consumers, and the mock sources can
// later be replaced by API-backed modules behind this barrel.
// =============================================================================

export * from "./types";
export * from "./teams";
export * from "./drivers";
export * from "./circuits";
export * from "./tyres";
export * from "./weather";
export * from "./calendar";
export * from "./standings";
export * from "./session";
export * from "./timing";
export * from "./race-control";
export * from "./telemetry";
export * from "./selectors";
export * from "./historicalStats";
export * from "./analytics";
export * from "./season2026";
export * from "./predictions";

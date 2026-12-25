import * as React from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CURRENT_ROUND, isDriverCode, ROUND_COUNT, SessionType, type DriverCode } from "@/lib/data";

export type ThemeMode = "dark" | "light";
export type UnitSystem = "metric" | "imperial";
export type DataMode = "snapshot" | "historical" | "live";

export const ACTIVE_SEASON_YEAR = 2026;

export interface AppState {
  selectedDriver: DriverCode;
  compareDriver: DriverCode;
  selectedRound: number;
  sessionType: SessionType;
  theme: ThemeMode;
  units: UnitSystem;
  highContrast: boolean;
  hardwareAcceleration: boolean;
  animationsEnabled: boolean;
  chartGrid: boolean;
  dataMode: DataMode;
}

export interface AppStateContextValue extends AppState {
  isHydrated: boolean;
  setSelectedDriver: (driver: DriverCode) => void;
  setCompareDriver: (driver: DriverCode) => void;
  setSelectedRound: (round: number) => void;
  setSessionType: (sessionType: SessionType) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setUnits: (units: UnitSystem) => void;
  setHighContrast: (enabled: boolean) => void;
  setHardwareAcceleration: (enabled: boolean) => void;
  setAnimationsEnabled: (enabled: boolean) => void;
  setChartGrid: (enabled: boolean) => void;
  setDataMode: (mode: DataMode) => void;
  updateState: (patch: Partial<AppState>) => void;
  resetState: () => void;
}

// eslint-disable-next-line react-refresh/only-export-components
export const DEFAULT_APP_STATE: AppState = {
  selectedDriver: "VER",
  compareDriver: "NOR",
  selectedRound: CURRENT_ROUND?.round ?? 1,
  sessionType: SessionType.Race,
  theme: "dark",
  units: "metric",
  highContrast: false,
  hardwareAcceleration: true,
  animationsEnabled: true,
  chartGrid: true,
  dataMode: "live",
};

const STORAGE_KEY = "grid-pulse:app-state:v1";

const VALID_SESSIONS = new Set<string>(Object.values(SessionType));
const VALID_THEMES = new Set<string>(["dark", "light"]);
const VALID_UNITS = new Set<string>(["metric", "imperial"]);
const VALID_DATA_MODES = new Set<string>(["snapshot", "historical", "live"]);

function sanitizeStoredState(raw: unknown): AppState {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_APP_STATE;
  }

  const record = raw as Record<string, unknown>;

  const selectedDriver =
    typeof record.selectedDriver === "string" && isDriverCode(record.selectedDriver)
      ? record.selectedDriver
      : DEFAULT_APP_STATE.selectedDriver;

  const compareDriver =
    typeof record.compareDriver === "string" && isDriverCode(record.compareDriver)
      ? record.compareDriver
      : DEFAULT_APP_STATE.compareDriver;

  const maxRound = Math.max(1, ROUND_COUNT);
  const selectedRound =
    typeof record.selectedRound === "number" &&
    Number.isInteger(record.selectedRound) &&
    record.selectedRound >= 1 &&
    record.selectedRound <= maxRound
      ? record.selectedRound
      : DEFAULT_APP_STATE.selectedRound;

  const sessionType =
    typeof record.sessionType === "string" && VALID_SESSIONS.has(record.sessionType)
      ? (record.sessionType as SessionType)
      : DEFAULT_APP_STATE.sessionType;

  const theme =
    typeof record.theme === "string" && VALID_THEMES.has(record.theme)
      ? (record.theme as ThemeMode)
      : DEFAULT_APP_STATE.theme;

  const units =
    typeof record.units === "string" && VALID_UNITS.has(record.units)
      ? (record.units as UnitSystem)
      : DEFAULT_APP_STATE.units;

  const dataMode =
    typeof record.dataMode === "string" && VALID_DATA_MODES.has(record.dataMode)
      ? (record.dataMode as DataMode)
      : DEFAULT_APP_STATE.dataMode;

  return {
    selectedDriver,
    compareDriver,
    selectedRound,
    sessionType,
    theme,
    units,
    highContrast:
      typeof record.highContrast === "boolean"
        ? record.highContrast
        : DEFAULT_APP_STATE.highContrast,
    hardwareAcceleration:
      typeof record.hardwareAcceleration === "boolean"
        ? record.hardwareAcceleration
        : DEFAULT_APP_STATE.hardwareAcceleration,
    animationsEnabled:
      typeof record.animationsEnabled === "boolean"
        ? record.animationsEnabled
        : DEFAULT_APP_STATE.animationsEnabled,
    chartGrid:
      typeof record.chartGrid === "boolean" ? record.chartGrid : DEFAULT_APP_STATE.chartGrid,
    dataMode,
  };
}

function applyDocumentAttributes(state: AppState): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  root.classList.add(state.theme);
  root.setAttribute("data-theme", state.theme);
  root.classList.toggle("high-contrast", state.highContrast);
  root.setAttribute("data-contrast", state.highContrast ? "high" : "normal");
  root.classList.toggle("reduce-motion", !state.animationsEnabled);
  root.setAttribute("data-animations", state.animationsEnabled ? "enabled" : "disabled");
  root.setAttribute("data-gpu", state.hardwareAcceleration ? "on" : "off");
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(DEFAULT_APP_STATE);
  const [isHydrated, setIsHydrated] = useState(false);

  // Hydrate from localStorage only on the client after initial render so SSR markup matches.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        const next = sanitizeStoredState(parsed);
        setState(next);
        applyDocumentAttributes(next);
      } else {
        applyDocumentAttributes(DEFAULT_APP_STATE);
      }
    } catch {
      applyDocumentAttributes(DEFAULT_APP_STATE);
    } finally {
      setIsHydrated(true);
    }
  }, []);

  // Persist and sync DOM theme/accessibility attributes whenever state changes post-hydration.
  useEffect(() => {
    if (!isHydrated) return;
    applyDocumentAttributes(state);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota / private mode errors.
    }
  }, [state, isHydrated]);

  const setSelectedDriver = useCallback((selectedDriver: DriverCode) => {
    setState((prev) => ({ ...prev, selectedDriver }));
  }, []);

  const setCompareDriver = useCallback((compareDriver: DriverCode) => {
    setState((prev) => ({ ...prev, compareDriver }));
  }, []);

  const setSelectedRound = useCallback((round: number) => {
    const maxRound = Math.max(1, ROUND_COUNT);
    const clamped = Math.max(1, Math.min(maxRound, Math.round(round)));
    setState((prev) => ({ ...prev, selectedRound: clamped }));
  }, []);

  const setSessionType = useCallback((sessionType: SessionType) => {
    setState((prev) => ({ ...prev, sessionType }));
  }, []);

  const setTheme = useCallback((theme: ThemeMode) => {
    setState((prev) => ({ ...prev, theme }));
  }, []);

  const toggleTheme = useCallback(() => {
    setState((prev) => ({ ...prev, theme: prev.theme === "dark" ? "light" : "dark" }));
  }, []);

  const setUnits = useCallback((units: UnitSystem) => {
    setState((prev) => ({ ...prev, units }));
  }, []);

  const setHighContrast = useCallback((highContrast: boolean) => {
    setState((prev) => ({ ...prev, highContrast }));
  }, []);

  const setHardwareAcceleration = useCallback((hardwareAcceleration: boolean) => {
    setState((prev) => ({ ...prev, hardwareAcceleration }));
  }, []);

  const setAnimationsEnabled = useCallback((animationsEnabled: boolean) => {
    setState((prev) => ({ ...prev, animationsEnabled }));
  }, []);

  const setChartGrid = useCallback((chartGrid: boolean) => {
    setState((prev) => ({ ...prev, chartGrid }));
  }, []);

  const setDataMode = useCallback((dataMode: DataMode) => {
    setState((prev) => ({ ...prev, dataMode }));
  }, []);

  const updateState = useCallback((patch: Partial<AppState>) => {
    setState((prev) => sanitizeStoredState({ ...prev, ...patch }));
  }, []);

  const resetState = useCallback(() => {
    setState(DEFAULT_APP_STATE);
    applyDocumentAttributes(DEFAULT_APP_STATE);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const value = useMemo<AppStateContextValue>(
    () => ({
      ...state,
      isHydrated,
      setSelectedDriver,
      setCompareDriver,
      setSelectedRound,
      setSessionType,
      setTheme,
      toggleTheme,
      setUnits,
      setHighContrast,
      setHardwareAcceleration,
      setAnimationsEnabled,
      setChartGrid,
      setDataMode,
      updateState,
      resetState,
    }),
    [
      state,
      isHydrated,
      setSelectedDriver,
      setCompareDriver,
      setSelectedRound,
      setSessionType,
      setTheme,
      toggleTheme,
      setUnits,
      setHighContrast,
      setHardwareAcceleration,
      setAnimationsEnabled,
      setChartGrid,
      setDataMode,
      updateState,
      resetState,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error("useAppState must be used within an AppStateProvider");
  }
  return ctx;
}

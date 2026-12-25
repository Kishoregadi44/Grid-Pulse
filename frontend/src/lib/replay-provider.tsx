import * as React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppState } from "./app-state";
import {
  deriveReplayStateAt,
  fetchReplayPositions,
  fetchReplayTelemetry,
  fetchReplayTimeline,
  formatReplayClock,
  type ReplayPositionsBundle,
  type ReplayTeamRadio,
  type ReplayTelemetryCompareBundle,
  type ReplayTimelineBundle,
} from "./replay-clock";

export const SPEED_OPTIONS = [1, 2, 5, 10, 20, 30] as const;
export type PlaybackSpeed = (typeof SPEED_OPTIONS)[number];
export type ReplayViewMode = "replay" | "live" | "final";

export interface PlayRadioOptions {
  /** True when fired automatically by clock boundary crossing. */
  auto?: boolean;
  /** If true, clicking the already-playing clip toggles it off (default: true for manual calls). */
  toggleIfSame?: boolean;
}

export type DerivedReplayState = ReturnType<typeof deriveReplayStateAt>;

export interface ReplayContextValue {
  // Active round & data bundles
  roundNum: number;
  replayBundle: ReplayTimelineBundle | undefined;
  timelineLoading: boolean;
  timelineError: Error | null;
  positionsBundle: ReplayPositionsBundle | undefined;
  positionsLoading: boolean;
  telemetryBundle: ReplayTelemetryCompareBundle | undefined;
  telemetryLoading: boolean;
  telemetryDrivers: string[];

  // Derived snapshot strictly at effectiveTimeMs (smooth ~15fps for map/charts)
  derived: DerivedReplayState | null;
  // Derived snapshot throttled to ~1Hz during playback for readable fast-changing numbers
  displayDerived: DerivedReplayState | null;

  // Canonical master clock state
  replayTimeMs: number;
  effectiveTimeMs: number;
  displayTimeMs: number;
  raceDurationMs: number;
  isPlaying: boolean;
  playbackSpeed: PlaybackSpeed;
  viewMode: ReplayViewMode;
  isLiveSession: boolean;
  activeLap: number;
  totalLaps: number;

  // Shared cursor refs for O(1) monotonic forward sampling
  posCursorRef: React.MutableRefObject<Record<string, number>>;
  telCursorRef: React.MutableRefObject<Record<string, number>>;

  // Transport bar preferences
  showFlagsOnBar: boolean;
  setShowFlagsOnBar: React.Dispatch<React.SetStateAction<boolean>>;

  // Clock actions
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  setPlaybackSpeed: (speed: PlaybackSpeed) => void;
  setViewMode: (mode: ReplayViewMode) => void;
  seekToMs: (ms: number) => void;
  seekToLap: (lap: number, driverCode?: string) => void;

  // On-demand telemetry driver registration (union across active views)
  registerTelemetryDrivers: (sourceId: string, codes: string[]) => void;

  // Shared singleton Web Audio API Team Radio controller
  radioVolume: number;
  radioMuted: boolean;
  setRadioVolume: (volume: number) => void;
  setRadioMuted: (muted: boolean) => void;
  playRadioClip: (
    clip: Pick<ReplayTeamRadio, "id" | "audioUrl" | "code">,
    opts?: PlayRadioOptions,
  ) => void;
  stopRadio: () => void;
  playingRadioId: string | null;
  radioError: string | null;
  registerRadioFilter: (sourceId: string, driverCode: string | null) => void;

  // Formatting helper
  formatReplayClock: (ms: number) => string;
}

const DEFAULT_DURATION_MS = 5_400_000;
const RADIO_PREFS_KEY = "grid-pulse:radio-prefs:v1";
const DEFAULT_RADIO_VOLUME = 1.25;

function clampRadioVolume(v: number): number {
  if (!Number.isFinite(v)) return DEFAULT_RADIO_VOLUME;
  return Math.max(0, Math.min(2, v));
}

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function normalizeDriverCodes(codes: string[]): string[] {
  const unique = new Set<string>();
  for (const c of codes) {
    const clean = (c || "").trim().toUpperCase();
    if (clean) unique.add(clean);
  }
  return Array.from(unique).sort();
}

const ReplayContext = createContext<ReplayContextValue | null>(null);

export function ReplayProvider({ children }: { children: React.ReactNode }) {
  const { selectedRound } = useAppState();
  const roundNum = selectedRound || 23;

  // Concluded 2026 races are replay-only; flag ready for live feed integration.
  const isLiveSession = false;

  const [replayTimeMs, setReplayTimeMs] = useState(0);
  const [displayTimeMs, setDisplayTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeedState] = useState<PlaybackSpeed>(10);
  const [viewMode, setViewModeState] = useState<ReplayViewMode>("replay");
  const [showFlagsOnBar, setShowFlagsOnBar] = useState(true);

  // Union of active telemetry drivers requested by mounted pages
  const [telemetrySources, setTelemetrySources] = useState<Record<string, string[]>>({});

  // Shared radio preferences (persisted in localStorage)
  const [radioVolume, setRadioVolumeState] = useState<number>(DEFAULT_RADIO_VOLUME);
  const [radioMuted, setRadioMutedState] = useState<boolean>(false);
  const [radioPrefsHydrated, setRadioPrefsHydrated] = useState(false);
  const [playingRadioId, setPlayingRadioId] = useState<string | null>(null);
  const [radioError, setRadioError] = useState<string | null>(null);

  // Refs for clock, cursors, auto-trigger gating, and singleton Web Audio graph
  const replayTimeRef = useRef(0);
  const prevRadioTimeRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const lastDisplayCommitRef = useRef<number>(0);
  const posCursorRef = useRef<Record<string, number>>({});
  const telCursorRef = useRef<Record<string, number>>({});
  const radioFiltersRef = useRef<Record<string, string | null>>({});

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const compressorRef = useRef<DynamicsCompressorNode | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const playingRadioIdRef = useRef<string | null>(null);
  const radioVolumeRef = useRef<number>(DEFAULT_RADIO_VOLUME);
  const radioMutedRef = useRef<boolean>(false);
  const radioBundleRef = useRef<ReplayTimelineBundle | undefined>(undefined);
  const isPlayingRef = useRef(false);
  const viewModeRef = useRef<ReplayViewMode>("replay");

  // Keep refs mirrored for RAF tick & callbacks
  useEffect(() => {
    playingRadioIdRef.current = playingRadioId;
  }, [playingRadioId]);
  useEffect(() => {
    radioVolumeRef.current = radioVolume;
  }, [radioVolume]);
  useEffect(() => {
    radioMutedRef.current = radioMuted;
  }, [radioMuted]);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  // Hydrate persisted radio volume/mute prefs on client
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(RADIO_PREFS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { volume?: unknown; muted?: unknown };
        if (typeof parsed.volume === "number") {
          const nextVol = clampRadioVolume(parsed.volume);
          setRadioVolumeState(nextVol);
          radioVolumeRef.current = nextVol;
        }
        if (typeof parsed.muted === "boolean") {
          setRadioMutedState(parsed.muted);
          radioMutedRef.current = parsed.muted;
        }
      }
    } catch {
      // Ignore storage errors / private browsing
    } finally {
      setRadioPrefsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!radioPrefsHydrated) return;
    try {
      window.localStorage.setItem(
        RADIO_PREFS_KEY,
        JSON.stringify({ volume: radioVolume, muted: radioMuted }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [radioVolume, radioMuted, radioPrefsHydrated]);

  // Lazily initialize singleton Web Audio pipeline:
  // HTMLAudioElement -> MediaElementAudioSourceNode -> GainNode -> DynamicsCompressorNode -> destination
  const ensureAudioGraph = useCallback(() => {
    if (typeof window === "undefined") return null;

    let audio = audioElRef.current;
    if (!audio) {
      audio = new Audio();
      audio.preload = "auto";
      audio.crossOrigin = "anonymous";
      audio.onended = () => {
        setPlayingRadioId(null);
        playingRadioIdRef.current = null;
      };
      audio.onerror = () => {
        setPlayingRadioId(null);
        playingRadioIdRef.current = null;
        setRadioError("Audio unavailable");
      };
      audioElRef.current = audio;
    }

    if (!audioCtxRef.current) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const gain = ctx.createGain();
          const compressor = ctx.createDynamicsCompressor();

          // Gentle loudness leveling so boosted F1 team radio stays crisp without clipping
          compressor.threshold.setValueAtTime(-18, ctx.currentTime);
          compressor.knee.setValueAtTime(18, ctx.currentTime);
          compressor.ratio.setValueAtTime(6, ctx.currentTime);
          compressor.attack.setValueAtTime(0.005, ctx.currentTime);
          compressor.release.setValueAtTime(0.15, ctx.currentTime);

          gain.gain.setValueAtTime(
            radioMutedRef.current ? 0 : clampRadioVolume(radioVolumeRef.current),
            ctx.currentTime,
          );

          const source = ctx.createMediaElementSource(audio);
          source.connect(gain);
          gain.connect(compressor);
          compressor.connect(ctx.destination);

          audioCtxRef.current = ctx;
          gainNodeRef.current = gain;
          compressorRef.current = compressor;
          mediaSourceRef.current = source;
        }
      } catch {
        // Fallback to direct HTMLAudioElement volume if Web Audio API is unavailable
      }
    }

    const ctx = audioCtxRef.current;
    const gain = gainNodeRef.current;
    if (ctx && gain) {
      gain.gain.setTargetAtTime(
        radioMutedRef.current ? 0 : clampRadioVolume(radioVolumeRef.current),
        ctx.currentTime,
        0.015,
      );
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
    } else {
      audio.muted = radioMutedRef.current;
      audio.volume = Math.max(0, Math.min(1, radioVolumeRef.current));
    }

    return audio;
  }, []);

  // Apply volume & mute changes live to the active GainNode / HTMLAudioElement
  useEffect(() => {
    const ctx = audioCtxRef.current;
    const gain = gainNodeRef.current;
    const target = radioMuted ? 0 : clampRadioVolume(radioVolume);
    if (ctx && gain) {
      gain.gain.setTargetAtTime(target, ctx.currentTime, 0.015);
    } else if (audioElRef.current) {
      audioElRef.current.muted = radioMuted;
      audioElRef.current.volume = Math.max(0, Math.min(1, radioVolume));
    }
  }, [radioVolume, radioMuted]);

  const stopRadio = useCallback(() => {
    const audio = audioElRef.current;
    if (audio) {
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // Ignore if not seekable
      }
    }
    setPlayingRadioId(null);
    playingRadioIdRef.current = null;
  }, []);

  // Clean up audio element & context on provider unmount
  useEffect(() => {
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.src = "";
        audioElRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const setRadioVolume = useCallback((volume: number) => {
    const next = clampRadioVolume(volume);
    radioVolumeRef.current = next;
    setRadioVolumeState(next);
    if (next > 0 && radioMutedRef.current) {
      radioMutedRef.current = false;
      setRadioMutedState(false);
    }
  }, []);

  const setRadioMuted = useCallback((muted: boolean) => {
    radioMutedRef.current = muted;
    setRadioMutedState(muted);
  }, []);

  const playRadioClip = useCallback(
    (clip: Pick<ReplayTeamRadio, "id" | "audioUrl" | "code">, opts?: PlayRadioOptions) => {
      const isAuto = opts?.auto ?? false;
      const toggleIfSame = opts?.toggleIfSame ?? !isAuto;

      if (toggleIfSame && playingRadioIdRef.current === clip.id) {
        stopRadio();
        return;
      }

      if (!clip.audioUrl || !clip.audioUrl.trim()) {
        if (!isAuto) {
          stopRadio();
          setRadioError("Audio unavailable");
        }
        return;
      }

      const audio = ensureAudioGraph();
      if (!audio) {
        if (!isAuto) setRadioError("Audio unavailable");
        return;
      }

      setRadioError(null);
      try {
        audio.pause();
        audio.src = clip.audioUrl;
        audio.load();
        const playPromise = audio.play();
        playingRadioIdRef.current = clip.id;
        setPlayingRadioId(clip.id);
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {
            if (playingRadioIdRef.current === clip.id) {
              playingRadioIdRef.current = null;
              setPlayingRadioId(null);
            }
            if (!isAuto) {
              setRadioError("Audio unavailable");
            }
          });
        }
      } catch {
        playingRadioIdRef.current = null;
        setPlayingRadioId(null);
        if (!isAuto) {
          setRadioError("Audio unavailable");
        }
      }
    },
    [ensureAudioGraph, stopRadio],
  );

  const registerRadioFilter = useCallback((sourceId: string, driverCode: string | null) => {
    const clean = driverCode ? driverCode.trim().toUpperCase() : null;
    if (clean) {
      radioFiltersRef.current[sourceId] = clean;
    } else {
      delete radioFiltersRef.current[sourceId];
    }
    // Switching driver filters must never trigger historical clips
    prevRadioTimeRef.current = replayTimeRef.current;
  }, []);

  const registerTelemetryDrivers = useCallback((sourceId: string, codes: string[]) => {
    const normalized = normalizeDriverCodes(codes);
    setTelemetrySources((prev) => {
      const existing = prev[sourceId];
      if (normalized.length === 0) {
        if (!existing) return prev;
        const next = { ...prev };
        delete next[sourceId];
        return next;
      }
      if (existing && sameStringArray(existing, normalized)) {
        return prev;
      }
      return { ...prev, [sourceId]: normalized };
    });
  }, []);

  const telemetryDrivers = useMemo(() => {
    const merged = new Set<string>();
    for (const list of Object.values(telemetrySources)) {
      for (const code of list) merged.add(code);
    }
    return Array.from(merged).sort();
  }, [telemetrySources]);

  const telemetryDriversKey = telemetryDrivers.join(",");

  // 1. Canonical timestamped replay timeline bundle
  const {
    data: replayBundle,
    isLoading: timelineLoading,
    error: timelineErrorRaw,
  } = useQuery({
    queryKey: ["replay-timeline", roundNum],
    queryFn: () => fetchReplayTimeline(roundNum),
    staleTime: 1000 * 60 * 30,
  });

  useEffect(() => {
    radioBundleRef.current = replayBundle;
  }, [replayBundle]);

  // 2. Genuine ~8Hz track positions stream (all drivers)
  const { data: positionsBundle, isFetching: positionsLoading } = useQuery({
    queryKey: ["replay-positions", roundNum],
    queryFn: () => fetchReplayPositions(roundNum),
    enabled: Boolean(replayBundle),
    staleTime: 1000 * 60 * 30,
  });

  // 3. Genuine ~8Hz car telemetry stream for union of requested drivers
  const { data: telemetryBundle, isFetching: telemetryLoading } = useQuery({
    queryKey: ["replay-telemetry", roundNum, telemetryDriversKey],
    queryFn: () => fetchReplayTelemetry(roundNum, telemetryDrivers),
    enabled: Boolean(replayBundle) && telemetryDrivers.length > 0 && viewMode === "replay",
    staleTime: 1000 * 60 * 30,
  });

  const raceDurationMs = replayBundle?.raceDurationMs ?? DEFAULT_DURATION_MS;

  // Reset master clock, cursors, and radio trigger state when changing Grand Prix
  useEffect(() => {
    setIsPlaying(false);
    isPlayingRef.current = false;
    setReplayTimeMs(0);
    setDisplayTimeMs(0);
    replayTimeRef.current = 0;
    lastDisplayCommitRef.current = 0;
    prevRadioTimeRef.current = 0;
    posCursorRef.current = {};
    telCursorRef.current = {};
    stopRadio();
    setRadioError(null);
  }, [roundNum, stopRadio]);

  // Keep ref in sync with React state
  useEffect(() => {
    replayTimeRef.current = replayTimeMs;
  }, [replayTimeMs]);

  // Auto-trigger team radio clips strictly on forward boundary crossing during replay
  const checkRadioAutoTrigger = useCallback(
    (prevMs: number, nextMs: number) => {
      if (!isPlayingRef.current || viewModeRef.current !== "replay") {
        prevRadioTimeRef.current = nextMs;
        return;
      }
      const bundle = radioBundleRef.current;
      if (!bundle || nextMs <= prevMs) {
        prevRadioTimeRef.current = nextMs;
        return;
      }

      const activeFilters = Object.values(radioFiltersRef.current).filter((v): v is string =>
        Boolean(v),
      );
      if (activeFilters.length === 0) {
        prevRadioTimeRef.current = nextMs;
        return;
      }

      const filterSet = new Set(activeFilters);
      let candidate: ReplayTeamRadio | null = null;
      for (const clip of bundle.teamRadio) {
        if (clip.tMs > prevMs && clip.tMs <= nextMs && filterSet.has(clip.code.toUpperCase())) {
          if (clip.audioUrl && clip.audioUrl.trim()) {
            candidate = clip;
          }
        }
      }

      prevRadioTimeRef.current = nextMs;
      if (candidate) {
        playRadioClip(candidate, { auto: true, toggleIfSame: false });
      }
    },
    [playRadioClip],
  );

  // Smooth requestAnimationFrame master replay clock
  useEffect(() => {
    if (!isPlaying || viewMode !== "replay" || !replayBundle) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    let lastUiCommit = 0;
    prevRadioTimeRef.current = replayTimeRef.current;

    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const deltaMs = Math.min(250, Math.max(0, now - lastFrameRef.current));
      lastFrameRef.current = now;

      const prev = replayTimeRef.current;
      const next = Math.min(raceDurationMs, prev + deltaMs * playbackSpeed);
      replayTimeRef.current = next;

      checkRadioAutoTrigger(prev, next);

      // Throttle React state updates to ~15fps for snappy smooth map/charts
      if (now - lastUiCommit >= 64 || next >= raceDurationMs) {
        lastUiCommit = now;
        setReplayTimeMs(next);
      }

      // Throttle readable numeric readouts to ~1Hz (1000ms wall-clock)
      if (now - lastDisplayCommitRef.current >= 1000 || next >= raceDurationMs) {
        lastDisplayCommitRef.current = now;
        setDisplayTimeMs(next);
      }

      if (next >= raceDurationMs) {
        setIsPlaying(false);
        isPlayingRef.current = false;
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
  }, [isPlaying, playbackSpeed, raceDurationMs, replayBundle, viewMode, checkRadioAutoTrigger]);

  const seekToMs = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(raceDurationMs, ms));
      replayTimeRef.current = clamped;
      // Never auto-trigger skipped or historical clips on seek
      prevRadioTimeRef.current = clamped;
      // Invalidate monotonic cursors so next lookup uses binary search
      posCursorRef.current = {};
      telCursorRef.current = {};
      lastDisplayCommitRef.current =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      setReplayTimeMs(clamped);
      setDisplayTimeMs(clamped);
    },
    [raceDurationMs],
  );

  // Seek strictly to the real startMs of a lap without starting or stopping playback
  const seekToLap = useCallback(
    (lap: number, driverCode?: string) => {
      if (!replayBundle) return;
      const targetLap = Math.max(1, Math.round(lap));
      const cleanDriver = driverCode?.trim().toUpperCase();

      if (cleanDriver) {
        const drv = replayBundle.drivers.find((d) => d.code.toUpperCase() === cleanDriver);
        if (drv && drv.laps.length > 0) {
          const exact = drv.laps.find((l) => l.lap === targetLap);
          if (exact) {
            seekToMs(exact.startMs);
            return;
          }
          // Fallback to closest recorded lap <= targetLap, or first lap
          let fallback = drv.laps[0];
          for (const l of drv.laps) {
            if (l.lap <= targetLap) fallback = l;
            else break;
          }
          seekToMs(fallback.startMs);
          return;
        }
      }

      // No specific driver: use earliest startMs for that lap across the field
      let earliest: number | null = null;
      for (const d of replayBundle.drivers) {
        const row = d.laps.find((l) => l.lap === targetLap);
        if (row && (earliest === null || row.startMs < earliest)) {
          earliest = row.startMs;
        }
      }
      if (earliest !== null) {
        seekToMs(earliest);
      }
    },
    [replayBundle, seekToMs],
  );

  const play = useCallback(() => {
    if (viewModeRef.current === "final") {
      setViewModeState("replay");
      viewModeRef.current = "replay";
      seekToMs(0);
    }
    if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume().catch(() => {});
    }
    prevRadioTimeRef.current = replayTimeRef.current;
    isPlayingRef.current = true;
    setIsPlaying(true);
  }, [seekToMs]);

  const pause = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    setDisplayTimeMs(replayTimeRef.current);
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      pause();
    } else {
      play();
    }
  }, [play, pause]);

  const setPlaybackSpeed = useCallback((speed: PlaybackSpeed) => {
    setPlaybackSpeedState(speed);
  }, []);

  const setViewMode = useCallback((mode: ReplayViewMode) => {
    viewModeRef.current = mode;
    setViewModeState(mode);
    if (mode !== "replay") {
      isPlayingRef.current = false;
      setIsPlaying(false);
    }
    prevRadioTimeRef.current = replayTimeRef.current;
  }, []);

  const effectiveTimeMs = viewMode === "final" ? raceDurationMs : replayTimeMs;
  const effectiveDisplayTimeMs =
    viewMode === "final" ? raceDurationMs : isPlaying ? displayTimeMs : replayTimeMs;

  const derived = useMemo(() => {
    if (!replayBundle) return null;
    return deriveReplayStateAt(replayBundle, effectiveTimeMs, positionsBundle);
  }, [replayBundle, effectiveTimeMs, positionsBundle]);

  const displayDerived = useMemo(() => {
    if (!replayBundle) return null;
    return deriveReplayStateAt(replayBundle, effectiveDisplayTimeMs, positionsBundle);
  }, [replayBundle, effectiveDisplayTimeMs, positionsBundle]);

  const activeLap = derived?.currentLap ?? 1;
  const totalLaps = replayBundle?.totalLaps ?? 58;

  const timelineError = timelineErrorRaw instanceof Error ? timelineErrorRaw : null;

  const value = useMemo<ReplayContextValue>(
    () => ({
      roundNum,
      replayBundle,
      timelineLoading,
      timelineError,
      positionsBundle,
      positionsLoading,
      telemetryBundle,
      telemetryLoading,
      telemetryDrivers,
      derived,
      displayDerived,
      replayTimeMs,
      effectiveTimeMs,
      displayTimeMs: effectiveDisplayTimeMs,
      raceDurationMs,
      isPlaying,
      playbackSpeed,
      viewMode,
      isLiveSession,
      activeLap,
      totalLaps,
      posCursorRef,
      telCursorRef,
      showFlagsOnBar,
      setShowFlagsOnBar,
      play,
      pause,
      togglePlay,
      setPlaybackSpeed,
      setViewMode,
      seekToMs,
      seekToLap,
      registerTelemetryDrivers,
      radioVolume,
      radioMuted,
      setRadioVolume,
      setRadioMuted,
      playRadioClip,
      stopRadio,
      playingRadioId,
      radioError,
      registerRadioFilter,
      formatReplayClock,
    }),
    [
      roundNum,
      replayBundle,
      timelineLoading,
      timelineError,
      positionsBundle,
      positionsLoading,
      telemetryBundle,
      telemetryLoading,
      telemetryDrivers,
      derived,
      displayDerived,
      replayTimeMs,
      effectiveTimeMs,
      effectiveDisplayTimeMs,
      raceDurationMs,
      isPlaying,
      playbackSpeed,
      viewMode,
      isLiveSession,
      activeLap,
      totalLaps,
      showFlagsOnBar,
      play,
      pause,
      togglePlay,
      setPlaybackSpeed,
      setViewMode,
      seekToMs,
      seekToLap,
      registerTelemetryDrivers,
      radioVolume,
      radioMuted,
      setRadioVolume,
      setRadioMuted,
      playRadioClip,
      stopRadio,
      playingRadioId,
      radioError,
      registerRadioFilter,
    ],
  );

  return <ReplayContext.Provider value={value}>{children}</ReplayContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useReplay(): ReplayContextValue {
  const ctx = useContext(ReplayContext);
  if (!ctx) {
    throw new Error("useReplay must be used within a ReplayProvider");
  }
  return ctx;
}

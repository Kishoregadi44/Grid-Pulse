// =============================================================================
// Grid Pulse — Canonical Timestamp Replay Engine (replayTimeMs)
// =============================================================================
// Drives Live Timing replay from one authoritative timestamp (`replayTimeMs`)
// aligned to `session_start_time = 0ms`. Uses O(1) forward cursor hints +
// binary search after seeking, and visually interpolates between neighboring
// genuine samples WITHOUT mutating or storing interpolated telemetry.
// =============================================================================

import { getAnalyticsApiBaseUrl } from "./data/analytics";
import type { TrackOutlineData } from "./data/season2026";

export interface ReplayLapRow {
  lap: number;
  pos: number;
  startMs: number;
  endMs: number;
  s1Ms: number | null;
  s2Ms: number | null;
  s3Ms: number | null;
  lapSec: number | null;
  lastLap: string;
  bestLap: string;
  bestSec: number | null;
  s1Sec: number | null;
  s2Sec: number | null;
  s3Sec: number | null;
  s1: string;
  s2: string;
  s3: string;
  compound: string;
  life: number;
  pinMs: number | null;
  poutMs: number | null;
  deleted: boolean;
  stSpd?: number | null;
  i1Spd?: number | null;
  i2Spd?: number | null;
}

export interface ReplayDriverTimeline {
  code: string;
  gridPos: number;
  laps: ReplayLapRow[];
}

export interface ReplayPitStop {
  id: string;
  code: string;
  lap: number;
  stopNumber: number;
  pinMs: number;
  poutMs: number | null;
  tMs: number;
  pitLaneSec: number | null;
  stopSec?: number | null;
}

export interface ReplayTrackStatus {
  tMs: number;
  status: string;
  message: string;
  label: string;
}

export interface ReplayRaceControl {
  id: string;
  tMs: number;
  timeLabel: string;
  lap: number | null;
  category: string;
  flag: string;
  message: string;
  tone: "info" | "warning" | "positive";
}

export interface ReplayTeamRadio {
  id: string;
  tMs: number;
  timeLabel: string;
  code: string;
  audioUrl: string;
  f1Url: string;
}

export interface ReplayWeatherSample {
  tMs: number;
  airTemp: number;
  trackTemp: number;
  humidity: number;
  pressure: number;
  rainfall: number;
  windSpeed: number;
  windDirection: string;
}

export interface ReplayTimelineBundle {
  round: number;
  raceName: string;
  circuitId: string;
  totalLaps: number;
  t0Iso: string;
  sessionStartSec: number;
  raceDurationMs: number;
  trackOutline: TrackOutlineData | null;
  drivers: ReplayDriverTimeline[];
  pitStops: ReplayPitStop[];
  trackStatus: ReplayTrackStatus[];
  raceControl: ReplayRaceControl[];
  teamRadio: ReplayTeamRadio[];
  weather: ReplayWeatherSample[];
}

export interface ReplayDriverPositions {
  t: number[];
  x: number[];
  y: number[];
}

export interface ReplayPositionsBundle {
  round: number;
  raceName: string;
  available: boolean;
  driverCount: number;
  totalSamples: number;
  sampleRateHz: number;
  drivers: Record<string, ReplayDriverPositions>;
}

export interface ReplayDriverTelemetry {
  round: number;
  driver: string;
  available: boolean;
  sampleCount: number;
  sampleRateHz: number;
  t: number[];
  s: number[];
  r: number[];
  g: number[];
  th: number[];
  br: number[];
  drs: number[];
  x: number[];
  y: number[];
}

export interface ReplayTelemetryCompareBundle {
  round: number;
  raceName: string;
  drivers: Record<string, ReplayDriverTelemetry>;
}

export interface InterpolatedTelemetry {
  speed: number;
  rpm: number;
  gear: number;
  throttle: number;
  brake: number;
  drs: number;
  x: number;
  y: number;
  sampleTimeMs: number;
}

export interface DerivedLeaderboardRow {
  pos: number;
  code: string;
  gridPos: number;
  positionsGained: number;
  gap: string;
  interval: string;
  gapSec: number | null;
  gapSource: "position" | "lap" | "sector" | "none";
  lastLap: string;
  bestLap: string;
  bestSec: number | null;
  sector1: string;
  sector2: string;
  sector3: string;
  s1Sec: number | null;
  s2Sec: number | null;
  s3Sec: number | null;
  tyre: string;
  tyreAge: number;
  pitStops: number;
  inPit: boolean;
  retired: boolean;
  lapsCompleted: number;
  activeLap: number;
  recentLaps: ReplayLapRow[];
  progressKey: number;
}

// ---------- Efficient lookup primitives (cursor + binary search) ----------

export function findIndexLE(times: number[], tMs: number, cursorHint = 0): number {
  const n = times.length;
  if (n === 0) return -1;
  if (tMs <= times[0]) return 0;
  if (tMs >= times[n - 1]) return n - 1;

  // O(1) fast path for monotonic forward playback
  if (cursorHint >= 0 && cursorHint < n - 1) {
    if (times[cursorHint] <= tMs && tMs <= times[cursorHint + 1]) {
      return cursorHint;
    }
    if (cursorHint + 2 < n && times[cursorHint + 1] <= tMs && tMs <= times[cursorHint + 2]) {
      return cursorHint + 1;
    }
  }

  let lo = 0;
  let hi = n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= tMs) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(0, hi);
}

export function sampleTelemetryAt(
  stream: ReplayDriverTelemetry | undefined,
  tMs: number,
  cursorMap?: Record<string, number>,
): InterpolatedTelemetry | null {
  if (!stream || !stream.available || stream.t.length === 0) return null;
  const key = stream.driver;
  const hint = cursorMap?.[key] ?? 0;
  const i0 = findIndexLE(stream.t, tMs, hint);
  if (cursorMap) cursorMap[key] = i0;
  if (i0 < 0) return null;

  const t0 = stream.t[i0];
  if (i0 >= stream.t.length - 1 || tMs <= t0) {
    return {
      speed: stream.s[i0] ?? 0,
      rpm: stream.r[i0] ?? 0,
      gear: stream.g[i0] ?? 0,
      throttle: stream.th[i0] ?? 0,
      brake: stream.br[i0] ?? 0,
      drs: stream.drs[i0] ?? 0,
      x: stream.x[i0] ?? 0,
      y: stream.y[i0] ?? 0,
      sampleTimeMs: t0,
    };
  }

  const i1 = i0 + 1;
  const t1 = stream.t[i1];
  const span = t1 - t0;
  // Do not interpolate across large telemetry gaps (> 2.5s)
  if (span <= 0 || span > 2500) {
    return {
      speed: stream.s[i0] ?? 0,
      rpm: stream.r[i0] ?? 0,
      gear: stream.g[i0] ?? 0,
      throttle: stream.th[i0] ?? 0,
      brake: stream.br[i0] ?? 0,
      drs: stream.drs[i0] ?? 0,
      x: stream.x[i0] ?? 0,
      y: stream.y[i0] ?? 0,
      sampleTimeMs: t0,
    };
  }

  const alpha = Math.max(0, Math.min(1, (tMs - t0) / span));
  const lerp = (a: number, b: number) => a + (b - a) * alpha;

  return {
    speed: Math.round(lerp(stream.s[i0] ?? 0, stream.s[i1] ?? 0)),
    rpm: Math.round(lerp(stream.r[i0] ?? 0, stream.r[i1] ?? 0)),
    gear: stream.g[i0] ?? 0, // discrete channel — never interpolate gear
    throttle: Math.round(lerp(stream.th[i0] ?? 0, stream.th[i1] ?? 0)),
    brake: stream.br[i0] ?? 0, // discrete/measured channel — preserve real sample
    drs: stream.drs[i0] ?? 0,
    x: lerp(stream.x[i0] ?? 0, stream.x[i1] ?? 0),
    y: lerp(stream.y[i0] ?? 0, stream.y[i1] ?? 0),
    sampleTimeMs: t0,
  };
}

export function samplePositionAt(
  stream: ReplayDriverPositions | undefined,
  code: string,
  tMs: number,
  cursorMap?: Record<string, number>,
): { x: number; y: number } | null {
  if (!stream || stream.t.length === 0) return null;
  const hint = cursorMap?.[code] ?? 0;
  const i0 = findIndexLE(stream.t, tMs, hint);
  if (cursorMap) cursorMap[code] = i0;
  if (i0 < 0) return null;

  const t0 = stream.t[i0];
  if (i0 >= stream.t.length - 1 || tMs <= t0) {
    return { x: stream.x[i0], y: stream.y[i0] };
  }
  const i1 = i0 + 1;
  const t1 = stream.t[i1];
  const span = t1 - t0;
  if (span <= 0 || span > 3000) {
    return { x: stream.x[i0], y: stream.y[i0] };
  }
  const alpha = Math.max(0, Math.min(1, (tMs - t0) / span));
  return {
    x: stream.x[i0] + (stream.x[i1] - stream.x[i0]) * alpha,
    y: stream.y[i0] + (stream.y[i1] - stream.y[i0]) * alpha,
  };
}

export function projectTrackXYToPercent(
  x: number,
  y: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  rotationDeg: number,
): { xPct: number; yPct: number } {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - cx;
  const dy = y - cy;
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;

  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.max(spanX, spanY);
  const pad = 0.08;
  const usable = 1 - pad * 2;
  return {
    xPct: (pad + (rx / scale + 0.5) * usable) * 100,
    yPct: (pad + (-ry / scale + 0.5) * usable) * 100,
  };
}

export function computeRotatedBounds(outline: TrackOutlineData | null): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  rotation: number;
  pointsPct: Array<{ x: number; y: number }>;
} | null {
  if (!outline || outline.points.length < 4) return null;
  const rawPts = outline.points;
  let sumX = 0;
  let sumY = 0;
  for (const p of rawPts) {
    sumX += p.x;
    sumY += p.y;
  }
  const cx = sumX / rawPts.length;
  const cy = sumY / rawPts.length;
  const rad = ((outline.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rotPts = rawPts.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  });
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of rotPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const rcx = (minX + maxX) / 2;
  const rcy = (minY + maxY) / 2;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const pad = 8;
  const availW = 100 - pad * 2;
  const availH = 100 - pad * 2;
  const scale = Math.min(availW / spanX, availH / spanY);

  const pointsPct = rotPts.map((p) => ({
    x: 50 + (p.x - rcx) * scale,
    y: 50 - (p.y - rcy) * scale,
  }));

  return {
    minX: rcx,
    maxX: scale,
    minY: rcy,
    maxY: 0,
    cx,
    cy,
    rotation: outline.rotation || 0,
    pointsPct,
  };
}

export function mapRawXYWithRotatedBounds(
  x: number,
  y: number,
  rb: NonNullable<ReturnType<typeof computeRotatedBounds>>,
): { xPct: number; yPct: number } {
  const rad = (rb.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - rb.cx;
  const dy = y - rb.cy;
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  return {
    xPct: 50 + (rx - rb.minX) * rb.maxX,
    yPct: 50 - (ry - rb.minY) * rb.maxX,
  };
}

// ---------- Arc-length circuit projection for continuous LIVE GAP ----------

interface CircuitArcTable {
  xs: number[];
  ys: number[];
  cumLen: number[];
  totalLen: number;
}

const arcTableCache = new WeakMap<TrackOutlineData, CircuitArcTable>();

function getCircuitArcTable(outline: TrackOutlineData | null): CircuitArcTable | null {
  if (!outline || outline.points.length < 10) return null;
  const cached = arcTableCache.get(outline);
  if (cached) return cached;
  const pts = outline.points;
  const xs: number[] = [];
  const ys: number[] = [];
  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 0; i < pts.length; i++) {
    xs.push(pts[i].x);
    ys.push(pts[i].y);
    if (i > 0) {
      totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      cumLen.push(totalLen);
    }
  }
  // Close loop back to start/finish line
  const closeDist = Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  totalLen += closeDist;
  if (totalLen <= 0) return null;
  const table: CircuitArcTable = { xs, ys, cumLen, totalLen };
  arcTableCache.set(outline, table);
  return table;
}

function projectXYToArcProgress(x: number, y: number, table: CircuitArcTable): number {
  const { xs, ys, cumLen, totalLen } = table;
  const n = xs.length;
  let bestDistSq = Infinity;
  let bestS = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x1 = xs[i];
    const y1 = ys[i];
    const dx = xs[j] - x1;
    const dy = ys[j] - y1;
    const segLenSq = dx * dx + dy * dy;
    let t = segLenSq > 0 ? ((x - x1) * dx + (y - y1) * dy) / segLenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = x1 + t * dx;
    const py = y1 + t * dy;
    const dSq = (x - px) * (x - px) + (y - py) * (y - py);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      const segLen = Math.sqrt(segLenSq);
      bestS = (cumLen[i] + t * segLen) / totalLen;
    }
  }
  return Math.max(0, Math.min(0.9999, bestS));
}

// ---------- State derivation from replayTimeMs ----------

export function deriveReplayStateAt(
  bundle: ReplayTimelineBundle,
  replayTimeMs: number,
  positionsBundle?: ReplayPositionsBundle | null,
): {
  currentLap: number;
  rows: DerivedLeaderboardRow[];
  trackStatus: ReplayTrackStatus | null;
  weather: ReplayWeatherSample | null;
  visiblePitStops: ReplayPitStop[];
  visibleRaceControl: ReplayRaceControl[];
  visibleTeamRadio: ReplayTeamRadio[];
  overallBestS1: number | null;
  overallBestS2: number | null;
  overallBestS3: number | null;
  overallBestLap: number | null;
} {
  let maxActiveLap = 1;
  let overallBestS1: number | null = null;
  let overallBestS2: number | null = null;
  let overallBestS3: number | null = null;
  let overallBestLap: number | null = null;

  const pitStopsByDrv: Record<string, ReplayPitStop[]> = {};
  const visiblePitStops: ReplayPitStop[] = [];
  for (const ps of bundle.pitStops) {
    if (ps.tMs <= replayTimeMs) {
      visiblePitStops.push(ps);
      (pitStopsByDrv[ps.code] ??= []).push(ps);
    }
  }

  const rawRows: Array<
    DerivedLeaderboardRow & {
      lastEndMs: number;
      rankPos: number;
      sectorRank: number;
      lastTimingMs: number;
    }
  > = [];

  for (const d of bundle.drivers) {
    const laps = d.laps;
    if (laps.length === 0) continue;

    // Find latest completed lap and active lap at replayTimeMs
    let completedIdx = -1;
    let activeIdx = 0;
    for (let i = 0; i < laps.length; i++) {
      const l = laps[i];
      if (l.endMs <= replayTimeMs) {
        completedIdx = i;
      } else {
        activeIdx = i;
        break;
      }
      activeIdx = i;
    }

    const completedLap = completedIdx >= 0 ? laps[completedIdx] : null;
    const currentLapRow = laps[activeIdx];
    const displayRow = completedLap ?? currentLapRow;

    const lastRecordedEnd = laps[laps.length - 1].endMs;
    const retired =
      completedIdx === laps.length - 1 &&
      replayTimeMs > lastRecordedEnd + 15000 &&
      currentLapRow.lap < bundle.totalLaps;

    const inPit = laps.some(
      (l) =>
        l.pinMs !== null &&
        l.pinMs <= replayTimeMs &&
        (l.poutMs === null ? replayTimeMs <= l.endMs : replayTimeMs <= l.poutMs),
    );

    const completedNum = completedLap ? completedLap.lap : 0;
    const activeNum = Math.min(bundle.totalLaps, currentLapRow.lap);
    if (activeNum > maxActiveLap) maxActiveLap = activeNum;

    // Sector progression for current lap
    const s1Done = currentLapRow.s1Ms !== null && currentLapRow.s1Ms <= replayTimeMs;
    const s2Done = currentLapRow.s2Ms !== null && currentLapRow.s2Ms <= replayTimeMs;
    const s3Done = currentLapRow.s3Ms !== null && currentLapRow.s3Ms <= replayTimeMs;

    const s1Sec = s1Done ? currentLapRow.s1Sec : (completedLap?.s1Sec ?? null);
    const s2Sec = s2Done ? currentLapRow.s2Sec : (completedLap?.s2Sec ?? null);
    const s3Sec = s3Done ? currentLapRow.s3Sec : (completedLap?.s3Sec ?? null);

    // Real timestamped sector crossing for continuous gap updates (never interpolated)
    // sectorRank counts completed real timing lines: completedNum * 3 + (0|1|2)
    let sectorRank = completedNum * 3;
    let lastTimingMs = completedLap ? completedLap.endMs : 0;
    let gapSource: "lap" | "sector" | "none" = completedLap ? "lap" : "none";
    if (currentLapRow.lap === completedNum + 1) {
      if (s2Done && currentLapRow.s2Ms !== null) {
        sectorRank = completedNum * 3 + 2;
        lastTimingMs = currentLapRow.s2Ms;
        gapSource = "sector";
      } else if (s1Done && currentLapRow.s1Ms !== null) {
        sectorRank = completedNum * 3 + 1;
        lastTimingMs = currentLapRow.s1Ms;
        gapSource = "sector";
      }
    }

    // Track overall bests strictly from completed laps/sectors up to replayTimeMs
    for (let i = 0; i <= completedIdx; i++) {
      const lr = laps[i];
      if (!lr.deleted && lr.lapSec !== null && lr.lapSec > 0) {
        if (overallBestLap === null || lr.lapSec < overallBestLap) overallBestLap = lr.lapSec;
      }
      if (lr.s1Sec !== null && (overallBestS1 === null || lr.s1Sec < overallBestS1))
        overallBestS1 = lr.s1Sec;
      if (lr.s2Sec !== null && (overallBestS2 === null || lr.s2Sec < overallBestS2))
        overallBestS2 = lr.s2Sec;
      if (lr.s3Sec !== null && (overallBestS3 === null || lr.s3Sec < overallBestS3))
        overallBestS3 = lr.s3Sec;
    }

    const recentStart = Math.max(0, completedIdx - 3);
    const recentLaps = completedIdx >= 0 ? laps.slice(recentStart, completedIdx + 1) : [];

    // Progress key for ordering: lap completed + fraction of active lap elapsed
    const span = Math.max(1000, currentLapRow.endMs - currentLapRow.startMs);
    const frac = Math.max(0, Math.min(0.999, (replayTimeMs - currentLapRow.startMs) / span));
    const progressKey = retired
      ? completedNum - 1000
      : completedLap && completedIdx === laps.length - 1
        ? completedNum + 1 - Math.max(0, completedLap.endMs) / 1e8
        : completedNum + frac;

    rawRows.push({
      pos: displayRow.pos,
      code: d.code,
      gridPos: d.gridPos,
      positionsGained: 0,
      gap: "—",
      interval: "—",
      gapSec: null,
      gapSource,
      lastLap: completedLap ? completedLap.lastLap : "—",
      bestLap: completedLap ? completedLap.bestLap : "—",
      bestSec: completedLap ? completedLap.bestSec : null,
      sector1: s1Done ? currentLapRow.s1 : (completedLap?.s1 ?? "—"),
      sector2: s2Done ? currentLapRow.s2 : (completedLap?.s2 ?? "—"),
      sector3: s3Done ? currentLapRow.s3 : (completedLap?.s3 ?? "—"),
      s1Sec,
      s2Sec,
      s3Sec,
      tyre: displayRow.compound,
      tyreAge: displayRow.life,
      pitStops: (pitStopsByDrv[d.code] ?? []).length,
      inPit,
      retired,
      lapsCompleted: completedNum,
      activeLap: activeNum,
      recentLaps,
      progressKey,
      lastEndMs: completedLap ? completedLap.endMs : 0,
      rankPos: displayRow.pos,
      sectorRank,
      lastTimingMs,
    });
  }

  // Sort by completed lap / official timing position when same lap, else progress
  rawRows.sort((a, b) => {
    if (a.retired !== b.retired) return a.retired ? 1 : -1;
    if (a.lapsCompleted !== b.lapsCompleted) return b.lapsCompleted - a.lapsCompleted;
    if (a.rankPos !== b.rankPos && a.lapsCompleted > 0) return a.rankPos - b.rankPos;
    if (Math.abs(b.progressKey - a.progressKey) > 0.0005) return b.progressKey - a.progressKey;
    return a.gridPos - b.gridPos;
  });

  const leader = rawRows[0];
  let prevRefMs = leader?.lastTimingMs ?? 0;
  let prevRefRank = leader?.sectorRank ?? 0;
  let prevEndMs = leader?.lastEndMs ?? 0;

  // Compute continuous arc-length track progress from genuine ~7.58 Hz X/Y samples
  const arcTable = positionsBundle?.available ? getCircuitArcTable(bundle.trackOutline) : null;
  const continuousProgress = new Map<string, number>();
  if (arcTable && positionsBundle) {
    for (const row of rawRows) {
      if (row.retired || row.inPit) continue;
      const stream = positionsBundle.drivers[row.code];
      if (!stream || stream.t.length === 0) continue;
      const i0 = findIndexLE(stream.t, replayTimeMs, 0);
      if (i0 < 0) continue;
      const sampleT = stream.t[i0];
      if (Math.abs(replayTimeMs - sampleT) > 2500) continue;
      const pt = samplePositionAt(stream, row.code, replayTimeMs);
      if (!pt) continue;
      const sRaw = projectXYToArcProgress(pt.x, pt.y, arcTable);
      // Guard start/finish seam wraparound against the car's timing-lap fraction
      const lapFrac = row.progressKey - row.lapsCompleted;
      let sAdj = sRaw;
      if (sRaw > 0.85 && lapFrac < 0.25) sAdj = sRaw - 1;
      else if (sRaw < 0.15 && lapFrac > 0.75) sAdj = sRaw + 1;
      continuousProgress.set(row.code, row.lapsCompleted + sAdj);
    }
  }

  // Real reference lap pace (seconds per lap) from leader's active/recent completed lap
  const leaderLaps = leader ? (bundle.drivers.find((d) => d.code === leader.code)?.laps ?? []) : [];
  const leaderCompleted = leaderLaps.filter(
    (l) => l.endMs <= replayTimeMs && l.lapSec && l.lapSec > 50 && l.lapSec < 240,
  );
  const leaderActive = leaderLaps.find((l) => l.startMs <= replayTimeMs && replayTimeMs < l.endMs);
  const refLapSecRaw =
    (leaderActive?.lapSec && leaderActive.lapSec > 50 && leaderActive.lapSec < 240
      ? leaderActive.lapSec
      : null) ??
    leaderCompleted[leaderCompleted.length - 1]?.lapSec ??
    90.0;
  const refLapSec = Math.max(55, Math.min(220, refLapSecRaw));

  // Map driver code -> sector/lap crossing lookup for exact same-line comparison
  const driverMap = new Map(bundle.drivers.map((d) => [d.code, d.laps]));
  const crossingTimeAt = (code: string, rank: number): number | null => {
    if (rank <= 0) return null;
    const lapIdx = Math.floor((rank - 1) / 3);
    const sub = ((rank - 1) % 3) + 1; // 1=S1, 2=S2, 3=lap end (S3)
    const laps = driverMap.get(code);
    if (!laps) return null;
    const targetLap = lapIdx + 1;
    const lr = laps.find((l) => l.lap === targetLap);
    if (!lr) return null;
    if (sub === 1) return lr.s1Ms !== null && lr.s1Ms <= replayTimeMs ? lr.s1Ms : null;
    if (sub === 2) return lr.s2Ms !== null && lr.s2Ms <= replayTimeMs ? lr.s2Ms : null;
    return lr.endMs <= replayTimeMs ? lr.endMs : null;
  };

  const leaderProg = leader ? continuousProgress.get(leader.code) : undefined;

  const rows: DerivedLeaderboardRow[] = rawRows.map((row, idx) => {
    const pos = idx + 1;
    let gap = "—";
    let interval = "—";
    let gapSec: number | null = null;
    let gapSource: "position" | "lap" | "sector" | "none" = "none";

    if (row.retired) {
      gap = "OUT";
    } else if (pos === 1) {
      gap = "Leader";
      interval = "—";
      gapSec = 0;
      gapSource = leaderProg !== undefined ? "position" : row.gapSource;
    } else if (leader && row.lapsCompleted < leader.lapsCompleted) {
      const rowProg = continuousProgress.get(row.code);
      const progDelta =
        leaderProg !== undefined && rowProg !== undefined
          ? Math.max(0, leaderProg - rowProg)
          : null;
      if (progDelta !== null && progDelta < 0.92) {
        const dLead = progDelta * refLapSec;
        gap = `+${dLead.toFixed(3)}`;
        gapSec = dLead;
        gapSource = "position";
      } else {
        // Strictly preserve "+X L" when lapped
        const lapDiff = leader.lapsCompleted - row.lapsCompleted;
        gap = `+${lapDiff} L`;
        interval = "—";
        gapSource = "lap";
      }
    } else if (leader) {
      const rowProg = continuousProgress.get(row.code);
      if (leaderProg !== undefined && rowProg !== undefined && !row.inPit) {
        const progDelta = Math.max(0, leaderProg - rowProg);
        if (progDelta >= 0.98) {
          const lapDiff = Math.max(1, Math.floor(progDelta));
          gap = `+${lapDiff} L`;
          gapSource = "lap";
        } else {
          const dLead = progDelta * refLapSec;
          gap = `+${dLead.toFixed(3)}`;
          gapSec = dLead;
          gapSource = "position";
        }
      } else {
        // Fallback to highest real timing line both drivers have crossed on the same lap
        const sharedLeadRank = Math.min(row.sectorRank, leader.sectorRank);
        const rowLeadMs = crossingTimeAt(row.code, sharedLeadRank);
        const leadRefMs = crossingTimeAt(leader.code, sharedLeadRank);

        if (rowLeadMs !== null && leadRefMs !== null && sharedLeadRank > 0) {
          const dLead = Math.max(0, (rowLeadMs - leadRefMs) / 1000);
          gap = `+${dLead.toFixed(3)}`;
          gapSec = dLead;
          gapSource = sharedLeadRank % 3 === 0 ? "lap" : "sector";
        } else if (
          row.lapsCompleted === leader.lapsCompleted &&
          row.lastEndMs > 0 &&
          leader.lastEndMs > 0
        ) {
          const dLead = Math.max(0, (row.lastEndMs - leader.lastEndMs) / 1000);
          gap = `+${dLead.toFixed(3)}`;
          gapSec = dLead;
          gapSource = "lap";
        }
      }

      // Interval to car directly ahead
      const prevRow = idx > 0 ? rawRows[idx - 1] : null;
      const prevProg = prevRow ? continuousProgress.get(prevRow.code) : undefined;
      if (
        prevRow &&
        !prevRow.retired &&
        !row.inPit &&
        prevProg !== undefined &&
        rowProg !== undefined
      ) {
        const pDelta = Math.max(0, prevProg - rowProg);
        if (pDelta < 0.95) {
          interval = `+${(pDelta * refLapSec).toFixed(3)}`;
        }
      } else if (prevRow && !prevRow.retired && row.lapsCompleted === prevRow.lapsCompleted) {
        const sharedPrevRank = Math.min(row.sectorRank, prevRefRank);
        const rowPrevMs = crossingTimeAt(row.code, sharedPrevRank);
        const aheadMs = crossingTimeAt(prevRow.code, sharedPrevRank);
        if (rowPrevMs !== null && aheadMs !== null && sharedPrevRank > 0) {
          const dPrev = Math.max(0, (rowPrevMs - aheadMs) / 1000);
          interval = `+${dPrev.toFixed(3)}`;
        } else if (row.lastEndMs > 0 && prevEndMs > 0) {
          const dPrev = Math.max(0, (row.lastEndMs - prevEndMs) / 1000);
          interval = `+${dPrev.toFixed(3)}`;
        } else if (row.lastTimingMs > 0 && prevRefMs > 0 && row.sectorRank === prevRefRank) {
          interval = `+${Math.max(0, (row.lastTimingMs - prevRefMs) / 1000).toFixed(3)}`;
        }
      }

      prevRefMs = row.lastTimingMs;
      prevRefRank = row.sectorRank;
      prevEndMs = row.lastEndMs;
    }

    return {
      pos,
      code: row.code,
      gridPos: row.gridPos,
      positionsGained: row.gridPos - pos,
      gap,
      interval,
      gapSec,
      gapSource,
      lastLap: row.lastLap,
      bestLap: row.bestLap,
      bestSec: row.bestSec,
      sector1: row.sector1,
      sector2: row.sector2,
      sector3: row.sector3,
      s1Sec: row.s1Sec,
      s2Sec: row.s2Sec,
      s3Sec: row.s3Sec,
      tyre: row.tyre,
      tyreAge: row.tyreAge,
      pitStops: row.pitStops,
      inPit: row.inPit,
      retired: row.retired,
      lapsCompleted: row.lapsCompleted,
      activeLap: row.activeLap,
      recentLaps: row.recentLaps,
      progressKey: row.progressKey,
    };
  });

  // Active Track Status
  let trackStatus: ReplayTrackStatus | null = null;
  for (const ts of bundle.trackStatus) {
    if (ts.tMs <= replayTimeMs) trackStatus = ts;
    else break;
  }

  // Active Weather sample
  let weather: ReplayWeatherSample | null = bundle.weather[0] ?? null;
  for (const w of bundle.weather) {
    if (w.tMs <= replayTimeMs) weather = w;
    else break;
  }

  // Synchronized Race Control & Team Radio (strictly <= replayTimeMs, newest first)
  const visibleRaceControl: ReplayRaceControl[] = [];
  for (let i = bundle.raceControl.length - 1; i >= 0; i--) {
    if (bundle.raceControl[i].tMs <= replayTimeMs) visibleRaceControl.push(bundle.raceControl[i]);
  }
  const visibleTeamRadio: ReplayTeamRadio[] = [];
  for (let i = bundle.teamRadio.length - 1; i >= 0; i--) {
    if (bundle.teamRadio[i].tMs <= replayTimeMs) visibleTeamRadio.push(bundle.teamRadio[i]);
  }

  return {
    currentLap: maxActiveLap,
    rows,
    trackStatus,
    weather,
    visiblePitStops: visiblePitStops.slice().reverse(),
    visibleRaceControl,
    visibleTeamRadio,
    overallBestS1,
    overallBestS2,
    overallBestS3,
    overallBestLap,
  };
}

export function formatReplayClock(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// ---------- API fetchers ----------

const STATIC_REPLAY_VERSION = "v1";

async function decodeStaticGzipJson<T>(res: Response): Promise<T> {
  if (typeof DecompressionStream === "undefined" || !res.body) {
    return res.json() as Promise<T>;
  }
  const ds = new DecompressionStream("gzip");
  const decompressed = new Response(res.body.pipeThrough(ds));
  return decompressed.json() as Promise<T>;
}

function resolveReplayApiBase(): string | null {
  const configured = getAnalyticsApiBaseUrl();
  if (configured) return configured;
  if (import.meta.env?.DEV) return "http://127.0.0.1:8000";
  return null;
}

export async function fetchReplayTimeline(round: number): Promise<ReplayTimelineBundle> {
  const base = resolveReplayApiBase();
  const url = base
    ? `${base}/api/v1/2026/rounds/${round}/replay`
    : `/static-api/replay/${round}/timeline.json.gz?v=${STATIC_REPLAY_VERSION}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Replay timeline unavailable (HTTP ${res.status})`);
  return base ? (res.json() as Promise<ReplayTimelineBundle>) : decodeStaticGzipJson<ReplayTimelineBundle>(res);
}

export async function fetchReplayPositions(round: number): Promise<ReplayPositionsBundle> {
  const base = resolveReplayApiBase();
  const url = base
    ? `${base}/api/v1/2026/rounds/${round}/replay-positions`
    : `/static-api/replay/${round}/positions.json.gz?v=${STATIC_REPLAY_VERSION}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Replay positions unavailable (HTTP ${res.status})`);
  return base ? (res.json() as Promise<ReplayPositionsBundle>) : decodeStaticGzipJson<ReplayPositionsBundle>(res);
}

export async function fetchReplayTelemetry(
  round: number,
  drivers: string[],
): Promise<ReplayTelemetryCompareBundle> {
  const base = resolveReplayApiBase();
  if (base) {
    const q = encodeURIComponent(drivers.join(","));
    const res = await fetch(`${base}/api/v1/2026/rounds/${round}/replay-telemetry?drivers=${q}`);
    if (!res.ok) throw new Error(`Replay telemetry unavailable (HTTP ${res.status})`);
    return res.json() as Promise<ReplayTelemetryCompareBundle>;
  }
  const entries = await Promise.all(
    drivers.map(async (drv) => {
      const code = drv.toUpperCase();
      const res = await fetch(
        `/static-api/replay/${round}/drivers/${encodeURIComponent(code)}.json.gz?v=${STATIC_REPLAY_VERSION}`,
      );
      if (!res.ok) throw new Error(`Replay telemetry unavailable for ${code} (HTTP ${res.status})`);
      const data = await decodeStaticGzipJson<unknown>(res);
      return [code, data] as const;
    }),
  );
  return {
    round,
    drivers: Object.fromEntries(entries),
  } as unknown as ReplayTelemetryCompareBundle;
}

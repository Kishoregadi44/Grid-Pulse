// =============================================================================
// Grid Pulse — Real 2026 Season Data & Telemetry Layer
// =============================================================================
// 100% real 2026 Formula 1 data sourced from TracingInsights/2026 (22 rounds).
// Calls `VITE_ANALYTICS_API_URL` when configured & reachable, and falls back
// cleanly to `src/lib/data/generated/season2026.json` and
// `src/lib/data/generated/sampleTelemetry2026.json` for SSR/static builds.
// =============================================================================

import { getAnalyticsApiBaseUrl } from "./analytics";
import { DRIVERS } from "./drivers";
import { TEAMS } from "./teams";
import type { RealTelemetrySample } from "./telemetry";
import type {
  CircuitId,
  DriverCode,
  MessageTone,
  RaceControlMessage,
  TeamId,
  TrackCondition,
  Weather,
  WeatherCondition,
} from "./types";
import season2026Json from "./generated/season2026.json";
import sampleTelemetry2026Json from "./generated/sampleTelemetry2026.json";
import sampleTimeline2026Json from "./generated/sampleTimeline2026.json";

export interface TrackOutlinePoint {
  x: number;
  y: number;
}

export interface TrackOutlineCorner {
  number: number;
  x: number;
  y: number;
}

export interface TrackOutlineData {
  rotation: number;
  pitLossNormal?: number | null;
  pitLossSC?: number | null;
  points: TrackOutlinePoint[];
  corners: TrackOutlineCorner[];
}

export interface RoundClassificationRow {
  position: number;
  grid: number;
  positionsGained: number;
  code: DriverCode;
  teamId: TeamId;
  gap: string;
  interval: string;
  tyre: string;
  tyreAge: number;
  pitStops: number;
  lastLap: string;
  bestLap: string;
  sector1: string;
  sector2: string;
  sector3: string;
  drs: boolean;
  state: string;
  lapsCompleted: number;
  lapsLed: number;
}

export interface RoundDriverStandingSnapshot {
  position: number;
  code: DriverCode;
  points: number;
  racePoints: number;
  sprintPoints: number;
  wins: number;
  podiums: number;
}

export interface RoundConstructorStandingSnapshot {
  position: number;
  teamId: TeamId;
  points: number;
  racePoints: number;
  sprintPoints: number;
  wins: number;
}

export interface Round2026Summary {
  round: number;
  tiFolder: string;
  name: string;
  circuitId: CircuitId;
  date: string;
  dateRange: string;
  hasSprint: boolean;
  status: string;
  totalLaps: number;
  poleCode: DriverCode | null;
  winnerCode: DriverCode | null;
  sprintPoleCode: DriverCode | null;
  sprintWinnerCode: DriverCode | null;
  winningMarginSec: number | null;
  fastestLap: {
    code: DriverCode;
    seconds: number | null;
    time: string;
    lap: number | null;
  } | null;
  totalPitStops: number;
  totalOvertakes: number;
  weather: Weather;
  raceControlLog: RaceControlMessage[];
  classification: RoundClassificationRow[];
  sprintClassification: RoundClassificationRow[];
  driverStandingsAfterRound: RoundDriverStandingSnapshot[];
  constructorStandingsAfterRound: RoundConstructorStandingSnapshot[];
  trackOutline: TrackOutlineData | null;
}

export interface DriverFinishBucket {
  bucket: string;
  count: number;
}

export interface DriverGridToFinishRow {
  round: number;
  raceName: string;
  grid: number;
  finish: number | null;
  status: string;
  gained: number;
  points: number;
  lapsLed: number;
}

export interface Driver2026Analytics {
  code: DriverCode;
  firstName: string;
  lastName: string;
  fullName: string;
  number: number;
  teamId: TeamId;
  teammateCode: DriverCode | null;
  isRookie: boolean;
  rank: number;
  points: number;
  racePoints: number;
  sprintPoints: number;
  wins: number;
  sprintWins: number;
  podiums: number;
  poles: number;
  sprintPoles: number;
  fastestLaps: number;
  pointsFinishes: number;
  dnfs: number;
  starts: number;
  lapsCompleted: number;
  lapsLed: number;
  overtakesMade: number;
  positionsGainedTotal: number;
  bestFinish: number | null;
  avgFinish: number;
  avgGrid: number;
  sps: number;
  spsGrade: "S" | "A" | "B" | "C" | "D" | "F";
  tms: number;
  tmsGrade: "S" | "A" | "B" | "C" | "D" | "F";
  teamSharePct: number;
  leadVsTeammate: number;
  avgPointsVsTeammate: number;
  raceH2H: { wins: number; losses: number };
  qualiH2H: { wins: number; losses: number };
  finishDistribution: DriverFinishBucket[];
  gridToFinish: DriverGridToFinishRow[];
  pointsByRound: number[];
  rankByRound: number[];
  winsByRound: number[];
  podiumsByRound: number[];
  polesByRound: number[];
  lapsLedByRound: number[];
}

export interface Constructor2026Analytics {
  teamId: TeamId;
  chassis: string;
  rank: number;
  points: number;
  racePoints: number;
  sprintPoints: number;
  wins: number;
  podiums: number;
  poles: number;
  pointsFinishes: number;
  dnfs: number;
  lapsCompleted: number;
  mileageKm: number;
  drivers: DriverCode[];
  pointsByRound: number[];
  rankByRound: number[];
  racePointsByRound: number[];
  sprintPointsByRound: number[];
}

export interface BentoHighlightCard {
  id: string;
  label: string;
  value: string;
  holderCode: DriverCode;
  teamId?: TeamId;
  detail: string;
}

export type RecordFeedCategory = "Team" | "Driver" | "Rookie" | "Race" | "Track";

export interface RecordFeedItem {
  id: string;
  category: RecordFeedCategory;
  title: string;
  value: string;
  subtitle: string;
  driverCode?: DriverCode;
  teamId?: TeamId;
  round?: number;
}

export interface FastestLapRecordRow {
  round: number;
  raceName: string;
  circuitId: CircuitId;
  driverCode: DriverCode;
  teamId: TeamId;
  fastestLap: string;
  fastestLapSec: number;
  lapNumber: number | null;
}

export interface NextRaceTarget {
  round: number;
  name: string;
  dateIso: string;
  dateRange: string;
  circuitId: CircuitId;
}

export interface TimelineLapDriverRow {
  pos: number;
  code: DriverCode;
  gridPos: number;
  positionsGained: number;
  gap: string;
  interval: string;
  lastLap: string;
  bestLap: string;
  sector1: string;
  sector2: string;
  sector3: string;
  tyre: string;
  tyreAge: number;
  pitStops: number;
  state: string;
  lapsCompleted: number;
  sessionTimeSec: number | null;
}

export interface PitStopEvent {
  lap: number;
  code: DriverCode;
  stopNumber: number;
  compoundFrom: string;
  compoundTo: string;
  durationSec: number | null;
  sessionTimeSec: number;
}

export interface TeamRadioMessage {
  id: string;
  lap: number;
  code: DriverCode;
  timeLabel: string;
  sessionTimeSec: number;
  file: string;
  audioUrl: string;
  f1Url: string;
}

export interface RoundTimelineData {
  round: number;
  raceName: string;
  circuitId: CircuitId;
  totalLaps: number;
  laps: Record<string, TimelineLapDriverRow[]>;
  pitStops: PitStopEvent[];
  teamRadio: TeamRadioMessage[];
}

export interface TelemetryComparePoint {
  idx: number;
  pct: number;
  distance: number;
  speedA: number;
  speedB: number;
  throttleA: number;
  throttleB: number;
  brakeA: number;
  brakeB: number;
  gearA: number;
  gearB: number;
  drsA: number;
  drsB: number;
  timeDeltaSec: number;
  distanceGapM: number;
}

export interface TelemetryComparisonPayload {
  available: boolean;
  round: number;
  raceName: string;
  driverA: DriverCode;
  driverB: DriverCode;
  lapA: number | null;
  lapB: number | null;
  summary: {
    lapTimeA: string;
    lapTimeB: string;
    lapTimeDeltaSec: number | null;
    raceGapSec: number | null;
    estimatedDistanceGapM: number | null;
    leaderCode: DriverCode;
    maxSpeedA: number;
    maxSpeedB: number;
  } | null;
  points: TelemetryComparePoint[];
  reason: string | null;
}

export interface Season2026Dataset {
  year: number;
  source: string;
  roundsCount: number;
  featuredRound: number;
  nextRaceTarget?: NextRaceTarget;
  driverStandings: RoundDriverStandingSnapshot[];
  constructorStandings: RoundConstructorStandingSnapshot[];
  driverAnalytics: Record<string, Driver2026Analytics>;
  constructorAnalytics: Record<string, Constructor2026Analytics>;
  bentoHighlights: BentoHighlightCard[];
  recordsFeed: RecordFeedItem[];
  fastestLapsTable: FastestLapRecordRow[];
  highlights: Array<{ label: string; value: string; holderCode: DriverCode }>;
  rounds: Round2026Summary[];
}

export interface SessionLapEntry {
  lap: number;
  timeSec: number | null;
  timeFormatted: string;
  s1: string;
  s2: string;
  s3: string;
  compound: string;
  tyreAge: number;
  position: number | null;
}

export interface Telemetry2026Payload {
  available: boolean;
  year: number;
  round: number;
  raceName: string;
  circuitId: CircuitId | string;
  session: string;
  driver: DriverCode | string;
  selectedLap: number | null;
  sampleRound?: number;
  sampleRaceName?: string;
  laps: SessionLapEntry[];
  samples: RealTelemetrySample[];
  trackOutline: TrackOutlineData | null;
  reason: string | null;
}

const SEASON_2026 = season2026Json as unknown as Season2026Dataset;
const SAMPLE_TEL_2026 = sampleTelemetry2026Json as {
  year: number;
  round: number;
  raceName: string;
  circuitId: string;
  session: string;
  drivers: Record<string, { lap: number; samples: RealTelemetrySample[] }>;
};
const SAMPLE_TIMELINE_2026 = sampleTimeline2026Json as unknown as RoundTimelineData;

async function fetch2026Api<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
): Promise<T | null> {
  const baseUrl = getAnalyticsApiBaseUrl();
  if (!baseUrl) return null;

  const url = new URL(`${baseUrl}${path}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function getSeason2026Data(): Season2026Dataset {
  return SEASON_2026;
}

export function getRound2026(roundNum: number): Round2026Summary {
  return (
    SEASON_2026.rounds.find((r) => r.round === roundNum) ??
    SEASON_2026.rounds[SEASON_2026.rounds.length - 1]
  );
}

export function getDriver2026Analytics(code: DriverCode): Driver2026Analytics | undefined {
  return SEASON_2026.driverAnalytics[code];
}

export function getAllDriver2026Analytics(): Driver2026Analytics[] {
  return Object.values(SEASON_2026.driverAnalytics).sort((a, b) => a.rank - b.rank);
}

export function getConstructor2026Analytics(teamId: TeamId): Constructor2026Analytics | undefined {
  return SEASON_2026.constructorAnalytics[teamId];
}

export function getAllConstructor2026Analytics(): Constructor2026Analytics[] {
  return Object.values(SEASON_2026.constructorAnalytics).sort((a, b) => a.rank - b.rank);
}

export function getRoundStandingsSnapshot(roundNum: number): {
  driverStandings: RoundDriverStandingSnapshot[];
  constructorStandings: RoundConstructorStandingSnapshot[];
} {
  const r = getRound2026(roundNum);
  return {
    driverStandings: r.driverStandingsAfterRound,
    constructorStandings: r.constructorStandingsAfterRound,
  };
}

export function getRoundRaceControlLog(roundNum: number): RaceControlMessage[] {
  const r = getRound2026(roundNum);
  return r.raceControlLog.map((m) => ({
    time: m.time,
    message: m.message,
    tone: (m.tone as MessageTone) ?? ("info" as MessageTone),
  }));
}

export function getRoundWeather(roundNum: number): Weather {
  const r = getRound2026(roundNum);
  return {
    condition: r.weather.condition as WeatherCondition,
    label: r.weather.label,
    airTemp: r.weather.airTemp,
    trackTemp: r.weather.trackTemp,
    humidity: r.weather.humidity,
    rainChance: r.weather.rainChance,
    windSpeed: r.weather.windSpeed,
    windDirection: r.weather.windDirection,
    trackCondition: r.weather.trackCondition as TrackCondition,
  };
}

export function getTelemetry2026Snapshot(
  roundNum: number,
  session: string,
  driver: DriverCode,
): Telemetry2026Payload {
  const sampleRoundNum = SAMPLE_TEL_2026.round;
  const sampleRoundObj = getRound2026(sampleRoundNum);
  const entry = SAMPLE_TEL_2026.drivers[driver];
  const samples = entry?.samples ?? [];
  const isFallbackRound = roundNum !== sampleRoundNum;
  return {
    available: samples.length > 0,
    year: 2026,
    round: sampleRoundObj.round,
    raceName: sampleRoundObj.name,
    circuitId: sampleRoundObj.circuitId,
    session,
    driver,
    selectedLap: entry?.lap ?? null,
    sampleRound: sampleRoundNum,
    sampleRaceName: SAMPLE_TEL_2026.raceName,
    laps: entry
      ? [
          {
            lap: entry.lap,
            timeSec: null,
            timeFormatted: "—",
            s1: "—",
            s2: "—",
            s3: "—",
            compound: "M",
            tyreAge: 1,
            position: null,
          },
        ]
      : [],
    samples,
    trackOutline: sampleRoundObj.trackOutline,
    reason:
      samples.length > 0
        ? isFallbackRound
          ? `Showing cached R${sampleRoundNum} ${SAMPLE_TEL_2026.raceName} sample telemetry (connect Python API for Round ${roundNum} lap telemetry).`
          : null
        : `No cached sample telemetry for ${driver}.`,
  };
}

export async function fetch2026Overview(): Promise<Season2026Dataset> {
  const remote = await fetch2026Api<Partial<Season2026Dataset>>("/api/v1/2026/overview");
  if (!remote) return SEASON_2026;
  return { ...SEASON_2026, ...remote };
}

export async function fetch2026Round(
  roundNum: number,
  session = "race",
): Promise<Round2026Summary> {
  const remote = await fetch2026Api<Round2026Summary>(`/api/v1/2026/rounds/${roundNum}`, {
    session,
  });
  return remote ?? getRound2026(roundNum);
}

export async function fetch2026Standings(roundNum?: number): Promise<{
  driverStandings: RoundDriverStandingSnapshot[];
  constructorStandings: RoundConstructorStandingSnapshot[];
}> {
  const remote = await fetch2026Api<{
    driverStandings: RoundDriverStandingSnapshot[];
    constructorStandings: RoundConstructorStandingSnapshot[];
  }>("/api/v1/2026/standings", { round: roundNum });
  if (remote) return remote;
  return roundNum
    ? getRoundStandingsSnapshot(roundNum)
    : getRoundStandingsSnapshot(SEASON_2026.featuredRound);
}

export async function fetch2026DriverAnalytics(
  code: DriverCode,
): Promise<Driver2026Analytics | undefined> {
  const remote = await fetch2026Api<{ driver: Driver2026Analytics }>(
    `/api/v1/2026/drivers/${code}`,
  );
  return remote?.driver ?? getDriver2026Analytics(code);
}

export async function fetch2026Teams(): Promise<Constructor2026Analytics[]> {
  const remote = await fetch2026Api<{ teams: Constructor2026Analytics[] }>("/api/v1/2026/teams");
  return remote?.teams ?? getAllConstructor2026Analytics();
}

export function getNextRaceTarget(): NextRaceTarget {
  return (
    SEASON_2026.nextRaceTarget ?? {
      round: 1,
      name: "Bahrain Grand Prix 2027",
      dateIso: "2027-03-14T17:30:00Z",
      dateRange: "Mar 12 – 14",
      circuitId: "bahrain",
    }
  );
}

export function getSampleTimeline2026(): RoundTimelineData {
  return SAMPLE_TIMELINE_2026;
}

export function getRoundTimelineSnapshot(roundNum: number): RoundTimelineData {
  if (roundNum === SAMPLE_TIMELINE_2026.round) {
    return SAMPLE_TIMELINE_2026;
  }
  const r = getRound2026(roundNum);
  const finalLapRows: TimelineLapDriverRow[] = r.classification.map((c) => ({
    pos: c.position,
    code: c.code,
    gridPos: c.grid,
    positionsGained: c.positionsGained,
    gap: c.gap,
    interval: c.interval,
    lastLap: c.lastLap,
    bestLap: c.bestLap,
    sector1: c.sector1,
    sector2: c.sector2,
    sector3: c.sector3,
    tyre: c.tyre,
    tyreAge: c.tyreAge,
    pitStops: c.pitStops,
    state: c.state,
    lapsCompleted: c.lapsCompleted,
    sessionTimeSec: null,
  }));
  return {
    round: r.round,
    raceName: r.name,
    circuitId: r.circuitId,
    totalLaps: r.totalLaps,
    laps: { [String(r.totalLaps)]: finalLapRows },
    pitStops: [],
    teamRadio: [],
  };
}

export async function fetch2026RoundTimeline(roundNum: number): Promise<RoundTimelineData> {
  const remote = await fetch2026Api<RoundTimelineData>(`/api/v1/2026/rounds/${roundNum}/timeline`);
  if (remote) return remote;
  if (typeof window !== "undefined") {
    try {
      const response = await fetch(`/data/timelines-2026/${roundNum}.json`);
      if (response.ok) {
        const data = (await response.json()) as RoundTimelineData;
        if (data.round === roundNum && data.laps) return data;
      }
    } catch {
      /* The SSR snapshot remains available when offline. */
    }
  }
  return getRoundTimelineSnapshot(roundNum);
}

function parseGapToSec(gapStr: string): number | null {
  if (gapStr === "Leader") return 0;
  const cleaned = gapStr.replace("+", "").trim();
  if (!cleaned || cleaned.includes("LAP") || cleaned === "DNF" || cleaned === "—") return null;
  const v = Number.parseFloat(cleaned);
  return Number.isFinite(v) ? v : null;
}

export function computeTelemetryComparisonLocal(
  driverA: DriverCode,
  driverB: DriverCode,
  roundNum: number = SAMPLE_TEL_2026.round,
): TelemetryComparisonPayload {
  const rObj = getRound2026(roundNum);
  const entryA = SAMPLE_TEL_2026.drivers[driverA];
  const entryB = SAMPLE_TEL_2026.drivers[driverB];
  const samplesA = entryA?.samples ?? [];
  const samplesB = entryB?.samples ?? [];
  const len = Math.min(samplesA.length, samplesB.length);
  if (len === 0 || roundNum !== SAMPLE_TEL_2026.round) {
    return {
      available: false,
      round: SAMPLE_TEL_2026.round,
      raceName: SAMPLE_TEL_2026.raceName,
      driverA,
      driverB,
      lapA: entryA?.lap ?? null,
      lapB: entryB?.lap ?? null,
      summary: null,
      points: [],
      reason: `Cached comparison telemetry unavailable for round ${roundNum}: ${driverA} vs ${driverB}.`,
    };
  }

  const points: TelemetryComparePoint[] = [];
  for (let i = 0; i < len; i += 1) {
    const pa = samplesA[i];
    const pb = samplesB[i];
    const timeDelta = Math.round((pb.time - pa.time) * 1000) / 1000;
    const avgSpdMs = ((pa.speed + pb.speed) * 0.5) / 3.6;
    const distGapM = Math.round(avgSpdMs * timeDelta * 10) / 10;
    points.push({
      idx: i,
      pct: pa.pct,
      distance: Math.round((pa.distance + pb.distance) * 0.5 * 10) / 10,
      speedA: pa.speed,
      speedB: pb.speed,
      throttleA: pa.throttle,
      throttleB: pb.throttle,
      brakeA: pa.brake,
      brakeB: pb.brake,
      gearA: pa.gear,
      gearB: pb.gear,
      drsA: pa.drs,
      drsB: pb.drs,
      timeDeltaSec: timeDelta,
      distanceGapM: distGapM,
    });
  }

  const rowA = rObj.classification.find((c) => c.code === driverA);
  const rowB = rObj.classification.find((c) => c.code === driverB);
  const gapA = rowA ? parseGapToSec(rowA.gap) : null;
  const gapB = rowB ? parseGapToSec(rowB.gap) : null;
  const raceGapSec =
    gapA !== null && gapB !== null ? Math.round(Math.abs(gapA - gapB) * 1000) / 1000 : null;
  const leaderCode = gapA !== null && gapB !== null ? (gapA <= gapB ? driverA : driverB) : driverA;
  const estDistGapM = null;

  return {
    available: true,
    round: SAMPLE_TEL_2026.round,
    raceName: SAMPLE_TEL_2026.raceName,
    driverA,
    driverB,
    lapA: entryA?.lap ?? null,
    lapB: entryB?.lap ?? null,
    summary: {
      lapTimeA: rowA?.bestLap ?? "—",
      lapTimeB: rowB?.bestLap ?? "—",
      lapTimeDeltaSec: points.length > 0 ? points[points.length - 1].timeDeltaSec : null,
      raceGapSec,
      estimatedDistanceGapM: estDistGapM,
      leaderCode,
      maxSpeedA: Math.round(Math.max(...points.map((p) => p.speedA)) * 10) / 10,
      maxSpeedB: Math.round(Math.max(...points.map((p) => p.speedB)) * 10) / 10,
    },
    points,
    reason: null,
  };
}

export async function fetch2026TelemetryComparison(
  roundNum: number,
  driverA: DriverCode,
  driverB: DriverCode,
  lap?: number,
): Promise<TelemetryComparisonPayload> {
  const remote = await fetch2026Api<TelemetryComparisonPayload>(
    `/api/v1/2026/telemetry/${roundNum}/compare`,
    { driverA, driverB, lap },
  );
  return remote ?? computeTelemetryComparisonLocal(driverA, driverB, roundNum);
}

export async function fetch2026Telemetry(
  roundNum: number,
  session: string,
  driver: DriverCode,
  lap?: number,
): Promise<Telemetry2026Payload> {
  const ses = encodeURIComponent(session.trim().toLowerCase() || "race");
  const drv = encodeURIComponent(driver);
  const remote = await fetch2026Api<Telemetry2026Payload>(
    `/api/v1/2026/telemetry/${roundNum}/${ses}/${drv}`,
    { lap },
  );
  return remote ?? getTelemetry2026Snapshot(roundNum, session, driver);
}

export function getDriverDisplayMeta(code: DriverCode | string): {
  fullName: string;
  teamName: string;
  teamColor: string;
} {
  const d = DRIVERS[code as DriverCode];
  if (d) {
    const t = TEAMS[d.teamId];
    return {
      fullName: d.fullName,
      teamName: t?.shortName ?? "—",
      teamColor: t?.color ?? "#94a3b8",
    };
  }
  const a = SEASON_2026.driverAnalytics[code];
  const t = a ? TEAMS[a.teamId] : undefined;
  return {
    fullName: a?.fullName ?? code,
    teamName: t?.shortName ?? "—",
    teamColor: t?.color ?? "#94a3b8",
  };
}

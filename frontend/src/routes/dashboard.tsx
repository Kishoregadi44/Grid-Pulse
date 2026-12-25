import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  BarChart3,
  Brain,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Target,
  Timer,
  Trophy,
  Wrench,
} from "lucide-react";
import {
  LiveStatusBadge,
  MiniStat,
  Panel,
  PredictionCard,
  SessionInfo,
  StatCard,
  TimingTable,
  WeatherCard,
} from "@/components/f1";
import {
  CarState,
  NEXT_RACE_TARGET,
  RACE_CALENDAR,
  RaceStatus,
  SessionType,
  TrackFlag,
  TyreCompound,
  fetch2026Overview,
  fetchRoundPredictions,
  gapToLeader,
  getCircuit,
  getModelCalibrationMeta,
  getRound2026,
  getRoundPredictions,
  getSeason2026Data,
  getTeam,
  getWeekendSchedule,
  resolveDriverSafe,
  type ConstructorStandingView,
  type DriverCode,
  type DriverStandingView,
  type RecordFeedCategory,
  type TeamId,
  type TimingView,
  type WinPredictionView,
} from "@/lib/data";
import { getCircuitMap, getCountryFlag, getDriverImage, getTeamLogo } from "@/lib/assets";
import { F1_COLORS, teamGradient, withAlpha } from "@/lib/design-system";
import { formatDistance } from "@/lib/format";
import { useAppState } from "@/lib/app-state";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Grid Pulse 2026" },
      {
        name: "description",
        content:
          "2026 Formula 1 real-data intelligence dashboard, championship standings, schedule and 1950–2025 calibrated race predictions.",
      },
    ],
  }),
  component: Home,
});

const RECORD_CATEGORIES: ReadonlyArray<"All" | RecordFeedCategory> = [
  "All",
  "Team",
  "Driver",
  "Rookie",
  "Race",
  "Track",
];

function parseTyreCompound(code: string): TyreCompound {
  switch (code.toUpperCase()) {
    case "S":
    case "SOFT":
      return TyreCompound.Soft;
    case "H":
    case "HARD":
      return TyreCompound.Hard;
    case "I":
    case "INTERMEDIATE":
      return TyreCompound.Intermediate;
    case "W":
    case "WET":
      return TyreCompound.Wet;
    default:
      return TyreCompound.Medium;
  }
}

function parseCarState(state: string): CarState {
  if (state === "pit") return CarState.InPit;
  if (state === "out") return CarState.Out;
  return CarState.Running;
}

interface CountdownParts {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
}

function computeCountdown(targetIso: string): CountdownParts {
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) {
    return { days: "00", hours: "00", minutes: "00", seconds: "00" };
  }
  const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  return {
    days: String(days).padStart(2, "0"),
    hours: String(hours).padStart(2, "0"),
    minutes: String(minutes).padStart(2, "0"),
    seconds: String(seconds).padStart(2, "0"),
  };
}

function FlagImg({ codeOrCircuit, label }: { codeOrCircuit: string; label: string }) {
  const url = getCountryFlag(codeOrCircuit);
  if (!url) {
    return (
      <span className="mono rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[10px] font-semibold text-white/65">
        {label}
      </span>
    );
  }
  return (
    <img
      src={url}
      alt={label}
      loading="lazy"
      className="h-3.5 w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-white/15"
    />
  );
}

function TeamBadge({ teamId }: { teamId: TeamId }) {
  const team = getTeam(teamId);
  const logo = getTeamLogo(teamId);
  if (logo) {
    return (
      <img
        src={logo}
        alt={team.shortName}
        loading="lazy"
        className="h-4 w-4 shrink-0 object-contain"
      />
    );
  }
  return (
    <span className="mono inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-white/10 text-[9px] font-bold text-white/75">
      {team.code.slice(0, 2)}
    </span>
  );
}

function Home() {
  const { selectedRound, setSelectedRound, setSelectedDriver, units } = useAppState();
  const [recordFilter, setRecordFilter] = useState<"All" | RecordFeedCategory>("All");
  const [countdown, setCountdown] = useState<CountdownParts | null>(null);

  const { data: seasonData } = useQuery({
    queryKey: ["season-2026-overview"],
    queryFn: fetch2026Overview,
    initialData: getSeason2026Data,
    staleTime: 60_000,
  });

  const { data: roundPrediction } = useQuery({
    queryKey: ["predictions-2026-round", selectedRound],
    queryFn: () => fetchRoundPredictions(selectedRound),
    initialData: () => getRoundPredictions(selectedRound),
    staleTime: 60_000,
  });

  const nextRaceTarget = seasonData.nextRaceTarget ?? NEXT_RACE_TARGET;
  const nextRaceCircuit = getCircuit(nextRaceTarget.circuitId);

  // Client-only countdown hydration to avoid SSR/client timestamp mismatch
  useEffect(() => {
    const update = () => setCountdown(computeCountdown(nextRaceTarget.dateIso));
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [nextRaceTarget.dateIso]);

  const modelMeta = useMemo(() => getModelCalibrationMeta(), []);

  const roundData = useMemo(
    () => seasonData.rounds.find((r) => r.round === selectedRound) ?? getRound2026(selectedRound),
    [seasonData.rounds, selectedRound],
  );
  const circuit = getCircuit(roundData.circuitId);
  const circuitMap = getCircuitMap(roundData.circuitId);

  const [calendarStartIndex, setCalendarStartIndex] = useState(() =>
    Math.max(0, Math.min(RACE_CALENDAR.length - 7, selectedRound - 4)),
  );

  const driverStandings = useMemo<DriverStandingView[]>(
    () =>
      seasonData.driverStandings.map((row) => {
        const driver = resolveDriverSafe(row.code);
        return {
          position: row.position,
          code: row.code,
          points: row.points,
          wins: row.wins,
          podiums: row.podiums,
          driver,
          team: getTeam(driver.teamId),
        };
      }),
    [seasonData.driverStandings],
  );

  const constructorStandings = useMemo<ConstructorStandingView[]>(
    () =>
      seasonData.constructorStandings.map((row) => ({
        position: row.position,
        teamId: row.teamId,
        points: row.points,
        wins: row.wins,
        team: getTeam(row.teamId),
      })),
    [seasonData.constructorStandings],
  );

  const driverLeader = driverStandings[0];
  const constructorLeader = constructorStandings[0];
  const constructorLeaderLogo = constructorLeader
    ? getTeamLogo(constructorLeader.teamId)
    : undefined;

  const roundTimingPreview = useMemo<TimingView[]>(
    () =>
      roundData.classification.slice(0, 5).map((row) => {
        const driver = resolveDriverSafe(row.code);
        return {
          position: row.position,
          code: row.code,
          gap: row.gap,
          interval: row.interval,
          tyre: parseTyreCompound(row.tyre),
          tyreAge: row.tyreAge,
          pitStops: row.pitStops,
          lastLap: row.lastLap,
          bestLap: row.bestLap,
          sector1: row.sector1,
          sector2: row.sector2,
          sector3: row.sector3,
          drs: row.drs,
          state: parseCarState(row.state),
          driver,
          team: getTeam(row.teamId),
        };
      }),
    [roundData.classification],
  );

  const roundWinPredictions = useMemo<WinPredictionView[]>(
    () =>
      roundPrediction.winPredictions.slice(0, 5).map((row) => {
        const driver = resolveDriverSafe(row.code);
        return {
          code: row.code,
          probability: row.probability,
          driver,
          team: getTeam(row.teamId),
        };
      }),
    [roundPrediction.winPredictions],
  );

  const filteredRecords = useMemo(() => {
    if (recordFilter === "All") return seasonData.recordsFeed;
    return seasonData.recordsFeed.filter((item) => item.category === recordFilter);
  }, [seasonData.recordsFeed, recordFilter]);

  const winnerMeta = roundData.winnerCode ? resolveDriverSafe(roundData.winnerCode) : null;
  const poleMeta = roundData.poleCode ? resolveDriverSafe(roundData.poleCode) : null;

  const roundSessionState = useMemo(
    () => ({
      type: SessionType.Race,
      label: roundData.status === "completed" ? "FINAL" : "RACE",
      circuitId: roundData.circuitId,
      round: roundData.round,
      lap: roundData.totalLaps,
      totalLaps: roundData.totalLaps,
      flag: TrackFlag.Chequered,
      safetyCar: false,
      virtualSafetyCar: false,
      localTime: roundData.date,
    }),
    [roundData],
  );

  const handleSelectRound = (roundNum: number) => {
    setSelectedRound(roundNum);
    setCalendarStartIndex((prev) => {
      if (roundNum - 1 < prev) return Math.max(0, roundNum - 1);
      if (roundNum - 1 >= prev + 7) return Math.min(RACE_CALENDAR.length - 7, roundNum - 7);
      return prev;
    });
  };

  return (
    <div className="min-h-dvh bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1800px] space-y-4 p-3 sm:p-4 md:p-6">
        {/* Top Row: Leaders + Countdown | Featured Round | Prediction Snapshot */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Column */}
          <div className="flex flex-col gap-4 lg:col-span-3">
            {driverLeader && (
              <Panel
                title="2026 DRIVERS' LEADER"
                className="bg-[#0a101d] p-4"
                action={
                  <Link
                    to="/driver-standings"
                    className="text-[10px] font-bold text-[#e10600] hover:underline"
                  >
                    STANDINGS
                  </Link>
                }
              >
                <Link
                  to="/driver-stats"
                  search={{ driver: driverLeader.code }}
                  onClick={() => setSelectedDriver(driverLeader.code)}
                  className="group flex items-center gap-3.5"
                >
                  {getDriverImage(driverLeader.code) ? (
                    <img
                      src={getDriverImage(driverLeader.code)!}
                      alt={driverLeader.driver.fullName}
                      width={76}
                      height={96}
                      loading="lazy"
                      className="h-24 w-20 shrink-0 rounded-md border border-white/[0.08] object-cover object-top transition-transform group-hover:scale-[1.02]"
                      style={{ borderLeft: `3px solid ${driverLeader.team.color}` }}
                    />
                  ) : (
                    <div
                      className="grid h-24 w-20 shrink-0 place-items-center rounded-md border border-white/[0.08] bg-white/[0.03] font-mono text-lg font-black tracking-tight text-white/90"
                      style={{ borderLeft: `3px solid ${driverLeader.team.color}` }}
                    >
                      {driverLeader.code}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-base font-extrabold transition-colors group-hover:text-[#e10600]">
                      {driverLeader.driver.fullName}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-white/60">
                      <TeamBadge teamId={driverLeader.team.id} />
                      <span className="truncate">{driverLeader.team.shortName}</span>
                      <FlagImg
                        codeOrCircuit={driverLeader.driver.countryCode}
                        label={driverLeader.driver.countryCode}
                      />
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="mono text-3xl font-black">{driverLeader.points}</span>
                      <span className="text-[10px] font-semibold text-white/55">PTS</span>
                    </div>
                    <div className="mono text-[11px] font-semibold text-white/70">
                      P1 · {driverLeader.wins}W · {driverLeader.podiums} POD
                    </div>
                  </div>
                </Link>
              </Panel>
            )}

            {constructorLeader && (
              <Panel
                title="2026 CONSTRUCTORS' LEADER"
                className="bg-[#0a101d] p-4"
                action={
                  <Link
                    to="/constructor-standings"
                    className="text-[10px] font-bold text-[#e10600] hover:underline"
                  >
                    STANDINGS
                  </Link>
                }
              >
                <Link to="/teams" className="group flex items-center gap-3.5">
                  <div
                    className="grid h-20 w-24 shrink-0 place-items-center overflow-hidden rounded-md border border-white/[0.08]"
                    style={{ background: teamGradient(constructorLeader.teamId) }}
                  >
                    {constructorLeaderLogo ? (
                      <img
                        src={constructorLeaderLogo}
                        alt={constructorLeader.team.name}
                        loading="lazy"
                        className="h-14 w-14 object-contain transition-transform group-hover:scale-105"
                      />
                    ) : (
                      <span className="mono text-xl font-black">{constructorLeader.team.code}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-base font-extrabold transition-colors group-hover:text-[#e10600]">
                      {constructorLeader.team.shortName}
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="mono text-3xl font-black">{constructorLeader.points}</span>
                      <span className="text-[10px] font-semibold text-white/55">PTS</span>
                    </div>
                    <div className="mono text-[11px] font-semibold text-white/70">
                      P1 · {constructorLeader.wins} WINS
                    </div>
                  </div>
                </Link>
              </Panel>
            )}

            {/* Live Next Race Countdown */}
            <Panel
              title="NEXT RACE COUNTDOWN"
              icon={<Clock className="h-3.5 w-3.5 text-[#e10600]" />}
              action={
                <Link to="/schedule" aria-label="Open 2026 race schedule">
                  <FlagImg
                    codeOrCircuit={nextRaceTarget.circuitId}
                    label={nextRaceCircuit.countryCode}
                  />
                </Link>
              }
              className="home-session-card flex-1 bg-[#0a101d] p-4"
            >
              <Link to="/schedule" className="group block">
                <div className="text-sm font-bold transition-colors group-hover:text-[#e10600]">
                  {nextRaceTarget.name}
                </div>
                <div className="mt-0.5 text-[11px] text-white/55">
                  {nextRaceCircuit.name} · {nextRaceTarget.dateRange}
                </div>
              </Link>
              <div
                className="mono mt-3 flex gap-3 text-center"
                aria-label="Countdown to next Grand Prix"
              >
                {[
                  { label: "DAYS", val: countdown?.days ?? "--" },
                  { label: "HRS", val: countdown?.hours ?? "--" },
                  { label: "MIN", val: countdown?.minutes ?? "--" },
                  { label: "SEC", val: countdown?.seconds ?? "--" },
                ].map((unit) => (
                  <div key={unit.label} className="min-w-8">
                    <div className="text-2xl font-bold tabular-nums text-white">{unit.val}</div>
                    <div className="text-[10px] uppercase text-white/60">{unit.label}</div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          {/* Center Column: Featured 2026 Round Hero Card */}
          <Panel
            title={`FEATURED 2026 ROUND · R${String(roundData.round).padStart(2, "0")}`}
            className="flex flex-col justify-between bg-[#0a101d] p-5 lg:col-span-5"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <Link
                to="/schedule"
                className="relative flex h-44 items-center justify-center overflow-hidden rounded-md border border-white/[0.08] bg-[#070d19] p-3 transition-colors hover:border-white/25 md:col-span-5"
              >
                {circuitMap ? (
                  <img
                    src={circuitMap}
                    alt={`${circuit.name} circuit`}
                    loading="lazy"
                    className="h-full max-h-36 w-auto object-contain opacity-90 [filter:invert(1)_brightness(1.4)]"
                  />
                ) : (
                  <div className="text-xs text-white/45">{circuit.name}</div>
                )}
                <span className="absolute left-2.5 top-2.5">
                  <FlagImg codeOrCircuit={roundData.circuitId} label={circuit.countryCode} />
                </span>
                {roundData.hasSprint && (
                  <span className="absolute right-2.5 top-2.5 rounded border border-[#ff8000]/40 bg-[#ff8000]/15 px-1.5 py-0.5 text-[9px] font-bold text-[#ff8000]">
                    SPRINT
                  </span>
                )}
              </Link>

              <div className="space-y-3 md:col-span-7">
                <div>
                  <h1 className="text-xl font-black uppercase tracking-tight">{roundData.name}</h1>
                  <div className="text-xs text-white/55">
                    {circuit.name} · {circuit.locality}, {circuit.country}
                  </div>
                  <div className="mono mt-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#e10600]">
                    <span>ROUND {roundData.round}</span>
                    <span className="text-white/30">•</span>
                    <span>{roundData.dateRange}, 2026</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 border-t border-white/[0.08] pt-2.5 text-[11px]">
                  <Fact
                    label="Winner"
                    value={
                      winnerMeta ? (
                        <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                          <TeamBadge teamId={winnerMeta.teamId} />
                          <span className="truncate">{winnerMeta.lastName}</span>
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                  <Fact
                    label="Pole"
                    value={
                      poleMeta ? (
                        <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                          <TeamBadge teamId={poleMeta.teamId} />
                          <span className="truncate">{poleMeta.lastName}</span>
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                  <Fact
                    label="Fastest Lap"
                    value={
                      roundData.fastestLap
                        ? `${roundData.fastestLap.code} ${roundData.fastestLap.time}`
                        : "—"
                    }
                    mono
                  />
                  <Fact
                    label="Distance"
                    value={
                      units === "imperial"
                        ? `${(circuit.raceDistanceKm * 0.621371).toFixed(1)} mi`
                        : formatDistance(circuit.raceDistanceKm)
                    }
                    mono
                  />
                  <Fact label="Overtakes" value={roundData.totalOvertakes} mono />
                  <Fact label="Pit Stops" value={roundData.totalPitStops} mono />
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    to="/live-timing"
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#e10600] px-3 py-1.5 text-[11px] font-bold tracking-wider text-white transition-[background-color] hover:bg-[#c50500]"
                  >
                    OPEN LIVE TIMING <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to="/results"
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#070d19] px-3 py-1.5 text-[11px] font-bold tracking-wider text-white/85 transition-[background-color] hover:bg-white/10"
                  >
                    ROUND RESULTS
                  </Link>
                  <Link
                    to="/head-to-head"
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#070d19] px-3 py-1.5 text-[11px] font-bold tracking-wider text-white/85 transition-[background-color] hover:bg-white/10"
                  >
                    HEAD TO HEAD
                  </Link>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-4 sm:grid-cols-2">
              <WeatherCard weather={roundData.weather} units={units} />
              <div className="space-y-2.5 border-t border-white/[0.08] pt-3 text-xs sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.08em] text-white/55">
                  <Link
                    to="/pit-stops"
                    className="flex items-center gap-1.5 transition-colors hover:text-white"
                  >
                    <Wrench className="h-3.5 w-3.5 text-[#eab308]" />
                    PIT & STRATEGY OUTLOOK
                  </Link>
                  <Link to="/pit-stops" className="mono text-[#00d5ff] hover:underline">
                    PIT STOPS →
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <MiniStat
                    label="Optimal Pit Window"
                    value={`L${roundPrediction.pitWindow.optimalWindowStartLap}–${roundPrediction.pitWindow.optimalWindowEndLap}`}
                  />
                  <MiniStat
                    label="Hist. Avg Pit"
                    value={`${roundPrediction.pitWindow.avgHistoricalPitSec.toFixed(2)}s`}
                  />
                  <MiniStat
                    label="Pole Win Rate"
                    value={`${roundPrediction.circuitHistoricalProfile.poleWinRatePct}%`}
                  />
                  <MiniStat
                    label="Undercut Gain"
                    value={`+${roundPrediction.pitWindow.undercutGainSec.toFixed(1)}s`}
                    accent={F1_COLORS.throttle}
                  />
                </div>
              </div>
            </div>
          </Panel>

          {/* Right Column: Prediction Snapshot */}
          <Panel
            title="RACE PREDICTION SNAPSHOT"
            icon={<Brain className="h-3.5 w-3.5 text-[#00d5ff]" />}
            action={
              <Link
                to="/technical"
                className="mono rounded border border-[#00d5ff]/30 bg-[#00d5ff]/10 px-2 py-0.5 text-[9px] font-bold text-[#00d5ff] transition-colors hover:bg-[#00d5ff]/20"
              >
                {modelMeta.trainingYears} · TECHNICAL →
              </Link>
            }
            className="bg-[#0a101d] p-5 lg:col-span-4"
          >
            <div className="mono mb-3 text-[11px] text-white/55">
              R{roundData.round} priors · {modelMeta.trainingRacesCount.toLocaleString()} races
            </div>
            <PredictionCard
              predictions={roundWinPredictions}
              podium={roundWinPredictions.slice(0, 3)}
              safetyCarProbability={roundPrediction.safetyCarProbability}
            />
          </Panel>
        </div>

        {/* Middle Row: 2026 Season Calendar (23 rounds) + Schedule + Classification Top 5 */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Panel
            title={`2026 SEASON CALENDAR (${RACE_CALENDAR.length} ROUNDS)`}
            icon={<Calendar className="h-3.5 w-3.5 text-[#e10600]" />}
            action={
              <Link to="/schedule" className="text-[10px] font-bold text-[#e10600] hover:underline">
                FULL SCHEDULE
              </Link>
            }
            className="flex flex-col justify-between bg-[#0a101d] p-5 lg:col-span-6"
          >
            <div className="flex items-stretch gap-2">
              <button
                type="button"
                aria-label="Previous races"
                onClick={() => setCalendarStartIndex((prev) => Math.max(0, prev - 1))}
                disabled={calendarStartIndex === 0}
                className="grid w-8 shrink-0 place-items-center rounded-md border border-white/[0.08] text-white/55 transition-[background-color] hover:bg-white/5 disabled:pointer-events-none disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="dark-scroll flex-1 overflow-x-auto">
                <div className="grid min-w-[500px] grid-cols-7 gap-1.5 sm:min-w-0">
                  {RACE_CALENDAR.slice(calendarStartIndex, calendarStartIndex + 7).map((r) => {
                    const isSelected = r.round === roundData.round;
                    const isLive = r.status === RaceStatus.Live;
                    const rCircuit = getCircuit(r.circuitId);
                    return (
                      <button
                        type="button"
                        key={r.round}
                        onClick={() => handleSelectRound(r.round)}
                        aria-pressed={isSelected}
                        className={`flex min-w-0 flex-col items-center rounded-md border p-2 text-center text-white transition-[color,background-color,border-color] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]/60 ${
                          isSelected
                            ? "border-[#e10600] bg-[#e10600]/10"
                            : "border-white/[0.08] bg-[#070d19] hover:border-white/20 hover:bg-white/[0.04]"
                        }`}
                      >
                        <div
                          className={`mb-1 whitespace-nowrap text-[9px] font-bold tracking-wider ${
                            isSelected || isLive ? "text-[#e10600]" : "text-white/45"
                          }`}
                        >
                          R{String(r.round).padStart(2, "0")}
                        </div>
                        <div className="truncate text-xs font-extrabold">
                          {rCircuit.countryCode}
                        </div>
                        <div className="w-full truncate text-[10px] text-white/55">
                          {r.name.replace(" Grand Prix", "")}
                        </div>
                        <div className="my-2">
                          <FlagImg codeOrCircuit={r.circuitId} label={rCircuit.countryCode} />
                        </div>
                        <div className="mono w-full truncate text-[9px] text-white/65">
                          {r.dateRange}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                aria-label="Next races"
                onClick={() =>
                  setCalendarStartIndex((prev) => Math.min(RACE_CALENDAR.length - 7, prev + 1))
                }
                disabled={calendarStartIndex >= RACE_CALENDAR.length - 7}
                className="grid w-8 shrink-0 place-items-center rounded-md border border-white/[0.08] text-white/55 transition-[background-color] hover:bg-white/5 disabled:pointer-events-none disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5 text-[11px] text-white/55">
              <span>
                Selected: <strong className="text-white">{roundData.name}</strong>
              </span>
              <span className="mono">
                {circuit.laps} LAPS · {formatDistance(circuit.raceDistanceKm)}
              </span>
            </div>
          </Panel>

          <Panel
            title="WEEKEND SCHEDULE"
            icon={<Timer className="h-3.5 w-3.5 text-[#00d5ff]" />}
            action={
              <Link to="/schedule" className="text-[10px] font-bold text-[#00d5ff] hover:underline">
                MAP
              </Link>
            }
            className="flex flex-col justify-between bg-[#0a101d] p-5 lg:col-span-3"
          >
            <ul className="divide-y divide-white/[0.07] text-xs">
              {getWeekendSchedule(roundData.round).map((ses) => (
                <li key={ses.label} className="flex items-center justify-between py-2">
                  <span className="font-bold">{ses.label}</span>
                  <span className="mono text-white/65">
                    {ses.day} · {ses.time}
                  </span>
                </li>
              ))}
            </ul>
            <SessionInfo session={roundSessionState} className="mt-3 w-full justify-between" />
          </Panel>

          <Panel
            title={`R${roundData.round} CLASSIFICATION TOP 5`}
            icon={<BarChart3 className="h-3.5 w-3.5" />}
            action={<LiveStatusBadge />}
            className="flex flex-col justify-between bg-[#0a101d] p-5 lg:col-span-3"
          >
            <TimingTable
              rows={roundTimingPreview}
              columns={["pos", "driver", "gap", "last"]}
              fastestLapCode={roundData.fastestLap?.code as DriverCode | undefined}
              maxRows={5}
            />
            <Link
              to="/live-timing"
              className="mt-3 flex items-center justify-center gap-2 rounded-md bg-[#e10600] py-2 text-xs font-bold tracking-widest text-white transition-[background-color] hover:bg-[#c50500]"
            >
              GO TO LIVE TIMING <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </Panel>
        </div>

        {/* Main Row: Top 10 Drivers | Top 10 Constructors | 2026 Stats & Records */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Panel
            title="TOP 10 DRIVER STANDINGS"
            icon={<Trophy className="h-3.5 w-3.5 text-[#eab308]" />}
            action={
              <div className="flex items-center gap-3">
                <Link
                  to="/drivers"
                  className="text-[10px] font-bold text-white/60 hover:text-white"
                >
                  GRID
                </Link>
                <Link
                  to="/driver-standings"
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-[#e10600] hover:underline"
                >
                  VIEW ALL <ChevronRight className="h-3 w-3" />
                </Link>
              </div>
            }
            className="bg-[#0a101d] p-5 lg:col-span-4"
          >
            <div className="dark-scroll overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-white/45">
                  <tr>
                    <th className="py-1.5 text-left">POS</th>
                    <th className="py-1.5 text-left">DRIVER</th>
                    <th className="py-1.5 text-left">TEAM</th>
                    <th className="py-1.5 text-right">PTS</th>
                    <th className="py-1.5 text-right">GAP</th>
                  </tr>
                </thead>
                <tbody>
                  {driverStandings.slice(0, 10).map((row, i) => (
                    <tr
                      key={row.code}
                      className="border-t border-white/[0.07] transition-colors hover:bg-white/[0.03]"
                    >
                      <td className="mono py-1.5 font-bold">{row.position}</td>
                      <td className="py-1.5">
                        <Link
                          to="/driver-stats"
                          search={{ driver: row.code }}
                          onClick={() => setSelectedDriver(row.code)}
                          className="inline-flex items-center gap-2 font-medium text-white transition-colors hover:text-[#e10600]"
                        >
                          <FlagImg
                            codeOrCircuit={row.driver.countryCode}
                            label={row.driver.countryCode}
                          />
                          <span className="truncate">{row.driver.fullName}</span>
                        </Link>
                      </td>
                      <td className="py-1.5">
                        <span className="inline-flex items-center gap-1.5 text-white/70">
                          <TeamBadge teamId={row.team.id} />
                          <span>{row.team.shortName}</span>
                        </span>
                      </td>
                      <td className="mono py-1.5 text-right font-semibold">{row.points}</td>
                      <td className="mono py-1.5 text-right text-white/55">
                        {i === 0 ? "—" : `-${gapToLeader(driverStandings, i)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel
            title="TOP 10 CONSTRUCTOR STANDINGS"
            icon={<Award className="h-3.5 w-3.5 text-[#00d5ff]" />}
            action={
              <div className="flex items-center gap-3">
                <Link to="/teams" className="text-[10px] font-bold text-white/60 hover:text-white">
                  TEAMS
                </Link>
                <Link
                  to="/constructor-standings"
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-[#e10600] hover:underline"
                >
                  VIEW ALL <ChevronRight className="h-3 w-3" />
                </Link>
              </div>
            }
            className="bg-[#0a101d] p-5 lg:col-span-4"
          >
            <div className="dark-scroll overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-white/45">
                  <tr>
                    <th className="py-1.5 text-left">POS</th>
                    <th className="py-1.5 text-left">TEAM</th>
                    <th className="py-1.5 text-right">WINS</th>
                    <th className="py-1.5 text-right">PTS</th>
                    <th className="py-1.5 text-right">GAP</th>
                  </tr>
                </thead>
                <tbody>
                  {constructorStandings.slice(0, 10).map((row, i) => (
                    <tr
                      key={row.teamId}
                      className="border-t border-white/[0.07] transition-colors hover:bg-white/[0.03]"
                    >
                      <td className="mono py-1.5 font-bold">{row.position}</td>
                      <td className="py-1.5">
                        <Link
                          to="/teams"
                          className="inline-flex items-center gap-2 font-medium text-white transition-colors hover:text-[#e10600]"
                        >
                          <TeamBadge teamId={row.teamId} />
                          <span>{row.team.shortName}</span>
                        </Link>
                      </td>
                      <td className="mono py-1.5 text-right text-white/65">{row.wins}</td>
                      <td className="mono py-1.5 text-right font-semibold">{row.points}</td>
                      <td className="mono py-1.5 text-right text-white/55">
                        {i === 0 ? "—" : `-${gapToLeader(constructorStandings, i)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel
            title="2026 STATS & RECORDS"
            icon={<Target className="h-3.5 w-3.5 text-[#e10600]" />}
            action={
              <Link to="/results" className="text-[10px] font-bold text-[#e10600] hover:underline">
                RESULTS →
              </Link>
            }
            className="bg-[#0a101d] p-5 lg:col-span-4"
          >
            <div className="mb-3 flex flex-wrap gap-1.5">
              {RECORD_CATEGORIES.map((cat) => {
                const active = recordFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setRecordFilter(cat)}
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition-[color,background-color,border-color] ${
                      active
                        ? "border-[#e10600] bg-[#e10600]/15 text-white"
                        : "border-white/[0.08] text-white/55 hover:bg-white/5"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <ul className="divide-y divide-white/[0.07]">
              {filteredRecords.map((item) => {
                const resolvedTeamId: TeamId | undefined =
                  item.teamId ??
                  (item.driverCode ? resolveDriverSafe(item.driverCode).teamId : undefined);
                const badgeColor = resolvedTeamId
                  ? getTeam(resolvedTeamId).color
                  : F1_COLORS.telemetry;
                const targetTo = item.driverCode
                  ? "/driver-stats"
                  : item.teamId
                    ? "/teams"
                    : "/results";
                return (
                  <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                    <Link
                      to={targetTo as "/"}
                      onClick={() => {
                        if (item.driverCode) setSelectedDriver(item.driverCode as DriverCode);
                        if (item.round) setSelectedRound(item.round);
                      }}
                      className="group block"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5">
                          {resolvedTeamId && <TeamBadge teamId={resolvedTeamId} />}
                          <span
                            className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider"
                            style={{
                              color: badgeColor,
                              background: withAlpha(badgeColor, 0.16),
                            }}
                          >
                            {item.category}
                          </span>
                        </span>
                        <span className="mono text-sm font-black text-white">{item.value}</span>
                      </div>
                      <div className="mt-1 text-xs font-bold transition-colors group-hover:text-[#e10600]">
                        {item.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-white/60">{item.subtitle}</div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>

        {/* Season Highlights strip */}
        <Panel
          title="2026 SEASON HIGHLIGHTS"
          icon={<Flag className="h-3.5 w-3.5 text-[#e10600]" />}
          action={
            <Link to="/drivers" className="text-[10px] font-bold text-[#e10600] hover:underline">
              ALL DRIVERS →
            </Link>
          }
          className="bg-[#0a101d] p-5"
        >
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            {seasonData.highlights.map((h) => {
              const holder = resolveDriverSafe(h.holderCode);
              const holderTeam = getTeam(holder.teamId);
              return (
                <Link
                  key={h.label}
                  to="/driver-stats"
                  search={{ driver: holder.code }}
                  onClick={() => setSelectedDriver(holder.code)}
                  className="block rounded-lg transition-colors hover:ring-1 hover:ring-white/20"
                >
                  <StatCard
                    label={h.label}
                    value={h.value}
                    sub={holder.fullName}
                    icon={<TeamBadge teamId={holder.teamId} />}
                    accent={holderTeam.color}
                  />
                </Link>
              );
            })}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Fact({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div>
      <span className="block text-[9px] uppercase tracking-wider text-white/50">{label}</span>
      <span className={mono ? "mono font-semibold" : "font-semibold"}>{value}</span>
    </div>
  );
}

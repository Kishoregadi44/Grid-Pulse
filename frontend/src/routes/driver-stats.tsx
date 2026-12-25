import type * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, BarChart3, Brain, Flag, Medal, TrendingUp, Trophy } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartContainer, Panel } from "@/components/f1";
import { useAppState } from "@/lib/app-state";
import { getCountryFlag, getDriverImage, getTeamLogo } from "@/lib/assets";
import {
  TEAMS,
  isDriverCode,
  resolveDriverSafe,
  type CircuitId,
  type DriverCode,
  type TeamId,
} from "@/lib/data";
import {
  fetchPredictions2026,
  getDriverSeasonPrediction,
  getPredictions2026Data,
} from "@/lib/data/predictions";
import { fetch2026Overview, getSeason2026Data } from "@/lib/data/season2026";
import { withAlpha } from "@/lib/design-system";

export const Route = createFileRoute("/driver-stats")({
  validateSearch: (search: Record<string, unknown>): { driver?: string } => ({
    driver: typeof search.driver === "string" ? search.driver.toUpperCase() : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Driver Stats — Grid Pulse" },
      {
        name: "description",
        content:
          "2026 Formula 1 individual driver analytics: SPS/TMS ratings, season performance rings, round-by-round results, grid-to-finish, and 1950–2025 model projection.",
      },
    ],
  }),
  component: DriverStatsPage,
});

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: "#0b1222",
  border: "1px solid rgba(148,163,184,0.24)",
  borderRadius: "8px",
  fontSize: "11px",
  color: "#f8fafc",
  boxShadow: "0 12px 28px rgba(0,0,0,0.55)",
};

const TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: "#f8fafc",
  fontWeight: 700,
  marginBottom: "4px",
};

const TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: "#e2e8f0",
  padding: "1px 0",
};

function getLogoBadgeProps(_teamId: TeamId): {
  wrapperClass: string;
  imgClass: string;
  imgStyle?: React.CSSProperties;
} {
  // All 11 master team logos are genuine transparent PNGs — clean dark pill, no white box.
  return {
    wrapperClass:
      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#070d19]/90 border border-white/15 p-0.5 overflow-hidden",
    imgClass: "h-full w-full object-contain",
  };
}

function getWatermarkTreatment(_teamId: TeamId): {
  className: string;
  style?: React.CSSProperties;
} {
  // All 11 master logos are genuine transparent PNGs — no blend/invert hacks needed.
  return {
    className: "h-28 w-36 object-contain opacity-30 drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]",
  };
}

interface FlagTickProps {
  x?: number;
  y?: number;
  payload?: { value: string };
  circuitByRound: Map<string, CircuitId>;
  labelByRound: Map<string, string>;
}

function FlagXAxisTick({ x = 0, y = 0, payload, circuitByRound, labelByRound }: FlagTickProps) {
  const key = payload?.value ?? "";
  const circuitId = circuitByRound.get(key);
  const flag = circuitId ? getCountryFlag(circuitId) : undefined;
  const raceLabel = labelByRound.get(key) ?? key;

  if (flag) {
    return (
      <g transform={`translate(${x},${y})`}>
        <title>{raceLabel}</title>
        <rect
          x={-9}
          y={5}
          width={18}
          height={13}
          rx={2}
          fill="#0f172a"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth={0.75}
        />
        <image
          href={flag}
          x={-8.5}
          y={5.5}
          width={17}
          height={12}
          preserveAspectRatio="xMidYMid slice"
        />
      </g>
    );
  }

  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={15} textAnchor="middle" fill="#94a3b8" fontSize={9}>
        {key}
      </text>
    </g>
  );
}

interface MiniRoundDatum {
  round: number;
  roundKey: string;
  raceName: string;
  circuitId: CircuitId;
  hasSprint: boolean;
  isDnf: boolean;
  finishPos: number | null;
  value: number;
  sprintValue: number;
}

function MiniRoundSparkBars({
  title,
  value,
  subtitle,
  icon: Icon,
  items,
  accentColor,
  showSprintLegend = true,
  showDnfLegend = true,
  unit = "",
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  items: MiniRoundDatum[];
  accentColor: string;
  showSprintLegend?: boolean;
  showDnfLegend?: boolean;
  unit?: string;
}) {
  const [hovered, setHovered] = useState<MiniRoundDatum | null>(null);
  const maxVal = Math.max(1, ...items.map((it) => it.value));

  return (
    <div className="relative flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[12px] font-semibold text-slate-300">{title}</div>
          <div className="mt-1 font-mono text-[26px] font-black leading-none text-white tabular-nums">
            {value}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">{subtitle}</div>
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#070d19] text-slate-400">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
      </div>

      {/* Hover readout or neutral spacer */}
      <div className="mt-2 h-4 text-[10px] font-medium text-slate-300">
        {hovered ? (
          <span className="inline-flex items-center gap-1.5">
            {getCountryFlag(hovered.circuitId) && (
              <img
                src={getCountryFlag(hovered.circuitId)}
                alt=""
                className="h-2.5 w-3.5 rounded-[1px] object-cover"
              />
            )}
            <span className="font-mono text-white">R{hovered.round}</span>
            <span className="truncate text-slate-400">
              {hovered.raceName.replace(" Grand Prix", "")}
            </span>
            <span className="font-mono font-bold text-white">
              {hovered.isDnf
                ? "DNF/NC"
                : `${hovered.value}${unit}${hovered.sprintValue > 0 ? ` (+${hovered.sprintValue} S)` : ""}`}
            </span>
          </span>
        ) : (
          <span className="text-slate-500">{items.length} rounds</span>
        )}
      </div>

      {/* Per-round vertical spark bars */}
      <div className="mt-1 flex h-11 items-end gap-[3px]" onMouseLeave={() => setHovered(null)}>
        {items.map((item) => {
          const isActive = item.value > 0;
          const isSprintOnly = item.value === 0 && item.sprintValue > 0;
          const heightPct = item.isDnf
            ? 14
            : isActive
              ? Math.max(24, Math.round((item.value / maxVal) * 100))
              : isSprintOnly
                ? 48
                : 12;

          return (
            <button
              key={item.roundKey}
              type="button"
              aria-label={`R${item.round} ${item.raceName}: ${item.isDnf ? "DNF" : item.value}`}
              onMouseEnter={() => setHovered(item)}
              onFocus={() => setHovered(item)}
              className="group relative flex h-full flex-1 items-end focus:outline-none"
            >
              <span
                className="block w-full rounded-[2px] transition-opacity duration-150 group-hover:opacity-100"
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: item.isDnf
                    ? "#e10600"
                    : isActive
                      ? accentColor
                      : isSprintOnly
                        ? "transparent"
                        : "rgba(148,163,184,0.18)",
                  border: isSprintOnly ? `1.5px solid ${accentColor}` : undefined,
                  opacity: hovered && hovered.round !== item.round ? 0.55 : 1,
                }}
              />
            </button>
          );
        })}
      </div>

      {/* Legend matching reference */}
      <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[10px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block h-1.5 w-2.5 rounded-[1px]"
            style={{ backgroundColor: accentColor }}
          />
          Race
        </span>
        {showSprintLegend && (
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block h-1.5 w-2.5 rounded-[1px]"
              style={{ border: `1px solid ${accentColor}` }}
            />
            Sprint
          </span>
        )}
        {showDnfLegend && (
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-1.5 w-2.5 rounded-[1px] bg-[#e10600]" />
            DNF/NC
          </span>
        )}
      </div>
    </div>
  );
}

interface RadialRingDatum {
  label: string;
  value: number;
  max: number;
  color: string;
  textColor: string;
}

function SeasonPerformanceRings({ rings, starts }: { rings: RadialRingDatum[]; starts: number }) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const cx = 148;
  const cy = 128;
  const strokeWidth = 12;
  const startAngleDeg = -90;
  const maxSweepDeg = 270;

  const arcPoint = (r: number, angleDeg: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const describeArc = (r: number, sweepDeg: number) => {
    const clamped = Math.max(2, Math.min(maxSweepDeg, sweepDeg));
    const start = arcPoint(r, startAngleDeg);
    const end = arcPoint(r, startAngleDeg + clamped);
    const largeArc = clamped > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
  };

  const radii = [92, 76, 60, 44, 28];

  return (
    <div className="flex h-full flex-col justify-between">
      <div className="relative flex flex-1 items-center justify-center">
        <svg
          viewBox="0 0 264 252"
          className="h-[235px] w-full max-w-[290px]"
          role="img"
          aria-label="Season performance concentric radial bars"
        >
          {rings.map((ring, idx) => {
            const r = radii[idx];
            const ratio = ring.max > 0 ? Math.min(1, ring.value / ring.max) : 0;
            const sweep = ratio > 0 ? Math.max(14, ratio * maxSweepDeg) : 0;
            const tip = arcPoint(r, startAngleDeg + (sweep || 8));
            const dimmed = activeIdx !== null && activeIdx !== idx;

            return (
              <g
                key={ring.label}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: dimmed ? 0.35 : 1 }}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
              >
                {/* Left label pointing directly into ring start */}
                <text
                  x={cx - 10}
                  y={cy - r + 4}
                  textAnchor="end"
                  fill="#e2e8f0"
                  fontSize={10.5}
                  fontWeight={600}
                >
                  {ring.label}
                </text>

                {/* Track */}
                <path
                  d={describeArc(r, maxSweepDeg)}
                  fill="none"
                  stroke="#182236"
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                />

                {/* Value Arc */}
                {sweep > 0 && (
                  <path
                    d={describeArc(r, sweep)}
                    fill="none"
                    stroke={ring.color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                  />
                )}

                {/* Value Badge at arc tip */}
                <g transform={`translate(${tip.x},${tip.y})`}>
                  <circle
                    r={9}
                    fill={ring.value > 0 ? ring.color : "#1e293b"}
                    stroke="#0a101d"
                    strokeWidth={1.5}
                  />
                  <text
                    x={0}
                    y={3.5}
                    textAnchor="middle"
                    fill={ring.value > 0 ? ring.textColor : "#94a3b8"}
                    fontSize={9}
                    fontWeight={800}
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {ring.value}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Crisp bottom readout */}
      <div className="mt-1 flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#070d19] px-3 py-2 text-[11px]">
        {activeIdx !== null ? (
          <>
            <span className="font-semibold text-slate-200">{rings[activeIdx].label}</span>
            <span className="font-mono font-bold text-white tabular-nums">
              {rings[activeIdx].value} / {starts} starts (
              {((rings[activeIdx].value / Math.max(1, starts)) * 100).toFixed(1)}%)
            </span>
          </>
        ) : (
          <>
            <span className="text-slate-400">Across {starts} GP starts</span>
            <span className="font-mono text-slate-300 tabular-nums">Season totals</span>
          </>
        )}
      </div>
    </div>
  );
}

function DriverStatsPage() {
  const { driver: searchDriver } = Route.useSearch();
  const navigate = useNavigate({ from: "/driver-stats" });
  const { selectedDriver, setSelectedDriver, chartGrid, animationsEnabled } = useAppState();

  const seasonQuery = useQuery({
    queryKey: ["2026", "overview"],
    queryFn: fetch2026Overview,
    initialData: getSeason2026Data,
    staleTime: 60_000,
  });

  const predictionsQuery = useQuery({
    queryKey: ["2026", "predictions"],
    queryFn: fetchPredictions2026,
    initialData: getPredictions2026Data,
    staleTime: 60_000,
  });

  const season = seasonQuery.data;
  const allDrivers = useMemo(
    () => Object.values(season.driverAnalytics).sort((a, b) => a.rank - b.rank),
    [season.driverAnalytics],
  );

  const activeCode =
    (searchDriver && season.driverAnalytics[searchDriver] ? searchDriver : undefined) ??
    (season.driverAnalytics[selectedDriver] ? selectedDriver : undefined) ??
    allDrivers[0]?.code ??
    "ANT";

  const d = season.driverAnalytics[activeCode] ?? allDrivers[0];
  const team = TEAMS[d.teamId];
  const teamColor = team.accent || team.color;
  const teammate = d.teammateCode ? season.driverAnalytics[d.teammateCode] : undefined;
  const constructor = season.constructorAnalytics[d.teamId];
  const driverMeta = resolveDriverSafe(d.code);
  const portrait = getDriverImage(d.code as DriverCode);
  const teamLogo = getTeamLogo(d.teamId);
  const logoBadge = getLogoBadgeProps(d.teamId);
  const watermark = getWatermarkTreatment(d.teamId);
  const driverFlag = getCountryFlag(driverMeta.countryCode);

  const prediction =
    predictionsQuery.data.driverSeasonPredictions.find((p) => p.code === d.code) ??
    getDriverSeasonPrediction(d.code as DriverCode);

  const leader = season.driverStandings[0];
  const runnerUp = season.driverStandings[1];
  const leaderPoints = leader?.points ?? d.points;
  const runnerUpPoints = runnerUp?.points ?? d.points;
  const leadOrGapNum =
    d.rank === 1
      ? Math.round((d.points - runnerUpPoints) * 10) / 10
      : -Math.round((leaderPoints - d.points) * 10) / 10;

  const leaderName = leader ? resolveDriverSafe(leader.code).lastName : "Leader";

  const starts = Math.max(1, d.starts);
  const avgDriverPts = d.points / starts;
  const avgTeammatePts = teammate ? teammate.points / Math.max(1, teammate.starts) : 0;

  const handleSelectDriver = (code: string) => {
    if (isDriverCode(code)) {
      setSelectedDriver(code as DriverCode);
    }
    void navigate({ search: { driver: code } });
  };

  const circuitByRound = useMemo(() => {
    const map = new Map<string, CircuitId>();
    for (const r of season.rounds) {
      map.set(`R${r.round}`, r.circuitId);
    }
    return map;
  }, [season.rounds]);

  const labelByRound = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of season.rounds) {
      map.set(`R${r.round}`, `R${r.round} · ${r.name}`);
    }
    return map;
  }, [season.rounds]);

  const g2fByRound = useMemo(() => {
    const map = new Map<number, (typeof d.gridToFinish)[number]>();
    for (const row of d.gridToFinish) {
      map.set(row.round, row);
    }
    return map;
  }, [d]);

  const sprintCounts = useMemo(() => {
    let sprintPodiums = 0;
    for (const r of season.rounds) {
      if (r.sprintClassification.some((row) => row.code === d.code && row.position <= 3)) {
        sprintPodiums++;
      }
    }
    return { sprintPodiums };
  }, [season.rounds, d.code]);

  const miniRoundSeries = useMemo(() => {
    const offW = season.rounds.length - d.winsByRound.length;
    const offP = season.rounds.length - d.podiumsByRound.length;
    const offPts = season.rounds.length - d.pointsByRound.length;
    const offPol = season.rounds.length - d.polesByRound.length;

    const wins: MiniRoundDatum[] = [];
    const podiums: MiniRoundDatum[] = [];
    const points: MiniRoundDatum[] = [];
    const poles: MiniRoundDatum[] = [];

    season.rounds.forEach((r, idx) => {
      const g2f = g2fByRound.get(r.round);
      const isDnf = g2f != null && (g2f.finish === null || /dnf|ret|dsq|nc|dns/i.test(g2f.status));
      const spRow = r.sprintClassification.find((row) => row.code === d.code);
      const spWin = spRow?.position === 1 ? 1 : 0;
      const spPod = spRow && spRow.position <= 3 ? 1 : 0;
      const spPole = r.sprintPoleCode === d.code ? 1 : 0;
      const cumPts = idx >= offPts ? (d.pointsByRound[idx - offPts] ?? 0) : 0;
      const prevPts = idx - 1 >= offPts ? (d.pointsByRound[idx - 1 - offPts] ?? 0) : 0;
      const roundPts = Math.max(0, Math.round((cumPts - prevPts) * 10) / 10);

      const base = {
        round: r.round,
        roundKey: `R${r.round}`,
        raceName: r.name,
        circuitId: r.circuitId,
        hasSprint: r.hasSprint,
        isDnf,
        finishPos: g2f?.finish ?? null,
      };

      wins.push({
        ...base,
        value: idx >= offW ? (d.winsByRound[idx - offW] ?? 0) : 0,
        sprintValue: spWin,
      });
      podiums.push({
        ...base,
        value: idx >= offP ? (d.podiumsByRound[idx - offP] ?? 0) : 0,
        sprintValue: spPod,
      });
      points.push({
        ...base,
        value: roundPts,
        sprintValue: 0,
      });
      poles.push({
        ...base,
        value: idx >= offPol ? (d.polesByRound[idx - offPol] ?? 0) : 0,
        sprintValue: spPole,
      });
    });

    return { wins, podiums, points, poles };
  }, [season.rounds, d, g2fByRound]);

  const perRoundChartData = useMemo(
    () =>
      season.rounds.map((r, idx) => {
        const offD = season.rounds.length - d.pointsByRound.length;
        const valD = idx >= offD ? (d.pointsByRound[idx - offD] ?? 0) : 0;
        const offT = teammate ? season.rounds.length - teammate.pointsByRound.length : 0;
        const valT = teammate && idx >= offT ? (teammate.pointsByRound[idx - offT] ?? 0) : null;
        const offLed = season.rounds.length - d.lapsLedByRound.length;
        const led = idx >= offLed ? (d.lapsLedByRound[idx - offLed] ?? 0) : 0;
        return {
          round: `R${r.round}`,
          raceName: r.name,
          circuitId: r.circuitId,
          driver: valD,
          teammate: valT,
          lapsLed: led,
        };
      }),
    [season.rounds, d, teammate],
  );

  const radialRings: RadialRingDatum[] = useMemo(
    () => [
      {
        label: "In Points",
        value: d.pointsFinishes,
        max: starts,
        color: "#cbd5e1",
        textColor: "#0f172a",
      },
      {
        label: "Podiums",
        value: d.podiums,
        max: starts,
        color: "#3b82f6",
        textColor: "#ffffff",
      },
      {
        label: "Wins",
        value: d.wins,
        max: starts,
        color: "#eab308",
        textColor: "#0f172a",
      },
      {
        label: "Poles",
        value: d.poles,
        max: starts,
        color: "#a855f7",
        textColor: "#ffffff",
      },
      {
        label: "DNF/NC",
        value: d.dnfs,
        max: starts,
        color: "#e10600",
        textColor: "#ffffff",
      },
    ],
    [d, starts],
  );

  const finishesPct = ((d.pointsFinishes / starts) * 100).toFixed(1);
  const finishesDonutData = useMemo(() => {
    const outsidePoints = Math.max(0, d.starts - d.pointsFinishes - d.dnfs);
    return [
      { name: "Points Finishes", value: d.pointsFinishes, color: "#10e0b2" },
      { name: "Outside Points", value: outsidePoints, color: "#e2e8f0" },
      { name: "DNF / NC", value: d.dnfs, color: "#e10600" },
    ].filter((item) => item.value > 0);
  }, [d]);

  const finishDistributionRows = useMemo(() => {
    const bucketMap = new Map<string, number>();
    for (const row of d.finishDistribution) {
      bucketMap.set(row.bucket, row.count);
    }
    const baseBuckets = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10"];
    const extraBuckets = d.finishDistribution
      .map((b) => b.bucket)
      .filter((b) => !baseBuckets.includes(b) && b !== "NC");
    const allBuckets = [...baseBuckets, ...extraBuckets];
    if (bucketMap.has("NC")) {
      allBuckets.push("NC");
    }
    const rows = allBuckets.map((bucket) => ({
      bucket,
      count: bucketMap.get(bucket) ?? 0,
    }));
    const maxCount = Math.max(1, ...rows.map((r) => r.count));
    return { rows, maxCount };
  }, [d.finishDistribution]);

  const gridToFinishData = useMemo(
    () =>
      d.gridToFinish.map((row) => ({
        round: `R${row.round}`,
        raceName: row.raceName,
        grid: row.grid,
        finish: row.finish,
        status: row.status,
        gained: row.gained,
      })),
    [d.gridToFinish],
  );

  const modelMaxPts = prediction
    ? Math.max(1, prediction.actualPoints, prediction.expectedPoints)
    : 1;

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1680px] space-y-4 px-3 py-4 sm:px-6 sm:py-5">
        {/* Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-4 w-4 text-[#e10600]" aria-hidden="true" />
            <h1 className="text-xl font-bold tracking-tight text-white">Driver Stats</h1>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <span className="rounded-md border border-white/15 bg-[#0a101d] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-300 tabular-nums">
              Season <span className="text-white">2026</span>
            </span>

            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-white/15 bg-[#0a101d] px-2.5 py-1 text-xs text-slate-400 sm:flex-initial">
              <span className="shrink-0 font-semibold">Driver</span>
              <select
                aria-label="Select 2026 driver"
                value={d.code}
                onChange={(e) => handleSelectDriver(e.target.value)}
                className="min-w-0 w-full truncate bg-transparent text-xs font-bold text-white focus:outline-none sm:w-auto"
              >
                {allDrivers.map((drv) => (
                  <option key={drv.code} value={drv.code} className="bg-[#0a101d] text-slate-100">
                    P{drv.rank} · {drv.fullName} ({drv.code}) — {drv.points} pts
                  </option>
                ))}
              </select>
            </label>

            <Link
              to="/drivers"
              className="shrink-0 rounded-md border border-white/10 bg-[#0a101d] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-white/25 hover:text-white"
            >
              All Drivers
            </Link>
          </div>
        </header>

        {/* Reference Driver Hero Banner */}
        <section
          className="relative overflow-hidden rounded-xl border border-white/[0.08] px-4 py-4 sm:px-5"
          style={{
            background: `linear-gradient(115deg, ${withAlpha(team.color, 0.28)} 0%, ${withAlpha(team.color, 0.1)} 36%, #0a101d 72%, #070d19 100%)`,
          }}
        >
          {teamLogo && (
            <div className="pointer-events-none absolute right-6 top-1/2 hidden -translate-y-1/2 sm:block">
              <img
                src={teamLogo}
                alt=""
                aria-hidden="true"
                className={watermark.className}
                style={watermark.style}
              />
            </div>
          )}

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="h-[88px] w-[82px] shrink-0 self-end">
                {portrait ? (
                  <img
                    src={portrait}
                    alt={d.fullName}
                    className="h-full w-full object-contain object-bottom drop-shadow-[0_6px_14px_rgba(0,0,0,0.6)]"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center rounded-md bg-[#070d19]">
                    <span className="font-mono text-lg font-bold text-slate-300">{d.code}</span>
                  </div>
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-2xl font-black tracking-tight text-white">
                    {d.firstName} <span style={{ color: teamColor }}>{d.lastName}</span>
                  </h2>
                  <span className="rounded bg-[#070d19]/90 px-2 py-0.5 font-mono text-[11px] font-bold text-white border border-white/10">
                    {d.code}
                  </span>
                  {driverFlag && (
                    <img
                      src={driverFlag}
                      alt={driverMeta.countryCode}
                      className="h-3.5 w-5 rounded-[2px] border border-white/15 object-cover"
                    />
                  )}
                  {d.isRookie && (
                    <span className="rounded bg-[#00d5ff]/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#67e8f9]">
                      Rookie
                    </span>
                  )}
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  {teamLogo && (
                    <span className={logoBadge.wrapperClass}>
                      <img src={teamLogo} alt="" className={logoBadge.imgClass} />
                    </span>
                  )}
                  <span className="font-medium text-slate-200">{team.shortName}</span>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono text-slate-400">#{d.number || "—"}</span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-400">
                    SPS <strong className="font-mono text-white">{d.sps.toFixed(1)}</strong> (
                    {d.spsGrade})
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-400">
                    TMS <strong className="font-mono text-white">{d.tms.toFixed(1)}</strong> (
                    {d.tmsGrade})
                  </span>
                </div>
              </div>
            </div>

            <div className="text-right">
              <div className="font-mono text-3xl font-black leading-none text-white tabular-nums">
                P{d.rank}
              </div>
              <div className="mt-1 font-mono text-xs font-semibold text-slate-300 tabular-nums">
                {d.points} pts
              </div>
            </div>
          </div>
        </section>

        {/* 4 Compact KPI Cards matching reference */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {d.rank === 1 ? "Lead Over P2" : "Gap To P1 Leader"}
            </div>
            <div
              className={`mt-1 font-mono text-2xl font-black tabular-nums ${
                leadOrGapNum >= 0 ? "text-white" : "text-[#fca5a5]"
              }`}
            >
              {leadOrGapNum >= 0 ? `+${leadOrGapNum}` : leadOrGapNum} pts
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {d.rank === 1 ? "championship leader" : `behind ${leaderName}`}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Team Share
            </div>
            <div className="mt-1 flex items-center gap-3">
              <span className="font-mono text-2xl font-black text-white tabular-nums">
                {d.teamSharePct.toFixed(1)}%
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, d.teamSharePct))}%`,
                    backgroundColor: teamColor,
                  }}
                />
              </div>
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              of {team.shortName} points ({d.points}/{constructor?.points ?? d.points})
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Lead Vs Teammate
            </div>
            <div className="mt-1 font-mono text-2xl font-black text-white tabular-nums">
              {d.leadVsTeammate >= 0
                ? `+${d.leadVsTeammate.toFixed(0)}`
                : d.leadVsTeammate.toFixed(0)}{" "}
              pts
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {teammate ? (
                <>
                  {d.leadVsTeammate >= 0 ? "ahead of " : "behind "}
                  <button
                    type="button"
                    onClick={() => handleSelectDriver(teammate.code)}
                    className="font-semibold text-slate-200 underline decoration-white/30 underline-offset-2 hover:text-white"
                  >
                    {teammate.lastName}
                  </button>
                </>
              ) : (
                "No teammate recorded"
              )}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Avg Points Vs Teammate
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-black text-white tabular-nums">
                {d.avgPointsVsTeammate >= 0 ? "+" : ""}
                {d.avgPointsVsTeammate.toFixed(1)}
              </span>
              {teammate && (
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {avgDriverPts.toFixed(1)} vs {avgTeammatePts.toFixed(1)}
                </span>
              )}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {teammate
                ? `${d.avgPointsVsTeammate >= 0 ? "ahead of" : "behind"} ${teammate.lastName}`
                : "Points per round delta"}
            </div>
          </div>
        </section>

        {/* 4 Reference Per-Round Mini Spark Bar Cards */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MiniRoundSparkBars
            title="Grand Prix Wins"
            value={d.wins}
            subtitle={
              d.sprintWins > 0
                ? `${d.sprintWins} Sprint Win${d.sprintWins > 1 ? "s" : ""}`
                : "No Sprint Wins"
            }
            icon={Trophy}
            items={miniRoundSeries.wins}
            accentColor={teamColor}
          />
          <MiniRoundSparkBars
            title="Grand Prix Podiums"
            value={d.podiums}
            subtitle={
              sprintCounts.sprintPodiums > 0
                ? `${sprintCounts.sprintPodiums} Sprint Podium${sprintCounts.sprintPodiums > 1 ? "s" : ""}`
                : "No Sprint Podiums"
            }
            icon={Medal}
            items={miniRoundSeries.podiums}
            accentColor={teamColor}
          />
          <MiniRoundSparkBars
            title="Season Points"
            value={d.points}
            subtitle={`Avg. ${avgDriverPts.toFixed(1)} (Sprints included)`}
            icon={TrendingUp}
            items={miniRoundSeries.points}
            accentColor={teamColor}
            showSprintLegend={false}
            unit=" pts"
          />
          <MiniRoundSparkBars
            title="Poles"
            value={d.poles}
            subtitle={
              d.sprintPoles > 0
                ? `${d.sprintPoles} Sprint Pole${d.sprintPoles > 1 ? "s" : ""}`
                : "No Sprint Poles"
            }
            icon={Flag}
            items={miniRoundSeries.poles}
            accentColor={teamColor}
            showDnfLegend={false}
          />
        </section>

        {/* Row 1: Season Performance Rings, Race Finishes in Points Donut, Horizontal Position Distribution */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <ChartContainer
            title="Season Performance"
            subtitle="Output metrics relative to GP starts"
            icon={<Award className="h-3.5 w-3.5 text-[#00d5ff]" />}
            height={300}
            className="xl:col-span-4 rounded-xl border-white/[0.08] bg-[#0a101d]"
          >
            <SeasonPerformanceRings rings={radialRings} starts={starts} />
          </ChartContainer>

          <ChartContainer
            title="Race Finishes in the Points"
            subtitle={`${d.pointsFinishes} points finishes across ${d.starts} starts`}
            icon={<Award className="h-3.5 w-3.5 text-[#10e0b2]" />}
            height={300}
            className="xl:col-span-4 rounded-xl border-white/[0.08] bg-[#0a101d]"
          >
            <div className="flex h-full flex-col justify-between">
              <div className="relative h-[230px] w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <PieChart>
                    <Pie
                      data={finishesDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={94}
                      paddingAngle={2}
                      startAngle={90}
                      endAngle={-270}
                      stroke="#0a101d"
                      strokeWidth={2}
                      isAnimationActive={animationsEnabled}
                    >
                      {finishesDonutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelStyle={TOOLTIP_LABEL_STYLE}
                      itemStyle={TOOLTIP_ITEM_STYLE}
                      formatter={(val: number | string, name: string) => [
                        `${val} race${Number(val) === 1 ? "" : "s"} (${((Number(val) / starts) * 100).toFixed(1)}%)`,
                        name,
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>

                {/* Crisp centered KPI — never hidden/black */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-3xl font-black tracking-tight text-white tabular-nums">
                    {finishesPct}%
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    In Points
                  </span>
                </div>
              </div>

              {/* Explicit high-contrast legend */}
              <div className="flex flex-wrap items-center justify-center gap-4 border-t border-white/[0.06] pt-3 text-[11px]">
                {finishesDonutData.map((entry) => (
                  <div key={entry.name} className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span className="text-slate-300">{entry.name}</span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {entry.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </ChartContainer>

          <ChartContainer
            title="Race Finish Position Distribution"
            subtitle="Sprint races excluded"
            icon={<Flag className="h-3.5 w-3.5 text-[#3b82f6]" />}
            height={300}
            className="xl:col-span-4 rounded-xl border-white/[0.08] bg-[#0a101d]"
          >
            <div className="flex h-full flex-col">
              <div className="mb-3 grid grid-cols-2 gap-4 border-b border-white/[0.06] pb-2.5">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Best
                  </div>
                  <div className="font-mono text-lg font-black text-white tabular-nums">
                    {d.bestFinish ? `P${d.bestFinish}` : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Average
                  </div>
                  <div className="font-mono text-lg font-black text-white tabular-nums">
                    {d.avgFinish.toFixed(1)}
                  </div>
                </div>
              </div>

              <div className="dark-scroll flex-1 space-y-1.5 overflow-y-auto pr-1">
                {finishDistributionRows.rows.map((row) => {
                  const widthPct =
                    row.count > 0
                      ? Math.max(8, (row.count / finishDistributionRows.maxCount) * 100)
                      : 0;
                  const isNc = row.bucket === "NC";
                  const barColor = isNc ? "#e10600" : "#10e0b2";
                  return (
                    <div key={row.bucket} className="flex items-center gap-2.5">
                      <span className="w-7 shrink-0 text-right font-mono text-[10px] font-semibold text-slate-300 tabular-nums">
                        {row.bucket}
                      </span>
                      <div className="relative flex h-5 flex-1 items-center rounded bg-white/[0.03]">
                        {row.count > 0 ? (
                          <div
                            className="flex h-full items-center rounded px-2 font-mono text-[10px] font-extrabold text-[#060a14] tabular-nums transition-[width] duration-300"
                            style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                          >
                            {isNc ? <span className="text-white">{row.count}</span> : row.count}
                          </div>
                        ) : (
                          <div className="h-px w-full border-t border-dashed border-white/[0.08]" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </ChartContainer>
        </section>

        {/* Row 2: Points Evolution vs Teammate & Grid-to-Finish (country flags on X-axis!) */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <ChartContainer
            title="Points Evolution vs Teammate"
            subtitle={
              teammate
                ? `${d.fullName} vs ${teammate.fullName} (Race + Sprint)`
                : `${d.fullName} cumulative 2026 points`
            }
            icon={<TrendingUp className="h-3.5 w-3.5 text-[#e10600]" />}
            height={290}
            className="xl:col-span-6 rounded-xl border-white/[0.08] bg-[#0a101d]"
          >
            <div className="dark-scroll h-full w-full overflow-x-auto overflow-y-hidden">
              <div className="h-full min-w-[520px] sm:min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <LineChart
                    data={perRoundChartData}
                    margin={{ top: 10, right: 16, left: 0, bottom: 20 }}
                  >
                    {chartGrid && (
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(148,163,184,0.12)"
                        vertical={false}
                      />
                    )}
                    <XAxis
                      dataKey="round"
                      interval={0}
                      axisLine={{ stroke: "rgba(148,163,184,0.2)" }}
                      tickLine={false}
                      tick={(props) => (
                        <FlagXAxisTick
                          {...props}
                          circuitByRound={circuitByRound}
                          labelByRound={labelByRound}
                        />
                      )}
                    />
                    <YAxis
                      domain={[0, (dataMax: number) => Math.ceil((dataMax + 20) / 50) * 50]}
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={38}
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelStyle={TOOLTIP_LABEL_STYLE}
                      itemStyle={TOOLTIP_ITEM_STYLE}
                      labelFormatter={(label) => labelByRound.get(String(label)) ?? String(label)}
                    />
                    <Legend
                      verticalAlign="top"
                      height={28}
                      formatter={(value) => (
                        <span className="text-[11px] font-semibold text-slate-200">{value}</span>
                      )}
                    />
                    <Line
                      type="monotone"
                      dataKey="driver"
                      name={`${d.lastName} (${d.code})`}
                      stroke={teamColor}
                      strokeWidth={2.5}
                      dot={{ r: 2.5, fill: teamColor, strokeWidth: 0 }}
                      activeDot={{ r: 4.5, fill: teamColor, stroke: "#060a14", strokeWidth: 1.5 }}
                      isAnimationActive={animationsEnabled}
                    />
                    {teammate && (
                      <Line
                        type="monotone"
                        dataKey="teammate"
                        name={`${teammate.lastName} (${teammate.code})`}
                        stroke="#cbd5e1"
                        strokeWidth={2}
                        strokeDasharray="5 3"
                        dot={false}
                        activeDot={{ r: 4, fill: "#e2e8f0", stroke: "#060a14", strokeWidth: 1.5 }}
                        isAnimationActive={animationsEnabled}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </ChartContainer>

          <ChartContainer
            title="Grid-to-Finish Progression"
            subtitle={`Avg Grid P${d.avgGrid.toFixed(1)} → Avg Finish P${d.avgFinish.toFixed(1)} (${d.positionsGainedTotal >= 0 ? "+" : ""}${d.positionsGainedTotal} net)`}
            icon={<Flag className="h-3.5 w-3.5 text-[#eab308]" />}
            height={290}
            className="xl:col-span-6 rounded-xl border-white/[0.08] bg-[#0a101d]"
          >
            <div className="dark-scroll h-full w-full overflow-x-auto overflow-y-hidden">
              <div className="h-full min-w-[520px] sm:min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <LineChart
                    data={gridToFinishData}
                    margin={{ top: 10, right: 16, left: 0, bottom: 20 }}
                  >
                    {chartGrid && (
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(148,163,184,0.12)"
                        vertical={false}
                      />
                    )}
                    <XAxis
                      dataKey="round"
                      interval={0}
                      axisLine={{ stroke: "rgba(148,163,184,0.2)" }}
                      tickLine={false}
                      tick={(props) => (
                        <FlagXAxisTick
                          {...props}
                          circuitByRound={circuitByRound}
                          labelByRound={labelByRound}
                        />
                      )}
                    />
                    <YAxis
                      reversed
                      domain={[1, 22]}
                      allowDecimals={false}
                      ticks={[1, 5, 10, 15, 20]}
                      tickFormatter={(v) => `P${v}`}
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={34}
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelStyle={TOOLTIP_LABEL_STYLE}
                      itemStyle={TOOLTIP_ITEM_STYLE}
                      labelFormatter={(label, payload) => {
                        const row = payload?.[0]?.payload as
                          { raceName?: string; status?: string } | undefined;
                        return row?.raceName
                          ? `${label} · ${row.raceName} (${row.status ?? "—"})`
                          : String(label);
                      }}
                      formatter={(value: number | string, name: string) => [
                        value == null || value === "" ? "DNF/NC" : `P${value}`,
                        name,
                      ]}
                    />
                    <Legend
                      verticalAlign="top"
                      height={28}
                      formatter={(value) => (
                        <span className="text-[11px] font-semibold text-slate-200">{value}</span>
                      )}
                    />
                    <Line
                      type="monotone"
                      dataKey="grid"
                      name="Start Grid"
                      stroke="#94a3b8"
                      strokeWidth={1.8}
                      strokeDasharray="4 3"
                      dot={{ r: 2, fill: "#94a3b8" }}
                      isAnimationActive={animationsEnabled}
                    />
                    <Line
                      type="monotone"
                      dataKey="finish"
                      name="Race Finish"
                      stroke={teamColor}
                      strokeWidth={2.4}
                      dot={{ r: 3, fill: teamColor, stroke: "#060a14", strokeWidth: 1 }}
                      connectNulls={false}
                      isAnimationActive={animationsEnabled}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </ChartContainer>
        </section>

        {/* Row 3: Laps Led Per Race & Historical Model Forecast */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <ChartContainer
            title="Laps Led Per Race"
            subtitle={`Total laps led: ${d.lapsLed.toLocaleString()} (${d.lapsCompleted.toLocaleString()} completed)`}
            icon={<Trophy className="h-3.5 w-3.5 text-[#22c55e]" />}
            height={250}
            className="xl:col-span-7 rounded-xl border-white/[0.08] bg-[#0a101d]"
          >
            <div className="dark-scroll h-full w-full overflow-x-auto overflow-y-hidden">
              <div className="h-full min-w-[520px] sm:min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={perRoundChartData}
                    margin={{ top: 10, right: 16, left: 0, bottom: 20 }}
                  >
                    {chartGrid && (
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(148,163,184,0.12)"
                        vertical={false}
                      />
                    )}
                    <XAxis
                      dataKey="round"
                      interval={0}
                      axisLine={{ stroke: "rgba(148,163,184,0.2)" }}
                      tickLine={false}
                      tick={(props) => (
                        <FlagXAxisTick
                          {...props}
                          circuitByRound={circuitByRound}
                          labelByRound={labelByRound}
                        />
                      )}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={34}
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelStyle={TOOLTIP_LABEL_STYLE}
                      itemStyle={TOOLTIP_ITEM_STYLE}
                      cursor={{ fill: "rgba(255,255,255,0.04)" }}
                      labelFormatter={(label) => labelByRound.get(String(label)) ?? String(label)}
                      formatter={(value: number | string) => [`${value} laps`, "Laps Led"]}
                    />
                    <Bar
                      dataKey="lapsLed"
                      name="Laps Led"
                      radius={[3, 3, 0, 0]}
                      isAnimationActive={animationsEnabled}
                    >
                      {perRoundChartData.map((entry) => (
                        <Cell
                          key={entry.round}
                          fill={entry.lapsLed > 0 ? "#10e0b2" : "rgba(148,163,184,0.12)"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </ChartContainer>

          {prediction && (
            <Panel
              title="1950–2025 Model Expected vs Actual"
              icon={<Brain className="h-3.5 w-3.5 text-[#00d5ff]" />}
              className="xl:col-span-5 rounded-xl border-white/[0.08] bg-[#0a101d]"
            >
              <div className="flex h-full flex-col justify-between gap-4">
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  <div className="rounded-lg border border-white/[0.06] bg-[#070d19] p-2.5 sm:p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Actual Rank
                    </div>
                    <div className="mt-1 font-mono text-xl font-black text-white tabular-nums sm:text-2xl">
                      P{prediction.actualRank}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/[0.06] bg-[#070d19] p-2.5 sm:p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Model Rank
                    </div>
                    <div className="mt-1 font-mono text-xl font-black text-[#38bdf8] tabular-nums sm:text-2xl">
                      P{prediction.predictedRank}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/[0.06] bg-[#070d19] p-2.5 sm:p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Points Delta
                    </div>
                    <div
                      className={`mt-1 font-mono text-xl font-black tabular-nums sm:text-2xl ${
                        prediction.deltaPoints >= 0 ? "text-[#4ade80]" : "text-[#f87171]"
                      }`}
                    >
                      {prediction.deltaPoints >= 0
                        ? `+${prediction.deltaPoints.toFixed(1)}`
                        : prediction.deltaPoints.toFixed(1)}
                    </div>
                  </div>
                </div>

                {/* Visual comparison bars */}
                <div className="space-y-3 rounded-lg border border-white/[0.06] bg-[#070d19] p-3.5">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">Actual 2026 Points</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {prediction.actualPoints} pts
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(prediction.actualPoints / modelMaxPts) * 100}%`,
                          backgroundColor: teamColor,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-300">Model Expected Points</span>
                      <span className="font-mono font-bold text-[#38bdf8] tabular-nums">
                        {prediction.expectedPoints.toFixed(1)} pts
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full bg-[#38bdf8]"
                        style={{
                          width: `${(prediction.expectedPoints / modelMaxPts) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    Overtakes made:{" "}
                    <strong className="font-mono text-white">{d.overtakesMade}</strong>
                  </span>
                  <span>
                    Race H2H:{" "}
                    <strong className="font-mono text-white">
                      {d.raceH2H.wins}–{d.raceH2H.losses}
                    </strong>{" "}
                    · Quali:{" "}
                    <strong className="font-mono text-white">
                      {d.qualiH2H.wins}–{d.qualiH2H.losses}
                    </strong>
                  </span>
                </div>
              </div>
            </Panel>
          )}
        </section>
      </div>
    </div>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Activity,
  Clock,
  Flame,
  Gauge,
  RotateCcw,
  Timer,
  Zap,
} from "lucide-react";
import { TyreIndicator } from "@/components/f1";
import { getCountryFlag, getDriverImage, getTeamLogo } from "@/lib/assets";
import {
  getCircuit,
  resolveDriverSafe,
  TEAMS,
  TyreCompound,
  type DriverCode,
  type TeamId,
} from "@/lib/data";
import { getDashboardDetails } from "@/lib/data/dashboard-details";
import { getSeason2026Data } from "@/lib/data/season2026";
import openf1StopTimesRaw from "@/lib/data/generated/openf1StopTimes2026.json";
import { cn } from "@/lib/utils";

const OPENF1_STOP_TIMES = openf1StopTimesRaw as Record<string, Record<string, number>>;

export const Route = createFileRoute("/pit-stops")({
  component: PitStopsPage,
  head: () => ({ meta: [{ title: "Pit Stops — Grid Pulse 2026" }] }),
});

interface EnrichedStop {
  id: string;
  round: number;
  race: string;
  shortRace: string;
  circuitId: string;
  countryCode: string;
  code: DriverCode;
  driverName: string;
  teamId: TeamId;
  teamName: string;
  teamColor: string;
  lap: number;
  stopNumber: number;
  stopSec: number | null;
  durationSec: number;
  compoundFrom: TyreCompound;
  compoundTo: TyreCompound;
  rawFrom: string;
  rawTo: string;
}

type SortKey = "durationSec" | "lap" | "round" | "code" | "teamName";
type TeamChartMode = "boxplot" | "bars";

function toCompound(raw: string): TyreCompound {
  const c = (raw || "").trim().toUpperCase();
  if (c.startsWith("S")) return TyreCompound.Soft;
  if (c.startsWith("M")) return TyreCompound.Medium;
  if (c.startsWith("H")) return TyreCompound.Hard;
  if (c.startsWith("I")) return TyreCompound.Intermediate;
  if (c.startsWith("W")) return TyreCompound.Wet;
  return TyreCompound.Medium;
}

function quantile(sorted: readonly number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function stdDev(values: readonly number[], mean: number): number {
  if (values.length < 2) return 0;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function formatTotalDuration(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s.toFixed(0)}s`;
  return `${m}m ${s.toFixed(2)}s`;
}

function FlagChip({
  circuitId,
  countryCode,
  className,
}: {
  circuitId: string;
  countryCode: string;
  className?: string;
}) {
  const src = getCountryFlag(circuitId) ?? getCountryFlag(countryCode);
  if (src) {
    return (
      <img
        src={src}
        alt={countryCode}
        title={countryCode}
        className={cn(
          "h-3.5 w-5 shrink-0 rounded-[2px] border border-white/15 object-cover",
          className,
        )}
        loading="lazy"
      />
    );
  }
  return (
    <span
      className={cn(
        "inline-flex h-3.5 items-center rounded-[2px] border border-white/15 bg-white/[0.06] px-1 font-mono text-[9px] font-bold text-white/75",
        className,
      )}
    >
      {countryCode}
    </span>
  );
}

interface FlagTickProps {
  x?: number;
  y?: number;
  payload?: { value: string };
  flagLookup: Map<string, { circuitId: string; countryCode: string; label: string }>;
}

function FlagXAxisTick({ x = 0, y = 0, payload, flagLookup }: FlagTickProps) {
  const key = payload?.value ?? "";
  const meta = flagLookup.get(key);
  if (!meta) {
    return (
      <text x={x} y={y + 12} textAnchor="middle" fill="#94a3b8" fontSize={9}>
        {key}
      </text>
    );
  }
  const flagUrl = getCountryFlag(meta.circuitId) ?? getCountryFlag(meta.countryCode);
  return (
    <g transform={`translate(${x},${y + 4})`}>
      {flagUrl ? (
        <image
          href={flagUrl}
          x={-9}
          y={0}
          width={18}
          height={12}
          preserveAspectRatio="xMidYMid slice"
          style={{ borderRadius: 2 }}
        />
      ) : (
        <text x={0} y={10} textAnchor="middle" fill="#cbd5e1" fontSize={8} fontWeight={700}>
          {meta.countryCode}
        </text>
      )}
      <text x={0} y={22} textAnchor="middle" fill="#64748b" fontSize={8} fontFamily="monospace">
        {key}
      </text>
    </g>
  );
}

interface TeamBoxDatum {
  teamId: TeamId;
  name: string;
  code: string;
  color: string;
  count: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  avg: number;
  std: number;
}

function ConstructorBoxplotSvg({ data }: { data: TeamBoxDatum[] }) {
  const [hoveredId, setHoveredId] = useState<TeamId | null>(null);
  if (!data.length) {
    return (
      <div className="flex h-[380px] items-center justify-center text-xs text-white/45">
        No stops match the current filter.
      </div>
    );
  }

  const width = 760;
  const height = 390;
  const pad = { top: 24, right: 20, bottom: 60, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const globalMin = Math.floor(Math.min(...data.map((d) => d.min)) - 1);
  const rawMax = Math.max(...data.map((d) => d.max));
  const globalMax = Math.ceil(rawMax + (rawMax - globalMin) * 0.08);
  const span = Math.max(1, globalMax - globalMin);

  const yPos = (v: number) => pad.top + plotH - ((v - globalMin) / span) * plotH;
  const step = plotW / data.length;
  const boxW = Math.min(34, Math.max(16, step * 0.56));

  const ticks: number[] = [];
  const tickStep = span <= 15 ? 2 : span <= 35 ? 5 : 10;
  for (let v = Math.ceil(globalMin / tickStep) * tickStep; v <= globalMax; v += tickStep) {
    ticks.push(v);
  }

  const hovered = hoveredId ? data.find((d) => d.teamId === hoveredId) : null;

  return (
    <div className="dark-scroll relative w-full overflow-x-auto select-none">
      <div className="h-[320px] min-w-[560px] sm:h-[390px]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-full w-full overflow-visible"
          role="img"
          aria-label="Pit lane transit time distribution boxplot by constructor"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={yPos(t)}
                y2={yPos(t)}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 3"
              />
              <text
                x={pad.left - 8}
                y={yPos(t) + 3}
                textAnchor="end"
                fill="#64748b"
                fontSize={10}
                fontFamily="monospace"
              >
                {t.toFixed(0)}s
              </text>
            </g>
          ))}

          {data.map((d, i) => {
            const cx = pad.left + step * i + step / 2;
            const isHov = hoveredId === d.teamId;
            const dimmed = hoveredId !== null && !isHov;
            const logo = getTeamLogo(d.teamId);
            return (
              <g
                key={d.teamId}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: dimmed ? 0.35 : 1 }}
                onMouseEnter={() => setHoveredId(d.teamId)}
                onMouseLeave={() => setHoveredId(null)}
              >
                {/* Invisible wide hover target */}
                <rect
                  x={pad.left + step * i}
                  y={pad.top}
                  width={step}
                  height={plotH + pad.bottom}
                  fill="transparent"
                />
                {/* Whisker vertical line */}
                <line
                  x1={cx}
                  x2={cx}
                  y1={yPos(d.min)}
                  y2={yPos(d.max)}
                  stroke={d.color}
                  strokeWidth={isHov ? 2 : 1.5}
                  strokeOpacity={0.8}
                />
                {/* Min & Max caps */}
                <line
                  x1={cx - boxW * 0.35}
                  x2={cx + boxW * 0.35}
                  y1={yPos(d.min)}
                  y2={yPos(d.min)}
                  stroke={d.color}
                  strokeWidth={1.5}
                />
                <line
                  x1={cx - boxW * 0.35}
                  x2={cx + boxW * 0.35}
                  y1={yPos(d.max)}
                  y2={yPos(d.max)}
                  stroke={d.color}
                  strokeWidth={1.5}
                />
                {/* IQR Box */}
                <rect
                  x={cx - boxW / 2}
                  y={yPos(d.q3)}
                  width={boxW}
                  height={Math.max(2, yPos(d.q1) - yPos(d.q3))}
                  fill={d.color}
                  fillOpacity={isHov ? 0.65 : 0.42}
                  stroke={d.color}
                  strokeWidth={isHov ? 2 : 1.2}
                  rx={2}
                />
                {/* Median bar */}
                <line
                  x1={cx - boxW / 2}
                  x2={cx + boxW / 2}
                  y1={yPos(d.median)}
                  y2={yPos(d.median)}
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                {/* Team logo + code */}
                {logo && (
                  <image
                    href={logo}
                    x={cx - 10}
                    y={height - 46}
                    width={20}
                    height={20}
                    preserveAspectRatio="xMidYMid meet"
                  />
                )}
                <text
                  x={cx}
                  y={height - 14}
                  textAnchor="middle"
                  fill={isHov ? "#ffffff" : "#94a3b8"}
                  fontSize={10}
                  fontFamily="monospace"
                  fontWeight={isHov ? 700 : 500}
                >
                  {d.code}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {hovered && (
        <div
          className="pointer-events-none absolute top-2 right-2 z-10 w-56 rounded-lg border border-white/15 bg-[#070d19]/95 p-3 text-[11px] shadow-xl backdrop-blur"
          style={{ borderLeftWidth: 3, borderLeftColor: hovered.color }}
        >
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-bold text-white">{hovered.name}</span>
            <span className="font-mono text-[10px] text-white/50">{hovered.count} stops</span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono tabular-nums">
            <span className="text-white/50">Min</span>
            <span className="text-right text-emerald-400">{hovered.min.toFixed(3)}s</span>
            <span className="text-white/50">Q1 (25%)</span>
            <span className="text-right text-white/85">{hovered.q1.toFixed(3)}s</span>
            <span className="text-white/50">Median</span>
            <span className="text-right font-bold text-white">{hovered.median.toFixed(3)}s</span>
            <span className="text-white/50">Q3 (75%)</span>
            <span className="text-right text-white/85">{hovered.q3.toFixed(3)}s</span>
            <span className="text-white/50">Max</span>
            <span className="text-right text-amber-300">{hovered.max.toFixed(3)}s</span>
            <span className="text-white/50">Mean ± σ</span>
            <span className="text-right text-sky-300">
              {hovered.avg.toFixed(2)} ±{hovered.std.toFixed(2)}s
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

const SEASON = getSeason2026Data();

const ALL_STOPS: EnrichedStop[] = SEASON.rounds.flatMap((r) => {
  const circuit = getCircuit(r.circuitId);
  const det = getDashboardDetails(r.round);
  if (!det) return [];
  return det.pitStops
    .filter((s) => s.durationSec !== null && s.durationSec > 0)
    .map((s) => {
      const driverMeta = resolveDriverSafe(s.code);
      const teamId = r.classification.find((d) => d.code === s.code)?.teamId ?? driverMeta.teamId;
      const team = TEAMS[teamId];
      return {
        id: `${r.round}-${s.code}-${s.stopNumber}-${s.lap}`,
        round: r.round,
        race: r.name,
        shortRace: r.name.replace(" Grand Prix", ""),
        circuitId: r.circuitId,
        countryCode: circuit.countryCode,
        code: s.code,
        driverName: driverMeta.lastName || s.code,
        teamId,
        teamName: team.shortName,
        teamColor: team.color,
        lap: s.lap,
        stopNumber: s.stopNumber,
        stopSec: OPENF1_STOP_TIMES[String(r.round)]?.[`${s.code.toUpperCase()}:${s.lap}`] ?? null,
        durationSec: s.durationSec!,
        compoundFrom: toCompound(s.compoundFrom),
        compoundTo: toCompound(s.compoundTo),
        rawFrom: s.compoundFrom || "?",
        rawTo: s.compoundTo || "?",
      };
    });
});

function PitStopsPage() {
  const [roundFilter, setRoundFilter] = useState("all");
  const [teamFilter, setTeamFilter] = useState("all");
  const [driverFilter, setDriverFilter] = useState("all");
  const [cleanOnly, setCleanOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("durationSec");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [tableLimit, setTableLimit] = useState<25 | 50 | 100>(25);
  const [teamChartMode, setTeamChartMode] = useState<TeamChartMode>("boxplot");

  const availableDrivers = useMemo(() => {
    const map = new Map<string, { code: DriverCode; label: string; teamId: TeamId }>();
    for (const s of ALL_STOPS) {
      if (teamFilter !== "all" && s.teamId !== teamFilter) continue;
      if (!map.has(s.code)) {
        map.set(s.code, { code: s.code, label: `${s.code} · ${s.driverName}`, teamId: s.teamId });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [teamFilter]);

  const filteredStops = useMemo(() => {
    return ALL_STOPS.filter((s) => {
      if (roundFilter !== "all" && s.round !== Number(roundFilter)) return false;
      if (teamFilter !== "all" && s.teamId !== teamFilter) return false;
      if (driverFilter !== "all" && s.code !== driverFilter) return false;
      if (cleanOnly && (s.durationSec < 16 || s.durationSec > 35)) return false;
      return true;
    });
  }, [roundFilter, teamFilter, driverFilter, cleanOnly]);

  const sortedStops = useMemo(() => {
    const copy = [...filteredStops];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "durationSec") cmp = a.durationSec - b.durationSec;
      else if (sortKey === "lap") cmp = a.lap - b.lap || a.durationSec - b.durationSec;
      else if (sortKey === "round") cmp = a.round - b.round || a.lap - b.lap;
      else if (sortKey === "code")
        cmp = a.code.localeCompare(b.code) || a.durationSec - b.durationSec;
      else if (sortKey === "teamName")
        cmp = a.teamName.localeCompare(b.teamName) || a.durationSec - b.durationSec;
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [filteredStops, sortKey, sortDir]);

  const stats = useMemo(() => {
    if (!filteredStops.length) {
      return {
        fastest: null as EnrichedStop | null,
        avg: 0,
        median: 0,
        totalSec: 0,
        topSwap: null as {
          label: string;
          from: TyreCompound;
          to: TyreCompound;
          count: number;
        } | null,
      };
    }
    const sortedDur = [...filteredStops].map((s) => s.durationSec).sort((a, b) => a - b);
    const fastest = filteredStops.reduce((best, s) =>
      s.durationSec < best.durationSec ? s : best,
    );
    const totalSec = sortedDur.reduce((a, b) => a + b, 0);
    const swaps = new Map<string, { from: TyreCompound; to: TyreCompound; count: number }>();
    for (const s of filteredStops) {
      const k = `${s.compoundFrom}→${s.compoundTo}`;
      const cur = swaps.get(k);
      if (cur) cur.count += 1;
      else swaps.set(k, { from: s.compoundFrom, to: s.compoundTo, count: 1 });
    }
    let topSwap: { label: string; from: TyreCompound; to: TyreCompound; count: number } | null =
      null;
    for (const [label, v] of swaps.entries()) {
      if (!topSwap || v.count > topSwap.count) topSwap = { label, ...v };
    }
    return {
      fastest,
      avg: totalSec / filteredStops.length,
      median: quantile(sortedDur, 0.5),
      totalSec,
      topSwap,
    };
  }, [filteredStops]);

  const teamStats = useMemo<TeamBoxDatum[]>(() => {
    return Object.values(TEAMS)
      .map((t) => {
        const vals = filteredStops
          .filter((s) => s.teamId === t.id)
          .map((s) => s.durationSec)
          .sort((a, b) => a - b);
        if (!vals.length) return null;
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        return {
          teamId: t.id,
          name: t.shortName,
          code: t.code,
          color: t.color,
          count: vals.length,
          min: vals[0],
          q1: quantile(vals, 0.25),
          median: quantile(vals, 0.5),
          q3: quantile(vals, 0.75),
          max: vals[vals.length - 1],
          avg: Number(avg.toFixed(3)),
          std: Number(stdDev(vals, avg).toFixed(3)),
        };
      })
      .filter((x): x is TeamBoxDatum => x !== null)
      .sort((a, b) => a.median - b.median);
  }, [filteredStops]);

  const fastestTeamAvg = useMemo(() => {
    if (!teamStats.length) return null;
    return [...teamStats].sort((a, b) => a.avg - b.avg)[0];
  }, [teamStats]);

  const mostConsistentTeam = useMemo(() => {
    const eligible = teamStats.filter((t) => t.count >= 3);
    if (!eligible.length) return null;
    return [...eligible].sort((a, b) => a.std - b.std)[0];
  }, [teamStats]);

  const byRoundData = useMemo(() => {
    return SEASON.rounds.map((r) => {
      const rows = ALL_STOPS.filter((s) => {
        if (s.round !== r.round) return false;
        if (teamFilter !== "all" && s.teamId !== teamFilter) return false;
        if (driverFilter !== "all" && s.code !== driverFilter) return false;
        if (cleanOnly && (s.durationSec < 16 || s.durationSec > 35)) return false;
        return true;
      });
      const circuit = getCircuit(r.circuitId);
      const vals = rows.map((s) => s.durationSec);
      return {
        key: `R${r.round}`,
        round: r.round,
        race: r.name.replace(" Grand Prix", ""),
        circuitId: r.circuitId,
        countryCode: circuit.countryCode,
        avg: vals.length
          ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(3))
          : null,
        min: vals.length ? Number(Math.min(...vals).toFixed(3)) : null,
        stops: vals.length,
        selected: roundFilter !== "all" && Number(roundFilter) === r.round,
      };
    });
  }, [teamFilter, driverFilter, cleanOnly, roundFilter]);

  const flagLookup = useMemo(() => {
    const m = new Map<string, { circuitId: string; countryCode: string; label: string }>();
    for (const r of byRoundData) {
      m.set(r.key, { circuitId: r.circuitId, countryCode: r.countryCode, label: r.race });
    }
    return m;
  }, [byRoundData]);

  const lapHistogram = useMemo(() => {
    if (!filteredStops.length) return [];
    const maxLap = Math.max(...filteredStops.map((s) => s.lap));
    const binSize = roundFilter !== "all" ? 2 : 3;
    const bins = new Map<
      number,
      {
        label: string;
        start: number;
        count: number;
        soft: number;
        med: number;
        hard: number;
        wet: number;
      }
    >();
    for (let lap = 1; lap <= maxLap; lap += binSize) {
      const end = Math.min(maxLap, lap + binSize - 1);
      bins.set(lap, {
        label: lap === end ? `L${lap}` : `L${lap}-${end}`,
        start: lap,
        count: 0,
        soft: 0,
        med: 0,
        hard: 0,
        wet: 0,
      });
    }
    for (const s of filteredStops) {
      const start = Math.floor((s.lap - 1) / binSize) * binSize + 1;
      const b = bins.get(start);
      if (!b) continue;
      b.count += 1;
      if (s.compoundTo === TyreCompound.Soft) b.soft += 1;
      else if (s.compoundTo === TyreCompound.Medium) b.med += 1;
      else if (s.compoundTo === TyreCompound.Hard) b.hard += 1;
      else b.wet += 1;
    }
    return Array.from(bins.values());
  }, [filteredStops, roundFilter]);

  const peakBin = useMemo(() => {
    if (!lapHistogram.length) return null;
    return lapHistogram.reduce((best, b) => (b.count > best.count ? b : best));
  }, [lapHistogram]);

  const barScaleBounds = useMemo(() => {
    if (!filteredStops.length) return { min: 15, max: 35 };
    const vals = filteredStops.map((s) => s.durationSec);
    return { min: Math.min(...vals), max: Math.min(Math.max(...vals), cleanOnly ? 35 : 50) };
  }, [filteredStops, cleanOnly]);

  function handleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "durationSec" || key === "lap" || key === "round" ? "asc" : "asc");
    }
  }

  function SortIcon({ k }: { k: SortKey }) {
    if (sortKey !== k) return <ArrowUpDown className="h-3 w-3 text-white/30" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-sky-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-sky-400" />
    );
  }

  const hasFilters =
    roundFilter !== "all" || teamFilter !== "all" || driverFilter !== "all" || cleanOnly;

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1680px] space-y-4 px-3 py-4 sm:px-6 sm:py-5">
        {/* Header & Filter Toolbar */}
        <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                2026 F1 Pit Stops
              </h1>
              <span className="rounded border border-amber-400/25 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                pin → pout transit
              </span>
            </div>
            <p className="text-[12px] text-white/50">
              Stationary <span className="font-mono text-white/75">Stop</span> shown as{" "}
              <span className="font-mono text-white/75">—</span> where absent from feed;{" "}
              <span className="font-mono text-white/75">Pit lane</span> = elapsed entry-to-exit
              transit.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <select
              aria-label="Filter by Grand Prix"
              className="h-8 min-w-0 rounded-md border border-white/10 bg-[#0a101d] px-2.5 text-[11px] font-medium text-white outline-none transition-colors hover:border-white/25"
              value={roundFilter}
              onChange={(e) => setRoundFilter(e.target.value)}
            >
              <option value="all">All 23 Grands Prix</option>
              {SEASON.rounds.map((r) => (
                <option key={r.round} value={r.round}>
                  R{String(r.round).padStart(2, "0")} · {r.name.replace(" Grand Prix", "")}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Constructor"
              className="h-8 min-w-0 rounded-md border border-white/10 bg-[#0a101d] px-2.5 text-[11px] font-medium text-white outline-none transition-colors hover:border-white/25"
              value={teamFilter}
              onChange={(e) => {
                setTeamFilter(e.target.value);
                setDriverFilter("all");
              }}
            >
              <option value="all">All Constructors</option>
              {Object.values(TEAMS).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.shortName}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Driver"
              className="h-8 min-w-0 rounded-md border border-white/10 bg-[#0a101d] px-2.5 text-[11px] font-medium text-white outline-none transition-colors hover:border-white/25"
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
            >
              <option value="all">All Drivers</option>
              {availableDrivers.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setCleanOnly((v) => !v)}
              className={cn(
                "h-8 rounded-md border px-2.5 text-[11px] font-semibold transition-colors",
                cleanOnly
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-[#0a101d] text-white/65 hover:border-white/25 hover:text-white",
              )}
              title="Exclude red-flag/queue/penalty outliers outside 16–35s"
            >
              {cleanOnly ? "Clean 16–35s ON" : "Clean 16–35s"}
            </button>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setRoundFilter("all");
                  setTeamFilter("all");
                  setDriverFilter("all");
                  setCleanOnly(false);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-white/10 bg-[#0a101d] px-2.5 text-[11px] font-medium text-white/65 transition-colors hover:border-white/25 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>
        </header>

        {/* 6 KPI Summary Cards (3 x 2) */}
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {/* Fastest Transit */}
          <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="border-b border-dotted border-white/25 pb-0.5 text-[11px] font-semibold text-white/65">
                Fastest Pit Lane Transit
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#070d19] text-white/60">
                <Timer className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
              {stats.fastest ? `${stats.fastest.durationSec.toFixed(3)}s` : "—"}
            </div>
            {stats.fastest && (
              <div className="mt-2 flex items-center gap-2 text-[11px] text-white/65">
                {getDriverImage(stats.fastest.code) && (
                  <img
                    src={getDriverImage(stats.fastest.code)}
                    alt={stats.fastest.code}
                    className="h-5 w-5 rounded-full border border-white/15 object-cover object-top"
                  />
                )}
                {getTeamLogo(stats.fastest.teamId) && (
                  <img
                    src={getTeamLogo(stats.fastest.teamId)}
                    alt={stats.fastest.teamName}
                    className="h-4 w-4 object-contain"
                  />
                )}
                <span className="font-semibold text-white">{stats.fastest.driverName}</span>
                <FlagChip
                  circuitId={stats.fastest.circuitId}
                  countryCode={stats.fastest.countryCode}
                />
                <span className="font-mono text-white/45">L{stats.fastest.lap}</span>
              </div>
            )}
          </div>

          {/* Fastest Team on Avg */}
          <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="border-b border-dotted border-white/25 pb-0.5 text-[11px] font-semibold text-white/65">
                Fastest Team (Avg)
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#070d19] text-white/60">
                <Zap className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
              {fastestTeamAvg ? `${fastestTeamAvg.avg.toFixed(3)}s` : "—"}
            </div>
            {fastestTeamAvg && (
              <div className="mt-2 flex items-center gap-2 text-[11px] text-white/60">
                {getTeamLogo(fastestTeamAvg.teamId) && (
                  <img
                    src={getTeamLogo(fastestTeamAvg.teamId)}
                    alt={fastestTeamAvg.name}
                    className="h-4 w-4 object-contain"
                  />
                )}
                <span className="font-semibold" style={{ color: fastestTeamAvg.color }}>
                  {fastestTeamAvg.name}
                </span>
                <span className="font-mono text-white/45">· {fastestTeamAvg.count} stops</span>
              </div>
            )}
          </div>

          {/* Most Consistent Team */}
          <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="border-b border-dotted border-white/25 pb-0.5 text-[11px] font-semibold text-white/65">
                Most Consistent Team (σ)
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#070d19] text-white/60">
                <Activity className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
              {mostConsistentTeam ? `±${mostConsistentTeam.std.toFixed(2)}s` : "—"}
            </div>
            {mostConsistentTeam && (
              <div className="mt-2 flex items-center gap-2 text-[11px] text-white/60">
                {getTeamLogo(mostConsistentTeam.teamId) && (
                  <img
                    src={getTeamLogo(mostConsistentTeam.teamId)}
                    alt={mostConsistentTeam.name}
                    className="h-4 w-4 object-contain"
                  />
                )}
                <span className="font-semibold" style={{ color: mostConsistentTeam.color }}>
                  {mostConsistentTeam.name}
                </span>
                <span className="font-mono text-white/45">· {mostConsistentTeam.count} stops</span>
              </div>
            )}
          </div>

          {/* Average Pit Lane Time */}
          <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="border-b border-dotted border-white/25 pb-0.5 text-[11px] font-semibold text-white/65">
                Average Pit Lane Time
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#070d19] text-white/60">
                <Gauge className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
              {filteredStops.length ? `${stats.avg.toFixed(3)}s` : "—"}
            </div>
            <div className="mt-2 font-mono text-[11px] text-white/50 tabular-nums">
              Median {filteredStops.length ? `${stats.median.toFixed(3)}s` : "—"} ·{" "}
              {filteredStops.length} recorded stops
            </div>
          </div>

          {/* Cumulative Pit Lane Time */}
          <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="border-b border-dotted border-white/25 pb-0.5 text-[11px] font-semibold text-white/65">
                Cumulative Pit Lane Time
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#070d19] text-white/60">
                <Clock className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
              {filteredStops.length ? formatTotalDuration(stats.totalSec) : "—"}
            </div>
            <div className="mt-2 font-mono text-[11px] text-white/50">
              Across {filteredStops.length} measured pit transits
            </div>
          </div>

          {/* Top Compound Transition */}
          <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="border-b border-dotted border-white/25 pb-0.5 text-[11px] font-semibold text-white/65">
                Top Compound Transition
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#070d19] text-white/60">
                <Flame className="h-3.5 w-3.5" />
              </span>
            </div>
            {stats.topSwap ? (
              <>
                <div className="mt-2 flex items-center gap-2 font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
                  <TyreIndicator compound={stats.topSwap.from} size={22} />
                  <span className="text-base text-white/40">→</span>
                  <TyreIndicator compound={stats.topSwap.to} size={22} />
                  <span className="ml-1 text-xl">{stats.topSwap.count}</span>
                </div>
                <div className="mt-2 font-mono text-[11px] text-white/50 tabular-nums">
                  {((stats.topSwap.count / Math.max(1, filteredStops.length)) * 100).toFixed(1)}% of
                  filtered stops
                </div>
              </>
            ) : (
              <div className="mt-2 font-mono text-2xl font-bold text-white">—</div>
            )}
          </div>
        </section>

        {/* Primary Split: Dense Pit-Stop Table + Constructor Spread Chart */}
        <section className="grid gap-4 xl:grid-cols-12">
          {/* Left: Multi-column Sortable Table */}
          <div className="flex flex-col rounded-lg border border-white/[0.08] bg-[#0a101d] xl:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
              <div>
                <h2 className="text-[14px] font-bold text-white">
                  Pit Stop Ledger ({Math.min(tableLimit, sortedStops.length)} / {sortedStops.length}
                  )
                </h2>
                <p className="text-[11px] text-white/45">
                  Stop = stationary box · Pit lane = pin → pout
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] p-0.5 text-[10px] font-semibold">
                {([25, 50, 100] as const).map((lim) => (
                  <button
                    key={lim}
                    type="button"
                    onClick={() => setTableLimit(lim)}
                    className={cn(
                      "rounded px-2 py-1 font-mono transition-colors",
                      tableLimit === lim
                        ? "bg-white/15 text-white"
                        : "text-white/45 hover:text-white",
                    )}
                  >
                    {lim}
                  </button>
                ))}
              </div>
            </div>

            <div className="dark-scroll max-h-[420px] overflow-auto">
              <table className="w-full min-w-[460px] border-collapse text-left text-[11px]">
                <thead className="sticky top-0 z-10 border-b border-white/[0.08] bg-[#070d19] text-[10px] font-bold uppercase tracking-wider text-white/50">
                  <tr>
                    <th className="w-10 px-3 py-2.5 text-center">#</th>
                    <th className="px-2 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleSort("code")}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        Driver <SortIcon k="code" />
                      </button>
                    </th>
                    <th className="px-2 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleSort("round")}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        GP <SortIcon k="round" />
                      </button>
                    </th>
                    <th className="px-2 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleSort("lap")}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        Lap <SortIcon k="lap" />
                      </button>
                    </th>
                    <th className="px-2 py-2.5 text-center">Tyre Swap</th>
                    <th
                      className="px-2 py-2.5 text-right font-bold text-white"
                      title="Primary: stationary pit-box duration (not available in 2026 feed)"
                    >
                      Stop
                    </th>
                    <th
                      className="px-3 py-2.5 text-right text-white/55"
                      title="Secondary: elapsed pit-entry to pit-exit time (pin → pout)"
                    >
                      <button
                        type="button"
                        onClick={() => handleSort("durationSec")}
                        className="inline-flex items-center justify-end gap-1 hover:text-white"
                      >
                        Pit lane <SortIcon k="durationSec" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {sortedStops.slice(0, tableLimit).map((s, idx) => {
                    const isBest = idx === 0 && sortKey === "durationSec" && sortDir === "asc";
                    const pct = Math.min(
                      100,
                      Math.max(
                        6,
                        ((s.durationSec - barScaleBounds.min) /
                          Math.max(1, barScaleBounds.max - barScaleBounds.min)) *
                          100,
                      ),
                    );
                    const logo = getTeamLogo(s.teamId);
                    const face = getDriverImage(s.code);
                    return (
                      <tr
                        key={s.id}
                        className={cn(
                          "transition-colors",
                          isBest
                            ? "bg-amber-400/[0.12] hover:bg-amber-400/[0.16]"
                            : "hover:bg-white/[0.03]",
                        )}
                      >
                        <td
                          className={cn(
                            "px-3 py-1.5 text-center font-mono text-[11px] tabular-nums",
                            isBest ? "font-bold text-amber-300" : "text-white/45",
                          )}
                        >
                          {idx + 1}
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-5 w-0.5 shrink-0 rounded-full"
                              style={{ backgroundColor: s.teamColor }}
                            />
                            {face ? (
                              <img
                                src={face}
                                alt={s.code}
                                className="h-6 w-6 shrink-0 rounded-full border border-white/10 bg-[#070d19] object-cover object-top"
                                loading="lazy"
                              />
                            ) : (
                              <span className="h-6 w-6 shrink-0 rounded-full bg-white/10" />
                            )}
                            {logo && (
                              <img
                                src={logo}
                                alt={s.teamName}
                                className="h-4 w-4 shrink-0 object-contain"
                                loading="lazy"
                              />
                            )}
                            <div className="min-w-0 leading-tight">
                              <div className="truncate font-semibold text-white">
                                {s.driverName}{" "}
                                <span className="font-mono text-[10px] text-white/40">
                                  {s.code}
                                </span>
                              </div>
                              <div className="truncate text-[10px] text-white/40">
                                {s.teamName} · S{s.stopNumber}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center gap-1.5">
                            <FlagChip circuitId={s.circuitId} countryCode={s.countryCode} />
                            <span className="max-w-[92px] truncate text-white/75">
                              {s.shortRace}
                            </span>
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-center font-mono text-white/75 tabular-nums">
                          L{s.lap}
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center justify-center gap-1">
                            <TyreIndicator compound={s.compoundFrom} size={16} />
                            <span className="text-[10px] text-white/35">→</span>
                            <TyreIndicator compound={s.compoundTo} size={16} />
                          </div>
                        </td>
                        <td
                          className={cn(
                            "px-2 py-1.5 text-right font-mono tabular-nums",
                            s.stopSec !== null
                              ? s.stopSec <= 2.5
                                ? "font-bold text-emerald-400"
                                : s.stopSec <= 3.5
                                  ? "font-semibold text-amber-300"
                                  : "text-white/85"
                              : "text-white/35",
                          )}
                          title={
                            s.stopSec !== null
                              ? `Stationary pit-box service (OpenF1): ${s.stopSec.toFixed(3)}s`
                              : "Stationary stop duration unavailable for this stop"
                          }
                        >
                          {s.stopSec !== null ? `${s.stopSec.toFixed(2)}s` : "—"}
                        </td>
                        <td className="px-3 py-1.5">
                          <div className="flex items-center justify-end gap-2">
                            <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.06] sm:block">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: isBest ? "#fbbf24" : s.teamColor,
                                }}
                              />
                            </div>
                            <span
                              className={cn(
                                "w-14 text-right font-mono font-bold tabular-nums",
                                isBest ? "text-amber-300" : "text-white",
                              )}
                            >
                              {s.durationSec.toFixed(3)}s
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {sortedStops.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-white/45">
                        No pit stops match your selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Constructor Boxplot / Horizontal Min+Avg Chart */}
          <div className="flex flex-col rounded-lg border border-white/[0.08] bg-[#0a101d] p-4 xl:col-span-6">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-bold text-white">
                  Pit Lane Time &amp; Consistency by Constructor
                </h2>
                <p className="text-[11px] text-white/45">
                  {teamChartMode === "boxplot"
                    ? "Min–Q1–Median–Q3–Max spread (pin → pout transit time)"
                    : "Fastest single transit vs. team average (lower is faster)"}
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] p-0.5 text-[10px] font-semibold">
                <button
                  type="button"
                  onClick={() => setTeamChartMode("boxplot")}
                  className={cn(
                    "rounded px-2.5 py-1 transition-colors",
                    teamChartMode === "boxplot"
                      ? "bg-white/15 text-white"
                      : "text-white/45 hover:text-white",
                  )}
                >
                  Spread Boxplot
                </button>
                <button
                  type="button"
                  onClick={() => setTeamChartMode("bars")}
                  className={cn(
                    "rounded px-2.5 py-1 transition-colors",
                    teamChartMode === "bars"
                      ? "bg-white/15 text-white"
                      : "text-white/45 hover:text-white",
                  )}
                >
                  Avg vs Fastest
                </button>
              </div>
            </div>

            {teamChartMode === "boxplot" ? (
              <ConstructorBoxplotSvg data={teamStats} />
            ) : (
              <div className="h-[390px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={teamStats}
                    layout="vertical"
                    margin={{ top: 6, right: 20, left: 6, bottom: 6 }}
                  >
                    <CartesianGrid stroke="rgba(255,255,255,0.06)" horizontal={false} />
                    <XAxis
                      type="number"
                      unit="s"
                      domain={[0, "dataMax + 2"]}
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={88}
                      tick={{ fill: "#e2e8f0", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#070d19",
                        border: "1px solid rgba(255,255,255,0.14)",
                        borderRadius: 8,
                        fontSize: 11,
                      }}
                      formatter={(val, name) => [`${Number(val).toFixed(3)}s`, name]}
                    />
                    <Bar
                      dataKey="min"
                      name="Fastest"
                      fill="#34d399"
                      radius={[0, 3, 3, 0]}
                      barSize={8}
                    />
                    <Bar dataKey="avg" name="Average" radius={[0, 3, 3, 0]} barSize={10}>
                      {teamStats.map((t) => (
                        <Cell key={t.teamId} fill={t.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        {/* Secondary Charts: By Grand Prix (Flags!) + Lap Distribution Histogram */}
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-bold text-white">Pit Lane Time by Grand Prix</h2>
                <p className="text-[11px] text-white/45">
                  Bars = average transit · cyan line = fastest recorded stop · click bar to filter
                </p>
              </div>
            </div>
            <div className="dark-scroll overflow-x-auto">
              <div className="h-[290px] min-w-[680px] sm:h-[310px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={byRoundData}
                    margin={{ top: 10, right: 12, left: 0, bottom: 26 }}
                    onClick={(state) => {
                      const label = state?.activeLabel;
                      if (!label || typeof label !== "string") return;
                      const rNum = Number(label.replace("R", ""));
                      if (Number.isFinite(rNum)) {
                        setRoundFilter((cur) => (cur === String(rNum) ? "all" : String(rNum)));
                      }
                    }}
                  >
                    <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                    <XAxis
                      dataKey="key"
                      interval={0}
                      axisLine={false}
                      tickLine={false}
                      height={36}
                      tick={(props) => <FlagXAxisTick {...props} flagLookup={flagLookup} />}
                    />
                    <YAxis
                      unit="s"
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={38}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#070d19",
                        border: "1px solid rgba(255,255,255,0.14)",
                        borderRadius: 8,
                        fontSize: 11,
                      }}
                      labelFormatter={(lbl) => {
                        const row = byRoundData.find((r) => r.key === lbl);
                        return row
                          ? `R${row.round} · ${row.race} (${row.stops} stops)`
                          : String(lbl);
                      }}
                      formatter={(v, name) => [
                        v !== null && v !== undefined ? `${Number(v).toFixed(3)}s` : "—",
                        name,
                      ]}
                    />
                    {stats.avg > 0 && (
                      <ReferenceLine
                        y={stats.avg}
                        stroke="rgba(255,255,255,0.28)"
                        strokeDasharray="4 4"
                      />
                    )}
                    <Bar
                      dataKey="avg"
                      name="Avg Transit"
                      radius={[3, 3, 0, 0]}
                      className="cursor-pointer"
                    >
                      {byRoundData.map((r) => (
                        <Cell
                          key={r.key}
                          fill={
                            r.selected ? "#e10600" : roundFilter === "all" ? "#3b82f6" : "#1e293b"
                          }
                        />
                      ))}
                    </Bar>
                    <Line
                      type="monotone"
                      dataKey="min"
                      name="Fastest Transit"
                      stroke="#38bdf8"
                      strokeWidth={2}
                      dot={{ r: 2.5, fill: "#38bdf8" }}
                      connectNulls
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-bold text-white">Pit-Stop Lap Distribution</h2>
                <p className="text-[11px] text-white/45">
                  When teams pit during the race, stacked by outgoing tyre compound fitted
                </p>
              </div>
              {peakBin && (
                <span className="rounded border border-white/10 bg-[#070d19] px-2 py-0.5 font-mono text-[10px] text-sky-300 tabular-nums">
                  Peak: {peakBin.label} ({peakBin.count})
                </span>
              )}
            </div>
            <div className="dark-scroll overflow-x-auto">
              <div className="h-[290px] min-w-[460px] sm:h-[310px] sm:min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={lapHistogram}
                    margin={{ top: 10, right: 12, left: 0, bottom: 12 }}
                  >
                    <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "#94a3b8", fontSize: 9 }}
                      axisLine={false}
                      tickLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={30}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#070d19",
                        border: "1px solid rgba(255,255,255,0.14)",
                        borderRadius: 8,
                        fontSize: 11,
                      }}
                    />
                    <Bar dataKey="hard" stackId="c" name="→ Hard" fill="#e6e6e6" />
                    <Bar dataKey="med" stackId="c" name="→ Medium" fill="#ffd60a" />
                    <Bar dataKey="soft" stackId="c" name="→ Soft" fill="#ff2d3b" />
                    <Bar
                      dataKey="wet"
                      stackId="c"
                      name="→ Inter/Wet"
                      fill="#3fd64b"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </section>

        {/* Data Integrity Footnote */}
        <footer className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#070d19] px-4 py-2.5 text-[11px] text-white/50">
          <span>
            <strong className="text-white/75">Stop</strong> = stationary box duration (
            <span className="font-mono text-white/65">—</span>: absent in 2026 season feed).{" "}
            <strong className="text-white/75">Pit lane</strong> = elapsed entry-to-exit (
            <code className="font-mono text-white/70">pin → pout</code>).
          </span>
          <span className="font-mono text-[10px] text-white/40">
            {ALL_STOPS.length} pit transits · {SEASON.roundsCount} rounds
          </span>
        </footer>
      </div>
    </div>
  );
}

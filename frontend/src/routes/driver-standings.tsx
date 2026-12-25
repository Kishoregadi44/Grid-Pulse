import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  BarChart3,
  Calendar,
  Download,
  Flag,
  Layers,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { useAppState } from "@/lib/app-state";
import { getCountryFlag, getDriverImage, getTeamLogo } from "@/lib/assets";
import { TEAMS, resolveDriverSafe, type CircuitId, type DriverCode, type TeamId } from "@/lib/data";
import { getSeasonsSnapshot, serializeAnalyticsCsv } from "@/lib/data/analytics";
import { fetchPredictions2026, getPredictions2026Data } from "@/lib/data/predictions";
import { fetch2026Overview, getSeason2026Data, type Round2026Summary } from "@/lib/data/season2026";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/driver-standings")({
  head: () => ({
    meta: [
      { title: "Driver Standings — Grid Pulse" },
      {
        name: "description",
        content:
          "2026 Formula 1 Drivers' Championship standings, points and rank evolution, season statistics, and round-by-round points distribution.",
      },
    ],
  }),
  component: DriverStandingsPage,
});

type StatMetricKey = "wins" | "podiums" | "poles" | "pointsFinishes" | "fastestLaps" | "dnfs";
type DistributionMode = "overall" | "byRace";
type StandingsTab = "standings" | "model";
type RankScope = "top13" | "all";

interface EnrichedDriverStanding {
  position: number;
  prevPosition: number | null;
  posChange: number;
  code: DriverCode;
  fullName: string;
  lastName: string;
  number: number;
  countryCode: string;
  teamId: TeamId;
  teamName: string;
  teamColor: string;
  points: number;
  deficit: number;
  racePoints: number;
  sprintPoints: number;
  wins: number;
  podiums: number;
  poles: number;
  pointsFinishes: number;
  fastestLaps: number;
  dnfs: number;
  predictedPoints: number;
  modelDelta: number;
  dashed: boolean;
}

interface DriverRaceSegment {
  code: DriverCode;
  name: string;
  teamId: TeamId;
  teamColor: string;
  points: number;
  pct: number;
}

interface RaceDistributionRow {
  round: number;
  name: string;
  shortName: string;
  circuitId: CircuitId;
  hasSprint: boolean;
  totalPoints: number;
  segments: DriverRaceSegment[];
}

interface FlagTickProps {
  x?: number | string;
  y?: number | string;
  payload?: { value?: string | number };
  roundByKey: Map<string, Round2026Summary>;
}

interface RightLabelItem {
  code: DriverCode;
  label: string;
  color: string;
  rawY: number;
  y: number;
  points: number;
}

const STAT_METRICS: Array<{ key: StatMetricKey; label: string; color: string }> = [
  { key: "wins", label: "Wins", color: "#eab308" },
  { key: "podiums", label: "Podiums", color: "#00d5ff" },
  { key: "poles", label: "Poles", color: "#a855f7" },
  { key: "pointsFinishes", label: "Pts Finishes", color: "#22c55e" },
  { key: "fastestLaps", label: "Fastest Laps", color: "#38bdf8" },
  { key: "dnfs", label: "DNFs", color: "#e10600" },
];

const SHORT_GP_LABELS: Partial<Record<CircuitId, string>> = {
  albert_park: "AUS",
  shanghai: "CHN",
  suzuka: "JPN",
  bahrain: "BHR",
  jeddah: "KSA",
  miami: "MIA",
  villeneuve: "CAN",
  monaco: "MON",
  catalunya: "BAR",
  red_bull_ring: "AUT",
  silverstone: "GBR",
  spa: "BEL",
  hungaroring: "HUN",
  zandvoort: "NED",
  monza: "ITA",
  madrid: "MAD",
  baku: "AZE",
  marina_bay: "SGP",
  americas: "USA",
  rodriguez: "MEX",
  interlagos: "BRA",
  vegas: "LVG",
  lusail: "QAT",
  yas_marina: "UAE",
};

function getShortGp(circuitId: CircuitId): string {
  return SHORT_GP_LABELS[circuitId] ?? circuitId.slice(0, 3).toUpperCase();
}

function getContrastText(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#060a14";
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.36 ? "#060a14" : "#ffffff";
}

function resolveCollisionY(
  items: Array<{ code: DriverCode; label: string; color: string; rawY: number; points: number }>,
  minGap: number,
  minY: number,
  maxY: number,
): RightLabelItem[] {
  const sorted = [...items].sort((a, b) => a.rawY - b.rawY);
  const placed: RightLabelItem[] = sorted.map((it) => ({ ...it, y: it.rawY }));
  for (let i = 1; i < placed.length; i += 1) {
    if (placed[i].y - placed[i - 1].y < minGap) {
      placed[i].y = placed[i - 1].y + minGap;
    }
  }
  const lastIdx = placed.length - 1;
  if (lastIdx >= 0 && placed[lastIdx].y > maxY) {
    placed[lastIdx].y = maxY;
    for (let i = lastIdx - 1; i >= 0; i -= 1) {
      if (placed[i + 1].y - placed[i].y < minGap) {
        placed[i].y = placed[i + 1].y - minGap;
      }
    }
  }
  if (placed.length > 0 && placed[0].y < minY) {
    placed[0].y = minY;
    for (let i = 1; i < placed.length; i += 1) {
      if (placed[i].y - placed[i - 1].y < minGap) {
        placed[i].y = placed[i - 1].y + minGap;
      }
    }
  }
  return placed;
}

function FlagAxisTick({ x = 0, y = 0, payload, roundByKey }: FlagTickProps) {
  const key = String(payload?.value ?? "");
  const round = roundByKey.get(key);
  const cx = Number(x);
  const cy = Number(y);
  if (!round) return null;
  const flagUrl = getCountryFlag(round.circuitId);
  const title = `R${round.round} · ${round.name}`;

  if (flagUrl) {
    return (
      <g transform={`translate(${cx}, ${cy + 6})`}>
        <title>{title}</title>
        <rect
          x={-10}
          y={0}
          width={20}
          height={13}
          rx={2}
          fill="#070d19"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth={0.75}
        />
        <image
          href={flagUrl}
          x={-9.5}
          y={0.5}
          width={19}
          height={12}
          preserveAspectRatio="xMidYMid slice"
        />
      </g>
    );
  }

  return (
    <g transform={`translate(${cx}, ${cy + 14})`}>
      <title>{title}</title>
      <text
        x={0}
        y={0}
        textAnchor="middle"
        fill="rgba(255,255,255,0.55)"
        fontSize={8.5}
        fontFamily="JetBrains Mono, monospace"
      >
        {getShortGp(round.circuitId)}
      </text>
    </g>
  );
}

interface CustomTooltipPayloadItem {
  dataKey?: string | number;
  value?: number | string | null;
  color?: string;
}

interface EvolutionTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: CustomTooltipPayloadItem[];
  roundByKey: Map<string, Round2026Summary>;
  driverByCode: Map<string, EnrichedDriverStanding>;
  hoveredDriver: DriverCode | null;
  mode: "points" | "rank";
}

function EvolutionTooltip({
  active,
  label,
  payload,
  roundByKey,
  driverByCode,
  hoveredDriver,
  mode,
}: EvolutionTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const round = roundByKey.get(String(label ?? ""));
  const flagUrl = round ? getCountryFlag(round.circuitId) : undefined;

  const entries = payload
    .filter((item) => item.value !== null && item.value !== undefined)
    .map((item) => {
      const code = String(item.dataKey ?? "");
      const drv = driverByCode.get(code);
      return {
        code,
        value: Number(item.value),
        color: drv?.teamColor ?? item.color ?? "#94a3b8",
        lastName: drv?.lastName ?? code,
        teamId: drv?.teamId,
      };
    })
    .sort((a, b) => (mode === "points" ? b.value - a.value : a.value - b.value));

  const visible = hoveredDriver
    ? [
        ...entries.filter((e) => e.code === hoveredDriver),
        ...entries.filter((e) => e.code !== hoveredDriver).slice(0, 5),
      ]
    : entries.slice(0, 8);

  return (
    <div className="min-w-[196px] rounded-lg border border-white/[0.14] bg-[#070d19]/92 p-2.5 text-[#f8fafc] shadow-[0_12px_28px_rgba(0,0,0,0.45)] backdrop-blur-md">
      <div className="mb-2 flex items-center gap-2 border-b border-white/[0.08] pb-1.5">
        {flagUrl && (
          <img
            src={flagUrl}
            alt={round?.name ?? ""}
            className="h-3 w-4.5 rounded-[2px] border border-white/15 object-cover"
          />
        )}
        <div className="min-w-0">
          <div className="truncate text-[11px] font-semibold text-white">
            {round ? round.name : String(label)}
          </div>
          {round && (
            <div className="mono text-[9px] text-white/45">
              R{round.round} · {round.dateRange}
              {round.hasSprint ? " · Sprint" : ""}
            </div>
          )}
        </div>
      </div>
      <div className="space-y-1">
        {visible.map((e) => {
          const isFocused = hoveredDriver === e.code;
          const logo = e.teamId ? getTeamLogo(e.teamId) : undefined;
          return (
            <div
              key={e.code}
              className={cn(
                "flex items-center justify-between gap-3 rounded px-1 py-0.5 text-[11px]",
                isFocused && "bg-white/[0.07]",
              )}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: e.color }}
                />
                {logo && (
                  <img
                    src={logo}
                    alt=""
                    className="h-3.5 w-3.5 shrink-0 rounded-[2px] object-contain"
                  />
                )}
                <span
                  className={cn("mono text-[10px]", isFocused ? "text-white" : "text-white/75")}
                >
                  {e.code}
                </span>
                <span className="truncate text-[10px] text-white/50">{e.lastName}</span>
              </div>
              <span className="mono text-[11px] font-semibold text-white">
                {mode === "points" ? `${e.value}` : `P${e.value}`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DriverStandingsPage() {
  const { chartGrid, animationsEnabled, setSelectedDriver } = useAppState();

  const [hoveredDriver, setHoveredDriver] = useState<DriverCode | null>(null);
  const [hoveredDistDriver, setHoveredDistDriver] = useState<DriverCode | null>(null);
  const [hoveredRaceSeg, setHoveredRaceSeg] = useState<{
    round: number;
    code: DriverCode;
    teamId: TeamId;
    circuitId: CircuitId;
    points: number;
    pct: number;
    name: string;
    teamColor: string;
    gpName: string;
  } | null>(null);
  const [showPrevChamp, setShowPrevChamp] = useState(true);
  const [standingsTab, setStandingsTab] = useState<StandingsTab>("standings");
  const [rankScope, setRankScope] = useState<RankScope>("top13");
  const [statMetric, setStatMetric] = useState<StatMetricKey>("wins");
  const [distMode, setDistMode] = useState<DistributionMode>("overall");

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
  const predictions = predictionsQuery.data;
  const rounds = season.rounds;

  const prevSeasonChamp = useMemo(() => {
    const y2025 = getSeasonsSnapshot({ year: 2025 }).seasons[0];
    return y2025?.driverChampion ?? null;
  }, []);

  const predByCode = useMemo(
    () => new Map(predictions.driverSeasonPredictions.map((p) => [p.code, p])),
    [predictions.driverSeasonPredictions],
  );

  const prevRoundRankMap = useMemo(() => {
    const map = new Map<string, number>();
    if (rounds.length < 2) return map;
    const prev = rounds[rounds.length - 2];
    for (const s of prev.driverStandingsAfterRound) {
      map.set(s.code, s.position);
    }
    return map;
  }, [rounds]);

  const standingsRows: EnrichedDriverStanding[] = useMemo(() => {
    const leaderPts = season.driverStandings[0]?.points ?? 0;
    const seenTeamColor = new Set<string>();
    return season.driverStandings.map((row) => {
      const drv = resolveDriverSafe(row.code);
      const team = TEAMS[drv.teamId];
      const analytics = season.driverAnalytics[row.code];
      const pred = predByCode.get(row.code);
      const predictedPoints = pred?.expectedPoints ?? row.points;
      const prevPosition = prevRoundRankMap.get(row.code) ?? null;
      const posChange = prevPosition !== null ? prevPosition - row.position : 0;
      const dashed = seenTeamColor.has(team.color);
      seenTeamColor.add(team.color);
      return {
        position: row.position,
        prevPosition,
        posChange,
        code: row.code,
        fullName: drv.fullName,
        lastName: drv.lastName,
        number: drv.number,
        countryCode: drv.countryCode,
        teamId: drv.teamId,
        teamName: team.shortName,
        teamColor: team.color,
        points: row.points,
        deficit: Math.round((leaderPts - row.points) * 10) / 10,
        racePoints: row.racePoints,
        sprintPoints: row.sprintPoints,
        wins: row.wins,
        podiums: row.podiums,
        poles: analytics?.poles ?? 0,
        pointsFinishes: analytics?.pointsFinishes ?? 0,
        fastestLaps: analytics?.fastestLaps ?? 0,
        dnfs: analytics?.dnfs ?? 0,
        predictedPoints,
        modelDelta: Math.round((row.points - predictedPoints) * 10) / 10,
        dashed,
      };
    });
  }, [season.driverStandings, season.driverAnalytics, predByCode, prevRoundRankMap]);

  const driverByCode = useMemo(
    () => new Map(standingsRows.map((r) => [r.code as string, r])),
    [standingsRows],
  );

  const roundByKey = useMemo(() => new Map(rounds.map((r) => [`R${r.round}`, r])), [rounds]);

  const leader = standingsRows[0];
  const leaderPortrait = leader ? getDriverImage(leader.code) : undefined;
  const leaderLogo = leader ? getTeamLogo(leader.teamId) : undefined;

  const clinchRound = useMemo(() => {
    for (let i = 0; i < rounds.length; i += 1) {
      const ds = rounds[i].driverStandingsAfterRound;
      if (ds.length < 2) continue;
      const gap = ds[0].points - ds[1].points;
      const maxRemaining = rounds
        .slice(i + 1)
        .reduce((acc, r) => acc + 25 + (r.hasSprint ? 8 : 0), 0);
      if (gap > maxRemaining) {
        return {
          roundKey: `R${rounds[i].round}`,
          round: rounds[i].round,
          name: rounds[i].name,
          code: ds[0].code,
          points: ds[0].points,
        };
      }
    }
    return null;
  }, [rounds]);

  const pointsEvolutionData = useMemo(() => {
    return rounds.map((r) => {
      const row: Record<string, string | number | null> = { roundKey: `R${r.round}` };
      const snapMap = new Map(r.driverStandingsAfterRound.map((s) => [s.code, s.points]));
      for (const drv of standingsRows) {
        const val = snapMap.get(drv.code);
        row[drv.code] = val !== undefined ? val : null;
      }
      return row;
    });
  }, [rounds, standingsRows]);

  const pointsMaxY = useMemo(() => {
    const seasonMax = leader?.points ?? 0;
    const prevMax = showPrevChamp && prevSeasonChamp ? prevSeasonChamp.points : 0;
    const raw = Math.max(seasonMax, prevMax, 50);
    return Math.ceil((raw * 1.08) / 50) * 50;
  }, [leader, showPrevChamp, prevSeasonChamp]);

  const rankDrivers = useMemo(
    () => (rankScope === "top13" ? standingsRows.slice(0, 13) : standingsRows),
    [standingsRows, rankScope],
  );

  const rankEvolutionData = useMemo(() => {
    return rounds.map((r) => {
      const row: Record<string, string | number | null> = { roundKey: `R${r.round}` };
      const snapMap = new Map(r.driverStandingsAfterRound.map((s) => [s.code, s.position]));
      for (const drv of rankDrivers) {
        const pos = snapMap.get(drv.code);
        row[drv.code] = pos !== undefined ? pos : null;
      }
      return row;
    });
  }, [rounds, rankDrivers]);

  const maxRankDomain = rankScope === "top13" ? 13 : standingsRows.length;
  const rankChartHeight = rankScope === "top13" ? 316 : 460;

  // Endpoint labels aligned on the right edge of the Points Evolution chart
  const pointsRightLabels = useMemo(() => {
    const chartH = 300;
    const padTop = 14;
    const xAxisH = 26;
    const padBottom = 6 + xAxisH;
    const plotH = chartH - padTop - padBottom;
    const toY = (pts: number) => padTop + plotH * (1 - pts / Math.max(pointsMaxY, 1));
    const topItems = standingsRows
      .filter((r) => r.points >= 20)
      .map((r) => ({
        code: r.code,
        label: r.code,
        color: r.teamColor,
        rawY: toY(r.points),
        points: r.points,
      }));
    return resolveCollisionY(topItems, 12.5, padTop + 4, padTop + plotH - 2);
  }, [standingsRows, pointsMaxY]);

  // Season Stats metric ranking
  const activeMetricMeta = STAT_METRICS.find((m) => m.key === statMetric) ?? STAT_METRICS[0];
  const statRanking = useMemo(() => {
    return [...standingsRows]
      .sort((a, b) => b[statMetric] - a[statMetric] || a.position - b.position)
      .filter((r) => r[statMetric] > 0)
      .slice(0, 12);
  }, [standingsRows, statMetric]);
  const statMaxVal = Math.max(1, statRanking[0]?.[statMetric] ?? 1);

  // Points Distribution: Overall & By Race
  const totalSeasonDriverPts = useMemo(
    () => standingsRows.reduce((sum, r) => sum + r.points, 0),
    [standingsRows],
  );

  const overallDistRows = useMemo(() => {
    return standingsRows
      .filter((r) => r.points > 0)
      .map((r) => ({
        ...r,
        pct: totalSeasonDriverPts > 0 ? (r.points / totalSeasonDriverPts) * 100 : 0,
      }));
  }, [standingsRows, totalSeasonDriverPts]);

  const byRaceDistRows: RaceDistributionRow[] = useMemo(() => {
    return rounds.map((r, idx) => {
      const prevMap =
        idx > 0
          ? new Map(rounds[idx - 1].driverStandingsAfterRound.map((s) => [s.code, s.points]))
          : new Map<string, number>();

      const deltas: Array<{ code: DriverCode; points: number }> = [];
      for (const snap of r.driverStandingsAfterRound) {
        const delta = Math.round((snap.points - (prevMap.get(snap.code) ?? 0)) * 10) / 10;
        if (delta > 0) {
          deltas.push({ code: snap.code, points: delta });
        }
      }
      deltas.sort((a, b) => b.points - a.points);
      const totalPoints = Math.round(deltas.reduce((sum, d) => sum + d.points, 0) * 10) / 10;
      const segments: DriverRaceSegment[] = deltas.map((d) => {
        const meta = driverByCode.get(d.code);
        return {
          code: d.code,
          name: meta?.lastName ?? d.code,
          teamId: meta?.teamId ?? "mer",
          teamColor: meta?.teamColor ?? "#94a3b8",
          points: d.points,
          pct: totalPoints > 0 ? (d.points / totalPoints) * 100 : 0,
        };
      });

      return {
        round: r.round,
        name: r.name,
        shortName: getShortGp(r.circuitId),
        circuitId: r.circuitId,
        hasSprint: r.hasSprint,
        totalPoints,
        segments,
      };
    });
  }, [rounds, driverByCode]);

  const maxRoundPts = useMemo(
    () => Math.max(1, ...byRaceDistRows.map((r) => r.totalPoints)),
    [byRaceDistRows],
  );

  const handleExportCsv = () => {
    const csv = serializeAnalyticsCsv(
      standingsRows.map((r) => ({
        position: r.position,
        code: r.code,
        driver: r.fullName,
        team: r.teamName,
        points: r.points,
        deficit: r.deficit,
        posChange: r.posChange,
        racePoints: r.racePoints,
        sprintPoints: r.sprintPoints,
        wins: r.wins,
        podiums: r.podiums,
        poles: r.poles,
        fastestLaps: r.fastestLaps,
        dnfs: r.dnfs,
        predictedFinalPoints: r.predictedPoints,
      })),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "f1-2026-driver-standings.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Exported 2026 Driver Standings CSV");
  };

  const focusedDriver = hoveredDriver ? driverByCode.get(hoveredDriver) : null;
  const focusedDistDriver = hoveredDistDriver ? driverByCode.get(hoveredDistDriver) : null;

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1800px] space-y-4 p-3 sm:p-4 md:p-5">
        {/* Compact Header Meta Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Trophy className="h-4.5 w-4.5 shrink-0 text-[#e10600]" aria-hidden="true" />
            <h1 className="truncate text-lg font-bold tracking-tight text-white md:text-xl">
              Driver Standings
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#0a101d] px-2.5 py-1.5 text-[11px] font-medium text-white/60">
              <Calendar className="h-3 w-3 text-white/45" aria-hidden="true" />
              Season <span className="mono font-bold text-white">2026</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#0a101d] px-2.5 py-1.5 text-[11px] font-medium text-white/60">
              <Users className="h-3 w-3 text-white/45" aria-hidden="true" />
              Drivers <span className="mono font-bold text-white">{standingsRows.length}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#0a101d] px-2.5 py-1.5 text-[11px] font-medium text-white/60">
              <Flag className="h-3 w-3 text-white/45" aria-hidden="true" />
              Rounds <span className="mono font-bold text-white">{rounds.length}</span>
            </span>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#0a101d] px-3 py-1.5 text-[11px] font-semibold text-white/85 transition-colors hover:border-[#e10600]/60 hover:bg-[#e10600]/10 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              CSV
            </button>
          </div>
        </header>

        {/* Reference 2-Column Main Grid */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
          {/* LEFT COLUMN: Champion Card + Standings Table */}
          <div className="flex flex-col gap-4">
            {/* Champion Card */}
            {leader && (
              <div
                className="relative overflow-hidden rounded-xl border bg-[#0a101d] p-5"
                style={{
                  borderColor: `${leader.teamColor}40`,
                  background: `linear-gradient(135deg, ${leader.teamColor}2e 0%, ${leader.teamColor}0d 48%, #0a101d 100%)`,
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white/75">
                      {leaderLogo && (
                        <img
                          src={leaderLogo}
                          alt={leader.teamName}
                          className="h-4 w-4 rounded-[3px] object-contain"
                        />
                      )}
                      <span>{clinchRound ? "World Drivers' Champion" : "Championship Leader"}</span>
                    </div>
                    <h2
                      className="mt-2 truncate text-3xl font-extrabold tracking-tight"
                      style={{ color: leader.teamColor }}
                    >
                      {leader.lastName}
                    </h2>
                    <div className="mono mt-0.5 text-sm font-medium text-white/80">
                      {leader.points} points
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-white/60">
                      <span className="mono text-[#22c55e]">
                        +{standingsRows[1]?.deficit ?? 0} gap
                      </span>
                      <span className="mono">{leader.wins} W</span>
                      <span className="mono">{leader.podiums} POD</span>
                      <span className="mono text-[#00d5ff]">
                        Exp {leader.predictedPoints.toFixed(0)}
                      </span>
                    </div>
                  </div>

                  {leaderPortrait && (
                    <div className="relative -mb-5 -mr-2 h-32 w-28 shrink-0">
                      <img
                        src={leaderPortrait}
                        alt={leader.fullName}
                        className="h-full w-full object-cover object-top"
                      />
                      <div
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-8"
                        style={{
                          background: "linear-gradient(to top, rgba(10,16,29,0.85), transparent)",
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Compact Standings Table Card */}
            <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-white/[0.08] bg-[#0a101d]">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3">
                <h2 className="text-[15px] font-bold tracking-tight text-white">
                  2026 F1 Driver Standings
                </h2>
                <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setStandingsTab("standings")}
                    className={cn(
                      "rounded px-2 py-0.5 transition-colors",
                      standingsTab === "standings"
                        ? "bg-white/[0.12] text-white"
                        : "text-white/50 hover:text-white/80",
                    )}
                  >
                    PTS
                  </button>
                  <button
                    type="button"
                    onClick={() => setStandingsTab("model")}
                    className={cn(
                      "rounded px-2 py-0.5 transition-colors",
                      standingsTab === "model"
                        ? "bg-[#00d5ff]/20 text-[#00d5ff]"
                        : "text-white/50 hover:text-white/80",
                    )}
                  >
                    Model
                  </button>
                </div>
              </div>

              <div className="dark-scroll max-h-[596px] overflow-auto px-2 py-1.5">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 z-10 bg-[#0a101d] text-[10px] font-semibold uppercase tracking-[0.06em] text-white/45">
                    <tr>
                      <th className="w-9 px-2 py-2 text-center">POS.</th>
                      <th className="px-2 py-2">DRIVER</th>
                      {standingsTab === "standings" ? (
                        <>
                          <th className="px-2 py-2 text-right">POINTS</th>
                          <th className="w-12 px-1 py-2 text-right">GAP</th>
                          <th className="w-12 px-2 py-2 text-right">EVO.</th>
                        </>
                      ) : (
                        <>
                          <th className="px-2 py-2 text-right">PTS</th>
                          <th className="px-2 py-2 text-right text-[#00d5ff]">EXP</th>
                          <th className="px-2 py-2 text-right">DELTA</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {standingsRows.map((row) => {
                      const logo = getTeamLogo(row.teamId);
                      const isHovered = hoveredDriver === row.code;
                      const isDimmed = hoveredDriver !== null && !isHovered;
                      return (
                        <tr
                          key={row.code}
                          onMouseEnter={() => setHoveredDriver(row.code)}
                          onMouseLeave={() => setHoveredDriver(null)}
                          className={cn(
                            "transition-colors",
                            isHovered ? "bg-white/[0.07]" : "hover:bg-[#070d19]",
                            isDimmed && "opacity-55",
                          )}
                        >
                          <td className="mono px-2 py-2.5 text-center text-xs font-bold text-white/85">
                            {row.position}
                          </td>
                          <td className="px-2 py-2.5">
                            <Link
                              to="/driver-stats"
                              search={{ driver: row.code }}
                              onClick={() => setSelectedDriver(row.code)}
                              className="flex items-center gap-2.5"
                            >
                              <span
                                className="h-5 w-0.5 shrink-0 rounded-full"
                                style={{ backgroundColor: row.teamColor }}
                              />
                              {logo ? (
                                <img
                                  src={logo}
                                  alt={row.teamName}
                                  className="h-5 w-5 shrink-0 rounded-[3px] object-contain"
                                />
                              ) : (
                                <span
                                  className="h-4 w-4 shrink-0 rounded-full"
                                  style={{ backgroundColor: row.teamColor }}
                                />
                              )}
                              <div className="min-w-0 leading-tight">
                                <div className="truncate text-[13px] font-semibold text-white">
                                  {row.lastName}
                                </div>
                              </div>
                            </Link>
                          </td>

                          {standingsTab === "standings" ? (
                            <>
                              <td className="mono px-2 py-2.5 text-right text-[13px] font-bold text-white">
                                {row.points}
                              </td>
                              <td className="mono px-1 py-2.5 text-right text-[11px] text-white/40">
                                {row.deficit === 0 ? "" : `-${row.deficit}`}
                              </td>
                              <td className="mono px-2 py-2.5 text-right text-[11px] font-semibold">
                                {row.posChange > 0 ? (
                                  <span className="text-[#22c55e]">▲ {row.posChange}</span>
                                ) : row.posChange < 0 ? (
                                  <span className="text-[#ef4444]">
                                    ▼ {Math.abs(row.posChange)}
                                  </span>
                                ) : (
                                  <span className="text-white/30">—</span>
                                )}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="mono px-2 py-2.5 text-right text-xs font-semibold text-white/85">
                                {row.points}
                              </td>
                              <td className="mono px-2 py-2.5 text-right text-xs font-semibold text-[#00d5ff]">
                                {row.predictedPoints.toFixed(1)}
                              </td>
                              <td
                                className={cn(
                                  "mono px-2 py-2.5 text-right text-[11px] font-semibold",
                                  row.modelDelta >= 0 ? "text-[#22c55e]" : "text-[#ef4444]",
                                )}
                              >
                                {row.modelDelta >= 0
                                  ? `+${row.modelDelta.toFixed(1)}`
                                  : row.modelDelta.toFixed(1)}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {standingsTab === "model" && (
                <div className="border-t border-white/[0.06] px-4 py-2 text-[10px] text-white/45">
                  Prior: {predictions.trainingYears} (
                  {predictions.trainingRacesCount.toLocaleString()} races)
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Points Evolution + Ranking Evolution */}
          <div className="flex min-w-0 flex-col gap-4">
            {/* Driver Points Evolution */}
            <div className="min-w-0 rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 md:p-5">
              <div className="mb-3 flex h-7 items-center justify-between gap-2 overflow-hidden">
                <div className="flex min-w-0 items-center gap-2.5">
                  <TrendingUp className="h-4 w-4 shrink-0 text-[#e10600]" aria-hidden="true" />
                  <h2 className="shrink-0 text-[17px] font-bold tracking-tight text-white">
                    Driver Points Evolution
                  </h2>
                  <span
                    className={cn(
                      "mono hidden h-5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[10px] font-bold sm:inline-flex",
                      focusedDriver ? "opacity-100" : "invisible opacity-0",
                    )}
                    style={{
                      borderColor: focusedDriver ? `${focusedDriver.teamColor}66` : "transparent",
                      backgroundColor: focusedDriver
                        ? `${focusedDriver.teamColor}1a`
                        : "transparent",
                      color: "#ffffff",
                    }}
                  >
                    {focusedDriver &&
                      (() => {
                        const logo = getTeamLogo(focusedDriver.teamId);
                        return logo ? (
                          <img src={logo} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
                        ) : null;
                      })()}
                    {focusedDriver
                      ? `${focusedDriver.lastName} · ${focusedDriver.points} pts`
                      : "—"}
                  </span>
                </div>

                {prevSeasonChamp && (
                  <button
                    type="button"
                    onClick={() => setShowPrevChamp((v) => !v)}
                    className="inline-flex items-center gap-2 text-[11px] font-medium text-white/60 transition-colors hover:text-white"
                    aria-pressed={showPrevChamp}
                  >
                    <span>Previous season champion</span>
                    <span
                      className={cn(
                        "relative inline-flex h-4.5 w-8 items-center rounded-full border transition-colors",
                        showPrevChamp
                          ? "border-[#e10600]/60 bg-[#e10600]/80"
                          : "border-white/15 bg-[#070d19]",
                      )}
                    >
                      <span
                        className={cn(
                          "inline-block h-3 w-3 rounded-full bg-white transition-transform",
                          showPrevChamp ? "translate-x-4" : "translate-x-0.5",
                        )}
                      />
                    </span>
                  </button>
                )}
              </div>

              <div className="dark-scroll w-full overflow-x-auto pb-1">
                <div className="relative h-[300px] min-w-[620px] lg:min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <LineChart
                      data={pointsEvolutionData}
                      margin={{ top: 14, right: 44, left: 0, bottom: 6 }}
                      onMouseLeave={() => setHoveredDriver(null)}
                    >
                      {chartGrid && (
                        <CartesianGrid
                          vertical={false}
                          stroke="rgba(255,255,255,0.06)"
                          strokeDasharray="0"
                        />
                      )}
                      <XAxis
                        dataKey="roundKey"
                        height={26}
                        axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                        tickLine={false}
                        interval={0}
                        tick={<FlagAxisTick roundByKey={roundByKey} />}
                      />
                      <YAxis
                        domain={[0, pointsMaxY]}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10 }}
                        width={36}
                      />
                      {showPrevChamp && prevSeasonChamp && (
                        <ReferenceLine
                          y={prevSeasonChamp.points}
                          stroke="rgba(255,255,255,0.28)"
                          strokeDasharray="4 4"
                          label={{
                            value: `2025 Drivers' Champion (${prevSeasonChamp.points} pts)`,
                            position: "insideTopLeft",
                            fill: "rgba(255,255,255,0.48)",
                            fontSize: 10,
                          }}
                        />
                      )}
                      <Tooltip
                        cursor={{ stroke: "rgba(255,255,255,0.16)", strokeWidth: 1 }}
                        content={
                          <EvolutionTooltip
                            roundByKey={roundByKey}
                            driverByCode={driverByCode}
                            hoveredDriver={hoveredDriver}
                            mode="points"
                          />
                        }
                      />
                      {standingsRows.map((drv) => {
                        const isFocused = hoveredDriver === drv.code;
                        const isDimmed = hoveredDriver !== null && !isFocused;
                        const strokeOpacity = isDimmed ? 0.14 : isFocused ? 1 : 0.92;
                        const strokeWidth = isFocused ? 3.2 : drv.position <= 7 ? 2.1 : 1.3;
                        return (
                          <Line
                            key={drv.code}
                            type="monotone"
                            dataKey={drv.code}
                            stroke={drv.teamColor}
                            strokeOpacity={strokeOpacity}
                            strokeWidth={strokeWidth}
                            strokeDasharray={drv.dashed ? "5 3" : undefined}
                            connectNulls
                            isAnimationActive={animationsEnabled}
                            activeDot={{
                              r: isFocused ? 5 : 3.5,
                              fill: drv.teamColor,
                              stroke: "#060a14",
                              strokeWidth: 1.5,
                            }}
                            dot={(props) => {
                              const { cx, cy, payload: rowData } = props;
                              if (
                                clinchRound &&
                                drv.code === clinchRound.code &&
                                rowData?.roundKey === clinchRound.roundKey &&
                                typeof cx === "number" &&
                                typeof cy === "number"
                              ) {
                                return (
                                  <g key={`clinch-${drv.code}`}>
                                    <circle
                                      cx={cx}
                                      cy={cy}
                                      r={6}
                                      fill={drv.teamColor}
                                      stroke="#eab308"
                                      strokeWidth={2.5}
                                    />
                                  </g>
                                );
                              }
                              return <g key={`empty-${drv.code}-${rowData?.roundKey ?? ""}`} />;
                            }}
                            onMouseEnter={() => setHoveredDriver(drv.code)}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>

                  {/* Endpoint Driver Codes on Right Side (collision-resolved) */}
                  <div className="pointer-events-none absolute inset-y-0 right-0 w-10">
                    {pointsRightLabels.map((lbl) => {
                      const isFocused = hoveredDriver === lbl.code;
                      const isDimmed = hoveredDriver !== null && !isFocused;
                      return (
                        <button
                          key={lbl.code}
                          type="button"
                          onMouseEnter={() => setHoveredDriver(lbl.code)}
                          onMouseLeave={() => setHoveredDriver(null)}
                          style={{ top: lbl.y, color: lbl.color }}
                          className={cn(
                            "pointer-events-auto mono absolute right-0 -translate-y-1/2 cursor-pointer px-1 text-[9.5px] font-bold transition-[opacity,color]",
                            isDimmed ? "opacity-25" : "opacity-95 hover:opacity-100",
                            isFocused && "underline decoration-1 underline-offset-2",
                          )}
                          title={`${lbl.code}: ${lbl.points} pts`}
                        >
                          {lbl.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              {clinchRound && (
                <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-white/45">
                  <span className="inline-block h-2 w-2 rounded-full border-2 border-[#eab308]" />
                  <span>
                    Title clinched at R{clinchRound.round} ({clinchRound.name})
                  </span>
                </div>
              )}
            </div>

            {/* Driver Ranking Evolution */}
            <div className="min-w-0 rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 md:p-5">
              <div className="mb-3 flex h-7 items-center justify-between gap-2 overflow-hidden">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Trophy className="h-4 w-4 shrink-0 text-[#eab308]" aria-hidden="true" />
                  <h2 className="shrink-0 text-[17px] font-bold tracking-tight text-white">
                    Driver Ranking Evolution
                  </h2>
                  <span
                    className={cn(
                      "mono hidden h-5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.12] bg-[#070d19] px-2 text-[10px] font-semibold text-white/85 sm:inline-flex",
                      focusedDriver ? "opacity-100" : "invisible opacity-0",
                    )}
                  >
                    {focusedDriver &&
                      (() => {
                        const logo = getTeamLogo(focusedDriver.teamId);
                        return logo ? (
                          <img src={logo} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
                        ) : null;
                      })()}
                    {focusedDriver ? `${focusedDriver.code} · P${focusedDriver.position}` : "—"}
                  </span>
                </div>

                <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setRankScope("top13")}
                    className={cn(
                      "rounded px-2 py-1 transition-colors",
                      rankScope === "top13"
                        ? "bg-white/[0.12] text-white"
                        : "text-white/50 hover:text-white/80",
                    )}
                  >
                    Top 13
                  </button>
                  <button
                    type="button"
                    onClick={() => setRankScope("all")}
                    className={cn(
                      "rounded px-2 py-1 transition-colors",
                      rankScope === "all"
                        ? "bg-white/[0.12] text-white"
                        : "text-white/50 hover:text-white/80",
                    )}
                  >
                    All {standingsRows.length}
                  </button>
                </div>
              </div>

              <div className="dark-scroll w-full overflow-x-auto pb-1">
                <div
                  className="relative min-w-[620px] lg:min-w-0"
                  style={{ height: rankChartHeight }}
                >
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <LineChart
                      data={rankEvolutionData}
                      margin={{ top: 10, right: 44, left: 0, bottom: 6 }}
                      onMouseLeave={() => setHoveredDriver(null)}
                    >
                      {chartGrid && (
                        <CartesianGrid
                          vertical={false}
                          stroke="rgba(255,255,255,0.05)"
                          strokeDasharray="0"
                        />
                      )}
                      <XAxis
                        dataKey="roundKey"
                        height={26}
                        axisLine={false}
                        tickLine={false}
                        interval={0}
                        tick={<FlagAxisTick roundByKey={roundByKey} />}
                      />
                      <YAxis
                        reversed
                        domain={[1, maxRankDomain]}
                        ticks={Array.from({ length: maxRankDomain }, (_, i) => i + 1)}
                        allowDecimals={false}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10 }}
                        width={28}
                      />
                      <Tooltip
                        cursor={{ stroke: "rgba(255,255,255,0.14)", strokeWidth: 1 }}
                        content={
                          <EvolutionTooltip
                            roundByKey={roundByKey}
                            driverByCode={driverByCode}
                            hoveredDriver={hoveredDriver}
                            mode="rank"
                          />
                        }
                      />
                      {rankDrivers.map((drv) => {
                        const isFocused = hoveredDriver === drv.code;
                        const isDimmed = hoveredDriver !== null && !isFocused;
                        return (
                          <Line
                            key={drv.code}
                            type="monotone"
                            dataKey={drv.code}
                            stroke={drv.teamColor}
                            strokeOpacity={isDimmed ? 0.1 : isFocused ? 1 : 0.88}
                            strokeWidth={isFocused ? 3.5 : 1.9}
                            connectNulls
                            isAnimationActive={animationsEnabled}
                            dot={{
                              r: isFocused ? 3.5 : 2.1,
                              fill: drv.teamColor,
                              fillOpacity: isDimmed ? 0.12 : 1,
                              strokeWidth: 0,
                            }}
                            activeDot={{
                              r: 5,
                              fill: drv.teamColor,
                              stroke: "#060a14",
                              strokeWidth: 1.5,
                            }}
                            onMouseEnter={() => setHoveredDriver(drv.code)}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>

                  {/* Right-side exact rank endpoint driver codes */}
                  <div className="pointer-events-none absolute inset-y-0 right-0 w-10">
                    {rankDrivers.map((drv) => {
                      const padTop = 10;
                      const padBottom = 6 + 26;
                      const plotH = rankChartHeight - padTop - padBottom;
                      const ratio =
                        maxRankDomain > 1 ? (drv.position - 1) / (maxRankDomain - 1) : 0;
                      const y = padTop + ratio * plotH;
                      const isFocused = hoveredDriver === drv.code;
                      const isDimmed = hoveredDriver !== null && !isFocused;
                      return (
                        <button
                          key={drv.code}
                          type="button"
                          onMouseEnter={() => setHoveredDriver(drv.code)}
                          onMouseLeave={() => setHoveredDriver(null)}
                          style={{ top: y, color: drv.teamColor }}
                          className={cn(
                            "pointer-events-auto mono absolute right-0 -translate-y-1/2 cursor-pointer px-1 text-[10px] font-bold transition-[opacity,color]",
                            isDimmed ? "opacity-20" : "opacity-95 hover:opacity-100",
                            isFocused && "underline decoration-1 underline-offset-2",
                          )}
                        >
                          {drv.code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="mt-1 flex items-center justify-end text-[10px] text-white/40">
                <span className="mono">{rounds.length} rounds</span>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Row: Driver Season Stats + Horizontal Stacked Points Distribution */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Driver Season Stats */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 md:p-5 xl:col-span-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#22c55e]" aria-hidden="true" />
                <h2 className="text-[16px] font-bold tracking-tight text-white">
                  Driver Season Stats
                </h2>
              </div>
              <span className="mono text-[10px] font-semibold uppercase text-white/40">
                {activeMetricMeta.label}
              </span>
            </div>

            {/* Metric Selector Tabs */}
            <div className="mb-4 flex flex-wrap gap-1.5">
              {STAT_METRICS.map((m) => {
                const active = statMetric === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setStatMetric(m.key)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                      active
                        ? "border-white/20 bg-white/[0.1] text-white"
                        : "border-white/[0.06] bg-[#070d19] text-white/50 hover:text-white/85",
                    )}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {/* Compact Horizontal Bars with Portrait + Team Logo */}
            <div className="dark-scroll max-h-[340px] space-y-2 overflow-y-auto pr-1">
              {statRanking.length === 0 ? (
                <div className="rounded-lg bg-[#070d19] px-3 py-6 text-center text-xs text-white/45">
                  No data recorded for {activeMetricMeta.label}.
                </div>
              ) : (
                statRanking.map((row, idx) => {
                  const val = row[statMetric];
                  const pct = (val / statMaxVal) * 100;
                  const portrait = getDriverImage(row.code);
                  const logo = getTeamLogo(row.teamId);
                  const isFocused = hoveredDriver === row.code;
                  return (
                    <div
                      key={row.code}
                      onMouseEnter={() => setHoveredDriver(row.code)}
                      onMouseLeave={() => setHoveredDriver(null)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 transition-colors",
                        isFocused
                          ? "border-white/[0.16] bg-white/[0.06]"
                          : "border-transparent bg-[#070d19]",
                      )}
                    >
                      <span className="mono w-4 shrink-0 text-center text-[10px] font-bold text-white/40">
                        {idx + 1}
                      </span>
                      <div className="flex w-24 shrink-0 items-center gap-1.5 sm:w-32 sm:gap-2">
                        {portrait ? (
                          <img
                            src={portrait}
                            alt={row.lastName}
                            className="h-6 w-6 shrink-0 rounded-full bg-white/[0.04] object-cover object-top"
                          />
                        ) : (
                          <span
                            className="h-6 w-6 shrink-0 rounded-full"
                            style={{ backgroundColor: `${row.teamColor}44` }}
                          />
                        )}
                        {logo && (
                          <img
                            src={logo}
                            alt=""
                            className="h-3.5 w-3.5 shrink-0 rounded-[2px] object-contain"
                          />
                        )}
                        <span className="truncate text-xs font-semibold text-white">
                          {row.lastName}
                        </span>
                      </div>

                      <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${Math.max(4, pct)}%`,
                            backgroundColor: row.teamColor,
                          }}
                        />
                      </div>

                      <span className="mono w-7 shrink-0 text-right text-xs font-bold text-white">
                        {val}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Horizontal Stacked Driver Points Distribution */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 md:p-5 xl:col-span-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {distMode === "overall" ? (
                  <BarChart3 className="h-4 w-4 text-[#00d5ff]" aria-hidden="true" />
                ) : (
                  <Layers className="h-4 w-4 text-[#00d5ff]" aria-hidden="true" />
                )}
                <h2 className="text-[16px] font-bold tracking-tight text-white">
                  Driver Points Distribution
                </h2>
              </div>

              <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] p-0.5 text-[10px] font-bold uppercase tracking-wider">
                <button
                  type="button"
                  onClick={() => setDistMode("overall")}
                  className={cn(
                    "rounded px-2.5 py-1 transition-colors",
                    distMode === "overall"
                      ? "bg-[#e10600] text-white"
                      : "text-white/50 hover:text-white",
                  )}
                >
                  Overall
                </button>
                <button
                  type="button"
                  onClick={() => setDistMode("byRace")}
                  className={cn(
                    "rounded px-2.5 py-1 transition-colors",
                    distMode === "byRace"
                      ? "bg-[#e10600] text-white"
                      : "text-white/50 hover:text-white",
                  )}
                >
                  By Race
                </button>
              </div>
            </div>

            {distMode === "overall" ? (
              <div className="space-y-4">
                {/* Stacked 100% Overall Strip */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-white/55">
                    <span>
                      {focusedDistDriver ? (
                        <span className="font-semibold text-white">
                          {focusedDistDriver.fullName} ·{" "}
                          <span className="mono">{focusedDistDriver.points} pts</span> (
                          <span className="mono">
                            {(
                              (focusedDistDriver.points / Math.max(totalSeasonDriverPts, 1)) *
                              100
                            ).toFixed(1)}
                            %
                          </span>
                          )
                        </span>
                      ) : (
                        "2026 points share"
                      )}
                    </span>
                    <span className="mono font-semibold text-white/75">
                      {totalSeasonDriverPts} pts total
                    </span>
                  </div>
                  <div className="flex h-9 w-full overflow-hidden rounded-lg border border-white/[0.08] bg-[#070d19]">
                    {overallDistRows.map((row) => {
                      const isFocused = hoveredDistDriver === row.code;
                      const isDimmed = hoveredDistDriver !== null && !isFocused;
                      return (
                        <div
                          key={row.code}
                          onMouseEnter={() => {
                            setHoveredDistDriver(row.code);
                            setHoveredDriver(row.code);
                          }}
                          onMouseLeave={() => {
                            setHoveredDistDriver(null);
                            setHoveredDriver(null);
                          }}
                          style={{
                            width: `${row.pct}%`,
                            backgroundColor: row.teamColor,
                            opacity: isDimmed ? 0.25 : 1,
                          }}
                          title={`${row.fullName}: ${row.points} pts (${row.pct.toFixed(1)}%)`}
                          className="relative flex h-full min-w-[2px] cursor-pointer items-center justify-center border-r border-[#060a14]/60 transition-opacity last:border-r-0"
                        >
                          {row.pct >= 6 && (
                            <span
                              className="mono select-none text-[9.5px] font-bold"
                              style={{ color: getContrastText(row.teamColor) }}
                            >
                              {row.code}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Compact Share Grid */}
                <div className="dark-scroll grid max-h-[292px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {overallDistRows.map((row) => {
                    const logo = getTeamLogo(row.teamId);
                    const isFocused = hoveredDistDriver === row.code || hoveredDriver === row.code;
                    return (
                      <div
                        key={row.code}
                        onMouseEnter={() => {
                          setHoveredDistDriver(row.code);
                          setHoveredDriver(row.code);
                        }}
                        onMouseLeave={() => {
                          setHoveredDistDriver(null);
                          setHoveredDriver(null);
                        }}
                        className={cn(
                          "flex items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-colors",
                          isFocused
                            ? "border-white/[0.16] bg-white/[0.06]"
                            : "border-white/[0.04] bg-[#070d19]",
                        )}
                      >
                        {logo && (
                          <img
                            src={logo}
                            alt=""
                            className="h-4 w-4 shrink-0 rounded-[2px] object-contain"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-semibold text-white">
                              {row.lastName}
                            </span>
                            <span className="mono shrink-0 text-[11px] font-bold text-white">
                              {row.points}
                              <span className="ml-1.5 font-normal text-white/45">
                                {row.pct.toFixed(1)}%
                              </span>
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, (row.points / Math.max(leader?.points ?? 1, 1)) * 100)}%`,
                                backgroundColor: row.teamColor,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Active Race Segment Readout */}
                <div className="flex min-h-[22px] flex-wrap items-center justify-between gap-1.5 text-[11px] text-white/55">
                  {hoveredRaceSeg ? (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-white">
                      {(() => {
                        const flagUrl = getCountryFlag(hoveredRaceSeg.circuitId);
                        return flagUrl ? (
                          <img
                            src={flagUrl}
                            alt=""
                            className="h-3 w-4.5 shrink-0 rounded-[2px] border border-white/15 object-cover"
                          />
                        ) : null;
                      })()}
                      <span className="font-semibold">
                        R{hoveredRaceSeg.round} {hoveredRaceSeg.gpName}
                      </span>
                      <span className="text-white/40">·</span>
                      {(() => {
                        const logo = getTeamLogo(hoveredRaceSeg.teamId);
                        return logo ? (
                          <img src={logo} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
                        ) : null;
                      })()}
                      <span className="font-semibold">
                        {hoveredRaceSeg.code} {hoveredRaceSeg.name}
                      </span>
                      <span className="mono text-[#00d5ff]">+{hoveredRaceSeg.points} pts</span>
                      <span className="mono text-white/45">({hoveredRaceSeg.pct.toFixed(1)}%)</span>
                    </div>
                  ) : (
                    <span>Round breakdown</span>
                  )}
                  <span className="mono text-[10px] text-white/40">
                    <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-[#eab308]" />
                    Sprint
                  </span>
                </div>

                {/* Stacked Bars By Race with Country Flags */}
                <div className="dark-scroll max-h-[330px] space-y-1.5 overflow-y-auto pr-1">
                  {byRaceDistRows.map((race) => {
                    const flagUrl = getCountryFlag(race.circuitId);
                    const barWidthPct = (race.totalPoints / maxRoundPts) * 100;
                    return (
                      <div
                        key={race.round}
                        className="flex items-center gap-2.5 rounded-md bg-[#070d19] px-2.5 py-1.5"
                      >
                        <div className="flex w-16 shrink-0 items-center gap-1.5">
                          {flagUrl ? (
                            <img
                              src={flagUrl}
                              alt={race.name}
                              className="h-3.5 w-5 shrink-0 rounded-[2px] border border-white/15 object-cover"
                            />
                          ) : (
                            <span className="mono w-5 text-[9px] text-white/50">R{race.round}</span>
                          )}
                          <span className="mono text-[10px] font-semibold text-white/70">
                            {race.shortName}
                          </span>
                          {race.hasSprint && (
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#eab308]"
                              title="Sprint weekend"
                            />
                          )}
                        </div>

                        <div className="flex h-4.5 min-w-0 flex-1 overflow-hidden rounded-[4px] bg-white/[0.04]">
                          <div
                            className="flex h-full overflow-hidden rounded-[4px]"
                            style={{ width: `${Math.max(8, barWidthPct)}%` }}
                          >
                            {race.segments.map((seg) => {
                              const isSegFocused =
                                hoveredRaceSeg?.round === race.round &&
                                hoveredRaceSeg?.code === seg.code;
                              const isDriverFocused = hoveredDriver === seg.code;
                              const dim =
                                (hoveredDriver !== null && !isDriverFocused) ||
                                (hoveredRaceSeg !== null &&
                                  hoveredRaceSeg.round === race.round &&
                                  !isSegFocused);
                              return (
                                <div
                                  key={`${race.round}-${seg.code}`}
                                  onMouseEnter={() => {
                                    setHoveredDriver(seg.code);
                                    setHoveredRaceSeg({
                                      round: race.round,
                                      code: seg.code,
                                      teamId: seg.teamId,
                                      circuitId: race.circuitId,
                                      points: seg.points,
                                      pct: seg.pct,
                                      name: seg.name,
                                      teamColor: seg.teamColor,
                                      gpName: race.name,
                                    });
                                  }}
                                  onMouseLeave={() => {
                                    setHoveredDriver(null);
                                    setHoveredRaceSeg(null);
                                  }}
                                  style={{
                                    width: `${seg.pct}%`,
                                    backgroundColor: seg.teamColor,
                                    opacity: dim ? 0.28 : 1,
                                  }}
                                  className="h-full min-w-[2px] cursor-pointer border-r border-[#060a14]/50 transition-opacity last:border-r-0"
                                  title={`R${race.round} ${race.shortName} · ${seg.code}: +${seg.points} pts`}
                                />
                              );
                            })}
                          </div>
                        </div>

                        <span className="mono w-10 shrink-0 text-right text-[10.5px] font-semibold text-white/75">
                          {race.totalPoints}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

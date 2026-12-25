import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  BarChart3,
  Calendar,
  Download,
  Flag,
  Layers,
  Shield,
  TrendingUp,
  Trophy,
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
import { getCarImage, getCountryFlag, getTeamLogo } from "@/lib/assets";
import { TEAMS, type CircuitId, type TeamId } from "@/lib/data";
import { getSeasonsSnapshot, serializeAnalyticsCsv } from "@/lib/data/analytics";
import { fetchPredictions2026, getPredictions2026Data } from "@/lib/data/predictions";
import { fetch2026Overview, getSeason2026Data, type Round2026Summary } from "@/lib/data/season2026";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/constructor-standings")({
  head: () => ({
    meta: [
      { title: "Constructor Standings — Grid Pulse" },
      {
        name: "description",
        content:
          "2026 Formula 1 Constructors' Championship standings, points and rank evolution, season stats, and round-by-round points distribution.",
      },
    ],
  }),
  component: ConstructorStandingsPage,
});

type StatMetricKey =
  "wins" | "podiums" | "poles" | "pointsFinishes" | "fastestLaps" | "dnfs" | "split";
type DistributionMode = "overall" | "byRace";
type StandingsTab = "standings" | "specs" | "model";

interface EnrichedConstructorStanding {
  position: number;
  prevPosition: number | null;
  posChange: number;
  teamId: TeamId;
  code: string;
  name: string;
  shortName: string;
  chassis: string;
  powerUnit: string;
  color: string;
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
  mileageKm: number;
  predictedPoints: number;
  modelDelta: number;
}

interface TeamRaceSegment {
  teamId: TeamId;
  code: string;
  shortName: string;
  color: string;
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
  segments: TeamRaceSegment[];
}

interface FlagTickProps {
  x?: number | string;
  y?: number | string;
  payload?: { value?: string | number };
  roundByKey: Map<string, Round2026Summary>;
}

interface RightLogoItem {
  teamId: TeamId;
  shortName: string;
  color: string;
  rawY: number;
  y: number;
  points: number;
}

const STAT_METRICS: Array<{ key: StatMetricKey; label: string }> = [
  { key: "wins", label: "Wins" },
  { key: "podiums", label: "Podiums" },
  { key: "poles", label: "Poles" },
  { key: "pointsFinishes", label: "Pts Finishes" },
  { key: "fastestLaps", label: "Fastest Laps" },
  { key: "dnfs", label: "DNFs" },
  { key: "split", label: "GP vs Sprint" },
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
  items: Array<{ teamId: TeamId; shortName: string; color: string; rawY: number; points: number }>,
  minGap: number,
  minY: number,
  maxY: number,
): RightLogoItem[] {
  const sorted = [...items].sort((a, b) => a.rawY - b.rawY);
  const placed: RightLogoItem[] = sorted.map((it) => ({ ...it, y: it.rawY }));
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
  teamById: Map<string, EnrichedConstructorStanding>;
  hoveredTeam: TeamId | null;
  mode: "points" | "rank";
}

function EvolutionTooltip({
  active,
  label,
  payload,
  roundByKey,
  teamById,
  hoveredTeam,
  mode,
}: EvolutionTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const round = roundByKey.get(String(label ?? ""));
  const flagUrl = round ? getCountryFlag(round.circuitId) : undefined;

  const entries = payload
    .filter((item) => item.value !== null && item.value !== undefined)
    .map((item) => {
      const id = String(item.dataKey ?? "");
      const team = teamById.get(id);
      return {
        teamId: (team?.teamId ?? id) as TeamId,
        shortName: team?.shortName ?? id.toUpperCase(),
        color: team?.color ?? item.color ?? "#94a3b8",
        value: Number(item.value),
      };
    })
    .sort((a, b) => (mode === "points" ? b.value - a.value : a.value - b.value));

  const visible = hoveredTeam
    ? [
        ...entries.filter((e) => e.teamId === hoveredTeam),
        ...entries.filter((e) => e.teamId !== hoveredTeam).slice(0, 5),
      ]
    : entries.slice(0, 8);

  return (
    <div className="min-w-[200px] rounded-lg border border-white/[0.14] bg-[#070d19]/92 p-2.5 text-[#f8fafc] shadow-[0_12px_28px_rgba(0,0,0,0.45)] backdrop-blur-md">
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
          const isFocused = hoveredTeam === e.teamId;
          const logo = getTeamLogo(e.teamId);
          return (
            <div
              key={e.teamId}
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
                <span className={cn("truncate", isFocused ? "text-white" : "text-white/75")}>
                  {e.shortName}
                </span>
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

function ConstructorStandingsPage() {
  const { chartGrid, animationsEnabled } = useAppState();

  const [hoveredTeam, setHoveredTeam] = useState<TeamId | null>(null);
  const [hoveredDistTeam, setHoveredDistTeam] = useState<TeamId | null>(null);
  const [hoveredRaceSeg, setHoveredRaceSeg] = useState<{
    round: number;
    teamId: TeamId;
    circuitId: CircuitId;
    shortName: string;
    points: number;
    pct: number;
    color: string;
    gpName: string;
  } | null>(null);
  const [showPrevChamp, setShowPrevChamp] = useState(true);
  const [standingsTab, setStandingsTab] = useState<StandingsTab>("standings");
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
    return y2025?.constructorChampion ?? null;
  }, []);

  const predByTeam = useMemo(
    () => new Map(predictions.constructorSeasonPredictions.map((p) => [p.teamId, p])),
    [predictions.constructorSeasonPredictions],
  );

  const prevRoundRankMap = useMemo(() => {
    const map = new Map<string, number>();
    if (rounds.length < 2) return map;
    const prev = rounds[rounds.length - 2];
    for (const s of prev.constructorStandingsAfterRound) {
      map.set(s.teamId, s.position);
    }
    return map;
  }, [rounds]);

  const standingsRows: EnrichedConstructorStanding[] = useMemo(() => {
    const leaderPts = season.constructorStandings[0]?.points ?? 0;
    return season.constructorStandings.map((row) => {
      const team = TEAMS[row.teamId];
      const analytics = season.constructorAnalytics[row.teamId];
      const pred = predByTeam.get(row.teamId);
      const predictedPoints = pred?.expectedPoints ?? row.points;
      const prevPosition = prevRoundRankMap.get(row.teamId) ?? null;
      const posChange = prevPosition !== null ? prevPosition - row.position : 0;
      const fastestLaps = (analytics?.drivers ?? []).reduce(
        (sum, code) => sum + (season.driverAnalytics[code]?.fastestLaps ?? 0),
        0,
      );
      return {
        position: row.position,
        prevPosition,
        posChange,
        teamId: row.teamId,
        code: team.code,
        name: team.name,
        shortName: team.shortName,
        chassis: analytics?.chassis ?? "2026",
        powerUnit: team.powerUnit,
        color: team.color,
        points: row.points,
        deficit: Math.round((leaderPts - row.points) * 10) / 10,
        racePoints: row.racePoints,
        sprintPoints: row.sprintPoints,
        wins: row.wins,
        podiums: analytics?.podiums ?? 0,
        poles: analytics?.poles ?? 0,
        pointsFinishes: analytics?.pointsFinishes ?? 0,
        fastestLaps,
        dnfs: analytics?.dnfs ?? 0,
        mileageKm: Math.round(analytics?.mileageKm ?? 0),
        predictedPoints,
        modelDelta: Math.round((row.points - predictedPoints) * 10) / 10,
      };
    });
  }, [
    season.constructorStandings,
    season.constructorAnalytics,
    season.driverAnalytics,
    predByTeam,
    prevRoundRankMap,
  ]);

  const teamById = useMemo(
    () => new Map(standingsRows.map((t) => [t.teamId as string, t])),
    [standingsRows],
  );

  const roundByKey = useMemo(() => new Map(rounds.map((r) => [`R${r.round}`, r])), [rounds]);

  const leader = standingsRows[0];
  const leaderLogo = leader ? getTeamLogo(leader.teamId) : undefined;
  const leaderCar = leader ? getCarImage(leader.teamId) : undefined;

  const clinchRound = useMemo(() => {
    for (let i = 0; i < rounds.length; i += 1) {
      const cs = rounds[i].constructorStandingsAfterRound;
      if (cs.length < 2) continue;
      const gap = cs[0].points - cs[1].points;
      const maxRemaining = rounds
        .slice(i + 1)
        .reduce((acc, r) => acc + 43 + (r.hasSprint ? 15 : 0), 0);
      if (gap > maxRemaining) {
        return {
          roundKey: `R${rounds[i].round}`,
          round: rounds[i].round,
          name: rounds[i].name,
          teamId: cs[0].teamId,
          points: cs[0].points,
        };
      }
    }
    return null;
  }, [rounds]);

  const pointsEvolutionData = useMemo(() => {
    return rounds.map((r) => {
      const row: Record<string, string | number | null> = { roundKey: `R${r.round}` };
      const snapMap = new Map(r.constructorStandingsAfterRound.map((s) => [s.teamId, s.points]));
      for (const team of standingsRows) {
        const val = snapMap.get(team.teamId);
        row[team.teamId] = val !== undefined ? val : null;
      }
      return row;
    });
  }, [rounds, standingsRows]);

  const pointsMaxY = useMemo(() => {
    const seasonMax = leader?.points ?? 0;
    const prevMax = showPrevChamp && prevSeasonChamp ? prevSeasonChamp.points : 0;
    const raw = Math.max(seasonMax, prevMax, 100);
    return Math.ceil((raw * 1.08) / 100) * 100;
  }, [leader, showPrevChamp, prevSeasonChamp]);

  const rankEvolutionData = useMemo(() => {
    return rounds.map((r) => {
      const row: Record<string, string | number | null> = { roundKey: `R${r.round}` };
      const snapMap = new Map(r.constructorStandingsAfterRound.map((s) => [s.teamId, s.position]));
      for (const team of standingsRows) {
        const pos = snapMap.get(team.teamId);
        row[team.teamId] = pos !== undefined ? pos : null;
      }
      return row;
    });
  }, [rounds, standingsRows]);

  const pointsRightLogos = useMemo(() => {
    const chartH = 300;
    const padTop = 14;
    const xAxisH = 26;
    const padBottom = 6 + xAxisH;
    const plotH = chartH - padTop - padBottom;
    const toY = (pts: number) => padTop + plotH * (1 - pts / Math.max(pointsMaxY, 1));
    const items = standingsRows
      .filter((t) => t.points > 0 || t.position <= 6)
      .map((t) => ({
        teamId: t.teamId,
        shortName: t.shortName,
        color: t.color,
        rawY: toY(t.points),
        points: t.points,
      }));
    return resolveCollisionY(items, 20, padTop + 8, padTop + plotH - 4);
  }, [standingsRows, pointsMaxY]);

  const rankChartHeight = 316;

  // Season Stats Ranking
  const statRanking = useMemo(() => {
    if (statMetric === "split") {
      return [...standingsRows].sort((a, b) => b.points - a.points);
    }
    return [...standingsRows]
      .sort((a, b) => b[statMetric] - a[statMetric] || a.position - b.position)
      .filter((t) => t[statMetric] > 0 || statMetric === "dnfs");
  }, [standingsRows, statMetric]);

  const statMaxVal = useMemo(() => {
    if (statMetric === "split") return Math.max(1, leader?.points ?? 1);
    return Math.max(1, statRanking[0]?.[statMetric] ?? 1);
  }, [statMetric, statRanking, leader]);

  // Points Distribution: Overall & By Race
  const totalSeasonTeamPts = useMemo(
    () => standingsRows.reduce((sum, t) => sum + t.points, 0),
    [standingsRows],
  );

  const overallDistRows = useMemo(() => {
    return standingsRows
      .filter((t) => t.points > 0)
      .map((t) => ({
        ...t,
        pct: totalSeasonTeamPts > 0 ? (t.points / totalSeasonTeamPts) * 100 : 0,
      }));
  }, [standingsRows, totalSeasonTeamPts]);

  const byRaceDistRows: RaceDistributionRow[] = useMemo(() => {
    return rounds.map((r, idx) => {
      const prevMap =
        idx > 0
          ? new Map(rounds[idx - 1].constructorStandingsAfterRound.map((s) => [s.teamId, s.points]))
          : new Map<string, number>();

      const deltas: Array<{ teamId: TeamId; points: number }> = [];
      for (const snap of r.constructorStandingsAfterRound) {
        const delta = Math.round((snap.points - (prevMap.get(snap.teamId) ?? 0)) * 10) / 10;
        if (delta > 0) {
          deltas.push({ teamId: snap.teamId, points: delta });
        }
      }
      deltas.sort((a, b) => b.points - a.points);
      const totalPoints = Math.round(deltas.reduce((sum, d) => sum + d.points, 0) * 10) / 10;
      const segments: TeamRaceSegment[] = deltas.map((d) => {
        const meta = teamById.get(d.teamId);
        return {
          teamId: d.teamId,
          code: meta?.code ?? d.teamId.toUpperCase(),
          shortName: meta?.shortName ?? d.teamId,
          color: meta?.color ?? "#94a3b8",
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
  }, [rounds, teamById]);

  const maxRoundPts = useMemo(
    () => Math.max(1, ...byRaceDistRows.map((r) => r.totalPoints)),
    [byRaceDistRows],
  );

  const handleExportCsv = () => {
    const csv = serializeAnalyticsCsv(
      standingsRows.map((r) => ({
        position: r.position,
        team: r.name,
        chassis: r.chassis,
        powerUnit: r.powerUnit,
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
        mileageKm: r.mileageKm,
        predictedFinalPoints: r.predictedPoints,
      })),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "f1-2026-constructor-standings.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Exported 2026 Constructor Standings CSV");
  };

  const focusedTeam = hoveredTeam ? teamById.get(hoveredTeam) : null;
  const focusedDistTeam = hoveredDistTeam ? teamById.get(hoveredDistTeam) : null;

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1800px] space-y-4 p-3 sm:p-4 md:p-5">
        {/* Compact Header Meta Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Trophy className="h-4.5 w-4.5 shrink-0 text-[#e10600]" aria-hidden="true" />
            <h1 className="truncate text-lg font-bold tracking-tight text-white md:text-xl">
              Constructor Standings
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#0a101d] px-2.5 py-1.5 text-[11px] font-medium text-white/60">
              <Calendar className="h-3 w-3 text-white/45" aria-hidden="true" />
              Season <span className="mono font-bold text-white">2026</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#0a101d] px-2.5 py-1.5 text-[11px] font-medium text-white/60">
              <Shield className="h-3 w-3 text-white/45" aria-hidden="true" />
              Constructors <span className="mono font-bold text-white">{standingsRows.length}</span>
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
            {/* Constructor Champion Card */}
            {leader && (
              <div
                className="relative overflow-hidden rounded-xl border bg-[#0a101d] p-5"
                style={{
                  borderColor: `${leader.color}40`,
                  background: `linear-gradient(135deg, ${leader.color}2e 0%, ${leader.color}0c 48%, #0a101d 100%)`,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[11px] font-semibold text-white/75">
                    {clinchRound ? "World Constructors' Champion" : "Constructors' Leader"}
                  </div>
                  {leaderLogo && (
                    <img
                      src={leaderLogo}
                      alt={leader.name}
                      className="h-6 w-6 shrink-0 rounded-[4px] object-contain"
                    />
                  )}
                </div>

                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <h2
                      className="truncate text-3xl font-extrabold tracking-tight"
                      style={{ color: leader.color }}
                    >
                      {leader.shortName}
                    </h2>
                    <div className="mono mt-0.5 text-sm font-medium text-white/80">
                      {leader.points} points
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-white/60">
                      <span className="mono text-[#22c55e]">
                        +{standingsRows[1]?.deficit ?? 0} lead
                      </span>
                      <span className="mono">{leader.wins} W</span>
                      <span className="mono">{leader.podiums} POD</span>
                      <span className="mono text-[#00d5ff]">
                        Exp {leader.predictedPoints.toFixed(0)}
                      </span>
                    </div>
                  </div>
                  {leaderCar && (
                    <img
                      src={leaderCar}
                      alt={`${leader.shortName} 2026 car`}
                      className="-mb-2 -mr-3 h-14 w-32 shrink-0 object-contain object-right sm:-mr-4 sm:h-16 sm:w-44"
                    />
                  )}
                </div>
              </div>
            )}

            {/* Compact Standings Table Card */}
            <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-white/[0.08] bg-[#0a101d]">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3">
                <h2 className="text-[15px] font-bold tracking-tight text-white">
                  2026 F1 Constructor Standings
                </h2>
                <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setStandingsTab("standings")}
                    className={cn(
                      "rounded px-1.5 py-0.5 transition-colors",
                      standingsTab === "standings"
                        ? "bg-white/[0.12] text-white"
                        : "text-white/50 hover:text-white/80",
                    )}
                  >
                    PTS
                  </button>
                  <button
                    type="button"
                    onClick={() => setStandingsTab("specs")}
                    className={cn(
                      "rounded px-1.5 py-0.5 transition-colors",
                      standingsTab === "specs"
                        ? "bg-white/[0.12] text-white"
                        : "text-white/50 hover:text-white/80",
                    )}
                  >
                    PU
                  </button>
                  <button
                    type="button"
                    onClick={() => setStandingsTab("model")}
                    className={cn(
                      "rounded px-1.5 py-0.5 transition-colors",
                      standingsTab === "model"
                        ? "bg-[#00d5ff]/20 text-[#00d5ff]"
                        : "text-white/50 hover:text-white/80",
                    )}
                  >
                    Model
                  </button>
                </div>
              </div>

              <div className="dark-scroll overflow-auto px-2 py-1.5">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 z-10 bg-[#0a101d] text-[10px] font-semibold uppercase tracking-[0.06em] text-white/45">
                    <tr>
                      <th className="w-9 px-2 py-2 text-center">POS.</th>
                      <th className="px-2 py-2">CONSTRUCTOR</th>
                      {standingsTab === "standings" ? (
                        <>
                          <th className="px-2 py-2 text-right">POINTS</th>
                          <th className="w-12 px-1 py-2 text-right">GAP</th>
                          <th className="w-12 px-2 py-2 text-right">EVO.</th>
                        </>
                      ) : standingsTab === "specs" ? (
                        <>
                          <th className="px-2 py-2 text-right">PU</th>
                          <th className="px-2 py-2 text-right">KM</th>
                        </>
                      ) : (
                        <>
                          <th className="px-2 py-2 text-right">EXP</th>
                          <th className="px-2 py-2 text-right">DELTA</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {standingsRows.map((row) => {
                      const logo = getTeamLogo(row.teamId);
                      const isHovered = hoveredTeam === row.teamId;
                      const isDimmed = hoveredTeam !== null && !isHovered;
                      return (
                        <tr
                          key={row.teamId}
                          onMouseEnter={() => setHoveredTeam(row.teamId)}
                          onMouseLeave={() => setHoveredTeam(null)}
                          className={cn(
                            "transition-colors",
                            isHovered ? "bg-white/[0.07]" : "hover:bg-[#070d19]",
                            isDimmed && "opacity-55",
                          )}
                        >
                          <td className="mono px-2 py-3 text-center text-xs font-bold text-white/85">
                            {row.position}
                          </td>
                          <td className="px-2 py-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="h-5 w-0.5 shrink-0 rounded-full"
                                style={{ backgroundColor: row.color }}
                              />
                              {logo ? (
                                <img
                                  src={logo}
                                  alt={row.shortName}
                                  className="h-5 w-5 shrink-0 rounded-[3px] object-contain"
                                />
                              ) : (
                                <span
                                  className="h-4 w-4 shrink-0 rounded-full"
                                  style={{ backgroundColor: row.color }}
                                />
                              )}
                              <div className="min-w-0 leading-tight">
                                <div className="truncate text-[13px] font-semibold text-white">
                                  {row.shortName}
                                </div>
                              </div>
                            </div>
                          </td>

                          {standingsTab === "standings" ? (
                            <>
                              <td className="mono px-2 py-3 text-right text-[13px] font-bold text-white">
                                {row.points}
                              </td>
                              <td className="mono px-1 py-3 text-right text-[11px] text-white/40">
                                {row.deficit === 0 ? "" : `-${row.deficit}`}
                              </td>
                              <td className="mono px-2 py-3 text-right text-[11px] font-semibold">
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
                          ) : standingsTab === "specs" ? (
                            <>
                              <td className="px-2 py-3 text-right text-[11px] text-white/65">
                                {row.powerUnit}
                              </td>
                              <td className="mono px-2 py-3 text-right text-[11px] text-white/80">
                                {row.mileageKm.toLocaleString()}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="mono px-2 py-3 text-right text-xs font-semibold text-[#00d5ff]">
                                {row.predictedPoints.toFixed(1)}
                              </td>
                              <td
                                className={cn(
                                  "mono px-2 py-3 text-right text-[11px] font-semibold",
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
            {/* Constructor Points Evolution */}
            <div className="min-w-0 rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 md:p-5">
              <div className="mb-3 flex h-7 items-center justify-between gap-2 overflow-hidden">
                <div className="flex min-w-0 items-center gap-2.5">
                  <TrendingUp className="h-4 w-4 shrink-0 text-[#e10600]" aria-hidden="true" />
                  <h2 className="shrink-0 text-[17px] font-bold tracking-tight text-white">
                    Constructor Points Evolution
                  </h2>
                  <span
                    className={cn(
                      "mono hidden h-5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[10px] font-bold sm:inline-flex",
                      focusedTeam ? "opacity-100" : "invisible opacity-0",
                    )}
                    style={{
                      borderColor: focusedTeam ? `${focusedTeam.color}66` : "transparent",
                      backgroundColor: focusedTeam ? `${focusedTeam.color}1a` : "transparent",
                      color: "#ffffff",
                    }}
                  >
                    {focusedTeam &&
                      (() => {
                        const logo = getTeamLogo(focusedTeam.teamId);
                        return logo ? (
                          <img src={logo} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
                        ) : null;
                      })()}
                    {focusedTeam ? `${focusedTeam.shortName} · ${focusedTeam.points} pts` : "—"}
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
                      margin={{ top: 14, right: 34, left: 0, bottom: 6 }}
                      onMouseLeave={() => setHoveredTeam(null)}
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
                            value: `2025 Constructors' Champion (${prevSeasonChamp.points} pts)`,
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
                            teamById={teamById}
                            hoveredTeam={hoveredTeam}
                            mode="points"
                          />
                        }
                      />
                      {standingsRows.map((team) => {
                        const isFocused = hoveredTeam === team.teamId;
                        const isDimmed = hoveredTeam !== null && !isFocused;
                        return (
                          <Line
                            key={team.teamId}
                            type="monotone"
                            dataKey={team.teamId}
                            stroke={team.color}
                            strokeOpacity={isDimmed ? 0.14 : isFocused ? 1 : 0.94}
                            strokeWidth={isFocused ? 3.4 : team.position <= 4 ? 2.2 : 1.5}
                            connectNulls
                            isAnimationActive={animationsEnabled}
                            activeDot={{
                              r: isFocused ? 5 : 3.5,
                              fill: team.color,
                              stroke: "#060a14",
                              strokeWidth: 1.5,
                            }}
                            dot={(props) => {
                              const { cx, cy, payload: rowData } = props;
                              if (
                                clinchRound &&
                                team.teamId === clinchRound.teamId &&
                                rowData?.roundKey === clinchRound.roundKey &&
                                typeof cx === "number" &&
                                typeof cy === "number"
                              ) {
                                return (
                                  <g key={`clinch-${team.teamId}`}>
                                    <circle
                                      cx={cx}
                                      cy={cy}
                                      r={6}
                                      fill={team.color}
                                      stroke="#eab308"
                                      strokeWidth={2.5}
                                    />
                                  </g>
                                );
                              }
                              return <g key={`empty-${team.teamId}-${rowData?.roundKey ?? ""}`} />;
                            }}
                            onMouseEnter={() => setHoveredTeam(team.teamId)}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>

                  {/* Right-side Team Logo Endpoints */}
                  <div className="pointer-events-none absolute inset-y-0 right-0 w-7">
                    {pointsRightLogos.map((item) => {
                      const logo = getTeamLogo(item.teamId);
                      const isFocused = hoveredTeam === item.teamId;
                      const isDimmed = hoveredTeam !== null && !isFocused;
                      return (
                        <button
                          key={item.teamId}
                          type="button"
                          onMouseEnter={() => setHoveredTeam(item.teamId)}
                          onMouseLeave={() => setHoveredTeam(null)}
                          style={{ top: item.y }}
                          title={`${item.shortName}: ${item.points} pts`}
                          className={cn(
                            "pointer-events-auto absolute right-0 -translate-y-1/2 cursor-pointer rounded-[4px] p-0.5 transition-[opacity,background-color]",
                            isDimmed ? "opacity-25" : "opacity-95 hover:opacity-100",
                            isFocused && "bg-white/[0.1]",
                          )}
                        >
                          {logo ? (
                            <img
                              src={logo}
                              alt={item.shortName}
                              className="h-4.5 w-4.5 rounded-[3px] object-contain"
                            />
                          ) : (
                            <span
                              className="inline-block h-3 w-3 rounded-full"
                              style={{ backgroundColor: item.color }}
                            />
                          )}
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

            {/* Constructor Ranking Evolution */}
            <div className="min-w-0 rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 md:p-5">
              <div className="mb-3 flex h-7 items-center justify-between gap-2 overflow-hidden">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Trophy className="h-4 w-4 shrink-0 text-[#eab308]" aria-hidden="true" />
                  <h2 className="shrink-0 text-[17px] font-bold tracking-tight text-white">
                    Constructor Ranking Evolution
                  </h2>
                  <span
                    className={cn(
                      "mono hidden h-5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.12] bg-[#070d19] px-2 text-[10px] font-semibold text-white/85 sm:inline-flex",
                      focusedTeam ? "opacity-100" : "invisible opacity-0",
                    )}
                  >
                    {focusedTeam &&
                      (() => {
                        const logo = getTeamLogo(focusedTeam.teamId);
                        return logo ? (
                          <img src={logo} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
                        ) : null;
                      })()}
                    {focusedTeam ? `${focusedTeam.shortName} · P${focusedTeam.position}` : "—"}
                  </span>
                </div>
                <span className="mono text-[10px] text-white/45">
                  All {standingsRows.length} Constructors
                </span>
              </div>

              <div className="dark-scroll w-full overflow-x-auto pb-1">
                <div
                  className="relative min-w-[620px] lg:min-w-0"
                  style={{ height: rankChartHeight }}
                >
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <LineChart
                      data={rankEvolutionData}
                      margin={{ top: 12, right: 34, left: 0, bottom: 6 }}
                      onMouseLeave={() => setHoveredTeam(null)}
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
                        domain={[1, standingsRows.length]}
                        ticks={Array.from({ length: standingsRows.length }, (_, i) => i + 1)}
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
                            teamById={teamById}
                            hoveredTeam={hoveredTeam}
                            mode="rank"
                          />
                        }
                      />
                      {standingsRows.map((team) => {
                        const isFocused = hoveredTeam === team.teamId;
                        const isDimmed = hoveredTeam !== null && !isFocused;
                        return (
                          <Line
                            key={team.teamId}
                            type="monotone"
                            dataKey={team.teamId}
                            stroke={team.color}
                            strokeOpacity={isDimmed ? 0.1 : isFocused ? 1 : 0.9}
                            strokeWidth={isFocused ? 3.5 : 2.1}
                            connectNulls
                            isAnimationActive={animationsEnabled}
                            dot={{
                              r: isFocused ? 3.5 : 2.2,
                              fill: team.color,
                              fillOpacity: isDimmed ? 0.12 : 1,
                              strokeWidth: 0,
                            }}
                            activeDot={{
                              r: 5,
                              fill: team.color,
                              stroke: "#060a14",
                              strokeWidth: 1.5,
                            }}
                            onMouseEnter={() => setHoveredTeam(team.teamId)}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>

                  {/* Right-side exact rank endpoint team logos */}
                  <div className="pointer-events-none absolute inset-y-0 right-0 w-7">
                    {standingsRows.map((team) => {
                      const padTop = 12;
                      const padBottom = 6 + 26;
                      const plotH = rankChartHeight - padTop - padBottom;
                      const maxR = Math.max(2, standingsRows.length);
                      const y = padTop + ((team.position - 1) / (maxR - 1)) * plotH;
                      const logo = getTeamLogo(team.teamId);
                      const isFocused = hoveredTeam === team.teamId;
                      const isDimmed = hoveredTeam !== null && !isFocused;
                      return (
                        <button
                          key={team.teamId}
                          type="button"
                          onMouseEnter={() => setHoveredTeam(team.teamId)}
                          onMouseLeave={() => setHoveredTeam(null)}
                          style={{ top: y }}
                          title={`${team.shortName}: P${team.position}`}
                          className={cn(
                            "pointer-events-auto absolute right-0 -translate-y-1/2 cursor-pointer rounded-[4px] p-0.5 transition-[opacity,background-color]",
                            isDimmed ? "opacity-20" : "opacity-95 hover:opacity-100",
                            isFocused && "bg-white/[0.1]",
                          )}
                        >
                          {logo ? (
                            <img
                              src={logo}
                              alt={team.shortName}
                              className="h-4.5 w-4.5 rounded-[3px] object-contain"
                            />
                          ) : (
                            <span
                              className="inline-block h-3 w-3 rounded-full"
                              style={{ backgroundColor: team.color }}
                            />
                          )}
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

        {/* Bottom Row: Constructor Season Stats + Horizontal Stacked Points Distribution */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Constructor Season Stats */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 md:p-5 xl:col-span-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#22c55e]" aria-hidden="true" />
                <h2 className="text-[16px] font-bold tracking-tight text-white">
                  Constructor Season Stats
                </h2>
              </div>
              {statMetric === "split" && (
                <div className="flex items-center gap-2.5 text-[10px] font-semibold text-white/60">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-[2px] bg-[#e10600]" />
                    GP
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-[2px] bg-[#eab308]" />
                    Sprint
                  </span>
                </div>
              )}
            </div>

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

            <div className="dark-scroll max-h-[340px] space-y-2 overflow-y-auto pr-1">
              {statRanking.length === 0 ? (
                <div className="rounded-lg bg-[#070d19] px-3 py-6 text-center text-xs text-white/45">
                  No records for this metric.
                </div>
              ) : (
                statRanking.map((row, idx) => {
                  const logo = getTeamLogo(row.teamId);
                  const isFocused = hoveredTeam === row.teamId;

                  if (statMetric === "split") {
                    const gpPct = (row.racePoints / statMaxVal) * 100;
                    const spPct = (row.sprintPoints / statMaxVal) * 100;
                    return (
                      <div
                        key={row.teamId}
                        onMouseEnter={() => setHoveredTeam(row.teamId)}
                        onMouseLeave={() => setHoveredTeam(null)}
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
                        <div className="flex w-24 shrink-0 items-center gap-1.5 sm:w-28 sm:gap-2">
                          {logo && (
                            <img
                              src={logo}
                              alt=""
                              className="h-4.5 w-4.5 shrink-0 rounded-[3px] object-contain"
                            />
                          )}
                          <span className="truncate text-xs font-semibold text-white">
                            {row.shortName}
                          </span>
                        </div>
                        <div className="flex h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full bg-[#e10600]"
                            style={{ width: `${gpPct}%` }}
                            title={`GP: ${row.racePoints} pts`}
                          />
                          <div
                            className="h-full bg-[#eab308]"
                            style={{ width: `${spPct}%` }}
                            title={`Sprint: ${row.sprintPoints} pts`}
                          />
                        </div>
                        <span className="mono w-14 shrink-0 text-right text-[10.5px] font-semibold text-white/85 sm:w-16">
                          {row.racePoints}
                          <span className="text-[#eab308]">+{row.sprintPoints}</span>
                        </span>
                      </div>
                    );
                  }

                  const val = row[statMetric];
                  const pct = (val / statMaxVal) * 100;
                  return (
                    <div
                      key={row.teamId}
                      onMouseEnter={() => setHoveredTeam(row.teamId)}
                      onMouseLeave={() => setHoveredTeam(null)}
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
                        {logo && (
                          <img
                            src={logo}
                            alt=""
                            className="h-4.5 w-4.5 shrink-0 rounded-[3px] object-contain"
                          />
                        )}
                        <span className="truncate text-xs font-semibold text-white">
                          {row.shortName}
                        </span>
                      </div>
                      <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${val > 0 ? Math.max(4, pct) : 0}%`,
                            backgroundColor: row.color,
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

          {/* Horizontal Stacked Constructor Points Distribution */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 md:p-5 xl:col-span-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {distMode === "overall" ? (
                  <BarChart3 className="h-4 w-4 text-[#00d5ff]" aria-hidden="true" />
                ) : (
                  <Layers className="h-4 w-4 text-[#00d5ff]" aria-hidden="true" />
                )}
                <h2 className="text-[16px] font-bold tracking-tight text-white">
                  Constructor Points Distribution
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
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-white/55">
                    <span>
                      {focusedDistTeam ? (
                        <span className="font-semibold text-white">
                          {focusedDistTeam.name} ·{" "}
                          <span className="mono">{focusedDistTeam.points} pts</span> (
                          <span className="mono">
                            {(
                              (focusedDistTeam.points / Math.max(totalSeasonTeamPts, 1)) *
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
                      {totalSeasonTeamPts} pts total
                    </span>
                  </div>
                  <div className="flex h-9 w-full overflow-hidden rounded-lg border border-white/[0.08] bg-[#070d19]">
                    {overallDistRows.map((row) => {
                      const isFocused = hoveredDistTeam === row.teamId;
                      const isDimmed = hoveredDistTeam !== null && !isFocused;
                      return (
                        <div
                          key={row.teamId}
                          onMouseEnter={() => {
                            setHoveredDistTeam(row.teamId);
                            setHoveredTeam(row.teamId);
                          }}
                          onMouseLeave={() => {
                            setHoveredDistTeam(null);
                            setHoveredTeam(null);
                          }}
                          style={{
                            width: `${row.pct}%`,
                            backgroundColor: row.color,
                            opacity: isDimmed ? 0.25 : 1,
                          }}
                          title={`${row.shortName}: ${row.points} pts (${row.pct.toFixed(1)}%)`}
                          className="relative flex h-full min-w-[2px] cursor-pointer items-center justify-center border-r border-[#060a14]/60 transition-opacity last:border-r-0"
                        >
                          {row.pct >= 7 && (
                            <span
                              className="mono select-none text-[9.5px] font-bold"
                              style={{ color: getContrastText(row.color) }}
                            >
                              {row.code}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="dark-scroll grid max-h-[292px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {overallDistRows.map((row) => {
                    const logo = getTeamLogo(row.teamId);
                    const isFocused = hoveredDistTeam === row.teamId || hoveredTeam === row.teamId;
                    return (
                      <div
                        key={row.teamId}
                        onMouseEnter={() => {
                          setHoveredDistTeam(row.teamId);
                          setHoveredTeam(row.teamId);
                        }}
                        onMouseLeave={() => {
                          setHoveredDistTeam(null);
                          setHoveredTeam(null);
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
                            className="h-5 w-5 shrink-0 rounded-[3px] object-contain"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-semibold text-white">
                              {row.shortName}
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
                                backgroundColor: row.color,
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
                      <span className="font-semibold">{hoveredRaceSeg.shortName}</span>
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
                                hoveredRaceSeg?.teamId === seg.teamId;
                              const isTeamFocused = hoveredTeam === seg.teamId;
                              const dim =
                                (hoveredTeam !== null && !isTeamFocused) ||
                                (hoveredRaceSeg !== null &&
                                  hoveredRaceSeg.round === race.round &&
                                  !isSegFocused);
                              return (
                                <div
                                  key={`${race.round}-${seg.teamId}`}
                                  onMouseEnter={() => {
                                    setHoveredTeam(seg.teamId);
                                    setHoveredRaceSeg({
                                      round: race.round,
                                      teamId: seg.teamId,
                                      circuitId: race.circuitId,
                                      shortName: seg.shortName,
                                      points: seg.points,
                                      pct: seg.pct,
                                      color: seg.color,
                                      gpName: race.name,
                                    });
                                  }}
                                  onMouseLeave={() => {
                                    setHoveredTeam(null);
                                    setHoveredRaceSeg(null);
                                  }}
                                  style={{
                                    width: `${seg.pct}%`,
                                    backgroundColor: seg.color,
                                    opacity: dim ? 0.28 : 1,
                                  }}
                                  className="h-full min-w-[2px] cursor-pointer border-r border-[#060a14]/50 transition-opacity last:border-r-0"
                                  title={`R${race.round} ${race.shortName} · ${seg.shortName}: +${seg.points} pts`}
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

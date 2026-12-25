import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { FiaPuElementsSection } from "@/components/f1/FiaTechnicalPanels";
import { FiaTechUpgradesDashboard } from "@/components/f1/FiaTechUpgradesDashboard";
import { ArrowDown, ArrowUp, ArrowUpDown, Brain, Cpu, Gauge, Timer, Wrench } from "lucide-react";
import { getCarImage, getCountryFlag, getDriverImage, getTeamLogo } from "@/lib/assets";
import { getCircuit, resolveDriverSafe, TEAMS, type CircuitId, type TeamId } from "@/lib/data";
import { getDashboardDetails } from "@/lib/data/dashboard-details";
import { getPredictions2026Data } from "@/lib/data/predictions";
import { getSeason2026Data } from "@/lib/data/season2026";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/technical")({
  component: TechnicalPage,
  head: () => ({
    meta: [{ title: "Technical & Analytics — Grid Pulse 2026" }],
  }),
});

type TabKey =
  "track-dna" | "pu-chassis" | "pu-elements" | "tech-upgrades" | "pit-analytics" | "ml-model";
type DnaSortKey =
  | "roundNum"
  | "lengthKm"
  | "corners"
  | "drsZones"
  | "alt"
  | "pitLossNormal"
  | "overtakeIndex"
  | "scProb";
type PuMetric = "mileageKm" | "lapsCompleted" | "dnfs" | "points";

const TABS: Array<{ key: TabKey; label: string; icon: typeof Cpu }> = [
  { key: "track-dna", label: "Track DNA", icon: Gauge },
  { key: "pu-chassis", label: "PU & Chassis Grid", icon: Cpu },
  { key: "pu-elements", label: "PU Elements Used", icon: Cpu },
  { key: "tech-upgrades", label: "Tech Upgrades", icon: Wrench },
  { key: "pit-analytics", label: "Pit Lane Efficiency", icon: Timer },
  { key: "ml-model", label: "Model Forecast", icon: Brain },
];

const PU_COLORS: Record<string, string> = {
  Mercedes: "#00d7b6",
  Ferrari: "#e8002d",
  "Red Bull Ford": "#3671c6",
  Honda: "#229971",
  Audi: "#3fb950",
};

function heatColor(band: number): { bg: string; text: string } {
  // 1..5 restrained motorsport crimson heatmap scale matching Track DNA reference
  if (band <= 1) return { bg: "#f8e8e6", text: "#1e293b" };
  if (band === 2) return { bg: "#f5b5a8", text: "#0f172a" };
  if (band === 3) return { bg: "#ec6e59", text: "#0f172a" };
  if (band === 4) return { bg: "#c8231c", text: "#ffffff" };
  return { bg: "#6d0b10", text: "#ffffff" };
}

function band1to5(val: number | null, min: number, max: number): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  if (max <= min) return 3;
  const norm = (val - min) / (max - min);
  return Math.max(1, Math.min(5, Math.floor(norm * 5) + (norm >= 1 ? 0 : 1)));
}

function FlagImg({
  circuitId,
  countryCode,
  className,
}: {
  circuitId: string;
  countryCode: string;
  className?: string;
}) {
  const url = getCountryFlag(circuitId) ?? getCountryFlag(countryCode);
  if (url) {
    return (
      <img
        src={url}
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
  lookup: Map<string, { circuitId: string; countryCode: string }>;
}

function FlagAxisTick({ x = 0, y = 0, payload, lookup }: FlagTickProps) {
  const key = payload?.value ?? "";
  const meta = lookup.get(key);
  const url = meta
    ? (getCountryFlag(meta.circuitId) ?? getCountryFlag(meta.countryCode))
    : undefined;
  return (
    <g transform={`translate(${x},${y + 4})`}>
      {url ? (
        <image
          href={url}
          x={-9}
          y={0}
          width={18}
          height={12}
          preserveAspectRatio="xMidYMid slice"
        />
      ) : (
        <text x={0} y={10} textAnchor="middle" fill="#cbd5e1" fontSize={8} fontWeight={700}>
          {meta?.countryCode ?? key}
        </text>
      )}
      <text x={0} y={22} textAnchor="middle" fill="#64748b" fontSize={8} fontFamily="monospace">
        {key}
      </text>
    </g>
  );
}

function TechnicalPage() {
  const [tab, setTab] = useState<TabKey>("track-dna");
  const [dnaSort, setDnaSort] = useState<DnaSortKey>("roundNum");
  const [dnaDir, setDnaDir] = useState<"asc" | "desc">("asc");
  const [scatterYMode, setScatterYMode] = useState<"lengthKm" | "pitLossNormal">("lengthKm");
  const [compareA, setCompareA] = useState<CircuitId>("monaco");
  const [compareB, setCompareB] = useState<CircuitId>("monza");
  const [puMetric, setPuMetric] = useState<PuMetric>("mileageKm");
  const [forecastMode, setForecastMode] = useState<"grouped" | "delta">("grouped");
  const [forecastRound, setForecastRound] = useState<number>(23);

  const season = useMemo(() => getSeason2026Data(), []);
  const predictions = useMemo(() => getPredictions2026Data(), []);

  // ---------- Circuit / Track DNA Data ----------
  const circuitData = useMemo(() => {
    return season.rounds.map((r) => {
      const c = getCircuit(r.circuitId);
      const rp = predictions.rounds[String(r.round)];
      const det = getDashboardDetails(r.round);
      const validStops = (det?.pitStops ?? [])
        .map((p) => p.durationSec)
        .filter((v): v is number => v !== null && v > 0);
      const measuredAvgPit = validStops.length
        ? Number((validStops.reduce((a, b) => a + b, 0) / validStops.length).toFixed(2))
        : null;
      const pitLossNormal = r.trackOutline?.pitLossNormal ?? null;
      const pitLossSC = r.trackOutline?.pitLossSC ?? null;
      return {
        round: `R${r.round}`,
        roundNum: r.round,
        circuitId: r.circuitId,
        countryCode: c.countryCode,
        locality: c.locality,
        name: r.name.replace(" Grand Prix", ""),
        lengthKm: c.lengthKm,
        corners: c.corners,
        drsZones: c.drsZones,
        alt: c.alt,
        raceDistanceKm: Number((c.lengthKm * (r.totalLaps || c.laps)).toFixed(1)),
        laps: r.totalLaps || c.laps,
        pitLossNormal,
        pitLossSC,
        scSaving:
          pitLossNormal !== null && pitLossSC !== null
            ? Number((pitLossNormal - pitLossSC).toFixed(2))
            : null,
        measuredAvgPit,
        histPitSec: rp?.circuitHistoricalProfile.avgHistoricalPitSec ?? null,
        overtakeIndex: rp?.circuitHistoricalProfile.overtakeIndex ?? null,
        scProb: rp?.safetyCarProbability ?? null,
        poleWinRate: rp?.circuitHistoricalProfile.poleWinRatePct ?? null,
        dnfRate: rp?.circuitHistoricalProfile.incidentDnfRatePct ?? null,
      };
    });
  }, [season.rounds, predictions.rounds]);

  const flagLookup = useMemo(() => {
    const m = new Map<string, { circuitId: string; countryCode: string }>();
    for (const c of circuitData) {
      m.set(c.round, { circuitId: c.circuitId, countryCode: c.countryCode });
    }
    return m;
  }, [circuitData]);

  const bounds = useMemo(() => {
    const getMM = (vals: Array<number | null>) => {
      const f = vals.filter((v): v is number => v !== null && Number.isFinite(v));
      return { min: Math.min(...f), max: Math.max(...f) };
    };
    return {
      lengthKm: getMM(circuitData.map((c) => c.lengthKm)),
      corners: getMM(circuitData.map((c) => c.corners)),
      drsZones: getMM(circuitData.map((c) => c.drsZones)),
      alt: getMM(circuitData.map((c) => c.alt)),
      pitLossNormal: getMM(circuitData.map((c) => c.pitLossNormal)),
      pitLossSC: getMM(circuitData.map((c) => c.pitLossSC)),
      overtakeIndex: getMM(circuitData.map((c) => c.overtakeIndex)),
      scProb: getMM(circuitData.map((c) => c.scProb)),
    };
  }, [circuitData]);

  const sortedCircuits = useMemo(() => {
    const copy = [...circuitData];
    copy.sort((a, b) => {
      const av = a[dnaSort] ?? -Infinity;
      const bv = b[dnaSort] ?? -Infinity;
      const cmp = Number(av) - Number(bv);
      return dnaDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [circuitData, dnaSort, dnaDir]);

  const dnaRows = useMemo(
    () => [
      {
        label: "Lap Length",
        format: (c: (typeof circuitData)[number]) => `${c.lengthKm.toFixed(2)}`,
        band: (c: (typeof circuitData)[number]) =>
          band1to5(c.lengthKm, bounds.lengthKm.min, bounds.lengthKm.max),
      },
      {
        label: "Turns",
        format: (c: (typeof circuitData)[number]) => `${c.corners}`,
        band: (c: (typeof circuitData)[number]) =>
          band1to5(c.corners, bounds.corners.min, bounds.corners.max),
      },
      {
        label: "DRS Zones",
        format: (c: (typeof circuitData)[number]) => `${c.drsZones}`,
        band: (c: (typeof circuitData)[number]) =>
          band1to5(c.drsZones, bounds.drsZones.min, bounds.drsZones.max),
      },
      {
        label: "Elevation (m)",
        format: (c: (typeof circuitData)[number]) => `${c.alt}`,
        band: (c: (typeof circuitData)[number]) => band1to5(c.alt, bounds.alt.min, bounds.alt.max),
      },
      {
        label: "Pit Loss Green",
        format: (c: (typeof circuitData)[number]) =>
          c.pitLossNormal !== null ? `${c.pitLossNormal.toFixed(1)}` : "—",
        band: (c: (typeof circuitData)[number]) =>
          band1to5(c.pitLossNormal, bounds.pitLossNormal.min, bounds.pitLossNormal.max),
      },
      {
        label: "Overtake Idx",
        format: (c: (typeof circuitData)[number]) =>
          c.overtakeIndex !== null ? `${c.overtakeIndex.toFixed(1)}` : "—",
        band: (c: (typeof circuitData)[number]) =>
          band1to5(c.overtakeIndex, bounds.overtakeIndex.min, bounds.overtakeIndex.max),
      },
      {
        label: "SC Risk (%)",
        format: (c: (typeof circuitData)[number]) => (c.scProb !== null ? `${c.scProb}` : "—"),
        band: (c: (typeof circuitData)[number]) =>
          band1to5(c.scProb, bounds.scProb.min, bounds.scProb.max),
      },
    ],
    [bounds],
  );

  const radarData = useMemo(() => {
    const a = circuitData.find((c) => c.circuitId === compareA) ?? circuitData[0];
    const b = circuitData.find((c) => c.circuitId === compareB) ?? circuitData[1];
    const norm = (val: number | null, mm: { min: number; max: number }) => {
      if (val === null || mm.max <= mm.min) return 0;
      return Math.round(((val - mm.min) / (mm.max - mm.min)) * 100);
    };
    return [
      {
        metric: "Length",
        A: norm(a.lengthKm, bounds.lengthKm),
        B: norm(b.lengthKm, bounds.lengthKm),
        rawA: `${a.lengthKm.toFixed(3)} km`,
        rawB: `${b.lengthKm.toFixed(3)} km`,
      },
      {
        metric: "Turns",
        A: norm(a.corners, bounds.corners),
        B: norm(b.corners, bounds.corners),
        rawA: `${a.corners}`,
        rawB: `${b.corners}`,
      },
      {
        metric: "DRS Zones",
        A: norm(a.drsZones, bounds.drsZones),
        B: norm(b.drsZones, bounds.drsZones),
        rawA: `${a.drsZones}`,
        rawB: `${b.drsZones}`,
      },
      {
        metric: "Pit Loss",
        A: norm(a.pitLossNormal, bounds.pitLossNormal),
        B: norm(b.pitLossNormal, bounds.pitLossNormal),
        rawA: a.pitLossNormal ? `${a.pitLossNormal.toFixed(1)}s` : "—",
        rawB: b.pitLossNormal ? `${b.pitLossNormal.toFixed(1)}s` : "—",
      },
      {
        metric: "Overtake Idx",
        A: norm(a.overtakeIndex, bounds.overtakeIndex),
        B: norm(b.overtakeIndex, bounds.overtakeIndex),
        rawA: a.overtakeIndex ? `${a.overtakeIndex.toFixed(1)}` : "—",
        rawB: b.overtakeIndex ? `${b.overtakeIndex.toFixed(1)}` : "—",
      },
      {
        metric: "SC Risk",
        A: norm(a.scProb, bounds.scProb),
        B: norm(b.scProb, bounds.scProb),
        rawA: a.scProb !== null ? `${a.scProb}%` : "—",
        rawB: b.scProb !== null ? `${b.scProb}%` : "—",
      },
    ];
  }, [circuitData, compareA, compareB, bounds]);

  const scatterPoints = useMemo(() => {
    return circuitData
      .filter((c) => (scatterYMode === "pitLossNormal" ? c.pitLossNormal !== null : true))
      .map((c) => ({
        ...c,
        yVal: scatterYMode === "lengthKm" ? c.lengthKm : c.pitLossNormal!,
        zVal: c.pitLossNormal ?? 20,
      }));
  }, [circuitData, scatterYMode]);

  // ---------- PU & Chassis Data ----------
  const constructors = useMemo(
    () => Object.values(season.constructorAnalytics).sort((a, b) => a.rank - b.rank),
    [season.constructorAnalytics],
  );

  const puSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        pu: string;
        teams: number;
        teamNames: string[];
        mileageKm: number;
        lapsCompleted: number;
        dnfs: number;
        points: number;
        color: string;
      }
    >();
    for (const c of constructors) {
      const team = TEAMS[c.teamId];
      const pu = team.powerUnit;
      const cur = map.get(pu) ?? {
        pu,
        teams: 0,
        teamNames: [],
        mileageKm: 0,
        lapsCompleted: 0,
        dnfs: 0,
        points: 0,
        color: PU_COLORS[pu] ?? "#94a3b8",
      };
      cur.teams += 1;
      cur.teamNames.push(team.shortName);
      cur.mileageKm += Math.round(c.mileageKm);
      cur.lapsCompleted += c.lapsCompleted;
      cur.dnfs += c.dnfs;
      cur.points += c.points;
      map.set(pu, cur);
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        lapsPerDnf: item.dnfs > 0 ? Math.round(item.lapsCompleted / item.dnfs) : item.lapsCompleted,
      }))
      .sort((a, b) => b[puMetric] - a[puMetric]);
  }, [constructors, puMetric]);

  const chassisReliability = useMemo(() => {
    return constructors
      .map((c) => {
        const team = TEAMS[c.teamId];
        return {
          teamId: c.teamId,
          name: team.shortName,
          chassis: c.chassis,
          pu: team.powerUnit,
          color: team.color,
          mileageKm: Math.round(c.mileageKm),
          lapsCompleted: c.lapsCompleted,
          dnfs: c.dnfs,
          dnfPer1000Laps:
            c.lapsCompleted > 0 ? Number(((c.dnfs / c.lapsCompleted) * 1000).toFixed(2)) : 0,
        };
      })
      .sort((a, b) => b.mileageKm - a.mileageKm);
  }, [constructors]);

  const puTotals = useMemo(
    () => ({
      suppliers: puSummary.length,
      mileageKm: constructors.reduce((s, c) => s + Math.round(c.mileageKm), 0),
      laps: constructors.reduce((s, c) => s + c.lapsCompleted, 0),
      dnfs: constructors.reduce((s, c) => s + c.dnfs, 0),
    }),
    [puSummary.length, constructors],
  );

  // ---------- Pit Lane Efficiency Data ----------
  const teamPitComparison = useMemo(() => {
    const buckets = new Map<string, number[]>();
    for (const r of season.rounds) {
      const det = getDashboardDetails(r.round);
      if (!det) continue;
      for (const ps of det.pitStops) {
        if (!ps.durationSec || ps.durationSec <= 0 || ps.durationSec > 90) continue;
        const tid = r.classification.find((c) => c.code === ps.code)?.teamId;
        if (!tid) continue;
        const list = buckets.get(tid) ?? [];
        list.push(ps.durationSec);
        buckets.set(tid, list);
      }
    }
    return Object.values(TEAMS)
      .map((t) => {
        const vals = buckets.get(t.id) ?? [];
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        const min = vals.length ? Math.min(...vals) : 0;
        const hist = predictions.teamHistoricalPitSec[t.id] ?? null;
        return {
          teamId: t.id,
          name: t.shortName,
          color: t.color,
          avgSec: Number(avg.toFixed(3)),
          minSec: Number(min.toFixed(3)),
          histSec: hist !== null ? Number(hist.toFixed(3)) : null,
          stops: vals.length,
        };
      })
      .filter((x) => x.stops > 0)
      .sort((a, b) => a.avgSec - b.avgSec);
  }, [season.rounds, predictions.teamHistoricalPitSec]);

  const pitLossCircuits = useMemo(
    () => circuitData.filter((c) => c.pitLossNormal !== null && c.pitLossSC !== null),
    [circuitData],
  );

  const pitEfficiencyKpis = useMemo(() => {
    const highest = [...pitLossCircuits].sort((a, b) => b.pitLossNormal! - a.pitLossNormal!)[0];
    const bestSaving = [...pitLossCircuits].sort(
      (a, b) => (b.scSaving ?? 0) - (a.scSaving ?? 0),
    )[0];
    return {
      fastestTeam: teamPitComparison[0],
      highest,
      bestSaving,
      coveredCircuits: pitLossCircuits.length,
    };
  }, [pitLossCircuits, teamPitComparison]);

  // ---------- ML Model Forecast Data ----------
  const constructorForecast = useMemo(() => {
    return predictions.constructorSeasonPredictions
      .map((p) => {
        const team = TEAMS[p.teamId];
        return {
          teamId: p.teamId,
          name: team.shortName,
          code: team.code,
          color: team.color,
          expectedPoints: Number(p.expectedPoints.toFixed(1)),
          actualPoints: Number(p.actualPoints.toFixed(1)),
          deltaPoints: Number(p.deltaPoints.toFixed(1)),
          predictedRank: p.predictedRank,
          actualRank: p.actualRank,
        };
      })
      .sort((a, b) =>
        forecastMode === "delta" ? b.deltaPoints - a.deltaPoints : b.actualPoints - a.actualPoints,
      );
  }, [predictions.constructorSeasonPredictions, forecastMode]);

  const driverForecast = useMemo(() => {
    return predictions.driverSeasonPredictions
      .slice(0, 12)
      .map((d) => {
        const meta = resolveDriverSafe(d.code);
        const team = TEAMS[meta.teamId];
        return {
          code: d.code,
          name: meta.lastName || d.code,
          teamName: team.shortName,
          teamId: meta.teamId,
          color: team.color,
          expectedPoints: Number(d.expectedPoints.toFixed(1)),
          actualPoints: Number(d.actualPoints.toFixed(1)),
          deltaPoints: Number(d.deltaPoints.toFixed(1)),
          predictedRank: d.predictedRank,
          actualRank: d.actualRank,
        };
      })
      .sort((a, b) =>
        forecastMode === "delta" ? b.deltaPoints - a.deltaPoints : b.actualPoints - a.actualPoints,
      );
  }, [predictions.driverSeasonPredictions, forecastMode]);

  const selectedRoundPred = useMemo(
    () => predictions.rounds[String(forecastRound)] ?? Object.values(predictions.rounds)[0],
    [predictions.rounds, forecastRound],
  );

  const winProbChart = useMemo(() => {
    return (selectedRoundPred?.winPredictions ?? []).slice(0, 10).map((w) => ({
      code: w.code,
      teamName: TEAMS[w.teamId].shortName,
      color: TEAMS[w.teamId].color,
      grid: w.grid,
      probability: w.probability,
      podiumProbability: w.podiumProbability,
      expectedFinish: w.expectedFinish,
      expectedPoints: w.expectedPoints,
    }));
  }, [selectedRoundPred]);

  function toggleDnaSort(k: DnaSortKey) {
    if (dnaSort === k) setDnaDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setDnaSort(k);
      setDnaDir(k === "roundNum" ? "asc" : "desc");
    }
  }

  function DnaSortIcon({ k }: { k: DnaSortKey }) {
    if (dnaSort !== k) return <ArrowUpDown className="h-3 w-3 text-white/30" />;
    return dnaDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-sky-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-sky-400" />
    );
  }

  const compareACircuit = circuitData.find((c) => c.circuitId === compareA) ?? circuitData[0];
  const compareBCircuit = circuitData.find((c) => c.circuitId === compareB) ?? circuitData[1];

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1680px] space-y-4 px-3 py-4 sm:px-6 sm:py-5">
        <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
              Technical &amp; Analytics
            </h1>
            <p className="text-[12px] text-white/50">
              2026 circuits, power units, pit-lane loss, and 1950–2025 forecasts.
            </p>
          </div>
          <nav
            aria-label="Technical sections"
            className="dark-scroll flex items-center gap-1 overflow-x-auto rounded-lg border border-white/10 bg-[#0a101d] p-1"
          >
            {TABS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-[11px] font-semibold transition-colors",
                  tab === key
                    ? "bg-white/15 text-white"
                    : "text-white/55 hover:bg-white/[0.06] hover:text-white",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </nav>
        </header>

        {/* ===================== TAB 1: TRACK DNA ===================== */}
        {tab === "track-dna" && (
          <div className="space-y-4">
            {/* Heatmap Matrix (inspired by track-dna.png) */}
            <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-bold text-white">
                    Track Characteristics Matrix (1–5 Relative Band)
                  </h2>
                  <p className="text-[11px] text-white/45">
                    Relative 1–5 quintiles across 23 rounds.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-white/45">Sort by:</span>
                  <select
                    aria-label="Sort track characteristics"
                    value={dnaSort}
                    onChange={(e) => {
                      const next = e.target.value as DnaSortKey;
                      setDnaSort(next);
                      setDnaDir(next === "roundNum" ? "asc" : "desc");
                    }}
                    className="h-7 rounded-md border border-white/10 bg-[#070d19] px-2 text-[11px] text-white outline-none"
                  >
                    <option value="roundNum">Calendar Order</option>
                    <option value="lengthKm">Lap Length</option>
                    <option value="corners">Turn Count</option>
                    <option value="drsZones">DRS Zones</option>
                    <option value="alt">Elevation</option>
                    <option value="pitLossNormal">Pit Loss (Green)</option>
                    <option value="overtakeIndex">Overtake Index</option>
                    <option value="scProb">SC Risk %</option>
                  </select>
                </div>
              </div>

              <div className="dark-scroll overflow-x-auto pb-1">
                <table className="w-full min-w-[960px] border-separate border-spacing-[2px] text-center">
                  <thead>
                    <tr>
                      <th className="sticky left-0 z-10 w-28 bg-[#0a101d] px-2 py-1 text-left text-[10px] font-bold uppercase tracking-wider text-white/45">
                        Metric
                      </th>
                      {sortedCircuits.map((c) => (
                        <th key={c.circuitId} className="min-w-[38px] px-0.5 py-1">
                          <div className="flex flex-col items-center gap-1">
                            <FlagImg circuitId={c.circuitId} countryCode={c.countryCode} />
                            <span
                              className="font-mono text-[9px] font-medium text-white/45"
                              title={c.name}
                            >
                              {c.round}
                            </span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {dnaRows.map((row) => (
                      <tr key={row.label}>
                        <th className="sticky left-0 z-10 bg-[#0a101d] px-2 py-1.5 text-left text-[11px] font-medium text-white/75">
                          {row.label}
                        </th>
                        {sortedCircuits.map((c) => {
                          const b = row.band(c);
                          const colors =
                            b === null ? { bg: "#070d19", text: "#475569" } : heatColor(b);
                          return (
                            <td
                              key={`${row.label}-${c.circuitId}`}
                              className="rounded-[3px] py-2 font-mono text-[10px] font-bold tabular-nums"
                              style={{ backgroundColor: colors.bg, color: colors.text }}
                              title={`${c.name} — ${row.label}: ${row.format(c)}`}
                            >
                              {row.format(c)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Scatter + Interactive Radar Comparison */}
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-white">Circuit Similarity Scatter</h2>
                    <p className="text-[11px] text-white/45">
                      Turns vs.{" "}
                      {scatterYMode === "lengthKm" ? "Lap Length (km)" : "Green-flag Pit Loss (s)"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] p-0.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setScatterYMode("lengthKm")}
                      className={cn(
                        "rounded px-2 py-1 transition-colors",
                        scatterYMode === "lengthKm"
                          ? "bg-white/15 text-white"
                          : "text-white/45 hover:text-white",
                      )}
                    >
                      vs Length
                    </button>
                    <button
                      type="button"
                      onClick={() => setScatterYMode("pitLossNormal")}
                      className={cn(
                        "rounded px-2 py-1 transition-colors",
                        scatterYMode === "pitLossNormal"
                          ? "bg-white/15 text-white"
                          : "text-white/45 hover:text-white",
                      )}
                    >
                      vs Pit Loss
                    </button>
                  </div>
                </div>
                <div className="h-[320px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 12, right: 18, bottom: 16, left: 2 }}>
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" />
                      <XAxis
                        type="number"
                        dataKey="corners"
                        name="Turns"
                        domain={["dataMin - 2", "dataMax + 2"]}
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        label={{
                          value: "Turns →",
                          position: "insideBottomRight",
                          offset: -8,
                          fill: "#64748b",
                          fontSize: 10,
                        }}
                      />
                      <YAxis
                        type="number"
                        dataKey="yVal"
                        name={scatterYMode === "lengthKm" ? "Length" : "Pit Loss"}
                        unit={scatterYMode === "lengthKm" ? "km" : "s"}
                        domain={["dataMin - 0.5", "dataMax + 0.5"]}
                        tickFormatter={(v) =>
                          scatterYMode === "lengthKm"
                            ? Number(v).toFixed(1)
                            : Math.round(Number(v)).toString()
                        }
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        width={50}
                      />
                      <ZAxis type="number" dataKey="zVal" range={[80, 420]} />
                      <Tooltip
                        cursor={{ strokeDasharray: "3 3", stroke: "rgba(255,255,255,0.2)" }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const c = payload[0].payload as (typeof circuitData)[number];
                          return (
                            <div className="rounded-lg border border-white/15 bg-[#070d19] p-2.5 text-[11px] shadow-xl">
                              <div className="mb-1 flex items-center gap-1.5 font-bold text-white">
                                <FlagImg circuitId={c.circuitId} countryCode={c.countryCode} />
                                {c.name}
                              </div>
                              <div className="space-y-0.5 font-mono text-[10px] text-white/70 tabular-nums">
                                <div>
                                  Turns: {c.corners} · DRS: {c.drsZones}
                                </div>
                                <div>
                                  Length: {c.lengthKm.toFixed(3)} km ({c.laps} laps)
                                </div>
                                <div>
                                  Pit Loss:{" "}
                                  {c.pitLossNormal ? `${c.pitLossNormal.toFixed(1)}s` : "—"} (SC:{" "}
                                  {c.pitLossSC ? `${c.pitLossSC.toFixed(1)}s` : "—"})
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Scatter data={scatterPoints} name="Circuits">
                        {scatterPoints.map((p) => {
                          const isHighOvertake = (p.overtakeIndex ?? 0) >= 5;
                          const isStreet = p.corners >= 19;
                          const color = isStreet
                            ? "#f59e0b"
                            : isHighOvertake
                              ? "#22c55e"
                              : "#38bdf8";
                          return (
                            <Cell
                              key={p.circuitId}
                              fill={color}
                              fillOpacity={0.72}
                              stroke={color}
                              strokeWidth={1.2}
                            />
                          );
                        })}
                      </Scatter>
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-4 text-[10px] text-white/50">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-400" /> Technical / 19+ Turns
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" /> High Overtake Idx
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-sky-400" /> Balanced Permanent
                  </span>
                </div>
              </section>

              <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-white">Circuit DNA Comparison</h2>
                    <p className="text-[11px] text-white/45">
                      Normalized 0–100 calendar percentile
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Circuit A"
                      value={compareA}
                      onChange={(e) => setCompareA(e.target.value as CircuitId)}
                      className="h-7 rounded-md border border-sky-400/35 bg-[#070d19] px-2 text-[11px] text-sky-300 outline-none"
                    >
                      {circuitData.map((c) => (
                        <option key={c.circuitId} value={c.circuitId}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <span className="text-[10px] text-white/35">vs</span>
                    <select
                      aria-label="Circuit B"
                      value={compareB}
                      onChange={(e) => setCompareB(e.target.value as CircuitId)}
                      className="h-7 rounded-md border border-rose-400/35 bg-[#070d19] px-2 text-[11px] text-rose-300 outline-none"
                    >
                      {circuitData.map((c) => (
                        <option key={c.circuitId} value={c.circuitId}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData} outerRadius="72%">
                      <PolarGrid stroke="rgba(255,255,255,0.1)" />
                      <PolarAngleAxis dataKey="metric" tick={{ fill: "#cbd5e1", fontSize: 10 }} />
                      <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          background: "rgba(7, 13, 25, 0.94)",
                          border: "1px solid rgba(255,255,255,0.14)",
                          borderRadius: 8,
                          backdropFilter: "blur(10px)",
                          boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                          fontSize: 11,
                          color: "#f8fafc",
                        }}
                        labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                        itemStyle={{ color: "#f8fafc" }}
                      />
                      <Radar
                        name={compareACircuit.name}
                        dataKey="A"
                        stroke="#38bdf8"
                        fill="#38bdf8"
                        fillOpacity={0.25}
                        strokeWidth={2}
                      />
                      <Radar
                        name={compareBCircuit.name}
                        dataKey="B"
                        stroke="#f43f5e"
                        fill="#f43f5e"
                        fillOpacity={0.22}
                        strokeWidth={2}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-2.5 text-[10px]">
                  {radarData.map((r) => (
                    <div key={r.metric} className="rounded bg-[#070d19] px-2 py-1.5">
                      <div className="text-white/45">{r.metric}</div>
                      <div className="mt-0.5 flex items-center justify-between font-mono tabular-nums">
                        <span className="text-sky-300">{r.rawA}</span>
                        <span className="text-rose-300">{r.rawB}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Sorted Circuit Characteristics Table */}
            <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
              <h2 className="mb-3 text-[14px] font-bold text-white">
                2026 Calendar Geometry &amp; Pit Loss
              </h2>
              <div className="dark-scroll overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[10px] font-bold uppercase tracking-wider text-white/45">
                      <th className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => toggleDnaSort("roundNum")}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          Rd <DnaSortIcon k="roundNum" />
                        </button>
                      </th>
                      <th className="py-2 pr-3">Grand Prix</th>
                      <th className="py-2 pr-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleDnaSort("lengthKm")}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          Length <DnaSortIcon k="lengthKm" />
                        </button>
                      </th>
                      <th className="py-2 pr-3 text-right">Laps</th>
                      <th className="py-2 pr-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleDnaSort("corners")}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          Turns <DnaSortIcon k="corners" />
                        </button>
                      </th>
                      <th className="py-2 pr-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleDnaSort("drsZones")}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          DRS <DnaSortIcon k="drsZones" />
                        </button>
                      </th>
                      <th className="py-2 pr-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleDnaSort("alt")}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          Elev <DnaSortIcon k="alt" />
                        </button>
                      </th>
                      <th className="py-2 pr-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleDnaSort("pitLossNormal")}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          Pit Loss (G / SC) <DnaSortIcon k="pitLossNormal" />
                        </button>
                      </th>
                      <th className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => toggleDnaSort("scProb")}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          SC % <DnaSortIcon k="scProb" />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04] font-mono tabular-nums">
                    {sortedCircuits.map((c) => {
                      const lenPct = (c.lengthKm / Math.max(1, bounds.lengthKm.max)) * 100;
                      return (
                        <tr key={c.circuitId} className="hover:bg-white/[0.03]">
                          <td className="py-2 pr-3 text-white/50">{c.round}</td>
                          <td className="py-2 pr-3 font-sans">
                            <div className="flex items-center gap-2">
                              <FlagImg circuitId={c.circuitId} countryCode={c.countryCode} />
                              <span className="font-semibold text-white">{c.name}</span>
                              <span className="text-[10px] text-white/40">{c.locality}</span>
                            </div>
                          </td>
                          <td className="py-2 pr-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.06] sm:block">
                                <div
                                  className="h-full rounded-full bg-emerald-400"
                                  style={{ width: `${lenPct}%` }}
                                />
                              </div>
                              <span className="text-white/85">{c.lengthKm.toFixed(3)} km</span>
                            </div>
                          </td>
                          <td className="py-2 pr-3 text-right text-white/75">{c.laps}</td>
                          <td className="py-2 pr-3 text-right text-sky-300">{c.corners}</td>
                          <td className="py-2 pr-3 text-right text-emerald-400">{c.drsZones}</td>
                          <td className="py-2 pr-3 text-right text-white/65">{c.alt}m</td>
                          <td className="py-2 pr-3 text-right">
                            <span className="text-white/85">
                              {c.pitLossNormal ? `${c.pitLossNormal.toFixed(1)}s` : "—"}
                            </span>
                            <span className="mx-1 text-white/25">/</span>
                            <span className="text-amber-300">
                              {c.pitLossSC ? `${c.pitLossSC.toFixed(1)}s` : "—"}
                            </span>
                          </td>
                          <td className="py-2 text-right text-white/75">
                            {c.scProb !== null ? `${c.scProb}%` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ===================== TAB 2: PU & CHASSIS GRID ===================== */}
        {tab === "pu-chassis" && (
          <div className="space-y-4">
            {/* KPI Strip */}
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="text-[11px] font-semibold text-white/55">PU Manufacturers</div>
                <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {puTotals.suppliers}
                </div>
                <div className="mt-1 text-[11px] text-white/40">Supplying 11 constructors</div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="text-[11px] font-semibold text-white/55">Total Grid Mileage</div>
                <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  {puTotals.mileageKm.toLocaleString()} km
                </div>
                <div className="mt-1 text-[11px] text-white/40">2026 race distance completed</div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="text-[11px] font-semibold text-white/55">Total Laps Completed</div>
                <div className="mt-1 font-mono text-2xl font-bold text-sky-400 tabular-nums">
                  {puTotals.laps.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-white/40">Across 23 Grand Prix rounds</div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="text-[11px] font-semibold text-white/55">Total Grid DNFs</div>
                <div className="mt-1 font-mono text-2xl font-bold text-rose-400 tabular-nums">
                  {puTotals.dnfs}
                </div>
                <div className="mt-1 font-mono text-[11px] text-white/40 tabular-nums">
                  {puTotals.dnfs > 0
                    ? `${Math.round(puTotals.laps / puTotals.dnfs)} avg laps / DNF`
                    : "—"}
                </div>
              </div>
            </section>

            {/* PU Supplier Summary + Team Chassis Reliability */}
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-white">
                      Power-Unit Manufacturer Totals
                    </h2>
                    <p className="text-[11px] text-white/45">
                      Combined 2026 customer &amp; works output
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] p-0.5 text-[10px] font-semibold">
                    {(
                      [
                        ["mileageKm", "Mileage"],
                        ["lapsCompleted", "Laps"],
                        ["dnfs", "DNFs"],
                        ["points", "Points"],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setPuMetric(k)}
                        className={cn(
                          "rounded px-2 py-1 transition-colors",
                          puMetric === k
                            ? "bg-white/15 text-white"
                            : "text-white/45 hover:text-white",
                        )}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={puSummary}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="pu"
                        width={96}
                        tick={{ fill: "#e2e8f0", fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const p = payload[0].payload as (typeof puSummary)[number];
                          return (
                            <div
                              className="rounded-lg border border-white/15 bg-[#070d19] p-2.5 text-[11px] shadow-xl"
                              style={{ borderLeftWidth: 3, borderLeftColor: p.color }}
                            >
                              <div className="font-bold text-white">{p.pu}</div>
                              <div className="mb-1 text-[10px] text-white/45">
                                {p.teams} team{p.teams > 1 ? "s" : ""}: {p.teamNames.join(", ")}
                              </div>
                              <div className="space-y-0.5 font-mono text-[10px] text-white/80 tabular-nums">
                                <div>Mileage: {p.mileageKm.toLocaleString()} km</div>
                                <div>Laps: {p.lapsCompleted.toLocaleString()}</div>
                                <div>
                                  DNFs: {p.dnfs} ({p.lapsPerDnf} laps/DNF)
                                </div>
                                <div>Points: {p.points}</div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar dataKey={puMetric} radius={[0, 4, 4, 0]} barSize={22}>
                        {puSummary.map((p) => (
                          <Cell key={p.pu} fill={p.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="mb-3">
                  <h2 className="text-[14px] font-bold text-white">
                    Chassis Mileage vs. DNFs (2026)
                  </h2>
                  <p className="text-[11px] text-white/45">
                    Bars = race km completed · crimson line = total DNFs
                  </p>
                </div>
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={chassisReliability}
                      margin={{ top: 8, right: 12, left: 4, bottom: 20 }}
                    >
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: "#94a3b8", fontSize: 9 }}
                        angle={-25}
                        textAnchor="end"
                        interval={0}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="left"
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        width={46}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tick={{ fill: "#fb7185", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        width={26}
                      />
                      <Tooltip
                        contentStyle={{
                          background: "rgba(7, 13, 25, 0.94)",
                          border: "1px solid rgba(255,255,255,0.14)",
                          borderRadius: 8,
                          backdropFilter: "blur(10px)",
                          boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                          fontSize: 11,
                          color: "#f8fafc",
                        }}
                        labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                        itemStyle={{ color: "#f8fafc" }}
                      />
                      <Bar
                        yAxisId="left"
                        dataKey="mileageKm"
                        name="Mileage (km)"
                        radius={[3, 3, 0, 0]}
                      >
                        {chassisReliability.map((t) => (
                          <Cell key={t.teamId} fill={t.color} />
                        ))}
                      </Bar>
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="dnfs"
                        name="DNFs"
                        stroke="#fb7185"
                        strokeWidth={2}
                        dot={{ r: 3, fill: "#fb7185" }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </div>

            {/* Hardware Grid Cards */}
            <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {constructors.map((c) => {
                const team = TEAMS[c.teamId];
                const logo = getTeamLogo(c.teamId);
                const car = getCarImage(c.teamId);
                const maxKm = Math.max(1, ...constructors.map((x) => x.mileageKm));
                return (
                  <article
                    key={c.teamId}
                    className="relative overflow-hidden rounded-lg border border-white/[0.08] bg-[#0a101d] p-4 transition-colors hover:border-white/25"
                    style={{ borderLeftWidth: 3, borderLeftColor: team.color }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          {logo && (
                            <img
                              src={logo}
                              alt={team.shortName}
                              className="h-5 w-5 object-contain"
                            />
                          )}
                          <h3 className="truncate text-[14px] font-bold text-white">{team.name}</h3>
                        </div>
                        <div className="text-[11px] text-white/55">
                          Chassis:{" "}
                          <span className="font-mono font-semibold text-white">{c.chassis}</span>
                          <span className="mx-1.5 text-white/25">·</span>
                          PU:{" "}
                          <span
                            className="font-semibold"
                            style={{ color: PU_COLORS[team.powerUnit] ?? "#e2e8f0" }}
                          >
                            {team.powerUnit}
                          </span>
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        <div className="text-[9px] uppercase text-white/40">Rank</div>
                        <div className="text-lg font-black text-white">P{c.rank}</div>
                      </div>
                    </div>

                    {car && (
                      <div className="my-2 flex h-16 items-center justify-end">
                        <img
                          src={car}
                          alt={c.chassis}
                          className="h-full max-w-full object-contain opacity-90"
                          loading="lazy"
                        />
                      </div>
                    )}

                    <div className="space-y-1.5 border-t border-white/[0.06] pt-2.5">
                      <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                        <span className="text-white/55">
                          {c.lapsCompleted.toLocaleString()} laps ·{" "}
                          {Math.round(c.mileageKm).toLocaleString()} km
                        </span>
                        <span className={c.dnfs >= 8 ? "text-rose-400" : "text-white/75"}>
                          {c.dnfs} DNFs
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${(c.mileageKm / maxKm) * 100}%`,
                            backgroundColor: team.color,
                          }}
                        />
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          </div>
        )}

        {/* ===================== TAB 3: PIT LANE EFFICIENCY ===================== */}
        {tab === "pit-analytics" && (
          <div className="space-y-4">
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="text-[11px] font-semibold text-white/55">Fastest Team Avg</div>
                <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  {pitEfficiencyKpis.fastestTeam
                    ? `${pitEfficiencyKpis.fastestTeam.avgSec.toFixed(3)}s`
                    : "—"}
                </div>
                <div className="mt-1 text-[11px] text-white/45">
                  {pitEfficiencyKpis.fastestTeam?.name} (pin → pout)
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="text-[11px] font-semibold text-white/55">Highest Pit Loss</div>
                <div className="mt-1 font-mono text-2xl font-bold text-rose-400 tabular-nums">
                  {pitEfficiencyKpis.highest?.pitLossNormal
                    ? `${pitEfficiencyKpis.highest.pitLossNormal.toFixed(1)}s`
                    : "—"}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-white/45">
                  {pitEfficiencyKpis.highest && (
                    <FlagImg
                      circuitId={pitEfficiencyKpis.highest.circuitId}
                      countryCode={pitEfficiencyKpis.highest.countryCode}
                    />
                  )}
                  {pitEfficiencyKpis.highest?.name}
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="text-[11px] font-semibold text-white/55">Largest SC Saving</div>
                <div className="mt-1 font-mono text-2xl font-bold text-amber-300 tabular-nums">
                  {pitEfficiencyKpis.bestSaving?.scSaving
                    ? `-${pitEfficiencyKpis.bestSaving.scSaving.toFixed(1)}s`
                    : "—"}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-white/45">
                  {pitEfficiencyKpis.bestSaving && (
                    <FlagImg
                      circuitId={pitEfficiencyKpis.bestSaving.circuitId}
                      countryCode={pitEfficiencyKpis.bestSaving.countryCode}
                    />
                  )}
                  {pitEfficiencyKpis.bestSaving?.name}
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="text-[11px] font-semibold text-white/55">Circuits Covered</div>
                <div className="mt-1 font-mono text-2xl font-bold text-sky-400 tabular-nums">
                  {pitEfficiencyKpis.coveredCircuits} / {circuitData.length}
                </div>
                <div className="mt-1 text-[11px] text-white/45">Madrid &amp; Bahrain pending</div>
              </div>
            </section>

            {/* Grouped Green vs SC Pit Loss with Country Flags */}
            <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
              <div className="mb-3">
                <h2 className="text-[14px] font-bold text-white">
                  Pit-Lane Time Loss by Circuit: Green Flag vs. Safety Car
                </h2>
                <p className="text-[11px] text-white/45">
                  Green vs. Safety Car race-time loss (21 circuits).
                </p>
              </div>
              <div className="dark-scroll overflow-x-auto">
                <div className="h-[310px] min-w-[680px] sm:h-[340px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={pitLossCircuits}
                      margin={{ top: 10, right: 16, left: 0, bottom: 26 }}
                    >
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis
                        dataKey="round"
                        interval={0}
                        height={36}
                        axisLine={false}
                        tickLine={false}
                        tick={(props) => <FlagAxisTick {...props} lookup={flagLookup} />}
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
                          background: "rgba(7, 13, 25, 0.94)",
                          border: "1px solid rgba(255,255,255,0.14)",
                          borderRadius: 8,
                          backdropFilter: "blur(10px)",
                          boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                          fontSize: 11,
                          color: "#f8fafc",
                        }}
                        labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                        itemStyle={{ color: "#f8fafc" }}
                        labelFormatter={(lbl) => {
                          const c = pitLossCircuits.find((x) => x.round === lbl);
                          return c
                            ? `${c.round} · ${c.name} (SC saving: -${c.scSaving?.toFixed(2)}s)`
                            : String(lbl);
                        }}
                        formatter={(val, name) => [`${Number(val).toFixed(2)}s`, name]}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="pitLossNormal"
                        name="Green-Flag Pit Loss"
                        fill="#e10600"
                        radius={[3, 3, 0, 0]}
                      />
                      <Bar
                        dataKey="pitLossSC"
                        name="Safety Car Pit Loss"
                        fill="#f59e0b"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* Constructor Transit vs Historical Prior */}
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="mb-3">
                  <h2 className="text-[14px] font-bold text-white">
                    Constructor Transit Time: 2026 Avg vs. Historical Prior
                  </h2>
                  <p className="text-[11px] text-white/45">
                    Pit-lane transit (pin → pout); stationary box time —.
                  </p>
                </div>
                <div className="h-[340px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={teamPitComparison}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" horizontal={false} />
                      <XAxis
                        type="number"
                        unit="s"
                        domain={["dataMin - 2", "dataMax + 1"]}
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
                        formatter={(v, name) => [`${Number(v).toFixed(3)}s`, name]}
                        contentStyle={{
                          background: "rgba(7, 13, 25, 0.94)",
                          border: "1px solid rgba(255,255,255,0.14)",
                          borderRadius: 8,
                          backdropFilter: "blur(10px)",
                          boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                          fontSize: 11,
                          color: "#f8fafc",
                        }}
                        labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                        itemStyle={{ color: "#f8fafc" }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="avgSec"
                        name="2026 Avg Transit"
                        radius={[0, 3, 3, 0]}
                        barSize={10}
                      >
                        {teamPitComparison.map((t) => (
                          <Cell key={t.teamId} fill={t.color} />
                        ))}
                      </Bar>
                      <Bar
                        dataKey="histSec"
                        name="Historical Prior"
                        fill="#64748b"
                        radius={[0, 3, 3, 0]}
                        barSize={7}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="mb-3">
                  <h2 className="text-[14px] font-bold text-white">
                    2026 Measured Transit vs. Circuit Historical Baseline
                  </h2>
                  <p className="text-[11px] text-white/45">
                    2026 pin → pout avg vs 1950–2024 baseline.
                  </p>
                </div>
                <div className="dark-scroll overflow-x-auto">
                  <div className="h-[310px] min-w-[640px] sm:h-[340px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={circuitData}
                        margin={{ top: 10, right: 12, left: 0, bottom: 26 }}
                      >
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis
                          dataKey="round"
                          interval={0}
                          height={36}
                          axisLine={false}
                          tickLine={false}
                          tick={(props) => <FlagAxisTick {...props} lookup={flagLookup} />}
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
                            background: "rgba(7, 13, 25, 0.94)",
                            border: "1px solid rgba(255,255,255,0.14)",
                            borderRadius: 8,
                            backdropFilter: "blur(10px)",
                            boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                            fontSize: 11,
                            color: "#f8fafc",
                          }}
                          labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                          itemStyle={{ color: "#f8fafc" }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar
                          dataKey="measuredAvgPit"
                          name="2026 Measured Avg"
                          fill="#38bdf8"
                          radius={[3, 3, 0, 0]}
                        />
                        <Line
                          type="monotone"
                          dataKey="histPitSec"
                          name="Historical Circuit Avg"
                          stroke="#a78bfa"
                          strokeWidth={2}
                          dot={{ r: 2.5, fill: "#a78bfa" }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* ===================== TAB 4: MODEL FORECAST ===================== */}
        {tab === "ml-model" && (
          <div className="space-y-4">
            {/* Calibration Strip */}
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#0a101d] px-4 py-3">
              <div className="flex flex-wrap items-center gap-4 text-[11px]">
                <div>
                  <span className="text-white/45">Model: </span>
                  <span className="font-mono font-bold text-white">{predictions.modelVersion}</span>
                </div>
                <div>
                  <span className="text-white/45">Trained on: </span>
                  <span className="font-mono font-semibold text-sky-300">
                    {predictions.trainingYears}
                  </span>
                </div>
                <div>
                  <span className="text-white/45">Races: </span>
                  <span className="font-mono text-white/85 tabular-nums">
                    {predictions.trainingRacesCount.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-white/45">Results Rows: </span>
                  <span className="font-mono text-white/85 tabular-nums">
                    {predictions.trainingResultsCount.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-white/45">Pit Prior Rows: </span>
                  <span className="font-mono text-white/85 tabular-nums">
                    {predictions.pitEfficiencyRowsUsed.toLocaleString()}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#070d19] p-0.5 text-[10px] font-semibold">
                <button
                  type="button"
                  onClick={() => setForecastMode("grouped")}
                  className={cn(
                    "rounded px-2.5 py-1 transition-colors",
                    forecastMode === "grouped"
                      ? "bg-white/15 text-white"
                      : "text-white/45 hover:text-white",
                  )}
                >
                  Expected vs Actual
                </button>
                <button
                  type="button"
                  onClick={() => setForecastMode("delta")}
                  className={cn(
                    "rounded px-2.5 py-1 transition-colors",
                    forecastMode === "delta"
                      ? "bg-white/15 text-white"
                      : "text-white/45 hover:text-white",
                  )}
                >
                  Delta (Actual − Exp)
                </button>
              </div>
            </section>

            {/* Constructor & Driver Expected vs Actual Charts */}
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <h2 className="text-[14px] font-bold text-white">
                  Constructors:{" "}
                  {forecastMode === "grouped"
                    ? "Expected vs. Actual 2026 Points"
                    : "Performance Delta (Actual − Expected)"}
                </h2>
                <p className="mb-3 text-[11px] text-white/45">
                  Strict pre-2026 baseline compared against realized 2026 championship totals.
                </p>
                <div className="h-[340px]">
                  <ResponsiveContainer width="100%" height="100%">
                    {forecastMode === "grouped" ? (
                      <BarChart
                        data={constructorForecast}
                        margin={{ top: 8, right: 12, left: 0, bottom: 22 }}
                      >
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis
                          dataKey="code"
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={38}
                        />
                        <Tooltip
                          contentStyle={{
                            background: "rgba(7, 13, 25, 0.94)",
                            border: "1px solid rgba(255,255,255,0.14)",
                            borderRadius: 8,
                            backdropFilter: "blur(10px)",
                            boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                            fontSize: 11,
                            color: "#f8fafc",
                          }}
                          labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                          itemStyle={{ color: "#f8fafc" }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar
                          dataKey="expectedPoints"
                          name="ML Expected"
                          fill="#475569"
                          radius={[3, 3, 0, 0]}
                        />
                        <Bar dataKey="actualPoints" name="Actual 2026" radius={[3, 3, 0, 0]}>
                          {constructorForecast.map((c) => (
                            <Cell key={c.teamId} fill={c.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    ) : (
                      <BarChart
                        data={constructorForecast}
                        margin={{ top: 8, right: 12, left: 0, bottom: 22 }}
                      >
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis
                          dataKey="code"
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={40}
                        />
                        <ReferenceLine y={0} stroke="rgba(255,255,255,0.35)" />
                        <Tooltip
                          formatter={(v) => [
                            `${Number(v) >= 0 ? "+" : ""}${Number(v).toFixed(1)} pts`,
                            "Delta",
                          ]}
                          contentStyle={{
                            background: "rgba(7, 13, 25, 0.94)",
                            border: "1px solid rgba(255,255,255,0.14)",
                            borderRadius: 8,
                            backdropFilter: "blur(10px)",
                            boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                            fontSize: 11,
                            color: "#f8fafc",
                          }}
                          labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                          itemStyle={{ color: "#f8fafc" }}
                        />
                        <Bar dataKey="deltaPoints" name="Delta pts" radius={[3, 3, 0, 0]}>
                          {constructorForecast.map((c) => (
                            <Cell
                              key={c.teamId}
                              fill={c.deltaPoints >= 0 ? "#22c55e" : "#f43f5e"}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4">
                <h2 className="text-[14px] font-bold text-white">
                  Top 12 Drivers:{" "}
                  {forecastMode === "grouped"
                    ? "Expected vs. Actual 2026 Points"
                    : "Performance Delta (Actual − Expected)"}
                </h2>
                <p className="mb-3 text-[11px] text-white/45">
                  Over- and under-performers relative to 1950–2025 model expectations.
                </p>
                <div className="h-[340px]">
                  <ResponsiveContainer width="100%" height="100%">
                    {forecastMode === "grouped" ? (
                      <BarChart
                        data={driverForecast}
                        margin={{ top: 8, right: 12, left: 0, bottom: 22 }}
                      >
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis
                          dataKey="code"
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={38}
                        />
                        <Tooltip
                          contentStyle={{
                            background: "rgba(7, 13, 25, 0.94)",
                            border: "1px solid rgba(255,255,255,0.14)",
                            borderRadius: 8,
                            backdropFilter: "blur(10px)",
                            boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                            fontSize: 11,
                            color: "#f8fafc",
                          }}
                          labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                          itemStyle={{ color: "#f8fafc" }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar
                          dataKey="expectedPoints"
                          name="ML Expected"
                          fill="#475569"
                          radius={[3, 3, 0, 0]}
                        />
                        <Bar dataKey="actualPoints" name="Actual 2026" radius={[3, 3, 0, 0]}>
                          {driverForecast.map((d) => (
                            <Cell key={d.code} fill={d.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    ) : (
                      <BarChart
                        data={driverForecast}
                        margin={{ top: 8, right: 12, left: 0, bottom: 22 }}
                      >
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis
                          dataKey="code"
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={40}
                        />
                        <ReferenceLine y={0} stroke="rgba(255,255,255,0.35)" />
                        <Tooltip
                          formatter={(v) => [
                            `${Number(v) >= 0 ? "+" : ""}${Number(v).toFixed(1)} pts`,
                            "Delta",
                          ]}
                          contentStyle={{
                            background: "rgba(7, 13, 25, 0.94)",
                            border: "1px solid rgba(255,255,255,0.14)",
                            borderRadius: 8,
                            backdropFilter: "blur(10px)",
                            boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                            fontSize: 11,
                            color: "#f8fafc",
                          }}
                          labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                          itemStyle={{ color: "#f8fafc" }}
                        />
                        <Bar dataKey="deltaPoints" name="Delta pts" radius={[3, 3, 0, 0]}>
                          {driverForecast.map((d) => (
                            <Cell key={d.code} fill={d.deltaPoints >= 0 ? "#22c55e" : "#f43f5e"} />
                          ))}
                        </Bar>
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </section>
            </div>

            {/* Win Probability Breakdown + Top Driver Delta Ledger */}
            <div className="grid gap-4 lg:grid-cols-12">
              <section className="rounded-lg border border-white/[0.08] bg-[#0a101d] p-4 lg:col-span-7">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-white">
                      Win &amp; Podium Probability Breakdown
                    </h2>
                    {selectedRoundPred && (
                      <p className="text-[11px] text-white/45">
                        SC Risk {selectedRoundPred.safetyCarProbability}% · Optimal Pit Window L
                        {selectedRoundPred.pitWindow.optimalWindowStartLap}–L
                        {selectedRoundPred.pitWindow.optimalWindowEndLap} · Hist Avg Pit{" "}
                        {selectedRoundPred.pitWindow.avgHistoricalPitSec.toFixed(2)}s
                      </p>
                    )}
                  </div>
                  <select
                    aria-label="Select forecast round"
                    value={forecastRound}
                    onChange={(e) => setForecastRound(Number(e.target.value))}
                    className="h-8 rounded-md border border-white/10 bg-[#070d19] px-2.5 text-[11px] text-white outline-none"
                  >
                    {season.rounds.map((r) => (
                      <option key={r.round} value={r.round}>
                        R{String(r.round).padStart(2, "0")} · {r.name.replace(" Grand Prix", "")}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="h-[310px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={winProbChart}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" horizontal={false} />
                      <XAxis
                        type="number"
                        unit="%"
                        domain={[0, 100]}
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="code"
                        width={46}
                        tick={{ fill: "#e2e8f0", fontSize: 11, fontFamily: "monospace" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(v, name) => [`${v}%`, name]}
                        contentStyle={{
                          background: "rgba(7, 13, 25, 0.94)",
                          border: "1px solid rgba(255,255,255,0.14)",
                          borderRadius: 8,
                          backdropFilter: "blur(10px)",
                          boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                          fontSize: 11,
                          color: "#f8fafc",
                        }}
                        labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                        itemStyle={{ color: "#f8fafc" }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="podiumProbability"
                        name="Podium %"
                        fill="rgba(56,189,248,0.28)"
                        radius={[0, 3, 3, 0]}
                        barSize={14}
                      />
                      <Bar dataKey="probability" name="Win %" radius={[0, 3, 3, 0]} barSize={10}>
                        {winProbChart.map((w) => (
                          <Cell key={w.code} fill={w.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="flex flex-col rounded-lg border border-white/[0.08] bg-[#0a101d] lg:col-span-5">
                <div className="border-b border-white/[0.08] px-4 py-3">
                  <h2 className="text-[14px] font-bold text-white">Driver Forecast Accuracy</h2>
                  <p className="text-[11px] text-white/45">Top 12 drivers — Actual vs Expected</p>
                </div>
                <div className="dark-scroll max-h-[340px] overflow-auto">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 bg-[#070d19] text-[10px] font-bold uppercase tracking-wider text-white/45">
                      <tr>
                        <th className="px-3 py-2">Driver</th>
                        <th className="px-2 py-2 text-right">Rank (P→A)</th>
                        <th className="px-2 py-2 text-right">Exp</th>
                        <th className="px-2 py-2 text-right">Act</th>
                        <th className="px-3 py-2 text-right">Delta</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04] font-mono tabular-nums">
                      {driverForecast.map((d) => (
                        <tr key={d.code} className="hover:bg-white/[0.03]">
                          <td className="px-3 py-1.5 font-sans">
                            <div className="flex items-center gap-2">
                              {getDriverImage(d.code) && (
                                <img
                                  src={getDriverImage(d.code)}
                                  alt={d.code}
                                  className="h-5 w-5 rounded-full border border-white/10 object-cover object-top"
                                  loading="lazy"
                                />
                              )}
                              {getTeamLogo(d.teamId as TeamId) && (
                                <img
                                  src={getTeamLogo(d.teamId as TeamId)}
                                  alt={d.teamName}
                                  className="h-3.5 w-3.5 object-contain"
                                  loading="lazy"
                                />
                              )}
                              <span className="font-mono font-bold text-white">{d.code}</span>
                            </div>
                          </td>
                          <td className="px-2 py-1.5 text-right text-white/55">
                            P{d.predictedRank}→<span className="text-white">P{d.actualRank}</span>
                          </td>
                          <td className="px-2 py-1.5 text-right text-white/60">
                            {d.expectedPoints.toFixed(1)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-semibold text-white">
                            {d.actualPoints.toFixed(1)}
                          </td>
                          <td
                            className={cn(
                              "px-3 py-1.5 text-right font-bold",
                              d.deltaPoints >= 0 ? "text-emerald-400" : "text-rose-400",
                            )}
                          >
                            {d.deltaPoints >= 0 ? "+" : ""}
                            {d.deltaPoints.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        )}

        {tab === "pu-elements" && <FiaPuElementsSection />}

        {tab === "tech-upgrades" && <FiaTechUpgradesDashboard />}
      </div>
    </div>
  );
}

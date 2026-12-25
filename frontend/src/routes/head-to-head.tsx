import type * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { getCountryFlag, getDriverImage, getTeamLogo } from "@/lib/assets";
import { TEAMS, type CircuitId, type DriverCode, type TeamId } from "@/lib/data";
import { getDashboardDetails } from "@/lib/data/dashboard-details";
import { getSeason2026Data } from "@/lib/data/season2026";
import { withAlpha } from "@/lib/design-system";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/head-to-head")({
  component: HeadToHead,
  head: () => ({ meta: [{ title: "Head To Head — Grid Pulse" }] }),
});

const season = getSeason2026Data();
const allDrivers = Object.values(season.driverAnalytics).sort((a, b) => b.points - a.points);
const allTeams = Object.values(TEAMS);

type QualiTab = "Combined" | "Qualifying" | "Sprint Qualifying";
type RaceTab = "Combined" | "Race" | "Sprint race";

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: "#070d19",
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

function isLightHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62;
}

function getLogoBadgeClass(_teamId: TeamId): string {
  // Master logos are transparent PNG/SVGs — use a clean dark translucent pill, never a solid white box.
  return "bg-[#070d19]/90 border border-white/20 p-1 backdrop-blur-sm";
}

function sessionMetrics(code: DriverCode) {
  const qualifying = season.rounds.flatMap((round) =>
    getDashboardDetails(round.round).qualifying.filter((row) => row.code === code),
  );
  return {
    q3: qualifying.filter((row) => row.qSegment === 3).length,
    bestQualifying: qualifying.length ? Math.min(...qualifying.map((row) => row.position)) : null,
    sprintPodiums: season.rounds.filter((round) =>
      round.sprintClassification.some((row) => row.code === code && row.position <= 3),
    ).length,
  };
}

function pairScore(
  a: string,
  b: string,
  isQualifying: boolean,
  tab: QualiTab | RaceTab,
): [number, number] {
  let left = 0;
  let right = 0;
  for (const round of season.rounds) {
    const detail = getDashboardDetails(round.round);
    const sessions = isQualifying
      ? [detail.qualifying, detail.sprintQualifying]
      : [round.classification, round.sprintClassification];
    sessions.forEach((rows, i) => {
      if ((tab === "Qualifying" || tab === "Race") && i === 1) return;
      if ((tab === "Sprint Qualifying" || tab === "Sprint race") && i === 0) return;
      const x = rows.find((r) => r.code === a);
      const y = rows.find((r) => r.code === b);
      if (!x || !y || x.position === y.position) return;
      if (x.position < y.position) left++;
      else right++;
    });
  }
  return [left, right];
}

function medianQualiGapSec(a: string, b: string, tab: QualiTab): number | null {
  const diffs: number[] = [];
  for (const round of season.rounds) {
    const detail = getDashboardDetails(round.round);
    const sessions = [detail.qualifying, detail.sprintQualifying];
    sessions.forEach((rows, i) => {
      if (tab === "Qualifying" && i === 1) return;
      if (tab === "Sprint Qualifying" && i === 0) return;
      const x = rows.find((r) => r.code === a);
      const y = rows.find((r) => r.code === b);
      if (!x || !y || x.bestSec == null || y.bestSec == null) return;
      const diff = x.bestSec - y.bestSec;
      // Ignore extreme wet/red-flag outlier laps over 8 seconds
      if (Math.abs(diff) <= 8) {
        diffs.push(diff);
      }
    });
  }
  if (diffs.length === 0) return null;
  diffs.sort((p, q) => p - q);
  const mid = Math.floor(diffs.length / 2);
  return diffs.length % 2 === 0 ? (diffs[mid - 1] + diffs[mid]) / 2 : diffs[mid];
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
          x={-8}
          y={4}
          width={16}
          height={11}
          rx={1.5}
          fill="#0f172a"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth={0.6}
        />
        <image
          href={flag}
          x={-7.5}
          y={4.5}
          width={15}
          height={10}
          preserveAspectRatio="xMidYMid slice"
        />
      </g>
    );
  }

  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={13} textAnchor="middle" fill="#94a3b8" fontSize={8}>
        {key}
      </text>
    </g>
  );
}

function SplitMetricRow({
  label,
  valA,
  valB,
  colorA,
  colorB,
  displayA,
  displayB,
  lowerIsBetter = false,
  showPercent = false,
  isHighlight = false,
}: {
  label: string;
  valA: number;
  valB: number;
  colorA: string;
  colorB: string;
  displayA: string | number;
  displayB: string | number;
  lowerIsBetter?: boolean;
  showPercent?: boolean;
  isHighlight?: boolean;
}) {
  const sum = valA + valB;
  const shareA = sum > 0 ? (valA / sum) * 100 : 50;
  const shareB = sum > 0 ? (valB / sum) * 100 : 50;

  let barWidthA = 50;
  let barWidthB = 50;
  if (sum > 0) {
    const maxVal = Math.max(valA, valB, 1);
    if (lowerIsBetter) {
      // Lower number gets fuller half-bar relative to the worse side
      barWidthA =
        valA === valB ? 75 : valA < valB ? 92 : Math.max(12, (valB / Math.max(valA, 1)) * 92);
      barWidthB =
        valA === valB ? 75 : valB < valA ? 92 : Math.max(12, (valA / Math.max(valB, 1)) * 92);
    } else {
      barWidthA = (valA / maxVal) * 95;
      barWidthB = (valB / maxVal) * 95;
    }
  } else {
    barWidthA = 0;
    barWidthB = 0;
  }

  return (
    <div className="border-t border-white/[0.06] pt-3 first:border-t-0 first:pt-0">
      <div
        className={cn(
          "mb-1.5 text-center text-[11px] font-semibold",
          isHighlight ? "text-[#c084fc]" : "text-slate-200",
        )}
      >
        {label}
      </div>
      <div className="flex items-center gap-2 sm:gap-2.5">
        <div className="flex w-[64px] shrink-0 items-baseline justify-end gap-1.5 tabular-nums sm:w-[86px]">
          {showPercent && sum > 0 && (
            <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">
              {shareA.toFixed(1)}%
            </span>
          )}
          <span
            className="font-mono text-[13px] font-black sm:text-[14px]"
            style={{ color: isHighlight ? "#c084fc" : colorA }}
          >
            {displayA}
          </span>
        </div>

        {/* Centered dual-sided comparison track */}
        <div className="flex h-4 flex-1 items-center rounded bg-white/[0.05] overflow-hidden">
          <div className="flex h-full w-1/2 justify-end border-r border-white/25">
            <div
              className="h-full rounded-l-[2px] transition-[width] duration-500"
              style={{
                width: `${barWidthA}%`,
                background: isHighlight
                  ? "linear-gradient(90deg, #6366f1 0%, #a855f7 100%)"
                  : colorA,
              }}
            />
          </div>
          <div className="flex h-full w-1/2 justify-start">
            <div
              className="h-full rounded-r-[2px] transition-[width] duration-500"
              style={{
                width: `${barWidthB}%`,
                background: isHighlight
                  ? "linear-gradient(90deg, #a855f7 0%, #6366f1 100%)"
                  : colorB,
              }}
            />
          </div>
        </div>

        <div className="flex w-[64px] shrink-0 items-baseline justify-start gap-1.5 tabular-nums sm:w-[86px]">
          <span
            className="font-mono text-[13px] font-black sm:text-[14px]"
            style={{ color: isHighlight ? "#c084fc" : colorB }}
          >
            {displayB}
          </span>
          {showPercent && sum > 0 && (
            <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">
              {shareB.toFixed(1)}%
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function formatSignedValue(v: number): string {
  return v > 0 ? `+${v}` : String(v);
}

interface SignedBarLabelProps {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  value?: number | string;
}

function SignedBarLabel({ x = 0, y = 0, width = 0, height = 0, value }: SignedBarLabelProps) {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return null;
  const nx = Number(x);
  const ny = Number(y);
  const nw = Number(width);
  const nh = Number(height);
  const cx = nx + nw / 2;
  // Recharts passes positive height downwards; for negative bars, y sits at the bottom or top depending on sign.
  const isNeg = num < 0;
  const labelY = isNeg ? Math.max(ny, ny + nh) + 10 : Math.min(ny, ny + nh) - 4;

  return (
    <text
      x={cx}
      y={labelY}
      textAnchor="middle"
      fill="#e2e8f0"
      fontSize={8.5}
      fontWeight={700}
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      {formatSignedValue(num)}
    </text>
  );
}

function HeadToHead() {
  const [driverA, setDriverA] = useState<DriverCode>("ANT");
  const [driverB, setDriverB] = useState<DriverCode>("RUS");
  const [qualiTab, setQualiTab] = useState<QualiTab>("Combined");
  const [raceTab, setRaceTab] = useState<RaceTab>("Combined");
  // CRITICAL: default view shows Popular Comparisons + Teammate H2H split bars first!
  const [showDetail, setShowDetail] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);

  const da = season.driverAnalytics[driverA] ?? allDrivers[0];
  const db = season.driverAnalytics[driverB] ?? allDrivers[1];
  const isSameTeam = da.teamId === db.teamId;
  const colorA = TEAMS[da.teamId].accent || TEAMS[da.teamId].color;
  // Crisp white contrast for 2nd teammate matching Ferrari reference screenshot!
  const colorB = isSameTeam ? "#f1f5f9" : TEAMS[db.teamId].accent || TEAMS[db.teamId].color;

  const teamPairs = useMemo(
    () =>
      allTeams
        .map((team) => {
          const sorted = allDrivers
            .filter((d) => d.teamId === team.id)
            .sort((x, y) => y.starts - x.starts || y.points - x.points);
          return {
            team,
            members: sorted.slice(0, 2),
            extras: sorted.slice(2),
          };
        })
        .filter((p) => p.members.length === 2),
    [],
  );

  const qualiRows = useMemo(
    () =>
      teamPairs
        .map((pair) => {
          const [s1, s2] = pairScore(pair.members[0].code, pair.members[1].code, true, qualiTab);
          const gapSec = medianQualiGapSec(pair.members[0].code, pair.members[1].code, qualiTab);
          const leadDiff = Math.abs(s1 - s2);
          return { ...pair, s1, s2, gapSec, leadDiff };
        })
        .sort((a, b) => b.leadDiff - a.leadDiff || b.s1 + b.s2 - (a.s1 + a.s2)),
    [teamPairs, qualiTab],
  );

  const raceRows = useMemo(
    () =>
      teamPairs
        .map((pair) => {
          const [s1, s2] = pairScore(pair.members[0].code, pair.members[1].code, false, raceTab);
          const leadDiff = Math.abs(s1 - s2);
          return { ...pair, s1, s2, leadDiff };
        })
        .sort((a, b) => b.leadDiff - a.leadDiff || b.s1 + b.s2 - (a.s1 + a.s2)),
    [teamPairs, raceTab],
  );

  const popularComparisons = useMemo(
    () =>
      [
        ["HAM", "LEC"],
        ["ANT", "RUS"],
        ["PER", "BOT"],
        ["NOR", "PIA"],
        ["HAM", "VER"],
        ["ANT", "VER"],
      ]
        .filter(
          ([x, y]) =>
            season.driverAnalytics[x as DriverCode] && season.driverAnalytics[y as DriverCode],
        )
        .map(([x, y]) => [x as DriverCode, y as DriverCode] as const),
    [],
  );

  const circuitByRound = useMemo(() => {
    const map = new Map<string, CircuitId>();
    for (const r of season.rounds) {
      map.set(`R${r.round}`, r.circuitId);
    }
    return map;
  }, []);

  const labelByRound = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of season.rounds) {
      map.set(`R${r.round}`, `R${r.round} · ${r.name}`);
    }
    return map;
  }, []);

  const evolution = useMemo(
    () =>
      season.rounds.map((r, i) => {
        const offA = season.rounds.length - da.pointsByRound.length;
        const offB = season.rounds.length - db.pointsByRound.length;
        const pa = i >= offA ? (da.pointsByRound[i - offA] ?? 0) : 0;
        const pb = i >= offB ? (db.pointsByRound[i - offB] ?? 0) : 0;
        const prevA = i - 1 >= offA ? (da.pointsByRound[i - 1 - offA] ?? 0) : 0;
        const prevB = i - 1 >= offB ? (db.pointsByRound[i - 1 - offB] ?? 0) : 0;
        const cumGap = Math.round((pa - pb) * 10) / 10;
        const roundGap = Math.round((cumGap - (prevA - prevB)) * 10) / 10;
        return {
          round: `R${r.round}`,
          name: r.name.replace(" Grand Prix", ""),
          a: pa,
          b: pb,
          cumGap,
          roundGap,
        };
      }),
    [da, db],
  );

  const qa = useMemo(() => sessionMetrics(da.code), [da.code]);
  const qb = useMemo(() => sessionMetrics(db.code), [db.code]);

  const selectPair = (x: DriverCode, y: DriverCode) => {
    setDriverA(x);
    setDriverB(y);
    setShowDetail(true);
  };

  const handleTeamSelect = (val: string) => {
    if (!val) return;
    const pair = teamPairs.find((p) => p.team.id === val);
    if (pair) {
      selectPair(pair.members[0].code, pair.members[1].code);
    }
  };

  const scrollCarousel = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 310, behavior: "smooth" });
  };

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1680px] space-y-5 px-3 py-4 sm:px-6 sm:py-5">
        {/* Top bar controls */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-white">
              {showDetail
                ? `${isSameTeam ? `${TEAMS[da.teamId].shortName} ` : ""}${da.lastName} vs ${db.lastName} F1 Head-to-Head 2026`
                : "2026 F1 Head-to-Head"}
            </h1>
            {showDetail ? (
              <button
                type="button"
                onClick={() => setShowDetail(false)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0a101d] px-3 py-1 text-[11px] font-semibold text-slate-200 transition-colors hover:border-white/30 hover:text-white"
              >
                <ArrowLeft className="h-3 w-3" />
                2026 Head-to-Head
              </button>
            ) : (
              <p className="mt-0.5 text-[12px] text-slate-400">
                Qualifying, race, and championship comparisons across 2026 drivers.
              </p>
            )}
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <span className="rounded-md border border-white/15 bg-[#0a101d] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-300 tabular-nums">
              Season <span className="text-white">2026</span>
            </span>

            <label className="flex min-w-0 items-center gap-1.5 rounded-md border border-white/15 bg-[#0a101d] px-2.5 py-1 text-[12px] text-slate-400">
              <span className="shrink-0">Team</span>
              <select
                aria-label="Filter by team"
                value={showDetail && isSameTeam ? da.teamId : ""}
                onChange={(e) => handleTeamSelect(e.target.value)}
                className="min-w-0 bg-transparent font-semibold text-white outline-none"
              >
                <option value="" className="bg-[#0a101d] text-slate-200">
                  {showDetail && !isSameTeam ? "Mixed Teams" : "Select"}
                </option>
                {allTeams.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#0a101d] text-slate-100">
                    {t.shortName}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0a101d] px-2.5 py-1 text-[12px] text-slate-400">
              <span>Driver 1</span>
              <select
                aria-label="Driver 1"
                className="bg-transparent font-semibold text-white outline-none"
                value={showDetail ? da.code : ""}
                onChange={(e) => {
                  if (!e.target.value) return;
                  const next = e.target.value as DriverCode;
                  setDriverA(next);
                  if (next === driverB) {
                    const fallback = allDrivers.find((d) => d.code !== next);
                    if (fallback) setDriverB(fallback.code);
                  }
                  setShowDetail(true);
                }}
              >
                <option value="" className="bg-[#0a101d] text-slate-300">
                  Select
                </option>
                {allDrivers.map((d) => (
                  <option
                    key={d.code}
                    value={d.code}
                    disabled={showDetail && d.code === db.code}
                    className="bg-[#0a101d] text-slate-100"
                  >
                    {d.lastName} ({TEAMS[d.teamId].code})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0a101d] px-2.5 py-1 text-[12px] text-slate-400">
              <span>Driver 2</span>
              <select
                aria-label="Driver 2"
                className="bg-transparent font-semibold text-white outline-none"
                value={showDetail ? db.code : ""}
                onChange={(e) => {
                  if (!e.target.value) return;
                  const next = e.target.value as DriverCode;
                  setDriverB(next);
                  if (next === driverA) {
                    const fallback = allDrivers.find((d) => d.code !== next);
                    if (fallback) setDriverA(fallback.code);
                  }
                  setShowDetail(true);
                }}
              >
                <option value="" className="bg-[#0a101d] text-slate-300">
                  Select
                </option>
                {allDrivers.map((d) => (
                  <option
                    key={d.code}
                    value={d.code}
                    disabled={showDetail && d.code === da.code}
                    className="bg-[#0a101d] text-slate-100"
                  >
                    {d.lastName} ({TEAMS[d.teamId].code})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>

        {/* MODE 1 (DEFAULT): Popular Comparisons + Qualifying/Race H2H Teammate Bars */}
        {!showDetail ? (
          <>
            {/* Popular Driver Comparisons carousel */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-bold text-white">Popular Driver Comparisons</h2>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Scroll comparisons left"
                    onClick={() => scrollCarousel(-1)}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-[#0a101d] text-slate-300 transition-colors hover:border-white/30 hover:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Scroll comparisons right"
                    onClick={() => scrollCarousel(1)}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-[#0a101d] text-slate-300 transition-colors hover:border-white/30 hover:text-white"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div ref={carouselRef} className="dark-scroll flex gap-3 overflow-x-auto pb-2 pr-1">
                {popularComparisons.map(([c1, c2]) => {
                  const d1 = season.driverAnalytics[c1];
                  const d2 = season.driverAnalytics[c2];
                  const t1 = TEAMS[d1.teamId];
                  const t2 = TEAMS[d2.teamId];
                  return (
                    <button
                      key={`${c1}-${c2}`}
                      type="button"
                      onClick={() => selectPair(c1, c2)}
                      className="group relative flex min-w-[208px] flex-1 max-w-[280px] flex-col justify-between overflow-hidden rounded-xl border border-white/10 p-3 pb-2.5 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-white/35 hover:shadow-xl"
                      style={{
                        background: `linear-gradient(125deg, ${withAlpha(t1.color, 0.42)} 0%, #091020 50%, ${withAlpha(t2.color, 0.42)} 100%)`,
                      }}
                    >
                      <div className="flex items-end justify-between gap-1">
                        {getDriverImage(c1) ? (
                          <img
                            src={getDriverImage(c1)!}
                            alt={d1.fullName}
                            className="h-[92px] w-[92px] object-contain object-bottom drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)] transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div
                            className="grid h-[76px] w-[76px] place-items-center rounded-xl border border-white/15 bg-black/30 font-mono text-xl font-black tracking-tight text-white shadow-inner"
                            style={{ borderBottom: `3px solid ${t1.color}` }}
                          >
                            {c1}
                          </div>
                        )}
                        <span className="mb-8 select-none text-[28px] font-black italic tracking-tighter text-white drop-shadow">
                          VS
                        </span>
                        {getDriverImage(c2) ? (
                          <img
                            src={getDriverImage(c2)!}
                            alt={d2.fullName}
                            className="h-[92px] w-[92px] object-contain object-bottom drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)] transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div
                            className="grid h-[76px] w-[76px] place-items-center rounded-xl border border-white/15 bg-black/30 font-mono text-xl font-black tracking-tight text-white shadow-inner"
                            style={{ borderBottom: `3px solid ${t2.color}` }}
                          >
                            {c2}
                          </div>
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-1.5 border-t border-white/[0.08] pt-1.5 text-[11px] font-bold text-white">
                        <span className="truncate">{d1.lastName}</span>
                        <span className="shrink-0 font-mono text-[9px] font-semibold text-slate-300">
                          {t1.id === t2.id ? t1.shortName : `${t1.code} vs ${t2.code}`}
                        </span>
                        <span className="truncate">{d2.lastName}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Teammate Qualifying H2H & Race H2H split bars */}
            <section className="grid gap-4 lg:grid-cols-2">
              {/* Qualifying H2H */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-bold text-white">Qualifying H2H</h2>
                    <p className="text-[11px] text-slate-400">
                      With median qualifying lap gap (Δ seconds)
                    </p>
                  </div>
                  <div className="flex flex-wrap rounded-md border border-white/10 bg-[#060a14] p-0.5 text-[10px] sm:text-[11px]">
                    {(["Combined", "Qualifying", "Sprint Qualifying"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setQualiTab(t)}
                        className={cn(
                          "rounded px-2 py-1 font-semibold transition-colors sm:px-2.5",
                          qualiTab === t
                            ? "bg-white/15 text-white"
                            : "text-slate-400 hover:text-white",
                        )}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  {qualiRows.map(({ team, members, extras, s1, s2, gapSec }) => {
                    const m1 = s1 >= s2 ? members[0] : members[1];
                    const m2 = s1 >= s2 ? members[1] : members[0];
                    const w1 = s1 >= s2 ? s1 : s2;
                    const w2 = s1 >= s2 ? s2 : s1;
                    const signedGap = gapSec == null ? null : s1 >= s2 ? gapSec : -gapSec;
                    const pct =
                      w1 + w2 > 0 ? Math.min(82, Math.max(24, (w1 / (w1 + w2)) * 100)) : 50;
                    const logo = getTeamLogo(team.id);
                    const lightBar = isLightHex(team.color);

                    return (
                      <div key={team.id} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => selectPair(m1.code, m2.code)}
                          className="group relative flex h-12 w-full items-center overflow-hidden rounded-lg border border-white/[0.08] text-[13px] font-bold transition-[transform,border-color] duration-200 hover:scale-[1.006] hover:border-white/30"
                        >
                          <div
                            className={cn(
                              "flex h-full items-center gap-2 pl-3 pr-7 transition-[width] duration-300",
                              lightBar ? "text-[#060a14]" : "text-white",
                            )}
                            style={{ width: `${pct}%`, backgroundColor: team.color }}
                          >
                            <span className="font-mono text-[15px] font-black tabular-nums">
                              {w1}
                            </span>
                            <span className="truncate">{m1.lastName}</span>
                            {signedGap != null && (
                              <span
                                className={cn(
                                  "hidden shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums sm:inline-block",
                                  lightBar
                                    ? "bg-black/15 text-[#060a14]"
                                    : "bg-black/30 text-white",
                                )}
                              >
                                {signedGap <= 0
                                  ? `−${Math.abs(signedGap).toFixed(3)}s`
                                  : `+${signedGap.toFixed(3)}s`}
                              </span>
                            )}
                          </div>
                          <div
                            className="flex h-full flex-1 items-center justify-end gap-2.5 pl-7 pr-3 text-white"
                            style={{ backgroundColor: withAlpha(team.color, 0.34) }}
                          >
                            <span className="truncate font-semibold text-white/95">
                              {m2.lastName}
                            </span>
                            <span className="font-mono text-[15px] font-black tabular-nums">
                              {w2}
                            </span>
                          </div>

                          {logo && (
                            <span
                              className={cn(
                                "pointer-events-none absolute top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full shadow-md overflow-hidden",
                                getLogoBadgeClass(team.id),
                              )}
                              style={{ left: `${pct}%` }}
                            >
                              <img
                                src={logo}
                                alt={team.shortName}
                                className="h-full w-full object-contain"
                              />
                            </span>
                          )}
                        </button>

                        {/* Mid-season replacement breakdown if team fielded >2 drivers */}
                        {extras.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 px-1 text-[10px] text-slate-400">
                            <span>Other pairings:</span>
                            {extras.map((ex) => {
                              const [es1, es2] = pairScore(m1.code, ex.code, true, qualiTab);
                              if (es1 + es2 === 0) return null;
                              return (
                                <button
                                  key={ex.code}
                                  type="button"
                                  onClick={() => selectPair(m1.code, ex.code)}
                                  className="rounded border border-white/[0.08] bg-[#070d19] px-1.5 py-0.5 font-mono text-slate-300 transition-colors hover:border-white/25 hover:text-white"
                                >
                                  {m1.lastName} vs {ex.lastName}: {es1}–{es2}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Race H2H */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-bold text-white">Race H2H</h2>
                    <p className="text-[11px] text-slate-400">
                      Grand Prix &amp; Sprint teammate finishes
                    </p>
                  </div>
                  <div className="flex flex-wrap rounded-md border border-white/10 bg-[#060a14] p-0.5 text-[10px] sm:text-[11px]">
                    {(["Combined", "Race", "Sprint race"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setRaceTab(t)}
                        className={cn(
                          "rounded px-2 py-1 font-semibold transition-colors sm:px-2.5",
                          raceTab === t
                            ? "bg-white/15 text-white"
                            : "text-slate-400 hover:text-white",
                        )}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  {raceRows.map(({ team, members, extras, s1, s2 }) => {
                    const m1 = s1 >= s2 ? members[0] : members[1];
                    const m2 = s1 >= s2 ? members[1] : members[0];
                    const w1 = s1 >= s2 ? s1 : s2;
                    const w2 = s1 >= s2 ? s2 : s1;
                    const pct =
                      w1 + w2 > 0 ? Math.min(82, Math.max(24, (w1 / (w1 + w2)) * 100)) : 50;
                    const logo = getTeamLogo(team.id);
                    const lightBar = isLightHex(team.color);

                    return (
                      <div key={team.id} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => selectPair(m1.code, m2.code)}
                          className="group relative flex h-12 w-full items-center overflow-hidden rounded-lg border border-white/[0.08] text-[13px] font-bold transition-[transform,border-color] duration-200 hover:scale-[1.006] hover:border-white/30"
                        >
                          <div
                            className={cn(
                              "flex h-full items-center gap-2.5 px-3.5 transition-[width] duration-300",
                              lightBar ? "text-[#060a14]" : "text-white",
                            )}
                            style={{ width: `${pct}%`, backgroundColor: team.color }}
                          >
                            <span className="font-mono text-[15px] font-black tabular-nums">
                              {w1}
                            </span>
                            <span className="truncate">{m1.lastName}</span>
                          </div>
                          <div
                            className="flex h-full flex-1 items-center justify-end gap-2.5 px-3.5 text-white"
                            style={{ backgroundColor: withAlpha(team.color, 0.34) }}
                          >
                            <span className="truncate font-semibold text-white/95">
                              {m2.lastName}
                            </span>
                            <span className="font-mono text-[15px] font-black tabular-nums">
                              {w2}
                            </span>
                          </div>

                          {logo && (
                            <span
                              className={cn(
                                "pointer-events-none absolute top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full shadow-md overflow-hidden",
                                getLogoBadgeClass(team.id),
                              )}
                              style={{ left: `${pct}%` }}
                            >
                              <img
                                src={logo}
                                alt={team.shortName}
                                className="h-full w-full object-contain"
                              />
                            </span>
                          )}
                        </button>

                        {extras.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 px-1 text-[10px] text-slate-400">
                            <span>Other pairings:</span>
                            {extras.map((ex) => {
                              const [es1, es2] = pairScore(m1.code, ex.code, false, raceTab);
                              if (es1 + es2 === 0) return null;
                              return (
                                <button
                                  key={ex.code}
                                  type="button"
                                  onClick={() => selectPair(m1.code, ex.code)}
                                  className="rounded border border-white/[0.08] bg-[#070d19] px-1.5 py-0.5 font-mono text-slate-300 transition-colors hover:border-white/25 hover:text-white"
                                >
                                  {m1.lastName} vs {ex.lastName}: {es1}–{es2}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        ) : (
          /* MODE 2 (DEDICATED DETAIL): Reference selected-pair comparison view */
          <section className="grid gap-4 lg:grid-cols-[minmax(360px,0.95fr)_minmax(0,1.3fr)]">
            {/* Left panel: Driver Portraits + Balanced Split Metric Bars */}
            <div className="min-w-0 rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 sm:p-5">
              <div className="grid grid-cols-2 gap-4 pb-5 text-center">
                {[
                  { d: da, color: colorA },
                  { d: db, color: colorB },
                ].map(({ d, color }) => {
                  const team = TEAMS[d.teamId];
                  const logo = getTeamLogo(d.teamId);
                  return (
                    <div key={d.code} className="flex flex-col items-center gap-1.5">
                      <div className="relative">
                        <div
                          className="h-24 w-24 overflow-hidden rounded-full border-2"
                          style={{
                            borderColor: color,
                            background: `linear-gradient(180deg, ${withAlpha(team.color, 0.38)} 0%, #070d19 100%)`,
                          }}
                        >
                          {getDriverImage(d.code) ? (
                            <img
                              src={getDriverImage(d.code)!}
                              alt={d.fullName}
                              className="h-full w-full object-contain object-bottom pt-1"
                            />
                          ) : (
                            <div className="grid h-full w-full place-items-center font-mono text-2xl font-black tracking-tight text-white">
                              {d.code}
                            </div>
                          )}
                        </div>
                        {logo && (
                          <span
                            className={cn(
                              "absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full shadow-md overflow-hidden",
                              getLogoBadgeClass(d.teamId),
                            )}
                          >
                            <img
                              src={logo}
                              alt={team.shortName}
                              className="h-full w-full object-contain"
                            />
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[16px] font-extrabold" style={{ color }}>
                        {d.lastName}
                      </div>
                      <div className="text-[11px] font-medium text-slate-400">{team.shortName}</div>
                      <div className="mt-0.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#070d19] px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-200 tabular-nums">
                        <span className="text-slate-400">TMS</span>
                        <span>{d.tms.toFixed(1)}</span>
                        <span className="rounded bg-white/10 px-1 text-[9px] text-white">
                          {d.tmsGrade}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3 border-t border-white/[0.08] pt-4">
                <SplitMetricRow
                  label="Season Performance Score (SPS)"
                  valA={da.sps}
                  valB={db.sps}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={da.sps.toFixed(1)}
                  displayB={db.sps.toFixed(1)}
                  isHighlight
                />
                <SplitMetricRow
                  label="Total Points"
                  valA={da.points}
                  valB={db.points}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={da.points}
                  displayB={db.points}
                  showPercent
                />
                <SplitMetricRow
                  label="Wins"
                  valA={da.wins}
                  valB={db.wins}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={da.wins}
                  displayB={db.wins}
                  showPercent
                />
                <SplitMetricRow
                  label="Podiums"
                  valA={da.podiums}
                  valB={db.podiums}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={da.podiums}
                  displayB={db.podiums}
                  showPercent
                />
                <SplitMetricRow
                  label="Points Finishes"
                  valA={da.pointsFinishes}
                  valB={db.pointsFinishes}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={da.pointsFinishes}
                  displayB={db.pointsFinishes}
                  showPercent
                />
                <SplitMetricRow
                  label="Poles"
                  valA={da.poles}
                  valB={db.poles}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={da.poles}
                  displayB={db.poles}
                  showPercent
                />
                <SplitMetricRow
                  label="Q3 Appearances"
                  valA={qa.q3}
                  valB={qb.q3}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={qa.q3}
                  displayB={qb.q3}
                  showPercent
                />
                <SplitMetricRow
                  label="Best Race Finish"
                  valA={da.bestFinish ?? 25}
                  valB={db.bestFinish ?? 25}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={da.bestFinish ? `P${da.bestFinish}` : "—"}
                  displayB={db.bestFinish ? `P${db.bestFinish}` : "—"}
                  lowerIsBetter
                />
                <SplitMetricRow
                  label="Best Qualifying"
                  valA={qa.bestQualifying ?? 25}
                  valB={qb.bestQualifying ?? 25}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={qa.bestQualifying ? `P${qa.bestQualifying}` : "—"}
                  displayB={qb.bestQualifying ? `P${qb.bestQualifying}` : "—"}
                  lowerIsBetter
                />
                <SplitMetricRow
                  label="Sprint Wins"
                  valA={da.sprintWins}
                  valB={db.sprintWins}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={da.sprintWins}
                  displayB={db.sprintWins}
                />
                <SplitMetricRow
                  label="DNFs / NC"
                  valA={da.dnfs}
                  valB={db.dnfs}
                  colorA={colorA}
                  colorB={colorB}
                  displayA={da.dnfs}
                  displayB={db.dnfs}
                  lowerIsBetter
                />
              </div>
            </div>

            {/* Right panel: Points Evolution + Cumulative Gap + Points Gap Per Round */}
            <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 sm:p-5">
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[15px] font-bold text-white">
                    {da.lastName} vs {db.lastName} points gap
                  </h3>
                  <div className="flex items-center gap-4 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-slate-200">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colorA }} />
                      {da.lastName} ({da.points})
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-200">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colorB }} />
                      {db.lastName} ({db.points})
                    </span>
                  </div>
                </div>
                <div className="dark-scroll h-[240px] w-full overflow-x-auto overflow-y-hidden">
                  <div className="h-full min-w-[500px] sm:min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <LineChart
                        data={evolution}
                        margin={{ top: 8, right: 12, left: 0, bottom: 18 }}
                      >
                        <CartesianGrid stroke="rgba(148,163,184,0.1)" vertical={false} />
                        <XAxis
                          dataKey="round"
                          interval={0}
                          axisLine={{ stroke: "rgba(148,163,184,0.16)" }}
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
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={34}
                        />
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          labelStyle={TOOLTIP_LABEL_STYLE}
                          itemStyle={TOOLTIP_ITEM_STYLE}
                          labelFormatter={(label) =>
                            labelByRound.get(String(label)) ?? String(label)
                          }
                        />
                        <Line
                          type="monotone"
                          dataKey="a"
                          name={da.lastName}
                          stroke={colorA}
                          strokeWidth={2.4}
                          dot={{ r: 2, fill: colorA, strokeWidth: 0 }}
                          activeDot={{ r: 4.5, fill: colorA, stroke: "#060a14", strokeWidth: 1.5 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="b"
                          name={db.lastName}
                          stroke={colorB}
                          strokeWidth={2.4}
                          dot={{ r: 2, fill: colorB, strokeWidth: 0 }}
                          activeDot={{ r: 4.5, fill: colorB, stroke: "#060a14", strokeWidth: 1.5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="border-t border-white/[0.06] pt-4">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Cumulative Gap ({da.code} − {db.code})
                </div>
                <div className="dark-scroll h-[195px] w-full overflow-x-auto overflow-y-hidden">
                  <div className="h-full min-w-[500px] sm:min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={evolution}
                        margin={{ top: 18, right: 12, left: 0, bottom: 18 }}
                      >
                        <CartesianGrid stroke="rgba(148,163,184,0.1)" vertical={false} />
                        <XAxis
                          dataKey="round"
                          interval={0}
                          axisLine={false}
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
                          domain={[
                            (dataMin: number) => Math.min(0, Math.floor(dataMin * 1.18 - 5)),
                            (dataMax: number) => Math.max(0, Math.ceil(dataMax * 1.18 + 5)),
                          ]}
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={36}
                        />
                        <ReferenceLine y={0} stroke="rgba(255,255,255,0.28)" />
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          labelStyle={TOOLTIP_LABEL_STYLE}
                          itemStyle={TOOLTIP_ITEM_STYLE}
                          cursor={{ fill: "rgba(255,255,255,0.04)" }}
                          labelFormatter={(label) =>
                            labelByRound.get(String(label)) ?? String(label)
                          }
                          formatter={(val: number | string) => [
                            `${formatSignedValue(Number(val))} pts`,
                            `${da.code} vs ${db.code}`,
                          ]}
                        />
                        <Bar dataKey="cumGap" name="Cumulative gap" radius={[2, 2, 0, 0]}>
                          {evolution.map((e) => (
                            <Cell key={e.round} fill={e.cumGap >= 0 ? colorA : colorB} />
                          ))}
                          <LabelList dataKey="cumGap" content={<SignedBarLabel />} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="border-t border-white/[0.06] pt-4">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Points Gap Per Round ({da.code} − {db.code})
                </div>
                <div className="dark-scroll h-[180px] w-full overflow-x-auto overflow-y-hidden">
                  <div className="h-full min-w-[500px] sm:min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={evolution}
                        margin={{ top: 18, right: 12, left: 0, bottom: 18 }}
                      >
                        <CartesianGrid stroke="rgba(148,163,184,0.1)" vertical={false} />
                        <XAxis
                          dataKey="round"
                          interval={0}
                          axisLine={false}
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
                          domain={[
                            (dataMin: number) => Math.min(0, Math.floor(dataMin * 1.2 - 4)),
                            (dataMax: number) => Math.max(0, Math.ceil(dataMax * 1.2 + 4)),
                          ]}
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={36}
                        />
                        <ReferenceLine y={0} stroke="rgba(255,255,255,0.28)" />
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          labelStyle={TOOLTIP_LABEL_STYLE}
                          itemStyle={TOOLTIP_ITEM_STYLE}
                          cursor={{ fill: "rgba(255,255,255,0.04)" }}
                          labelFormatter={(label) =>
                            labelByRound.get(String(label)) ?? String(label)
                          }
                          formatter={(val: number | string) => [
                            `${formatSignedValue(Number(val))} pts`,
                            "Round swing",
                          ]}
                        />
                        <Bar dataKey="roundGap" name="Round swing" radius={[2, 2, 0, 0]}>
                          {evolution.map((e) => (
                            <Cell key={e.round} fill={e.roundGap >= 0 ? colorA : colorB} />
                          ))}
                          <LabelList dataKey="roundGap" content={<SignedBarLabel />} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

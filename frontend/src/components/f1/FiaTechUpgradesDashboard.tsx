import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
  Wrench,
} from "lucide-react";
import { getTeamLogo } from "@/lib/assets";
import { TEAMS, type TeamId } from "@/lib/data";
import {
  FIA_CAR_PRESENTATION_ROUNDS,
  type FiaCarPresentationUpdate,
} from "@/lib/data/fia-technical";
import { cn } from "@/lib/utils";

export type CarZoneKey =
  | "front-wing"
  | "front-corner"
  | "cockpit"
  | "sidepods"
  | "floor"
  | "engine-cover"
  | "rear-corner"
  | "diffuser"
  | "rear-wing"
  | "other";

interface CarZoneMeta {
  key: CarZoneKey;
  label: string;
  short: string;
  color: string;
  cx: number;
  cy: number;
}

const CAR_ZONES: readonly CarZoneMeta[] = [
  {
    key: "front-wing",
    label: "Front Wing & Nose",
    short: "FW",
    color: "#38bdf8",
    cx: 105,
    cy: 130,
  },
  {
    key: "front-corner",
    label: "Front Corner & Susp.",
    short: "FC",
    color: "#00d5ff",
    cx: 205,
    cy: 130,
  },
  {
    key: "cockpit",
    label: "Halo, Cockpit & Mirrors",
    short: "CK",
    color: "#a855f7",
    cx: 332,
    cy: 130,
  },
  { key: "sidepods", label: "Sidepods & Cooling", short: "SP", color: "#22c55e", cx: 365, cy: 62 },
  { key: "floor", label: "Floor & Edge", short: "FL", color: "#eab308", cx: 430, cy: 200 },
  {
    key: "engine-cover",
    label: "Engine Cover & Exhaust",
    short: "EC",
    color: "#ff8000",
    cx: 482,
    cy: 130,
  },
  {
    key: "rear-corner",
    label: "Rear Corner & Susp.",
    short: "RC",
    color: "#f97316",
    cx: 590,
    cy: 130,
  },
  { key: "diffuser", label: "Diffuser", short: "DF", color: "#f43f5e", cx: 642, cy: 130 },
  { key: "rear-wing", label: "Rear & Beam Wing", short: "RW", color: "#e10600", cx: 695, cy: 130 },
  { key: "other", label: "Other / Unmapped", short: "OT", color: "#94a3b8", cx: 0, cy: 0 },
];

const ZONE_META_MAP = new Map<CarZoneKey, CarZoneMeta>(CAR_ZONES.map((z) => [z.key, z]));

const DIAGRAM_ZONES = CAR_ZONES.filter((z) => z.key !== "other");

function mapComponentToZone(rawComponent: string): CarZoneKey {
  const c = (rawComponent || "").toLowerCase();
  if (c.includes("front wing") || c.includes("nose")) return "front-wing";
  if (c.includes("front corner") || c.includes("front susp")) return "front-corner";
  if (c.includes("rear wing") || c.includes("beam wing")) return "rear-wing";
  if (c.includes("diffuser")) return "diffuser";
  if (c.includes("rear corner") || c.includes("rear susp") || c.includes("rear impact"))
    return "rear-corner";
  if (c.includes("floor")) return "floor";
  if (
    c.includes("engine cover") ||
    c.includes("coke") ||
    c.includes("exhaust") ||
    c.includes("tailpipe") ||
    c.includes("rv tail") ||
    c === "tail"
  )
    return "engine-cover";
  if (c.includes("sidepod") || c.includes("cooling")) return "sidepods";
  if (c.includes("halo") || c.includes("mirror") || c.includes("roll hoop")) return "cockpit";
  return "other";
}

/** Display-only punctuation & spacing cleanup; never mutates raw JSON or rawText. */
function cleanDisplayText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/^[,;:\-–—.\s]+/, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const DARK_GLASS_TOOLTIP: React.CSSProperties = {
  backgroundColor: "rgba(7, 13, 25, 0.94)",
  border: "1px solid rgba(255, 255, 255, 0.14)",
  borderRadius: "8px",
  backdropFilter: "blur(10px)",
  boxShadow: "0 12px 28px rgba(0, 0, 0, 0.45)",
  color: "#f8fafc",
  fontSize: 11,
  padding: "8px 10px",
};

const TEAM_ORDER: TeamId[] = [
  "mcl",
  "rbr",
  "fer",
  "rb",
  "audi",
  "cad",
  "mer",
  "alp",
  "wil",
  "haas",
  "ast",
];

const SPEEDS = [
  { label: "0.5×", ms: 1600 },
  { label: "1×", ms: 900 },
  { label: "2×", ms: 480 },
] as const;

interface EnrichedUpdate extends FiaCarPresentationUpdate {
  round: number;
  event: string;
  reportDate: string | null;
  reportTime: string | null;
  sourceUrl: string;
  zone: CarZoneKey;
}

export function FiaTechUpgradesDashboard() {
  const [activeRound, setActiveRound] = useState<number>(23);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speedIdx, setSpeedIdx] = useState<number>(1);
  const [teamFilter, setTeamFilter] = useState<TeamId | "all">("all");
  const [selectedZone, setSelectedZone] = useState<CarZoneKey | "all">("all");
  const [hoveredZone, setHoveredZone] = useState<CarZoneKey | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = SPEEDS[speedIdx].ms;
    const id = window.setInterval(() => {
      setActiveRound((prev) => {
        if (prev >= 23) {
          setIsPlaying(false);
          return 23;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isPlaying, speedIdx]);

  // Pre-flatten & zone-tag all genuine FIA upgrade entries once
  const allUpdates = useMemo<EnrichedUpdate[]>(() => {
    const out: EnrichedUpdate[] = [];
    for (const r of FIA_CAR_PRESENTATION_ROUNDS) {
      if (r.status !== "extracted") continue;
      for (const u of r.updates) {
        out.push({
          ...u,
          round: r.round,
          event: r.event,
          reportDate: r.reportDate,
          reportTime: r.reportTime,
          sourceUrl: r.sourceUrl,
          zone: mapComponentToZone(u.component),
        });
      }
    }
    return out;
  }, []);

  const accentColor = teamFilter === "all" ? "#00d5ff" : TEAMS[teamFilter].color;

  // Filtered updates up to activeRound (strictly respects timeline scrubbing — no future leakage!)
  const updatesUpToRound = useMemo(
    () =>
      allUpdates.filter(
        (u) => u.round <= activeRound && (teamFilter === "all" || u.teamId === teamFilter),
      ),
    [allUpdates, activeRound, teamFilter],
  );

  const updatesAtActiveRound = useMemo(
    () => updatesUpToRound.filter((u) => u.round === activeRound),
    [updatesUpToRound, activeRound],
  );

  const activeRoundMeta = useMemo(
    () => FIA_CAR_PRESENTATION_ROUNDS.find((r) => r.round === activeRound) ?? null,
    [activeRound],
  );

  // Per-zone counts (cumulative & active round)
  const zoneCounts = useMemo(() => {
    const cum: Record<CarZoneKey, number> = {
      "front-wing": 0,
      "front-corner": 0,
      cockpit: 0,
      sidepods: 0,
      floor: 0,
      "engine-cover": 0,
      "rear-corner": 0,
      diffuser: 0,
      "rear-wing": 0,
      other: 0,
    };
    const curr: Record<CarZoneKey, number> = { ...cum };
    for (const u of updatesUpToRound) cum[u.zone] += 1;
    for (const u of updatesAtActiveRound) curr[u.zone] += 1;
    return { cum, curr };
  }, [updatesUpToRound, updatesAtActiveRound]);

  const maxZoneCum = useMemo(() => Math.max(1, ...Object.values(zoneCounts.cum)), [zoneCounts.cum]);

  const topZoneMeta = useMemo(() => {
    let best: CarZoneKey = "rear-wing";
    let bestVal = -1;
    for (const z of CAR_ZONES) {
      if (zoneCounts.cum[z.key] > bestVal) {
        bestVal = zoneCounts.cum[z.key];
        best = z.key;
      }
    }
    return { meta: ZONE_META_MAP.get(best)!, count: Math.max(0, bestVal) };
  }, [zoneCounts.cum]);

  // Heatmap matrix: teamId -> round -> count | "missing" | "no_update"
  const heatmapData = useMemo(() => {
    const map = new Map<TeamId, Map<number, number | "missing" | "no_update">>();
    for (const tid of TEAM_ORDER) {
      const rm = new Map<number, number | "missing" | "no_update">();
      for (const r of FIA_CAR_PRESENTATION_ROUNDS) {
        if (r.status === "missing_document") {
          rm.set(r.round, "missing");
          continue;
        }
        const c = r.updates.filter(
          (u) =>
            u.teamId === tid &&
            (selectedZone === "all" || mapComponentToZone(u.component) === selectedZone),
        ).length;
        rm.set(r.round, c > 0 ? c : "no_update");
      }
      map.set(tid, rm);
    }
    return map;
  }, [selectedZone]);

  // Stacked component-wise bar chart data up to activeRound
  const stackedRoundData = useMemo(() => {
    return FIA_CAR_PRESENTATION_ROUNDS.filter((r) => r.round <= activeRound).map((r) => {
      const row: Record<string, string | number> = {
        label: `R${String(r.round).padStart(2, "0")}`,
        event: r.event,
        missing: r.status === "missing_document" ? 1 : 0,
      };
      for (const z of CAR_ZONES) row[z.key] = 0;
      if (r.status === "extracted") {
        for (const u of r.updates) {
          if (teamFilter !== "all" && u.teamId !== teamFilter) continue;
          const z = mapComponentToZone(u.component);
          row[z] = Number(row[z] || 0) + 1;
        }
      }
      return row;
    });
  }, [activeRound, teamFilter]);

  // Cumulative development evolution curve up to activeRound
  const cumulativeCurveData = useMemo(() => {
    let total = 0;
    return FIA_CAR_PRESENTATION_ROUNDS.filter((r) => r.round <= activeRound).map((r) => {
      const roundAdd =
        r.status === "extracted"
          ? r.updates.filter(
              (u) =>
                (teamFilter === "all" || u.teamId === teamFilter) &&
                (selectedZone === "all" || mapComponentToZone(u.component) === selectedZone),
            ).length
          : 0;
      total += roundAdd;
      return {
        label: `R${String(r.round).padStart(2, "0")}`,
        event: r.event,
        cumulative: total,
        added: roundAdd,
        isMissing: r.status === "missing_document",
      };
    });
  }, [activeRound, teamFilter, selectedZone]);

  // Contextual Inspector: shows updates strictly matching selected/hovered zone + activeRound + team
  const effectiveFocusZone = hoveredZone ?? (selectedZone === "all" ? null : selectedZone);
  const inspectorUpdates = useMemo(() => {
    const base = updatesAtActiveRound.length > 0 ? updatesAtActiveRound : updatesUpToRound;
    if (!effectiveFocusZone) return base.slice(0, 12);
    return base.filter((u) => u.zone === effectiveFocusZone).slice(0, 16);
  }, [updatesAtActiveRound, updatesUpToRound, effectiveFocusZone]);

  const handleTogglePlay = () => {
    if (activeRound >= 23 && !isPlaying) {
      setActiveRound(1);
    }
    setIsPlaying((p) => !p);
  };

  const zoneActiveStyle = (key: CarZoneKey) => {
    const cum = zoneCounts.cum[key];
    const curr = zoneCounts.curr[key];
    const isFocus = effectiveFocusZone === key;
    const intensity = cum > 0 ? 0.22 + (cum / maxZoneCum) * 0.65 : 0.06;
    return {
      fill: cum > 0 ? accentColor : "#162032",
      fillOpacity: isFocus ? 0.92 : curr > 0 ? 0.78 : intensity,
      stroke: isFocus ? "#ffffff" : curr > 0 ? accentColor : "rgba(255,255,255,0.22)",
      strokeWidth: isFocus ? 2.4 : curr > 0 ? 1.8 : 1.0,
      hasCurrent: curr > 0,
      cum,
      curr,
    };
  };

  return (
    <div className="space-y-4">
      {/* Top Interactive Timeline & Filter Strip */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Wrench className="h-4.5 w-4.5" style={{ color: accentColor }} />
            <div>
              <h2 className="text-sm font-bold text-white">
                2026 Aero &amp; Car Development Explorer
              </h2>
              <p className="text-[11px] text-white/50">
                Official FIA Car Presentation Submissions · R01–R
                {String(activeRound).padStart(2, "0")} · R16 Bahrain missing document
              </p>
            </div>
          </div>

          {/* Synchronized Team & Component Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value as TeamId | "all")}
              aria-label="Filter development dashboard by team"
              className="rounded-md border border-white/15 bg-[#070d19] px-2.5 py-1.5 text-xs font-semibold text-white outline-none [color-scheme:dark]"
            >
              <option value="all" className="bg-[#0a101d] text-white">
                All 11 Constructors
              </option>
              {TEAM_ORDER.map((tid) => (
                <option key={tid} value={tid} className="bg-[#0a101d] text-white">
                  {TEAMS[tid].shortName}
                </option>
              ))}
            </select>

            <select
              value={selectedZone}
              onChange={(e) => setSelectedZone(e.target.value as CarZoneKey | "all")}
              aria-label="Filter development dashboard by car component"
              className="rounded-md border border-white/15 bg-[#070d19] px-2.5 py-1.5 text-xs font-semibold text-white outline-none [color-scheme:dark]"
            >
              <option value="all" className="bg-[#0a101d] text-white">
                All Components
              </option>
              {CAR_ZONES.map((z) => (
                <option key={z.key} value={z.key} className="bg-[#0a101d] text-white">
                  {z.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Coordinated Season Timeline Scrubber */}
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveRound((r) => Math.max(1, r - 1));
              }}
              aria-label="Previous round"
              className="grid h-8 w-8 place-items-center rounded-md border border-white/15 bg-[#070d19] text-white/80 transition-colors hover:border-white/30 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? "Pause development timeline" : "Play development timeline"}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-white transition-colors"
              style={{
                borderColor: isPlaying ? accentColor : "rgba(255,255,255,0.2)",
                backgroundColor: isPlaying ? `${accentColor}26` : "#070d19",
              }}
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveRound((r) => Math.min(23, r + 1));
              }}
              aria-label="Next round"
              className="grid h-8 w-8 place-items-center rounded-md border border-white/15 bg-[#070d19] text-white/80 transition-colors hover:border-white/30 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveRound(1);
              }}
              aria-label="Reset timeline to R01"
              className="grid h-8 w-8 place-items-center rounded-md border border-white/15 bg-[#070d19] text-white/60 transition-colors hover:border-white/30 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="min-w-[180px] flex-1">
            <div className="mb-1 flex items-center justify-between text-[10px] font-mono">
              <span className="font-bold text-white">
                R{String(activeRound).padStart(2, "0")} ·{" "}
                {activeRoundMeta?.event ?? `Round ${activeRound}`}
                {activeRoundMeta?.status === "missing_document" ? (
                  <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                    Missing Doc
                  </span>
                ) : null}
              </span>
              <span className="text-white/50">{activeRoundMeta?.reportDate ?? "No document"}</span>
            </div>
            <input
              type="range"
              min={1}
              max={23}
              step={1}
              value={activeRound}
              onChange={(e) => {
                setIsPlaying(false);
                setActiveRound(Number(e.target.value));
              }}
              aria-label="Scrub season development round"
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-[#00d5ff]"
            />
          </div>

          <div className="flex items-center gap-1 rounded-md border border-white/10 bg-[#070d19] p-0.5 text-[10px] font-mono font-bold">
            {SPEEDS.map((sp, i) => (
              <button
                key={sp.label}
                type="button"
                onClick={() => setSpeedIdx(i)}
                className={cn(
                  "rounded px-2 py-1 transition-colors",
                  speedIdx === i ? "bg-white/15 text-white" : "text-white/45 hover:text-white",
                )}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Animated KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">
            Cumulative to R{String(activeRound).padStart(2, "0")}
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-white tabular-nums transition-opacity duration-200">
            {updatesUpToRound.length}
          </div>
          <div className="text-[10px] text-white/45">
            {teamFilter === "all" ? "All 11 teams" : TEAMS[teamFilter].shortName}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">
            Declared at R{String(activeRound).padStart(2, "0")}
          </div>
          <div
            className="mt-1 font-mono text-2xl font-black tabular-nums transition-colors duration-200"
            style={{ color: accentColor }}
          >
            {activeRoundMeta?.status === "missing_document" ? "—" : updatesAtActiveRound.length}
          </div>
          <div className="text-[10px] text-white/45">
            {activeRoundMeta?.status === "missing_document"
              ? "Missing FIA PDF"
              : `${activeRoundMeta?.noUpdatesSubmitted.length ?? 0} explicit no-update teams`}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">
            Most Updated Zone
          </div>
          <div className="mt-1 truncate text-base font-extrabold text-white">
            {topZoneMeta.count > 0 ? topZoneMeta.meta.label : "—"}
          </div>
          <div className="font-mono text-[10px] text-white/45">
            {topZoneMeta.count} cumulative declarations
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">
            Data Coverage
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-white tabular-nums">22 / 23</div>
          <div className="text-[10px] text-amber-300/80">R16 Bahrain missing doc</div>
        </div>
      </div>

      {/* Centerpiece Row: Interactive SVG F1 Car Diagram + Contextual Upgrade Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 xl:col-span-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-white/80">
                Interactive Upgrade Blueprint (Plan View)
              </h3>
              <p className="text-[10px] text-white/45">
                Hover or click any aero zone to inspect official FIA declarations · glowing rings
                indicate R{String(activeRound).padStart(2, "0")} updates
              </p>
            </div>
            {selectedZone !== "all" && (
              <button
                type="button"
                onClick={() => setSelectedZone("all")}
                className="rounded border border-white/15 bg-[#070d19] px-2 py-0.5 text-[10px] font-semibold text-white/75 hover:text-white"
              >
                Clear Zone
              </button>
            )}
          </div>

          <div className="relative flex items-center justify-center rounded-lg border border-white/[0.06] bg-[#060a14] p-2 sm:p-4">
            <svg
              viewBox="0 0 780 260"
              className="h-auto w-full max-w-[760px] select-none"
              role="img"
              aria-label="Interactive F1 car component upgrade map"
            >
              {/* Subtle engineering grid */}
              <defs>
                <pattern id="eng-grid" width="26" height="26" patternUnits="userSpaceOnUse">
                  <path
                    d="M 26 0 L 0 0 0 26"
                    fill="none"
                    stroke="rgba(255,255,255,0.035)"
                    strokeWidth="0.7"
                  />
                </pattern>
              </defs>
              <rect width="780" height="260" fill="url(#eng-grid)" rx="8" />

              {/* Centerline */}
              <line
                x1="36"
                y1="130"
                x2="744"
                y2="130"
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="4 4"
              />

              {/* Wheels (non-interactive context silhouettes) */}
              <g fill="#0c1322" stroke="rgba(255,255,255,0.22)" strokeWidth="1.4">
                <rect x="166" y="24" width="76" height="36" rx="7" />
                <rect x="166" y="200" width="76" height="36" rx="7" />
                <rect x="540" y="20" width="84" height="42" rx="8" />
                <rect x="540" y="198" width="84" height="42" rx="8" />
              </g>

              {/* FLOOR & EDGE */}
              {(() => {
                const st = zoneActiveStyle("floor");
                return (
                  <g
                    className="cursor-pointer transition-opacity duration-200"
                    onMouseEnter={() => setHoveredZone("floor")}
                    onMouseLeave={() => setHoveredZone(null)}
                    onClick={() => setSelectedZone((z) => (z === "floor" ? "all" : "floor"))}
                  >
                    <path
                      d="M 265 54 L 542 46 L 542 214 L 265 206 L 248 182 L 248 78 Z"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity * 0.45}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                      style={{ transition: reducedMotion ? "none" : "all 240ms ease" }}
                    />
                  </g>
                );
              })()}

              {/* SIDEPODS & COOLING (symmetric top & bottom) */}
              {(() => {
                const st = zoneActiveStyle("sidepods");
                return (
                  <g
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredZone("sidepods")}
                    onMouseLeave={() => setHoveredZone(null)}
                    onClick={() => setSelectedZone((z) => (z === "sidepods" ? "all" : "sidepods"))}
                  >
                    <path
                      d="M 284 74 C 310 56, 390 54, 466 80 L 466 102 L 292 102 Z"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                      style={{ transition: reducedMotion ? "none" : "all 240ms ease" }}
                    />
                    <path
                      d="M 284 186 C 310 204, 390 206, 466 180 L 466 158 L 292 158 Z"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                      style={{ transition: reducedMotion ? "none" : "all 240ms ease" }}
                    />
                  </g>
                );
              })()}

              {/* FRONT CORNER & SUSPENSION */}
              {(() => {
                const st = zoneActiveStyle("front-corner");
                return (
                  <g
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredZone("front-corner")}
                    onMouseLeave={() => setHoveredZone(null)}
                    onClick={() =>
                      setSelectedZone((z) => (z === "front-corner" ? "all" : "front-corner"))
                    }
                  >
                    <line
                      x1="202"
                      y1="60"
                      x2="232"
                      y2="112"
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth + 3}
                      strokeLinecap="round"
                    />
                    <line
                      x1="202"
                      y1="200"
                      x2="232"
                      y2="148"
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth + 3}
                      strokeLinecap="round"
                    />
                    <rect
                      x="184"
                      y="62"
                      width="36"
                      height="16"
                      rx="4"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                    />
                    <rect
                      x="184"
                      y="182"
                      width="36"
                      height="16"
                      rx="4"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                    />
                  </g>
                );
              })()}

              {/* REAR CORNER & SUSPENSION */}
              {(() => {
                const st = zoneActiveStyle("rear-corner");
                return (
                  <g
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredZone("rear-corner")}
                    onMouseLeave={() => setHoveredZone(null)}
                    onClick={() =>
                      setSelectedZone((z) => (z === "rear-corner" ? "all" : "rear-corner"))
                    }
                  >
                    <line
                      x1="582"
                      y1="62"
                      x2="554"
                      y2="112"
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth + 3}
                      strokeLinecap="round"
                    />
                    <line
                      x1="582"
                      y1="198"
                      x2="554"
                      y2="148"
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth + 3}
                      strokeLinecap="round"
                    />
                    <rect
                      x="564"
                      y="64"
                      width="36"
                      height="16"
                      rx="4"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                    />
                    <rect
                      x="564"
                      y="180"
                      width="36"
                      height="16"
                      rx="4"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                    />
                  </g>
                );
              })()}

              {/* FRONT WING & NOSE */}
              {(() => {
                const st = zoneActiveStyle("front-wing");
                return (
                  <g
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredZone("front-wing")}
                    onMouseLeave={() => setHoveredZone(null)}
                    onClick={() =>
                      setSelectedZone((z) => (z === "front-wing" ? "all" : "front-wing"))
                    }
                  >
                    <path
                      d="M 88 26 L 128 32 L 136 228 L 88 234 L 78 130 Z"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                      style={{ transition: reducedMotion ? "none" : "all 240ms ease" }}
                    />
                    <path
                      d="M 102 114 L 284 102 L 284 158 L 102 146 Z"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                      style={{ transition: reducedMotion ? "none" : "all 240ms ease" }}
                    />
                  </g>
                );
              })()}

              {/* COCKPIT, HALO & MIRRORS */}
              {(() => {
                const st = zoneActiveStyle("cockpit");
                return (
                  <g
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredZone("cockpit")}
                    onMouseLeave={() => setHoveredZone(null)}
                    onClick={() => setSelectedZone((z) => (z === "cockpit" ? "all" : "cockpit"))}
                  >
                    <rect
                      x="284"
                      y="102"
                      width="104"
                      height="56"
                      rx="22"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                      style={{ transition: reducedMotion ? "none" : "all 240ms ease" }}
                    />
                    <ellipse
                      cx="336"
                      cy="130"
                      rx="24"
                      ry="14"
                      fill="#060a14"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="1.2"
                    />
                  </g>
                );
              })()}

              {/* ENGINE COVER & EXHAUST */}
              {(() => {
                const st = zoneActiveStyle("engine-cover");
                return (
                  <g
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredZone("engine-cover")}
                    onMouseLeave={() => setHoveredZone(null)}
                    onClick={() =>
                      setSelectedZone((z) => (z === "engine-cover" ? "all" : "engine-cover"))
                    }
                  >
                    <path
                      d="M 388 102 L 580 118 L 606 130 L 580 142 L 388 158 Z"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                      style={{ transition: reducedMotion ? "none" : "all 240ms ease" }}
                    />
                  </g>
                );
              })()}

              {/* DIFFUSER */}
              {(() => {
                const st = zoneActiveStyle("diffuser");
                return (
                  <g
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredZone("diffuser")}
                    onMouseLeave={() => setHoveredZone(null)}
                    onClick={() => setSelectedZone((z) => (z === "diffuser" ? "all" : "diffuser"))}
                  >
                    <rect
                      x="616"
                      y="92"
                      width="40"
                      height="76"
                      rx="6"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                      style={{ transition: reducedMotion ? "none" : "all 240ms ease" }}
                    />
                  </g>
                );
              })()}

              {/* REAR & BEAM WING */}
              {(() => {
                const st = zoneActiveStyle("rear-wing");
                return (
                  <g
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredZone("rear-wing")}
                    onMouseLeave={() => setHoveredZone(null)}
                    onClick={() =>
                      setSelectedZone((z) => (z === "rear-wing" ? "all" : "rear-wing"))
                    }
                  >
                    <rect
                      x="668"
                      y="54"
                      width="46"
                      height="152"
                      rx="6"
                      fill={st.fill}
                      fillOpacity={st.fillOpacity}
                      stroke={st.stroke}
                      strokeWidth={st.strokeWidth}
                      style={{ transition: reducedMotion ? "none" : "all 240ms ease" }}
                    />
                  </g>
                );
              })()}

              {/* Hotspot Counters & Pulse Rings for Active Round Updates */}
              {DIAGRAM_ZONES.map((z) => {
                const cum = zoneCounts.cum[z.key];
                const curr = zoneCounts.curr[z.key];
                if (cum === 0) return null;
                return (
                  <g
                    key={z.key}
                    className="pointer-events-none"
                    transform={`translate(${z.cx}, ${z.cy})`}
                  >
                    {curr > 0 && !reducedMotion && (
                      <circle r="15" fill="none" stroke={accentColor} strokeWidth="1.5">
                        <animate
                          attributeName="r"
                          values="10;22"
                          dur="1.4s"
                          repeatCount="indefinite"
                        />
                        <animate
                          attributeName="opacity"
                          values="0.85;0"
                          dur="1.4s"
                          repeatCount="indefinite"
                        />
                      </circle>
                    )}
                    <circle
                      r="10.5"
                      fill="#070d19"
                      stroke={curr > 0 ? accentColor : "rgba(255,255,255,0.4)"}
                      strokeWidth={curr > 0 ? 1.8 : 1.1}
                    />
                    <text
                      y="3.5"
                      textAnchor="middle"
                      fill="#f8fafc"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {cum}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Zone Legend Chips (including honest Other / Unmapped) */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {CAR_ZONES.map((z) => {
              const cum = zoneCounts.cum[z.key];
              const active = selectedZone === z.key;
              return (
                <button
                  key={z.key}
                  type="button"
                  onMouseEnter={() => setHoveredZone(z.key)}
                  onMouseLeave={() => setHoveredZone(null)}
                  onClick={() => setSelectedZone((prev) => (prev === z.key ? "all" : z.key))}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-semibold transition-colors",
                    active
                      ? "border-white/40 bg-white/15 text-white"
                      : "border-white/[0.08] bg-[#070d19] text-white/65 hover:border-white/25 hover:text-white",
                  )}
                >
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: z.color }}
                  />
                  <span>{z.label}</span>
                  <span className="font-mono text-white/90 tabular-nums">{cum}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Contextual Upgrade Inspector (Only populates on selection / hover / active round) */}
        <div className="flex flex-col rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 xl:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
            <div className="min-w-0">
              <h3 className="truncate text-xs font-bold uppercase tracking-wider text-white/85">
                {effectiveFocusZone
                  ? ZONE_META_MAP.get(effectiveFocusZone)?.label
                  : `R${String(activeRound).padStart(2, "0")} Declared Submissions`}
              </h3>
              <p className="text-[10px] text-white/45">
                Official FIA descriptions &amp; source links
              </p>
            </div>
            {activeRoundMeta?.status === "extracted" && (
              <a
                href={activeRoundMeta.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded border border-white/15 bg-[#070d19] px-2 py-1 text-[10px] font-semibold text-sky-300 hover:border-sky-400/50"
              >
                FIA PDF <ExternalLink className="h-2.5 w-2.5" />
              </a>
            )}
          </div>

          {activeRoundMeta?.status === "missing_document" && !effectiveFocusZone ? (
            <div className="grid flex-1 place-items-center rounded-lg border border-amber-500/30 bg-amber-500/10 p-6 text-center text-xs text-amber-200">
              R{String(activeRound).padStart(2, "0")} {activeRoundMeta.event}: Missing FIA Car
              Presentation PDF (HTTP 404). No upgrades are fabricated.
            </div>
          ) : inspectorUpdates.length === 0 ? (
            <div className="grid flex-1 place-items-center rounded-lg border border-white/[0.06] bg-[#070d19] p-6 text-center text-xs text-white/45">
              No declared upgrades match the current round, team, and component selection.
            </div>
          ) : (
            <div className="dark-scroll max-h-[340px] space-y-2 overflow-y-auto pr-1">
              {inspectorUpdates.map((u, idx) => {
                const t = u.teamId ? TEAMS[u.teamId] : null;
                const logo = u.teamId ? getTeamLogo(u.teamId) : undefined;
                return (
                  <div
                    key={`${u.round}-${u.team}-${u.itemNumber}-${idx}`}
                    className="rounded-lg border border-white/[0.07] bg-[#070d19] p-3 text-xs transition-colors hover:border-white/20"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {logo && (
                          <img
                            src={logo}
                            alt=""
                            className="h-3.5 w-3.5 shrink-0 object-contain"
                            loading="lazy"
                          />
                        )}
                        <span
                          className="truncate font-bold"
                          style={{ color: t?.accent || t?.color || "#f8fafc" }}
                        >
                          {t?.shortName ?? u.team}
                        </span>
                        <span className="font-mono text-[9px] text-white/40">
                          R{String(u.round).padStart(2, "0")}
                        </span>
                      </div>
                      <a
                        href={u.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 text-sky-300 hover:text-sky-200"
                        title="Open FIA source PDF"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-white">
                        {cleanDisplayText(u.component)}
                      </span>
                      {u.reason && (
                        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] text-white/65">
                          {cleanDisplayText(u.reason)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-white/65">
                      {cleanDisplayText(u.description)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Team × Grand Prix Upgrade Heatmap */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white/80">
              Constructor × Grand Prix Upgrade Heatmap
            </h3>
            <p className="text-[10px] text-white/45">
              Click any cell to jump timeline &amp; filter constructor · amber cells mark missing
              FIA document (R16)
            </p>
          </div>
          <div className="flex items-center gap-3 text-[10px] text-white/50">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#131b2c]" />
              No updates
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-amber-500/30 ring-1 ring-amber-400/50" />
              Missing doc
            </span>
          </div>
        </div>

        <div className="dark-scroll overflow-x-auto pb-1">
          <table className="w-full min-w-[760px] border-separate border-spacing-[2px] text-[9px]">
            <thead>
              <tr>
                <th className="w-28 px-1.5 py-1 text-left font-bold uppercase text-white/45">
                  Team
                </th>
                {FIA_CAR_PRESENTATION_ROUNDS.map((r) => (
                  <th
                    key={r.round}
                    className={cn(
                      "px-0.5 py-1 text-center font-mono transition-colors",
                      r.round === activeRound
                        ? "rounded-t bg-white/15 font-bold text-white"
                        : r.status === "missing_document"
                          ? "text-amber-300/80"
                          : "text-white/45",
                    )}
                  >
                    R{r.round}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TEAM_ORDER.map((tid) => {
                const t = TEAMS[tid];
                const logo = getTeamLogo(tid);
                const rowMap = heatmapData.get(tid);
                const dimmed = teamFilter !== "all" && teamFilter !== tid;
                return (
                  <tr
                    key={tid}
                    className={cn("transition-opacity duration-200", dimmed && "opacity-35")}
                  >
                    <td className="px-1.5 py-0.5">
                      <button
                        type="button"
                        onClick={() => setTeamFilter((prev) => (prev === tid ? "all" : tid))}
                        className="flex items-center gap-1.5 text-left text-[10px] font-semibold text-white/85 hover:text-white"
                      >
                        {logo && (
                          <img src={logo} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
                        )}
                        <span className="truncate">{t.shortName}</span>
                      </button>
                    </td>
                    {FIA_CAR_PRESENTATION_ROUNDS.map((r) => {
                      const val = rowMap?.get(r.round) ?? "no_update";
                      const isFuture = r.round > activeRound;
                      const isCurrCol = r.round === activeRound;
                      if (val === "missing") {
                        return (
                          <td
                            key={r.round}
                            title={`R${r.round} ${r.event} · Missing FIA document`}
                            className={cn(
                              "h-6 rounded-[3px] border border-amber-500/35 bg-amber-500/15 text-center font-mono text-[8px] text-amber-300",
                              isFuture && "opacity-30",
                            )}
                          >
                            —
                          </td>
                        );
                      }
                      const count = val === "no_update" ? 0 : val;
                      const bgOpacity = count === 0 ? 0 : Math.min(0.95, 0.25 + count * 0.14);
                      return (
                        <td key={r.round} className="p-0">
                          <button
                            type="button"
                            onClick={() => {
                              setIsPlaying(false);
                              setActiveRound(r.round);
                              setTeamFilter(tid);
                            }}
                            title={`R${r.round} ${r.event} · ${t.shortName}: ${count === 0 ? "No updates submitted" : `${count} update${count === 1 ? "" : "s"}`}`}
                            style={{
                              backgroundColor: count > 0 ? t.color : "#131b2c",
                              opacity: isFuture ? 0.22 : count > 0 ? bgOpacity : 0.75,
                              transition: reducedMotion ? "none" : "opacity 200ms ease",
                            }}
                            className={cn(
                              "grid h-6 w-full place-items-center rounded-[3px] font-mono text-[9px] font-bold text-white hover:ring-1 hover:ring-white/60",
                              isCurrCol && "ring-1 ring-white/80",
                            )}
                          >
                            {count > 0 ? count : ""}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Charts Row: Component-Wise Stacked Bars + Cumulative Development Curve */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/80">
            Component-Wise Upgrades by Round
          </h3>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stackedRoundData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#94a3b8", fontSize: 9 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.05)" }}
                  contentStyle={DARK_GLASS_TOOLTIP}
                  labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                  itemStyle={{ color: "#f8fafc", padding: "1px 0" }}
                />
                {CAR_ZONES.map((z) => (
                  <Bar
                    key={z.key}
                    dataKey={z.key}
                    name={z.label}
                    stackId="a"
                    fill={z.color}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/80">
            Cumulative Development Curve
          </h3>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={cumulativeCurveData}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="cum-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={accentColor} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={accentColor} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#94a3b8", fontSize: 9 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={DARK_GLASS_TOOLTIP}
                  labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                  itemStyle={{ color: "#f8fafc" }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulative"
                  name="Cumulative Declared Updates"
                  stroke={accentColor}
                  strokeWidth={2.2}
                  fill="url(#cum-grad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

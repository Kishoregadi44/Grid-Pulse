// Real coordinate-calibrated Track Map driven by genuine ~7.58 Hz (X, Y) telemetry
// projected into the circuit's own `corners.json` (`TrackX`, `TrackY`, `Rotation`) frame.
// Static circuit outline & corner labels are memoized separately so moving cars never
// re-reconcile the geometry.
import { memo, useCallback, useMemo, useState } from "react";
import { Crosshair } from "lucide-react";
import { computeRotatedBounds, mapRawXYWithRotatedBounds } from "@/lib/replay-clock";
import type { TrackOutlineData } from "@/lib/data/season2026";
import type { DriverCode } from "@/lib/data";
import { cn } from "@/lib/utils";

export interface LiveTrackMarker {
  code: DriverCode;
  name?: string;
  teamName?: string;
  position?: number;
  x: number;
  y: number;
  color: string;
  emphasis?: "leader" | "selected";
}

interface LiveTrackVectorMapProps {
  outline: TrackOutlineData | null;
  circuitName: string;
  markers: LiveTrackMarker[];
  flagColor?: string;
  isLoadingPositions?: boolean;
  onSelectDriver?: (code: DriverCode) => void;
  /** Optional driver code to center/zoom on when Follow is enabled. */
  followCode?: DriverCode | null;
}

interface ProjectedCorner {
  number: number;
  x: number;
  y: number;
}

interface ProjectedMarker extends LiveTrackMarker {
  xPct: number;
  yPct: number;
}

/** Tightly rescale rotated points to fill the 0..100 viewBox cleanly with small padding. */
function tightenBounds(
  rb: NonNullable<ReturnType<typeof computeRotatedBounds>>,
  pad = 4.5,
): {
  points: Array<{ x: number; y: number }>;
  toTight: (xPct: number, yPct: number) => { x: number; y: number };
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of rb.pointsPct) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const usable = 100 - pad * 2;
  const scale = Math.min(usable / spanX, usable / spanY);

  const toTight = (xPct: number, yPct: number) => ({
    x: 50 + (xPct - cx) * scale,
    y: 50 + (yPct - cy) * scale,
  });

  return {
    points: rb.pointsPct.map((p) => toTight(p.x, p.y)),
    toTight,
  };
}

/** Project corners.json numbers, pushing slightly outward and dropping overlapping labels. */
function buildCornerLabels(
  outline: TrackOutlineData | null,
  rb: NonNullable<ReturnType<typeof computeRotatedBounds>>,
  toTight: (xPct: number, yPct: number) => { x: number; y: number },
): ProjectedCorner[] {
  const rawCorners = outline?.corners;
  if (!rawCorners || rawCorners.length === 0) return [];

  const placed: ProjectedCorner[] = [];
  const minDistSq = 5.4 * 5.4;

  for (const c of rawCorners) {
    const p = mapRawXYWithRotatedBounds(c.x, c.y, rb);
    const t = toTight(p.xPct, p.yPct);
    // Nudge slightly away from circuit centroid so labels sit outside the asphalt line
    const dx = t.x - 50;
    const dy = t.y - 50;
    const len = Math.hypot(dx, dy) || 1;
    const lx = Math.max(3, Math.min(97, t.x + (dx / len) * 2.8));
    const ly = Math.max(4, Math.min(96, t.y + (dy / len) * 2.8));

    let overlaps = false;
    for (const prev of placed) {
      const ex = lx - prev.x;
      const ey = ly - prev.y;
      if (ex * ex + ey * ey < minDistSq) {
        overlaps = true;
        break;
      }
    }
    if (!overlaps) {
      placed.push({ number: c.number, x: lx, y: ly });
    }
  }
  return placed;
}

const TrackOutlineLayer = memo(function TrackOutlineLayer({
  pathD,
  startX,
  startY,
  flagColor,
  corners,
}: {
  pathD: string;
  startX: number | undefined;
  startY: number | undefined;
  flagColor: string;
  corners: ProjectedCorner[];
}) {
  return (
    <g>
      {/* Outer asphalt halo */}
      <path
        d={pathD}
        fill="none"
        stroke="rgba(148,163,184,0.16)"
        strokeWidth="3.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Main circuit line */}
      <path
        d={pathD}
        fill="none"
        stroke="rgba(226,232,240,0.72)"
        strokeWidth="1.45"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Flag status accent line */}
      {flagColor && flagColor !== "#38bdf8" && (
        <path
          d={pathD}
          fill="none"
          stroke={flagColor}
          strokeWidth="0.95"
          strokeDasharray="2.4 2.4"
          opacity={0.82}
        />
      )}
      {/* Corner numbers from corners.json (de-cluttered) */}
      {corners.map((c, idx) => (
        <text
          key={`${c.number}-${idx}`}
          x={c.x.toFixed(1)}
          y={c.y.toFixed(1)}
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(148,163,184,0.68)"
          fontSize="2.2"
          fontWeight="600"
          className="pointer-events-none select-none font-mono"
          style={{ paintOrder: "stroke", stroke: "#050b16", strokeWidth: 0.7 }}
        >
          {c.number}
        </text>
      ))}
      {/* Start/Finish marker */}
      {startX != null && startY != null && (
        <circle
          cx={startX}
          cy={startY}
          r={1.15}
          fill="#ef4444"
          stroke="#ffffff"
          strokeWidth="0.4"
        />
      )}
    </g>
  );
});

const TrackMarkerDot = memo(function TrackMarkerDot({
  code,
  xPct,
  yPct,
  color,
  emphasis,
  isHovered,
  onSelectDriver,
  onHover,
}: {
  code: DriverCode;
  xPct: number;
  yPct: number;
  color: string;
  emphasis?: "leader" | "selected";
  isHovered: boolean;
  onSelectDriver?: (code: DriverCode) => void;
  onHover: (code: DriverCode | null) => void;
}) {
  const isSel = emphasis === "selected";
  const isLead = emphasis === "leader";
  const r = isSel ? 2.55 : isHovered ? 2.3 : isLead ? 2.05 : 1.5;

  return (
    <g
      transform={`translate(${xPct.toFixed(2)}, ${yPct.toFixed(2)})`}
      onClick={onSelectDriver ? () => onSelectDriver(code) : undefined}
      onMouseEnter={() => onHover(code)}
      onMouseLeave={() => onHover(null)}
      className={onSelectDriver ? "cursor-pointer" : "cursor-default"}
    >
      {/* Generous invisible hit area for hovering/clicking */}
      <circle r={4.2} fill="transparent" />
      {(isSel || isLead || isHovered) && (
        <circle r={r + 1.35} fill={color} opacity={isHovered ? 0.36 : 0.26} />
      )}
      <circle
        r={r}
        fill={color}
        stroke={isSel || isHovered ? "#ffffff" : isLead ? "#facc15" : "#020617"}
        strokeWidth={isSel || isHovered ? 0.65 : 0.38}
      />
      {(isSel || isLead || isHovered) && (
        <text
          y={-(r + 1.25)}
          textAnchor="middle"
          fill="#f8fafc"
          fontSize="2.75"
          fontWeight="800"
          className="pointer-events-none select-none font-mono"
          style={{ paintOrder: "stroke", stroke: "#020617", strokeWidth: 0.9 }}
        >
          {code}
        </text>
      )}
    </g>
  );
});

export const LiveTrackVectorMap = memo(function LiveTrackVectorMap({
  outline,
  circuitName,
  markers,
  flagColor = "#38bdf8",
  isLoadingPositions = false,
  onSelectDriver,
  followCode = null,
}: LiveTrackVectorMapProps) {
  const [hoveredCode, setHoveredCode] = useState<DriverCode | null>(null);
  const [followEnabled, setFollowEnabled] = useState(false);

  const handleHover = useCallback((code: DriverCode | null) => {
    setHoveredCode(code);
  }, []);

  const geometry = useMemo(() => {
    const rb = computeRotatedBounds(outline);
    if (!rb || rb.pointsPct.length < 3) return null;
    const tight = tightenBounds(rb, 5);
    const pathD =
      tight.points
        .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`)
        .join(" ") + " Z";
    const corners = buildCornerLabels(outline, rb, tight.toTight);
    return { rb, toTight: tight.toTight, pathD, startPt: tight.points[0], corners };
  }, [outline]);

  const projectedMarkers = useMemo<ProjectedMarker[]>(() => {
    if (!geometry || markers.length === 0) return [];
    return markers.map((m) => {
      const p = mapRawXYWithRotatedBounds(m.x, m.y, geometry.rb);
      const t = geometry.toTight(p.xPct, p.yPct);
      return { ...m, xPct: t.x, yPct: t.y };
    });
  }, [markers, geometry]);

  const activeFollowTarget = useMemo(() => {
    if (!followEnabled) return null;
    if (followCode) {
      const found = projectedMarkers.find((m) => m.code === followCode);
      if (found) return found;
    }
    return (
      projectedMarkers.find((m) => m.emphasis === "selected") ??
      projectedMarkers.find((m) => m.emphasis === "leader") ??
      null
    );
  }, [followEnabled, followCode, projectedMarkers]);

  const hoveredMarker = useMemo(
    () => (hoveredCode ? (projectedMarkers.find((m) => m.code === hoveredCode) ?? null) : null),
    [hoveredCode, projectedMarkers],
  );

  // Subtle zoomed follow viewBox centered on the active car (2.15x zoom)
  const viewBox = useMemo(() => {
    if (!activeFollowTarget) return "0 0 100 100";
    const span = 46;
    const half = span / 2;
    const vx = Math.max(0, Math.min(100 - span, activeFollowTarget.xPct - half));
    const vy = Math.max(0, Math.min(100 - span, activeFollowTarget.yPct - half));
    return `${vx.toFixed(2)} ${vy.toFixed(2)} ${span} ${span}`;
  }, [activeFollowTarget]);

  const canFollow = projectedMarkers.some(
    (m) => m.emphasis === "selected" || m.emphasis === "leader",
  );

  return (
    <div className="relative h-full w-full overflow-hidden rounded-b-lg bg-[#050b16]">
      {/* Subtle tactical grid backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(148,163,184,0.25) 1px, transparent 0)",
          backgroundSize: "18px 18px",
        }}
      />

      {geometry ? (
        <svg
          viewBox={viewBox}
          preserveAspectRatio="xMidYMid meet"
          className="relative z-10 h-full w-full p-1"
          role="img"
          aria-label={`${circuitName} live track map`}
        >
          <TrackOutlineLayer
            pathD={geometry.pathD}
            startX={geometry.startPt?.x}
            startY={geometry.startPt?.y}
            flagColor={flagColor}
            corners={geometry.corners}
          />
          {projectedMarkers.map((m) => (
            <TrackMarkerDot
              key={m.code}
              code={m.code}
              xPct={m.xPct}
              yPct={m.yPct}
              color={m.color}
              emphasis={m.emphasis}
              isHovered={hoveredCode === m.code}
              onSelectDriver={onSelectDriver}
              onHover={handleHover}
            />
          ))}
        </svg>
      ) : (
        <div className="grid h-full w-full place-items-center text-[11px] text-white/45">
          {circuitName}
        </div>
      )}

      {/* Compact Follow-Car Toggle */}
      {geometry && canFollow && (
        <button
          type="button"
          onClick={() => setFollowEnabled((v) => !v)}
          className={cn(
            "absolute bottom-2 right-2 z-20 inline-flex items-center gap-1 rounded border px-2 py-1 text-[9px] font-bold uppercase tracking-wider transition-colors",
            followEnabled
              ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
              : "border-white/15 bg-[#070d19]/90 text-white/65 hover:border-white/30 hover:text-white",
          )}
          title={followEnabled ? "Reset full circuit view" : "Follow selected driver"}
        >
          <Crosshair className="h-3 w-3" />
          {followEnabled && activeFollowTarget ? `Follow ${activeFollowTarget.code}` : "Follow"}
        </button>
      )}

      {/* Hover Tooltip */}
      {hoveredMarker && (
        <div className="pointer-events-none absolute left-2.5 top-2 z-20 flex items-center gap-2 rounded border border-white/15 bg-[#070d19]/95 px-2.5 py-1.5 text-[10px] shadow-lg">
          <span className="h-5 w-1 rounded-full" style={{ backgroundColor: hoveredMarker.color }} />
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              {hoveredMarker.position != null && (
                <span className="font-mono font-bold text-white/60 tabular-nums">
                  P{hoveredMarker.position}
                </span>
              )}
              <span className="font-mono font-black text-white">{hoveredMarker.code}</span>
              {hoveredMarker.name && (
                <span className="font-medium text-white/80">{hoveredMarker.name}</span>
              )}
            </div>
            {hoveredMarker.teamName && (
              <div className="text-[9px] text-white/45">{hoveredMarker.teamName}</div>
            )}
          </div>
        </div>
      )}

      {isLoadingPositions && (
        <div className="pointer-events-none absolute right-2.5 top-2 z-20 rounded border border-white/15 bg-[#070d19]/90 px-2 py-0.5 text-[9px] font-medium text-white/75">
          Syncing cars…
        </div>
      )}
    </div>
  );
});

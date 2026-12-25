// TrackMap — the real circuit map image with optional overlays: percentage-
// positioned driver markers, track annotations (start/finish, pit lane, DRS
// zones) and a sector legend. Coordinates are supplied by the caller because
// the raster maps carry no embedded geometry.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { getCircuitMap } from "@/lib/assets";
import { F1_COLORS, SECTOR_COLORS } from "./theme";
import type { Circuit, DriverCode } from "@/lib/data";

export interface TrackMarker {
  code: DriverCode;
  /** Horizontal position as a percentage of width (0–100). */
  xPct: number;
  /** Vertical position as a percentage of height (0–100). */
  yPct: number;
  color: string;
  /** Visual emphasis: the race leader or the user-selected driver. */
  emphasis?: "leader" | "selected";
}

export type TrackAnnotationKind = "startFinish" | "pitLane" | "drs";

export interface TrackAnnotation {
  kind: TrackAnnotationKind;
  label: string;
  xPct: number;
  yPct: number;
}

export interface TrackMapProps {
  circuit: Circuit;
  markers?: TrackMarker[];
  annotations?: TrackAnnotation[];
  /** Show the S1/S2/S3 sector legend. */
  showSectors?: boolean;
  className?: string;
}

const ANNOTATION_STYLE: Record<TrackAnnotationKind, { color: string; bg: string }> = {
  startFinish: { color: "#ffffff", bg: "rgba(255,30,30,0.85)" },
  pitLane: { color: "#000000", bg: "rgba(255,214,10,0.9)" },
  drs: { color: "#000000", bg: "rgba(34,197,94,0.9)" },
};

export const TrackMap = memo(function TrackMap({
  circuit,
  markers = [],
  annotations = [],
  showSectors = false,
  className,
}: TrackMapProps) {
  const map = getCircuitMap(circuit.id);
  return (
    <div className={cn("relative overflow-hidden rounded-md bg-black/40", className)}>
      {map ? (
        <img
          src={map}
          alt={`${circuit.name} layout`}
          loading="lazy"
          className="h-full w-full object-contain p-3 opacity-90 [filter:invert(1)_brightness(1.4)]"
        />
      ) : (
        <div className="grid h-full w-full place-items-center text-[11px] text-white/40">
          {circuit.name}
        </div>
      )}

      {annotations.map((a) => {
        const style = ANNOTATION_STYLE[a.kind];
        return (
          <span
            key={`${a.kind}-${a.label}`}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-[8px] font-black tracking-wide"
            style={{
              left: `${a.xPct}%`,
              top: `${a.yPct}%`,
              color: style.color,
              background: style.bg,
            }}
            title={a.label}
          >
            {a.label}
          </span>
        );
      })}

      {markers.map((m) => (
        <div
          key={m.code}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${m.xPct}%`, top: `${m.yPct}%`, zIndex: m.emphasis ? 2 : 1 }}
        >
          <span
            className={cn(
              "grid place-items-center rounded-full font-black text-white transition-shadow",
              m.emphasis ? "h-6 w-6 text-[8px] ring-2" : "h-5 w-5 text-[8px] ring-2 ring-white/80",
            )}
            style={{
              background: m.color,
              ...(m.emphasis === "leader" && {
                boxShadow: `0 0 12px ${F1_COLORS.fastest}`,
                borderColor: F1_COLORS.fastest,
              }),
              ...(m.emphasis === "selected" && { boxShadow: `0 0 12px ${F1_COLORS.racingRed}` }),
            }}
            title={m.code}
          >
            {m.emphasis ? m.code : m.code.slice(0, 1)}
          </span>
        </div>
      ))}

      {showSectors && (
        <div className="absolute right-3 top-3 space-y-1 rounded-md border border-white/10 bg-black/60 p-2 text-[10px]">
          {SECTOR_COLORS.map((color, i) => (
            <div key={i} className="flex items-center gap-2">
              <span
                className="inline-block h-2 w-3 rounded-sm"
                style={{ background: color }}
                aria-hidden="true"
              />
              SECTOR {i + 1}
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

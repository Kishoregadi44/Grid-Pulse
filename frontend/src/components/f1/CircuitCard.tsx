// CircuitCard — circuit map plus its key geometry (length, laps, corners, DRS
// zones, race distance, lap record). Used for the Next Race and circuit briefs.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { formatDistance } from "@/lib/format";
import type { Circuit } from "@/lib/data";
import { TrackMap } from "./TrackMap";
import { MiniStat } from "./MiniStat";

export interface CircuitCardProps {
  circuit: Circuit;
  /** Optional round number badge. */
  round?: number;
  /** Show the editorial technical note beneath the stats. */
  showNotes?: boolean;
  className?: string;
}

export const CircuitCard = memo(function CircuitCard({
  circuit,
  round,
  showNotes = false,
  className,
}: CircuitCardProps) {
  return (
    <div className={cn("space-y-3", className)}>
      <TrackMap circuit={circuit} className="h-40" />
      <div>
        <div className="flex items-center gap-2">
          <span className="mono rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-white/70">
            {circuit.countryCode}
          </span>
          <span className="text-base font-extrabold tracking-tight">{circuit.name}</span>
          {round != null && (
            <span className="mono ml-auto text-[10px] text-white/45">R{round}</span>
          )}
        </div>
        <div className="text-xs text-white/55">
          {circuit.locality}, {circuit.country}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <MiniStat label="Length" value={formatDistance(circuit.lengthKm)} />
        <MiniStat label="Laps" value={circuit.laps} />
        <MiniStat label="Corners" value={circuit.corners} />
        <MiniStat label="DRS Zones" value={circuit.drsZones} />
        <MiniStat label="Distance" value={formatDistance(circuit.raceDistanceKm)} />
        <MiniStat label="Lap Record" value={circuit.lapRecord} />
      </div>
      {showNotes && (
        <p className="text-[11px] leading-relaxed text-white/55">{circuit.technicalNotes}</p>
      )}
    </div>
  );
});

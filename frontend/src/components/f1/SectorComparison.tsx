// SectorComparison — per-sector time comparison between two drivers, colouring
// the faster time in each sector. Sector times are strings ("27.612").
import { memo } from "react";
import { cn } from "@/lib/utils";
import { F1_COLORS } from "./theme";

export interface SectorRow {
  label: string;
  /** Sector time for driver A, seconds string e.g. "27.612". */
  timeA: string;
  /** Sector time for driver B (optional single-driver mode). */
  timeB?: string;
}

export interface SectorComparisonProps {
  sectors: readonly SectorRow[];
  labelA?: string;
  labelB?: string;
  className?: string;
}

/** Parse a "SS.mmm" sector string to a number; NaN sorts as slower. */
function toSeconds(value: string): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

export const SectorComparison = memo(function SectorComparison({
  sectors,
  labelA = "A",
  labelB = "B",
  className,
}: SectorComparisonProps) {
  const hasB = sectors.some((s) => s.timeB != null);
  return (
    <table className={cn("w-full text-[11px]", className)}>
      <thead className="text-[9px] uppercase tracking-wider text-white/45">
        <tr>
          <th className="py-1 text-left">SECTOR</th>
          <th className="py-1 text-right">{labelA}</th>
          {hasB && <th className="py-1 text-right">{labelB}</th>}
        </tr>
      </thead>
      <tbody className="mono">
        {sectors.map((s) => {
          const a = toSeconds(s.timeA);
          const b = s.timeB != null ? toSeconds(s.timeB) : Number.POSITIVE_INFINITY;
          const aFaster = a <= b;
          return (
            <tr key={s.label} className="border-t border-white/5">
              <td className="py-1 text-left text-white/55">{s.label}</td>
              <td
                className="py-1 text-right font-semibold"
                style={{ color: hasB && aFaster ? F1_COLORS.fastest : undefined }}
              >
                {s.timeA}
              </td>
              {hasB && (
                <td
                  className="py-1 text-right font-semibold"
                  style={{ color: !aFaster ? F1_COLORS.fastest : undefined }}
                >
                  {s.timeB}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
});

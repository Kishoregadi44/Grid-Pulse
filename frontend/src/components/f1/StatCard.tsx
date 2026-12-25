// StatCard — restrained metric tile for highlights and telemetry summary strips.
import { memo, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  label: string;
  /** The dominant value — rendered large and mono. */
  value: ReactNode;
  /** Optional unit suffix (e.g. "PTS", "°C"). */
  unit?: string;
  /** Optional secondary line beneath the value. */
  sub?: ReactNode;
  icon?: ReactNode;
  /** Accent color applied to the value (defaults to white). */
  accent?: string;
  className?: string;
}

export const StatCard = memo(function StatCard({
  label,
  value,
  unit,
  sub,
  icon,
  accent,
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 overflow-hidden rounded-lg border border-white/[0.08] bg-[#101319] p-3",
        className,
      )}
    >
      {icon && <div className="shrink-0">{icon}</div>}
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-white/55">
          {label}
        </div>
        <div className="mt-0.5 flex items-baseline gap-1 overflow-hidden">
          <span
            className="mono truncate text-xl font-bold"
            style={accent ? { color: accent } : undefined}
          >
            {value}
          </span>
          {unit && <span className="shrink-0 text-[10px] font-semibold text-white/50">{unit}</span>}
        </div>
        {sub != null && <div className="mt-0.5 truncate text-[11px] text-white/55">{sub}</div>}
      </div>
    </div>
  );
});

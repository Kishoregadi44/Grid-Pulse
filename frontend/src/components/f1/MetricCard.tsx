import { cn } from "@/lib/utils";

export interface MetricCardProps {
  label: string;
  value: string | number;
  sub?: string;
  accent?: string;
  className?: string;
}

export function MetricCard({ label, value, sub, accent, className }: MetricCardProps) {
  return (
    <div
      className={cn(
        "flex flex-col justify-center rounded-lg border border-white/[0.08] bg-[#101319] px-3 py-2.5",
        className,
      )}
    >
      <div className="mb-1 truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-white/55">
        {label}
      </div>
      <div
        className="mono truncate text-lg font-bold text-white"
        style={accent ? { color: accent } : undefined}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-white/55">{sub}</div>}
    </div>
  );
}

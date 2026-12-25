import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface KpiCardTrend {
  value: string;
  positive: boolean;
}

export interface KpiCardProps {
  title: string;
  value: string | number;
  sub?: string;
  icon?: LucideIcon;
  trend?: KpiCardTrend;
  accent?: string;
  className?: string;
}

export function KpiCard({ title, value, sub, icon: Icon, trend, accent, className }: KpiCardProps) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[#101319] p-3.5",
        className,
      )}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/55">
          {title}
        </div>
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-white/35" aria-hidden="true" />}
      </div>
      <div
        className="mono text-2xl font-bold tracking-tight text-white"
        style={accent ? { color: accent } : undefined}
      >
        {value}
      </div>
      {sub && <div className="mt-1 truncate text-[11px] text-white/55">{sub}</div>}
      {trend && (
        <div
          className={cn(
            "mono mt-1.5 text-[11px] font-semibold",
            trend.positive ? "text-[#22c55e]" : "text-[#ef4444]",
          )}
        >
          {trend.positive ? "▲" : "▼"} {trend.value}
        </div>
      )}
    </div>
  );
}

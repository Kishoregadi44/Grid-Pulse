import type { ReactNode } from "react";
import { Filter } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FilterBarProps {
  children?: ReactNode;
  /** Optional right-aligned actions (e.g. Export CSV, Reset). */
  actions?: ReactNode;
  /** Optional label next to the filter icon. */
  label?: string;
  className?: string;
}

export function FilterBar({ children, actions, label = "FILTERS", className }: FilterBarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-lg border border-white/[0.08] bg-[#101319] p-3",
        className,
      )}
    >
      <div className="flex shrink-0 items-center gap-2 border-r border-white/[0.08] pr-4 text-white/55">
        <Filter className="h-3.5 w-3.5 text-[#e10600]" aria-hidden="true" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em]">{label}</span>
      </div>
      <div className="flex flex-1 flex-wrap items-center gap-2.5">{children}</div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

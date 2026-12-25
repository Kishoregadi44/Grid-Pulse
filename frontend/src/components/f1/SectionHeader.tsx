// SectionHeader — a standalone uppercase label row for sub-sections inside a
// Panel (where a full Panel header is not wanted).
import { memo, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SectionHeaderProps {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export const SectionHeader = memo(function SectionHeader({
  title,
  icon,
  action,
  className,
}: SectionHeaderProps) {
  return (
    <div className={cn("mb-2 flex items-center justify-between", className)}>
      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
        {icon}
        {title}
      </div>
      {action}
    </div>
  );
});

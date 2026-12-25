// Panel — standard flat pit-wall card container.
import { memo, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { LiveStatusBadge } from "./LiveStatusBadge";

export interface PanelProps {
  /** Small uppercase panel title. */
  title?: string;
  /** Optional leading icon node (e.g. a Lucide icon). */
  icon?: ReactNode;
  /** Right-aligned header content; overrides the `live` badge when provided. */
  action?: ReactNode;
  /** Show a live badge in the header (ignored if `action` is set). */
  live?: boolean;
  /** Use the subtler `panel-muted` surface instead of `panel`. */
  muted?: boolean;
  /** Extra classes for the outer section. */
  className?: string;
  /** Extra classes for the header row. */
  headerClassName?: string;
  children: ReactNode;
}

/** Reusable pit-wall card container. */
export const Panel = memo(function Panel({
  title,
  icon,
  action,
  live = false,
  muted = false,
  className,
  headerClassName,
  children,
}: PanelProps) {
  const hasHeader = Boolean(title || icon || action || live);
  return (
    <section className={cn(muted ? "panel-muted" : "panel", "p-4", className)}>
      {hasHeader && (
        <header className={cn("mb-3 flex items-center justify-between gap-2", headerClassName)}>
          <div className="flex min-w-0 items-center gap-2 text-balance text-[11px] font-semibold uppercase tracking-[0.08em] text-white/65">
            {icon}
            <span className="truncate">{title}</span>
          </div>
          {action ?? (live ? <LiveStatusBadge /> : null)}
        </header>
      )}
      {children}
    </section>
  );
});

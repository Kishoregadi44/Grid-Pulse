import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Panel } from "./Panel";

export interface ChartContainerProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  height?: number | string;
  className?: string;
  action?: ReactNode;
}

export function ChartContainer({
  title,
  subtitle,
  icon,
  children,
  height = 300,
  className,
  action,
}: ChartContainerProps) {
  return (
    <Panel title={title} icon={icon} action={action} className={cn("min-w-0", className)}>
      {subtitle && <p className="-mt-1 mb-3 text-[11px] text-white/55">{subtitle}</p>}
      <div className="w-full min-w-0" style={{ height }}>
        {children}
      </div>
    </Panel>
  );
}

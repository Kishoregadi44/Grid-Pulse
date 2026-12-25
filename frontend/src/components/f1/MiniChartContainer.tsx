// MiniChartContainer — a fixed-height, responsive wrapper for any Recharts
// chart, with an optional title and legend. Centralizes the dark-theme chart
// chrome so individual charts stay declarative.
import { memo, type ReactNode } from "react";
import { ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { SectionHeader } from "./SectionHeader";

export interface ChartLegendItem {
  label: string;
  color: string;
}

export interface MiniChartContainerProps {
  title?: string;
  icon?: ReactNode;
  /** Chart height in pixels. */
  height?: number;
  legend?: ChartLegendItem[];
  /** A single Recharts chart element (e.g. <LineChart>...). */
  children: ReactNode;
  className?: string;
}

export const MiniChartContainer = memo(function MiniChartContainer({
  title,
  icon,
  height = 160,
  legend,
  children,
  className,
}: MiniChartContainerProps) {
  return (
    <div className={className}>
      {title && <SectionHeader title={title} icon={icon} />}
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {children as React.ReactElement}
        </ResponsiveContainer>
      </div>
      {legend && legend.length > 0 && (
        <div className="mt-2 flex flex-wrap justify-center gap-4 text-[10px]">
          {legend.map((item) => (
            <span key={item.label} className="flex items-center gap-1.5 text-white/70">
              <span
                className="h-2 w-3 rounded-sm"
                style={{ background: item.color }}
                aria-hidden="true"
              />
              {item.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
});

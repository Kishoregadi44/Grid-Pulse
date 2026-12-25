// LapComparison — a two-driver line chart over a shared X axis (lap trace or
// lap-time series). Thin lines, dark tooltip, responsive — the standard compare
// chart. Data uses the ChannelPoint shape {x, a, b} from the data layer.
import { memo } from "react";
import { Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import type { ChannelPoint } from "@/lib/data";
import { F1_COLORS } from "./theme";
import { MiniChartContainer } from "./MiniChartContainer";

export interface LapComparisonProps {
  title?: string;
  data: readonly ChannelPoint[];
  labelA: string;
  labelB: string;
  colorA?: string;
  colorB?: string;
  height?: number;
  className?: string;
}

export const LapComparison = memo(function LapComparison({
  title,
  data,
  labelA,
  labelB,
  colorA = F1_COLORS.telemetry,
  colorB = F1_COLORS.rival,
  height = 160,
  className,
}: LapComparisonProps) {
  return (
    <MiniChartContainer
      title={title}
      height={height}
      className={className}
      legend={[
        { label: labelA, color: colorA },
        { label: labelB, color: colorB },
      ]}
    >
      <LineChart data={data as ChannelPoint[]} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
        <XAxis dataKey="x" hide />
        <YAxis hide domain={["auto", "auto"]} />
        <Tooltip
          contentStyle={{
            background: "#121212",
            border: "1px solid #333",
            fontSize: 11,
            borderRadius: 6,
          }}
          labelStyle={{ color: "rgba(255,255,255,0.6)" }}
        />
        <Line
          dot={false}
          type="monotone"
          dataKey="a"
          name={labelA}
          stroke={colorA}
          strokeWidth={1.5}
          isAnimationActive={false}
        />
        <Line
          dot={false}
          type="monotone"
          dataKey="b"
          name={labelB}
          stroke={colorB}
          strokeWidth={1.5}
          isAnimationActive={false}
        />
      </LineChart>
    </MiniChartContainer>
  );
});

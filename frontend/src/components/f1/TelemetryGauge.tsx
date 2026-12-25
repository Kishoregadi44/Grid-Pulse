// TelemetryGauge — a circular progress gauge for a single scalar (fuel, ERS,
// brake temp…). Pure SVG; the arc animates via a stroke transition only.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { F1_COLORS } from "./theme";

export interface TelemetryGaugeProps {
  label: string;
  value: number;
  /** Maximum value the gauge represents. */
  max?: number;
  unit?: string;
  color?: string;
  /** Gauge diameter in pixels. */
  size?: number;
  className?: string;
}

export const TelemetryGauge = memo(function TelemetryGauge({
  label,
  value,
  max = 100,
  unit,
  color = F1_COLORS.telemetry,
  size = 96,
  className,
}: TelemetryGaugeProps) {
  const radius = (size - 12) / 2;
  const circumference = 2 * Math.PI * radius;
  const fraction = Math.max(0, Math.min(1, value / max));
  const dash = circumference * fraction;

  return (
    <div className={cn("inline-flex flex-col items-center", className)}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          className="-rotate-90"
          role="img"
          aria-label={`${label}: ${value}${unit ?? ""}`}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="6"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
            className="transition-[stroke-dasharray] duration-500 ease-out motion-reduce:transition-none"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="mono text-lg font-black leading-none">{Math.round(value)}</span>
          {unit && <span className="text-[9px] text-white/55">{unit}</span>}
        </div>
      </div>
      <span className="mt-1 text-[10px] uppercase tracking-widest text-white/55">{label}</span>
    </div>
  );
});

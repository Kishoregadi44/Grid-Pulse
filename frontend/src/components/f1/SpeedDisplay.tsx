// SpeedDisplay & CockpitTelemetryGauge — dominant speed/gear/RPM readouts
// with RPM shift lights and curved-arc Throttle (green) / Brake (red) gauges.
import { memo, useId } from "react";
import { cn } from "@/lib/utils";
import { RPM_LED } from "./theme";

export interface SpeedDisplayProps {
  /** Speed in km/h. */
  speed: number;
  gear: number;
  /** Current engine RPM. */
  rpm: number;
  /** Redline RPM used to scale the shift lights. */
  maxRpm?: number;
  /** Number of LEDs in the shift-light strip. */
  ledCount?: number;
  className?: string;
}

export const SpeedDisplay = memo(function SpeedDisplay({
  speed,
  gear,
  rpm,
  maxRpm = 13000,
  ledCount = 18,
  className,
}: SpeedDisplayProps) {
  const lit = Math.round((Math.min(rpm, maxRpm) / maxRpm) * ledCount);
  return (
    <div className={cn("text-center", className)}>
      <div
        className="mb-3 flex items-center justify-center gap-1"
        role="img"
        aria-label={`RPM ${rpm}`}
      >
        {Array.from({ length: ledCount }).map((_, i) => {
          const band =
            i < ledCount * 0.55 ? RPM_LED.low : i < ledCount * 0.8 ? RPM_LED.mid : RPM_LED.high;
          return (
            <span
              key={i}
              className="h-2 w-2 rounded-full"
              style={{ background: i < lit ? band : RPM_LED.off }}
            />
          );
        })}
      </div>
      <div className="mono text-6xl font-black leading-none tabular-nums">{Math.round(speed)}</div>
      <div className="text-[10px] tracking-widest text-white/55">KM/H</div>
      <div className="mono mt-3 text-5xl font-black leading-none tabular-nums">{gear}</div>
      <div className="text-[10px] tracking-widest text-white/55">GEAR</div>
      <div className="mono mt-3 text-xl font-bold text-white/80 tabular-nums">
        {Math.round(rpm).toLocaleString()}
      </div>
      <div className="text-[10px] tracking-widest text-white/55">RPM</div>
    </div>
  );
});

export interface CockpitTelemetryGaugeProps {
  /** Speed value already scaled to `unitLabel`. */
  speed: number;
  unitLabel?: "KM/H" | "MPH";
  gear: number;
  rpm: number;
  /** Throttle percentage, 0–100. */
  throttle: number;
  /** Brake percentage, 0–100. */
  brake: number;
  lap?: number;
  totalLaps?: number;
  maxRpm?: number;
  ledCount?: number;
  animationsEnabled?: boolean;
  className?: string;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function polarToXY(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  sweepFlag: 0 | 1,
): string {
  const [sx, sy] = polarToXY(cx, cy, r, startDeg);
  const [ex, ey] = polarToXY(cx, cy, r, endDeg);
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 0 ${sweepFlag} ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

const SCALE_TICKS = Array.from({ length: 21 }, (_, idx) => idx * 5);

export const CockpitTelemetryGauge = memo(function CockpitTelemetryGauge({
  speed,
  unitLabel = "KM/H",
  gear,
  rpm,
  throttle,
  brake,
  lap,
  totalLaps,
  maxRpm = 13000,
  ledCount = 18,
  animationsEnabled = true,
  className,
}: CockpitTelemetryGaugeProps) {
  const uid = useId().replace(/:/g, "");
  const throttlePct = clampPct(throttle);
  const brakePct = clampPct(brake);
  const litLeds = Math.round((Math.max(0, Math.min(rpm, maxRpm)) / maxRpm) * ledCount);

  const cx = 320;
  const cy = 155;
  const mainR = 206;
  const innerR = 186;
  const halfAngle = 33;
  const scaleTopY = cy - mainR * Math.sin((halfAngle * Math.PI) / 180);
  const scaleBotY = cy + mainR * Math.sin((halfAngle * Math.PI) / 180);
  const scaleSpan = scaleBotY - scaleTopY;

  // Left arc: 0% at bottom-left (147 deg) -> 100% at top-left (213 deg), clockwise (sweep 1)
  const leftMainPath = describeArc(cx, cy, mainR, 180 - halfAngle, 180 + halfAngle, 1);
  const leftInnerPath = describeArc(cx, cy, innerR, 180 - halfAngle, 180 + halfAngle, 1);

  // Right arc: 0% at bottom-right (33 deg) -> 100% at top-right (-33 deg), counter-clockwise (sweep 0)
  const rightMainPath = describeArc(cx, cy, mainR, halfAngle, -halfAngle, 0);
  const rightInnerPath = describeArc(cx, cy, innerR, halfAngle, -halfAngle, 0);

  const transitionClass = animationsEnabled
    ? "transition-[stroke-dashoffset] duration-150 ease-linear motion-reduce:transition-none"
    : "";

  const gridId = `cockpit-grid-${uid}`;
  const greenGlowId = `glow-green-${uid}`;
  const redGlowId = `glow-red-${uid}`;

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg border border-white/[0.08] bg-[#0c0e12] px-3 py-3",
        className,
      )}
    >
      {lap != null && totalLaps != null && (
        <div className="mono mb-1 text-center text-xs font-semibold tracking-[0.2em] text-white/85 tabular-nums">
          LAP {lap} / {totalLaps}
        </div>
      )}

      <div className="relative mx-auto w-full max-w-[640px]">
        <svg
          viewBox="0 0 640 310"
          className="h-auto w-full select-none"
          role="img"
          aria-label={`Speed ${Math.round(speed)} ${unitLabel}, Gear ${gear}, RPM ${Math.round(rpm)}, Throttle ${Math.round(throttlePct)}%, Brake ${Math.round(brakePct)}%`}
        >
          <defs>
            <pattern id={gridId} width="16" height="16" patternUnits="userSpaceOnUse">
              <path
                d="M 16 0 L 0 0 0 16"
                fill="none"
                stroke="rgba(255,255,255,0.035)"
                strokeWidth="0.75"
              />
            </pattern>
            <filter id={greenGlowId} x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="4"
                floodColor="#22c55e"
                floodOpacity="0.65"
              />
            </filter>
            <filter id={redGlowId} x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="4"
                floodColor="#ff1e1e"
                floodOpacity="0.65"
              />
            </filter>
          </defs>

          {/* Subtle cockpit visor frame & micro-grid */}
          <path
            d="M 185 32 Q 202 18 228 18 L 412 18 Q 438 18 455 32 L 502 88 L 444 274 L 408 248 L 232 248 L 196 274 L 138 88 Z"
            fill={`url(#${gridId})`}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
          />

          {/* Cockpit diagonal halo lines & inner flanking curves */}
          <path
            d="M 152 44 L 245 110 M 488 44 L 395 110"
            stroke="rgba(255,255,255,0.09)"
            strokeWidth="1"
          />
          <path
            d="M 244 108 A 88 88 0 0 0 244 208 M 396 108 A 88 88 0 0 1 396 208"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
          />

          {/* Left outer vertical scale (0 - 50 - 100) */}
          <g aria-hidden="true">
            <line
              x1="76"
              y1={scaleTopY}
              x2="76"
              y2={scaleBotY}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1"
            />
            {SCALE_TICKS.map((val) => {
              const y = scaleBotY - (val / 100) * scaleSpan;
              const isMajor = val % 50 === 0;
              const isMid = val % 10 === 0;
              const len = isMajor ? 11 : isMid ? 7 : 4;
              return (
                <g key={`l-${val}`}>
                  <line
                    x1={76 - len}
                    y1={y}
                    x2={76}
                    y2={y}
                    stroke={isMajor ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.28)"}
                    strokeWidth={isMajor ? 1.2 : 0.8}
                  />
                  {isMajor && (
                    <text
                      x="58"
                      y={y + 4}
                      textAnchor="end"
                      fill="rgba(255,255,255,0.8)"
                      fontSize="11"
                      fontFamily="JetBrains Mono, ui-monospace, monospace"
                      fontWeight="700"
                    >
                      {val}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Right outer vertical scale (0 - 50 - 100) */}
          <g aria-hidden="true">
            <line
              x1="564"
              y1={scaleTopY}
              x2="564"
              y2={scaleBotY}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1"
            />
            {SCALE_TICKS.map((val) => {
              const y = scaleBotY - (val / 100) * scaleSpan;
              const isMajor = val % 50 === 0;
              const isMid = val % 10 === 0;
              const len = isMajor ? 11 : isMid ? 7 : 4;
              return (
                <g key={`r-${val}`}>
                  <line
                    x1={564}
                    y1={y}
                    x2={564 + len}
                    y2={y}
                    stroke={isMajor ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.28)"}
                    strokeWidth={isMajor ? 1.2 : 0.8}
                  />
                  {isMajor && (
                    <text
                      x="582"
                      y={y + 4}
                      textAnchor="start"
                      fill="rgba(255,255,255,0.8)"
                      fontSize="11"
                      fontFamily="JetBrains Mono, ui-monospace, monospace"
                      fontWeight="700"
                    >
                      {val}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Left Throttle Arcs (track + active fill) */}
          <path
            d={leftMainPath}
            fill="none"
            stroke="rgba(34, 197, 94, 0.16)"
            strokeWidth="22"
            strokeLinecap="butt"
          />
          <path
            d={leftInnerPath}
            fill="none"
            stroke="rgba(34, 197, 94, 0.14)"
            strokeWidth="2.5"
            strokeLinecap="butt"
          />
          <path
            d={leftMainPath}
            fill="none"
            stroke="#22c55e"
            strokeWidth="22"
            strokeLinecap="butt"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 - throttlePct}
            filter={throttlePct > 0 ? `url(#${greenGlowId})` : undefined}
            className={transitionClass}
          />
          <path
            d={leftInnerPath}
            fill="none"
            stroke="#4ade80"
            strokeWidth="2.5"
            strokeLinecap="butt"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 - throttlePct}
            className={transitionClass}
          />

          {/* Right Brake Arcs (track + active fill) */}
          <path
            d={rightMainPath}
            fill="none"
            stroke="rgba(255, 30, 30, 0.18)"
            strokeWidth="22"
            strokeLinecap="butt"
          />
          <path
            d={rightInnerPath}
            fill="none"
            stroke="rgba(255, 30, 30, 0.16)"
            strokeWidth="2.5"
            strokeLinecap="butt"
          />
          <path
            d={rightMainPath}
            fill="none"
            stroke="#ff1e1e"
            strokeWidth="22"
            strokeLinecap="butt"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 - brakePct}
            filter={brakePct > 0 ? `url(#${redGlowId})` : undefined}
            className={transitionClass}
          />
          <path
            d={rightInnerPath}
            fill="none"
            stroke="#ff5c5c"
            strokeWidth="2.5"
            strokeLinecap="butt"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 - brakePct}
            className={transitionClass}
          />

          {/* Throttle label inside left arc */}
          <text
            x="194"
            y="148"
            textAnchor="middle"
            fill="rgba(255,255,255,0.75)"
            fontSize="11"
            fontFamily="Inter, system-ui, sans-serif"
            fontWeight="700"
            letterSpacing="1.6"
          >
            THROTTLE
          </text>
          <text
            x="194"
            y="180"
            textAnchor="middle"
            fill="#22c55e"
            fontSize="26"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            fontWeight="800"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {Math.round(throttlePct)}%
          </text>

          {/* Brake label inside right arc */}
          <text
            x="446"
            y="148"
            textAnchor="middle"
            fill="rgba(255,255,255,0.75)"
            fontSize="11"
            fontFamily="Inter, system-ui, sans-serif"
            fontWeight="700"
            letterSpacing="1.6"
          >
            BRAKE
          </text>
          <text
            x="446"
            y="180"
            textAnchor="middle"
            fill="#ff1e1e"
            fontSize="26"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            fontWeight="800"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {Math.round(brakePct)}%
          </text>

          {/* Center telemetry readout */}
          <text
            x="320"
            y="46"
            textAnchor="middle"
            fill="rgba(255,255,255,0.72)"
            fontSize="11"
            fontFamily="Inter, system-ui, sans-serif"
            fontWeight="700"
            letterSpacing="2"
          >
            {unitLabel}
          </text>
          <text
            x="320"
            y="108"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="66"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            fontWeight="900"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {Math.round(speed)}
          </text>
          <text
            x="320"
            y="196"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="74"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            fontWeight="900"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {gear}
          </text>
          <text
            x="320"
            y="222"
            textAnchor="middle"
            fill="rgba(255,255,255,0.72)"
            fontSize="11"
            fontFamily="Inter, system-ui, sans-serif"
            fontWeight="700"
            letterSpacing="2"
          >
            GEAR
          </text>
          <text
            x="320"
            y="264"
            textAnchor="middle"
            fill="rgba(255,255,255,0.92)"
            fontSize="24"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            fontWeight="800"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {Math.round(rpm)}
          </text>
          <text
            x="320"
            y="280"
            textAnchor="middle"
            fill="rgba(255,255,255,0.55)"
            fontSize="10"
            fontFamily="Inter, system-ui, sans-serif"
            fontWeight="700"
            letterSpacing="2"
          >
            RPM
          </text>

          {/* 18-dot RPM shift-light strip */}
          <g role="img" aria-label={`Shift lights ${litLeds} of ${ledCount}`}>
            {Array.from({ length: ledCount }).map((_, i) => {
              const x = 320 - ((ledCount - 1) * 12) / 2 + i * 12;
              const band =
                i < ledCount * 0.35
                  ? RPM_LED.low
                  : i < ledCount * 0.65
                    ? RPM_LED.mid
                    : RPM_LED.high;
              const offColor = i >= ledCount * 0.65 ? "#441212" : "#252525";
              return <circle key={i} cx={x} cy="298" r="4" fill={i < litLeds ? band : offColor} />;
            })}
          </g>
        </svg>
      </div>
    </div>
  );
});

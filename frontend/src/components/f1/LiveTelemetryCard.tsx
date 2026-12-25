// Compact reference-style dual circular telemetry gauge card for up to 2 drivers.
// Uses only genuine ~7.58 Hz timestamp-resolved telemetry channels from TracingInsights/2026.
import { memo } from "react";
import { Gauge, X } from "lucide-react";
import { DRIVERS, TEAMS } from "@/lib/data";
import { getTeamLogo } from "@/lib/assets";
import type { DriverCode } from "@/lib/data";
import type { InterpolatedTelemetry } from "@/lib/replay-clock";
import { cn } from "@/lib/utils";

interface LiveTelemetryCardProps {
  selectedDrivers: DriverCode[];
  onRemoveDriver: (code: DriverCode) => void;
  telemetryByDriver: Record<string, InterpolatedTelemetry | null>;
  isReplayActive: boolean;
  isLoading: boolean;
  sampleRateHz?: number;
}

const SPEED_MAX = 355;
const OUTER_R = 49;
const OUTER_C = 2 * Math.PI * OUTER_R;
const SPEED_SWEEP = OUTER_C * 0.72; // ~259°

const INNER_R = 41;
const INNER_C = 2 * Math.PI * INNER_R;
const HALF_SWEEP = INNER_C * 0.305; // ~110° each side

// Subtle speed tick angles matching the 140° -> 399° outer arc
const TICK_ANGLES = [0, 0.25, 0.5, 0.75, 1].map((f) => 140 + f * 259.2);

const CircularDriverGauge = memo(function CircularDriverGauge({
  code,
  data,
  isLoading,
  single,
}: {
  code: DriverCode;
  data: InterpolatedTelemetry | null;
  isLoading: boolean;
  single: boolean;
}) {
  const driver = DRIVERS[code];
  const team = driver ? TEAMS[driver.teamId] : undefined;
  const accent = team?.color ?? "#38bdf8";

  const speed = data?.speed ?? 0;
  const rpm = data?.rpm ?? 0;
  const gear = data?.gear ?? 0;
  const throttle = Math.max(0, Math.min(100, data?.throttle ?? 0));
  const brake = Math.max(0, Math.min(100, data?.brake ?? 0));
  const drsActive = (data?.drs ?? 0) >= 10;

  const speedDash = SPEED_SWEEP * Math.max(0, Math.min(1, speed / SPEED_MAX));
  const thrDash = HALF_SWEEP * (throttle / 100);
  const brDash = HALF_SWEEP * (brake / 100);

  return (
    <div className="flex flex-col items-center justify-between rounded-lg border border-white/[0.07] bg-[#070d19] px-2 py-2">
      {/* Team-colored driver header */}
      <div className="flex w-full items-center justify-between gap-1 px-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="h-3 w-1 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
          <span className="font-mono text-[11px] font-black tracking-wider text-white">{code}</span>
          {single && driver?.lastName && (
            <span className="truncate text-[10px] font-medium text-white/55">
              {driver.lastName}
            </span>
          )}
        </div>
        <span
          className={cn(
            "shrink-0 rounded border px-1.5 py-[1px] font-mono text-[8px] font-bold tracking-wider transition-colors duration-100",
            drsActive
              ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
              : "border-white/10 bg-white/[0.03] text-white/30",
          )}
        >
          DRS
        </span>
      </div>

      {/* Circular Dual Arc Gauge */}
      <div
        className={cn(
          "relative select-none",
          single ? "h-[136px] w-[136px]" : "h-[120px] w-[120px]",
        )}
      >
        <svg viewBox="0 0 120 120" className="h-full w-full">
          {/* Outer speed ticks */}
          {TICK_ANGLES.map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const x1 = 60 + 54.5 * Math.cos(rad);
            const y1 = 60 + 54.5 * Math.sin(rad);
            const x2 = 60 + 57.5 * Math.cos(rad);
            const y2 = 60 + 57.5 * Math.sin(rad);
            return (
              <line
                key={deg}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="rgba(255,255,255,0.18)"
                strokeWidth="1.1"
                strokeLinecap="round"
              />
            );
          })}

          {/* Outer speed track */}
          <circle
            cx="60"
            cy="60"
            r={OUTER_R}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="5.5"
            strokeDasharray={`${SPEED_SWEEP} ${OUTER_C}`}
            strokeLinecap="round"
            transform="rotate(140 60 60)"
          />
          {/* Outer speed fill */}
          <circle
            cx="60"
            cy="60"
            r={OUTER_R}
            fill="none"
            stroke={accent}
            strokeWidth="5.5"
            strokeDasharray={`${speedDash} ${OUTER_C}`}
            strokeLinecap="round"
            transform="rotate(140 60 60)"
            className="transition-[stroke-dasharray] duration-75 ease-linear"
          />

          {/* Left inner throttle track */}
          <circle
            cx="60"
            cy="60"
            r={INNER_R}
            fill="none"
            stroke="rgba(34,197,94,0.14)"
            strokeWidth="4.25"
            strokeDasharray={`${HALF_SWEEP} ${INNER_C}`}
            strokeLinecap="round"
            transform="rotate(128 60 60)"
          />
          {/* Left inner throttle fill */}
          <circle
            cx="60"
            cy="60"
            r={INNER_R}
            fill="none"
            stroke="#22c55e"
            strokeWidth="4.25"
            strokeDasharray={`${thrDash} ${INNER_C}`}
            strokeLinecap="round"
            transform="rotate(128 60 60)"
            className="transition-[stroke-dasharray] duration-75 ease-linear"
          />

          {/* Right inner brake track */}
          <circle
            cx="60"
            cy="60"
            r={INNER_R}
            fill="none"
            stroke="rgba(239,68,68,0.14)"
            strokeWidth="4.25"
            strokeDasharray={`${HALF_SWEEP} ${INNER_C}`}
            strokeLinecap="round"
            transform="rotate(-58 60 60)"
          />
          {/* Right inner brake fill */}
          <circle
            cx="60"
            cy="60"
            r={INNER_R}
            fill="none"
            stroke="#ef4444"
            strokeWidth="4.25"
            strokeDasharray={`${brDash} ${INNER_C}`}
            strokeLinecap="round"
            transform="rotate(-58 60 60)"
            className="transition-[stroke-dasharray] duration-75 ease-linear"
          />
        </svg>

        {/* Center telemetry readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-1">
          <span
            className={cn(
              "font-mono font-black leading-none text-white tabular-nums",
              single ? "text-[28px]" : "text-[24px]",
            )}
          >
            {data ? speed : isLoading ? "··" : "—"}
          </span>
          <span className="mt-0.5 text-[7px] font-bold uppercase tracking-[0.18em] text-white/45">
            KM/H
          </span>
          <span className="mt-1 font-mono text-[10px] font-semibold leading-none text-white/80 tabular-nums">
            {data ? rpm.toLocaleString() : "—"}
          </span>
          <span className="mt-0.5 text-[6px] font-semibold uppercase tracking-[0.16em] text-white/35">
            RPM
          </span>
        </div>

        {/* Bottom-center gear badge inside arc gap */}
        <div className="pointer-events-none absolute bottom-[5px] left-1/2 -translate-x-1/2">
          <span
            className="inline-flex min-w-[26px] items-center justify-center rounded border px-1.5 py-[1px] font-mono text-[9px] font-black leading-tight tabular-nums"
            style={{
              borderColor: `${accent}66`,
              backgroundColor: `${accent}18`,
              color: "#f8fafc",
            }}
          >
            {data ? (gear > 0 ? `G${gear}` : "N") : "—"}
          </span>
        </div>
      </div>

      {/* Bottom throttle / gear / brake strip */}
      <div className="mt-0.5 flex w-full items-center justify-between border-t border-white/[0.05] px-1 pt-1.5 font-mono text-[8.5px] tabular-nums">
        <span className="font-semibold text-emerald-400">THR {data ? `${throttle}%` : "—"}</span>
        <span className="text-white/40">{data ? (drsActive ? "OPEN" : "CLSD") : "—"}</span>
        <span className={cn("font-semibold", brake > 0 ? "text-red-400" : "text-red-400/70")}>
          BRK {data ? `${brake}%` : "—"}
        </span>
      </div>
    </div>
  );
});

export const LiveTelemetryCard = memo(function LiveTelemetryCard({
  selectedDrivers,
  onRemoveDriver,
  telemetryByDriver,
  isReplayActive,
  isLoading,
  sampleRateHz,
}: LiveTelemetryCardProps) {
  const showEmpty = selectedDrivers.length === 0 || !isReplayActive;

  return (
    <section className="flex h-full min-h-[228px] flex-col rounded-lg border border-white/[0.08] bg-[#0a101d]">
      <header className="flex items-center justify-between border-b border-white/[0.07] px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <Gauge className="h-3.5 w-3.5 text-white/70" />
          <h2 className="text-[12px] font-semibold text-white">Telemetry</h2>
        </div>
        <div className="flex items-center gap-1">
          {selectedDrivers.map((code) => {
            const drv = DRIVERS[code];
            const logo = drv ? getTeamLogo(drv.teamId) : undefined;
            return (
              <button
                key={code}
                type="button"
                onClick={() => onRemoveDriver(code)}
                className="inline-flex items-center gap-1 rounded border border-white/[0.12] bg-[#070d19] px-1.5 py-0.5 font-mono text-[9px] font-bold text-white/90 transition-colors hover:border-white/25 hover:bg-white/10"
                title={`Remove ${code}`}
              >
                {logo && (
                  <img
                    src={logo}
                    alt={code}
                    className="h-3 w-3 shrink-0 rounded-sm object-contain"
                  />
                )}
                {code}
                <X className="h-2.5 w-2.5 text-white/55" />
              </button>
            );
          })}
          {sampleRateHz ? (
            <span className="ml-0.5 font-mono text-[9px] text-white/40 tabular-nums">
              {sampleRateHz.toFixed(1)}Hz
            </span>
          ) : null}
        </div>
      </header>

      <div className="flex flex-1 flex-col justify-center p-2">
        {showEmpty ? (
          <div className="flex flex-col items-center justify-center gap-1.5 py-5 text-center">
            <Gauge className="h-5 w-5 text-white/25" />
            <div className="text-[12px] font-semibold text-white/80">
              {selectedDrivers.length === 0 ? "No Drivers Selected" : "Start Replay for Telemetry"}
            </div>
            <p className="max-w-[200px] text-[10px] leading-snug text-white/45">
              {selectedDrivers.length === 0
                ? "Select up to 2 drivers from the leaderboard"
                : "Play or scrub the session timeline to inspect live samples"}
            </p>
          </div>
        ) : (
          <div
            className={cn(
              "grid gap-2",
              selectedDrivers.length === 2 ? "grid-cols-2" : "grid-cols-1",
            )}
          >
            {selectedDrivers.map((code) => (
              <CircularDriverGauge
                key={code}
                code={code}
                data={telemetryByDriver[code] ?? null}
                isLoading={isLoading}
                single={selectedDrivers.length === 1}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
});

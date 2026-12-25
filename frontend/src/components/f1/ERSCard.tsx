// ERSCard — energy-recovery state: battery charge, deploy mode, and harvest /
// deploy split across the MGU-K and MGU-H.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";
import { ProgressBar } from "./ProgressBar";
import { F1_COLORS } from "./theme";

export type ERSDeployMode = "LOW" | "MEDIUM" | "HIGH" | "OVERTAKE";

/** ERS telemetry payload — maps directly to a future car-data source. */
export interface ERSState {
  /** Battery charge, 0–100 %. */
  battery: number;
  deployMode: ERSDeployMode;
  /** Energy harvested per lap, MJ. */
  harvestMj: number;
  /** Energy deployed per lap, MJ. */
  deployMj: number;
  /** MGU-K efficiency, 0–100 %. */
  mguK: number;
  /** MGU-H efficiency, 0–100 %. */
  mguH: number;
}

export interface ERSCardProps extends ERSState {
  className?: string;
}

const MODE_COLOR: Record<ERSDeployMode, string> = {
  LOW: "#22c55e",
  MEDIUM: "#ffd60a",
  HIGH: "#ff8700",
  OVERTAKE: "#ff1e1e",
};

export const ERSCard = memo(function ERSCard({
  battery,
  deployMode,
  harvestMj,
  deployMj,
  mguK,
  mguH,
  className,
}: ERSCardProps) {
  return (
    <div className={cn("space-y-3", className)}>
      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-white/55">ERS BATTERY</span>
          <span className="mono font-bold" style={{ color: F1_COLORS.ers }}>
            {formatPercent(battery)}
          </span>
        </div>
        <ProgressBar
          value={battery}
          color={F1_COLORS.ers}
          className="mt-1"
          height={8}
          aria-label="ERS battery"
        />
      </div>

      <div>
        <div className="text-[10px] text-white/55">DEPLOY MODE</div>
        <span
          className="mt-1 inline-block rounded border px-3 py-1 text-xs font-bold"
          style={{
            color: MODE_COLOR[deployMode],
            borderColor: `${MODE_COLOR[deployMode]}66`,
            background: `${MODE_COLOR[deployMode]}1f`,
          }}
        >
          {deployMode}
        </span>
      </div>

      <div className="space-y-2 text-xs">
        <EnergyRow label="HARVEST" unit="MGU-K" mj={harvestMj} pct={mguK} />
        <EnergyRow label="DEPLOY" unit="MGU-H" mj={deployMj} pct={mguH} />
      </div>
    </div>
  );
});

function EnergyRow({
  label,
  unit,
  mj,
  pct,
}: {
  label: string;
  unit: string;
  mj: number;
  pct: number;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-16 shrink-0 text-white/55">{label}</span>
      <span className="mono w-20 shrink-0">{mj.toFixed(1)} MJ/LAP</span>
      <span className="hidden text-[10px] text-white/55 sm:inline">{unit}</span>
      <ProgressBar
        value={pct}
        color={F1_COLORS.ers}
        className="flex-1"
        aria-label={`${label} ${unit}`}
      />
      <span className="mono w-10 shrink-0 text-right">{formatPercent(pct)}</span>
    </div>
  );
}

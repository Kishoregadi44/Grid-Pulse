// TrackStatus — the global flag / safety-car indicator (green, yellow, SC, VSC,
// red, chequered). Drives the single source of "session status" color.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { TrackFlag } from "@/lib/data";

interface FlagMeta {
  label: string;
  color: string;
  bg: string;
  pulse: boolean;
}

const FLAG_META: Record<TrackFlag, FlagMeta> = {
  [TrackFlag.Green]: {
    label: "TRACK CLEAR",
    color: "#22c55e",
    bg: "rgba(34,197,94,0.12)",
    pulse: false,
  },
  [TrackFlag.Yellow]: {
    label: "YELLOW FLAG",
    color: "#ffd60a",
    bg: "rgba(255,214,10,0.12)",
    pulse: true,
  },
  [TrackFlag.SafetyCar]: {
    label: "SAFETY CAR",
    color: "#ffd60a",
    bg: "rgba(255,214,10,0.14)",
    pulse: true,
  },
  [TrackFlag.VirtualSafetyCar]: {
    label: "VIRTUAL SC",
    color: "#ffd60a",
    bg: "rgba(255,214,10,0.10)",
    pulse: true,
  },
  [TrackFlag.Red]: { label: "RED FLAG", color: "#e10600", bg: "rgba(225,6,0,0.14)", pulse: true },
  [TrackFlag.Chequered]: {
    label: "CHEQUERED",
    color: "#e5e5e5",
    bg: "rgba(255,255,255,0.10)",
    pulse: false,
  },
};

export interface TrackStatusProps {
  flag: TrackFlag;
  className?: string;
}

export const TrackStatus = memo(function TrackStatus({ flag, className }: TrackStatusProps) {
  const meta = FLAG_META[flag];
  return (
    <div
      className={cn("flex items-center gap-2 rounded-md border px-3 py-1.5", className)}
      style={{ borderColor: `${meta.color}44`, background: meta.bg }}
      role="status"
      aria-label={`Track status: ${meta.label}`}
    >
      <span
        className={cn("h-2 w-2 rounded-full", meta.pulse && "live-dot")}
        style={{ background: meta.color }}
        aria-hidden="true"
      />
      <span className="text-[11px] font-bold tracking-[0.08em]" style={{ color: meta.color }}>
        {meta.label}
      </span>
    </div>
  );
});

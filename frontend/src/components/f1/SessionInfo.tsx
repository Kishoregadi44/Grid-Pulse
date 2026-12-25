// SessionInfo — the "SESSION / LAP / LOCAL TIME" block used in the top bar and
// page headers. Pure presentation of a SessionState.
import { memo } from "react";
import { cn } from "@/lib/utils";
import type { SessionState } from "@/lib/data";

export interface SessionInfoProps {
  session: SessionState;
  className?: string;
}

export const SessionInfo = memo(function SessionInfo({ session, className }: SessionInfoProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-md border border-white/10 bg-[#121212] px-3 py-2",
        className,
      )}
    >
      <Field label="SESSION" value={session.label} />
      <Field label="LAP" value={`${session.lap} / ${session.totalLaps}`} mono />
      <Field label="LOCAL TIME" value={session.localTime} mono />
    </div>
  );
});

function Field({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 leading-tight">
      <div className="whitespace-nowrap text-[10px] text-white/50">{label}</div>
      <div className={cn("whitespace-nowrap text-sm font-bold", mono && "mono")}>{value}</div>
    </div>
  );
}

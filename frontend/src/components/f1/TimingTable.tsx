// TimingTable — the live race classification. Consumes joined TimingView rows
// (timing + driver + team) from the data layer. Columns are configurable so the
// same component serves the compact home widget, the full classification and
// the sector-analysis view.
//
// Optional live-race behaviours (all backward compatible):
//   • fastestLapCode — the session fastest-lap holder's times render purple;
//     other drivers' best laps render neutral (personal bests).
//   • selectedCode + onRowSelect — rows become keyboard-actionable and the
//     selected row is tinted (drives track-map highlighting).
//   • Pit / retired states are chip-highlighted and dimmed respectively.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { CarState, type DriverCode, type TimingView } from "@/lib/data";
import { F1_COLORS, SECTOR_COLORS } from "./theme";
import { TyreIndicator } from "./TyreIndicator";
import { getDriverImage } from "@/lib/assets";

export type TimingColumn =
  | "pos"
  | "driver"
  | "team"
  | "gap"
  | "interval"
  | "tyre"
  | "pits"
  | "last"
  | "best"
  | "s1"
  | "s2"
  | "s3"
  | "drs"
  | "photo"
  | "number"
  | "status";

export interface TimingTableProps {
  rows: readonly TimingView[];
  /** Which columns to render, in order. */
  columns?: TimingColumn[];
  /** Cap the number of rows (e.g. top 5 for the home widget). */
  maxRows?: number;
  /** Session fastest-lap holder; when set, only their lap times render purple. */
  fastestLapCode?: DriverCode;
  /** Currently selected driver (controlled). */
  selectedCode?: DriverCode;
  /** When provided, rows are clickable/keyboard-actionable. */
  onRowSelect?: (code: DriverCode) => void;
  className?: string;
}

const DEFAULT_COLUMNS: TimingColumn[] = [
  "pos",
  "driver",
  "gap",
  "interval",
  "tyre",
  "pits",
  "last",
];

const COL_LABEL: Record<TimingColumn, string> = {
  pos: "POS",
  driver: "DRV",
  team: "TEAM",
  gap: "GAP",
  interval: "INT",
  tyre: "T",
  pits: "PIT",
  last: "LAST",
  best: "BEST",
  s1: "S1",
  s2: "S2",
  s3: "S3",
  drs: "DRS",
  photo: "IMG",
  number: "NO",
  status: "STATUS",
};

const COL_ALIGN: Record<TimingColumn, string> = {
  pos: "text-left pl-1.5 font-bold",
  driver: "text-left font-semibold",
  team: "text-left text-white/70",
  gap: "text-right text-white/75",
  interval: "text-right text-white/55",
  tyre: "text-center",
  pits: "text-right text-white/55",
  last: "text-right",
  best: "text-right",
  s1: "text-right",
  s2: "text-right",
  s3: "text-right",
  drs: "text-center",
  photo: "text-center",
  number: "text-center text-white/55",
  status: "text-center",
};

const NEUTRAL_TIME = "rgba(255,255,255,0.70)";

export const TimingTable = memo(function TimingTable({
  rows,
  columns = DEFAULT_COLUMNS,
  maxRows,
  fastestLapCode,
  selectedCode,
  onRowSelect,
  className,
}: TimingTableProps) {
  const visible = maxRows ? rows.slice(0, maxRows) : rows;
  const interactive = Boolean(onRowSelect);

  function cell(col: TimingColumn, row: TimingView): React.ReactNode {
    switch (col) {
      case "pos":
        return row.position;
      case "driver":
        return (
          <>
            <span style={{ color: row.team.color }}>{row.code}</span>
            {row.state === CarState.InPit && (
              <span className="ml-1 rounded bg-[#ffd60a]/20 px-1 py-px text-[8px] font-bold text-[#ffd60a]">
                PIT
              </span>
            )}
            {row.state === CarState.Out && (
              <span className="ml-1 rounded bg-[#ff1e1e]/20 px-1 py-px text-[8px] font-bold text-[#ff1e1e]">
                OUT
              </span>
            )}
          </>
        );
      case "team":
        return <span style={{ color: row.team.color }}>{row.team.code}</span>;
      case "gap":
        return row.gap;
      case "interval":
        return row.interval;
      case "tyre":
        return <TyreIndicator compound={row.tyre} size={16} />;
      case "pits":
        return row.pitStops;
      case "last":
        return (
          <span
            style={{
              color: fastestLapCode && row.code === fastestLapCode ? F1_COLORS.fastest : undefined,
            }}
          >
            {row.lastLap}
          </span>
        );
      case "best":
        return (
          <span
            style={{
              color:
                !fastestLapCode || row.code === fastestLapCode ? F1_COLORS.fastest : NEUTRAL_TIME,
            }}
          >
            {row.bestLap}
          </span>
        );
      case "s1":
        return <span style={{ color: SECTOR_COLORS[0] }}>{row.sector1}</span>;
      case "s2":
        return <span style={{ color: SECTOR_COLORS[1] }}>{row.sector2}</span>;
      case "s3":
        return <span style={{ color: SECTOR_COLORS[2] }}>{row.sector3}</span>;
      case "drs":
        return row.drs ? (
          <span className="rounded bg-[#22c55e] px-1 py-px text-[8px] font-bold text-black">
            DRS
          </span>
        ) : (
          <span className="text-white/25">—</span>
        );
      case "photo": {
        const portrait = getDriverImage(row.code);
        return (
          <div className="relative h-6 w-6 overflow-hidden rounded-full border border-white/10 bg-white/[0.04] mx-auto">
            {portrait ? (
              <img
                src={portrait}
                alt={row.driver.fullName}
                className="h-full w-full object-cover object-top"
                loading="lazy"
              />
            ) : (
              <span className="mono text-[8px] font-black text-white/50 absolute inset-0 flex items-center justify-center">
                {row.code.slice(0, 2)}
              </span>
            )}
          </div>
        );
      }
      case "number":
        return <span className="mono font-bold text-white/60">#{row.driver.number}</span>;
      case "status":
        if (row.state === CarState.InPit) {
          return (
            <span className="rounded bg-[#ffd60a]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#ffd60a] uppercase tracking-wide">
              PIT
            </span>
          );
        } else if (row.state === CarState.Out) {
          return (
            <span className="rounded bg-[#ff1e1e]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#ff1e1e] uppercase tracking-wide">
              OUT
            </span>
          );
        } else {
          return (
            <span className="rounded bg-[#22c55e]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#22c55e] uppercase tracking-wide">
              RUN
            </span>
          );
        }
      default:
        return null;
    }
  }

  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full text-[11px]">
        <thead className="text-[9px] uppercase tracking-wider text-white/45">
          <tr>
            {columns.map((col) => (
              <th key={col} scope="col" className={cn("py-1", COL_ALIGN[col])}>
                {COL_LABEL[col]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="mono">
          {visible.map((row) => {
            const selected = selectedCode === row.code;
            return (
              <tr
                key={row.code}
                className={cn(
                  "border-t border-white/[0.06] transition-colors",
                  interactive &&
                    "cursor-pointer hover:bg-white/[0.04] focus-visible:bg-white/[0.06] focus-visible:outline-none",
                  selected && "bg-[#e10600]/10",
                )}
                onClick={interactive ? () => onRowSelect?.(row.code) : undefined}
                onKeyDown={
                  interactive
                    ? (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onRowSelect?.(row.code);
                        }
                      }
                    : undefined
                }
                tabIndex={interactive ? 0 : undefined}
                role={interactive ? "button" : undefined}
                aria-pressed={interactive ? selected : undefined}
              >
                {columns.map((col) => (
                  <td
                    key={col}
                    className={cn(
                      "py-1",
                      COL_ALIGN[col],
                      row.state === CarState.Out && "opacity-40",
                    )}
                    style={
                      col === "pos" ? { borderLeft: `2px solid ${row.team.color}` } : undefined
                    }
                  >
                    {cell(col, row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
});

// StandingsTable — one component, two modes (drivers | constructors), driven by
// a discriminated union so no markup is duplicated across the two standings.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { gapToLeader, type ConstructorStandingView, type DriverStandingView } from "@/lib/data";

export type StandingsTableProps =
  | { variant: "driver"; rows: readonly DriverStandingView[]; maxRows?: number; className?: string }
  | {
      variant: "constructor";
      rows: readonly ConstructorStandingView[];
      maxRows?: number;
      className?: string;
    };

export const StandingsTable = memo(function StandingsTable(props: StandingsTableProps) {
  const rows = props.maxRows ? props.rows.slice(0, props.maxRows) : props.rows;
  return (
    <div className={cn("overflow-x-auto", props.className)}>
      <table className="w-full text-xs">
        <thead className="text-[10px] uppercase tracking-wider text-white/45">
          <tr>
            <th className="py-1.5 text-left">POS</th>
            <th className="py-1.5 text-left">{props.variant === "driver" ? "DRIVER" : "TEAM"}</th>
            {props.variant === "driver" && <th className="py-1.5 text-left">TEAM</th>}
            <th className="py-1.5 text-right">PTS</th>
            <th className="py-1.5 text-right">GAP</th>
          </tr>
        </thead>
        <tbody>
          {props.variant === "driver"
            ? (rows as readonly DriverStandingView[]).map((row, i) => (
                <tr key={row.code} className="border-t border-white/[0.07]">
                  <td className="mono py-1.5 font-bold">{row.position}</td>
                  <td className="py-1.5">
                    <span className="mono mr-2 inline-block w-7 text-[10px] font-semibold text-white/45">
                      {row.driver.countryCode}
                    </span>
                    <span className="font-medium">{row.driver.fullName}</span>
                  </td>
                  <td className="py-1.5">
                    <span
                      className="inline-block h-2 w-2 rounded-full align-middle"
                      style={{ background: row.team.color }}
                      aria-hidden="true"
                    />
                    <span className="ml-1.5 text-white/70">{row.team.shortName}</span>
                  </td>
                  <td className="mono py-1.5 text-right font-semibold">{row.points}</td>
                  <td className="mono py-1.5 text-right text-white/55">
                    {i === 0 ? "—" : `-${gapToLeader(props.rows, i)}`}
                  </td>
                </tr>
              ))
            : (rows as readonly ConstructorStandingView[]).map((row, i) => (
                <tr key={row.teamId} className="border-t border-white/5">
                  <td className="py-1.5 font-bold">{row.position}</td>
                  <td className="py-1.5">
                    <span
                      className="inline-block h-2 w-2 rounded-full align-middle"
                      style={{ background: row.team.color }}
                      aria-hidden="true"
                    />
                    <span className="ml-1.5">{row.team.shortName}</span>
                  </td>
                  <td className="mono py-1.5 text-right font-semibold">{row.points}</td>
                  <td className="mono py-1.5 text-right text-white/55">
                    {i === 0 ? "—" : `-${gapToLeader(props.rows, i)}`}
                  </td>
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
});

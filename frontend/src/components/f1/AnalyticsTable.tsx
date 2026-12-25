import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AnalyticsColumn<T> {
  header: string;
  accessor: keyof T | ((row: T) => ReactNode);
  align?: "left" | "center" | "right";
  width?: string;
  /** Enable client-side sorting for this column. */
  sortable?: boolean;
  /** Optional value extractor used for sorting when `accessor` is a render function. */
  sortValue?: (row: T) => string | number | null | undefined;
  /** Apply monospace tabular-numeral styling to cells in this column. */
  mono?: boolean;
}

export interface AnalyticsTableProps<T> {
  data: readonly T[];
  columns: readonly AnalyticsColumn<T>[];
  className?: string;
  /** Optional row key extractor for stable React reconciliation. */
  getRowKey?: (row: T, index: number) => string | number;
  /** Message rendered when `data` is empty. */
  emptyMessage?: ReactNode;
  /** Optional initial sort column index and direction. */
  initialSort?: { columnIndex: number; direction: "asc" | "desc" } | null;
  /** Optional row selection callback. */
  onRowClick?: (row: T) => void;
  /** Optional predicate to highlight a selected row. */
  isRowSelected?: (row: T) => boolean;
}

type SortState = { columnIndex: number; direction: "asc" | "desc" } | null;

function compareSortValues(
  a: string | number | null | undefined,
  b: string | number | null | undefined,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

export function AnalyticsTable<T>({
  data,
  columns,
  className,
  getRowKey,
  emptyMessage = "No records match the current filters.",
  initialSort = null,
  onRowClick,
  isRowSelected,
}: AnalyticsTableProps<T>) {
  const [sort, setSort] = useState<SortState>(initialSort);

  const sortedData = useMemo(() => {
    if (!sort) return data;
    const col = columns[sort.columnIndex];
    if (!col || !col.sortable) return data;

    const getVal = (row: T): string | number | null | undefined => {
      if (col.sortValue) return col.sortValue(row);
      if (typeof col.accessor !== "function") {
        const raw = row[col.accessor];
        if (typeof raw === "number" || typeof raw === "string") return raw;
        return raw == null ? null : String(raw);
      }
      return null;
    };

    const multiplier = sort.direction === "asc" ? 1 : -1;
    return [...data].sort((a, b) => multiplier * compareSortValues(getVal(a), getVal(b)));
  }, [columns, data, sort]);

  const handleToggleSort = (columnIndex: number) => {
    setSort((prev) => {
      if (!prev || prev.columnIndex !== columnIndex) {
        return { columnIndex, direction: "desc" };
      }
      if (prev.direction === "desc") {
        return { columnIndex, direction: "asc" };
      }
      return null;
    });
  };

  return (
    <div
      className={cn(
        "overflow-x-auto overflow-y-hidden rounded-lg border border-white/[0.08] bg-[#101319]",
        className,
      )}
    >
      <table className="w-full border-collapse text-left text-xs">
        <thead className="border-b border-white/[0.08] bg-white/[0.02] text-[10px] font-semibold uppercase tracking-[0.06em] text-white/55">
          <tr>
            {columns.map((col, i) => {
              const isSorted = sort?.columnIndex === i;
              const ariaSort = isSorted
                ? sort.direction === "asc"
                  ? "ascending"
                  : "descending"
                : undefined;

              return (
                <th
                  key={`${col.header}-${i}`}
                  scope="col"
                  aria-sort={ariaSort}
                  className={cn(
                    "whitespace-nowrap px-4 py-3",
                    col.align === "center" && "text-center",
                    col.align === "right" && "text-right",
                  )}
                  style={{ width: col.width }}
                >
                  {col.sortable ? (
                    <button
                      type="button"
                      onClick={() => handleToggleSort(i)}
                      className={cn(
                        "inline-flex items-center gap-1 uppercase tracking-wider transition-colors hover:text-white focus-visible:outline-none focus-visible:text-white",
                        col.align === "right" && "ml-auto flex-row-reverse",
                        col.align === "center" && "mx-auto",
                        isSorted && "text-white",
                      )}
                    >
                      <span>{col.header}</span>
                      {isSorted ? (
                        sort.direction === "asc" ? (
                          <ArrowUp className="h-3 w-3 text-[#e10600]" aria-hidden="true" />
                        ) : (
                          <ArrowDown className="h-3 w-3 text-[#e10600]" aria-hidden="true" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {sortedData.length === 0 ? (
            <tr>
              <td
                colSpan={Math.max(columns.length, 1)}
                className="px-4 py-8 text-center text-xs text-white/45"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            sortedData.map((row, i) => {
              const selected = isRowSelected?.(row) ?? false;
              const interactive = Boolean(onRowClick);

              return (
                <tr
                  key={getRowKey ? getRowKey(row, i) : i}
                  onClick={interactive ? () => onRowClick?.(row) : undefined}
                  onKeyDown={
                    interactive
                      ? (event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            onRowClick?.(row);
                          }
                        }
                      : undefined
                  }
                  tabIndex={interactive ? 0 : undefined}
                  aria-selected={interactive ? selected : undefined}
                  className={cn(
                    "transition-colors hover:bg-white/[0.03]",
                    interactive &&
                      "cursor-pointer focus-visible:bg-white/[0.05] focus-visible:outline-none",
                    selected && "bg-[#e10600]/10",
                  )}
                >
                  {columns.map((col, j) => (
                    <td
                      key={`${col.header}-${j}`}
                      className={cn(
                        "whitespace-nowrap px-4 py-3 font-medium text-white/90",
                        col.mono && "mono",
                        col.align === "center" && "text-center",
                        col.align === "right" && "text-right",
                      )}
                    >
                      {typeof col.accessor === "function"
                        ? col.accessor(row)
                        : (row[col.accessor] as ReactNode)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

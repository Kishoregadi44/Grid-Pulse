// =============================================================================
// Grid Pulse — Formatters
// =============================================================================
// Pure, dependency-free display formatters shared across the dashboard. Keeping
// these in one place removes ad-hoc string building from components and gives
// every screen identical number/unit presentation.
// =============================================================================

const NON_NUMERIC_GAP = new Set(["Leader", "—", "DNF", ""]);

export function formatGap(gap: string): string {
  if (NON_NUMERIC_GAP.has(gap) || gap.includes("LAP")) return gap;
  if (gap.startsWith("+") || gap.startsWith("-")) return gap;
  return `+${gap}`;
}

export function formatDelta(seconds: number): string {
  const sign = seconds > 0 ? "+" : seconds < 0 ? "-" : "";
  return `${sign}${Math.abs(seconds).toFixed(3)}`;
}

export function formatLapTime(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return "—";
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const millis = Math.round(milliseconds % 1000);
  return `${minutes}:${seconds.toString().padStart(2, "0")}.${millis.toString().padStart(3, "0")}`;
}

export function formatTemp(celsius: number): string {
  return `${Math.round(celsius)}°C`;
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

export function formatWind(speedKmh: number, direction: string): string {
  return `${Math.round(speedKmh)} km/h ${direction}`;
}

export function formatDistance(km: number): string {
  return `${km.toFixed(1)} km`;
}

export function formatCarNumber(num: number): string {
  return `#${num}`;
}

export function lapTimeToMs(lap: string): number {
  const match = /^(\d+):(\d{2})\.(\d{3})$/.exec(lap);
  if (!match) return Number.POSITIVE_INFINITY;
  const [, minutes, seconds, millis] = match;
  return Number(minutes) * 60000 + Number(seconds) * 1000 + Number(millis);
}

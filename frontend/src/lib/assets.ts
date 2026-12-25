// =============================================================================
// Grid Pulse — Asset Resolver
// =============================================================================
// Maps domain keys to hashed asset URLs with zero per-file imports. Every image
// under src/assets is collected at build time via Vite's import.meta.glob
// (eager, SSR-safe) and matched to a domain key by a normalized-filename
// comparison — so adding an asset requires no code change, and an unknown key
// resolves to `undefined`, which components render as a graceful fallback.
//
//   driverCode → portrait   teamId → car / logo   circuitId → track map
//   compound   → tyre        glyph token → weather PNG
//   country / circuitId → local 4x3 SVG flag
// =============================================================================

import { getTeam } from "./data/teams";
import { getCircuit, isCircuitId } from "./data/circuits";
import { getTyre } from "./data/tyres";
import type { CircuitId, DriverCode, TeamId, TyreCompound } from "./data/types";

type UrlModuleMap = Record<string, string>;

interface IndexedAsset {
  key: string;
  url: string;
}

const driverImages = import.meta.glob("../assets/drivers/*.{webp,png}", {
  eager: true,
  query: "?url",
  import: "default",
}) as UrlModuleMap;
const carImages = import.meta.glob("../assets/cars/*.avif", {
  eager: true,
  query: "?url",
  import: "default",
}) as UrlModuleMap;
const teamLogos = import.meta.glob("../assets/teams/*.{png,svg}", {
  eager: true,
  query: "?url",
  import: "default",
}) as UrlModuleMap;
const circuitMaps = import.meta.glob("../assets/circuits/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as UrlModuleMap;
const tyreImages = import.meta.glob("../assets/tyres/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as UrlModuleMap;
const weatherImages = import.meta.glob("../assets/weather/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as UrlModuleMap;
const flagImages = import.meta.glob("../assets/flags/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
}) as UrlModuleMap;

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function indexAssets(map: UrlModuleMap): IndexedAsset[] {
  return Object.entries(map).map(([path, url]) => {
    const filename = path.split("/").pop() ?? path;
    const stem = filename.replace(/\.[^.]+$/, "");
    return { key: normalize(stem), url };
  });
}

const driverIndex = indexAssets(driverImages);
const carIndex = indexAssets(carImages);
const logoIndex = indexAssets(teamLogos);
const circuitIndex = indexAssets(circuitMaps);
const tyreIndex = indexAssets(tyreImages);
const weatherIndex = indexAssets(weatherImages);

const flagByIso2 = new Map<string, string>(
  Object.entries(flagImages).map(([path, url]) => {
    const filename = path.split("/").pop() ?? path;
    const stem = filename.replace(/\.[^.]+$/, "").toLowerCase();
    return [stem, url];
  }),
);

// Maps IOC / FIA / ISO-3 country codes to local ISO-2 flag filenames.
const CODE_TO_ISO2: Readonly<Record<string, string>> = {
  ARG: "ar",
  ARE: "ae",
  AUS: "au",
  AUT: "at",
  AZE: "az",
  BEL: "be",
  BHR: "bh",
  BRA: "br",
  CAN: "ca",
  CHE: "ch",
  CHN: "cn",
  DEU: "de",
  ESP: "es",
  FIN: "fi",
  FRA: "fr",
  GBR: "gb",
  GER: "de",
  HUN: "hu",
  ITA: "it",
  JPN: "jp",
  KSA: "sa",
  MCO: "mc",
  MEX: "mx",
  MON: "mc",
  NED: "nl",
  NLD: "nl",
  NZL: "nz",
  QAT: "qa",
  SAU: "sa",
  SGP: "sg",
  SIN: "sg",
  SUI: "ch",
  THA: "th",
  UAE: "ae",
  USA: "us",
};

// Maps normalized full country names to local ISO-2 flag filenames.
const NAME_TO_ISO2: Readonly<Record<string, string>> = {
  argentina: "ar",
  australia: "au",
  austria: "at",
  azerbaijan: "az",
  bahrain: "bh",
  belgium: "be",
  brazil: "br",
  canada: "ca",
  china: "cn",
  finland: "fi",
  france: "fr",
  germany: "de",
  greatbritain: "gb",
  hungary: "hu",
  italy: "it",
  japan: "jp",
  mexico: "mx",
  monaco: "mc",
  netherlands: "nl",
  newzealand: "nz",
  qatar: "qa",
  saudiarabia: "sa",
  singapore: "sg",
  spain: "es",
  switzerland: "ch",
  thailand: "th",
  uk: "gb",
  unitedarabemirates: "ae",
  unitedkingdom: "gb",
  unitedstates: "us",
  unitedstatesofamerica: "us",
};

function resolve(index: readonly IndexedAsset[], token: string): string | undefined {
  const target = normalize(token);
  const exact = index.find((entry) => entry.key === target);
  if (exact) return exact.url;
  const partial = index.find((entry) => entry.key.includes(target) || target.includes(entry.key));
  return partial?.url;
}

export function getDriverImage(code: DriverCode): string | undefined {
  return resolve(driverIndex, code);
}

export function getCarImage(teamId: TeamId): string | undefined {
  return resolve(carIndex, getTeam(teamId).assetKey);
}

export function getTeamLogo(teamId: TeamId): string | undefined {
  return resolve(logoIndex, getTeam(teamId).assetKey);
}

export function getCircuitMap(circuitId: CircuitId): string | undefined {
  return resolve(circuitIndex, getCircuit(circuitId).mapToken);
}

export function getTyreImage(compound: TyreCompound): string | undefined {
  return resolve(tyreIndex, getTyre(compound).assetKey);
}

export function getWeatherGlyph(
  token: "drop" | "rain" | "thermometer" | "wind",
): string | undefined {
  return resolve(weatherIndex, token);
}

/**
 * Resolves a local 4x3 SVG country flag URL from an ISO-2 code (e.g. "au"),
 * IOC/FIA/ISO-3 code (e.g. "AUS", "GBR", "MON", "KSA", "NED", "UAE"),
 * full country name (e.g. "United Kingdom"), or a CircuitId (e.g. "albert_park").
 * Never hotlinks external CDNs at runtime; returns undefined if unavailable.
 */
export function getCountryFlag(countryCodeOrCircuitId: string): string | undefined {
  const raw = countryCodeOrCircuitId?.trim();
  if (!raw) return undefined;

  // 1. Direct CircuitId lookup (supports snake_case and kebab-case variants)
  const circuitKey = raw.toLowerCase().replace(/-/g, "_");
  if (isCircuitId(circuitKey)) {
    const circuitCode = getCircuit(circuitKey).countryCode.toUpperCase();
    const iso2 = CODE_TO_ISO2[circuitCode] ?? circuitCode.toLowerCase();
    return flagByIso2.get(iso2);
  }

  // 2. Exact ISO-2 code lookup (avoids substring collisions)
  const lower = raw.toLowerCase();
  if (lower.length === 2 && flagByIso2.has(lower)) {
    return flagByIso2.get(lower);
  }

  // 3. Exact IOC / FIA / ISO-3 code lookup
  const upper = raw.toUpperCase();
  const mappedCode = CODE_TO_ISO2[upper];
  if (mappedCode) {
    return flagByIso2.get(mappedCode);
  }

  // 4. Normalized full country name lookup
  const mappedName = NAME_TO_ISO2[normalize(raw)];
  if (mappedName) {
    return flagByIso2.get(mappedName);
  }

  return undefined;
}

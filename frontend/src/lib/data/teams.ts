// =============================================================================
// Grid Pulse — Team (Constructor) Database
// =============================================================================
// Authoritative identity for the eleven 2026 constructors: livery colors,
// headquarters, power-unit supplier, and the normalized asset key the resolver
// uses to locate each team's car render and logo.
// =============================================================================

import type { Team, TeamId } from "./types";

export const TEAMS: Record<TeamId, Team> = {
  mcl: {
    id: "mcl",
    name: "McLaren F1 Team",
    shortName: "McLaren",
    code: "MCL",
    color: "#ff8000",
    accent: "#ff9e44",
    base: "Woking, United Kingdom",
    powerUnit: "Mercedes",
    assetKey: "mclaren",
  },
  fer: {
    id: "fer",
    name: "Scuderia Ferrari",
    shortName: "Ferrari",
    code: "FER",
    color: "#e8002d",
    accent: "#ff2d46",
    base: "Maranello, Italy",
    powerUnit: "Ferrari",
    assetKey: "ferrari",
  },
  mer: {
    id: "mer",
    name: "Mercedes-AMG Petronas F1 Team",
    shortName: "Mercedes",
    code: "MER",
    color: "#00d7b6",
    accent: "#4be8cf",
    base: "Brackley, United Kingdom",
    powerUnit: "Mercedes",
    assetKey: "mercedes",
  },
  rbr: {
    id: "rbr",
    name: "Oracle Red Bull Racing",
    shortName: "Red Bull",
    code: "RBR",
    color: "#3671c6",
    accent: "#5b8fe0",
    base: "Milton Keynes, United Kingdom",
    powerUnit: "Red Bull Ford",
    assetKey: "redbullracing",
  },
  ast: {
    id: "ast",
    name: "Aston Martin Aramco F1 Team",
    shortName: "Aston Martin",
    code: "AMR",
    color: "#229971",
    accent: "#33b98c",
    base: "Silverstone, United Kingdom",
    powerUnit: "Honda",
    assetKey: "astonmartin",
  },
  alp: {
    id: "alp",
    name: "BWT Alpine F1 Team",
    shortName: "Alpine",
    code: "ALP",
    color: "#0093cc",
    accent: "#2ab6e8",
    base: "Enstone, United Kingdom",
    powerUnit: "Mercedes",
    assetKey: "alpine",
  },
  wil: {
    id: "wil",
    name: "Atlassian Williams Racing",
    shortName: "Williams",
    code: "WIL",
    color: "#1868db",
    accent: "#4b8ff0",
    base: "Grove, United Kingdom",
    powerUnit: "Mercedes",
    assetKey: "williams",
  },
  rb: {
    id: "rb",
    name: "Visa Cash App Racing Bulls F1 Team",
    shortName: "Racing Bulls",
    code: "RB",
    color: "#6c98ff",
    accent: "#93b4ff",
    base: "Faenza, Italy",
    powerUnit: "Red Bull Ford",
    assetKey: "racingbulls",
  },
  haas: {
    id: "haas",
    name: "MoneyGram Haas F1 Team",
    shortName: "Haas",
    code: "HAAS",
    color: "#b6babd",
    accent: "#d6d9db",
    base: "Kannapolis, United States",
    powerUnit: "Ferrari",
    assetKey: "haas",
  },
  audi: {
    id: "audi",
    name: "Audi F1 Team",
    shortName: "Audi",
    code: "AUD",
    color: "#3fb950",
    accent: "#63d476",
    base: "Hinwil, Switzerland",
    powerUnit: "Audi",
    assetKey: "audi",
  },
  cad: {
    id: "cad",
    name: "Cadillac F1 Team",
    shortName: "Cadillac",
    code: "CAD",
    color: "#c9a24b",
    accent: "#e0c070",
    base: "Fishers, United States",
    powerUnit: "Ferrari",
    assetKey: "cadillac",
  },
};

export const TEAM_LIST: readonly Team[] = Object.values(TEAMS);
export const TEAM_COUNT: number = TEAM_LIST.length;

export function getTeam(id: TeamId): Team {
  return TEAMS[id];
}

export function isTeamId(value: string): value is TeamId {
  return Object.prototype.hasOwnProperty.call(TEAMS, value);
}

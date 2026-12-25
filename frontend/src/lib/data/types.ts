// =============================================================================
// Grid Pulse — Domain Type Contract
// =============================================================================
// Single, authoritative set of types for the entire data layer. Every dataset,
// selector, asset lookup and (future) API adapter conforms to the shapes below.
// UI code imports these types — never raw literals — so the mock data sources
// can be swapped for OpenF1 / FastF1 / Ergast without touching any component.
// =============================================================================

/** Three-letter FIA driver code — the stable key for the 2026 grid (22 seats). */
export type DriverCode =
  | "VER"
  | "NOR"
  | "PIA"
  | "LEC"
  | "HAM"
  | "RUS"
  | "ANT"
  | "HAD"
  | "ALO"
  | "STR"
  | "GAS"
  | "COL"
  | "ALB"
  | "SAI"
  | "LAW"
  | "LIN"
  | "OCO"
  | "BEA"
  | "HUL"
  | "BOR"
  | "PER"
  | "BOT"
  | "TSU"
  | "CAM"
  | "HIR";

/** Internal constructor id — short, URL-safe, stable across seasons. */
export type TeamId =
  "mcl" | "fer" | "mer" | "rbr" | "ast" | "alp" | "wil" | "rb" | "haas" | "audi" | "cad";

/** Circuit id following the Ergast `circuitRef` convention. */
export type CircuitId =
  | "albert_park"
  | "shanghai"
  | "suzuka"
  | "bahrain"
  | "jeddah"
  | "miami"
  | "villeneuve"
  | "monaco"
  | "catalunya"
  | "red_bull_ring"
  | "silverstone"
  | "spa"
  | "hungaroring"
  | "zandvoort"
  | "monza"
  | "madrid"
  | "baku"
  | "marina_bay"
  | "americas"
  | "rodriguez"
  | "interlagos"
  | "vegas"
  | "lusail"
  | "yas_marina";

/** Pirelli compound code. S/M/H are the dry range; I/W are wet-weather. */
export enum TyreCompound {
  Soft = "S",
  Medium = "M",
  Hard = "H",
  Intermediate = "I",
  Wet = "W",
}

/** Live running state of a car within a session. */
export enum CarState {
  Running = "running",
  InPit = "pit",
  Out = "out",
}

/** Weekend session kind. Drives session-manager theming and lap semantics. */
export enum SessionType {
  Practice = "practice",
  Qualifying = "qualifying",
  Sprint = "sprint",
  Race = "race",
}

/** Global track flag / status as shown by race control. */
export enum TrackFlag {
  Green = "green",
  Yellow = "yellow",
  SafetyCar = "sc",
  VirtualSafetyCar = "vsc",
  Red = "red",
  Chequered = "chequered",
}

/** Grip state of the racing surface. */
export enum TrackCondition {
  Dry = "dry",
  Damp = "damp",
  Wet = "wet",
}

/** Sky/precipitation condition — the key that selects a weather icon. */
export enum WeatherCondition {
  Clear = "clear",
  PartlyCloudy = "partly-cloudy",
  Cloudy = "cloudy",
  LightRain = "light-rain",
  Rain = "rain",
  Storm = "storm",
}

/** Lifecycle of a calendar round relative to the current session. */
export enum RaceStatus {
  Completed = "completed",
  Live = "live",
  Upcoming = "upcoming",
}

/** Tone for a race-control message, used purely for color-coding. */
export enum MessageTone {
  Info = "info",
  Warning = "warning",
  Positive = "positive",
}

/** Static driver identity. */
export interface Driver {
  code: DriverCode;
  firstName: string;
  lastName: string;
  fullName: string;
  number: number;
  teamId: TeamId;
  nationality: string;
  country: string;
  countryCode: string;
  flag: string;
  isReserve?: boolean;
}

/** Constructor identity: livery colors, base, power unit, asset key. */
export interface Team {
  id: TeamId;
  name: string;
  shortName: string;
  code: string;
  color: string;
  accent: string;
  base: string;
  powerUnit: string;
  assetKey: string;
}

/** Full circuit description. */
export interface Circuit {
  id: CircuitId;
  name: string;
  locality: string;
  country: string;
  countryCode: string;
  flag: string;
  lat: number;
  lng: number;
  alt: number;
  lengthKm: number;
  laps: number;
  corners: number;
  drsZones: number;
  raceDistanceKm: number;
  lapRecord: string;
  lapRecordHolder: string;
  lapRecordYear: number;
  history: string;
  technicalNotes: string;
  mapToken: string;
}

/** A single round on the season calendar. */
export interface CalendarRound {
  round: number;
  circuitId: CircuitId;
  name: string;
  date: string;
  dateRange: string;
  status: RaceStatus;
  hasSprint: boolean;
}

/** One scheduled session within a race weekend. */
export interface WeekendSession {
  type: SessionType;
  label: string;
  day: string;
  time: string;
}

/** Live state of the session currently in progress. */
export interface SessionState {
  type: SessionType;
  label: string;
  circuitId: CircuitId;
  round: number;
  lap: number;
  totalLaps: number;
  flag: TrackFlag;
  safetyCar: boolean;
  virtualSafetyCar: boolean;
  localTime: string;
}

/** Current meteorological snapshot at the circuit. */
export interface Weather {
  condition: WeatherCondition;
  label: string;
  airTemp: number;
  trackTemp: number;
  humidity: number;
  rainChance: number;
  windSpeed: number;
  windDirection: string;
  trackCondition: TrackCondition;
}

/** One row of the drivers' championship. */
export interface DriverStanding {
  position: number;
  code: DriverCode;
  points: number;
  wins: number;
  podiums: number;
}

/** One row of the constructors' championship. */
export interface ConstructorStanding {
  position: number;
  teamId: TeamId;
  points: number;
  wins: number;
}

/** One classification row — the shape an OpenF1 live poll would populate. */
export interface TimingRow {
  position: number;
  code: DriverCode;
  gap: string;
  interval: string;
  tyre: TyreCompound;
  tyreAge: number;
  pitStops: number;
  lastLap: string;
  bestLap: string;
  sector1: string;
  sector2: string;
  sector3: string;
  drs: boolean;
  state: CarState;
}

/** One sample of a single-driver flying-lap trace. */
export interface LapTracePoint {
  x: number;
  speed: number;
  throttle: number;
  brake: number;
  gear: number;
  rpm: number;
}

/** One sample of a two-driver comparison channel (a = primary, b = rival). */
export interface ChannelPoint {
  x: number;
  a: number;
  b: number;
}

/** One sample of a two-driver tyre-wear progression. */
export interface WearPoint {
  lap: number;
  a: number;
  b: number;
}

/** One axis of a two-driver G-force radar. */
export interface GForcePoint {
  axis: string;
  a: number;
  b: number;
}

/** A single race-control feed entry. */
export interface RaceControlMessage {
  time: string;
  message: string;
  tone: MessageTone;
}

/** Model-estimated win probability for a driver. */
export interface WinPrediction {
  code: DriverCode;
  probability: number;
}

/** Estimated overtake likelihood in a live battle. */
export interface OvertakeBattle {
  attacker: DriverCode;
  defender: DriverCode;
  probability: number;
}

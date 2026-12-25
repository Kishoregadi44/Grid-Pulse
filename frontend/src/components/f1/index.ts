// =============================================================================
// F1 Component Library — Public Barrel
// =============================================================================
// Pages consume reusable dashboard components via the @/components/f1 barrel. Each module
// exports its component and its prop/data types. Presentation-only input shapes
// (car damage, ERS/fuel state, tyre corners, chart legends) are defined and
// exported by the component that owns them — they are UI contracts, distinct
// from the Phase 1 domain types in "@/lib/data".
// =============================================================================

export * from "./theme";

// Layout & primitives
export * from "./Panel";
export * from "./SectionHeader";
export * from "./LiveStatusBadge";
export * from "./StatCard";
export * from "./MiniStat";
export * from "./ProgressBar";
export * from "./MiniChartContainer";

// Identity
export * from "./DriverCard";
export * from "./TeamCard";
export * from "./ConstructorCard";
export * from "./DriverSelector";

// Circuit, weather, session
export * from "./WeatherCard";
export * from "./TrackMap";
export * from "./CircuitCard";
export * from "./TrackStatus";
export * from "./SessionInfo";
export * from "./ScheduleGlobeMap";

// Timing & standings
export * from "./TimingTable";
export * from "./StandingsTable";

// Tyres & car
export * from "./TyreIndicator";
export * from "./TyreWearCard";
export * from "./CarDamageView";
export * from "./CarConditionCard";

// Telemetry & cockpit
export * from "./SpeedDisplay";
export * from "./VerticalThrottleBrakeBar";
export * from "./TelemetryGauge";
export * from "./ERSCard";
export * from "./FuelStrategyCard";
export * from "./SectorComparison";
export * from "./LapComparison";

// Strategy & analysis
export * from "./PredictionCard";
export * from "./OvertakeAnalyzer";
export * from "./TeamRadioVisualizer";

// Analytics & historical explorer
export * from "./AnalyticsTable";
export * from "./ChartContainer";
export * from "./FilterBar";
export * from "./InsightCard";
export * from "./KpiCard";
export * from "./MetricCard";

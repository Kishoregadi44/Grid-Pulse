import { useEffect, useRef, useState } from "react";
import { Globe, Minus, Plus } from "lucide-react";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import circuitGeoRaw from "@/lib/data/generated/circuitGeo2026.json";
import type { CircuitId } from "@/lib/data";
import { cn } from "@/lib/utils";

interface CircuitGeoEntry {
  id: string;
  name: string;
  location: string;
  length: number;
  altitude: number;
  coordinates: Array<[number, number]>;
}

const CIRCUIT_GEO = circuitGeoRaw as unknown as Record<string, CircuitGeoEntry>;

export interface ScheduleMapPin {
  round: number;
  name: string;
  circuitId: CircuitId;
  circuitName: string;
  locality: string;
  countryCode: string;
  lat: number;
  lng: number;
  hasSprint: boolean;
  status: string;
  dateRange: string;
  winnerCode?: string | null;
}

export interface ScheduleGlobeMapProps {
  pins: readonly ScheduleMapPin[];
  selectedRound: number;
  focusMode: "globe" | "circuit";
  onSelectRound: (round: number) => void;
  onReturnToGlobe: () => void;
  theme?: "dark" | "light";
  animationsEnabled?: boolean;
  className?: string;
}

const CARTO_DARK_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const CARTO_LIGHT_STYLE = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

function buildMapStyle(theme: "dark" | "light") {
  const token = import.meta.env?.VITE_MAPBOX_TOKEN;
  if (typeof token === "string" && token.trim().length > 0) {
    const mapboxStyleId = theme === "light" ? "light-v11" : "dark-v11";
    return {
      version: 8 as const,
      sources: {
        "mapbox-raster": {
          type: "raster" as const,
          tiles: [
            `https://api.mapbox.com/styles/v1/mapbox/${mapboxStyleId}/tiles/256/{z}/{x}/{y}@2x?access_token=${token.trim()}`,
          ],
          tileSize: 256,
          attribution: "© Mapbox © OpenStreetMap",
        },
      },
      layers: [
        {
          id: "mapbox-raster-layer",
          type: "raster" as const,
          source: "mapbox-raster",
        },
      ],
    };
  }
  return theme === "light" ? CARTO_LIGHT_STYLE : CARTO_DARK_STYLE;
}

function buildPinsFeatureCollection(
  pins: readonly ScheduleMapPin[],
  selectedRound: number,
  focusMode: "globe" | "circuit",
) {
  return {
    type: "FeatureCollection" as const,
    features: pins.map((pin) => ({
      type: "Feature" as const,
      properties: {
        round: pin.round,
        name: pin.name,
        selected: pin.round === selectedRound ? 1 : 0,
        dimmed: focusMode === "circuit" && pin.round !== selectedRound ? 1 : 0,
      },
      geometry: {
        type: "Point" as const,
        coordinates: [pin.lng, pin.lat],
      },
    })),
  };
}

function buildCircuitFeatureCollection(circuitId: CircuitId | undefined) {
  const entry = circuitId ? CIRCUIT_GEO[circuitId] : undefined;
  if (!entry || !entry.coordinates || entry.coordinates.length < 3) {
    return { type: "FeatureCollection" as const, features: [] };
  }
  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: { id: entry.id, name: entry.name },
        geometry: {
          type: "LineString" as const,
          coordinates: entry.coordinates,
        },
      },
    ],
  };
}

function hasWebGLSupport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export function ScheduleGlobeMap({
  pins,
  selectedRound,
  focusMode,
  onSelectRound,
  onReturnToGlobe,
  theme = "dark",
  animationsEnabled = true,
  className,
}: ScheduleGlobeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const onSelectRef = useRef(onSelectRound);
  onSelectRef.current = onSelectRound;

  const [mapReady, setMapReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const activePin = pins.find((p) => p.round === selectedRound) ?? pins[0];

  // Initialize MapLibre GL once with native WebGL GeoJSON circle layers for rock-solid anchoring
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (!hasWebGLSupport()) {
      setWebglFailed(true);
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const mod = await import("maplibre-gl");
        if (cancelled) return;
        const maplibregl = (mod as unknown as { default?: typeof mod }).default ?? mod;
        if (typeof maplibregl.setWorkerUrl === "function") {
          maplibregl.setWorkerUrl(mapWorkerUrl);
        }

        const map = new maplibregl.Map({
          container,
          style: buildMapStyle(theme),
          center: [24, 22],
          zoom: 1.65,
          minZoom: 1.1,
          maxZoom: 16.5,
          pitch: 0,
          attributionControl: false,
        });

        // Position compact attribution in top-left so it never overlaps the bottom race carousel
        map.addControl(new maplibregl.AttributionControl({ compact: true }), "top-left");

        mapRef.current = map;

        map.on("load", () => {
          if (cancelled) return;
          try {
            map.setProjection({ type: "globe" });
          } catch {
            // fallback if unsupported
          }
          try {
            const setSky = (map as unknown as { setSky?: (s: Record<string, unknown>) => void })
              .setSky;
            if (typeof setSky === "function") {
              setSky.call(map, {
                "sky-color": "#020617",
                "sky-horizon-blend": 0.45,
                "horizon-color": "#0f2547",
                "horizon-fog-blend": 0.55,
                "fog-color": "#061224",
                "fog-ground-blend": 0.4,
                "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 5, 0.65, 8, 0],
              });
            }
          } catch {
            // ignore sky styling errors
          }

          try {
            const layers = map.getStyle()?.layers ?? [];
            for (const layer of layers) {
              if (layer.type === "background") {
                map.setPaintProperty(layer.id, "background-color", "#030b1a");
              } else if (layer.id.toLowerCase().includes("water") && layer.type === "fill") {
                map.setPaintProperty(layer.id, "fill-color", "#0a1c36");
              }
            }
          } catch {
            // keep base style colors
          }

          // Circuit outline GeoJSON layers
          if (!map.getSource("selected-circuit")) {
            map.addSource("selected-circuit", {
              type: "geojson",
              data: buildCircuitFeatureCollection(activePin?.circuitId),
            });
            map.addLayer({
              id: "selected-circuit-casing",
              type: "line",
              source: "selected-circuit",
              layout: { "line-join": "round", "line-cap": "round" },
              paint: {
                "line-color": "#020617",
                "line-width": 7,
                "line-opacity": 0.8,
              },
            });
            map.addLayer({
              id: "selected-circuit-line",
              type: "line",
              source: "selected-circuit",
              layout: { "line-join": "round", "line-cap": "round" },
              paint: {
                "line-color": "#f8fafc",
                "line-width": 2.6,
                "line-opacity": 0.96,
              },
            });
          }

          // Native WebGL race pin dots — locked 100% to the GPU globe frame (zero drift!)
          if (!map.getSource("race-pins")) {
            map.addSource("race-pins", {
              type: "geojson",
              data: buildPinsFeatureCollection(pins, selectedRound, focusMode),
            });
            map.addLayer({
              id: "race-pins-halo",
              type: "circle",
              source: "race-pins",
              paint: {
                "circle-radius": ["case", ["==", ["get", "selected"], 1], 11, 0],
                "circle-color": "#34d399",
                "circle-opacity": ["case", ["==", ["get", "dimmed"], 1], 0, 0.25],
                "circle-pitch-alignment": "viewport",
              },
            });
            map.addLayer({
              id: "race-pins-dot",
              type: "circle",
              source: "race-pins",
              paint: {
                "circle-radius": ["case", ["==", ["get", "selected"], 1], 6, 4.5],
                "circle-color": ["case", ["==", ["get", "selected"], 1], "#34d399", "#2dd4bf"],
                "circle-stroke-color": "#f8fafc",
                "circle-stroke-width": 1.6,
                "circle-opacity": ["case", ["==", ["get", "dimmed"], 1], 0.22, 1],
                "circle-stroke-opacity": ["case", ["==", ["get", "dimmed"], 1], 0.22, 1],
                "circle-pitch-alignment": "viewport",
              },
            });

            map.on("click", "race-pins-dot", (ev) => {
              const feat = ev.features?.[0];
              const rnd = Number(feat?.properties?.round);
              if (Number.isFinite(rnd) && rnd > 0) {
                onSelectRef.current(rnd);
              }
            });
            map.on("mouseenter", "race-pins-dot", () => {
              map.getCanvas().style.cursor = "pointer";
            });
            map.on("mouseleave", "race-pins-dot", () => {
              map.getCanvas().style.cursor = "";
            });
          }

          setMapReady(true);
        });

        map.on("error", () => {
          // Do not crash on transient tile errors
        });
      } catch {
        if (!cancelled) setWebglFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setMapReady(false);
    };
  }, [theme]);

  // Sync WebGL pin states smoothly without rebuilding sources/DOM nodes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("race-pins") as GeoJSONSource | undefined;
    if (src) {
      src.setData(buildPinsFeatureCollection(pins, selectedRound, focusMode));
    }
  }, [focusMode, mapReady, pins, selectedRound]);

  // Update GeoJSON circuit outline source when selected round changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("selected-circuit") as GeoJSONSource | undefined;
    if (src) {
      src.setData(buildCircuitFeatureCollection(activePin?.circuitId));
    }
    try {
      const vis = focusMode === "circuit" ? "visible" : "none";
      if (map.getLayer("selected-circuit-line")) {
        map.setLayoutProperty("selected-circuit-line", "visibility", vis);
      }
      if (map.getLayer("selected-circuit-casing")) {
        map.setLayoutProperty("selected-circuit-casing", "visibility", vis);
      }
    } catch {
      // ignore if layer not yet mounted
    }
  }, [activePin?.circuitId, focusMode, mapReady]);

  // Smooth native flyTo transition between global globe & close circuit map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !activePin) return;

    if (focusMode === "circuit") {
      map.flyTo({
        center: [activePin.lng, activePin.lat],
        zoom: 13.6,
        pitch: 18,
        bearing: 0,
        duration: animationsEnabled ? 1300 : 0,
        essential: true,
      });
    } else {
      map.flyTo({
        center: [24, 22],
        zoom: 1.65,
        pitch: 0,
        bearing: 0,
        duration: animationsEnabled ? 1050 : 0,
        essential: true,
      });
    }
  }, [activePin, animationsEnabled, focusMode, mapReady]);

  if (webglFailed) {
    return (
      <div
        className={cn(
          "relative grid h-full w-full place-items-center bg-[#020817] text-xs text-white/60",
          className,
        )}
      >
        WebGL is unavailable in this browser context.
      </div>
    );
  }

  return (
    <div
      className={cn("relative h-full w-full overflow-hidden", className)}
      style={{
        background: "radial-gradient(circle at 50% 48%, #0a1f44 0%, #030b1c 48%, #02050d 100%)",
      }}
    >
      <div ref={containerRef} className="h-full w-full" />

      <div className="pointer-events-auto absolute right-4 top-4 z-20 flex flex-col gap-1.5">
        {focusMode === "circuit" && (
          <button
            type="button"
            onClick={onReturnToGlobe}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#060d1f]/90 px-2.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur transition hover:bg-[#0d1936]"
          >
            <Globe className="h-3.5 w-3.5 text-emerald-400" />
            Globe View
          </button>
        )}
        <div className="flex flex-col overflow-hidden rounded-md border border-white/15 bg-[#060d1f]/85 backdrop-blur">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
            className="grid h-8 w-8 place-items-center border-b border-white/10 text-white/80 hover:bg-white/10 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
            className="grid h-8 w-8 place-items-center text-white/80 hover:bg-white/10 hover:text-white"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

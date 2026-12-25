<div align="center">

<img src="docs/assets/grid-pulse-banner.svg" alt="Grid Pulse — Beyond the Lap. Into the Data." width="100%" />

# Grid Pulse

**Beyond the Lap. Into the Data.**

An open-source Formula 1 analytics platform featuring a timestamp-driven race replay engine, synchronized telemetry comparison, historical driver and constructor analytics, FIA technical visualizations, and an F1 start-light reaction test.

[![Release](https://img.shields.io/badge/release-v1.0.0-e10600?style=flat-square)](https://github.com/Kishoregadi44/Grid-Pulse/releases/tag/v1.0.0)
[![Live Site](https://img.shields.io/badge/live-f1.gridpulse.workers.dev-e10600?style=flat-square)](https://f1.gridpulse.workers.dev/)
[![License: MIT](https://img.shields.io/badge/license-MIT-1f2937?style=flat-square)](LICENSE)
[![Frontend](https://img.shields.io/badge/frontend-React%20%2B%20TanStack%20Start-111827?style=flat-square)](frontend/)
[![Backend](https://img.shields.io/badge/backend-Python%20%2B%20SQLite-111827?style=flat-square)](backend/)

[Features](#features) · [Architecture](#architecture) · [Tech Stack](#tech-stack) · [Getting Started](#getting-started) · [Data Sources](#data-sources) · [Roadmap](#roadmap) · [Contributing](#contributing)

</div>

---

## Visual Overview

This public repository intentionally excludes trademarked team logos, driver portraits, car renders, team radio audio, and third-party telemetry archives. As a result, screenshots containing excluded media are not bundled here.

All open-source UI routes, charts, circuit maps, country flags (`flag-icons`, MIT), and interactive replay controls run out of the box once you supply local datasets (see [Data Requirements & Sources](#data-sources)).

---

## Features

- **Synchronized Race Replay (`/live-timing`)** — Timestamp-driven master replay clock (`replayTimeMs`) synchronizing classification, gaps, intervals, tyre stints, pit stops, race control, weather, and circuit map positions from the same timeline.
- **Driver Monitoring & Telemetry Comparison (`/driver-monitor`, `/telemetry`)** — Aligned two-driver comparisons for genuine telemetry channels (speed, RPM, gear, throttle, brake), lap/sector progression, and speed-trap readings (`ST`, `I1`, `I2`).
- **Driver & Constructor Analytics (`/driver-standings`, `/constructor-standings`, `/drivers`, `/teams`, `/driver-stats`, `/head-to-head`, `/results`)** — Championship evolution, points distribution, teammate head-to-head splits, and historical per-circuit statistics.
- **Pit-Stop & Strategy Analysis (`/pit-stops`)** — Strictly separates stationary pit-box duration (`Stop`) from pit-lane transit (`Pit lane`) without deriving one from the other.
- **FIA Technical Visualizations (`/technical`)** — Interactive car diagram highlighting power unit elements and technical upgrades sourced from official FIA submission documents, gated to report timestamps.
- **Interactive Circuit Maps (`/schedule`)** — Geographic circuit outlines built with MapLibre GL using open-source GeoJSON geometry.
- **F1 Reaction Test (`/game`)** — Five-light start sequence with randomized hold, keyboard (`Space`) and touch support, jump-start detection, `localStorage` persistence, and comparison against Valtteri Bottas's `0.201s` 2017 Austrian GP reaction benchmark.

---

## Architecture

```mermaid
flowchart LR
    subgraph Sources["External Data Sources (Not Bundled)"]
        TI["TracingInsights 2026\nPer-lap telemetry & timing"]
        OF1["OpenF1 API\nPit stops & speed traps"]
        FIA["FIA Documents\nPU & car presentations"]
    end

    subgraph Backend["Python Backend (backend/)"]
        ETL["ETL Pipeline\nbackend/etl/"]
        DB["SQLite DB\nf1_analytics.db"]
        CACHE["Gzipped Replay Caches\n*.json.gz"]
        API["REST API\nbackend/api/server.py"]
    end

    subgraph Frontend["React + TanStack Start (frontend/)"]
        CLOCK["Shared ReplayProvider\n(replayTimeMs)"]
        ROUTES["App Routes\nLive Timing · Telemetry · Technical\nStandings · Schedule · Game"]
        VIZ["Recharts & MapLibre GL"]
    end

    TI --> ETL
    OF1 --> ETL
    FIA --> ETL
    ETL --> DB
    ETL --> CACHE
    DB --> API
    CACHE --> API
    API -->|"/api/v1/* (gzip, CORS, rate-limit)"| CLOCK
    CLOCK --> ROUTES
    ROUTES --> VIZ
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React, TypeScript, TanStack Start, TanStack Router, Vite |
| **Data Visualization & Maps** | Recharts, MapLibre GL |
| **Backend** | Python 3.11+, stdlib `ThreadingHTTPServer` / FastAPI-compatible contract |
| **Storage & Caching** | SQLite, gzipped JSON replay caches (`*.json.gz`) |
| **Containerization** | Docker (`backend/Dockerfile`) |

---

## Repository Structure

```text
Grid-Pulse/
├── docs/
│   └── assets/
│       └── grid-pulse-banner.svg     # Original Grid Pulse SVG banner
├── backend/
│   ├── api/
│   │   └── server.py                 # REST API with CORS, rate limiting, gzip & cache headers
│   ├── etl/
│   │   ├── export_dashboard_details.py
│   │   ├── ingest.py
│   │   ├── ingest_2027_calendar.py
│   │   ├── ingest_tracinginsights_2026.py
│   │   └── replay_telemetry.py
│   ├── tests/
│   │   ├── test_analytics.py         # Skips cleanly when optional ML/DB assets are absent
│   │   └── test_dashboard_details.py # Unit tests + optional dataset-gated checks
│   └── Dockerfile
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/flags/             # Country flag SVGs (flag-icons, MIT)
│   │   ├── components/               # f1/, layout/, and ui/ components
│   │   ├── lib/                      # Replay clock, design system, formatters & data layer
│   │   └── routes/                   # File-based TanStack routes
│   ├── .env.example
│   ├── package.json
│   └── vite.config.ts
├── CONTRIBUTING.md
├── LICENSE
└── THIRD_PARTY_NOTICES.md
```

---

## Getting Started

### Prerequisites

- **Node.js** 18+ and `npm`
- **Python** 3.11+

### 1. Clone the repository

```bash
git clone https://github.com/Kishoregadi44/Grid-Pulse.git
cd Grid-Pulse
```

### 2. Run the frontend

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

Verify types and production build:

```bash
npx tsc --noEmit
npm run build
```

### 3. Run the backend API

From the repository root:

```bash
python backend/api/server.py \
  --host 127.0.0.1 \
  --port 8000 \
  --db backend/data/f1_analytics.db \
  --generated-dir frontend/src/lib/data/generated \
  --ti-cache-dir backend/data/tracinginsights_2026
```

### 4. Run backend tests

```bash
python -m unittest discover -s backend/tests -v
```

Dataset-dependent tests skip explicitly when optional local datasets or the optional `backend.ml` module are not present.

---

## Data Sources

Original application code is licensed under the MIT License. External datasets and proprietary media are **not redistributed** in this repository.

| Source | Usage | Redistributed? |
| --- | --- | --- |
| [`flag-icons`](https://github.com/lipis/flag-icons) | Country flag SVGs (`frontend/src/assets/flags/`) | Yes (MIT) |
| [`bacinger/f1-circuits`](https://github.com/bacinger/f1-circuits) | Geographic circuit GeoJSON (`circuitGeo2026.json`) | Yes |
| TracingInsights 2026 | Community per-lap telemetry & timing archive | No (local cache) |
| [OpenF1](https://openf1.org) | Historical pit-stop and speed-trap data | No (API / local cache) |
| [FIA Documents](https://www.fia.com/documents) | Official PU element & car presentation reports | No (linked directly) |

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for full attribution and the list of excluded proprietary/trademarked assets.

---

## Roadmap

### Completed — v1.0.0

- Timestamp-driven race replay engine shared across Live Timing, Driver Monitor, and Telemetry
- High-frequency telemetry comparison and continuous X/Y track positioning
- Historical driver/constructor analytics, standings, and teammate head-to-head views
- Stationary `Stop` vs. `Pit lane` duration separation
- Interactive FIA technical upgrade & power unit usage visualizations
- MapLibre GL circuit maps and F1 start-light reaction test (`/game`)
- Hardened backend API with configurable `CORS_ALLOWED_ORIGINS`, per-IP rate limiting, gzip encoding, and immutable cache headers

### Planned — v2

- Automated live timing ingestion
- Automatic race and session discovery
- Continuous data persistence
- Automatic race replay generation

---

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Do not commit secrets, proprietary media, or unverified third-party datasets.

## License

Original source code is released under the [MIT License](LICENSE).

## Disclaimer

Grid Pulse is an independent fan-developed project and is **not** affiliated with, endorsed by, or connected to Formula 1, the Formula One Group, the FIA, or any Formula 1 team.

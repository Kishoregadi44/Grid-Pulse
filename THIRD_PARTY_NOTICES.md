# Third-Party Notices & Attribution

This repository contains original application code and open-source assets whose redistribution is permitted.

## Included Open-Source Assets
- **Country Flags (`frontend/src/assets/flags/`)** — `flag-icons@7.2.3` (MIT License).
- **Circuit GeoJSON (`circuitGeo2026.json`)** — `bacinger/f1-circuits` (open-source geographic circuit outlines).

## External Data Sources (Not Redistributed)
- **TracingInsights 2026** — Community Formula 1 telemetry archive (used locally to build replay caches).
- **OpenF1 (`https://openf1.org`)** — Public historical Formula 1 timing, pit-stop, and speed-trap API.
- **FIA Decision Documents (`https://www.fia.com/documents`)** — Official technical reports linked directly from the application.

## Excluded Proprietary / Trademarked Content
Intentionally excluded from Git history:
- Team logos (`src/assets/teams/`)
- Driver portraits (`src/assets/drivers/`)
- Car profile renders (`src/assets/cars/`)
- Team radio audio files (MP3)
- Compiled replay telemetry caches (`*.json.gz`), raw telemetry, and SQLite database (`f1_analytics.db`)

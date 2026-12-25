# Grid Pulse (v1.0.0)

Open-source Formula 1 analytics, timestamp-driven race replay, telemetry comparison, and reaction-test web application built with **React**, **TanStack Start / Router**, **Recharts**, **MapLibre GL**, and a **Python** analytics API.

## Repository Structure
- `frontend/` — React + TypeScript + Vite + TanStack Start frontend.
- `backend/api/` — Zero-dependency stdlib/FastAPI REST API with configurable `CORS_ALLOWED_ORIGINS`, per-IP rate limiting, gzip compression, and immutable cache headers.
- `backend/etl/` — Data compilation & replay cache pipeline.
- `backend/tests/` — Backend unit test suite (`20/20` tests).
- `backend/Dockerfile` — Minimal production backend container definition.

## Local Setup
```bash
cd frontend && cp .env.example .env && npm install && npm run dev
```
```bash
python backend/api/server.py --host 127.0.0.1 --port 8000   --db backend/data/f1_analytics.db   --generated-dir frontend/src/lib/data/generated   --ti-cache-dir backend/data/tracinginsights_2026
```

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for attribution and excluded third-party media.

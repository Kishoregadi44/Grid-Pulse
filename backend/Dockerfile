# Minimal production Python backend image (SQLite + pre-compiled *.json.gz replay caches only)
FROM python:3.11-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173 \
    API_RATE_LIMIT_PER_MIN=120

COPY backend/api ./backend/api
COPY backend/etl ./backend/etl
COPY backend/data/f1_analytics.db ./backend/data/f1_analytics.db
COPY race-control-prime-main/race-control-prime-main/src/lib/data/generated ./generated

# Mount or copy ONLY compiled *.json.gz replay caches into /app/backend/data/tracinginsights_2026
EXPOSE 8000
CMD ["sh", "-c", "python backend/api/server.py --host 0.0.0.0 --port ${PORT} --db backend/data/f1_analytics.db --generated-dir generated --ti-cache-dir backend/data/tracinginsights_2026"]

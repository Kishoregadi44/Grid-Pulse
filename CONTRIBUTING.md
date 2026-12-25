# Contributing to Grid Pulse

1. Fork and create a feature branch.
2. Do **not** commit `.env` files, API keys, raw telemetry archives, or copyrighted F1 logos/portraits/car renders.
3. Run checks before opening a PR:
   - Frontend: `cd frontend && npm run lint && npx tsc --noEmit && npm run build`
   - Backend: `python -m unittest discover -s backend/tests -v`
4. Keep UI metrics honest — never fabricate telemetry, stationary pit-stop durations, or unavailable hardware sensors.

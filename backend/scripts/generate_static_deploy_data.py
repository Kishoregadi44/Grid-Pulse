"""Local static-first deployment data generator for Grid Pulse (Cloudflare Workers).

Exports all read-only /api/v1/* endpoints from the existing Python AnalyticsService
and copies gzipped replay caches into a gitignored static directory (default:
`frontend/public/static-api/`) with exact API contract parity.

Generated deployment data MUST stay out of public GitHub.
"""

from __future__ import annotations

import argparse
import gzip
import json
import shutil
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.api.server import AnalyticsService
from backend.etl.ingest_tracinginsights_2026 import CALENDAR_2026


def _write_json(path: Path, payload: Any) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    path.write_bytes(raw)
    return len(raw)


def _find_replay_gz_files(cache_dir: Path) -> list[Path]:
    return sorted(cache_dir.rglob("*.json.gz"))


def generate_static_data(
    db_path: Path,
    generated_dir: Path,
    ti_cache_dir: Path,
    out_dir: Path,
    copy_replays: bool = True,
) -> dict[str, Any]:
    if not db_path.exists():
        raise FileNotFoundError(f"SQLite database not found: {db_path}")
    if not generated_dir.exists():
        raise FileNotFoundError(f"Generated data directory not found: {generated_dir}")

    service = AnalyticsService(
        db_path=db_path,
        generated_dir=generated_dir,
        ti_cache_dir=ti_cache_dir,
    )

    api_root = out_dir / "api" / "v1"
    exported = 0
    total_bytes = 0

    def emit(rel: str, payload: Any) -> None:
        nonlocal exported, total_bytes
        total_bytes += _write_json(api_root / rel, payload)
        exported += 1

    # Core read-only endpoints matching backend/api/server.py
    emit("health.json", service.health())
    emit("2026/overview.json", service.overview_2026())
    emit("2026/standings.json", service.standings_2026())
    emit("2026/teams.json", service.teams_2026())
    emit("analytics/overview.json", service.overview())

    # Round-level endpoints (R1..R23)
    rounds_ok: list[int] = []
    for rnd in range(1, 24):
        try:
            emit(f"2026/rounds/{rnd}.json", service.round_2026(rnd))
            rounds_ok.append(rnd)
        except Exception:
            continue
        try:
            emit(f"predictions/{rnd}.json", service.predictions_for_round(rnd))
        except Exception:
            pass

    # Replay gzip cache staging mapped to numeric round paths via CALENDAR_2026
    replays_copied = 0
    replay_bytes = 0
    if copy_replays and ti_cache_dir.exists():
        replay_out = out_dir / "replay"
        if replay_out.exists():
            shutil.rmtree(replay_out)
        name_to_round: dict[str, int] = {}
        for entry in CALENDAR_2026:
            rnd = int(entry["round"])
            for key in ("ti_folder", "folder", "eventName", "name", "gpName"):
                val = entry.get(key)
                if isinstance(val, str) and val.strip():
                    name_to_round[val.strip().lower()] = rnd
        for src in _find_replay_gz_files(ti_cache_dir):
            rel = src.relative_to(ti_cache_dir)
            parts = rel.parts
            if len(parts) < 3:
                continue
            gp_folder = parts[0].strip().lower()
            rnd = name_to_round.get(gp_folder)
            if rnd is None:
                continue
            fname = parts[-1]
            if fname == "replay_timeline_v1.json.gz":
                dst = replay_out / str(rnd) / "timeline.json.gz"
            elif fname == "replay_positions_v1.json.gz":
                dst = replay_out / str(rnd) / "positions.json.gz"
            elif fname == "replay_tel_v1.json.gz" and len(parts) >= 4:
                drv = parts[2].upper()
                dst = replay_out / str(rnd) / "drivers" / f"{drv}.json.gz"
            else:
                continue
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            replays_copied += 1
            replay_bytes += dst.stat().st_size

    manifest = {
        "mode": "static-first",
        "version": "v1",
        "apiEndpointsExported": exported,
        "apiBytes": total_bytes,
        "roundsExported": rounds_ok,
        "replayFilesCopied": replays_copied,
        "replayBytes": replay_bytes,
    }
    _write_json(out_dir / "manifest.json", manifest)
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate static-first Cloudflare deployment data for Grid Pulse.")
    parser.add_argument("--db", type=Path, required=True, help="Path to f1_analytics.db")
    parser.add_argument("--generated-dir", type=Path, required=True, help="Path to generated JSON directory")
    parser.add_argument("--ti-cache-dir", type=Path, required=True, help="Path to tracinginsights_2026 replay cache dir")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=ROOT / "frontend" / "public" / "static-api",
        help="Gitignored output directory for static deployment artifacts",
    )
    parser.add_argument("--skip-replays", action="store_true", help="Only export API JSON responses")
    args = parser.parse_args()

    result = generate_static_data(
        db_path=args.db,
        generated_dir=args.generated_dir,
        ti_cache_dir=args.ti_cache_dir,
        out_dir=args.out_dir,
        copy_replays=not args.skip_replays,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()

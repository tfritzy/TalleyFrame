# Tallyframe

Count people, vehicles and other objects in video. Upload a recording or connect a live stream, pick what to count, then draw lines and zones on the results to count crossings and visits.

Each object is detected and tracked once per video, so it's counted once. Lines and zones are applied to the stored tracks in the browser, so counts update instantly when you move them.

## Features

- Three ways to choose what to count: 80 everyday objects, a catalog of about 4,500 types, or a plain-language description.
- Standard or High detail. High runs the detector on tiles to find small and distant objects.
- Results page with the video, every object outlined and numbered, running counts, a timeline and a filterable event list.
- Counting lines with direction, and polygon zones with entries and exits.
- Reports with totals, per-line and per-zone breakdowns, a chart over time and the busiest moments, exported as PDF, CSV or JSON.
- A REST API on every plan, with keys in account settings.
- Live streams (RTSP, RTMP, HLS) on paid plans.

## How it's built

| Part | Stack |
| --- | --- |
| `web/` | React, TypeScript, Vite. Deployed to Cloudflare Pages; a Pages Function proxies `/api` to the API. |
| `api/` | Python, FastAPI, Postgres. Runs on Railway from `api/Dockerfile`. Detection with Ultralytics YOLO11 and YOLOE, tracking with ByteTrack. |
| `deploy/` | Modal app for the GPU workers, which the API starts once per count. |

Videos are uploaded straight to Cloudflare R2 with presigned URLs, normalized to at most 1080p and 30 fps, then processed on a GPU. Track data is stored as compressed JSON and line and zone counting runs on both the server (for the API) and in the browser, with the same rules and tests.

## Running locally

You need Python 3.12+, Node 24+, Postgres and ffmpeg.

```bash
createdb tallyframe
cp .env.example .env

python -m venv .venv && . .venv/bin/activate
pip install -r api/requirements-dev.txt

set -a; . ./.env; set +a
cd api && uvicorn tallyframe.main:app --port 8000
```

In another terminal:

```bash
cd web && npm install && npm run dev
```

Open http://localhost:5173. Without Stripe and Resend keys, sign-in links are printed in the API log and checkout is simulated. Model weights download on first use.

## Tests

```bash
createdb tallyframe_test
export TEST_DATABASE_URL=postgresql://postgres@localhost/tallyframe_test
cd api && python -m pytest -q
cd web && npm test && npm run typecheck
```

## Deploying

See [LAUNCH.md](LAUNCH.md) for the accounts, settings and first deploy.

## License

[AGPL-3.0](LICENSE). Ultralytics models are also AGPL-3.0.

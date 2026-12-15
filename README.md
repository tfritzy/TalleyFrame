# Tallyframe

Count people, cars, animals and thousands of other things in videos and live streams.

Upload a video or paste a stream link, pick what to count, and get a report: totals by type, counts over time, the busiest moments with marked-up frames, and in/out counts for any lines and zones you draw. Lines and zones are worked out from the saved tracks, so changing them never runs the detector again.

## Features

- Everyday objects (80 types), a broad catalog of thousands of types, or a plain-language description of what to count.
- Standard and High detail. High is for small or faraway things, like cars far down a highway.
- A scrubbable player with the detections drawn on top and running counts.
- A list with one row per counted object or crossing. Clicking a row jumps the video there and highlights the object.
- Printable report with PDF, CSV and JSON export.
- Free test run, monthly plans, extra minute packs, and pay-per-video checkout with no account.
- An HTTP API on every plan.

## How it runs

| Part | Service |
|---|---|
| Web app | React and Vite on Cloudflare Pages, with a Pages Function that forwards `/api` |
| API | FastAPI on Modal, scaled to zero |
| Counting | Ultralytics YOLO11 and YOLOE on Modal GPUs, started per job |
| Database | Neon Postgres |
| Files | Cloudflare R2 |
| Email | Resend |
| Payments | Stripe Checkout and the customer portal |

Prices, plan limits and the cost multipliers live in `backend/app/plans.py` and can be changed with environment variables.

## Run it locally

Backend (Python 3.12 or later and ffmpeg):

```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
python -m app.registry download
uvicorn app.main:app --reload --port 8000
```

With no settings it uses SQLite and the `data` folder, runs counts in a background thread, and prints sign-in links to the console in place of sending email.

Frontend:

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. The dev server forwards `/api` to port 8000.

Tests:

```bash
cd backend && pytest
cd frontend && npm run typecheck && npm test
```

## Deploying

Every push to `main` runs the tests and then deploys the API to Modal and the web app to Cloudflare Pages. See [LAUNCH.md](LAUNCH.md) for the accounts to set up and the GitHub Actions secrets the workflow needs.

## License

AGPL-3.0. See [LICENSE](LICENSE). The YOLO models from Ultralytics are AGPL-3.0 as well.

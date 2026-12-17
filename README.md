# Tallyframe

Count cars, people and almost anything else in video. Upload a video, draw lines and areas, and get counts by direction and time of day, with a playback that shows every detection.

## Layout

- `web/`: the Next.js app, API, accounts (Better Auth), billing (Stripe) and database (Postgres with Drizzle).
- `worker/`: the GPU worker on Modal that finds and tracks objects. It has no credentials of its own: it reads and writes through presigned URLs and reports back with a signed callback.

## Running locally

```sh
cd web
cp .env.example .env.local   # fill in what you need; most services are optional in development
npm install
npm run migrate
npm run dev
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`. Worker tests: `cd worker && pytest`.

## Deploys

Pushing to `main` runs the checks, deploys the API to Railway QA and applies database migrations on start. Production deploys from the `production` environment workflow.

## Credits

Test videos come from the Intel IoT DevKit sample videos (https://github.com/intel-iot-devkit/sample-videos), licensed under CC BY 4.0.

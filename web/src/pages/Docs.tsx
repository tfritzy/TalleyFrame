import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../lib/app-state";
import { useTitle } from "../lib/hooks";

const CodeBlock = ({ code, label }: { code: string; label: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code-wrap">
      <pre className="code-block" aria-label={label}>
        <code>{code}</code>
      </pre>
      <button
        type="button"
        className="code-copy btn btn-sm"
        onClick={() =>
          navigator.clipboard
            .writeText(code)
            .then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => undefined)
        }
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
};

const Endpoint = ({ method, path }: { method: string; path: string }) => (
  <p className="endpoint">
    <span className={`method method-${method.toLowerCase()}`}>{method}</span>
    <code>{path}</code>
  </p>
);

const SECTIONS = [
  ["auth", "Authentication"],
  ["quickstart", "Quick start"],
  ["uploads", "Uploads"],
  ["jobs", "Counts"],
  ["settings", "Count settings"],
  ["regions", "Lines and zones"],
  ["results", "Results"],
  ["streams", "Live streams"],
  ["errors", "Errors and limits"],
] as const;

export const Docs = () => {
  useTitle("API docs");
  const { config } = useApp();
  const base = `${window.location.origin}/api/v1`;
  const multipliers = config?.multipliers;

  const quickstart = `# 1. Create an upload
curl -s ${base}/uploads \\
  -H "Authorization: Bearer $TALLYFRAME_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"filename": "lot.mp4", "size_bytes": 48211203, "content_type": "video/mp4"}'
# => {"id": "UPLOAD_ID", "upload_url": "https://...", "headers": {"Content-Type": "video/mp4"}}

# 2. Send the file to upload_url with the returned headers
curl -s -X PUT "$UPLOAD_URL" -H "Content-Type: video/mp4" --data-binary @lot.mp4

# 3. Mark the upload complete
curl -s -X POST ${base}/uploads/UPLOAD_ID/complete -H "Authorization: Bearer $TALLYFRAME_KEY"

# 4. Start a count
curl -s ${base}/jobs \\
  -H "Authorization: Bearer $TALLYFRAME_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"upload_id": "UPLOAD_ID", "settings": {"model": "everyday", "classes": ["person", "car"], "detail": "standard"}}'

# 5. Check progress until status is "succeeded"
curl -s ${base}/jobs/JOB_ID -H "Authorization: Bearer $TALLYFRAME_KEY"

# 6. Get counts for a line
curl -s ${base}/jobs/JOB_ID/counts \\
  -H "Authorization: Bearer $TALLYFRAME_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"regions": [{"id": "gate", "kind": "line", "name": "Gate", "points": [[0.2, 0.6], [0.8, 0.6]]}]}'`;

  return (
    <div className="container page docs">
      <nav className="docs-nav" aria-label="On this page">
        <p className="panel-title">API</p>
        <ul>
          {SECTIONS.map(([id, title]) => (
            <li key={id}>
              <a href={`#${id}`}>{title}</a>
            </li>
          ))}
        </ul>
      </nav>
      <article className="docs-body prose">
        <h1>API</h1>
        <p className="lead">
          Everything you can do in Tallyframe, you can do over HTTP. The API is available on every plan and uses the same minutes and
          limits as your account.
        </p>
        <p>
          Base URL: <code>{base}</code>
        </p>

        <h2 id="auth">Authentication</h2>
        <p>
          Create a key under <Link to="/account#api-keys">Account, API keys</Link>, then send it as a bearer token with every request.
          Requests and responses are JSON.
        </p>
        <CodeBlock label="Authorization header" code={`Authorization: Bearer tf_...`} />

        <h2 id="quickstart">Quick start</h2>
        <p>Upload a video, start a count, wait for it to finish, then ask for counts with any lines or zones you like.</p>
        <CodeBlock label="Quick start" code={quickstart} />

        <h2 id="uploads">Uploads</h2>
        <Endpoint method="POST" path="/uploads" />
        <p>
          Body: <code>filename</code>, <code>size_bytes</code> and <code>content_type</code>. Returns an <code>id</code>, a short-lived{" "}
          <code>upload_url</code> and the <code>headers</code> to send with it. Files can be up to 4 GB. Upload with a single{" "}
          <code>PUT</code> of the raw file.
        </p>
        <Endpoint method="POST" path="/uploads/{id}/complete" />
        <p>
          Call this after the file is uploaded. Tallyframe reads the video and returns <code>duration_seconds</code>, <code>width</code>,{" "}
          <code>height</code> and <code>fps</code>. Unused uploads are deleted after 24 hours.
        </p>

        <h2 id="jobs">Counts</h2>
        <Endpoint method="POST" path="/quote" />
        <p>
          Same body as starting a count. Returns <code>billable_minutes</code>, the <code>multiplier</code> and its parts, and{" "}
          <code>account.available_minutes</code>, without starting anything.
        </p>
        <Endpoint method="POST" path="/jobs" />
        <p>
          Body: <code>upload_id</code> and <code>settings</code>, plus an optional <code>name</code>. The minutes are reserved when the
          count starts and returned if it fails.
        </p>
        <Endpoint method="GET" path="/jobs/{id}" />
        <p>
          Returns the count with its <code>status</code>: <code>queued</code>, <code>running</code>, <code>succeeded</code>,{" "}
          <code>failed</code> or <code>expired</code>. While running, <code>progress</code> goes from 0 to 1. Polling every few seconds is
          fine.
        </p>
        <Endpoint method="GET" path="/jobs" />
        <p>
          Your counts, newest first. Use <code>limit</code> (up to 100) and <code>before</code> (an ISO time) to page.
        </p>
        <Endpoint method="DELETE" path="/jobs/{id}" />
        <p>Deletes the video and results.</p>

        <h2 id="settings">Count settings</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">Values</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>model</code>
                </td>
                <td>
                  <code>everyday</code> (80 common types), <code>broad</code> (more than 4,500 types) or <code>describe</code> (your own
                  words)
                </td>
              </tr>
              <tr>
                <td>
                  <code>classes</code>
                </td>
                <td>
                  For <code>everyday</code> and <code>broad</code>: type names to count. Empty means all types. Picking up to{" "}
                  {multipliers?.broad_narrow_max_types ?? 20} broad types keeps the standard rate; all broad types use{" "}
                  {multipliers?.broad_full ?? 2}× minutes. Lists: <code>GET /catalog/everyday</code>, <code>GET /catalog/broad</code>.
                </td>
              </tr>
              <tr>
                <td>
                  <code>prompts</code>
                </td>
                <td>
                  For <code>describe</code>: up to 10 short descriptions, such as <code>"person with a stroller"</code>.
                </td>
              </tr>
              <tr>
                <td>
                  <code>detail</code>
                </td>
                <td>
                  <code>standard</code> or <code>high</code>. High finds small and distant objects and uses {multipliers?.detail_high ?? 3}×
                  minutes.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2 id="regions">Lines and zones</h2>
        <p>
          Points are fractions of the frame, from <code>[0, 0]</code> at the top left to <code>[1, 1]</code> at the bottom right. A line
          has two points and a zone has 3 to 32. Up to 20 per count.
        </p>
        <CodeBlock
          label="Region example"
          code={`{"id": "door", "kind": "line", "name": "Front door", "points": [[0.42, 0.30], [0.42, 0.90]]}`}
        />
        <p>
          An object crossing a line counts once in each direction. Facing from the first point to the second, crossing from left to
          right is <code>in</code>, which is the side the arrow points to in the app. Swap the points to flip it. For zones, entering is <code>in</code> and leaving is <code>out</code>.
        </p>
        <Endpoint method="PUT" path="/jobs/{id}/regions" />
        <p>
          Saves lines and zones on the count, so they show in the app. Body: <code>{`{"regions": [...]}`}</code>.
        </p>

        <h2 id="results">Results</h2>
        <Endpoint method="POST" path="/jobs/{id}/counts" />
        <p>
          Returns <code>totals</code> and <code>events</code> for the given <code>regions</code>, or the saved ones if you send none.
          This is free and can be called as often as you like.
        </p>
        <CodeBlock
          label="Counts response"
          code={`{
  "totals": {
    "objects": [{"label": "person", "count": 41}, {"label": "car", "count": 12}],
    "regions": [{"id": "door", "name": "Front door", "kind": "line", "in": 18, "out": 15,
                 "by_label": [{"label": "person", "in": 18, "out": 15}]}]
  },
  "events": [
    {"time": 3.2, "track_id": 7, "label": "person", "kind": "appear", "region_id": null, "direction": null},
    {"time": 5.8, "track_id": 7, "label": "person", "kind": "cross", "region_id": "door", "direction": "in"}
  ]
}`}
        />
        <p>
          The raw tracking data is linked from <code>urls.tracks</code> on the count: gzipped JSON with every object's box on every frame,
          as fractions of the frame multiplied by <code>box_scale</code>. <code>urls.video</code> is the processed video. Both links
          expire after a few hours, so fetch the count again for fresh ones.
        </p>

        <h2 id="streams">Live streams</h2>
        <p>
          On Starter and Pro, start a count with <code>stream_url</code> and <code>stream_minutes</code> instead of{" "}
          <code>upload_id</code>. RTSP, RTMP and HLS (https) streams work. Tallyframe records for the time you set, then counts. You're
          charged for the minutes actually recorded.
        </p>

        <h2 id="errors">Errors and limits</h2>
        <p>
          Errors return a status code and a message you can show to people: <code>{`{"error": "Your plan handles videos up to 1 minute long."}`}</code>
        </p>
        <ul>
          <li>
            <code>400</code> the request isn't valid
          </li>
          <li>
            <code>401</code> the key is missing or revoked
          </li>
          <li>
            <code>402</code> not enough minutes, or the video is longer than your plan allows
          </li>
          <li>
            <code>404</code> not found
          </li>
          <li>
            <code>429</code> too many requests (120 a minute per key), or too many counts running at once
          </li>
        </ul>
        <p>
          Plan limits are on the <Link to="/pricing">pricing page</Link>.
        </p>
      </article>
    </div>
  );
};

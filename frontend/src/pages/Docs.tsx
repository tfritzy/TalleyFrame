import { useSession } from "../lib/session";

const block = (text: string) => <pre><code>{text.trim()}</code></pre>;

export const Docs = () => {
  const { config } = useSession();
  const origin = window.location.origin;
  return (
    <div className="prose">
      <h1>API</h1>
      <p>Everything on the site works through the API, on every plan. Make a key on your <a href="/account">account page</a> and send it as a bearer token. Usage counts against the same monthly minutes.</p>

      <h2>1. Upload a video</h2>
      <p>Ask for an upload link, then send the file straight to it with the headers you get back.</p>
      {block(`
curl -s ${origin}/api/uploads \\
  -H "Authorization: Bearer tfk_your_key" -H "Content-Type: application/json" \\
  -d '{"filename": "street.mp4", "size_bytes": 48211321}'
# => {"upload_id": "upl_...", "url": "https://...", "headers": {"Content-Type": "video/mp4"}}

curl -X PUT --upload-file street.mp4 -H "Content-Type: video/mp4" "<url from above>"
`)}

      <h2>2. Start a count</h2>
      {block(`
curl -s ${origin}/api/jobs \\
  -H "Authorization: Bearer tfk_your_key" -H "Content-Type: application/json" \\
  -d '{"upload_id": "upl_...", "model_id": "everyday", "classes": ["car", "truck"], "detail": "standard"}'
`)}
      <p>Models are <code>everyday</code> (80 common types), <code>broad</code> (thousands of types; pick them with <code>classes</code>) and <code>describe</code> (your own words in <code>prompts</code>). <code>detail</code> is <code>standard</code> or <code>high</code>; High uses {config?.detail_levels.high?.multiplier ?? 3}x the minutes. Add <code>"annotate": true</code> for a video with boxes drawn on it.</p>
      <p>To search the broad catalog: <code>GET /api/models/broad/classes?q=forklift</code>. For a live stream, post <code>{"{"}"url": "rtsp://...", "minutes": 10{"}"}</code> to <code>/api/jobs/stream</code> instead.</p>

      <h2>3. Check on it</h2>
      {block(`
curl -s ${origin}/api/jobs/job_... -H "Authorization: Bearer tfk_your_key"
# status: queued, running, succeeded, failed or cancelled
`)}

      <h2>4. Count lines and zones without recounting</h2>
      <p>Points are fractions of the frame, from 0 to 1. A line counts crossings in both directions; "in" is the left side when walking from the first point to the second.</p>
      {block(`
curl -s ${origin}/api/jobs/job_.../regions/analyze \\
  -H "Authorization: Bearer tfk_your_key" -H "Content-Type: application/json" \\
  -d '{"anchor": "bottom", "regions": [
        {"id": "gate", "name": "Gate", "type": "line", "points": [[0.1, 0.6], [0.9, 0.6]]},
        {"id": "lot", "name": "Lot", "type": "zone", "points": [[0.2, 0.2], [0.5, 0.2], [0.5, 0.5], [0.2, 0.5]]}
      ]}'
`)}
      <p>This runs on the saved tracks in under a second and uses no minutes. <code>PUT /api/jobs/&lt;id&gt;/regions</code> with the same body saves them on the video.</p>

      <h2>5. Download results</h2>
      <ul>
        <li><code>GET /api/jobs/&lt;id&gt;/export/summary.csv</code>: totals by type, plus lines and zones</li>
        <li><code>GET /api/jobs/&lt;id&gt;/export/timeline.csv</code>: counts over time</li>
        <li><code>GET /api/jobs/&lt;id&gt;/export/tracks.csv</code>: every object, when it was seen, and where</li>
        <li><code>GET /api/jobs/&lt;id&gt;/export/result.json</code>: everything above as JSON</li>
        <li><code>GET /api/jobs/&lt;id&gt;/tracks</code>: a link to the raw tracking data</li>
      </ul>

      <h2>Limits and errors</h2>
      <p>Errors come back as JSON with a <code>detail</code> message. You'll get 402 when you're out of minutes, 413 when a video is too long for your plan, and 429 when you're sending requests too fast.</p>
      {config && <p>Questions: <a href={`mailto:${config.support_email}`}>{config.support_email}</a></p>}
    </div>
  );
};

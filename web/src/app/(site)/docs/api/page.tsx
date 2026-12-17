import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "API",
  description: "Upload videos, start counts and download results from your own code with the Tallyframe API.",
};

const Code = ({ children }: { children: string }) => (
  <pre className="mt-3 overflow-x-auto rounded-md bg-gray-900 p-4 text-[13px] leading-relaxed text-gray-100">
    <code>{children.trim()}</code>
  </pre>
);

const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} className="scroll-mt-20 border-t border-gray-200 pt-8">
    <h2 className="text-xl font-semibold">{title}</h2>
    <div className="mt-3 space-y-3 text-gray-700">{children}</div>
  </section>
);

const ENDPOINTS: [string, string, string][] = [
  ["POST", "/api/v1/uploads", "Start an upload. Returns the video, part size and part count."],
  ["POST", "/api/v1/uploads/{id}/parts", "Get upload URLs for up to 100 parts at a time."],
  ["POST", "/api/v1/uploads/{id}/complete", "Finish the upload with each part's ETag."],
  ["DELETE", "/api/v1/uploads/{id}", "Cancel an upload."],
  ["GET", "/api/v1/videos/{id}", "A video's length, size and status."],
  ["POST", "/api/v1/videos/{id}/preview", "Find objects on a few frames, free, before you count."],
  ["POST", "/api/v1/counts", "Create a count for a video."],
  ["GET", "/api/v1/counts", "List your counts, newest first."],
  ["GET", "/api/v1/counts/{id}", "A count's status, progress and results."],
  ["PATCH", "/api/v1/counts/{id}", "Rename, change lines and areas, or set the start time."],
  ["DELETE", "/api/v1/counts/{id}", "Delete a count and its files."],
  ["POST", "/api/v1/counts/{id}/start", "Start a count, using plan minutes or a payment."],
  ["GET", "/api/v1/counts/{id}/intervals.csv", "Counts per time interval. Query: bin (seconds), tz."],
  ["GET", "/api/v1/counts/{id}/events.csv", "Every crossing with its time. Query: tz."],
  ["GET", "/api/v1/counts/{id}/tracks", "A link to the raw object tracks as JSON."],
  ["GET", "/api/v1/billing", "Your plan and minutes used this month."],
];

export default function ApiDocsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-16">
      <h1 className="text-3xl font-semibold tracking-tight">API</h1>
      <p className="mt-3 text-lg text-gray-600">
        Everything you can do in the app, you can do from your own code. Counts made through the API use the same minutes and prices as the app.
      </p>
      <nav className="mt-6 text-sm">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-accent">
          <li><a href="#auth" className="hover:underline">Keys</a></li>
          <li><a href="#upload" className="hover:underline">Upload a video</a></li>
          <li><a href="#count" className="hover:underline">Start a count</a></li>
          <li><a href="#results" className="hover:underline">Get results</a></li>
          <li><a href="#errors" className="hover:underline">Errors</a></li>
          <li><a href="#reference" className="hover:underline">All endpoints</a></li>
        </ul>
      </nav>

      <div className="mt-8 space-y-10">
        <Section id="auth" title="Keys">
          <p>
            Create a key on your{" "}
            <Link href="/app/account" className="text-accent hover:underline">
              Account
            </Link>{" "}
            page and send it in the Authorization header. Keys start with <code className="font-mono text-sm">tf_</code>. Keep them secret, and delete a key you no longer use.
          </p>
          <Code>{`curl https://tallyframe.app/api/v1/billing \\
  -H "Authorization: Bearer $TALLYFRAME_KEY"`}</Code>
          <p className="text-sm">Requests are limited to 120 a minute per key.</p>
        </Section>

        <Section id="upload" title="Upload a video">
          <p>Videos are uploaded straight to storage in parts. Start the upload, get a URL for each part, PUT each part, then finish with the ETags.</p>
          <Code>{`curl -X POST https://tallyframe.app/api/v1/uploads \\
  -H "Authorization: Bearer $TALLYFRAME_KEY" -H "Content-Type: application/json" \\
  -d '{"filename": "main-st.mp4", "sizeBytes": 734003200}'

# => {"video": {"id": "…"}, "partSize": 67108864, "partCount": 11}

curl -X POST https://tallyframe.app/api/v1/uploads/$VIDEO_ID/parts \\
  -H "Authorization: Bearer $TALLYFRAME_KEY" -H "Content-Type: application/json" \\
  -d '{"partNumbers": [1, 2, 3]}'

# => {"urls": {"1": "https://…", "2": "https://…", "3": "https://…"}}
# PUT bytes [(n-1) * partSize, n * partSize) to each URL and keep the ETag header.

curl -X POST https://tallyframe.app/api/v1/uploads/$VIDEO_ID/complete \\
  -H "Authorization: Bearer $TALLYFRAME_KEY" -H "Content-Type: application/json" \\
  -d '{"parts": [{"partNumber": 1, "etag": "\\"…\\""}, …]}'`}</Code>
          <p>When the upload is finished, the video has its length and size. Files up to 8 GB are accepted.</p>
        </Section>

        <Section id="count" title="Start a count">
          <p>
            Create a count with what to count and where. Lines and areas use positions from 0 to 1 across and down the frame. A line counts each object that crosses it, in each direction. An area reports how many objects were in it.
          </p>
          <Code>{`curl -X POST https://tallyframe.app/api/v1/counts \\
  -H "Authorization: Bearer $TALLYFRAME_KEY" -H "Content-Type: application/json" \\
  -d '{
    "videoId": "'$VIDEO_ID'",
    "name": "Main St, Tuesday",
    "targets": ["car", "truck", "bus"],
    "detail": "standard",
    "view": "side",
    "recordedAt": "2026-03-03T07:00:00-06:00",
    "trimStart": 0,
    "trimEnd": 3600,
    "regions": [{
      "id": "l1", "kind": "line", "name": "Main St",
      "a": {"x": 0.1, "y": 0.6}, "b": {"x": 0.9, "y": 0.6},
      "forwardName": "Northbound", "backwardName": "Southbound"
    }]
  }'

curl -X POST https://tallyframe.app/api/v1/counts/$COUNT_ID/start \\
  -H "Authorization: Bearer $TALLYFRAME_KEY" -H "Content-Type: application/json" \\
  -d '{"billing": "plan"}'`}</Code>
          <p>
            <code className="font-mono text-sm">billing</code> is <code className="font-mono text-sm">plan</code> to use your minutes, or <code className="font-mono text-sm">pay</code> to get a checkout link for this video. Targets can be any of the everyday objects in the app, or free text, which uses our open model (beta). <code className="font-mono text-sm">detail</code> is <code className="font-mono text-sm">standard</code> or <code className="font-mono text-sm">high</code>, which uses three times the minutes. Set <code className="font-mono text-sm">view</code> to <code className="font-mono text-sm">overhead</code> for drone or ceiling cameras that look straight down.
          </p>
        </Section>

        <Section id="results" title="Get results">
          <p>Poll the count until its status is <code className="font-mono text-sm">done</code> or <code className="font-mono text-sm">failed</code>. Every 10 to 30 seconds is plenty.</p>
          <Code>{`curl https://tallyframe.app/api/v1/counts/$COUNT_ID \\
  -H "Authorization: Bearer $TALLYFRAME_KEY"

# => {"count": {"status": "done", "summary": {"totals": {"car": 412, "truck": 31}, "regions": […]}, …}}

curl "https://tallyframe.app/api/v1/counts/$COUNT_ID/intervals.csv?bin=900&tz=America/Chicago" \\
  -H "Authorization: Bearer $TALLYFRAME_KEY" -o intervals.csv`}</Code>
          <p>Change the lines with PATCH and the results are recounted from the saved tracks, at no cost.</p>
        </Section>

        <Section id="errors" title="Errors">
          <p>Errors return a status code and a JSON body you can show to people:</p>
          <Code>{`{"error": {"code": "payment_required", "message": "You don't have enough minutes left for this count.", "reason": "minutes", "options": […]}}`}</Code>
          <p>
            <code className="font-mono text-sm">402</code> means the count needs more minutes or a payment, <code className="font-mono text-sm">403</code> with <code className="font-mono text-sm">verify_email</code> means the account&apos;s email isn&apos;t confirmed yet, and <code className="font-mono text-sm">429</code> means slow down.
          </p>
        </Section>

        <Section id="reference" title="All endpoints">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <tbody className="divide-y divide-gray-200">
                {ENDPOINTS.map(([method, path, what]) => (
                  <tr key={method + path}>
                    <td className="py-2 pr-3 font-mono text-xs font-semibold">{method}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{path}</td>
                    <td className="py-2">{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      </div>
    </div>
  );
}

import { DEMO_NOTICE, setDemoMedia, showDemoNotice } from "../lib/demo";

interface DemoJob {
  id: string;
  regions: unknown;
}

const loadJson = async (name: string): Promise<unknown> => {
  const response = await fetch(`demo/${name}`);
  if (!response.ok) throw new Error(`Missing preview file ${name}`);
  return response.json();
};

const loadBlob = async (name: string): Promise<string> => {
  const response = await fetch(`demo/${name}`);
  if (!response.ok) throw new Error(`Missing preview file ${name}`);
  return URL.createObjectURL(await response.blob());
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const isJob = (value: unknown): value is DemoJob =>
  typeof value === "object" && value !== null && "id" in value && typeof value.id === "string";

export const installDemo = async (): Promise<string> => {
  const [config, me, models, jobs, job, video, thumbnail] = await Promise.all([
    loadJson("config.json"),
    loadJson("me.json"),
    loadJson("models.json"),
    loadJson("jobs.json"),
    loadJson("job.json"),
    loadBlob("video.mp4"),
    loadBlob("thumb.jpg"),
  ]);
  if (!isJob(job)) throw new Error("The preview job file is broken.");
  setDemoMedia("video", video);
  setDemoMedia("thumbnail", thumbnail);
  let regions = job.regions;
  const original = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!raw.startsWith("/api/")) return original(input, init);
    const url = new URL(raw, "https://preview.invalid");
    const path = url.pathname;
    const method = (init?.method ?? "GET").toUpperCase();
    const jobPath = `/api/jobs/${job.id}`;

    if (method === "GET") {
      if (path === "/api/config") return json(config);
      if (path === "/api/auth/me") return json(me);
      if (path === "/api/models") return json(models);
      if (path.startsWith("/api/models/")) return json({ total: 0, classes: [] });
      if (path === "/api/jobs") return json(jobs);
      if (path === jobPath) return json({ ...job, regions });
      if (path === `${jobPath}/tracks`) return json({ url: "demo/tracks.json" });
      if (path === "/api/keys") return json({ keys: [] });
    }
    if (method === "PUT" && path === `${jobPath}/regions` && typeof init?.body === "string") {
      regions = JSON.parse(init.body);
      return json(regions);
    }
    showDemoNotice();
    return json({ detail: DEMO_NOTICE }, 403);
  };

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("a") : null;
    const href = target?.getAttribute("href") ?? "";
    if (href.startsWith("/api/") || href.startsWith("mailto:")) {
      event.preventDefault();
      showDemoNotice();
    }
  }, true);

  return `/jobs/${job.id}`;
};

interface Env {
  API_ORIGIN: string;
  PROXY_SECRET: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const HOP_HEADERS = ["host", "connection", "cf-connecting-ip", "x-forwarded-host"];

export const onRequest = async ({ request, env }: PagesContext): Promise<Response> => {
  const incoming = new URL(request.url);
  const target = new URL(incoming.pathname + incoming.search, env.API_ORIGIN);
  const headers = new Headers(request.headers);
  for (const name of HOP_HEADERS) headers.delete(name);
  headers.set("x-forwarded-for", request.headers.get("cf-connecting-ip") ?? "");
  headers.set("x-forwarded-proto", "https");
  headers.set("x-proxy-secret", env.PROXY_SECRET);
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await fetch(target.toString(), {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    redirect: "manual",
  });
  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.set("cache-control", responseHeaders.get("cache-control") ?? "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
};

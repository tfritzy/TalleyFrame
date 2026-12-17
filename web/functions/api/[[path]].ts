interface Env {
  API_ORIGIN: string;
  PROXY_SECRET?: string;
}

interface Context {
  request: Request;
  env: Env;
}

export const onRequest = async ({ request, env }: Context): Promise<Response> => {
  const url = new URL(request.url);
  const target = new URL(url.pathname.replace(/^\/api/, "") + url.search, env.API_ORIGIN);
  const headers = new Headers(request.headers);
  headers.set("x-forwarded-host", url.host);
  headers.delete("x-proxy-secret");
  if (env.PROXY_SECRET) {
    headers.set("x-proxy-secret", env.PROXY_SECRET);
  }
  const init: RequestInit = {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "manual",
  };
  return fetch(target.toString(), init);
};

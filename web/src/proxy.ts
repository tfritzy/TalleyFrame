import { NextResponse, type NextRequest } from "next/server";
import { createRemoteJWKSet, jwtVerify } from "jose";

const OPEN_PATHS = ["/api/internal/", "/api/v1/stripe/webhook", "/api/health", "/api/cron"];

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

const accessConfig = () => {
  const team = process.env.ACCESS_TEAM_DOMAIN;
  const aud = process.env.ACCESS_AUD;
  return team && aud ? { team, aud } : null;
};

export const proxy = async (request: NextRequest) => {
  const config = accessConfig();
  if (!config) return NextResponse.next();
  const { pathname } = request.nextUrl;
  if (OPEN_PATHS.some((p) => pathname.startsWith(p))) return NextResponse.next();
  const token = request.headers.get("cf-access-jwt-assertion") ?? request.cookies.get("CF_Authorization")?.value;
  if (token) {
    try {
      jwks ??= createRemoteJWKSet(new URL(`https://${config.team}/cdn-cgi/access/certs`));
      await jwtVerify(token, jwks, { audience: config.aud, issuer: `https://${config.team}` });
      return NextResponse.next();
    } catch {
      jwks = null;
    }
  }
  return new NextResponse("This test site is private.", { status: 403, headers: { "Content-Type": "text/plain" } });
};

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/dev/).*)"],
};

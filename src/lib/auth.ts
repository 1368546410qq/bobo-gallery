import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { getDb } from "./db/client";
import { adminUsers } from "./db/schema";
import { appSecret, cookieSecureOverride, env } from "./env";
import { newAdminId } from "./ids";
import { hashPassword, verifyPassword } from "./auth/password";

export const SESSION_COOKIE = "bobo_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;

const secretKey = () => new TextEncoder().encode(appSecret());

export type AdminSession = { username: string };

export async function createSession(username: string): Promise<void> {
  const token = await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(username)
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secretKey());
  const headerBag = await headers();
  const proto = (headerBag.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() ?? "http";
  // Behind Caddy/Cloudflare this is https; on http://localhost it is not, which keeps login working.
  const secure = cookieSecureOverride() ?? proto === "https";

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function getSession(): Promise<AdminSession | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (payload.role !== "admin" || typeof payload.sub !== "string") return null;
    return { username: payload.sub };
  } catch {
    return null;
  }
}

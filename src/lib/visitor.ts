import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { getDb } from "./db/client";
import { visitors } from "./db/schema";
import { appSecret, cookieSecureOverride } from "./env";
import { newVisitorId } from "./ids";

export const VISITOR_COOKIE = "bobo_visitor";
const ONE_YEAR = 60 * 60 * 24 * 365;
export const NAME_MAX = 24;

export type Visitor = {
  id: string;
  name: string;
  pendingName: string | null;
};

const secretKey = () => new TextEncoder().encode(appSecret());

/** Names are display strings, not identifiers: collapse whitespace, drop control chars. */
export function normalizeName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}

async function verifyVisitorToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return payload.kind === "visitor" && typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function readVisitorId(): Promise<string | null> {
  return verifyVisitorToken((await cookies()).get(VISITOR_COOKIE)?.value);
}

export async function getVisitorFromCookie(header: string | null): Promise<Visitor | null> {
  const prefix = VISITOR_COOKIE + "=";
  const token = header?.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix))?.slice(prefix.length);
  const id = await verifyVisitorToken(token);
  return id ? findVisitor(id) : null;
}

export function findVisitor(id: string): Visitor | null {
  const row = getDb().select().from(visitors).where(eq(visitors.id, id)).get();
  if (!row) return null;
  return { id: row.id, name: row.name, pendingName: row.pendingName };
}

/** The caller, if this browser already claimed a name. */
export async function getVisitor(): Promise<Visitor | null> {
  const id = await readVisitorId();
  return id ? findVisitor(id) : null;
}

export async function writeVisitorCookie(visitorId: string): Promise<void> {
  const token = await new SignJWT({ kind: "visitor" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(visitorId)
    .setIssuedAt()
    .setExpirationTime("365d")
    .sign(secretKey());
  const headerBag = await headers();
  const proto = (headerBag.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() ?? "http";
  const secure = cookieSecureOverride() ?? proto === "https";
  const jar = await cookies();
  jar.set(VISITOR_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: ONE_YEAR,
  });
}

export function nameTaken(name: string, exceptVisitorId?: string): boolean {
  const row = getDb().select().from(visitors).where(eq(visitors.name, name)).get();
  if (!row) return false;
  return exceptVisitorId ? row.id !== exceptVisitorId : true;
}

export type ClaimResult =
  | { ok: true; visitor: Visitor }
  | { ok: false; reason: string };

/** First-entry naming: creates the identity and hands back the cookie. */
export async function claimName(rawName: string, ipHash: string | null): Promise<ClaimResult> {
  const name = normalizeName(rawName);
  if (name.length < 1) return { ok: false, reason: "名字不能为空" };
  if (name.length > NAME_MAX) return { ok: false, reason: `名字最多 ${NAME_MAX} 个字` };
  const existingId = await readVisitorId();
  const existing = existingId ? findVisitor(existingId) : null;
  if (existing) return { ok: true, visitor: existing };
  if (nameTaken(name)) return { ok: false, reason: "这个名字已经有人在用了，换一个" };

  const now = Date.now();
  const id = newVisitorId();
  getDb().insert(visitors).values({ id, name, createdAt: now, lastSeenAt: now, ipHash }).run();
  await writeVisitorCookie(id);
  return { ok: true, visitor: { id, name, pendingName: null } };
}

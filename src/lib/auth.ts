import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { headers } from "next/headers";
import { db } from "@/lib/db";

const COOKIE = "zen_crm_session";
const secret = () => {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters");
  return new TextEncoder().encode(value);
};

export type SessionUser = { id: string; tenantId: string; role: string; name: string; email: string };

export async function createAccessToken(user: SessionUser) {
  return new SignJWT({ tenantId: user.tenantId, role: user.role, name: user.name, email: user.email })
    .setProtectedHeader({ alg: "HS256" }).setSubject(user.id).setIssuedAt().setExpirationTime("12h").sign(secret());
}

export async function createSession(user: SessionUser) {
  const token = await createAccessToken(user);
  const store = await cookies();
  store.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
}

export async function getSession(): Promise<SessionUser | null> {
  const authorization = (await headers()).get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1] || (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const id = payload.sub;
    const tenantId = payload.tenantId;
    if (!id || typeof tenantId !== "string") return null;
    const user = await db.user.findFirst({ where: { id, tenantId, active: true }, select: { id: true, tenantId: true, role: true, name: true, email: true } });
    return user;
  } catch { return null; }
}

export async function requireSession() {
  const user = await getSession();
  if (!user) throw new Error("UNAUTHORIZED");
  return user;
}

export const isManager = (role: string) => ["ADMIN", "MANAGER"].includes(role);

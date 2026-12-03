import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { parseUserModules } from "@/lib/modules";

const COOKIE = "zen_crm_session";
const SUPER_ADMIN_COOKIE = "zen_super_admin_session";
const secret = () => {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters");
  return new TextEncoder().encode(value);
};

export type SessionUser = { id: string; tenantId: string; role: string; name: string; email: string; modules?: string[] };
export type SuperAdminSession = { id: string; name: string; email: string };

export async function createAccessToken(user: SessionUser, rememberMe = false) {
  return new SignJWT({ tenantId: user.tenantId, role: user.role, name: user.name, email: user.email })
    .setProtectedHeader({ alg: "HS256" }).setSubject(user.id).setIssuedAt().setExpirationTime(rememberMe ? "30d" : "12h").sign(secret());
}

export async function createSession(user: SessionUser, response?: NextResponse, rememberMe = false) {
  const token = await createAccessToken(user, rememberMe);
  const options = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 12 };
  if (response) response.cookies.set(COOKIE, token, options);
  else (await cookies()).set(COOKIE, token, options);
  return token;
}

export async function createSuperAdminSession(admin: SuperAdminSession) {
  const token = await new SignJWT({ kind: "super-admin", name: admin.name, email: admin.email })
    .setProtectedHeader({ alg: "HS256" }).setSubject(admin.id).setIssuedAt().setExpirationTime("8h").sign(secret());
  const store = await cookies();
  store.set(SUPER_ADMIN_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 8 });
}

export async function getSuperAdminSession(): Promise<SuperAdminSession | null> {
  const token = (await cookies()).get(SUPER_ADMIN_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.kind !== "super-admin" || !payload.sub) return null;
    return await db.superAdmin.findFirst({ where: { id: payload.sub, active: true }, select: { id: true, name: true, email: true } });
  } catch (error) {
    console.error("Super Admin session lookup failed", error);
    return null;
  }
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
    const user = await db.user.findFirst({ where: { id, tenantId, active: true, tenant: { is: { active: true } } }, select: { id: true, tenantId: true, role: true, name: true, email: true, enabledModules: true, tenant: { select: { enabledModules: true } } } });
    if (!user) return null;
    return { id: user.id, tenantId: user.tenantId, role: user.role, name: user.name, email: user.email, modules: parseUserModules(user.enabledModules, user.tenant.enabledModules, user.role) };
  } catch (error) {
    console.error("CRM session lookup failed", error);
    return null;
  }
}

export async function diagnoseSession() {
  const token = (await cookies()).get(COOKIE)?.value;
  const secretConfigured = Boolean(process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32);
  if (!token) return { cookiePresent: false, secretConfigured, signatureValid: null, databaseReadable: null, userFound: null, accountActive: null, tenantActive: null, databaseErrorCode: null, databaseErrorType: null };
  if (!secretConfigured) return { cookiePresent: true, secretConfigured, signatureValid: null, databaseReadable: null, userFound: null, accountActive: null, tenantActive: null, databaseErrorCode: null, databaseErrorType: null };

  let payload;
  try {
    ({ payload } = await jwtVerify(token, secret()));
  } catch {
    return { cookiePresent: true, secretConfigured, signatureValid: false, databaseReadable: null, userFound: null, accountActive: null, tenantActive: null, databaseErrorCode: null, databaseErrorType: null };
  }
  const id = payload.sub;
  const tenantId = payload.tenantId;
  if (!id || typeof tenantId !== "string") return { cookiePresent: true, secretConfigured, signatureValid: false, databaseReadable: null, userFound: null, accountActive: null, tenantActive: null, databaseErrorCode: null, databaseErrorType: null };

  try {
    const user = await db.user.findFirst({
      where: { id, tenantId },
      select: { active: true, enabledModules: true, tenant: { select: { active: true, enabledModules: true } } },
    });
    return {
      cookiePresent: true,
      secretConfigured,
      signatureValid: true,
      databaseReadable: true,
      userFound: Boolean(user),
      accountActive: user?.active ?? null,
      tenantActive: user?.tenant.active ?? null,
      databaseErrorCode: null,
      databaseErrorType: null,
    };
  } catch (error) {
    console.error("Login diagnostic database lookup failed", error);
    const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : "UNKNOWN";
    const type = error instanceof Error ? error.name : "UNKNOWN";
    return { cookiePresent: true, secretConfigured, signatureValid: true, databaseReadable: false, userFound: null, accountActive: null, tenantActive: null, databaseErrorCode: code, databaseErrorType: type };
  }
}

export async function getModuleSession(module: string): Promise<SessionUser | null> {
  const user = await getSession();
  return user?.modules?.includes(module) ? user : null;
}

export async function requireSession() {
  const user = await getSession();
  if (!user) throw new Error("UNAUTHORIZED");
  return user;
}

export const isManager = (role: string) => ["ADMIN", "MANAGER"].includes(role);

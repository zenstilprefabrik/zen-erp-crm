import { hash } from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSuperAdminSession } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import { allTenantModules, parseTenantModules, type TenantModule } from "@/lib/modules";

export async function GET() {
  const admin = await getSuperAdminSession();
  if (!admin) return Response.json({ message: "Super Admin oturumu gerekiyor." }, { status: 401 });
  const tenants = await db.tenant.findMany({
    select: { id: true, name: true, slug: true, active: true, enabledModules: true, createdAt: true, users: { where: { role: "ADMIN" }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true, name: true, email: true } }, _count: { select: { users: true, customers: true } } },
    orderBy: { createdAt: "desc" },
  });
  return Response.json({ tenants: tenants.map(({ enabledModules, users, ...tenant }) => ({ ...tenant, modules: parseTenantModules(enabledModules), administrator: users[0] ?? null })) }, { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z.object({
  company: z.string().trim().min(2).max(120),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.email(),
  adminPassword: z.string().min(12).max(100),
  modules: z.array(z.enum([...allTenantModules] as [TenantModule, ...TenantModule[]])).optional(),
});

export async function POST(request: Request) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const admin = await getSuperAdminSession();
  if (!admin) return Response.json({ message: "Super Admin oturumu gerekiyor." }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ message: "Firma ve yönetici bilgilerini kontrol edin. Parola en az 12 karakter olmalıdır." }, { status: 400 });
  const { company, adminName, adminEmail, adminPassword } = parsed.data;
  const slugBase = company.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "firma";
  const slug = `${slugBase}-${crypto.randomUUID().slice(0, 6)}`;
  const tenant = await db.tenant.create({
    data: {
      name: company,
      slug,
      ...(parsed.data.modules ? { enabledModules: JSON.stringify(parsed.data.modules) } : {}),
      users: { create: { name: adminName, email: adminEmail.trim().toLowerCase(), passwordHash: await hash(adminPassword, 12), role: "ADMIN" } },
    },
    select: { id: true, name: true, slug: true, active: true, createdAt: true, _count: { select: { users: true, customers: true } } },
  });
  return Response.json({ tenant }, { status: 201 });
}

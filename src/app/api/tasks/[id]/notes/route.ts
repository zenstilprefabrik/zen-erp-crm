import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
const schema = z.object({ content: z.string().trim().min(1).max(2000) });
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getModuleSession("tasks");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ message: "Not boş bırakılamaz." }, { status: 400 });
  const task = await db.task.findFirst({ where: { id, tenantId: user.tenantId, ...(isManager(user.role) ? {} : { OR: [{ assigneeId: user.id }, { creatorId: user.id }] }) }, select: { id: true } });
  if (!task) return Response.json({ message: "İş bulunamadı veya not ekleme yetkiniz yok." }, { status: 404 });
  const note = await db.taskNote.create({ data: { tenantId: user.tenantId, taskId: id, authorId: user.id, content: parsed.data.content }, include: { author: { select: { name: true } } } });
  await db.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "task", entityId: id, action: "NOTE_ADDED" } });
  return Response.json({ note }, { status: 201 });
}

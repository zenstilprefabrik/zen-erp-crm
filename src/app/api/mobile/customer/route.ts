import { z } from "zod";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

const normalize = (value: string) => {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0090")) digits = digits.slice(4);
  else if (digits.startsWith("90") && digits.length > 10) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length > 10) digits = digits.slice(1);
  return digits.slice(-10);
};

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const parsed = z.string().min(5).max(40).safeParse(new URL(request.url).searchParams.get("phone"));
  if (!parsed.success) return Response.json({ message: "Telefon numarasını kontrol edin." }, { status: 400 });
  const tail = normalize(parsed.data);
  if (tail.length < 7) return Response.json({ found: false });
  const customer = await db.customer.findFirst({
    where: { tenantId: user.tenantId, archivedAt: null, OR: [{ phone: { contains: tail } }, { alternatePhone: { contains: tail } }] },
    select: { id: true, code: true, name: true, ownerId: true, owner: { select: { name: true } } },
  });
  if (!customer) return Response.json({ found: false });
  return Response.json({ found: true, customer: { id: customer.id, code: customer.code, name: customer.name, ownerId: customer.ownerId, ownerName: customer.owner?.name || null, assignedToMe: customer.ownerId === user.id } });
}

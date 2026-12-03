import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { originAllowed } from "@/lib/http-security";
import path from "node:path";
import { removeSalesDocuments } from "@/lib/sales-document-files";
const schema=z.object({status:z.enum(["HAZIRLANIYOR","SUNULDU","DEGERLENDIRILIYOR","OLUMLU","OLUMSUZ","REVIZYON","IPTAL"])});
export async function GET(_request:Request,context:{ params: Promise<{ id: string }> }){const user=await getModuleSession("offers");if(!user)return Response.json({message:"Oturum açmanız gerekiyor."},{status:401});const {id}=await context.params;const offer=await db.offer.findFirst({where:{id,tenantId:user.tenantId,...(isManager(user.role)?{}:{customer:{ownerId:user.id}})},include:{customer:{select:{id:true,name:true,code:true}},items:true,salesOrder:{select:{id:true,number:true}}}});if(!offer)return Response.json({message:"Teklif bulunamadı veya yetkiniz yok."},{status:404});return Response.json({offer});}
export async function PATCH(request:Request,context:{ params: Promise<{ id: string }> }){const user=await getModuleSession("offers");if(!user)return Response.json({message:"Oturum açmanız gerekiyor."},{status:401});const {id}=await context.params;const parsed=schema.safeParse(await request.json());if(!parsed.success)return Response.json({message:"Teklif durumunu kontrol edin."},{status:400});const before=await db.offer.findFirst({where:{id,tenantId:user.tenantId,...(isManager(user.role)?{}:{customer:{ownerId:user.id}})}});if(!before)return Response.json({message:"Teklif bulunamadı veya yetkiniz yok."},{status:404});const offer=await db.offer.update({where:{id},data:{status:parsed.data.status},include:{customer:{select:{name:true}}}});await db.auditLog.create({data:{tenantId:user.tenantId,userId:user.id,entity:"offer",entityId:id,action:"STATUS_CHANGED",changes:JSON.stringify({old:before.status,new:offer.status})}});return Response.json({offer});}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!originAllowed(request)) return Response.json({ message: "İstek doğrulanamadı." }, { status: 403 });
  const user = await getModuleSession("offers");
  if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  if (user.role !== "ADMIN") return Response.json({ message: "Teklif silme yetkisi yalnızca firma yöneticisindedir." }, { status: 403 });
  const { id } = await context.params;
  const offer = await db.offer.findFirst({ where: { id, tenantId: user.tenantId }, select: { id: true, number: true, linkedOrderId: true, documents: { select: { storageKey: true } } } });
  if (!offer) return Response.json({ message: "Teklif bulunamadı." }, { status: 404 });
  if (offer.linkedOrderId) return Response.json({ message: "Siparişe dönüştürülmüş teklif silinemez. Önce bağlı siparişi silin." }, { status: 409 });

  await db.$transaction(async (tx) => {
    await tx.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, entity: "offer", entityId: id, action: "DELETED", changes: JSON.stringify({ number: offer.number }) } });
    await tx.offer.delete({ where: { id } });
  });
  const root = path.resolve(process.cwd(), "storage", "sales");
  await removeSalesDocuments(offer.documents.map(({ storageKey }) => ({ fullPath: path.resolve(root, storageKey) })).filter(({ fullPath }) => fullPath.startsWith(`${root}${path.sep}`)));
  return Response.json({ ok: true });
}

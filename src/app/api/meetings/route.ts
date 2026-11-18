import { z } from "zod";
import { db } from "@/lib/db";
import { getModuleSession, isManager } from "@/lib/auth";
import { parseTRDate } from "@/lib/dates";

const schema = z.object({ customerId: z.string().min(1), type: z.enum(["TELEFON", "GELEN_TELEFON", "GIDEN_TELEFON", "YUZ_YUZE", "MUSTERI_ZIYARETI", "OFIS_TOPLANTISI", "ONLINE_TOPLANTI", "E_POSTA", "DIGER"]), happenedAt: z.string().min(1), contactName: z.string().max(120).optional(), subject: z.string().max(180).optional(), notes: z.string().max(5000).optional(), result: z.enum(["OLUMLU", "OLUMSUZ", "BILGI_VERILDI", "TEKLIF_BEKLENIYOR", "TEKLIF_ISTENDI", "TEKRAR_GORUSULECEK", "SIPARISE_DONUSEBILIR", "SONUCLANMADI"]), followUpAt: z.string().optional(), followUpNote: z.string().max(1000).optional(), createTask: z.boolean().optional() });
export async function GET(request: Request) {
  const user = await getModuleSession("meetings"); if (!user) return Response.json({ message: "Oturum açmanız gerekiyor." }, { status: 401 });
  const params = new URL(request.url).searchParams; const page = Math.max(1, Number(params.get("page") || 1)); const limit = Math.min(100, Number(params.get("limit") || 25));
  const where = { tenantId: user.tenantId, ...(isManager(user.role) ? {} : { customer: { ownerId: user.id } }), ...(params.get("customerId") ? { customerId: params.get("customerId")! } : {}) };
  const [meetings,total] = await Promise.all([db.meeting.findMany({ where, include: { customer: { select: { id:true,name:true,code:true } }, user: { select:{name:true} } }, orderBy:{happenedAt:"desc"}, skip:(page-1)*limit,take:limit }),db.meeting.count({where})]);
  return Response.json({meetings,pagination:{page,limit,total,pages:Math.ceil(total/limit)}});
}
export async function POST(request: Request) {
  const user = await getModuleSession("meetings"); if (!user) return Response.json({message:"Oturum açmanız gerekiyor."},{status:401});
  const parsed = schema.safeParse(await request.json()); if(!parsed.success) return Response.json({message:"Lütfen zorunlu alanları kontrol edin."},{status:400});
  const data=parsed.data; const customer=await db.customer.findFirst({where:{id:data.customerId,tenantId:user.tenantId,archivedAt:null,...(isManager(user.role)?{}:{ownerId:user.id})},select:{id:true}});
  if(!customer) return Response.json({message:"Müşteri bulunamadı veya erişim yetkiniz yok."},{status:404});
  let happenedAt:Date; let followUpAt:Date|null=null; try {happenedAt=parseTRDate(data.happenedAt);if(data.followUpAt)followUpAt=parseTRDate(data.followUpAt);}catch{return Response.json({message:"Tarih ve saat bilgilerini kontrol edin."},{status:400});}
  const result=await db.$transaction(async(tx)=>{
    const meeting=await tx.meeting.create({data:{tenantId:user.tenantId,customerId:customer.id,userId:user.id,type:data.type,happenedAt,contactName:data.contactName||null,subject:data.subject||null,notes:data.notes||null,result:data.result,followUpAt,followUpNote:data.followUpNote||null},include:{customer:{select:{name:true}}}});
    if(followUpAt&&data.createTask) await tx.task.create({data:{tenantId:user.tenantId,customerId:customer.id,assigneeId:user.id,creatorId:user.id,title:data.followUpNote||`Müşteriyi takip et: ${meeting.customer.name}`,description:data.followUpNote||null,dueAt:followUpAt,priority:"NORMAL"}});
    await tx.auditLog.create({data:{tenantId:user.tenantId,userId:user.id,entity:"meeting",entityId:meeting.id,action:"CREATED"}});
    return meeting;
  });
  return Response.json({meeting:result},{status:201});
}

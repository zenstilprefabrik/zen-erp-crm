"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Building2, CalendarDays, CheckCircle2, CircleDollarSign, Clock3, MessagesSquare, Plus, Users } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import type { SessionUser } from "@/lib/auth";

type Summary = {
  metrics: { totalCustomers:number; activeCustomers:number; newThisMonth:number; monthMeetings:number; todayMeetings:number; todayTasks:number; overdueTasks:number; pendingOffers:number; wonOffers:number; lostOffers:number; orderedOffers:number; offerTotal:number; converted:number; conversionRate:number };
  recentCustomers: Array<{ id:string;code:string;name:string;city:string|null;status:string;createdAt:string;owner:{name:string}|null }>;
  upcomingTasks: Array<{id:string;title:string;dueAt:string;priority:string;status:string;customer:{name:string}|null}>;
  recentMeetings: Array<{id:string;type:string;happenedAt:string;subject:string|null;result:string;customer:{name:string};user:{name:string}}>;
  upcomingMeetings: Array<{id:string;type:string;happenedAt:string;subject:string|null;customer:{name:string}}>;
  trend:Array<{month:string;customers:number;meetings:number}>;
};
const date = (value:string, options:Intl.DateTimeFormatOptions={day:"2-digit",month:"short"}) => new Date(value).toLocaleDateString("tr-TR", options);
const statuses:Record<string,string>={YENI:"Yeni",GORUSULUYOR:"Görüşülüyor",TEKLIF_VERILDI:"Teklif verildi",SIPARIS_VERILDI:"Sipariş verildi",PASIF:"Pasif"};

function TrendChart({ data }: { data: Summary["trend"] }) {
  const max = Math.max(1, ...data.map((point) => point.customers)); const points = data.map((point, index) => `${40 + index * 105},${165 - point.customers / max * 122}`).join(" ");
  return <div className="chart-area"><svg className="chart-svg" viewBox="0 0 580 205" role="img" aria-label="Son altı aya göre yeni müşteri sayısı"><defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#168261" stopOpacity=".16"/><stop offset="100%" stopColor="#168261" stopOpacity="0"/></linearGradient></defs>{[42,82,122,162].map((y)=><line key={y} x1="30" x2="560" y1={y} y2={y} className="chart-grid"/>)}<polygon points={`40,165 ${points} 565,165`} className="chart-fill"/><polyline points={points} className="chart-line"/>{data.map((point,index)=>{const x=40+index*105;const y=165-point.customers/max*122;return <g key={point.month}><circle cx={x} cy={y} r="4" className="chart-dot"/><text x={x} y="190" textAnchor="middle" className="chart-label">{point.month}</text></g>})}</svg></div>;
}

export function Dashboard({ user }: { user: SessionUser }) {
  const [data,setData]=useState<Summary|null>(null); const [error,setError]=useState("");
  useEffect(()=>{fetch("/api/summary").then(async r=>{if(!r.ok)throw new Error("Özet bilgileri alınamadı.");return r.json()}).then(setData).catch(e=>setError(e.message));},[]);
  const metric=data?.metrics;
  return <AppShell user={user} title="Genel Bakış"><div className="page-heading"><div><div className="eyebrow">Cumartesi · Müşteri ilişkileri</div><h1 className="page-title">Günaydın, {user.name.split(" ")[0]}</h1><p className="page-subtitle">Müşteri ilişkilerinizde bugün neler oluyor, birlikte bakalım.</p></div><div className="heading-actions"><Link href="/customers" className="button"><Users size={15}/>Müşteriler</Link><Link href="/customers?new=1" className="button button-primary"><Plus size={15}/>Yeni müşteri</Link></div></div>
    {error&&<div className="notice-error">{error}</div>}
    <section className="metrics">
      <Metric label="Toplam müşteri" value={metric?.totalCustomers} foot="Tüm müşteri kayıtları" icon={<Building2 size={16}/>} />
      <Metric label="Aktif müşteri" value={metric?.activeCustomers} foot="Pasif olmayan kayıtlar" icon={<Users size={16}/>} accent="blue" />
      <Metric label="Bu ay eklenen" value={metric?.newThisMonth} foot="Yeni müşteri kaydı" icon={<Users size={16}/>} accent="purple" />
      <Metric label="Bugünkü görüşmeler" value={metric?.todayMeetings} foot={`${metric?.monthMeetings??"—"} görüşme bu ay`} icon={<MessagesSquare size={16}/>} accent="blue" />
    </section>
    <section className="metrics secondary-metrics">
      <Metric label="Bu ay görüşmeler" value={metric?.monthMeetings} foot="Kaydedilen müşteri görüşmesi" icon={<MessagesSquare size={16}/>} accent="purple" />
      <Metric label="Bugün yapılacak işler" value={metric?.todayTasks} foot="Takip planı" icon={<CalendarDays size={16}/>} />
      <Metric label="Geciken takip" value={metric?.overdueTasks} foot="Tamamlanmamış görev" icon={<Clock3 size={16}/>} accent="amber" warn={!!metric?.overdueTasks} />
      <Metric label="Bekleyen teklifler" value={metric?.pendingOffers} foot="Müşteri yanıtı bekleniyor" icon={<CircleDollarSign size={16}/>} />
      <Metric label="Olumlu sonuçlanan" value={metric?.wonOffers} foot="Olumlu olarak işaretlendi" icon={<CheckCircle2 size={16}/>} accent="blue" />
      <Metric label="Olumsuz sonuçlanan" value={metric?.lostOffers} foot="Olumsuz olarak işaretlendi" icon={<CircleDollarSign size={16}/>} accent="amber" />
      <Metric label="Siparişe dönüşen" value={metric?.orderedOffers} foot="Teklif takibi" icon={<ArrowUpRight size={16}/>} accent="purple" />
      <Metric label="Teklif dönüşümü" value={metric?`${metric.conversionRate}%`:undefined} foot="Sonuçlanan teklifler içinde" icon={<CircleDollarSign size={16}/>} accent="amber" />
    </section>
    <section className="grid-main"><article className="panel"><div className="panel-header"><div><h2 className="panel-title">Müşteri kazanımı</h2><div className="panel-hint">Son 6 ayda eklenen yeni müşteriler</div></div><div className="chart-legend"><span><i className="legend-dot"/>Yeni müşteriler</span><Link href="/reports" className="panel-link">Raporlar <ArrowUpRight size={12}/></Link></div></div>{data?<TrendChart data={data.trend}/>:<div className="chart-loading">Veriler yükleniyor…</div>}</article>
      <article className="panel"><div className="panel-header"><div><h2 className="panel-title">Yaklaşan görüşmeler</h2><div className="panel-hint">Planlanan müşteri temasları</div></div><Link href="/meetings" className="panel-link">Tümünü gör</Link></div><div className="activity-list">{!data?<div className="compact-empty">Yükleniyor…</div>:data.upcomingMeetings.length?data.upcomingMeetings.slice(0,4).map((item)=><div className="activity-row" key={item.id}><div className="activity-date">{date(item.happenedAt,{day:"2-digit",month:"short"})}</div><div className="activity-marker"><CalendarDays size={14}/></div><div className="activity-copy"><div className="activity-title">{item.customer.name}</div><div className="activity-sub">{item.subject||item.type}</div></div><div className="activity-time">{new Date(item.happenedAt).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"})}</div></div>):<EmptyMini title="Planlanmış görüşme yok" description="Yeni görüşmeler takviminizde görünür."/>}</div></article></section>
    <section className="lower-grid"><article className="panel"><div className="panel-header"><div><h2 className="panel-title">Son eklenen müşteriler</h2><div className="panel-hint">CRM’deki en yeni kayıtlar</div></div><Link href="/customers" className="panel-link">Tüm müşteriler <ArrowUpRight size={12}/></Link></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Müşteri</th><th>Şehir</th><th>Sorumlu</th><th>Durum</th><th>Kayıt tarihi</th></tr></thead><tbody>{data?.recentCustomers.map((c)=><tr key={c.id}><td><Link className="customer-cell" href={`/customers/${c.id}`}><span className="customer-avatar">{c.name.slice(0,2).toLocaleUpperCase("tr-TR")}</span><span>{c.name}<small className="table-sub">{c.code}</small></span></Link></td><td>{c.city||"—"}</td><td>{c.owner?.name||"Atanmamış"}</td><td><span className={`badge ${c.status==="PASIF"?"gray":c.status==="TEKLIF_VERILDI"?"blue":""}`}>{statuses[c.status]||c.status}</span></td><td>{date(c.createdAt)}</td></tr>)}</tbody></table>{data?.recentCustomers.length===0&&<EmptyMini title="Henüz müşteri kaydı yok" description="İlk müşterinizi ekleyerek başlayın."/>}{!data&&<div className="compact-empty">Kayıtlar yükleniyor…</div>}</div></article>
      <article className="panel"><div className="panel-header"><div><h2 className="panel-title">Bugünkü takip planı</h2><div className="panel-hint">Yapılacak işler ve aramalar</div></div><Link href="/tasks" className="panel-link">Takvim <ArrowUpRight size={12}/></Link></div><div className="tasks">{!data?<div className="compact-empty">Yükleniyor…</div>:data.upcomingTasks.filter((task)=>new Date(task.dueAt).toDateString()===new Date().toDateString()).length?data.upcomingTasks.filter((task)=>new Date(task.dueAt).toDateString()===new Date().toDateString()).map((task)=><div className="task-item" key={task.id}><span className="check-circle"/><div><div className="task-title">{task.title}</div><div className="task-sub">{task.customer?.name||"Genel takip"}</div></div><div className="task-right"><div className="task-date">{new Date(task.dueAt).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"})}</div><div className="priority">{task.priority==="ACIL"?"● Acil":"● Normal"}</div></div></div>):<EmptyMini title="Bugün için görev yok" description="Yeni takip işi planlayabilirsiniz."/>}</div></article></section>
  </AppShell>;
}

function Metric({label,value,foot,icon,accent="",warn=false}:{label:string;value?:string|number;foot:string;icon:React.ReactNode;accent?:string;warn?:boolean}){return <article className="metric-card"><div className="metric-top"><span className="metric-label">{label}</span><span className={`metric-icon ${accent}`}>{icon}</span></div><div className="metric-value">{value??<span className="skeleton-value"/>}</div><div className={`metric-foot ${warn?"metric-warn":""}`}>{foot}</div></article>}
function EmptyMini({title,description}:{title:string;description:string}){return <div className="empty-mini"><div className="empty-mini-icon">◌</div><strong>{title}</strong><span>{description}</span></div>}

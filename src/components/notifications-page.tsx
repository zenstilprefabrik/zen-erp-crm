"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Check, CheckCheck, Clock3 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import type { SessionUser } from "@/lib/auth";

type Notice = { id: string; title: string; message: string; kind: string; readAt: string | null; createdAt: string };

export function NotificationsPage({ user }: { user: SessionUser }) {
  const [items, setItems] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  async function load() {
    const response = await fetch("/api/notifications");
    const data = await response.json();
    if (response.ok) setItems(data.notices);
    setLoading(false);
  }
  useEffect(() => {
    let active = true;
    fetch("/api/notifications").then((response) => response.json()).then((data) => { if (active) setItems(data.notices || []); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function mark(id?: string) {
    await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(id ? { id } : {}) });
    await load();
  }
  return <AppShell user={user} title="Bildirimler">
    <div className="page-heading"><div><div className="eyebrow">CRM · Uyarılar</div><h1 className="page-title">Bildirimler</h1><p className="page-subtitle">Takip işleriniz, müşteri kayıtları ve malzeme sipariş taleplerindeki güncellemeler.</p></div><button className="button" onClick={() => void mark()}><CheckCheck size={14}/>Tümünü okundu işaretle</button></div>
    <div className="panel notification-panel">{loading ? <div className="loading-panel">Bildirimler yükleniyor…</div> : items.length ? items.map((item) => {
      const purchaseNotice = item.kind.startsWith("PURCHASE_REQUEST_");
      return <div className={`notice-row ${item.readAt ? "read" : "unread"}`} key={item.id}><span className="notice-icon"><Bell size={15}/></span><div className="notice-copy"><b>{item.title}</b><span>{item.message}</span><small><Clock3 size={11}/>{new Date(item.createdAt).toLocaleString("tr-TR")}</small>{purchaseNotice && <Link href="/purchase-requests" className="notification-action-link">Talebi görüntüle</Link>}</div>{!item.readAt && <button className="row-icon" aria-label="Okundu işaretle" onClick={() => void mark(item.id)}><Check size={15}/></button>}</div>;
    }) : <div className="empty-state"><div className="empty-icon"><Bell size={25}/></div><h3>Yeni bildirim yok</h3><p>Önemli CRM güncellemeleri burada listelenecek.</p><Link className="button" href="/">Genel bakışa dön</Link></div>}</div>
  </AppShell>;
}

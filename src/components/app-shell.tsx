"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Bell, CalendarDays, ChartNoAxesCombined, CheckSquare, FileText, LayoutDashboard, LogOut, Menu, MessagesSquare, PhoneCall, Search, Settings, Users, X } from "lucide-react";
import type { SessionUser } from "@/lib/auth";

const nav = [
  { label: "Genel Bakış", href: "/", icon: LayoutDashboard }, { label: "Müşteriler", href: "/customers", icon: Users }, { label: "Görüşmeler", href: "/meetings", icon: MessagesSquare }, { label: "Yapılacak İşler", href: "/tasks", icon: CheckSquare }, { label: "Teklif Takibi", href: "/offers", icon: FileText }, { label: "Müşteri Dışı Aramalar", href: "/calls", icon: PhoneCall },
];

export function AppShell({ user, children, title = "CRM" }: { user: SessionUser; children: ReactNode; title?: string }) {
  const path = usePathname(); const router = useRouter(); const [open, setOpen] = useState(false); const [query, setQuery] = useState("");
  async function logout() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error("Oturum kapatılamadı.");
      router.replace("/login"); router.refresh();
    } catch { window.location.assign("/login"); }
  }
  function search(event: React.FormEvent) { event.preventDefault(); if (query.trim()) router.push(`/customers?q=${encodeURIComponent(query.trim())}`); }
  const initials = user.name.split(" ").slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("tr-TR");
  const roleLabel = user.role === "ADMIN" ? "Firma Yöneticisi" : user.role === "MANAGER" ? "Satış Müdürü" : "Satış Personeli";
  return <div className="app-shell">
    {open && <button className="mobile-scrim" aria-label="Menüyü kapat" onClick={() => setOpen(false)} />}
    <aside className={`sidebar ${open ? "mobile-open" : ""}`}>
      <div className="brand"><span className="brand-mark">Z</span><div><div className="brand-name">ZEN ERP</div><div className="brand-sub">Müşteri İlişkileri</div></div><button className="mobile-close" onClick={() => setOpen(false)} aria-label="Menüyü kapat"><X size={18}/></button></div>
      <div className="nav-label">Çalışma Alanı</div><nav className="nav-list">{nav.map(({ label, href, icon: Icon }) => <Link key={href} href={href} className={`nav-item ${path === href || (href !== "/" && path.startsWith(href)) ? "active" : ""}`} onClick={() => setOpen(false)}><span className="nav-icon"><Icon size={17} strokeWidth={1.8}/></span>{label}</Link>)}</nav>
      <div className="nav-label section-gap">Analiz</div><nav className="nav-list"><Link href="/reports" className={`nav-item ${path.startsWith("/reports") ? "active" : ""}`}><span className="nav-icon"><ChartNoAxesCombined size={17}/></span>Raporlar</Link><Link href="/settings" className={`nav-item ${path.startsWith("/settings") ? "active" : ""}`}><span className="nav-icon"><Settings size={17}/></span>CRM Ayarları</Link></nav>
      <div className="sidebar-bottom"><div className="support-card"><div className="support-icon">✦</div><div className="support-title">Zen ERP CRM</div><div className="support-text">Müşteri ilişkileri artık tek yerde. Kayıtlarınız güvenle saklanır.</div><span className="support-link">Yardım merkezi ↗</span></div><div className="user-chip"><div className="avatar">{initials}</div><div className="user-account-copy"><div className="user-name">{user.name}</div><div className="user-role">{roleLabel}</div></div><button className="logout-button" onClick={() => void logout()}><LogOut size={14}/><span>Çıkış yap</span></button></div></div>
    </aside>
    <div className="main"><header className="topbar"><button className="top-icon mobile-menu" aria-label="Menüyü aç" onClick={() => setOpen(true)}><Menu size={18}/></button><div className="topbar-title">{title}</div><form className="topbar-search" onSubmit={search}><Search className="search-icon" size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Müşteri veya kayıt ara…" aria-label="Müşteri ara" /></form><button className="top-icon" aria-label="Takvim" onClick={() => router.push("/calendar")}><CalendarDays size={17}/></button><button className="top-icon" aria-label="Bildirimler" onClick={() => router.push("/notifications")}><Bell size={17}/><span className="notification-dot"/></button><div className="top-divider"/><div className="top-date">{new Date().toLocaleDateString("tr-TR", { weekday: "short", day: "2-digit", month: "long" })}</div></header><main className="content">{children}</main></div>
  </div>;
}

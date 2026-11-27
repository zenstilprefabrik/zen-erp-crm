"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Bell, CalendarDays, ChartNoAxesCombined, CheckSquare, ClipboardList, Factory, FileText, LayoutDashboard, LogOut, Menu, MessagesSquare, PackageCheck, Search, Settings, ShoppingCart, Users, X } from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { allTenantModules, tenantModules } from "@/lib/modules";

const nav = [
  { label: "Genel Bakış", href: "/", module: "dashboard", icon: LayoutDashboard }, { label: "Müşteriler", href: "/customers", module: "customers", icon: Users }, { label: "Görüşmeler", href: "/meetings", module: "meetings", icon: MessagesSquare }, { label: "Yapılacak İşler", href: "/tasks", module: "tasks", icon: CheckSquare }, { label: "Teklif Takibi", href: "/offers", module: "offers", icon: FileText }, { label: "Siparişler", href: "/orders", module: "orders", icon: PackageCheck }, { label: "Satın Alma", href: "/purchasing", module: "purchasing", icon: ShoppingCart }, { label: "Sipariş Talepleri", href: "/purchase-requests", module: "purchase-requests", icon: ClipboardList }, { label: "Üretim", href: "/production", module: "production", icon: Factory },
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
  const enabledModules = user.modules ?? allTenantModules;
  const currentModule = tenantModules.find((module) => path === `/${module.id}` || path.startsWith(`/${module.id}/`) || (module.id === "dashboard" && path === "/"));
  const noAccess = Boolean(currentModule && !enabledModules.includes(currentModule.id));
  const canSeeNotifications = enabledModules.includes("notifications") || enabledModules.includes("purchase-requests");
  const roleLabel = user.role === "ADMIN" ? "Firma Yöneticisi" : user.role === "MANAGER" ? "Satış Müdürü" : user.role === "PURCHASING" ? "Satın Alma" : user.role === "PRODUCTION" ? "Üretim" : user.role === "ACCOUNTING" ? "Muhasebe" : user.role === "OTHER" ? "Diğer" : "Satış Personeli";
  return <div className="app-shell">
    {open && <button className="mobile-scrim" aria-label="Menüyü kapat" onClick={() => setOpen(false)} />}
    <aside id="crm-sidebar" className={`sidebar ${open ? "mobile-open" : ""}`}>
      <div className="brand"><Image className="brand-logo" src="/e-erp-logo.png" alt="e-erp" width={2616} height={951} priority/><button className="mobile-close" onClick={() => setOpen(false)} aria-label="Menüyü kapat"><X size={18}/></button></div>
      <div className="nav-label">Çalışma Alanı</div><nav className="nav-list">{nav.filter(({ module }) => enabledModules.includes(module)).map(({ label, href, icon: Icon }) => <Link key={href} href={href} className={`nav-item ${path === href || (href !== "/" && path.startsWith(href)) ? "active" : ""}`} onClick={() => setOpen(false)}><span className="nav-icon"><Icon size={17} strokeWidth={1.8}/></span>{label}</Link>)}</nav>
      <div className="nav-label section-gap">Analiz</div><nav className="nav-list">{enabledModules.includes("reports") && <Link href="/reports" className={`nav-item ${path.startsWith("/reports") ? "active" : ""}`} onClick={() => setOpen(false)}><span className="nav-icon"><ChartNoAxesCombined size={17}/></span>Raporlar</Link>}{enabledModules.includes("settings") && <Link href="/settings" className={`nav-item ${path.startsWith("/settings") ? "active" : ""}`} onClick={() => setOpen(false)}><span className="nav-icon"><Settings size={17}/></span>CRM Ayarları</Link>}</nav>
      <div className="sidebar-bottom"><div className="user-chip"><div className="avatar">{initials}</div><div className="user-account-copy"><div className="user-name">{user.name}</div><div className="user-role">{roleLabel}</div></div><button className="logout-button" aria-label="Oturumu kapat" onClick={() => void logout()}><LogOut size={15}/><span>Oturumu kapat</span></button></div></div>
    </aside>
    <div className="main"><header className="topbar"><button className="top-icon mobile-menu" aria-label={open?"Menüyü kapat":"Menüyü aç"} aria-expanded={open} aria-controls="crm-sidebar" onClick={() => setOpen(!open)}><Menu size={18}/></button><div className="topbar-title">{title}</div>{enabledModules.includes("customers") && <form className="topbar-search" onSubmit={search}><Search className="search-icon" size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Müşteri veya kayıt ara…" aria-label="Müşteri ara" /></form>}{enabledModules.includes("calendar") && <button className="top-icon" aria-label="Takvim" title="Takvim" onClick={() => router.push("/calendar")}><CalendarDays size={17}/></button>}{canSeeNotifications && <button className="top-icon" aria-label="Bildirimler" title="Bildirimler" onClick={() => router.push("/notifications")}><Bell size={17}/></button>}<div className="top-divider"/><div className="top-date">{new Date().toLocaleDateString("tr-TR", { weekday: "short", day: "2-digit", month: "long" })}</div></header><main className="content">{noAccess && !(path.startsWith("/notifications") && canSeeNotifications) ? <section className="panel"><h1 className="page-title">Bu modüle erişiminiz yok</h1><p className="page-subtitle">Bu firma hesabında {currentModule?.label} modülü kapalı. Erişim için firma yöneticinizle görüşün.</p></section> : children}</main></div>
  </div>;
}

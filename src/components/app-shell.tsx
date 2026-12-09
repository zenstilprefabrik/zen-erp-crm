"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Bell, CalendarDays, ChartNoAxesCombined, Check, CheckSquare, ClipboardList, Factory, FileText, LayoutDashboard, LogOut, Menu, MessagesSquare, Moon, PackageCheck, Palette, Search, Settings, ShoppingCart, Sun, Users, X } from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { allTenantModules, tenantModules } from "@/lib/modules";

const nav = [
  { label: "Genel Bakış", href: "/", module: "dashboard", icon: LayoutDashboard },
  { label: "Teknik Ofis", href: "/orders?workflow=TEKNIK_OFIS", module: "technical-office", icon: FileText },
  { label: "Maliyet Kontrolü", href: "/orders?workflow=MALIYET", module: "costing", icon: PackageCheck },
  { label: "Üretim", href: "/production", module: "production", icon: Factory },
  { label: "Kalite Kontrol", href: "/orders?workflow=KALITE_KONTROL", module: "quality", icon: CheckSquare },
  { label: "Montaj", href: "/production?department=ASSEMBLY", module: "assembly", icon: Factory },
  { label: "Sevk", href: "/orders?workflow=SEVK", module: "shipping", icon: PackageCheck },
];
const salesNav = [
  { label: "Müşteriler", href: "/customers", module: "customers", icon: Users },
  { label: "Görüşmeler", href: "/meetings", module: "meetings", icon: MessagesSquare },
  { label: "Yapılacak İşler", href: "/tasks", module: "tasks", icon: CheckSquare },
  { label: "Teklif Takibi", href: "/offers", module: "offers", icon: FileText },
  { label: "Siparişler", href: "/orders", module: "orders", icon: PackageCheck },
];
const purchasingNav = [
  { label: "Satınalma Onayı", href: "/orders?workflow=SATINALMA", module: "purchasing", icon: ShoppingCart },
  { label: "Malzeme Siparişi Verildi", href: "/orders?workflow=MALZEME_BEKLENIYOR", module: "purchasing", icon: ShoppingCart },
  { label: "Malzemeler Teslim Alındı", href: "/orders?workflow=MALZEME_TESLIM", module: "purchasing", icon: PackageCheck },
  { label: "Malzeme Talepleri", href: "/purchase-requests", module: "purchase-requests", icon: ClipboardList },
  { label: "Malzeme Fiyatları", href: "/purchasing", module: "purchasing", icon: ShoppingCart },
];
type GlobalResult = { title: string; subtitle: string; href: string; kind: string };
type AppearanceTheme = "light" | "dark";
type AppearancePalette = "green" | "blue" | "violet" | "amber";
const appearancePalettes: { id: AppearancePalette; label: string; color: string }[] = [
  { id: "green", label: "Orman yeşili", color: "#087a57" },
  { id: "blue", label: "Okyanus mavisi", color: "#2563eb" },
  { id: "violet", label: "Erik moru", color: "#7c3aed" },
  { id: "amber", label: "Kehribar", color: "#b45309" },
];

export function AppShell({ user, children, title = "CRM" }: { user: SessionUser; children: ReactNode; title?: string }) {
  const path = usePathname(); const router = useRouter(); const routeParams = useSearchParams(); const [open, setOpen] = useState(false); const [query, setQuery] = useState(""); const [results, setResults] = useState<GlobalResult[]>([]); const [searchOpen, setSearchOpen] = useState(false); const [appearanceOpen, setAppearanceOpen] = useState(false); const [appearanceReady, setAppearanceReady] = useState(false); const [theme, setTheme] = useState<AppearanceTheme>("light"); const [palette, setPalette] = useState<AppearancePalette>("green");
  const appearanceKey = `e-erp-appearance:${user.tenantId}:${user.id}`;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(appearanceKey);
      if (saved) {
        const value = JSON.parse(saved) as { theme?: string; palette?: string };
        if (value.theme === "light" || value.theme === "dark") setTheme(value.theme);
        if (value.palette && appearancePalettes.some((item) => item.id === value.palette)) setPalette(value.palette as AppearancePalette);
      }
    } catch {}
    setAppearanceReady(true);
  }, [appearanceKey]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.palette = palette;
    if (appearanceReady) {
      try { localStorage.setItem(appearanceKey, JSON.stringify({ theme, palette })); } catch {}
    }
  }, [appearanceKey, appearanceReady, palette, theme]);
  useEffect(() => { const term = query.trim(); if (term.length < 2) return; const controller = new AbortController(); const timer = window.setTimeout(() => { fetch(`/api/global-search?q=${encodeURIComponent(term)}`, { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : { results: [] }).then((data) => setResults(data.results || [])).catch(() => {}); }, 180); return () => { window.clearTimeout(timer); controller.abort(); }; }, [query]);
  async function logout() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error("Oturum kapatılamadı.");
      router.replace("/login"); router.refresh();
    } catch { window.location.assign("/login"); }
  }
  function search(event: React.FormEvent) { event.preventDefault(); if (results[0]) { router.push(results[0].href); setSearchOpen(false); } else if (query.trim()) router.push(`/customers?q=${encodeURIComponent(query.trim())}`); }
  const initials = user.name.split(" ").slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("tr-TR");
  const enabledModules = user.modules ?? allTenantModules;
  const workflowModule: Record<string, string> = { URETIM_SIRASI: "production", URETIM: "production", TEKNIK_OFIS: "technical-office", MALIYET: "costing", MUHASEBE_AVANS: "accounting", MUHASEBE_KALAN: "accounting", SATINALMA: "purchasing", MALZEME_BEKLENIYOR: "purchasing", MALZEME_TESLIM: "purchasing", KALITE_KONTROL: "quality", MONTAJ_HAZIRLIK: "assembly", SAHA_MONTAJ: "assembly", SEVK: "shipping", MUSTERI_ARACI_BEKLENIYOR: "shipping", MUSTERI_ARACI_YUKLENDI: "shipping", SATIS_DUZELTME: "orders" };
  const workflow = path === "/orders" ? routeParams.get("workflow") : null;
  const roleWorkflowModule: Record<string, string> = { TECHNICAL_OFFICE: "technical-office", COSTING: "costing", ACCOUNTING: "accounting", PURCHASING: "purchasing", PRODUCTION: "production", PRODUCTION_PREFABRIC: "production", PRODUCTION_CONTAINER: "production", PRODUCTION_WORKER: "production", QUALITY: "quality", ASSEMBLY: "assembly", SHIPPING: "shipping" };
  const selectedWorkflowModule = workflow ? workflowModule[workflow] : path === "/orders" && !enabledModules.includes("orders") ? roleWorkflowModule[user.role] : path === "/production" && routeParams.get("department") === "ASSEMBLY" ? "assembly" : undefined;
  const currentModule = tenantModules.find((module) => (selectedWorkflowModule ? module.id === selectedWorkflowModule : path === `/${module.id}` || path.startsWith(`/${module.id}/`) || (module.id === "dashboard" && path === "/")));
  function isNavActive(href: string) {
    const [pathname, queryString] = href.split("?");
    if (queryString) return path === pathname && Array.from(new URLSearchParams(queryString).entries()).every(([key, value]) => routeParams.get(key) === value);
    if (href === "/orders") return path === href && !routeParams.get("workflow");
    return path === href || (href !== "/" && path.startsWith(`${href}/`));
  }
  const salesOpen = salesNav.some(({ href }) => isNavActive(href));
  const purchasingOpen = purchasingNav.some(({ href }) => isNavActive(href));
  const noAccess = Boolean(currentModule && !enabledModules.includes(currentModule.id) && !(user.role === "ACCOUNTING" && currentModule.id === "customers"));
  const canSeeNotifications = enabledModules.includes("notifications") || enabledModules.includes("purchase-requests");
  const roleLabels: Record<string, string> = { ADMIN: "Firma Yöneticisi", MANAGER: "Bölüm Müdürü", SALES: "Satış Temsilcisi", PURCHASING: "Satın Alma", PRODUCTION: "Üretim", PRODUCTION_PREFABRIC: "Prefabrik Üretim", PRODUCTION_CONTAINER: "Konteyner Üretim", ACCOUNTING: "Muhasebe", TECHNICAL_OFFICE: "Teknik Ofis", COSTING: "Maliyet Birimi", QUALITY: "Kalite Kontrol", ASSEMBLY: "Montaj Birimi", SHIPPING: "Sevk Birimi", SITE_CHIEF: "Şantiye Şefi", PRODUCTION_WORKER: "Üretim Personeli", DEPARTMENT_MANAGER: "Bölüm Müdürü", OTHER: "Diğer" };
  const roleLabel = roleLabels[user.role] || "Satış Temsilcisi";
  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Ana içeriğe geç</a>
    {open && <button className="mobile-scrim" aria-label="Menüyü kapat" onClick={() => setOpen(false)} />}
    <aside id="crm-sidebar" className={`sidebar ${open ? "mobile-open" : ""}`}>
      <div className="brand"><Image className="brand-logo" src="/e-erp-logo.png" alt="e-erp" width={2616} height={951} priority/><button className="mobile-close" onClick={() => setOpen(false)} aria-label="Menüyü kapat"><X size={18}/></button></div>
      <div className="nav-label">Çalışma Alanı</div><nav className="nav-list">
        {nav.filter(({ module }) => module === "dashboard" && enabledModules.includes(module)).map(({ label, href, icon: Icon }) => <Link key={href} href={href} className={`nav-item ${isNavActive(href) ? "active" : ""}`} onClick={() => setOpen(false)}><span className="nav-icon"><Icon size={17} strokeWidth={1.8} aria-hidden="true"/></span>{label}</Link>)}
        {salesNav.some(({ module }) => enabledModules.includes(module)) && <details className="nav-group" open={salesOpen}><summary className={`nav-item ${salesOpen ? "active" : ""}`}><span className="nav-icon"><Users size={17} strokeWidth={1.8} aria-hidden="true"/></span>Satış</summary><div className="nav-subitems">{salesNav.filter(({ module }) => enabledModules.includes(module)).map(({ label, href, icon: Icon }) => <Link key={href} href={href} className={`nav-subitem ${isNavActive(href) ? "active" : ""}`} aria-current={isNavActive(href) ? "page" : undefined} onClick={() => setOpen(false)}><Icon size={15} aria-hidden="true"/>{label}</Link>)}</div></details>}
        {purchasingNav.some(({ module }) => enabledModules.includes(module)) && <details className="nav-group" open={purchasingOpen}><summary className={`nav-item ${purchasingOpen ? "active" : ""}`}><span className="nav-icon"><ShoppingCart size={17} strokeWidth={1.8} aria-hidden="true"/></span>Satınalma</summary><div className="nav-subitems">{purchasingNav.filter(({ module }) => enabledModules.includes(module)).map(({ label, href, icon: Icon }) => <Link key={href} href={href} className={`nav-subitem ${isNavActive(href) ? "active" : ""}`} aria-current={isNavActive(href) ? "page" : undefined} onClick={() => setOpen(false)}><Icon size={15} aria-hidden="true"/>{label}</Link>)}</div></details>}
        {enabledModules.includes("accounting") && <details className="nav-group" open={path.startsWith("/accounting") || ["MUHASEBE_AVANS", "MUHASEBE_KALAN"].includes(routeParams.get("workflow") || "")}><summary className={`nav-item ${path.startsWith("/accounting") || ["MUHASEBE_AVANS", "MUHASEBE_KALAN"].includes(routeParams.get("workflow") || "") ? "active" : ""}`}><span className="nav-icon"><PackageCheck size={17} strokeWidth={1.8} aria-hidden="true"/></span>Muhasebe</summary><div className="nav-subitems"><Link href="/accounting" className={`nav-subitem ${path.startsWith("/accounting") ? "active" : ""}`} aria-current={path.startsWith("/accounting") ? "page" : undefined} onClick={() => setOpen(false)}><PackageCheck size={15} aria-hidden="true"/>Muhasebe Kayıtları</Link><Link href="/orders?workflow=MUHASEBE_AVANS" className={`nav-subitem ${routeParams.get("workflow") === "MUHASEBE_AVANS" ? "active" : ""}`} aria-current={routeParams.get("workflow") === "MUHASEBE_AVANS" ? "page" : undefined} onClick={() => setOpen(false)}><PackageCheck size={15} aria-hidden="true"/>Avans Onayı</Link><Link href="/orders?workflow=MUHASEBE_KALAN" className={`nav-subitem ${routeParams.get("workflow") === "MUHASEBE_KALAN" ? "active" : ""}`} aria-current={routeParams.get("workflow") === "MUHASEBE_KALAN" ? "page" : undefined} onClick={() => setOpen(false)}><PackageCheck size={15} aria-hidden="true"/>Kalan Ödeme Onayı</Link></div></details>}
        {nav.filter(({ module }) => module !== "dashboard" && enabledModules.includes(module)).map(({ label, href, module, icon: Icon }) => { const labelForRole = module === "production" && user.role === "PRODUCTION_PREFABRIC" ? "Prefabrik Üretim" : module === "production" && user.role === "PRODUCTION_CONTAINER" ? "Konteyner Üretim" : label; return <Link key={`${module}-${href}`} href={href} className={`nav-item ${isNavActive(href) ? "active" : ""}`} onClick={() => setOpen(false)}><span className="nav-icon"><Icon size={17} strokeWidth={1.8} aria-hidden="true"/></span>{labelForRole}</Link>;})}
      </nav>
      <div className="nav-label section-gap">Analiz</div><nav className="nav-list">{enabledModules.includes("reports") && <Link href="/reports" className={`nav-item ${path.startsWith("/reports") ? "active" : ""}`} onClick={() => setOpen(false)}><span className="nav-icon"><ChartNoAxesCombined size={17}/></span>Raporlar</Link>}{enabledModules.includes("settings") && <Link href="/settings" className={`nav-item ${path.startsWith("/settings") ? "active" : ""}`} onClick={() => setOpen(false)}><span className="nav-icon"><Settings size={17}/></span>CRM Ayarları</Link>}</nav>
      <div className="sidebar-bottom"><div className="user-chip"><div className="avatar">{initials}</div><div className="user-account-copy"><div className="user-name">{user.name}</div><div className="user-role">{roleLabel}</div></div><button className="logout-button" aria-label="Oturumu kapat" onClick={() => void logout()}><LogOut size={15}/><span>Oturumu kapat</span></button></div></div>
    </aside>
    <div className="main"><header className="topbar"><button className="top-icon mobile-menu" aria-label={open?"Menüyü kapat":"Menüyü aç"} aria-expanded={open} aria-controls="crm-sidebar" onClick={() => setOpen(!open)}><Menu size={18}/></button><div className="topbar-title">{title}</div>{enabledModules.some((module) => ["customers", "offers", "orders", "production", "purchase-requests", "purchasing"].includes(module)) && <form className="topbar-search" onSubmit={search} onFocus={() => setSearchOpen(true)} onBlur={() => window.setTimeout(() => setSearchOpen(false), 140)}><Search className="search-icon" size={15}/><input value={query} onChange={(event) => { setQuery(event.target.value); if (event.target.value.trim().length < 2) setResults([]); }} placeholder="Müşteri veya kayıt ara…" aria-label="Müşteri veya kayıt ara" />{searchOpen && query.trim().length >= 2 && <div className="global-search-results">{results.map((result, index) => <Link key={`${result.href}-${index}`} href={result.href} onMouseDown={(event) => event.preventDefault()} onClick={() => setSearchOpen(false)}><span><b>{result.title}</b><small>{result.subtitle}</small></span><em>{result.kind}</em></Link>)}{!results.length && <div className="global-search-empty">Eşleşen kayıt bulunamadı.</div>}</div>}</form>}<div className="appearance-control"><button className="top-icon appearance-trigger" type="button" aria-label="Görünüm ayarları" aria-expanded={appearanceOpen} aria-controls="appearance-menu" title="Görünüm ayarları" onClick={() => setAppearanceOpen(!appearanceOpen)}><Palette size={17}/></button>{appearanceOpen && <section className="appearance-menu" id="appearance-menu" aria-label="Görünüm ayarları"><div className="appearance-title">Görünüm</div><div className="appearance-mode" role="group" aria-label="Tema"><button type="button" className={theme === "light" ? "selected" : ""} aria-pressed={theme === "light"} onClick={() => setTheme("light")}><Sun size={15}/>Açık</button><button type="button" className={theme === "dark" ? "selected" : ""} aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}><Moon size={15}/>Koyu</button></div><div className="appearance-caption">Renk seçeneği</div><div className="appearance-palettes" role="group" aria-label="Vurgu rengi">{appearancePalettes.map((option) => <button key={option.id} type="button" className={`appearance-palette ${palette === option.id ? "selected" : ""}`} aria-label={option.label} aria-pressed={palette === option.id} onClick={() => setPalette(option.id)}><span className="appearance-swatch" style={{ backgroundColor: option.color }}>{palette === option.id && <Check size={14}/>}</span><span>{option.label}</span></button>)}</div></section>}</div>{enabledModules.includes("calendar") && <button className="top-icon" aria-label="Takvim" title="Takvim" onClick={() => router.push("/calendar")}><CalendarDays size={17}/></button>}{canSeeNotifications && <button className="top-icon" aria-label="Bildirimler" title="Bildirimler" onClick={() => router.push("/notifications")}><Bell size={17}/></button>}<div className="top-divider"/><div className="top-date">{new Date().toLocaleDateString("tr-TR", { weekday: "short", day: "2-digit", month: "long" })}</div></header><main id="main-content" className="content" tabIndex={-1}>{noAccess && !(path.startsWith("/notifications") && canSeeNotifications) ? <section className="panel"><h1 className="page-title">Bu modüle erişiminiz yok</h1><p className="page-subtitle">Bu firma hesabında {currentModule?.label} modülü kapalı. Erişim için firma yöneticinizle görüşün.</p></section> : children}</main></div>
  </div>;
}

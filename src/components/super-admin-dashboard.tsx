"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Building2, Check, CirclePlus, LogOut, Power, ShieldCheck, Users, X } from "lucide-react";
import type { SuperAdminSession } from "@/lib/auth";

type Tenant = { id: string; name: string; slug: string; active: boolean; createdAt: string; _count: { users: number; customers: number } };
const emptyForm = { company: "", adminName: "", adminEmail: "", adminPassword: "" };

export function SuperAdminDashboard({ admin, initialTenants }: { admin: SuperAdminSession; initialTenants: Tenant[] }) {
  const [tenants, setTenants] = useState<Tenant[]>(initialTenants);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const activeCount = useMemo(() => tenants.filter((tenant) => tenant.active).length, [tenants]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/super-admin/tenants", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) { setError(data.message || "Firma listesi alınamadı."); return; }
      setTenants(data.tenants || []);
    } catch { setError("Firmalar yüklenemedi. Bağlantıyı kontrol edip yenileyin."); }
    finally { setLoading(false); }
  }

  async function createTenant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/super-admin/tenants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) { setError(data.message || "Firma oluşturulamadı."); setBusy(false); return; }
      setForm(emptyForm); setShowForm(false); setNotice(`${data.tenant.name} firması ve yönetici hesabı oluşturuldu.`); await load();
    } catch { setError("Firma oluşturulamadı. Tekrar deneyin."); }
    finally { setBusy(false); }
  }

  async function setTenantActive(tenant: Tenant) {
    const action = tenant.active ? "durdurmak" : "yeniden etkinleştirmek";
    if (!window.confirm(`${tenant.name} firmasını ${action} istiyor musunuz?`)) return;
    setError(""); setNotice("");
    try {
      const response = await fetch(`/api/super-admin/tenants/${tenant.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: !tenant.active }) });
      const data = await response.json();
      if (!response.ok) { setError(data.message || "Firma durumu değiştirilemedi."); return; }
      setNotice(tenant.active ? `${tenant.name} firmasının erişimi durduruldu.` : `${tenant.name} firması yeniden etkinleştirildi.`); await load();
    } catch { setError("Firma durumu değiştirilemedi. Tekrar deneyin."); }
  }

  async function logout() {
    try { await fetch("/api/super-admin/logout", { method: "POST", cache: "no-store" }); } catch { /* Navigate away even if the connection is interrupted. */ }
    window.location.replace("/super-admin/login");
  }

  return <main className="super-admin-page">
    <header className="super-admin-topbar">
      <div className="super-brand"><span className="brand-mark">Z</span><span><b>ZEN ERP</b><small>PLATFORM YÖNETİMİ</small></span></div>
      <div className="super-account"><span className="super-avatar">{admin.name.split(" ").slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("tr-TR")}</span><span className="super-account-copy"><b>{admin.name}</b><small>Super Admin</small></span><button className="button" onClick={() => void logout()}><LogOut size={14}/>Oturumu kapat</button></div>
    </header>

    <section className="super-admin-content">
      <div className="page-heading"><div><div className="eyebrow">Platform · Genel yönetim</div><h1 className="page-title">Super Admin</h1><p className="page-subtitle">Zen ERP firmalarını ve firma yöneticisi erişimlerini yönetin.</p></div><button className="button button-primary" onClick={() => { setError(""); setShowForm((value) => !value); }}><CirclePlus size={15}/>{showForm ? "Formu kapat" : "Firma oluştur"}</button></div>

      <div className="super-metrics"><article className="super-metric"><span className="super-metric-icon"><Building2 size={17}/></span><span><small>Toplam firma</small><b>{tenants.length}</b></span></article><article className="super-metric"><span className="super-metric-icon active"><Check size={17}/></span><span><small>Etkin firma</small><b>{activeCount}</b></span></article><article className="super-metric"><span className="super-metric-icon users"><Users size={17}/></span><span><small>Firma yöneticisi ve personel</small><b>{tenants.reduce((sum, tenant) => sum + tenant._count.users, 0)}</b></span></article></div>

      {error && <div className="notice-error">{error}</div>}{notice && <div className="super-notice"><Check size={15}/>{notice}</div>}
      {showForm && <section className="panel super-create-panel"><div className="super-panel-heading"><div><h2>Yeni firma</h2><p>Firma için ilk Firma Yöneticisi hesabını da oluşturun.</p></div><button className="super-close" aria-label="Formu kapat" onClick={() => setShowForm(false)}><X size={17}/></button></div><form className="super-create-form" onSubmit={createTenant}><label>Firma adı<input required minLength={2} maxLength={120} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="Ör. Zen Stil Prefabrik"/></label><label>Yönetici adı soyadı<input required minLength={2} maxLength={100} value={form.adminName} onChange={(e) => setForm({ ...form, adminName: e.target.value })} placeholder="Ad Soyad"/></label><label>Yönetici e-posta<input type="email" required value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} placeholder="yonetici@firma.com"/></label><label>Geçici parola<input type="password" required minLength={12} maxLength={100} autoComplete="new-password" value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} placeholder="En az 12 karakter"/></label><div className="super-form-actions"><span>Yönetici ilk girişte bu e-posta ve parolayı kullanır.</span><button className="button button-primary" disabled={busy}>{busy ? "Oluşturuluyor…" : "Firma ve hesabı oluştur"}</button></div></form></section>}

      <section className="panel super-tenants-panel"><div className="super-panel-heading"><div><h2>Firmalar</h2><p>Firma erişimini gerektiğinde durdurup yeniden açabilirsiniz.</p></div><span className="super-count">{tenants.length} kayıt</span></div>
        {loading ? <div className="super-empty">Firmalar yükleniyor…</div> : tenants.length === 0 ? <div className="super-empty"><ShieldCheck size={23}/><b>Henüz firma yok</b><span>İlk firmayı oluşturmak için üstteki düğmeyi kullanın.</span></div> : <div className="super-table-wrap"><table className="super-table"><thead><tr><th>Firma</th><th>Durum</th><th>Personel</th><th>Müşteri</th><th>Oluşturulma</th><th></th></tr></thead><tbody>{tenants.map((tenant) => <tr key={tenant.id}><td><div className="super-tenant-name"><span className="super-tenant-icon"><Building2 size={15}/></span><span><b>{tenant.name}</b><small>{tenant.slug}</small></span></div></td><td><span className={`super-status ${tenant.active ? "enabled" : "disabled"}`}>{tenant.active ? "Etkin" : "Durduruldu"}</span></td><td>{tenant._count.users}</td><td>{tenant._count.customers}</td><td>{new Date(tenant.createdAt).toLocaleDateString("tr-TR")}</td><td><button className={`button button-small ${tenant.active ? "super-stop-button" : "button-primary"}`} onClick={() => void setTenantActive(tenant)}><Power size={13}/>{tenant.active ? "Erişimi durdur" : "Yeniden aç"}</button></td></tr>)}</tbody></table></div>}
      </section>
      <p className="super-security-note"><ShieldCheck size={14}/> Super Admin oturumu firma personeli hesaplarından ayrıdır. Firma verileri tenant sınırları içinde kalır.</p>
    </section>
  </main>;
}

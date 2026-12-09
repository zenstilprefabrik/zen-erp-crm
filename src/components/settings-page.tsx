"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, ArrowRightLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import type { SessionUser } from "@/lib/auth";
import { tenantModules } from "@/lib/modules";

type Person = { id: string; name: string; email: string; role: string; active: boolean; createdAt: string; modules: string[]; _count: { assigned: number } };
type FormState = { name: string; email: string; password: string; role: string; modules: string[] };
type EditState = { name: string; email: string; password: string; role: string };
type MailForm = { host: string; port: string; security: string; username: string; password: string; fromName: string; fromAddress: string; passwordConfigured: boolean };
const emptyForm = (): FormState => ({ name: "", email: "", password: "", role: "SALES", modules: [] });
const emptyMail = (): MailForm => ({ host: "", port: "587", security: "STARTTLS", username: "", password: "", fromName: "", fromAddress: "", passwordConfigured: false });
const roles: Record<string, string> = { ADMIN: "Firma Yöneticisi", MANAGER: "Satış Müdürü", SALES: "Satış Temsilcisi", ACCOUNTING: "Muhasebe", TECHNICAL_OFFICE: "Teknik Ofis", COSTING: "Maliyet Birimi", PURCHASING: "Satın Alma", PRODUCTION: "Üretim (Eski rol)", PRODUCTION_PREFABRIC: "Prefabrik Üretim", PRODUCTION_CONTAINER: "Konteyner Üretim", QUALITY: "Kalite Kontrol", ASSEMBLY: "Montaj Birimi", SHIPPING: "Sevk Birimi", SITE_CHIEF: "Şantiye Şefi", PRODUCTION_WORKER: "Üretim Personeli", DEPARTMENT_MANAGER: "Bölüm Müdürü", OTHER: "Diğer" };

export function SettingsPage({ user }: { user: SessionUser }) {
  const [users, setUsers] = useState<Person[]>([]);
  const [modal, setModal] = useState(false);
  const [transfer, setTransfer] = useState(false);
  const [modulePerson, setModulePerson] = useState<Person | null>(null);
  const [editPerson, setEditPerson] = useState<Person | null>(null);
  const [editForm, setEditForm] = useState<EditState>({ name: "", email: "", password: "", role: "SALES" });
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [mail, setMail] = useState<MailForm>(emptyMail);
  const [mailError, setMailError] = useState("");
  const [mailSaved, setMailSaved] = useState("");
  const allowed = ["ADMIN", "MANAGER"].includes(user.role);
  const isAdmin = user.role === "ADMIN";
  const availableModules = tenantModules.filter((module) => (user.modules ?? []).includes(module.id));

  async function load() {
    const response = await fetch("/api/team", { cache: "no-store" });
    const data = await response.json();
    if (response.ok) setUsers(data.users);
  }
  async function loadMail() {
    try {
      const response = await fetch("/api/settings/mail", { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) {
        setMailError(result?.message || "E-posta ayarları sunucudan okunamadı. Uygulamayı yeniden başlatıp veritabanı güncellemelerini uygulayın.");
        return;
      }
      if (result.settings) setMail({ ...result.settings, port: String(result.settings.port), password: "" });
    } catch {
      setMailError("E-posta ayarlarına ulaşılamadı. Sunucu bağlantısını kontrol edip yeniden deneyin.");
    }
  }
  // Load the protected settings data when an authorized manager opens the page.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (allowed) { void load(); void loadMail(); } }, [allowed]);

  async function saveMail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMailError(""); setMailSaved("");
    const response = await fetch("/api/settings/mail", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...mail, port: Number(mail.port), password: mail.password || undefined }) });
    const result = await response.json().catch(() => null); setBusy(false);
    if (!result) { setMailError("Sunucu e-posta ayarlarına yanıt veremedi. Uygulamayı yeniden başlatıp veritabanı güncellemelerini uygulayın."); return; }
    if (!response.ok) { setMailError(result.message || "E-posta ayarları kaydedilemedi."); return; }
    setMail((current) => ({ ...current, password: "", passwordConfigured: true })); setMailSaved(result.message);
  }

  async function add(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    if (isAdmin && !form.modules.length) { setError("Personele en az bir modül erişimi seçin."); setBusy(false); return; }
    const { modules, ...fields } = form;
    const response = await fetch("/api/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...fields, ...(isAdmin ? { modules } : {}) }) });
    const data = await response.json(); setBusy(false);
    if (!response.ok) { setError(data.message); return; }
    setModal(false); setForm(emptyForm()); setToast(isAdmin ? "Personel hesabı ve modül erişimleri oluşturuldu." : "Personel hesabı oluşturuldu. Modül erişimini firma yöneticisi belirleyecek.");
    setTimeout(() => setToast(""), 3000); await load();
  }

  async function changePerson(person: Person, key: "active" | "role", value: boolean | string) {
    const response = await fetch(`/api/team/${person.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [key]: value }) });
    const data = await response.json();
    if (!response.ok) { setToast(data.message); setTimeout(() => setToast(""), 3000); return; }
    await load();
  }

  function openEdit(person: Person) {
    setEditPerson(person); setError(""); setEditForm({ name: person.name, email: person.email, password: "", role: person.role });
  }

  async function savePerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editPerson) return; setBusy(true); setError("");
    const payload = { name: editForm.name, email: editForm.email, ...(editPerson.role === "ADMIN" ? {} : { role: editForm.role }), ...(editForm.password ? { password: editForm.password } : {}) };
    const response = await fetch(`/api/team/${editPerson.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await response.json(); setBusy(false);
    if (!response.ok) { setError(data.message || "Personel bilgileri kaydedilemedi."); return; }
    setEditPerson(null); setToast(editForm.password ? "Personel bilgileri ve parolası güncellendi." : "Personel bilgileri güncellendi."); setTimeout(() => setToast(""), 3000); await load();
  }

  async function deletePerson(person: Person) {
    if (busy || !window.confirm(`${person.name} hesabı kapatılsın mı? Personel artık giriş yapamaz; geçmiş işlemleri ve kayıtları korunur.`)) return;
    setBusy(true); const response = await fetch(`/api/team/${person.id}`, { method: "DELETE" }); const data = await response.json(); setBusy(false);
    if (!response.ok) { setToast(data.message || "Personel hesabı kapatılamadı."); setTimeout(() => setToast(""), 3500); return; }
    setToast("Personelin erişimi kapatıldı; geçmiş kayıtları korundu."); setTimeout(() => setToast(""), 3000); await load();
  }

  function openModules(person: Person) { setSelectedModules([...person.modules]); setModulePerson(person); }
  function toggleModule(value: string, selected: string[], setSelected: (values: string[]) => void) {
    setSelected(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  }
  async function saveModules(event: FormEvent) {
    event.preventDefault(); if (!modulePerson) return; setBusy(true);
    const response = await fetch(`/api/team/${modulePerson.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modules: selectedModules }) });
    const data = await response.json(); setBusy(false);
    if (!response.ok) { setToast(data.message || "Modül izinleri kaydedilemedi."); setTimeout(() => setToast(""), 3000); return; }
    setModulePerson(null); setToast("Personelin modül erişimleri güncellendi."); setTimeout(() => setToast(""), 2500); await load();
  }

  async function bulkTransfer() {
    if (!fromId || !toId || fromId === toId) return;
    const source = users.find((person) => person.id === fromId); const target = users.find((person) => person.id === toId);
    if (!window.confirm(`${source?.name} üzerindeki ${source?._count.assigned || 0} müşteriyi ${target?.name} üzerine aktarmak istiyor musunuz?`)) return;
    setBusy(true); const response = await fetch("/api/team/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fromId, toId }) });
    const data = await response.json(); setBusy(false);
    if (!response.ok) { setToast(data.message); setTimeout(() => setToast(""), 3000); return; }
    setTransfer(false); setToast(`${data.transferred} müşteri ${data.to} üzerine aktarıldı.`); setTimeout(() => setToast(""), 3500); await load();
  }

  return <AppShell user={user} title="CRM Ayarları">
    <div className="page-heading"><div><div className="eyebrow">Yönetim · CRM Ayarları</div><h1 className="page-title">CRM Ayarları</h1><p className="page-subtitle">Firma personelini, rollerini ve modül erişimlerini yönetin.</p></div><div className="heading-actions"><a href="/settings/errors" className="button"><AlertTriangle size={14}/>Hata kayıtları</a></div></div>
    {!allowed ? <div className="notice-error">Bu ekranı görüntüleme yetkiniz bulunmuyor.</div> : <>
      <div className="settings-quick"><a className="panel quick-card" href="/settings/errors"><span className="quick-icon warning"><AlertTriangle size={17}/></span><span><b>Hata kayıtları</b><small>Teknik sorunları referans numarasıyla inceleyin.</small></span><span className="quick-arrow">›</span></a><button className="panel quick-card" onClick={() => setTransfer(true)}><span className="quick-icon"><ArrowRightLeft size={17}/></span><span><b>Toplu müşteri devri</b><small>Personel değişikliğinde müşteri sorumlularını aktarın.</small></span><span className="quick-arrow">›</span></button></div>
      <section className="panel settings-panel"><div className="panel-header"><div><h2 className="panel-title">E-posta bildirimleri</h2><div className="panel-hint">İş akışı yeni birime geldiğinde e-posta gönderin. SMTP parolası şifreli saklanır.</div></div></div><form className="form-grid settings-mail-form" onSubmit={(event) => void saveMail(event)}><SettingField label="SMTP sunucusu"><input required value={mail.host} onChange={(event) => setMail({ ...mail, host: event.target.value })} placeholder="smtp.firma.com"/></SettingField><SettingField label="Port"><input required type="number" min="1" max="65535" value={mail.port} onChange={(event) => setMail({ ...mail, port: event.target.value })}/></SettingField><SettingField label="Bağlantı güvenliği"><select value={mail.security} onChange={(event) => setMail({ ...mail, security: event.target.value })}><option value="STARTTLS">STARTTLS (587)</option><option value="SSL">SSL/TLS (465)</option><option value="NONE">Şifresiz bağlantı</option></select></SettingField><SettingField label="SMTP kullanıcı adı"><input required value={mail.username} onChange={(event) => setMail({ ...mail, username: event.target.value })}/></SettingField><SettingField label="SMTP parolası"><input type="password" autoComplete="new-password" value={mail.password} onChange={(event) => setMail({ ...mail, password: event.target.value })} placeholder={mail.passwordConfigured ? "Parolayı değiştirmek için girin" : "SMTP parolası"}/></SettingField><SettingField label="Gönderen adı"><input required value={mail.fromName} onChange={(event) => setMail({ ...mail, fromName: event.target.value })}/></SettingField><SettingField label="Gönderen e-posta"><input required type="email" value={mail.fromAddress} onChange={(event) => setMail({ ...mail, fromAddress: event.target.value })}/></SettingField><div className="field full"><button className="button button-primary" disabled={busy}>{busy ? "Kaydediliyor…" : "E-posta ayarlarını kaydet"}</button>{mail.passwordConfigured && <small className="table-sub">SMTP parolası kayıtlıdır; güvenlik nedeniyle görüntülenmez.</small>}</div>{mailError && <div className="form-error full">{mailError}</div>}{mailSaved && <div className="notice-success full">{mailSaved}</div>}</form></section>
      <section className="panel settings-panel"><div className="panel-header"><div><h2 className="panel-title">Firma personeli</h2><div className="panel-hint">Rol, modül erişimi ve müşteri sorumluluklarını yönetin</div></div><button className="button button-primary button-small" onClick={() => { setError(""); setForm(emptyForm()); setModal(true); }}><Plus size={13}/>Personel ekle</button></div>
        <div className="table-wrap"><table className="data-table team-table" aria-label="Firma personeli listesi"><thead><tr><th>Personel</th><th>Rol</th><th>Modüller</th><th>Atanmış müşteri</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>{users.map((person) => <tr key={person.id}><td><div className="customer-cell"><span className="customer-avatar">{person.name.slice(0, 2).toUpperCase()}</span><span>{person.name}<small className="table-sub">{person.email}</small></span></div></td><td>{roles[person.role] || person.role}</td><td>{person.role === "ADMIN" ? "Firma modüllerinin tamamı" : `${person.modules.length} modül`}</td><td>{person._count.assigned}</td><td><span className={`badge ${person.active ? "" : "gray"}`}>{person.active ? "Aktif" : "Pasif"}</span></td><td><div className="row-actions"><button className="button button-small" onClick={() => openEdit(person)}><Pencil size={13}/>Bilgileri düzenle</button>{isAdmin && person.role !== "ADMIN" && <button className="button button-small" onClick={() => openModules(person)}>Modüller</button>}{person.role !== "ADMIN" && person.id !== user.id && <button className="button button-small" disabled={busy || !person.active} onClick={() => void deletePerson(person)}><Trash2 size={13}/>Sil</button>}<button className="button button-small" disabled={person.role === "ADMIN" || person.id === user.id} onClick={() => void changePerson(person, "active", !person.active)}>{person.active ? "Pasife al" : "Etkinleştir"}</button></div></td></tr>)}</tbody></table></div>
      </section>
    </>}

    {modal && <div className="modal-backdrop"><section className="modal"><header className="modal-header"><div><h2 className="modal-title">Personel hesabı oluştur</h2><div className="modal-subtitle">Yeni ekip üyesinin firma hesabına erişimini tanımlayın.</div></div><button className="modal-close" onClick={() => setModal(false)}>×</button></header><form className="modal-body" onSubmit={add}><div className="form-grid"><SettingField label="Ad soyad"><input required minLength={2} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })}/></SettingField><SettingField label="E-posta"><input type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })}/></SettingField><SettingField label="Geçici parola"><input type="password" minLength={12} required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })}/></SettingField><SettingField label="Rol"><select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{Object.entries(roles).filter(([key]) => key !== "ADMIN").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></SettingField>
        {isAdmin ? <ModuleChoices modules={availableModules} selected={form.modules} onToggle={(module) => toggleModule(module, form.modules, (modules) => setForm({ ...form, modules }))}/> : <div className="module-access-note">Modül erişimini yalnızca Firma Yöneticisi belirleyebilir. Hesap, yönetici erişim atayana kadar modülleri açamaz.</div>}
      </div>{error && <div className="form-error">{error}</div>}<div className="modal-footer"><button type="button" className="button" onClick={() => setModal(false)}>Vazgeç</button><button className="button button-primary" disabled={busy}>{busy ? "Kaydediliyor…" : "Hesap oluştur"}</button></div></form></section></div>}

    {editPerson && <div className="modal-backdrop"><section className="modal"><header className="modal-header"><div><h2 className="modal-title">Personel bilgilerini düzenle</h2><div className="modal-subtitle">{editPerson.name} · Parola alanı boş bırakılırsa mevcut parola korunur.</div></div><button className="modal-close" onClick={() => setEditPerson(null)}>×</button></header><form className="modal-body" onSubmit={(event) => void savePerson(event)}><div className="form-grid"><SettingField label="Ad soyad"><input required minLength={2} maxLength={100} value={editForm.name} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}/></SettingField><SettingField label="E-posta"><input type="email" required value={editForm.email} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })}/></SettingField>{editPerson.role !== "ADMIN" && <SettingField label="Rol"><select value={editForm.role} onChange={(event) => setEditForm({ ...editForm, role: event.target.value })}>{Object.entries(roles).filter(([key]) => key !== "ADMIN").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></SettingField>}<SettingField label="Yeni parola"><input type="password" minLength={12} maxLength={100} autoComplete="new-password" placeholder="Değiştirmek için yeni parola girin" value={editForm.password} onChange={(event) => setEditForm({ ...editForm, password: event.target.value })}/></SettingField><small className="table-sub full">Parola en az 12 karakter olmalıdır. Yeni parola sonraki girişlerde geçerli olur.</small></div>{error && <div className="form-error">{error}</div>}<div className="modal-footer"><button type="button" className="button" onClick={() => setEditPerson(null)}>Vazgeç</button><button className="button button-primary" disabled={busy}>{busy ? "Kaydediliyor…" : "Değişiklikleri kaydet"}</button></div></form></section></div>}

    {modulePerson && <div className="modal-backdrop"><section className="modal"><header className="modal-header"><div><h2 className="modal-title">Modül erişimleri</h2><div className="modal-subtitle">{modulePerson.name} · Yalnızca firmanızda açılmış modüller seçilebilir.</div></div><button className="modal-close" onClick={() => setModulePerson(null)}>×</button></header><form className="modal-body" onSubmit={saveModules}><ModuleChoices modules={availableModules} selected={selectedModules} onToggle={(module) => toggleModule(module, selectedModules, setSelectedModules)}/><div className="modal-footer"><button type="button" className="button" onClick={() => setModulePerson(null)}>Vazgeç</button><button className="button button-primary" disabled={busy}>{busy ? "Kaydediliyor…" : "Erişimleri kaydet"}</button></div></form></section></div>}

    {transfer && <div className="modal-backdrop"><section className="modal"><header className="modal-header"><div><h2 className="modal-title">Toplu müşteri devri</h2><div className="modal-subtitle">Seçilen personelin açık müşteri kayıtları yeni sorumluya aktarılır.</div></div><button className="modal-close" onClick={() => setTransfer(false)}>×</button></header><div className="modal-body"><div className="form-grid"><SettingField label="Mevcut sorumlu"><select value={fromId} onChange={(event) => setFromId(event.target.value)}><option value="">Personel seçin</option>{users.filter((person) => person.active).map((person) => <option key={person.id} value={person.id}>{person.name} · {person._count.assigned} müşteri</option>)}</select></SettingField><SettingField label="Yeni sorumlu"><select value={toId} onChange={(event) => setToId(event.target.value)}><option value="">Personel seçin</option>{users.filter((person) => person.active && person.id !== fromId).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></SettingField></div>{fromId && <div className="transfer-preview">{users.find((person) => person.id === fromId)?._count.assigned || 0} müşteri yeni sorumluya aktarılacak. Her müşteri için işlem geçmişi tutulur.</div>}<div className="modal-footer"><button className="button" onClick={() => setTransfer(false)}>Vazgeç</button><button className="button button-primary" disabled={busy || !fromId || !toId} onClick={() => void bulkTransfer()}>{busy ? "Aktarılıyor…" : "Müşterileri aktar"}</button></div></div></section></div>}
    {toast && <div className="toast">{toast}</div>}
  </AppShell>;
}

function ModuleChoices({ modules, selected, onToggle }: { modules: readonly { id: string; label: string }[]; selected: string[]; onToggle: (module: string) => void }) {
  return <fieldset className="user-module-options"><legend>Modül erişimleri</legend>{modules.length ? modules.map((module) => <label key={module.id}><input type="checkbox" checked={selected.includes(module.id)}  onChange={() => onToggle(module.id)}/>{module.label}</label>) : <span>Firma yöneticisine açık modül bulunmuyor.</span>}</fieldset>;
}

function SettingField({ label, children }: { label: string; children: ReactNode }) { return <div className="field"><label><span className="field-label-copy">{label}</span>{children}</label></div>; }

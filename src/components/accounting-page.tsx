"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import type { SessionUser } from "@/lib/auth";
import { Check, Plus, RefreshCw } from "lucide-react";

type RecordType = "CURRENT_ACCOUNT" | "CASH_BANK" | "INSTRUMENT" | "PAYROLL_EXPENSE";
type AccountingRecord = { id: string; recordType: RecordType; title: string; counterpartyType: string | null; counterpartyName: string | null; direction: string; category: string | null; amount: number; recordDate: string; dueDate: string | null; method: string | null; reference: string | null; notes: string | null; status: string; reconciledAt: string | null };
const sections: Array<{ type: RecordType; title: string }> = [
  { type: "CURRENT_ACCOUNT", title: "Cari Hesap" }, { type: "CASH_BANK", title: "Kasa ve Banka" },
  { type: "INSTRUMENT", title: "Çek ve Senet" }, { type: "PAYROLL_EXPENSE", title: "Personel ve Gider" },
];
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Istanbul" });
const money = (value: number) => value.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
const date = (value?: string | null) => value ? new Date(value).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "short", year: "numeric" }) : "—";
const directionLabels: Record<string, string> = { RECEIVABLE: "Alacak", PAYABLE: "Borç", IN: "Giriş", OUT: "Çıkış" };

export function AccountingPage({ user }: { user: SessionUser }) {
  const [records, setRecords] = useState<AccountingRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({ openReceivableCents: 0, openPayableCents: 0, dueInstrumentsCents: 0 });
  const [activeType, setActiveType] = useState<RecordType>("CURRENT_ACCOUNT");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [formOpen, setFormOpen] = useState(false);

  async function load(append = false) {
    if (append) setLoadingMore(true); else setLoading(true);
    setError("");
    try {
      const skip = append ? records.length : 0;
      const response = await fetch(`/api/accounting/records?skip=${skip}&take=200`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Muhasebe kayıtları alınamadı.");
      const nextRecords = result.records || [];
      setRecords((current) => append ? [...current, ...nextRecords] : nextRecords);
      setTotal(result.total || 0);
      setSummary(result.summary || { openReceivableCents: 0, openPayableCents: 0, dueInstrumentsCents: 0 });
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Muhasebe kayıtları alınamadı."); }
    finally { if (append) setLoadingMore(false); else setLoading(false); }
  }
  // Initial server fetch hydrates the client-side accounting view.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, []);

  const currentRecords = useMemo(() => records.filter((record) => record.recordType === activeType), [records, activeType]);
  const openReceivable = summary.openReceivableCents / 100;
  const openPayable = summary.openPayableCents / 100;
  const dueInstruments = summary.dueInstrumentsCents / 100;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    payload.recordType = activeType;
    if (activeType === "PAYROLL_EXPENSE") payload.direction = "OUT";
    const response = await fetch("/api/accounting/records", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json(); setBusy(false);
    if (!response.ok) { setError(result.message || "Muhasebe kaydı oluşturulamadı."); return; }
    setFormOpen(false); setToast("Muhasebe kaydı eklendi."); await load();
  }

  async function updateStatus(record: AccountingRecord, status: "SETTLED" | "RECONCILED") {
    setBusy(true); setError("");
    const response = await fetch(`/api/accounting/records/${record.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    const result = await response.json(); setBusy(false);
    if (!response.ok) { setError(result.message || "Kayıt güncellenemedi."); return; }
    setRecords((current) => current.map((item) => item.id === record.id ? result.record : item));
    if (status === "SETTLED" && record.status !== "SETTLED") {
      const cents = Math.round(record.amount * 100);
      setSummary((current) => ({
        openReceivableCents: Math.max(0, current.openReceivableCents - (record.recordType === "CURRENT_ACCOUNT" && record.direction === "RECEIVABLE" ? cents : 0)),
        openPayableCents: Math.max(0, current.openPayableCents - (record.recordType === "CURRENT_ACCOUNT" && record.direction === "PAYABLE" ? cents : 0)),
        dueInstrumentsCents: Math.max(0, current.dueInstrumentsCents - (record.recordType === "INSTRUMENT" ? cents : 0)),
      }));
    }
  }

  const directionOptions = activeType === "CASH_BANK" ? [["IN", "Para girişi"], ["OUT", "Para çıkışı"]] : activeType === "PAYROLL_EXPENSE" ? [["OUT", "Gider"]] : [["RECEIVABLE", "Müşteriden alacak"], ["PAYABLE", "Tedarikçiye borç"]];
  return <AppShell user={user} title="Muhasebe"><div className="page-heading"><div><div className="eyebrow">Finans · Kayıt ve mutabakat</div><h1 className="page-title">Muhasebe</h1><p className="page-subtitle">Cari hesapları, nakit hareketlerini, vadeli evrakları ve personel giderlerini izleyin.</p></div><div className="heading-actions"><button className="button" onClick={() => void load()}><RefreshCw size={14}/>Yenile</button><button className="button button-primary" onClick={() => { setError(""); setFormOpen(true); }}><Plus size={15}/>Yeni kayıt</button></div></div>
     <section className="metrics"><Metric label="Açık müşteri alacağı" value={money(openReceivable)}/><Metric label="Açık tedarikçi borcu" value={money(openPayable)}/><Metric label="Vadesi izlenen çek/senet" value={money(dueInstruments)}/></section>
    <div className="toolbar accounting-tabs">{sections.map((section) => <button key={section.type} className={`button ${activeType === section.type ? "button-primary" : ""}`} onClick={() => setActiveType(section.type)}>{section.title}</button>)}</div>
    {error && <div className="notice-error" role="alert">{error}</div>}{toast && <div className="toast" role="status">{toast}</div>}
     <section className="panel table-card"><div className="table-wrap"><table className="data-table"><thead><tr><th>Kayıt</th><th>Karşı taraf</th><th>Yön</th><th>Tutar</th><th>Kayıt / vade</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>{currentRecords.map((record) => <tr key={record.id}><td><b>{record.title}</b><small className="table-sub">{record.category || ""}{record.method ? ` · ${record.method}` : ""}{record.reference ? ` · ${record.reference}` : ""}</small>{record.notes && <small className="table-sub">{record.notes}</small>}</td><td>{record.counterpartyName || "—"}<small className="table-sub">{record.counterpartyType === "CUSTOMER" ? "Müşteri" : record.counterpartyType === "SUPPLIER" ? "Tedarikçi" : record.counterpartyType === "EMPLOYEE" ? "Personel" : ""}</small></td><td>{directionLabels[record.direction] || record.direction}</td><td><b>{money(record.amount)}</b></td><td>{date(record.recordDate)}<small className="table-sub">Vade: {date(record.dueDate)}</small></td><td>{record.status === "SETTLED" ? "Kapandı" : record.reconciledAt ? "Mutabık · Açık" : "Açık"}</td><td>{record.recordType === "CURRENT_ACCOUNT" ? <div className="row-actions">{!record.reconciledAt && <button className="button button-small" disabled={busy} onClick={() => void updateStatus(record, "RECONCILED")}><Check size={13}/>Mutabakat</button>}{record.status === "OPEN" && <button className="button button-small" disabled={busy} onClick={() => void updateStatus(record, "SETTLED")}>{record.direction === "RECEIVABLE" ? "Tahsil edildi" : "Ödendi"}</button>}</div> : ["INSTRUMENT", "PAYROLL_EXPENSE"].includes(record.recordType) && record.status === "OPEN" ? <button className="button button-small" disabled={busy} onClick={() => void updateStatus(record, "SETTLED")}>{record.recordType === "INSTRUMENT" ? record.direction === "RECEIVABLE" ? "Tahsil edildi" : "Ödendi" : "Ödendi"}</button> : "—"}</td></tr>)}</tbody></table>{loading ? <div className="compact-empty">Kayıtlar yükleniyor…</div> : !currentRecords.length ? <div className="compact-empty">Bu bölümde henüz kayıt yok.</div> : null}</div><div className="table-footer"><span>{records.length} / {total} muhasebe kaydı yüklendi</span>{records.length < total && <button className="button button-small" disabled={loadingMore} onClick={() => void load(true)}>{loadingMore ? "Yükleniyor…" : "Daha fazla kayıt"}</button>}</div></section>
    {formOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setFormOpen(false); }}><section className="modal"><header className="modal-header"><div><h2 className="modal-title">{sections.find((section) => section.type === activeType)?.title} kaydı</h2><p className="modal-subtitle">Yeni kaydı tarih ve tutarıyla ekleyin.</p></div><button className="modal-close" disabled={busy} onClick={() => setFormOpen(false)}>×</button></header><form className="modal-body" onSubmit={(event) => void save(event)}><div className="form-grid"><label className="field"><span className="field-label-copy">Kayıt adı *</span><input name="title" required minLength={2} maxLength={180} placeholder="Örn. Kasım dönemi tahsilatı"/></label>
      {activeType !== "CASH_BANK" && <><label className="field"><span className="field-label-copy">Karşı taraf türü *</span><select name="counterpartyType" required><option value="CUSTOMER">Müşteri</option><option value="SUPPLIER">Tedarikçi</option>{activeType === "PAYROLL_EXPENSE" && <option value="EMPLOYEE">Personel</option>}</select></label><label className="field"><span className="field-label-copy">Müşteri / tedarikçi / personel *</span><input name="counterpartyName" required maxLength={180}/></label></>}
      <label className="field"><span className="field-label-copy">İşlem yönü *</span><select name="direction">{directionOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {activeType === "PAYROLL_EXPENSE" && <label className="field"><span className="field-label-copy">Personel / gider türü *</span><select name="category" required><option value="MAAS">Maaş</option><option value="AVANS">Personel avansı</option><option value="PRIM">Prim</option><option value="MASRAF">Masraf fişi</option><option value="SIRKET_GIDERI">Şirket gideri</option></select></label>}
      {activeType === "CASH_BANK" && <label className="field"><span className="field-label-copy">Hesap türü *</span><select name="method"><option>Kasa</option><option>Banka hesabı</option><option>Havale / EFT</option></select></label>}
      {activeType === "INSTRUMENT" && <label className="field"><span className="field-label-copy">Evrak türü *</span><select name="category"><option value="CEK">Çek</option><option value="SENET">Senet</option></select></label>}
      <label className="field"><span className="field-label-copy">Tutar *</span><input name="amount" type="number" min="0.01" step="0.01" required/></label><label className="field"><span className="field-label-copy">Kayıt tarihi *</span><input name="recordDate" type="date" defaultValue={today()} required/></label>
      {(activeType === "INSTRUMENT" || activeType === "CURRENT_ACCOUNT") && <label className="field"><span className="field-label-copy">Vade tarihi</span><input name="dueDate" type="date" required={activeType === "INSTRUMENT"}/></label>}
      {activeType !== "CASH_BANK" && <label className="field"><span className="field-label-copy">Ödeme yöntemi</span><select name="method"><option value="">Belirtilmedi</option><option>Banka havalesi</option><option>Nakit</option><option>Kredi kartı</option><option>Çek</option><option>Senet</option><option>Diğer</option></select></label>}
      <label className="field"><span className="field-label-copy">Referans / belge no</span><input name="reference" maxLength={120}/></label><label className="field full"><span className="field-label-copy">Açıklama</span><textarea name="notes" maxLength={2000}/></label></div>{error && <div className="form-error">{error}</div>}<div className="modal-footer"><button type="button" className="button" disabled={busy} onClick={() => setFormOpen(false)}>Vazgeç</button><button className="button button-primary" disabled={busy}>{busy ? "Kaydediliyor…" : "Kaydı oluştur"}</button></div></form></section></div>}
  </AppShell>;
}

function Metric({ label, value }: { label: string; value: string }) { return <article className="metric-card"><div className="metric-top"><span className="metric-label">{label}</span></div><div className="metric-value">{value}</div></article>; }

"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ClipboardList, MessageSquare, PackagePlus, Paperclip, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import type { SessionUser } from "@/lib/auth";
import { PURCHASE_MATERIAL_CATEGORIES } from "@/lib/purchasing";

type PurchaseRequest = {
  id: string;
  materialName: string;
  category: string;
  quantity: number;
  unit: string;
  neededBy: string | null;
  details: string | null;
  status: string;
  supplierName: string | null;
  orderDate: string | null;
  expectedDeliveryAt: string | null;
  receivedAt: string | null;
  purchasingNote: string | null;
  createdAt: string;
  requester: { id: string; name: string };
  files: Array<{ id: string; originalName: string; mimeType: string; size: number; createdAt: string }>;
  notes: Array<{ id: string; content: string; createdAt: string; author: { id: string; name: string } }>;
};

const statusLabels: Record<string, string> = { PENDING: "Yeni talep", REVIEWING: "İnceleniyor", ORDERED: "Sipariş verildi", RECEIVED: "Kapandı · teslim alındı", REJECTED: "Reddedildi", CANCELLED: "İptal edildi" };
const statusTone: Record<string, string> = { PENDING: "amber", REVIEWING: "blue", ORDERED: "", RECEIVED: "", REJECTED: "red", CANCELLED: "gray" };
const dateLabel = (value: string | null) => value ? new Date(value).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "short", year: "numeric" }) : "—";
const dateInput = (value: string | null) => {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
};

export function PurchaseRequestsPage({ user }: { user: SessionUser }) {
  const searchParams = useSearchParams();
  const [items, setItems] = useState<PurchaseRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [canManage, setCanManage] = useState(false);
  const canDelete = user.role === "ADMIN";
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [modal, setModal] = useState<"new" | "manage" | null>(null);
  const [selected, setSelected] = useState<PurchaseRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [noteTarget, setNoteTarget] = useState<PurchaseRequest | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteError, setNoteError] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const response = await fetch("/api/purchase-requests", { cache: "no-store" });
    const data = await response.json();
    if (response.ok) { setItems(data.requests); setCanManage(data.canManage); }
    else setError(data.message || "Sipariş talepleri alınamadı.");
    setLoading(false);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  const visibleItems = items.filter((item) => (statusFilter === "ALL" || item.status === statusFilter) && (!search.trim() || [item.id, `MTA-${item.id.slice(-8).toUpperCase()}`, item.materialName, item.category, item.requester.name].some((value) => value.toLocaleLowerCase("tr-TR").includes(search.trim().toLocaleLowerCase("tr-TR")))));

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/purchase-requests", { method: "POST", body: form });
    const data = await response.json(); setBusy(false);
    if (!response.ok) { setError(data.message || "Talep kaydedilemedi."); return; }
    setModal(null); setToast("Hammadde / yan ürün talebiniz satınalmaya iletildi."); await load();
  }

  async function updateRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return; setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    const payload = { status: String(form.get("status") || selected.status), supplierName: String(form.get("supplierName") || "").trim(), orderDate: String(form.get("orderDate") || ""), expectedDeliveryAt: String(form.get("expectedDeliveryAt") || ""), purchasingNote: String(form.get("purchasingNote") || "").trim() };
    const response = await fetch(`/api/purchase-requests/${selected.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await response.json(); setBusy(false);
    if (!response.ok) { setError(data.message || "Talep güncellenemedi."); return; }
    setModal(null); setSelected(null); setToast("Talep bilgileri kaydedildi ve talep sahibine bildirildi."); await load();
  }

  async function cancelRequest(item: PurchaseRequest) {
    const response = await fetch(`/api/purchase-requests/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "CANCELLED" }) });
    const data = await response.json();
    if (!response.ok) { setError(data.message || "Talep iptal edilemedi."); return; }
    setToast("Talep iptal edildi."); await load();
  }

  async function deleteRequest(item: PurchaseRequest) {
    if (busy || !window.confirm(`${item.materialName} talebi, notları ve ekli dosyaları kalıcı olarak silinsin mi?`)) return;
    setBusy(true); setError("");
    const response = await fetch(`/api/purchase-requests/${item.id}`, { method: "DELETE" });
    const data = await response.json(); setBusy(false);
    if (!response.ok) { setError(data.message || "Malzeme talebi silinemedi."); return; }
    setToast("Malzeme talebi silindi.");
    if (selected?.id === item.id) { setSelected(null); setModal(null); }
    if (noteTarget?.id === item.id) setNoteTarget(null);
    await load();
  }

  async function closeRequest(item: PurchaseRequest) {
    if (busy || !window.confirm(`${item.materialName} talebinin karşılandığını ve kapatılmasını onaylıyor musunuz?`)) return;
    setBusy(true); setError("");
    const response = await fetch(`/api/purchase-requests/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "RECEIVED" }) });
    const data = await response.json(); setBusy(false);
    if (!response.ok) { setError(data.message || "Talep kapatılamadı."); return; }
    setToast(canManage ? "Talep teslim alınmış olarak işaretlendi ve kapatıldı. Talep sahibine bildirildi." : "Talep karşılandı olarak bildirildi ve kapatıldı. Satınalma ekibi bilgilendirildi.");
    await load();
  }

  async function addRequestNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!noteTarget) return;
    setNoteBusy(true); setNoteError("");
    const response = await fetch(`/api/purchase-requests/${noteTarget.id}/notes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: noteText }) });
    const data = await response.json(); setNoteBusy(false);
    if (!response.ok) { setNoteError(data.message || "Not eklenemedi."); return; }
    setNoteTarget({ ...noteTarget, notes: [...noteTarget.notes, data.note] });
    setItems((current) => current.map((item) => item.id === noteTarget.id ? { ...item, notes: [...item.notes, data.note] } : item));
    setNoteText("");
  }

  const allowedNext = selected?.status === "PENDING" ? ["REVIEWING", "ORDERED", "REJECTED", "RECEIVED"] : selected?.status === "REVIEWING" ? ["ORDERED", "REJECTED", "RECEIVED"] : selected?.status === "ORDERED" ? ["ORDERED", "RECEIVED"] : [];

  return <AppShell user={user} title="Malzeme Talepleri">
    <div className="page-heading">
      <div><div className="eyebrow">Satın Alma · Hammadde ve Yan Ürün</div><h1 className="page-title">Malzeme Talepleri</h1><p className="page-subtitle">Personelin talep ettiği üretim malzemelerinin satınalma ve teslim sürecini izleyin.</p></div>
      <div className="heading-actions"><button className="button button-primary" onClick={() => { setError(""); setModal("new"); }}><PackagePlus size={15}/>Malzeme talebi oluştur</button></div>
    </div>

    <div className="purchase-request-banner"><span><ClipboardList size={17}/></span><div><b>Bu alan hammadde ve yan ürün talepleri içindir.</b><small>Müşteriye satılan ürün siparişleri bu ekrana eklenmez.</small></div></div>
    {error && !modal && <div className="notice-error" role="alert">{error}</div>}
    {toast && <div className="purchase-notice" role="status">{toast}<button aria-label="Bildirimi kapat" onClick={() => setToast("")}><X size={14}/></button></div>}

    <section className="panel table-card purchase-request-card">
      <div className="panel-header"><div><h2 className="panel-title">{canManage ? "Gelen malzeme talepleri" : "Firma malzeme talepleri"}</h2><div className="panel-hint">{canManage ? "Yeni talepler burada görünür; işlem bilgileri girildiğinde talep sahibine bildirim gider." : "Firmanızdaki talepleri ve kullanıcıların eklediği notları görüntüleyin."}</div></div>
        <div className="purchase-request-toolbar-search"><input aria-label="Malzeme talebi ara" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Malzeme veya talep kodu ara…"/></div><select className="toolbar-select" aria-label="Talep durumuna göre filtrele" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="ALL">Tüm durumlar</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </div>
      <div className="table-wrap"><table className="data-table purchase-request-table">
        <thead><tr><th>Hammadde / yan ürün</th><th>Miktar</th><th>Talep eden</th><th>Talep tarihi</th><th>İstenen tarih</th><th>Ek dosyalar</th><th>Durum</th><th>Sipariş ve teslim bilgisi</th><th><span className="sr-only">İşlem</span></th></tr></thead>
        <tbody>{visibleItems.map((item) => <tr key={item.id}>
          <td className="purchase-request-material"><b>{item.materialName}</b><small>{item.category}{item.details ? ` · ${item.details}` : ""}</small></td>
          <td>{item.quantity.toLocaleString("tr-TR")} {item.unit}</td>
          <td>{item.requester.name}</td>
          <td>{dateLabel(item.createdAt)}</td><td>{dateLabel(item.neededBy)}</td>
          <td className="purchase-request-files">{item.files.length ? item.files.map((file) => <a key={file.id} href={`/api/purchase-requests/${item.id}/files/${file.id}`} title={`${file.originalName} · ${(file.size / (1024 * 1024)).toFixed(1)} MB`}><Paperclip size={12}/>{file.originalName}</a>) : <span className="muted">—</span>}</td>
          <td><span className={`badge ${statusTone[item.status] || ""}`}>{statusLabels[item.status] || item.status}</span></td>
          <td className="purchase-request-order">{item.supplierName ? <><b>{item.supplierName}</b><small>Sipariş: {dateLabel(item.orderDate)} · Beklenen: {dateLabel(item.expectedDeliveryAt)}</small>{item.receivedAt && <small>Teslim alındı: {dateLabel(item.receivedAt)}</small>}{item.purchasingNote && <small>{item.purchasingNote}</small>}</> : <span className="muted">Henüz sipariş verilmedi</span>}</td>
          <td><div className="row-actions"><button className="button button-small" onClick={() => { setNoteTarget(item); setNoteText(""); setNoteError(""); }}><MessageSquare size={13}/>Notlar · {item.notes.length}</button>{!["RECEIVED", "REJECTED", "CANCELLED"].includes(item.status) && (canManage || item.requester.id === user.id) ? <><button className="button button-small" onClick={() => void closeRequest(item)} disabled={busy}><CheckCircle2 size={13}/>Talebi kapat</button>{canManage && <button className="button button-small" onClick={() => { setSelected(item); setError(""); setModal("manage"); }}>Talebi yönet</button>}</> : !canManage && item.requester.id === user.id && item.status === "PENDING" ? <button className="button button-small" onClick={() => void cancelRequest(item)} disabled={busy}>İptal et</button> : null}{canDelete && <button className="button button-small" disabled={busy} onClick={() => void deleteRequest(item)}><Trash2 size={13}/>Sil</button>}</div></td>
        </tr>)}</tbody>
      </table>
      {loading ? <div className="compact-empty">Sipariş talepleri yükleniyor…</div> : !visibleItems.length && <div className="empty-state"><div className="empty-icon"><ClipboardList size={25}/></div><h3>{statusFilter === "ALL" ? "Henüz malzeme talebi yok" : "Bu durumda talep yok"}</h3><p>Üretimde kullanılacak hammadde veya yan ürün ihtiyacınızı oluşturun.</p><button className="button button-primary" onClick={() => setModal("new")}><PackagePlus size={14}/>Malzeme talebi oluştur</button></div>}</div>
    </section>

    {modal === "new" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setModal(null); }}><section className="modal purchase-request-modal" role="dialog" aria-modal="true" aria-labelledby="request-modal-title">
      <header className="modal-header"><div><h2 className="modal-title" id="request-modal-title">Hammadde / yan ürün talebi</h2><p className="modal-subtitle">Bu talep müşteri satış siparişi oluşturmaz; satınalma ekibine iletilir.</p></div><button className="modal-close" aria-label="Pencereyi kapat" disabled={busy} onClick={() => setModal(null)}><X size={16}/></button></header>
      <form onSubmit={(event) => void createRequest(event)}><div className="modal-body"><div className="form-grid">
        <div className="field full"><label htmlFor="request-material">Malzeme adı / açıklaması <span>*</span></label><input id="request-material" name="materialName" required minLength={2} maxLength={180} placeholder="Örn. Galvanizli sac 1,5 mm"/></div>
        <div className="field"><label htmlFor="request-category">Kategori <span>*</span></label><select id="request-category" name="category" defaultValue="Diğer">{PURCHASE_MATERIAL_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></div>
        <div className="field"><label htmlFor="request-quantity">Miktar <span>*</span></label><input id="request-quantity" name="quantity" type="number" min="0.001" step="0.001" required placeholder="1"/></div>
        <div className="field"><label htmlFor="request-unit">Birim <span>*</span></label><input id="request-unit" name="unit" required maxLength={30} placeholder="Kg, metre, adet…"/></div>
        <div className="field"><label htmlFor="request-needed-by">İhtiyaç duyulan tarih</label><input id="request-needed-by" name="neededBy" type="date"/></div>
        <div className="field full"><label htmlFor="request-details">Proje / kullanım yeri ve ek açıklama</label><textarea id="request-details" name="details" maxLength={2000} placeholder="Malzemenin nerede kullanılacağını ve varsa teknik özelliklerini yazın."/></div>
        <div className="field full"><label htmlFor="request-files">Ek dosyalar</label><input id="request-files" name="files" type="file" accept=".jpg,.jpeg,.pdf,.dwg" multiple/><small className="field-hint">JPG, JPEG, PDF veya DWG · En fazla 5 dosya, dosya başına 10 MB</small></div>
      </div>{error && <div className="notice-error purchase-modal-error" role="alert">{error}</div>}<div className="modal-footer"><button type="button" className="button" disabled={busy} onClick={() => setModal(null)}>Vazgeç</button><button className="button button-primary" disabled={busy}>{busy ? "İletiliyor…" : "Talebi satınalmaya ilet"}</button></div></div></form>
    </section></div>}

    {modal === "manage" && selected && <div className="modal-backdrop"><section className="modal purchase-request-modal" role="dialog" aria-modal="true" aria-labelledby="manage-request-title">
      <header className="modal-header"><div><h2 className="modal-title" id="manage-request-title">Malzeme talebini yönet</h2><p className="modal-subtitle">{selected.materialName} · {selected.quantity.toLocaleString("tr-TR")} {selected.unit} · {selected.requester.name}</p></div><button className="modal-close" aria-label="Pencereyi kapat" disabled={busy} onClick={() => { setModal(null); setSelected(null); }}><X size={16}/></button></header>
      <form onSubmit={(event) => void updateRequest(event)}><div className="modal-body"><div className="form-grid">
        <div className="field"><label htmlFor="request-status">Durum <span>*</span></label><select id="request-status" name="status" defaultValue={selected.status}>{[selected.status, ...allowedNext.filter((status) => status !== selected.status)].map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}</select></div>
        <div className="field"><label htmlFor="request-supplier">Tedarikçi / sipariş verilen firma</label><input id="request-supplier" name="supplierName" maxLength={180} defaultValue={selected.supplierName || ""} placeholder="Firma adı"/></div>
        <div className="field"><label htmlFor="request-order-date">Sipariş tarihi</label><input id="request-order-date" name="orderDate" type="date" defaultValue={dateInput(selected.orderDate)}/></div>
        <div className="field"><label htmlFor="request-expected-date">Beklenen teslim tarihi</label><input id="request-expected-date" name="expectedDeliveryAt" type="date" defaultValue={dateInput(selected.expectedDeliveryAt)}/></div>
        <div className="field full"><label htmlFor="request-purchasing-note">Talep sahibine not / red gerekçesi</label><textarea id="request-purchasing-note" name="purchasingNote" maxLength={2000} defaultValue={selected.purchasingNote || ""} placeholder="Sipariş veya teslimatla ilgili kısa bilgi…"/></div>
      </div>{error && <div className="notice-error purchase-modal-error" role="alert">{error}</div>}<div className="modal-footer"><button type="button" className="button" disabled={busy} onClick={() => { setModal(null); setSelected(null); }}>Vazgeç</button><button className="button button-primary" disabled={busy}>{busy ? "Kaydediliyor…" : "Kaydet ve bildir"}</button></div></div></form>
    </section></div>}
    {noteTarget && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !noteBusy) setNoteTarget(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="purchase-notes-title"><header className="modal-header"><div><h2 className="modal-title" id="purchase-notes-title">Malzeme talebi notları</h2><p className="modal-subtitle">{noteTarget.materialName} · {noteTarget.requester.name}</p></div><button className="modal-close" disabled={noteBusy} onClick={() => setNoteTarget(null)}><X size={16}/></button></header><div className="modal-body"><div className="purchase-note-list">{noteTarget.notes.length ? noteTarget.notes.map((note) => <div className="task-note" key={note.id}><span>{note.content}</span><small>{note.author.name} · {new Date(note.createdAt).toLocaleString("tr-TR")}</small></div>) : <div className="compact-empty">Henüz not eklenmemiş.</div>}</div><form className="note-form" onSubmit={(event) => void addRequestNote(event)}><textarea value={noteText} onChange={(event) => setNoteText(event.target.value)} maxLength={2000} placeholder="Tüm kullanıcılar bu talebe not ekleyebilir…" required/>{noteError && <div className="form-error">{noteError}</div>}<div className="modal-footer"><button type="submit" className="button button-primary" disabled={noteBusy}>{noteBusy ? "Ekleniyor…" : "Not ekle"}</button></div></form></div></section></div>}
  </AppShell>;
}

"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Package, Pencil, Plus, X } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import type { SessionUser } from "@/lib/auth";

type PurchaseMaterial = {
  id: string;
  description: string;
  unit: string;
  unitPrice: number;
  createdAt: string;
  updatedAt: string;
};

const money = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 2 });

function dateLabel(value: string) {
  return new Date(value).toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" });
}

export function PurchaseMaterialsPage({ user }: { user: SessionUser }) {
  const [materials, setMaterials] = useState<PurchaseMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<PurchaseMaterial | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadMaterials = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/purchasing/materials", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Malzeme fiyatları alınamadı.");
      setMaterials(result.materials);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Malzeme fiyatları alınamadı.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadMaterials(); }, [loadMaterials]);

  function openNew() {
    setEditing(null);
    setError("");
    setModalOpen(true);
  }

  function openEdit(material: PurchaseMaterial) {
    setEditing(material);
    setError("");
    setModalOpen(true);
  }

  async function saveMaterial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const payload = {
      description: String(form.get("description") || "").trim(),
      unit: String(form.get("unit") || "").trim(),
      unitPrice: Number(String(form.get("unitPrice") || "").replace(",", ".")),
    };
    try {
      const response = await fetch(editing ? `/api/purchasing/materials/${editing.id}` : "/api/purchasing/materials", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Kayıt tamamlanamadı.");
      setModalOpen(false);
      setEditing(null);
      setMessage(editing ? "Malzeme fiyatı güncellendi." : "Malzeme fiyatı eklendi.");
      await loadMaterials();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kayıt tamamlanamadı.");
    } finally {
      setSaving(false);
    }
  }

  return <AppShell user={user} title="Satın Alma">
    <div className="page-heading">
      <div><div className="eyebrow">Satın Alma</div><h1 className="page-title">Malzeme Fiyatları</h1><p className="page-subtitle">Güncel birim fiyatlarını görüntüleyin ve güncelleyin.</p></div>
      <div className="heading-actions"><button className="button button-primary" onClick={openNew}><Plus size={15}/>Yeni malzeme</button></div>
    </div>

    {message && <div className="purchase-notice" role="status">{message}<button aria-label="Bildirimi kapat" onClick={() => setMessage("")}><X size={14}/></button></div>}
    {error && !modalOpen && <div className="notice-error" role="alert">{error}</div>}

    <section className="panel table-card">
      <div className="panel-header"><div><h2 className="panel-title">Malzeme listesi</h2><div className="panel-hint">{materials.length} malzeme · En son fiyat girişi en üstte</div></div></div>
      <div className="table-wrap">
        <table className="data-table purchase-table">
          <thead><tr><th>Malzeme açıklaması</th><th>Birim</th><th>Birim fiyat</th><th>Son fiyat tarihi</th><th><span className="sr-only">İşlem</span></th></tr></thead>
          <tbody>
            {materials.map((material) => <tr key={material.id}>
              <td className="purchase-description"><Package size={15}/><span>{material.description}</span></td>
              <td>{material.unit}</td>
              <td className="purchase-price">{money.format(material.unitPrice)}</td>
              <td>{dateLabel(material.updatedAt)}</td>
              <td><button className="button button-small" onClick={() => openEdit(material)}><Pencil size={13}/>Fiyatı güncelle</button></td>
            </tr>)}
          </tbody>
        </table>
        {loading ? <div className="compact-empty">Malzeme fiyatları yükleniyor…</div> : !materials.length && <div className="empty-state"><div className="empty-icon"><Package size={25}/></div><h3>Henüz malzeme yok</h3><p>Güncel fiyat listesini oluşturmak için yeni malzeme ekleyin.</p><button className="button button-primary" onClick={openNew}><Plus size={14}/>Yeni malzeme</button></div>}
      </div>
    </section>

    {modalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}>
      <section className="modal purchase-modal" role="dialog" aria-modal="true" aria-labelledby="purchase-modal-title">
        <div className="modal-header"><div><h2 className="modal-title" id="purchase-modal-title">{editing ? "Malzeme fiyatını güncelle" : "Yeni malzeme ekle"}</h2><p className="modal-subtitle">Malzeme bilgilerini ve güncel birim fiyatını girin.</p></div><button className="modal-close" aria-label="Pencereyi kapat" disabled={saving} onClick={() => setModalOpen(false)}><X size={16}/></button></div>
        <form onSubmit={(event) => void saveMaterial(event)}>
          <div className="modal-body"><div className="form-grid">
            <div className="field full"><label htmlFor="purchase-description">Malzeme açıklaması <span>*</span></label><input id="purchase-description" name="description" required minLength={2} maxLength={500} defaultValue={editing?.description || ""} placeholder="Örn. Galvanizli sac 1,5 mm"/></div>
            <div className="field"><label htmlFor="purchase-unit">Birim <span>*</span></label><input id="purchase-unit" name="unit" required maxLength={40} defaultValue={editing?.unit || ""} placeholder="Kg, metre, adet…"/></div>
            <div className="field"><label htmlFor="purchase-price">Birim fiyat (₺) <span>*</span></label><input id="purchase-price" name="unitPrice" type="number" inputMode="decimal" min="0.01" step="0.01" required defaultValue={editing?.unitPrice ?? ""} placeholder="0,00"/></div>
          </div>{error && <div className="notice-error purchase-modal-error" role="alert">{error}</div>}<div className="modal-footer"><button type="button" className="button" disabled={saving} onClick={() => setModalOpen(false)}>Vazgeç</button><button className="button button-primary" disabled={saving}>{saving ? "Kaydediliyor…" : editing ? "Fiyatı güncelle" : "Malzemeyi kaydet"}</button></div></div>
        </form>
      </section>
    </div>}
  </AppShell>;
}

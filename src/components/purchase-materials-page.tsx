"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Download, Package, Pencil, Plus, Search, X } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import type { SessionUser } from "@/lib/auth";
import { PURCHASE_MATERIAL_CATEGORIES } from "@/lib/purchasing";

type PurchaseMaterial = {
  id: string;
  displayOrder: number;
  code: string;
  description: string;
  category: string;
  unit: string;
  unitPrice: number;
  priceEnteredByName: string | null;
  createdAt: string;
  updatedAt: string;
};

const money = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 2 });

function dateLabel(value: string) {
  return new Date(value).toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" });
}

export function PurchaseMaterialsPage({ user }: { user: SessionUser }) {
  const searchParams = useSearchParams();
  const [materials, setMaterials] = useState<PurchaseMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<PurchaseMaterial | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [categoryFilter, setCategoryFilter] = useState("Tümü");

  const filteredMaterials = materials.filter((material) => {
    const query = search.trim().toLocaleLowerCase("tr-TR");
    const matchesSearch = !query || [material.code, material.description, material.category, material.unit, material.priceEnteredByName || ""]
      .some((value) => value.toLocaleLowerCase("tr-TR").includes(query));
    return matchesSearch && (categoryFilter === "Tümü" || material.category === categoryFilter);
  });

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

  useEffect(() => { const timer = window.setTimeout(() => { void loadMaterials(); }, 0); return () => window.clearTimeout(timer); }, [loadMaterials]);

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
      category: String(form.get("category") || "Diğer"),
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
      <div className="heading-actions"><Link className="button" href="/api/purchasing/materials/export" prefetch={false}><Download size={15}/>Excel dosyasını indir</Link><button className="button button-primary" onClick={openNew}><Plus size={15}/>Yeni malzeme</button></div>
    </div>

    {message && <div className="purchase-notice" role="status">{message}<button aria-label="Bildirimi kapat" onClick={() => setMessage("")}><X size={14}/></button></div>}
    {error && !modalOpen && <div className="notice-error" role="alert">{error}</div>}

    <section className="panel table-card">
      <div className="panel-header"><div><h2 className="panel-title">Malzeme listesi</h2><div className="panel-hint">{filteredMaterials.length} / {materials.length} malzeme · Sıra sabit kalır, yeni malzeme en alta eklenir</div></div></div>
      <div className="toolbar purchase-toolbar">
        <label className="toolbar-search"><Search size={15} className="search-icon"/><input aria-label="Malzeme ara" placeholder="Kod, açıklama veya personel ara…" value={search} onChange={(event) => setSearch(event.target.value)}/></label>
        <select className="toolbar-select" aria-label="Kategoriye göre filtrele" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
          <option value="Tümü">Tüm kategoriler</option>
          {PURCHASE_MATERIAL_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
      </div>
      <div className="table-wrap">
        <table className="data-table purchase-table">
          <thead><tr><th>Sıra</th><th>Malzeme kodu</th><th>Malzeme açıklaması</th><th>Kategori</th><th>Birim</th><th>Birim fiyat</th><th>Fiyatı giren</th><th>Son fiyat tarihi</th><th><span className="sr-only">İşlem</span></th></tr></thead>
          <tbody>
            {filteredMaterials.map((material) => <tr key={material.id}>
              <td>{material.displayOrder}</td>
              <td><span className="purchase-code">{material.code}</span></td>
              <td className="purchase-description"><Package size={15}/><span>{material.description}</span></td>
              <td>{material.category}</td>
              <td>{material.unit}</td>
              <td className="purchase-price">{money.format(material.unitPrice)}</td>
              <td>{material.priceEnteredByName || "—"}</td>
              <td>{dateLabel(material.updatedAt)}</td>
              <td><button className="button button-small" onClick={() => openEdit(material)}><Pencil size={13}/>Fiyatı güncelle</button></td>
            </tr>)}
          </tbody>
        </table>
        {loading ? <div className="compact-empty">Malzeme fiyatları yükleniyor…</div> : !materials.length ? <div className="empty-state"><div className="empty-icon"><Package size={25}/></div><h3>Henüz malzeme yok</h3><p>Güncel fiyat listesini oluşturmak için yeni malzeme ekleyin.</p><button className="button button-primary" onClick={openNew}><Plus size={14}/>Yeni malzeme</button></div> : !filteredMaterials.length && <div className="compact-empty">Aramanızla eşleşen malzeme bulunamadı.</div>}
      </div>
    </section>

    {modalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}>
      <section className="modal purchase-modal" role="dialog" aria-modal="true" aria-labelledby="purchase-modal-title">
        <div className="modal-header"><div><h2 className="modal-title" id="purchase-modal-title">{editing ? "Malzeme fiyatını güncelle" : "Yeni malzeme ekle"}</h2><p className="modal-subtitle">Malzeme bilgilerini ve güncel birim fiyatını girin.</p></div><button className="modal-close" aria-label="Pencereyi kapat" disabled={saving} onClick={() => setModalOpen(false)}><X size={16}/></button></div>
        <form onSubmit={(event) => void saveMaterial(event)}>
          <div className="modal-body"><div className="form-grid">
            <div className="field full"><label htmlFor="purchase-description">Malzeme açıklaması <span>*</span></label><input id="purchase-description" name="description" required minLength={2} maxLength={500} defaultValue={editing?.description || ""} placeholder="Örn. Galvanizli sac 1,5 mm"/></div>
            <div className="field"><label htmlFor="purchase-category">Kategori <span>*</span></label><select id="purchase-category" name="category" required defaultValue={editing?.category || "Diğer"}>{PURCHASE_MATERIAL_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select></div>
            <div className="field"><label htmlFor="purchase-unit">Birim <span>*</span></label><input id="purchase-unit" name="unit" required maxLength={40} defaultValue={editing?.unit || ""} placeholder="Kg, metre, adet…"/></div>
            <div className="field"><label htmlFor="purchase-price">Birim fiyat (₺) <span>*</span></label><input id="purchase-price" name="unitPrice" type="number" inputMode="decimal" min="0.01" step="0.01" required defaultValue={editing?.unitPrice ?? ""} placeholder="0,00"/></div>
          </div>{error && <div className="notice-error purchase-modal-error" role="alert">{error}</div>}<div className="modal-footer"><button type="button" className="button" disabled={saving} onClick={() => setModalOpen(false)}>Vazgeç</button><button className="button button-primary" disabled={saving}>{saving ? "Kaydediliyor…" : editing ? "Fiyatı güncelle" : "Malzemeyi kaydet"}</button></div></div>
        </form>
      </section>
    </div>}
  </AppShell>;
}

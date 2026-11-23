"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";

export default function SetupPage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (values.password !== values.confirm) { setError("Parolalar birbiriyle eşleşmiyor."); setBusy(false); return; }
    const response = await fetch("/api/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
    const result = await response.json();
    if (!response.ok) { setError(result.message || "Kurulum tamamlanamadı."); setBusy(false); return; }
    window.location.href = "/";
  }
  return <main className="auth-page"><div className="auth-card"><div className="auth-brand"><Image src="/e-erp-logo.png" alt="e-erp" width={2616} height={951} priority/><div><b>e-erp</b><small>Müşteri ilişkileri yönetimi</small></div></div><div className="eyebrow">İlk kurulum</div><h1>Şirketinizi tanıyalım</h1><p>Bu hesap firma yöneticisi olacak. Daha sonra ekibinizi ve müşterilerinizi sisteme ekleyebilirsiniz.</p><form onSubmit={submit} className="auth-form"><label>Firma adı<input name="company" required minLength={2} placeholder="Ör. Prefabrik Ltd. Şti." /></label><label>Yönetici adı<input name="name" required minLength={2} placeholder="Adınız Soyadınız" /></label><label>E-posta<input name="email" type="email" required placeholder="ornek@firma.com" /></label><label>Parola<input name="password" type="password" required minLength={12} placeholder="En az 12 karakter" /></label><label>Parola tekrarı<input name="confirm" type="password" required minLength={12} placeholder="Parolanızı tekrar girin" /></label>{error && <div className="form-error">{error}</div>}<button className="button button-primary auth-submit" disabled={busy}>{busy ? "Kurulum yapılıyor…" : "Kurulumu tamamla"}</button></form><div className="auth-note">Şirket verileri birbirinden ayrı ve erişim kontrollü saklanır.</div></div></main>;
}

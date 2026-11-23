"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";

export default function SuperAdminLoginPage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const values = Object.fromEntries(new FormData(event.currentTarget).entries());
      const response = await fetch("/api/super-admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values), cache: "no-store" });
      const result = await response.json();
      if (!response.ok) { setError(result.message || "Giriş yapılamadı."); setBusy(false); return; }
      window.location.replace("/super-admin");
    } catch { setError("Bağlantı kurulamadı. Tekrar deneyin."); setBusy(false); }
  }
  return <main className="auth-page"><div className="auth-card super-login-card"><div className="auth-brand"><Image src="/e-erp-logo.png" alt="e-erp" width={2616} height={951} priority/><div><b>e-erp</b><small>Platform yönetimi</small></div></div><div className="eyebrow">Super Admin</div><h1>Platform hesabınıza giriş yapın</h1><p>Firmaları ve platform erişimlerini buradan yönetin.</p><form onSubmit={submit} className="auth-form"><label>E-posta<input name="email" type="email" required autoComplete="username" placeholder="admin@firma.com" /></label><label>Parola<input name="password" type="password" required autoComplete="current-password" placeholder="Super Admin parolanız" /></label>{error && <div className="form-error">{error}</div>}<button className="button button-primary auth-submit" disabled={busy}>{busy ? "Giriş yapılıyor…" : "Giriş yap"}</button></form><div className="auth-note">Bu sayfaya yalnızca ayrı olarak oluşturulmuş Super Admin hesapları giriş yapabilir.</div></div></main>;
}

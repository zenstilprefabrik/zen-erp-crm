"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";

export default function LoginPage() {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code === "invalid") setError("E-posta veya parola hatalı.");
    else if (code === "server") setError("Giriş sırasında sunucu hatası oluştu. Lütfen tekrar deneyin.");
    else if (code === "request") setError("İstek doğrulanamadı. Sayfayı yenileyip tekrar deneyin.");
    else if (code === "limit") setError("Çok fazla giriş denemesi yapıldı. 15 dakika sonra tekrar deneyin.");
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values), cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message || "Sunucu giriş isteğini tamamlayamadı.");

      const sessionResponse = await fetch("/api/auth/me", { cache: "no-store" });
      const sessionResult = await sessionResponse.json().catch(() => null);
      if (!sessionResponse.ok || !sessionResult?.user) {
        throw new Error("Giriş yanıtı alındı ancak oturum doğrulanamadı. Sayfayı HTTPS adresinden açıp tekrar deneyin.");
      }
      window.location.assign("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Giriş sırasında bağlantı hatası oluştu.");
      setBusy(false);
    }
  }
  return <main className="auth-page"><div className="auth-card"><div className="auth-brand"><Image src="/e-erp-logo.png" alt="e-erp" width={2616} height={951} priority/><div><b>e-erp</b><small>Müşteri ilişkileri yönetimi</small></div></div><div className="eyebrow">Hoş geldiniz</div><h1>Hesabınıza giriş yapın</h1><p>Müşteri ilişkilerinizi tek merkezden takip edin.</p><form method="post" action="/api/auth/login" onSubmit={submit} className="auth-form"><label>E-posta<input name="email" type="email" required autoComplete="username" placeholder="ornek@firma.com" /></label><label>Parola<input name="password" type="password" required autoComplete="current-password" placeholder="Parolanız" /></label>{error && <div className="form-error">{error}</div>}<button className="button button-primary auth-submit" disabled={busy}>{busy ? "Giriş yapılıyor…" : "Giriş yap"}</button></form><div className="auth-note">Parolanızı mı unuttunuz? Firma yöneticinizle iletişime geçin.</div><Link className="super-login-link" href="/super-admin/login">Super Admin girişi</Link></div></main>;
}

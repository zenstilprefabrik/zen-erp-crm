"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";

type Diagnostics = {
  cookiePresent: boolean;
  secretConfigured: boolean;
  signatureValid: boolean | null;
  databaseReadable: boolean | null;
  userFound: boolean | null;
  accountActive: boolean | null;
  tenantActive: boolean | null;
  databaseErrorCode: string | null;
  databaseErrorType: string | null;
  requestHttps: boolean;
  secureCookieExpected: boolean;
  message: string;
};

const checked = (value: boolean | null, yes: string, no: string) => value === null ? "Kontrol edilmedi" : value ? yes : no;

export default function LoginPage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null);
  const [diagnosticBusy, setDiagnosticBusy] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    const message = code === "invalid" ? "E-posta veya parola hatalı." : code === "server" ? "Giriş sırasında sunucu hatası oluştu. Lütfen tekrar deneyin." : code === "request" ? "İstek doğrulanamadı. Sayfayı yenileyip tekrar deneyin." : code === "limit" ? "Çok fazla giriş denemesi yapıldı. 15 dakika sonra tekrar deneyin." : "";
    const timer = window.setTimeout(() => { if (message) setError(message); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function inspectSession() {
    setDiagnosticBusy(true);
    try {
      const response = await fetch("/api/auth/diagnostics", { cache: "no-store" });
      const result = await response.json();
      setDiagnostics(result as Diagnostics);
    } catch {
      setError("Teşhis bilgisi alınamadı. Uygulama sunucusuna erişilemiyor.");
    } finally {
      setDiagnosticBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setDiagnostics(null); setBusy(true);
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values), cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message || "Sunucu giriş isteğini tamamlayamadı.");

      const sessionResponse = await fetch("/api/auth/me", { cache: "no-store" });
      const sessionResult = await sessionResponse.json().catch(() => null);
      if (!sessionResponse.ok || !sessionResult?.user) {
        await inspectSession();
        throw new Error("Giriş yanıtı alındı ancak oturum doğrulanamadı. Aşağıdaki teşhis sonucunu paylaşın.");
      }
      window.location.assign("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Giriş sırasında bağlantı hatası oluştu.");
      setBusy(false);
    }
  }

  return <main className="auth-page"><div className="auth-card">
    <div className="auth-brand"><Image src="/e-erp-logo.png" alt="e-erp" width={2616} height={951} priority/><div><b>e-erp</b><small>Müşteri ilişkileri yönetimi</small></div></div>
    <div className="eyebrow">Hoş geldiniz</div><h1>Hesabınıza giriş yapın</h1><p>Müşteri ilişkilerinizi tek merkezden takip edin.</p>
    <form method="post" action="/api/auth/login" onSubmit={submit} className="auth-form">
      <label>E-posta<input name="email" type="email" required autoComplete="username" placeholder="ornek@firma.com" /></label>
      <label>Parola<input name="password" type="password" required autoComplete="current-password" placeholder="Parolanız" /></label>
      <label className="remember-me"><input name="rememberMe" type="checkbox" /> Beni hatırla <span>Bu cihazda 30 gün oturum açık kalır.</span></label>
      {error && <div className="form-error">{error}</div>}
      <button className="button button-primary auth-submit" disabled={busy}>{busy ? "Giriş yapılıyor…" : "Giriş yap"}</button>
    </form>
    <a className="login-diagnostics-button" href="/api/auth/diagnostics" target="_blank" rel="noreferrer">Giriş sorununu teşhis et</a>
    {diagnostics && <section className="login-diagnostics" aria-live="polite">
      <h2>Giriş bağlantısı kontrolü</h2>
      <ul>
        <li><span>Oturum çerezi</span><b>{checked(diagnostics.cookiePresent, "Sunucuya ulaştı", "Sunucuya ulaşmadı")}</b></li>
        <li><span>SESSION_SECRET</span><b>{checked(diagnostics.secretConfigured, "Hazır", "Eksik veya kısa")}</b></li>
        <li><span>Oturum imzası</span><b>{checked(diagnostics.signatureValid, "Geçerli", "Geçersiz")}</b></li>
        <li><span>Veritabanı</span><b>{checked(diagnostics.databaseReadable, "Okunabiliyor", "Okunamıyor")}{diagnostics.databaseErrorCode ? ` · ${diagnostics.databaseErrorCode}` : ""}{diagnostics.databaseErrorType ? ` · ${diagnostics.databaseErrorType}` : ""}</b></li>
        <li><span>Kullanıcı hesabı</span><b>{checked(diagnostics.userFound, "Bulundu", "Bulunamadı")}</b></li>
        <li><span>Hesap / firma durumu</span><b>{checked(diagnostics.accountActive, "Kullanıcı aktif", "Kullanıcı pasif")} · {checked(diagnostics.tenantActive, "Firma aktif", "Firma pasif")}</b></li>
        <li><span>Bağlantı güvenliği</span><b>{diagnostics.requestHttps ? "HTTPS" : "HTTP"} · {diagnostics.secureCookieExpected ? "Güvenli çerez zorunlu" : "Güvenli çerez zorunlu değil"}</b></li>
      </ul>
      <p>{diagnostics.message}</p>
    </section>}
    <div className="auth-note">Parolanızı mı unuttunuz? Firma yöneticinizle iletişime geçin.</div>
    <Link className="super-login-link" href="/super-admin/login">Super Admin girişi</Link>
  </div></main>;
}

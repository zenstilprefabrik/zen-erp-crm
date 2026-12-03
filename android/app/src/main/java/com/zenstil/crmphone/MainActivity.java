package com.zenstil.crmphone;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SecureStore store;
    private LinearLayout content;
    private boolean showAddForm;
    private String banner = "";

    @Override protected void onCreate(Bundle saved) { super.onCreate(saved); store = new SecureStore(this); render(); }
    @Override protected void onResume() { super.onResume(); if (store != null) { repostNotifications(); render(); } }

    private void render() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(0xFFF5F7F8);
        LinearLayout header = new LinearLayout(this); header.setOrientation(LinearLayout.VERTICAL); header.setPadding(dp(22), dp(30), dp(22), dp(16)); root.addView(header);
        label(header, "e-erp · TELEFON CRM", 12, 0xFF49655A, true, 0, 6);
        label(header, "Arama sonrası not", 25, 0xFF18241F, true, 0, 6);
        label(header, "Telefonunuzun mevcut arama uygulaması aynen kalır. Bu uygulama yalnızca gelen arama bittikten sonra bildirim gösterir.", 14, 0xFF68756F, false, 0, 0);
        ScrollView scroll = new ScrollView(this); root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        content = new LinearLayout(this); content.setOrientation(LinearLayout.VERTICAL); content.setPadding(dp(18), 0, dp(18), dp(28)); scroll.addView(content);

        permissionsCard();
        activeCompanyCard();
        savedCompaniesCard();
        if (showAddForm) addCompanyForm();
        if (!banner.isEmpty()) label(content, banner, 14, 0xFF286A43, true, dp(8), dp(8));
        setContentView(root);
    }

    private void permissionsCard() {
        LinearLayout card = card(); label(card, "Arama izni", 18, 0xFF202B26, true, 0, 7);
        boolean phone = granted(Manifest.permission.READ_PHONE_STATE);
        boolean log = granted(Manifest.permission.READ_CALL_LOG);
        boolean notifications = Build.VERSION.SDK_INT < 33 || granted(Manifest.permission.POST_NOTIFICATIONS);
        label(card, (phone ? "✓" : "○") + "  Arama durumunu algıla\n" + (log ? "✓" : "○") + "  Arayan numarayı oku\n" + (notifications ? "✓" : "○") + "  Arama bitince bildirim göster", 14, 0xFF58665F, false, 0, 9);
        if (!phone || !log || !notifications) {
            Button allow = primary("Telefon izinlerini ayarla"); allow.setOnClickListener(v -> requestCallPermissions()); card.addView(allow);
            label(card, "Not: Android, arama kaydı iznini yalnızca izinli kurulum kaynakları üzerinden açabilir. Şirket dağıtımında bu izin için kurumsal CRM onayı gerekebilir.", 12, 0xFF7B6950, false, 0, 8);
        } else label(card, "Hazır · Rehber, arama ekranı ve arama geçmişi bu uygulamada bulunmaz.", 13, 0xFF286A43, false, 0, 0);
    }

    private void activeCompanyCard() {
        JSONObject active = store.activeProfile();
        LinearLayout card = card(); label(card, "Etkin firma sunucusu", 18, 0xFF202B26, true, 0, 7);
        if (active == null) {
            label(card, "Arama notlarının hangi firmanın CRM'ine kaydedileceğini seçin.", 14, 0xFF68756F, false, 0, 9);
            Button add = primary("Firma sunucusu ekle"); add.setOnClickListener(v -> { showAddForm = true; banner = ""; render(); }); card.addView(add);
            return;
        }
        label(card, active.optString("tenantName", active.optString("tenantSlug")), 18, 0xFF286A43, true, 0, 3);
        label(card, active.optString("server") + "\n" + active.optString("email"), 13, 0xFF68756F, false, 0, 10);
        Button change = secondary("Firma sunucularını yönet"); change.setOnClickListener(v -> { showAddForm = true; render(); }); card.addView(change);
    }

    private void savedCompaniesCard() {
        JSONArray profiles = store.profiles();
        if (profiles.length() == 0) return;
        LinearLayout card = card(); label(card, "Kayıtlı firma bağlantıları", 18, 0xFF202B26, true, 0, 6);
        String activeId = store.activeProfile() == null ? "" : store.activeProfile().optString("id");
        for (int i = 0; i < profiles.length(); i++) {
            JSONObject p = profiles.optJSONObject(i); if (p == null) continue;
            LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(0, dp(7), 0, dp(7)); card.addView(row);
            LinearLayout details = new LinearLayout(this); details.setOrientation(LinearLayout.VERTICAL); row.addView(details, new LinearLayout.LayoutParams(0, -2, 1));
            label(details, p.optString("tenantName", p.optString("tenantSlug")) + (p.optString("id").equals(activeId) ? "  · Etkin" : ""), 15, 0xFF202B26, true, 0, 2);
            label(details, p.optString("email") + " · " + p.optString("server"), 12, 0xFF68756F, false, 0, 0);
            if (!p.optString("id").equals(activeId)) {
                Button select = secondary("Bağlan"); select.setOnClickListener(v -> { store.selectProfile(p.optString("id")); banner = "Etkin CRM: " + p.optString("tenantName"); render(); }); row.addView(select, new LinearLayout.LayoutParams(-2, dp(42)));
            }
            Button remove = secondary("Kaldır"); remove.setOnClickListener(v -> confirmRemove(p)); row.addView(remove, new LinearLayout.LayoutParams(-2, dp(42)));
        }
        Button add = primary("Başka firma ekle"); add.setOnClickListener(v -> { showAddForm = true; render(); }); card.addView(add);
    }

    private void addCompanyForm() {
        LinearLayout card = card(); label(card, "Firma sunucusu ekle", 18, 0xFF202B26, true, 0, 7);
        label(card, "Her firma için ayrı CRM adresi, firma kısa kodu ve kullanıcı hesabı kullanılır. Parolanız kaydedilmez.", 13, 0xFF68756F, false, 0, 8);
        EditText server = field(card, "CRM adresi (örn. https://crm.firma.com)");
        EditText slug = field(card, "Firma kısa kodu");
        EditText email = field(card, "Kullanıcı e-posta adresi"); email.setInputType(33);
        EditText password = field(card, "Parola"); password.setInputType(129);
        Button connect = primary("Sunucuyu doğrula ve bağlan");
        connect.setOnClickListener(v -> connect(server.getText().toString(), slug.getText().toString(), email.getText().toString(), password.getText().toString(), connect)); card.addView(connect);
        Button cancel = secondary("Kapat"); cancel.setOnClickListener(v -> { showAddForm = false; render(); }); card.addView(cancel);
    }

    private void connect(String rawServer, String rawSlug, String rawEmail, String rawPassword, Button button) {
        final String server, slug;
        try { server = MobileApi.normalizeBaseUrl(rawServer); slug = rawSlug.trim().toLowerCase(); if (slug.length() < 2 || rawEmail.trim().isEmpty() || rawPassword.isEmpty()) throw new IllegalArgumentException("Firma kodu, e-posta ve parolayı doldurun."); }
        catch (Exception error) { toast(error.getMessage()); return; }
        button.setEnabled(false); button.setText("Sunucu doğrulanıyor…");
        worker.execute(() -> {
            try {
                JSONObject tenantResponse = MobileApi.findTenant(server, slug);
                JSONObject tenant = tenantResponse.getJSONObject("tenant");
                JSONObject login = MobileApi.login(server, tenant.getString("slug"), rawEmail, rawPassword);
                JSONObject profile = new JSONObject().put("id", SecureStore.newId()).put("server", server).put("tenantSlug", tenant.getString("slug"))
                        .put("tenantName", tenant.getString("name")).put("email", rawEmail.trim()).put("token", login.getString("accessToken"));
                store.saveProfile(profile, true);
                runOnUiThread(() -> { showAddForm = false; banner = tenant.optString("name") + " CRM sunucusuna bağlandı."; render(); });
            } catch (MobileApi.ApiException error) {
                runOnUiThread(() -> { button.setEnabled(true); button.setText("Sunucuyu doğrula ve bağlan"); toast(error.getMessage()); });
            } catch (Exception error) {
                runOnUiThread(() -> { button.setEnabled(true); button.setText("Sunucuyu doğrula ve bağlan"); toast("Bağlantı kurulamadı. CRM adresini, firma kodunu ve ağ erişimini kontrol edin."); });
            }
        });
    }

    private void requestCallPermissions() {
        String[] requested = Build.VERSION.SDK_INT >= 33
                ? new String[]{Manifest.permission.READ_PHONE_STATE, Manifest.permission.READ_CALL_LOG, Manifest.permission.POST_NOTIFICATIONS}
                : new String[]{Manifest.permission.READ_PHONE_STATE, Manifest.permission.READ_CALL_LOG};
        requestPermissions(requested, 7401);
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(requestCode, permissions, grants);
        if (requestCode == 7401) { render(); if (!granted(Manifest.permission.READ_CALL_LOG)) toast("Android arama kaydı iznini vermedi. Kurumsal uygulama dağıtım kanalını kontrol edin."); }
    }

    private void repostNotifications() {
        JSONArray calls = store.pendingCalls();
        for (int i = 0; i < calls.length(); i++) { JSONObject call = calls.optJSONObject(i); if (call != null) IntakeNotification.post(this, call); }
    }

    private void confirmRemove(JSONObject profile) {
        new AlertDialog.Builder(this).setTitle("Firma bağlantısını kaldır")
                .setMessage(profile.optString("tenantName") + " bağlantısı ve bu firmaya ait kaydedilmemiş arama bildirimleri kaldırılacak.")
                .setNegativeButton("Vazgeç", null).setPositiveButton("Kaldır", (dialog, which) -> {
                    try {
                        String profileId = profile.optString("id");
                        JSONArray calls = store.pendingCalls();
                        for (int i = 0; i < calls.length(); i++) { JSONObject call = calls.optJSONObject(i); if (call != null && profileId.equals(call.optString("profileId"))) IntakeNotification.cancel(this, call.optString("id")); }
                        store.deleteProfile(profileId); banner = "Firma bağlantısı kaldırıldı."; render();
                    }
                    catch (Exception e) { toast("Firma bağlantısı kaldırılamadı."); }
                }).show();
    }

    private LinearLayout card() { LinearLayout v = new LinearLayout(this); v.setOrientation(LinearLayout.VERTICAL); v.setBackgroundColor(Color.WHITE); v.setPadding(dp(16), dp(14), dp(16), dp(14)); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2); lp.bottomMargin = dp(12); content.addView(v, lp); return v; }
    private EditText field(LinearLayout parent, String hint) { EditText e = new EditText(this); e.setSingleLine(true); e.setTextSize(15); e.setHint(hint); e.setPadding(dp(12), dp(8), dp(12), dp(8)); e.setBackgroundColor(0xFFF3F5F4); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, dp(52)); lp.topMargin = dp(7); parent.addView(e, lp); return e; }
    private void label(LinearLayout parent, String value, int size, int color, boolean bold, int top, int bottom) { TextView v = new TextView(this); v.setText(value); v.setTextSize(size); v.setTextColor(color); if (bold) v.setTypeface(null, Typeface.BOLD); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2); lp.topMargin = top; lp.bottomMargin = bottom; parent.addView(v, lp); }
    private Button primary(String title) { Button b = button(title, 0xFF176B4D, Color.WHITE); return b; }
    private Button secondary(String title) { Button b = button(title, 0xFFEAF1ED, 0xFF285A45); return b; }
    private Button button(String title, int bg, int fg) { Button b = new Button(this); b.setText(title); b.setAllCaps(false); b.setTextSize(14); b.setTypeface(null, Typeface.BOLD); b.setTextColor(fg); b.setBackgroundColor(bg); b.setMinHeight(dp(46)); return b; }
    private boolean granted(String permission) { return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED; }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private void toast(String message) { Toast.makeText(this, message == null ? "İşlem başarısız." : message, Toast.LENGTH_LONG).show(); }
}

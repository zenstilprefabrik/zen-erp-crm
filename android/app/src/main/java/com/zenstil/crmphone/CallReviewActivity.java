package com.zenstil.crmphone;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class CallReviewActivity extends Activity {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SecureStore store;
    private JSONObject call;
    private JSONObject profile;
    private JSONObject customer;
    private LinearLayout content;
    private EditText phone, firstName, lastName, company, notes;
    private Button saveButton;
    private String status = "Arama bilgileri alınıyor…";
    private boolean lookupFinished;

    @Override protected void onCreate(Bundle saved) { super.onCreate(saved); store = new SecureStore(this); loadCall(); render(); lookupCustomer(); }

    private void loadCall() {
        String id = getIntent().getStringExtra(IntakeNotification.EXTRA_CALL_ID);
        call = id == null ? null : store.pendingCall(id);
        if (call == null) { finish(); return; }
        profile = store.profile(call.optString("profileId"));
        if (profile == null) profile = store.activeProfile();
        if (profile == null || profile.optString("token").isEmpty()) status = "Bir firma sunucusuna bağlanın. Görüşme bilgisi bu telefonda bekliyor.";
    }

    private void lookupCustomer() {
        if (profile == null || profile.optString("token").isEmpty() || call == null || call.optString("phone").isEmpty()) { lookupFinished = true; render(); return; }
        worker.execute(() -> {
            try {
                JSONObject result = MobileApi.lookup(profile, call.getString("phone"));
                customer = result.optBoolean("found") ? result.optJSONObject("customer") : null;
                status = customer == null ? "CRM'de kayıt bulunmadı. Yeni müşteri bilgilerini girin." : "Numara CRM'de kayıtlı. Mevcut müşteriye görüşme notu eklenecek.";
            } catch (MobileApi.ApiException e) {
                status = e.status == 401 ? "CRM bağlantısının süresi dolmuş. Firma sunucusuna yeniden bağlanın." : e.getMessage();
            } catch (Exception e) { status = "CRM'de numara aranamadı. İnternet ve firma bağlantısını kontrol edin."; }
            lookupFinished = true;
            runOnUiThread(this::render);
        });
    }

    private void render() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(0xFFF5F7F8);
        ScrollView scroll = new ScrollView(this); root.addView(scroll);
        content = new LinearLayout(this); content.setOrientation(LinearLayout.VERTICAL); content.setPadding(dp(20), dp(24), dp(20), dp(28)); scroll.addView(content);
        label(content, "GELEN ARAMA", 12, 0xFF49655A, true, 0, 5);
        label(content, "Arayan müşteri mi?", 24, 0xFF18241F, true, 0, 8);
        label(content, profile == null ? "Firma bağlantısı seçilmedi" : profile.optString("tenantName"), 14, 0xFF68756F, false, 0, 14);
        panelTitle("Arama bilgisi");
        label(content, call.optBoolean("answered") ? "Yanıtlandı · " + call.optInt("durationSeconds") + " sn" : "Yanıtsız arama", 15, 0xFF34463D, true, 0, 3);
        label(content, call.optString("phone").isEmpty() ? "Numara gizli veya telefon tarafından iletilmedi." : call.optString("phone"), 14, 0xFF68756F, false, 0, 12);
        if (!status.isEmpty()) label(content, status, 14, 0xFF51645A, false, 0, 10);

        if (profile == null || profile.optString("token").isEmpty()) {
            Button connect = primary("Firma sunucusu ayarlarını aç"); connect.setOnClickListener(v -> startActivity(new Intent(this, MainActivity.class))); content.addView(connect, fullWidth());
        } else if (customer != null) {
            panelTitle("CRM'deki müşteri");
            label(content, customer.optString("name"), 18, 0xFF202B26, true, 0, 2);
            if (!customer.optString("contactName").isEmpty()) label(content, customer.optString("contactName"), 14, 0xFF68756F, false, 0, 2);
            if (!customer.optString("ownerName").isEmpty()) label(content, "Sorumlu: " + customer.optString("ownerName"), 13, 0xFF68756F, false, 0, 8);
        } else if (profile != null && !profile.optString("token").isEmpty()) {
            panelTitle("Yeni müşteri bilgileri");
            phone = field("Telefon numarası"); phone.setInputType(InputType.TYPE_CLASS_PHONE); phone.setText(call.optString("phone"));
            firstName = field("Ad"); lastName = field("Soyad"); company = field("Firma adı (varsa)");
        }
        panelTitle(customer == null ? "Görüşme / geri dönüş notu" : "Görüşme notu");
        notes = field("Müşteriyle ilgili notunuzu yazın"); notes.setSingleLine(false); notes.setMinLines(4); notes.setGravity(Gravity.TOP | Gravity.START);
        if (customer == null && !call.optBoolean("answered")) notes.setText("Arama yanıtsız kaldı. Geri dönüş bekleniyor.");
        saveButton = primary(customer == null ? "Yeni müşteriyi ve notu kaydet" : "Görüşme notunu CRM'e kaydet");
        saveButton.setEnabled(profile != null && !profile.optString("token").isEmpty() && lookupFinished); saveButton.setOnClickListener(v -> submit()); content.addView(saveButton, fullWidth());
        Button decline = secondary("Arayan müşteri değil"); decline.setOnClickListener(v -> notCustomer()); content.addView(decline, fullWidth());
        setContentView(root);
    }

    private void submit() {
        if (profile == null || call == null) return;
        String phoneValue = customer == null && phone != null ? phone.getText().toString().trim() : call.optString("phone");
        if (phoneValue.replaceAll("\\D", "").length() < 7) { toast("Telefon numarasını girin veya düzeltin."); return; }
        String first = firstName == null ? "" : firstName.getText().toString().trim();
        String last = lastName == null ? "" : lastName.getText().toString().trim();
        String firm = company == null ? "" : company.getText().toString().trim();
        String note = notes == null ? "" : notes.getText().toString().trim();
        if (customer == null && (first.isEmpty() || last.isEmpty())) { toast("Ad ve soyadı girin."); return; }
        if (note.length() < 2) { toast("Görüşme notunu girin."); return; }
        saveButton.setEnabled(false); saveButton.setText("CRM'e kaydediliyor…");
        try { call.put("phone", phoneValue); } catch (Exception ignored) { }
        worker.execute(() -> {
            try {
                MobileApi.saveIntake(profile, call, customer, first, last, firm, note);
                store.removePendingCall(call.optString("id")); IntakeNotification.cancel(this, call.optString("id"));
                runOnUiThread(() -> { toast("Müşteri ve arama notu CRM'e kaydedildi."); finish(); });
            } catch (MobileApi.ApiException e) {
                runOnUiThread(() -> { saveButton.setEnabled(true); saveButton.setText(customer == null ? "Yeni müşteriyi ve notu kaydet" : "Görüşme notunu CRM'e kaydet"); toast(e.getMessage()); });
            } catch (Exception e) {
                runOnUiThread(() -> { saveButton.setEnabled(true); saveButton.setText(customer == null ? "Yeni müşteriyi ve notu kaydet" : "Görüşme notunu CRM'e kaydet"); toast("CRM'e kaydedilemedi. İnternet bağlantısını kontrol edip yeniden deneyin."); });
            }
        });
    }

    private void notCustomer() {
        if (call != null) { store.removePendingCall(call.optString("id")); IntakeNotification.cancel(this, call.optString("id")); }
        finish();
    }

    private void panelTitle(String value) { label(content, value, 16, 0xFF202B26, true, dp(10), dp(2)); }
    private EditText field(String hint) { EditText e = new EditText(this); e.setHint(hint); e.setTextSize(15); e.setPadding(dp(12), dp(8), dp(12), dp(8)); e.setBackgroundColor(Color.WHITE); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, dp(50)); lp.topMargin = dp(6); content.addView(e, lp); return e; }
    private void label(LinearLayout parent, String text, int size, int color, boolean bold, int top, int bottom) { TextView v = new TextView(this); v.setText(text); v.setTextSize(size); v.setTextColor(color); if (bold) v.setTypeface(null, Typeface.BOLD); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2); lp.topMargin = top; lp.bottomMargin = bottom; parent.addView(v, lp); }
    private Button primary(String title) { return button(title, 0xFF176B4D, Color.WHITE); }
    private Button secondary(String title) { return button(title, 0xFFEAF1ED, 0xFF285A45); }
    private Button button(String title, int bg, int fg) { Button b = new Button(this); b.setText(title); b.setAllCaps(false); b.setTypeface(null, Typeface.BOLD); b.setTextSize(14); b.setTextColor(fg); b.setBackgroundColor(bg); return b; }
    private LinearLayout.LayoutParams fullWidth() { LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, dp(48)); lp.topMargin = dp(8); return lp; }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_LONG).show(); }
}

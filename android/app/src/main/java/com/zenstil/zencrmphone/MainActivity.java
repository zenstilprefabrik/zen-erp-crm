package com.zenstil.zencrmphone;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.role.RoleManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.telecom.TelecomManager;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.text.DateFormat;
import java.util.Date;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SecurePrefs securePrefs;
    private LocalCallStore localStore;
    private MobileApi api;
    private LinearLayout content;
    private EditText urlField, emailField, passwordField, dialField;
    private TextView accountStatus;
    private String pendingCallId;
    private String pendingDialNumber;
    private boolean reviewOpen;
    private int roleRequestCode = 4101;
    private int permissionRequestCode = 4102;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        securePrefs = new SecurePrefs(this); localStore = new LocalCallStore(this); api = new MobileApi(this);
        showHome(); handleIntent(getIntent());
    }

    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); setIntent(intent); handleIntent(intent); }

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        if (Intent.ACTION_DIAL.equals(intent.getAction())) {
            Uri uri = intent.getData(); if (uri != null && dialField != null) dialField.setText(uri.getSchemeSpecificPart()); return;
        }
        String callId = intent.getStringExtra("reviewCallId");
        if (callId != null && !callId.trim().isEmpty()) { pendingCallId = callId; reviewCall(callId); }
    }

    private void showHome() {
        ScrollView scroll = new ScrollView(this); scroll.setFillViewport(true);
        content = new LinearLayout(this); content.setOrientation(LinearLayout.VERTICAL); content.setPadding(dp(20), dp(18), dp(20), dp(32)); content.setBackgroundColor(0xFFF7F8F5);
        scroll.addView(content); setContentView(scroll);
        text(content, "ZEN ERP  ·  TELEFON", 13, 0xFF1E6652, true, 0, 4);
        text(content, "Aramalar", 30, 0xFF18211D, true, 0, 0);
        text(content, "Arama notları CRM’e yalnızca siz kaydetmeyi seçtiğinizde aktarılır. Ses kaydı yapılmaz.", 15, 0xFF63716A, false, 0, 18);
        addRoleSetup();
        addConnectionForm();
        addDialpad();
        addCallLists();
        if (pendingCallId != null) text(content, "İncelenecek arama hazır. CRM bağlantısı kurunca kontrol edebilirsiniz.", 14, 0xFF8B5D15, false, 0, 10);
    }

    private void addRoleSetup() {
        LinearLayout card = card(content); text(card, "Telefon izinleri", 19, 0xFF18211D, true, 0, 6);
        boolean hasRole = isDefaultDialer();
        boolean canRead = checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED;
        text(card, "Varsayılan telefon uygulaması: " + (hasRole ? "Açık" : "Gerekli") + "\nÇağrı geçmişi izni: " + (canRead ? "Açık" : "Gerekli"), 14, 0xFF63716A, false, 0, 6);
        text(card, "Varsayılan telefon uygulaması olmak, arama ekranını Zen ERP Telefon’a geçirir. Android bunu çağrı geçmişi izni için şart koşabilir.", 13, 0xFF63716A, false, 0, 8);
        Button role = button(hasRole ? "Telefon izinlerini kontrol et" : "Varsayılan telefon uygulaması yap");
        role.setOnClickListener(v -> requestDialerRole()); card.addView(role);
    }

    private boolean isDefaultDialer() {
        if (Build.VERSION.SDK_INT < 29) return false;
        RoleManager roles = getSystemService(RoleManager.class);
        return roles != null && roles.isRoleAvailable(RoleManager.ROLE_DIALER) && roles.isRoleHeld(RoleManager.ROLE_DIALER);
    }

    private void requestDialerRole() {
        if (Build.VERSION.SDK_INT >= 29) {
            RoleManager roles = getSystemService(RoleManager.class);
            if (roles != null && roles.isRoleAvailable(RoleManager.ROLE_DIALER) && !roles.isRoleHeld(RoleManager.ROLE_DIALER)) {
                startActivityForResult(roles.createRequestRoleIntent(RoleManager.ROLE_DIALER), roleRequestCode); return;
            }
        }
        requestCallLogPermission();
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == roleRequestCode) { requestCallLogPermission(); showHome(); }
    }

    private void requestCallLogPermission() {
        if (!isDefaultDialer()) { Toast.makeText(this, "Önce Zen ERP Telefon’u varsayılan telefon uygulaması seçin.", Toast.LENGTH_LONG).show(); return; }
        if (checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.READ_CALL_LOG}, permissionRequestCode);
        else requestNotificationPermission();
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, permissionRequestCode);
        else showHome();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results); showHome();
        if (requestCode == permissionRequestCode && pendingDialNumber != null) {
            String number = pendingDialNumber; pendingDialNumber = null;
            if (checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED) placeCall(number);
            else Toast.makeText(this, "Arama başlatmak için telefon izni gerekiyor.", Toast.LENGTH_LONG).show();
            return;
        }
        if (requestCode == permissionRequestCode && checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED) {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, permissionRequestCode);
            if (pendingCallId != null) reviewCall(pendingCallId);
        }
    }

    private void addConnectionForm() {
        LinearLayout card = card(content); text(card, "CRM bağlantısı", 19, 0xFF18211D, true, 0, 8);
        urlField = input("CRM adresi (https://crm.sirketiniz.com)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI); urlField.setText(securePrefs.getUrl()); card.addView(urlField);
        emailField = input("Satış temsilcisi e-posta adresi", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS); emailField.setText(securePrefs.getEmail()); card.addView(emailField);
        passwordField = input("Şifre", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD); card.addView(passwordField);
        accountStatus = text(card, securePrefs.getToken() == null ? "Bağlı değil" : "Oturum açık · güvenli biçimde saklandı", 14, 0xFF63716A, false, 0, 8);
        Button connect = button(securePrefs.getToken() == null ? "CRM’e bağlan" : "Yeniden giriş yap"); connect.setOnClickListener(v -> login()); card.addView(connect);
        text(card, "HTTPS önerilir. Şirket içi ağda yalnızca yerel IP adresine HTTP bağlantısı kabul edilir.", 12, 0xFF8A948E, false, 0, 0);
    }

    private void login() {
        String base = urlField.getText().toString().trim(), email = emailField.getText().toString().trim(), password = passwordField.getText().toString();
        if (base.trim().isEmpty() || email.trim().isEmpty() || password.trim().isEmpty()) { Toast.makeText(this, "CRM adresi, e-posta ve şifreyi girin.", Toast.LENGTH_LONG).show(); return; }
        accountStatus.setText("Bağlanıyor…");
        worker.execute(() -> {
            try {
                JSONObject user = api.login(base, email, password);
                runOnUiThread(() -> { passwordField.setText(""); accountStatus.setText("Bağlandı · " + user.optString("name")); showHome(); if (pendingCallId != null) reviewCall(pendingCallId); });
            } catch (Exception e) { runOnUiThread(() -> accountStatus.setText(message(e))); }
        });
    }

    private void addDialpad() {
        LinearLayout card = card(content); text(card, "Numara çevir", 19, 0xFF18211D, true, 0, 8);
        dialField = input("Telefon numarası", InputType.TYPE_CLASS_PHONE); card.addView(dialField);
        for (int rowIndex = 0; rowIndex < 4; rowIndex++) {
            LinearLayout row = new LinearLayout(this); row.setOrientation(LinearLayout.HORIZONTAL); card.addView(row);
            for (int column = 0; column < 3; column++) {
                int number = rowIndex == 3 ? (column == 1 ? 0 : -1) : rowIndex * 3 + column + 1;
                String key = rowIndex == 3 && column == 0 ? "⌫" : number < 0 ? "" : String.valueOf(number);
                Button keyButton = button(key); keyButton.setEnabled(!key.isEmpty());
                keyButton.setOnClickListener(v -> { if (number >= 0) dialField.append(key); else { int n=dialField.getSelectionStart(); if(n>0) dialField.getText().delete(n-1,n); } });
                row.addView(keyButton, new LinearLayout.LayoutParams(0, -2, 1));
            }
        }
        Button call = button("Ara"); call.setOnClickListener(v -> { String phone = dialField.getText().toString().trim(); if (phone.isEmpty()) return; if (checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) { pendingDialNumber=phone; requestPermissions(new String[]{Manifest.permission.CALL_PHONE}, permissionRequestCode); } else placeCall(phone); }); card.addView(call);
    }

    private void placeCall(String phone) { TelecomManager telecom = getSystemService(TelecomManager.class); if (telecom != null) telecom.placeCall(Uri.fromParts("tel", phone, null), new Bundle()); }

    private void addCallLists() {
        List<CallEntry> all = CallHistory.read(this, 100);
        LinearLayout recent = card(content); text(recent, "Son aramalar", 19, 0xFF18211D, true, 0, 8);
        Button refresh = button("Yenile"); refresh.setOnClickListener(v -> showHome()); recent.addView(refresh);
        for (CallEntry call : all.subList(0, Math.min(8, all.size()))) recent.addView(callRow(call, false, all));
        if (all.isEmpty()) text(recent, "Arama kaydı görünmüyor. İzinleri kontrol edin.", 14, 0xFF63716A, false, 0, 8);
        LinearLayout outside = card(content); text(outside, "Müşteri dışı aramalar", 19, 0xFF18211D, true, 0, 4);
        text(outside, "Bu liste yalnızca bu telefonda görüntülenir. Numara ve arama durumu CRM’e gönderilmez.", 13, 0xFF63716A, false, 0, 8);
        int count = 0;
        for (CallEntry call : all) if (localStore.isNonCustomer(call.id)) { outside.addView(callRow(call, true, all)); count++; }
        if (count == 0) text(outside, "Müşteri değil olarak işaretlenen arama yok.", 14, 0xFF63716A, false, 0, 8);
    }

    private View callRow(CallEntry call, boolean outside, List<CallEntry> all) {
        LinearLayout row = new LinearLayout(this); row.setOrientation(LinearLayout.VERTICAL); row.setPadding(0, dp(10), 0, dp(10));
        String status = call.missed() ? "Cevapsız" : call.outgoing() ? "Giden arama" : "Gelen arama";
        text(row, (call.cachedName.trim().isEmpty() ? call.number : call.cachedName + " · " + call.number) + "\n" + status + " · " + DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(new Date(call.date)), 14, 0xFF18211D, true, 0, 2);
        if (outside && call.missed()) text(row, CallHistory.returned(all, call) ? "Geri dönüş yapıldı" : "Geri dönüş bekliyor", 13, CallHistory.returned(all, call) ? 0xFF1E6652 : 0xFF9A5B13, false, 0, 2);
        if (outside && call.missed() && !CallHistory.returned(all, call) && !call.number.equals("Gizli numara")) {
            Button callback = button("Geri ara"); callback.setOnClickListener(v -> startActivity(new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", call.number, null)))); row.addView(callback);
        }
        return row;
    }

    private void reviewCall(String id) {
        if (reviewOpen || checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) return;
        CallEntry call = CallHistory.find(this, id);
        if (call == null || localStore.isReviewed(id)) { pendingCallId = null; return; }
        pendingCallId = id;
        if (securePrefs.getToken() == null) { new AlertDialog.Builder(this).setTitle("CRM bağlantısı gerekli").setMessage("Aramayı müşteriyle eşleştirmek için CRM’e bağlanın.").setPositiveButton("Tamam", (d,w) -> {}).show(); return; }
        reviewOpen = true;
        worker.execute(() -> {
            try {
                JSONObject response = api.lookup(call.number);
                runOnUiThread(() -> { reviewOpen = false; if (response.optBoolean("found")) showKnownCustomer(call, response.optJSONObject("customer")); else showUnknownNumber(call); });
            } catch (Exception e) { runOnUiThread(() -> { reviewOpen = false; new AlertDialog.Builder(this).setTitle("CRM bağlantısı kurulamadı").setMessage(message(e)).setPositiveButton("Tekrar dene", (d,w) -> reviewCall(id)).setNegativeButton("Kapat", null).show(); }); }
        });
    }

    private void showKnownCustomer(CallEntry call, JSONObject customer) {
        if (customer == null) return;
        String ownerId = customer.optString("ownerId", ""); String ownerName = customer.optString("ownerName", "atanmamış");
        boolean anotherOwner = !ownerId.trim().isEmpty() && !customer.optBoolean("assignedToMe");
        String customerId = customer.optString("id"); String customerName = customer.optString("name");
        if (call.missed()) {
            String message = customerName + " müşterisinin araması cevapsız kaldı. Sorumlu: " + ownerName + ". Geri dönüş görevi oluşturalım mı?";
            new AlertDialog.Builder(this).setTitle("Müşteri araması kaçırıldı").setMessage(message)
                .setPositiveButton(anotherOwner ? "Sorumluya yönlendir" : "Geri dönüş görevi oluştur", (d,w) -> saveCall(call, customerId, "", true))
                .setNegativeButton("Şimdi değil", (d,w) -> { localStore.mark(this, call.id, true); showHome(); }).show();
            return;
        }
        String message = customerName + (ownerName.trim().isEmpty() ? "" : "\nMüşteri sorumlusu: " + ownerName);
        if (anotherOwner) message += "\n\nGörüşme notunu müşterinin sorumlusuna iletelim mi?";
        new AlertDialog.Builder(this).setTitle(anotherOwner ? "Başka satış temsilcisinin müşterisi" : "CRM müşterisi bulundu").setMessage(message)
            .setPositiveButton(anotherOwner ? "Sorumluya yönlendir" : "Görüşme notu kaydet", (d,w) -> askForNote(call, customerId, customerName))
            .setNegativeButton("Kaydetmeden kapat", (d,w) -> { localStore.mark(this, call.id, true); showHome(); }).show();
    }

    private void showUnknownNumber(CallEntry call) {
        new AlertDialog.Builder(this).setTitle("CRM’de bulunmayan numara")
            .setMessage(call.number + " numarası CRM’de kayıtlı değil. Bu müşteri miydi?")
            .setPositiveButton("Evet, müşteri", (d,w) -> showCustomerForm(call))
            .setNegativeButton("Hayır, kapat", (d,w) -> { localStore.mark(this, call.id, false); pendingCallId = null; showHome(); }).show();
    }

    private void showCustomerForm(CallEntry call) {
        LinearLayout form = new LinearLayout(this); form.setOrientation(LinearLayout.VERTICAL); form.setPadding(dp(8), dp(4), dp(8), 0);
        EditText name = input("Firma / müşteri adı *", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES); form.addView(name);
        EditText contact = input("Yetkili kişi", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS); form.addView(contact);
        EditText email = input("E-posta (isteğe bağlı)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS); form.addView(email);
        EditText city = input("Şehir (isteğe bağlı)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS); form.addView(city);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("Yeni müşteri kaydı").setView(form)
                .setPositiveButton("Müşteriyi kaydet", null).setNegativeButton("Vazgeç", (d,w) -> showUnknownNumber(call)).create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String customerName = name.getText().toString().trim();
            if (customerName.length() < 2) { name.setError("Müşteri adı en az 2 karakter olmalı."); return; }
            dialog.dismiss(); reviewOpen = true;
            worker.execute(() -> {
                try {
                    JSONObject created = api.createCustomer(customerName, contact.getText().toString(), call.number, email.getText().toString(), city.getText().toString());
                    runOnUiThread(() -> { reviewOpen = false; localStore.mark(this, call.id, true); askForNote(call, created.optString("id"), customerName); });
                } catch (Exception e) { runOnUiThread(() -> { reviewOpen = false; new AlertDialog.Builder(this).setTitle("Müşteri kaydedilemedi").setMessage(message(e)).setPositiveButton("Tekrar dene", (dd,ww) -> showCustomerForm(call)).setNegativeButton("Kapat", null).show(); }); }
            });
        }));
        dialog.show();
    }

    private void askForNote(CallEntry call, String customerId, String customerName) {
        if (call.missed()) { saveCall(call, customerId, "", true); return; }
        EditText notes = input("Görüşme notu (isteğe bağlı)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        notes.setMinLines(3); notes.setGravity(Gravity.TOP | Gravity.START);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(customerName + " · Görüşme notu").setMessage("Kaydetmek isterseniz notu yazın. Bu görüşme telefonda kaydedilmez.").setView(notes)
                .setPositiveButton("Notu CRM’e kaydet", null)
                .setNegativeButton("Not almadan kapat", (d,w) -> { localStore.mark(this, call.id, true); pendingCallId = null; showHome(); }).create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String note = notes.getText().toString().trim();
            if (note.isEmpty()) { notes.setError("Not yazın veya 'Not almadan kapat' seçin."); return; }
            dialog.dismiss(); saveCall(call, customerId, note, false);
        }));
        dialog.show();
    }

    private void saveCall(CallEntry call, String customerId, String notes, boolean followUp) {
        worker.execute(() -> {
            try {
                api.saveCall(customerId, call, notes, followUp);
                runOnUiThread(() -> { localStore.mark(this, call.id, true); pendingCallId = null; Toast.makeText(this, followUp ? "Geri dönüş CRM’e eklendi." : "Görüşme notu CRM’e kaydedildi.", Toast.LENGTH_LONG).show(); showHome(); });
            } catch (Exception e) { runOnUiThread(() -> new AlertDialog.Builder(this).setTitle("CRM kaydı tamamlanamadı").setMessage(message(e)).setPositiveButton("Tekrar dene", (d,w) -> saveCall(call, customerId, notes, followUp)).setNegativeButton("Kapat", null).show()); }
        });
    }

    private String message(Exception e) { return e instanceof MobileApi.ApiException || e instanceof IllegalArgumentException ? e.getMessage() : "Bağlantı kurulamadı. CRM adresini ve internet bağlantısını kontrol edin."; }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private LinearLayout card(LinearLayout parent) { LinearLayout card = new LinearLayout(this); card.setOrientation(LinearLayout.VERTICAL); card.setPadding(dp(16), dp(15), dp(16), dp(15)); card.setBackgroundColor(0xFFFFFFFF); LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2); params.bottomMargin = dp(14); parent.addView(card, params); return card; }
    private TextView text(LinearLayout parent, String value, int size, int color, boolean bold, int top, int bottom) { TextView view = new TextView(this); view.setText(value); view.setTextSize(size); view.setTextColor(color); if (bold) view.setTypeface(null, android.graphics.Typeface.BOLD); view.setPadding(0, dp(top), 0, dp(bottom)); parent.addView(view); return view; }
    private EditText input(String hint, int type) { EditText input = new EditText(this); input.setSingleLine(type != (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES)); input.setTextSize(15); input.setHint(hint); input.setInputType(type); input.setPadding(dp(12), dp(10), dp(12), dp(10)); return input; }
    private Button button(String title) { Button button = new Button(this); button.setText(title); button.setAllCaps(false); return button; }
}

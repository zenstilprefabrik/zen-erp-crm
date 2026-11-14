package com.zenstil.zencrmphone;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.role.RoleManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.ContactsContract;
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
    private String pendingCallId, pendingDialNumber;
    private boolean pendingContactPick;
    private boolean reviewOpen;
    private int screen = 1; // recent calls
    private final int roleRequestCode = 4101, permissionRequestCode = 4102, contactPickerRequestCode = 4103;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        securePrefs = new SecurePrefs(this); localStore = new LocalCallStore(this); api = new MobileApi(this);
        if (state != null) screen = state.getInt("screen", 1);
        render(); handleIntent(getIntent());
    }

    @Override protected void onSaveInstanceState(Bundle out) { out.putInt("screen", screen); super.onSaveInstanceState(out); }
    @Override protected void onResume() { super.onResume(); if (securePrefs != null) render(); }
    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); setIntent(intent); handleIntent(intent); }

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        if (Intent.ACTION_DIAL.equals(intent.getAction())) {
            screen = 0; render(); Uri uri = intent.getData(); if (uri != null && dialField != null) dialField.setText(uri.getSchemeSpecificPart()); return;
        }
        String callId = intent.getStringExtra("reviewCallId");
        if (callId != null && !callId.trim().isEmpty()) { pendingCallId = callId; reviewCall(callId); }
    }

    private void render() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(0xFFF5F7F8);
        LinearLayout toolbar = new LinearLayout(this); toolbar.setGravity(Gravity.CENTER_VERTICAL); toolbar.setPadding(dp(20), dp(14), dp(16), dp(12)); root.addView(toolbar);
        LinearLayout brand = new LinearLayout(this); brand.setOrientation(LinearLayout.VERTICAL); toolbar.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));
        label(brand, "ZEN ERP", 12, 0xFF59736A, true, 0, 2);
        label(brand, screen == 0 ? "Numara çevir" : screen == 2 ? "Ayarlar" : "Son aramalar", 25, 0xFF17231F, true, 0, 0);
        Button settings = iconButton("⚙"); settings.setContentDescription("Ayarlar"); settings.setOnClickListener(v -> { screen = 2; render(); }); toolbar.addView(settings);

        ScrollView scroll = new ScrollView(this); scroll.setFillViewport(false); root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        content = new LinearLayout(this); content.setOrientation(LinearLayout.VERTICAL); content.setPadding(dp(18), dp(4), dp(18), dp(24)); scroll.addView(content);
        if (screen == 0) addDialpad(); else if (screen == 2) addSettings(); else addCallLists();

        LinearLayout nav = new LinearLayout(this); nav.setPadding(dp(14), dp(8), dp(14), dp(10)); nav.setBackgroundColor(Color.WHITE);
        root.addView(nav, new LinearLayout.LayoutParams(-1, -2));
        Button dial = navButton("⌘", "Numara çevir", screen == 0); dial.setOnClickListener(v -> { screen = 0; render(); }); nav.addView(dial, new LinearLayout.LayoutParams(0, dp(58), 1));
        Button contacts = navButton("♙", "Kişiler", false); contacts.setOnClickListener(v -> pickContactNumber()); nav.addView(contacts, new LinearLayout.LayoutParams(0, dp(58), 1));
        Button recent = navButton("◷", "Son aramalar", screen == 1); recent.setOnClickListener(v -> { screen = 1; render(); }); nav.addView(recent, new LinearLayout.LayoutParams(0, dp(58), 1));
        setContentView(root);
        if (pendingCallId != null && securePrefs.getToken() == null && screen == 2) label(content, "Arama notunu kaydetmek için CRM bağlantısı kurun.", 13, 0xFF85631F, false, 0, 0);
    }

    private void addSettings() {
        LinearLayout card = panel(content); label(card, "İzinler", 18, 0xFF17231F, true, 0, 4);
        boolean role = isDefaultDialer(); boolean callLog = checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED;
        boolean contacts = checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED;
        boolean notifications = Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        label(card, (role ? "✓" : "○") + "  Varsayılan telefon uygulaması\n" + (callLog ? "✓" : "○") + "  Çağrı geçmişi erişimi\n" + (contacts ? "✓" : "○") + "  Rehber kişileri\n" + (notifications ? "✓" : "○") + "  Arama bildirimleri", 14, 0xFF52615B, false, 0, 10);
        Button permission = primaryButton(role && callLog && contacts && notifications ? "İzinleri kontrol et" : "Telefon izinlerini ayarla");
        permission.setOnClickListener(v -> requestDialerRole()); card.addView(permission);

        LinearLayout crm = panel(content); label(crm, "CRM bağlantısı", 18, 0xFF17231F, true, 0, 4);
        label(crm, "Müşteri aramalarını ve görüşme notlarını CRM hesabınızla eşleştirin.", 13, 0xFF718079, false, 0, 8);
        addConnectionForm(crm);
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
        if (requestCode == roleRequestCode) { requestCallLogPermission(); render(); }
        else if (requestCode == contactPickerRequestCode) {
            if (resultCode != RESULT_OK) return;
            if (data != null && data.getData() != null) fillSelectedContact(data.getData());
            else if (data != null && data.getStringExtra(Intent.EXTRA_PHONE_NUMBER) != null) setDialNumber(data.getStringExtra(Intent.EXTRA_PHONE_NUMBER), "");
            else Toast.makeText(this, "Kişiden telefon numarası alınamadı. Başka bir numara seçmeyi deneyin.", Toast.LENGTH_LONG).show();
        }
    }

    private void requestCallLogPermission() {
        if (!isDefaultDialer()) { Toast.makeText(this, "Önce Zen ERP Telefon’u varsayılan telefon uygulaması seçin.", Toast.LENGTH_LONG).show(); return; }
        if (checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.READ_CALL_LOG}, permissionRequestCode);
        else requestContactsPermission();
    }

    private void requestContactsPermission() {
        if (checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, permissionRequestCode);
        else requestNotificationPermission();
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, permissionRequestCode);
        else render();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results); render();
        if (requestCode == permissionRequestCode && pendingDialNumber != null) {
            String number = pendingDialNumber; pendingDialNumber = null;
            if (checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED) placeCall(number);
            else Toast.makeText(this, "Arama başlatmak için telefon izni gerekiyor.", Toast.LENGTH_LONG).show();
            return;
        }
        if (requestCode != permissionRequestCode || permissions.length == 0) return;
        if (Manifest.permission.READ_CALL_LOG.equals(permissions[0])) {
            if (checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED) requestContactsPermission();
            if (pendingCallId != null && checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED) reviewCall(pendingCallId);
        } else if (Manifest.permission.READ_CONTACTS.equals(permissions[0])) {
            if (pendingContactPick) {
                pendingContactPick = false;
                if (checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED) launchContactPicker();
                else Toast.makeText(this, "Kişi seçmek için rehber izni gerekiyor.", Toast.LENGTH_LONG).show();
            } else requestNotificationPermission();
        }
    }

    private void addConnectionForm(LinearLayout parent) {
        urlField = input("CRM adresi · ör. http://192.168.1.10:3000", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI); urlField.setText(securePrefs.getUrl()); parent.addView(urlField);
        emailField = input("Satış temsilcisi e-posta adresi", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS); emailField.setText(securePrefs.getEmail()); parent.addView(emailField);
        passwordField = input("Şifre", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD); parent.addView(passwordField);
        accountStatus = label(parent, securePrefs.getToken() == null ? "Bağlı değil" : "Oturum açık · " + securePrefs.getEmail(), 13, securePrefs.getToken() == null ? 0xFF8B5B27 : 0xFF24735C, true, 0, 8);
        Button connect = primaryButton(securePrefs.getToken() == null ? "CRM’e bağlan" : "Yeniden giriş yap"); connect.setOnClickListener(v -> login()); parent.addView(connect);
        if (securePrefs.getToken() != null) { Button signOut = plainButton("Bağlantıyı kes"); signOut.setOnClickListener(v -> { securePrefs.clearToken(); render(); }); parent.addView(signOut); }
        label(parent, "Ev/şirket ağında CRM bilgisayarının IP adresini kullanın; localhost yazmayın. HTTPS kullanımı önerilir.", 12, 0xFF829089, false, 8, 0);
    }

    private void login() {
        String base = urlField.getText().toString().trim(), email = emailField.getText().toString().trim(), password = passwordField.getText().toString();
        if (base.isEmpty() || email.isEmpty() || password.isEmpty()) { Toast.makeText(this, "CRM adresi, e-posta ve şifreyi girin.", Toast.LENGTH_LONG).show(); return; }
        accountStatus.setText("Bağlanıyor…");
        worker.execute(() -> {
            try {
                JSONObject user = api.login(base, email, password);
                runOnUiThread(() -> { screen = 1; Toast.makeText(this, "CRM’e bağlandı · " + user.optString("name"), Toast.LENGTH_LONG).show(); render(); if (pendingCallId != null) reviewCall(pendingCallId); });
            } catch (Exception e) { runOnUiThread(() -> accountStatus.setText(message(e))); }
        });
    }

    private void addDialpad() {
        LinearLayout card = panel(content); label(card, "Telefon", 14, 0xFF718079, true, 0, 0);
        dialField = input("Numara girin", InputType.TYPE_CLASS_PHONE); dialField.setTextSize(29); dialField.setGravity(Gravity.CENTER); dialField.setPadding(dp(8), dp(18), dp(8), dp(18)); card.addView(dialField);
        String[][] keys = {{"1", "2", "3"}, {"4", "5", "6"}, {"7", "8", "9"}, {"*", "0", "⌫"}};
        for (String[] keyRow : keys) {
            LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER); card.addView(row);
            for (String key : keyRow) {
                Button button = roundKey(key); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(62), 1); lp.setMargins(dp(4), dp(3), dp(4), dp(3)); row.addView(button, lp);
                button.setOnClickListener(v -> { if ("⌫".equals(key)) { int n = dialField.getSelectionStart(); if (n > 0) dialField.getText().delete(n - 1, n); } else dialField.getText().insert(Math.max(0, dialField.getSelectionStart()), key); });
            }
        }
        Button call = callButton("☎", "Ara"); LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(dp(190), dp(58)); cp.gravity = Gravity.CENTER; cp.topMargin = dp(12); card.addView(call, cp);
        call.setOnClickListener(v -> { String phone = dialField.getText().toString().trim(); if (phone.isEmpty()) return; if (checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) { pendingDialNumber = phone; requestPermissions(new String[]{Manifest.permission.CALL_PHONE}, permissionRequestCode); } else placeCall(phone); });
        label(card, "Aramalar telefon hattınız üzerinden yapılır.", 12, 0xFF829089, false, 10, 0);
    }

    private void placeCall(String phone) { TelecomManager telecom = getSystemService(TelecomManager.class); if (telecom != null) telecom.placeCall(Uri.fromParts("tel", phone, null), new Bundle()); }

    private void pickContactNumber() {
        screen = 0; render();
        if (checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            pendingContactPick = true; requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, permissionRequestCode); return;
        }
        launchContactPicker();
    }

    private void launchContactPicker() {
        try {
            Intent picker = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
            picker.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(picker, contactPickerRequestCode);
        }
        catch (Exception e) { Toast.makeText(this, "Telefonda kişi seçici açılamadı.", Toast.LENGTH_LONG).show(); }
    }

    private void fillSelectedContact(Uri contactUri) {
        String number = null, name = "", contactId = null;
        try (Cursor cursor = getContentResolver().query(contactUri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int numberColumn = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                int nameColumn = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
                int contactColumn = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID);
                if (numberColumn >= 0) number = cursor.getString(numberColumn);
                if (nameColumn >= 0) name = cursor.getString(nameColumn);
                if (contactColumn >= 0) contactId = cursor.getString(contactColumn);
            }
        } catch (Exception ignored) { }

        // Some OEM pickers return a contact/lookup URI instead of the selected phone row.
        if ((number == null || number.trim().isEmpty()) && (contactId == null || contactId.isEmpty())) {
            try (Cursor cursor = getContentResolver().query(contactUri,
                    new String[]{ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME}, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    contactId = cursor.getString(0);
                    name = cursor.getString(1);
                }
            } catch (Exception ignored) { }
        }

        if (number != null && !number.trim().isEmpty()) { setDialNumber(number, name); return; }
        if (contactId != null && !contactId.isEmpty()) {
            java.util.ArrayList<String> numbers = new java.util.ArrayList<>();
            java.util.ArrayList<String> labels = new java.util.ArrayList<>();
            try (Cursor cursor = getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    new String[]{ContactsContract.CommonDataKinds.Phone.NUMBER, ContactsContract.CommonDataKinds.Phone.TYPE, ContactsContract.CommonDataKinds.Phone.LABEL},
                    ContactsContract.CommonDataKinds.Phone.CONTACT_ID + " = ?", new String[]{contactId}, null)) {
                if (cursor != null) while (cursor.moveToNext()) {
                    String value = cursor.getString(0); if (value == null || value.trim().isEmpty()) continue;
                    numbers.add(value);
                    labels.add(ContactsContract.CommonDataKinds.Phone.getTypeLabel(getResources(), cursor.getInt(1), cursor.getString(2)) + " · " + value);
                }
            } catch (Exception ignored) { }
            if (numbers.size() == 1) { setDialNumber(numbers.get(0), name); return; }
            if (!numbers.isEmpty()) {
                String[] options = labels.toArray(new String[0]);
                final String pickedName = name;
                new AlertDialog.Builder(this).setTitle("Aranacak numarayı seçin").setItems(options, (dialog, which) -> setDialNumber(numbers.get(which), pickedName)).setNegativeButton("İptal", null).show();
                return;
            }
        }
        Toast.makeText(this, "Seçilen kişide telefon numarası bulunamadı. Başka bir kişiyi deneyin.", Toast.LENGTH_LONG).show();
    }

    private void setDialNumber(String number, String name) {
        if (number == null || number.trim().isEmpty()) { Toast.makeText(this, "Seçilen kişide telefon numarası bulunamadı.", Toast.LENGTH_LONG).show(); return; }
        screen = 0; render();
        if (dialField != null) { dialField.setText(number); dialField.setSelection(dialField.length()); }
        Toast.makeText(this, (name == null || name.trim().isEmpty() ? "Numara" : name) + " seçildi.", Toast.LENGTH_SHORT).show();
    }

    private void addCallLists() {
        List<CallEntry> all = CallHistory.read(this, 100);
        LinearLayout panel = panel(content);
        LinearLayout titleRow = new LinearLayout(this); titleRow.setGravity(Gravity.CENTER_VERTICAL); panel.addView(titleRow);
        label(titleRow, "Arama geçmişiniz", 17, 0xFF17231F, true, 0, 0).setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1));
        Button refresh = iconButton("↻"); refresh.setOnClickListener(v -> render()); titleRow.addView(refresh);
        if (all.isEmpty()) label(panel, "Arama kaydı yok. Ayarlar’dan çağrı geçmişi iznini kontrol edin.", 14, 0xFF738079, false, 12, 4);
        for (CallEntry call : all) panel.addView(callRow(call, false, all));

        LinearLayout outside = panel(content); label(outside, "Müşteri dışı aramalar", 17, 0xFF17231F, true, 0, 4);
        label(outside, "Bu kayıtlar yalnızca bu telefonda tutulur.", 12, 0xFF829089, false, 0, 8);
        int count = 0;
        for (CallEntry call : all) if (localStore.isNonCustomer(call.id)) { outside.addView(callRow(call, true, all)); count++; }
        if (count == 0) label(outside, "Müşteri değil olarak işaretlenen arama yok.", 13, 0xFF738079, false, 4, 2);
    }

    private View callRow(CallEntry call, boolean outside, List<CallEntry> all) {
        LinearLayout row = new LinearLayout(this); row.setOrientation(LinearLayout.HORIZONTAL); row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(dp(4), dp(12), dp(4), dp(12)); row.setBackground(ripple(0xFFFFFFFF, 0xFFF1F4F2, 14));
        LinearLayout.LayoutParams rowParams = new LinearLayout.LayoutParams(-1, -2); rowParams.topMargin = dp(6); row.setLayoutParams(rowParams);
        TextView icon = new TextView(this); icon.setText(call.missed() ? "↙" : call.outgoing() ? "↗" : "↙"); icon.setTextSize(21); icon.setGravity(Gravity.CENTER); icon.setTextColor(call.missed() ? 0xFFBC4352 : 0xFF27806A); icon.setBackground(ripple(0xFFEEF4F1, 0xFFE0EBE6, 36)); row.addView(icon, new LinearLayout.LayoutParams(dp(42), dp(42)));
        LinearLayout details = new LinearLayout(this); details.setOrientation(LinearLayout.VERTICAL); details.setPadding(dp(12), 0, dp(6), 0); row.addView(details, new LinearLayout.LayoutParams(0, -2, 1));
        label(details, (call.cachedName.trim().isEmpty() ? call.number : call.cachedName), 15, 0xFF17231F, true, 0, 1);
        String status = call.missed() ? "Cevapsız" : call.outgoing() ? "Giden" : "Gelen";
        label(details, status + " · " + DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(new Date(call.date)), 12, 0xFF718079, false, 0, 0);
        TextView more = new TextView(this); more.setText("⋮"); more.setTextSize(22); more.setTextColor(0xFF52615B); more.setGravity(Gravity.CENTER); row.addView(more, new LinearLayout.LayoutParams(dp(32), dp(44)));
        row.setOnClickListener(v -> showCallActions(call)); more.setOnClickListener(v -> showCallActions(call));
        if (outside && call.missed()) label(details, CallHistory.returned(all, call) ? "Geri dönüş yapıldı" : "Geri dönüş bekliyor", 11, CallHistory.returned(all, call) ? 0xFF27806A : 0xFF9A5B13, true, 4, 0);
        return row;
    }

    private void showCallActions(CallEntry call) {
        String[] actions = {"Numarayı ara", "Kopyala", "Aramadan önce düzenle"};
        new AlertDialog.Builder(this).setTitle(call.number).setItems(actions, (dialog, which) -> {
            if (which == 0) placeCall(call.number);
            else if (which == 1) { ClipboardManager clipboard = getSystemService(ClipboardManager.class); if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("Telefon numarası", call.number)); Toast.makeText(this, "Numara kopyalandı.", Toast.LENGTH_SHORT).show(); }
            else editBeforeCall(call.number);
        }).show();
    }

    private void editBeforeCall(String number) {
        EditText edit = input("Telefon numarası", InputType.TYPE_CLASS_PHONE); edit.setText(number); edit.setSelection(edit.length());
        new AlertDialog.Builder(this).setTitle("Aramadan önce düzenle").setView(edit)
            .setPositiveButton("Ara", (d,w) -> { String value = edit.getText().toString().trim(); if (!value.isEmpty()) placeCall(value); })
            .setNegativeButton("İptal", null).show();
    }

    private void reviewCall(String id) {
        if (reviewOpen || checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) return;
        CallEntry call = CallHistory.find(this, id);
        if (call == null || localStore.isReviewed(id)) { pendingCallId = null; return; }
        pendingCallId = id;
        if (securePrefs.getToken() == null) { screen = 2; render(); new AlertDialog.Builder(this).setTitle("CRM bağlantısı gerekli").setMessage("Aramayı müşteriyle eşleştirmek için Ayarlar’dan CRM’e bağlanın.").setPositiveButton("Tamam", (d,w) -> {}).show(); return; }
        reviewOpen = true;
        worker.execute(() -> {
            try { JSONObject response = api.lookup(call.number); runOnUiThread(() -> { reviewOpen = false; if (response.optBoolean("found")) showKnownCustomer(call, response.optJSONObject("customer")); else showUnknownNumber(call); }); }
            catch (Exception e) { runOnUiThread(() -> { reviewOpen = false; new AlertDialog.Builder(this).setTitle("CRM bağlantısı kurulamadı").setMessage(message(e)).setPositiveButton("Tekrar dene", (d,w) -> reviewCall(id)).setNegativeButton("Kapat", null).show(); }); }
        });
    }

    private void showKnownCustomer(CallEntry call, JSONObject customer) {
        if (customer == null) return;
        String ownerId = customer.optString("ownerId", ""), ownerName = customer.optString("ownerName", "atanmamış");
        boolean anotherOwner = !ownerId.trim().isEmpty() && !customer.optBoolean("assignedToMe");
        String customerId = customer.optString("id"), customerName = customer.optString("name");
        if (call.missed()) {
            String message = customerName + " müşterisinin araması cevapsız kaldı. Sorumlu: " + ownerName + ". Geri dönüş görevi oluşturalım mı?";
            new AlertDialog.Builder(this).setTitle("Müşteri araması kaçırıldı").setMessage(message).setPositiveButton(anotherOwner ? "Sorumluya yönlendir" : "Geri dönüş görevi oluştur", (d,w) -> saveCall(call, customerId, "", true)).setNegativeButton("Şimdi değil", (d,w) -> { localStore.mark(this, call.id, true); render(); }).show(); return;
        }
        String message = customerName + (ownerName.trim().isEmpty() ? "" : "\nMüşteri sorumlusu: " + ownerName);
        if (anotherOwner) message += "\n\nGörüşme notunu müşterinin sorumlusuna iletelim mi?";
        new AlertDialog.Builder(this).setTitle(anotherOwner ? "Başka satış temsilcisinin müşterisi" : "CRM müşterisi bulundu").setMessage(message).setPositiveButton(anotherOwner ? "Sorumluya yönlendir" : "Görüşme notu kaydet", (d,w) -> askForNote(call, customerId, customerName)).setNegativeButton("Kaydetmeden kapat", (d,w) -> { localStore.mark(this, call.id, true); render(); }).show();
    }

    private void showUnknownNumber(CallEntry call) {
        new AlertDialog.Builder(this).setTitle("CRM’de bulunmayan numara").setMessage(call.number + " numarası CRM’de kayıtlı değil. Bu müşteri miydi?").setPositiveButton("Evet, müşteri", (d,w) -> showCustomerForm(call)).setNegativeButton("Hayır, kapat", (d,w) -> { localStore.mark(this, call.id, false); pendingCallId = null; render(); }).show();
    }

    private void showCustomerForm(CallEntry call) {
        LinearLayout form = new LinearLayout(this); form.setOrientation(LinearLayout.VERTICAL); form.setPadding(dp(8), dp(4), dp(8), 0);
        EditText name = input("Firma / müşteri adı *", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES); form.addView(name);
        EditText contact = input("Yetkili kişi", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS); form.addView(contact);
        EditText email = input("E-posta (isteğe bağlı)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS); form.addView(email);
        EditText city = input("Şehir (isteğe bağlı)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS); form.addView(city);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("Yeni müşteri kaydı").setView(form).setPositiveButton("Müşteriyi kaydet", null).setNegativeButton("Vazgeç", (d,w) -> showUnknownNumber(call)).create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String customerName = name.getText().toString().trim(); if (customerName.length() < 2) { name.setError("Müşteri adı en az 2 karakter olmalı."); return; }
            dialog.dismiss(); reviewOpen = true;
            worker.execute(() -> { try { JSONObject created = api.createCustomer(customerName, contact.getText().toString(), call.number, email.getText().toString(), city.getText().toString()); runOnUiThread(() -> { reviewOpen = false; localStore.mark(this, call.id, true); askForNote(call, created.optString("id"), customerName); }); }
                catch (Exception e) { runOnUiThread(() -> { reviewOpen = false; new AlertDialog.Builder(this).setTitle("Müşteri kaydedilemedi").setMessage(message(e)).setPositiveButton("Tekrar dene", (dd,ww) -> showCustomerForm(call)).setNegativeButton("Kapat", null).show(); }); } });
        })); dialog.show();
    }

    private void askForNote(CallEntry call, String customerId, String customerName) {
        if (call.missed()) { saveCall(call, customerId, "", true); return; }
        EditText notes = input("Görüşme notu", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES); notes.setMinLines(3); notes.setGravity(Gravity.TOP | Gravity.START);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(customerName + " · Görüşme notu").setMessage("Kaydetmek isterseniz notu yazın. Ses kaydı yapılmaz.").setView(notes).setPositiveButton("Notu CRM’e kaydet", null).setNegativeButton("Not almadan kapat", (d,w) -> { localStore.mark(this, call.id, true); pendingCallId = null; render(); }).create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> { String note = notes.getText().toString().trim(); if (note.isEmpty()) { notes.setError("Not yazın veya 'Not almadan kapat' seçin."); return; } dialog.dismiss(); saveCall(call, customerId, note, false); })); dialog.show();
    }

    private void saveCall(CallEntry call, String customerId, String notes, boolean followUp) {
        worker.execute(() -> { try { api.saveCall(customerId, call, notes, followUp); runOnUiThread(() -> { localStore.mark(this, call.id, true); pendingCallId = null; Toast.makeText(this, followUp ? "Geri dönüş CRM’e eklendi." : "Görüşme notu CRM’e kaydedildi.", Toast.LENGTH_LONG).show(); render(); }); }
            catch (Exception e) { runOnUiThread(() -> new AlertDialog.Builder(this).setTitle("CRM kaydı tamamlanamadı").setMessage(message(e)).setPositiveButton("Tekrar dene", (d,w) -> saveCall(call, customerId, notes, followUp)).setNegativeButton("Kapat", null).show()); } });
    }

    private String message(Exception e) { return e instanceof MobileApi.ApiException || e instanceof IllegalArgumentException ? e.getMessage() : "Bağlantı kurulamadı. CRM adresini ve internet bağlantısını kontrol edin."; }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private LinearLayout panel(LinearLayout parent) { LinearLayout panel = new LinearLayout(this); panel.setOrientation(LinearLayout.VERTICAL); panel.setPadding(dp(16), dp(16), dp(16), dp(16)); panel.setBackground(ripple(Color.WHITE, 0xFFF9FBFA, 20)); LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2); params.bottomMargin = dp(12); parent.addView(panel, params); return panel; }
    private TextView label(LinearLayout parent, String value, int size, int color, boolean bold, int top, int bottom) { TextView view = new TextView(this); view.setText(value); view.setTextSize(size); view.setTextColor(color); if (bold) view.setTypeface(null, Typeface.BOLD); view.setPadding(0, dp(top), 0, dp(bottom)); parent.addView(view); return view; }
    private EditText input(String hint, int type) { EditText input = new EditText(this); input.setSingleLine(type != (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES)); input.setTextSize(15); input.setHint(hint); input.setInputType(type); input.setPadding(dp(12), dp(10), dp(12), dp(10)); input.setBackground(ripple(0xFFF4F6F5, 0xFFEBEFED, 12)); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2); lp.topMargin = dp(6); lp.bottomMargin = dp(4); input.setLayoutParams(lp); return input; }
    private Button primaryButton(String title) { Button b = button(title, 0xFF216B56, Color.WHITE, 14); b.setBackground(ripple(0xFF216B56, 0xFF185542, 14)); return b; }
    private Button plainButton(String title) { Button b = button(title, 0xFF52615B, 0xFF52615B, 13); b.setBackground(ripple(0xFFF0F3F1, 0xFFE5EBE7, 14)); return b; }
    private Button iconButton(String title) { Button b = button(title, 0xFF52615B, Color.WHITE, 20); b.setBackground(ripple(0xFFF0F3F1, 0xFFE5EBE7, 28)); return b; }
    private Button navButton(String icon, String title, boolean selected) { Button b = button(icon + "\n" + title, selected ? 0xFF216B56 : 0xFF7A8781, selected ? 0xFFEAF3EF : Color.WHITE, 13); b.setBackground(ripple(selected ? 0xFFEAF3EF : Color.WHITE, 0xFFEEF2F0, 16)); return b; }
    private Button roundKey(String title) { Button b = button(title, 0xFF24332D, Color.WHITE, 23); b.setBackground(ripple(0xFFEEF2F0, 0xFFDDE6E1, 40)); return b; }
    private Button callButton(String icon, String title) { Button b = button(icon + "   " + title, Color.WHITE, 0xFF247A5B, 17); b.setBackground(ripple(0xFFDAF0E4, 0xFFC5E6D3, 32)); return b; }
    private Button button(String title, int textColor, int background, int size) { Button b = new Button(this); b.setText(title); b.setAllCaps(false); b.setTextColor(textColor); b.setTextSize(size); b.setMinHeight(dp(44)); b.setPadding(dp(10), dp(6), dp(10), dp(6)); b.setBackground(ripple(background, 0xFFE5EBE7, 14)); return b; }
    private android.graphics.drawable.Drawable ripple(int color, int pressedColor, int radius) { GradientDrawable normal = new GradientDrawable(); normal.setColor(color); normal.setCornerRadius(dp(radius)); GradientDrawable pressed = new GradientDrawable(); pressed.setColor(pressedColor); pressed.setCornerRadius(dp(radius)); return new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(0x33216B56), normal, pressed); }
}

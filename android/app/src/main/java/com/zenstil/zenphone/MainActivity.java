package com.zenstil.zenphone;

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
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.text.DateFormat;
import java.util.Date;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
    private LinearLayout contactRows, historyRows;
    private List<PhoneContact> contactCache;
    private int historyFilter;
    private String pendingCallId, pendingDialNumber;
    private boolean pendingContactPick;
    private boolean reviewOpen;
    private int screen = 0; // search / dialpad
    private final int roleRequestCode = 4101, permissionRequestCode = 4102, contactPickerRequestCode = 4103;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        securePrefs = new SecurePrefs(this); localStore = new LocalCallStore(this); api = new MobileApi(this);
        if (state != null) screen = state.getInt("screen", 0);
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
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(0xFFF8F9FA);
        LinearLayout toolbar = new LinearLayout(this); toolbar.setGravity(Gravity.CENTER_VERTICAL); toolbar.setPadding(dp(20), dp(12), dp(16), dp(10)); root.addView(toolbar);
        LinearLayout brand = new LinearLayout(this); brand.setOrientation(LinearLayout.VERTICAL); toolbar.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));
        label(brand, "ZEN TELEFON", 11, 0xFF5F6368, true, 0, 2);
        String title = screen == 0 ? "Arama" : screen == 1 ? "Rehber" : screen == 2 ? "Arama geçmişi" : "Ayarlar";
        label(brand, title, 25, 0xFF202124, true, 0, 0);
        Button settings = iconButton("⚙"); settings.setContentDescription("Ayarlar"); settings.setOnClickListener(v -> { screen = 3; render(); }); toolbar.addView(settings);

        ScrollView scroll = new ScrollView(this); scroll.setFillViewport(false); root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        content = new LinearLayout(this); content.setOrientation(LinearLayout.VERTICAL); content.setPadding(dp(18), dp(4), dp(18), dp(24)); scroll.addView(content);
        if (screen == 0) addDialpad(); else if (screen == 1) addContacts(); else if (screen == 3) addSettings(); else addCallLists();

        LinearLayout nav = new LinearLayout(this); nav.setPadding(dp(18), dp(7), dp(18), dp(7)); nav.setBackgroundColor(Color.WHITE);
        root.addView(nav, new LinearLayout.LayoutParams(-1, -2));
        nav.addView(navItem(android.R.drawable.ic_menu_search, "Arama", screen == 0, () -> { screen = 0; render(); }), new LinearLayout.LayoutParams(0, dp(62), 1));
        nav.addView(navItem(android.R.drawable.ic_menu_myplaces, "Rehber", screen == 1, () -> { screen = 1; render(); }), new LinearLayout.LayoutParams(0, dp(62), 1));
        nav.addView(navItem(android.R.drawable.ic_menu_recent_history, "Arama geçmişi", screen == 2, () -> { screen = 2; render(); }), new LinearLayout.LayoutParams(0, dp(62), 1));
        setContentView(root);
        if (pendingCallId != null && securePrefs.getToken() == null && screen == 3) label(content, "Arama notunu kaydetmek için CRM bağlantısı kurun.", 13, 0xFF85631F, false, 0, 0);
    }

    private void addSettings() {
        LinearLayout card = panel(content); label(card, "İzinler", 18, 0xFF17231F, true, 0, 4);
        boolean role = isDefaultDialer(); boolean callLog = checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED;
        boolean contacts = checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED;
        boolean writeContacts = checkSelfPermission(Manifest.permission.WRITE_CONTACTS) == PackageManager.PERMISSION_GRANTED;
        boolean notifications = Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        label(card, (role ? "✓" : "○") + "  Varsayılan telefon uygulaması\n" + (callLog ? "✓" : "○") + "  Çağrı geçmişi erişimi\n" + (contacts ? "✓" : "○") + "  Rehber kişileri\n" + (writeContacts ? "✓" : "○") + "  Rehbere müşteri kaydetme\n" + (notifications ? "✓" : "○") + "  Arama bildirimleri", 14, 0xFF52615B, false, 0, 10);
        Button permission = primaryButton(role && callLog && contacts && writeContacts && notifications ? "İzinleri kontrol et" : "Telefon izinlerini ayarla");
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
        if (!isDefaultDialer()) { Toast.makeText(this, "Önce Zen Telefon’u varsayılan telefon uygulaması seçin.", Toast.LENGTH_LONG).show(); return; }
        if (checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.READ_CALL_LOG}, permissionRequestCode);
        else requestContactsPermission();
    }

    private void requestContactsPermission() {
        if (checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, permissionRequestCode);
        else requestWriteContactsPermission();
    }

    private void requestWriteContactsPermission() {
        if (checkSelfPermission(Manifest.permission.WRITE_CONTACTS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.WRITE_CONTACTS}, permissionRequestCode);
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
            } else requestWriteContactsPermission();
        } else if (Manifest.permission.WRITE_CONTACTS.equals(permissions[0])) {
            if (pendingCallId != null && checkSelfPermission(Manifest.permission.WRITE_CONTACTS) == PackageManager.PERMISSION_GRANTED) reviewCall(pendingCallId);
            else requestNotificationPermission();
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
                runOnUiThread(() -> { screen = 0; Toast.makeText(this, "CRM’e bağlandı · " + user.optString("name"), Toast.LENGTH_LONG).show(); render(); if (pendingCallId != null) reviewCall(pendingCallId); });
            } catch (Exception e) { runOnUiThread(() -> accountStatus.setText(message(e))); }
        });
    }

    private void addDialpad() {
        LinearLayout area = new LinearLayout(this); area.setOrientation(LinearLayout.VERTICAL); area.setGravity(Gravity.CENTER_HORIZONTAL); area.setPadding(dp(12), dp(10), dp(12), dp(16)); content.addView(area, new LinearLayout.LayoutParams(-1, -2));
        label(area, "İsim veya numara", 14, 0xFF5F6368, false, 4, 4).setGravity(Gravity.CENTER);
        dialField = input("Numara girin", InputType.TYPE_CLASS_PHONE); dialField.setTextSize(30); dialField.setGravity(Gravity.CENTER); dialField.setPadding(dp(10), dp(12), dp(10), dp(12)); dialField.setBackground(ripple(Color.WHITE, 0xFFF1F3F4, 28)); area.addView(dialField, new LinearLayout.LayoutParams(-1, dp(66)));
        TextView contactsLink = label(area, "Rehberden kişi seç", 14, 0xFF1A73E8, true, 2, 8); contactsLink.setGravity(Gravity.CENTER); contactsLink.setOnClickListener(v -> { screen = 1; render(); });
        String[][] digits = {{"1", ""}, {"2", "ABC"}, {"3", "DEF"}, {"4", "GHI"}, {"5", "JKL"}, {"6", "MNO"}, {"7", "PQRS"}, {"8", "TUV"}, {"9", "WXYZ"}, {"*", ""}, {"0", "+"}, {"#", ""}};
        for (int rowIndex = 0; rowIndex < 4; rowIndex++) {
            LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER); area.addView(row);
            for (int col = 0; col < 3; col++) {
                String[] key = digits[rowIndex * 3 + col]; View keyView = dialKey(key[0], key[1]);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(68), 1); lp.setMargins(dp(5), dp(3), dp(5), dp(3)); row.addView(keyView, lp);
                keyView.setOnClickListener(v -> dialField.getText().insert(Math.max(0, dialField.getSelectionStart()), key[0]));
            }
        }
        LinearLayout actions = new LinearLayout(this); actions.setGravity(Gravity.CENTER); actions.setPadding(0, dp(10), 0, 0); area.addView(actions, new LinearLayout.LayoutParams(-1, dp(62)));
        Button clear = iconButton("⌫"); clear.setContentDescription("Numarayı temizle"); actions.addView(clear, new LinearLayout.LayoutParams(dp(58), dp(50)));
        clear.setOnClickListener(v -> { int n = dialField.getSelectionStart(); if (n > 0) dialField.getText().delete(n - 1, n); });
        Button call = callButton("☎", ""); LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(dp(68), dp(58)); cp.setMargins(dp(28), 0, dp(28), 0); actions.addView(call, cp);
        call.setContentDescription("Ara");
        call.setOnClickListener(v -> { String phone = dialField.getText().toString().trim(); if (phone.isEmpty()) return; if (checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) { pendingDialNumber = phone; requestPermissions(new String[]{Manifest.permission.CALL_PHONE}, permissionRequestCode); } else placeCall(phone); });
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

    private static final class PhoneContact {
        String id, name;
        final ArrayList<String> numbers = new ArrayList<>();
        PhoneContact(String id, String name) { this.id = id; this.name = name; }
    }

    private void addContacts() {
        if (checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            LinearLayout card = panel(content);
            label(card, "Rehberinizi görmek için izin verin", 18, 0xFF202124, true, 0, 6);
            label(card, "Kişileriniz bu telefonda kalır. Arama yapmak için seçtiğiniz numaralar kullanılır.", 14, 0xFF5F6368, false, 0, 10);
            Button allow = primaryButton("Rehber erişimine izin ver"); allow.setOnClickListener(v -> requestContactsPermission()); card.addView(allow); return;
        }
        EditText search = input("Kişilerde ara", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        search.setCompoundDrawablesWithIntrinsicBounds(android.R.drawable.ic_menu_search, 0, 0, 0); content.addView(search);
        contactRows = new LinearLayout(this); contactRows.setOrientation(LinearLayout.VERTICAL); content.addView(contactRows);
        contactCache = readContacts();
        renderContactRows("");
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) { }
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { renderContactRows(s.toString()); }
            @Override public void afterTextChanged(Editable e) { }
        });
    }

    private List<PhoneContact> readContacts() {
        Map<String, PhoneContact> grouped = new LinkedHashMap<>();
        String[] projection = {ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER};
        try (Cursor cursor = getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI, projection, null, null,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " COLLATE LOCALIZED ASC")) {
            if (cursor != null) while (cursor.moveToNext()) {
                String id = cursor.getString(0), name = cursor.getString(1), number = cursor.getString(2);
                if (id == null || name == null || name.trim().isEmpty()) continue;
                PhoneContact person = grouped.get(id);
                if (person == null) { person = new PhoneContact(id, name); grouped.put(id, person); }
                if (number != null && !number.trim().isEmpty() && !person.numbers.contains(number)) person.numbers.add(number);
            }
        } catch (SecurityException ignored) { }
        return new ArrayList<>(grouped.values());
    }

    private void renderContactRows(String query) {
        if (contactRows == null) return;
        contactRows.removeAllViews(); String term = query == null ? "" : query.trim().toLowerCase(java.util.Locale.forLanguageTag("tr-TR"));
        int count = 0;
        if (contactCache == null) contactCache = readContacts();
        for (PhoneContact person : contactCache) {
            String firstNumber = person.numbers.isEmpty() ? "" : person.numbers.get(0);
            if (!term.isEmpty() && !person.name.toLowerCase(java.util.Locale.forLanguageTag("tr-TR")).contains(term)
                    && !firstNumber.toLowerCase().contains(term)) continue;
            contactRows.addView(contactRow(person)); count++;
        }
        if (count == 0) label(contactRows, term.isEmpty() ? "Telefon numarası bulunan kişi yok." : "Eşleşen kişi bulunamadı.", 14, 0xFF5F6368, false, 18, 0);
    }

    private View contactRow(PhoneContact person) {
        LinearLayout row = new LinearLayout(this); row.setOrientation(LinearLayout.HORIZONTAL); row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(dp(6), dp(10), dp(6), dp(10)); row.setBackground(ripple(Color.TRANSPARENT, 0xFFEFF2F5, 20));
        TextView avatar = avatar(person.name); row.addView(avatar, new LinearLayout.LayoutParams(dp(48), dp(48)));
        LinearLayout details = new LinearLayout(this); details.setOrientation(LinearLayout.VERTICAL); details.setPadding(dp(14), 0, 0, 0); row.addView(details, new LinearLayout.LayoutParams(0, -2, 1));
        label(details, person.name, 16, 0xFF202124, false, 0, 2);
        label(details, person.numbers.isEmpty() ? "Telefon numarası yok" : person.numbers.get(0), 13, 0xFF5F6368, false, 0, 0);
        row.setOnClickListener(v -> chooseContactNumber(person)); return row;
    }

    private void chooseContactNumber(PhoneContact person) {
        if (person.numbers.isEmpty()) { Toast.makeText(this, "Bu kişide telefon numarası bulunmuyor.", Toast.LENGTH_SHORT).show(); return; }
        if (person.numbers.size() == 1) { showNumberActions(person.name, person.numbers.get(0)); return; }
        String[] items = person.numbers.toArray(new String[0]);
        new AlertDialog.Builder(this).setTitle(person.name + " · numara seçin").setItems(items, (dialog, which) -> showNumberActions(person.name, items[which])).setNegativeButton("İptal", null).show();
    }

    private void addCallLists() {
        EditText search = input("Arama geçmişinde ara", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES); content.addView(search);
        LinearLayout chips = new LinearLayout(this); chips.setGravity(Gravity.CENTER_VERTICAL); content.addView(chips);
        chips.addView(filterChip("Tümü", 0)); chips.addView(filterChip("Cevapsız", 1)); chips.addView(filterChip("Müşteri dışı", 2));
        historyRows = new LinearLayout(this); historyRows.setOrientation(LinearLayout.VERTICAL); content.addView(historyRows);
        renderHistoryRows("");
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) { }
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { renderHistoryRows(s.toString()); }
            @Override public void afterTextChanged(Editable e) { }
        });
    }

    private TextView filterChip(String text, int filter) {
        TextView chip = new TextView(this); chip.setText(text); chip.setTextSize(13); chip.setTextColor(historyFilter == filter ? 0xFF174EA6 : 0xFF3C4043); chip.setGravity(Gravity.CENTER); chip.setPadding(dp(14), dp(9), dp(14), dp(9)); chip.setBackground(ripple(historyFilter == filter ? 0xFFD3E3FD : 0xFFF1F3F4, 0xFFE8EAED, 22));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-2, dp(40)); p.setMargins(0, dp(8), dp(8), dp(10)); chip.setLayoutParams(p);
        chip.setOnClickListener(v -> { historyFilter = filter; render(); }); return chip;
    }

    private void renderHistoryRows(String query) {
        if (historyRows == null) return;
        historyRows.removeAllViews(); List<CallEntry> all = CallHistory.read(this, 100); String term = query == null ? "" : query.trim().toLowerCase(java.util.Locale.forLanguageTag("tr-TR")); int count = 0;
        for (CallEntry call : all) {
            boolean outside = localStore.isNonCustomer(call.id);
            if (historyFilter == 1 && !call.missed()) continue;
            if (historyFilter == 2 && !outside) continue;
            if (!term.isEmpty() && !call.number.toLowerCase().contains(term) && !call.cachedName.toLowerCase(java.util.Locale.forLanguageTag("tr-TR")).contains(term)) continue;
            historyRows.addView(callRow(call, outside, all)); count++;
        }
        if (count == 0) label(historyRows, "Bu arama listesinde kayıt bulunamadı.", 14, 0xFF5F6368, false, 18, 0);
    }

    private View callRow(CallEntry call, boolean outside, List<CallEntry> all) {
        LinearLayout row = new LinearLayout(this); row.setOrientation(LinearLayout.HORIZONTAL); row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(dp(6), dp(10), dp(6), dp(10)); row.setBackground(ripple(Color.TRANSPARENT, 0xFFEFF2F5, 20));
        String displayName = call.cachedName.trim().isEmpty() ? call.number : call.cachedName;
        row.addView(avatar(displayName), new LinearLayout.LayoutParams(dp(48), dp(48)));
        LinearLayout details = new LinearLayout(this); details.setOrientation(LinearLayout.VERTICAL); details.setPadding(dp(14), 0, dp(6), 0); row.addView(details, new LinearLayout.LayoutParams(0, -2, 1));
        label(details, displayName, 15, call.missed() ? 0xFFB3261E : 0xFF202124, false, 0, 2);
        String status = call.missed() ? "Cevapsız arama" : call.outgoing() ? "Giden arama" : "Gelen arama";
        label(details, status + " · " + DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(new Date(call.date)), 12, 0xFF5F6368, false, 0, 0);
        if (outside && call.missed()) label(details, CallHistory.returned(all, call) ? "Geri dönüş yapıldı" : "Geri dönüş bekliyor", 11, 0xFF5F6368, false, 3, 0);
        TextView callButton = new TextView(this); callButton.setText("☎"); callButton.setTextSize(19); callButton.setTextColor(0xFF5F6368); callButton.setGravity(Gravity.CENTER); callButton.setBackground(ripple(Color.TRANSPARENT, 0xFFE8EAED, 24)); row.addView(callButton, new LinearLayout.LayoutParams(dp(46), dp(46)));
        row.setOnClickListener(v -> showCallActions(call)); callButton.setOnClickListener(v -> placeCall(call.number)); return row;
    }

    private TextView avatar(String name) {
        String initials = "•"; if (name != null && !name.trim().isEmpty()) { String[] parts = name.trim().split("\\s+"); initials = parts[0].substring(0, 1).toUpperCase(java.util.Locale.forLanguageTag("tr-TR")); if (parts.length > 1) initials += parts[parts.length - 1].substring(0, 1).toUpperCase(java.util.Locale.forLanguageTag("tr-TR")); }
        TextView view = new TextView(this); view.setText(initials); view.setTextSize(15); view.setTextColor(0xFF174EA6); view.setGravity(Gravity.CENTER); view.setTypeface(null, Typeface.BOLD); view.setBackground(ripple(0xFFD3E3FD, 0xFFC2D7F7, 32)); return view;
    }

    private void showCallActions(CallEntry call) {
        showNumberActions(call.cachedName == null || call.cachedName.trim().isEmpty() ? call.number : call.cachedName, call.number);
    }

    private void showNumberActions(String name, String number) {
        String[] actions = {"Ara", "Numarayı kopyala", "Aramadan önce düzenle"};
        new AlertDialog.Builder(this).setTitle(name).setItems(actions, (dialog, which) -> {
            if (which == 0) placeCall(number);
            else if (which == 1) { ClipboardManager clipboard = getSystemService(ClipboardManager.class); if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("Telefon numarası", number)); Toast.makeText(this, "Numara kopyalandı.", Toast.LENGTH_SHORT).show(); }
            else editBeforeCall(number);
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
        if (securePrefs.getToken() == null) { screen = 3; render(); new AlertDialog.Builder(this).setTitle("CRM bağlantısı gerekli").setMessage("Aramayı müşteriyle eşleştirmek için Ayarlar’dan CRM’e bağlanın.").setPositiveButton("Tamam", (d,w) -> {}).show(); return; }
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
        new AlertDialog.Builder(this).setTitle("Yeni müşteri mi?").setMessage(call.number + " numarası rehberinizde ve CRM’de kayıtlı değil. Bu gelen arama yeni bir müşteriden mi geldi?").setPositiveButton("Yeni müşteri", (d,w) -> showCustomerForm(call)).setNegativeButton("Hayır, müşteri araması değil", (d,w) -> { localStore.mark(this, call.id, false); pendingCallId = null; render(); }).show();
    }

    private void showCustomerForm(CallEntry call) {
        if (checkSelfPermission(Manifest.permission.WRITE_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            pendingCallId = call.id;
            requestPermissions(new String[]{Manifest.permission.WRITE_CONTACTS}, permissionRequestCode);
            return;
        }
        LinearLayout form = new LinearLayout(this); form.setOrientation(LinearLayout.VERTICAL); form.setPadding(dp(8), dp(4), dp(8), 0);
        android.widget.Spinner kind = new android.widget.Spinner(this);
        kind.setAdapter(new android.widget.ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, new String[]{"Şahıs müşterisi", "Firma"})); form.addView(kind);
        EditText first = input("Ad *", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS); form.addView(first);
        EditText last = input("Soyad *", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS); form.addView(last);
        EditText company = input("Firma adı *", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES); form.addView(company); company.setVisibility(View.GONE);
        EditText contact = input("Yetkili kişi (isteğe bağlı)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS); form.addView(contact);
        EditText notes = input("Görüşme notu *", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES); notes.setMinLines(3); notes.setGravity(Gravity.TOP | Gravity.START); form.addView(notes);
        kind.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() { public void onItemSelected(android.widget.AdapterView<?> p, View v, int pos, long id) { boolean firm = pos == 1; first.setVisibility(firm ? View.GONE : View.VISIBLE); last.setVisibility(firm ? View.GONE : View.VISIBLE); company.setVisibility(firm ? View.VISIBLE : View.GONE); } public void onNothingSelected(android.widget.AdapterView<?> p) {} });
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("Yeni müşteri").setView(form).setPositiveButton("Kaydet", null).setNegativeButton("Vazgeç", (d,w) -> showUnknownNumber(call)).create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            boolean firm = kind.getSelectedItemPosition() == 1;
            String customerName = firm ? company.getText().toString().trim() : (first.getText().toString().trim() + " " + last.getText().toString().trim()).trim();
            if ((!firm && (first.getText().toString().trim().isEmpty() || last.getText().toString().trim().isEmpty())) || (firm && customerName.length() < 2)) { (firm ? company : first).setError("Bu alan zorunludur."); return; }
            String note = notes.getText().toString().trim(); if (call.answered() && note.isEmpty()) { notes.setError("Görüşme notunu yazın."); return; }
            dialog.dismiss(); reviewOpen = true;
            worker.execute(() -> { try { api.createCustomerCall(customerName, firm ? "FIRMA" : "SAHIS", contact.getText().toString(), call, note); runOnUiThread(() -> { boolean savedToContacts = saveLocalContact(call.number, customerName, firm); reviewOpen = false; localStore.mark(this, call.id, true); pendingCallId = null; Toast.makeText(this, savedToContacts ? "Müşteri CRM’e ve rehbere kaydedildi." : "Müşteri CRM’e kaydedildi; rehber kaydı eklenemedi.", Toast.LENGTH_LONG).show(); render(); }); }
                catch (Exception e) { runOnUiThread(() -> { reviewOpen = false; new AlertDialog.Builder(this).setTitle("Müşteri kaydedilemedi").setMessage(message(e)).setPositiveButton("Tekrar dene", (dd,ww) -> showCustomerForm(call)).setNegativeButton("Kapat", null).show(); }); } });
        })); dialog.show();
    }

    private boolean saveLocalContact(String phone, String name, boolean firm) {
        try {
            android.content.ContentProviderOperation.Builder raw = android.content.ContentProviderOperation.newInsert(android.provider.ContactsContract.RawContacts.CONTENT_URI).withValue(android.provider.ContactsContract.RawContacts.ACCOUNT_TYPE, null).withValue(android.provider.ContactsContract.RawContacts.ACCOUNT_NAME, null);
            ArrayList<android.content.ContentProviderOperation> ops = new ArrayList<>(); ops.add(raw.build());
            ops.add(android.content.ContentProviderOperation.newInsert(android.provider.ContactsContract.Data.CONTENT_URI).withValueBackReference(android.provider.ContactsContract.Data.RAW_CONTACT_ID, 0).withValue(android.provider.ContactsContract.Data.MIMETYPE, android.provider.ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE).withValue(android.provider.ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME, name).build());
            ops.add(android.content.ContentProviderOperation.newInsert(android.provider.ContactsContract.Data.CONTENT_URI).withValueBackReference(android.provider.ContactsContract.Data.RAW_CONTACT_ID, 0).withValue(android.provider.ContactsContract.Data.MIMETYPE, android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE).withValue(android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER, phone).withValue(android.provider.ContactsContract.CommonDataKinds.Phone.TYPE, android.provider.ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE).build());
            if (firm) ops.add(android.content.ContentProviderOperation.newInsert(android.provider.ContactsContract.Data.CONTENT_URI).withValueBackReference(android.provider.ContactsContract.Data.RAW_CONTACT_ID, 0).withValue(android.provider.ContactsContract.Data.MIMETYPE, android.provider.ContactsContract.CommonDataKinds.Organization.CONTENT_ITEM_TYPE).withValue(android.provider.ContactsContract.CommonDataKinds.Organization.COMPANY, name).build());
            getContentResolver().applyBatch(android.provider.ContactsContract.AUTHORITY, ops);
            return true;
        } catch (Exception e) { return false; }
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
    private LinearLayout panel(LinearLayout parent) { LinearLayout panel = new LinearLayout(this); panel.setOrientation(LinearLayout.VERTICAL); panel.setPadding(dp(18), dp(18), dp(18), dp(18)); panel.setBackground(ripple(Color.WHITE, 0xFFF8F9FA, 26)); LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2); params.bottomMargin = dp(12); parent.addView(panel, params); return panel; }
    private TextView label(LinearLayout parent, String value, int size, int color, boolean bold, int top, int bottom) { TextView view = new TextView(this); view.setText(value); view.setTextSize(size); view.setTextColor(color); if (bold) view.setTypeface(null, Typeface.BOLD); view.setPadding(0, dp(top), 0, dp(bottom)); parent.addView(view); return view; }
    private EditText input(String hint, int type) { EditText input = new EditText(this); input.setSingleLine(type != (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES)); input.setTextSize(15); input.setHint(hint); input.setInputType(type); input.setPadding(dp(12), dp(10), dp(12), dp(10)); input.setBackground(ripple(0xFFF4F6F5, 0xFFEBEFED, 12)); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2); lp.topMargin = dp(6); lp.bottomMargin = dp(4); input.setLayoutParams(lp); return input; }
    private Button primaryButton(String title) { Button b = button(title, Color.WHITE, 0xFF1A73E8, 14); b.setBackground(ripple(0xFF1A73E8, 0xFF1765CC, 24)); return b; }
    private Button plainButton(String title) { Button b = button(title, 0xFF3C4043, 0xFF3C4043, 13); b.setBackground(ripple(0xFFF1F3F4, 0xFFE8EAED, 18)); return b; }
    private Button iconButton(String title) { Button b = button(title, 0xFF5F6368, Color.WHITE, 20); b.setBackground(ripple(Color.WHITE, 0xFFF1F3F4, 28)); return b; }
    private Button callButton(String icon, String title) { Button b = button(title.isEmpty() ? icon : icon + "   " + title, Color.WHITE, 0xFF188038, 17); b.setBackground(ripple(0xFF188038, 0xFF137333, 32)); return b; }
    private Button button(String title, int textColor, int background, int size) { Button b = new Button(this); b.setText(title); b.setAllCaps(false); b.setTextColor(textColor); b.setTextSize(size); b.setMinHeight(dp(44)); b.setPadding(dp(10), dp(6), dp(10), dp(6)); b.setBackground(ripple(background, 0xFFE5EBE7, 14)); return b; }
    private android.graphics.drawable.Drawable ripple(int color, int pressedColor, int radius) { GradientDrawable normal = new GradientDrawable(); normal.setColor(color); normal.setCornerRadius(dp(radius)); GradientDrawable pressed = new GradientDrawable(); pressed.setColor(pressedColor); pressed.setCornerRadius(dp(radius)); return new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(0x331A73E8), normal, pressed); }

    private LinearLayout navItem(int iconRes, String title, boolean selected, Runnable action) {
        LinearLayout item = new LinearLayout(this); item.setOrientation(LinearLayout.VERTICAL); item.setGravity(Gravity.CENTER); item.setClickable(true); item.setFocusable(true);
        LinearLayout iconPill = new LinearLayout(this); iconPill.setGravity(Gravity.CENTER); iconPill.setBackground(ripple(selected ? 0xFFD3E3FD : Color.TRANSPARENT, 0xFFE8EAED, 24)); item.addView(iconPill, new LinearLayout.LayoutParams(dp(62), dp(32)));
        ImageView icon = new ImageView(this); icon.setImageResource(iconRes); icon.setColorFilter(selected ? 0xFF174EA6 : 0xFF5F6368); iconPill.addView(icon, new LinearLayout.LayoutParams(dp(22), dp(22)));
        TextView caption = new TextView(this); caption.setText(title); caption.setTextSize(11); caption.setTextColor(selected ? 0xFF174EA6 : 0xFF5F6368); caption.setGravity(Gravity.CENTER); if (selected) caption.setTypeface(null, Typeface.BOLD); caption.setPadding(0, dp(3), 0, 0); item.addView(caption);
        item.setOnClickListener(v -> action.run()); item.setContentDescription(title); return item;
    }

    private View dialKey(String digit, String letters) {
        LinearLayout key = new LinearLayout(this); key.setOrientation(LinearLayout.VERTICAL); key.setGravity(Gravity.CENTER); key.setBackground(ripple(0xFFF1F3F4, 0xFFE8EAED, 36)); key.setContentDescription(digit + " " + letters);
        TextView number = new TextView(this); number.setText(digit); number.setTextSize(25); number.setTextColor(0xFF202124); number.setGravity(Gravity.CENTER); key.addView(number);
        TextView subtitle = new TextView(this); subtitle.setText(letters); subtitle.setTextSize(9); subtitle.setTextColor(0xFF5F6368); subtitle.setLetterSpacing(0.16f); subtitle.setGravity(Gravity.CENTER); key.addView(subtitle, new LinearLayout.LayoutParams(-1, dp(13)));
        return key;
    }
}

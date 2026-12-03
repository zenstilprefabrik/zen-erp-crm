package com.zenstil.crmphone;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class SecureStore {
    private static final String PREF = "crm-call-intake-v1";
    private static final String ALIAS = "crm-call-intake-keystore-v1";
    private final SharedPreferences prefs;

    SecureStore(Context context) { prefs = context.getSharedPreferences(PREF, Context.MODE_PRIVATE); }

    synchronized JSONArray profiles() {
        try { return new JSONArray(readEncrypted("profiles", "[]")); }
        catch (Exception e) { return new JSONArray(); }
    }

    synchronized JSONObject profile(String id) {
        JSONArray all = profiles();
        for (int i = 0; i < all.length(); i++) {
            JSONObject item = all.optJSONObject(i);
            if (item != null && id.equals(item.optString("id"))) return item;
        }
        return null;
    }

    synchronized JSONObject activeProfile() {
        String id = prefs.getString("active_profile", null);
        return id == null ? null : profile(id);
    }

    synchronized void saveProfile(JSONObject item, boolean select) throws Exception {
        JSONArray old = profiles(); JSONArray next = new JSONArray(); boolean replaced = false;
        for (int i = 0; i < old.length(); i++) {
            JSONObject current = old.optJSONObject(i);
            if (current != null && current.optString("id").equals(item.optString("id"))) { next.put(item); replaced = true; }
            else if (current != null) next.put(current);
        }
        if (!replaced) next.put(item);
        writeEncrypted("profiles", next.toString());
        if (select) prefs.edit().putString("active_profile", item.optString("id")).apply();
    }

    synchronized void selectProfile(String id) { prefs.edit().putString("active_profile", id).apply(); }

    synchronized void deleteProfile(String id) throws Exception {
        JSONArray old = profiles(); JSONArray next = new JSONArray();
        for (int i = 0; i < old.length(); i++) {
            JSONObject item = old.optJSONObject(i);
            if (item != null && !item.optString("id").equals(id)) next.put(item);
        }
        writeEncrypted("profiles", next.toString());
        if (id.equals(prefs.getString("active_profile", null))) prefs.edit().remove("active_profile").apply();
        JSONArray calls = pendingCalls(); JSONArray kept = new JSONArray();
        for (int i = 0; i < calls.length(); i++) { JSONObject call = calls.optJSONObject(i); if (call != null && !id.equals(call.optString("profileId"))) kept.put(call); }
        writeEncrypted("pending_calls", kept.toString());
    }

    synchronized JSONObject pendingCall(String id) {
        JSONArray all = pendingCalls();
        for (int i = 0; i < all.length(); i++) { JSONObject call = all.optJSONObject(i); if (call != null && id.equals(call.optString("id"))) return call; }
        return null;
    }

    synchronized JSONArray pendingCalls() {
        try { return new JSONArray(readEncrypted("pending_calls", "[]")); }
        catch (Exception e) { return new JSONArray(); }
    }

    synchronized void savePendingCall(JSONObject call) throws Exception {
        JSONArray old = pendingCalls(); JSONArray next = new JSONArray(); boolean replaced = false;
        for (int i = 0; i < old.length(); i++) {
            JSONObject item = old.optJSONObject(i);
            if (item != null && item.optString("id").equals(call.optString("id"))) { next.put(call); replaced = true; }
            else if (item != null) next.put(item);
        }
        if (!replaced) next.put(call);
        writeEncrypted("pending_calls", next.toString());
    }

    synchronized void removePendingCall(String id) {
        JSONArray old = pendingCalls(); JSONArray next = new JSONArray();
        for (int i = 0; i < old.length(); i++) { JSONObject item = old.optJSONObject(i); if (item != null && !item.optString("id").equals(id)) next.put(item); }
        try { writeEncrypted("pending_calls", next.toString()); } catch (Exception ignored) { }
    }

    synchronized JSONObject activeCall() {
        try { String raw = readEncrypted("active_call", null); return raw == null ? null : new JSONObject(raw); }
        catch (Exception e) { return null; }
    }
    synchronized void setActiveCall(JSONObject call) {
        try { if (call == null) writeEncrypted("active_call", null); else writeEncrypted("active_call", call.toString()); }
        catch (Exception ignored) { }
    }

    static String newId() { return UUID.randomUUID().toString(); }

    private String readEncrypted(String key, String fallback) throws Exception {
        String ivText = prefs.getString(key + "_iv", null), dataText = prefs.getString(key + "_data", null);
        if (ivText == null || dataText == null) return fallback;
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, secretKey(), new GCMParameterSpec(128, Base64.decode(ivText, Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(dataText, Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    private void writeEncrypted(String key, String value) throws Exception {
        if (value == null) { prefs.edit().remove(key + "_iv").remove(key + "_data").apply(); return; }
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, secretKey());
        byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        prefs.edit().putString(key + "_iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP)).putString(key + "_data", Base64.encodeToString(encrypted, Base64.NO_WRAP)).apply();
    }

    private SecretKey secretKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());
        return generator.generateKey();
    }
}

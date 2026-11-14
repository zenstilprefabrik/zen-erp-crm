package com.zenstil.zencrmphone;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class SecurePrefs {
    private static final String PREF = "zen-phone-settings";
    private static final String ALIAS = "zen-phone-session-v1";
    private final SharedPreferences prefs;
    SecurePrefs(Context context) { prefs = context.getSharedPreferences(PREF, Context.MODE_PRIVATE); }
    String getUrl() { return prefs.getString("url", ""); }
    void setUrl(String value) { prefs.edit().putString("url", value).apply(); }
    String getEmail() { return prefs.getString("email", ""); }
    void setEmail(String value) { prefs.edit().putString("email", value).apply(); }
    void saveToken(String token) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = cipher.getIV(); byte[] encrypted = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
            prefs.edit().putString("token_iv", Base64.encodeToString(iv, Base64.NO_WRAP)).putString("token", Base64.encodeToString(encrypted, Base64.NO_WRAP)).apply();
        } catch (Exception e) { throw new IllegalStateException("Oturum güvenli biçimde saklanamadı.", e); }
    }
    String getToken() {
        try {
            String value = prefs.getString("token", null), iv = prefs.getString("token_iv", null);
            if (value == null || iv == null) return null;
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            return new String(cipher.doFinal(Base64.decode(value, Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception e) { clearToken(); return null; }
    }
    void clearToken() { prefs.edit().remove("token").remove("token_iv").apply(); }
    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());
        return generator.generateKey();
    }
}

package com.zenstil.zenphone;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

final class MobileApi {
    private final SecurePrefs prefs;
    MobileApi(Context context) { prefs = new SecurePrefs(context); }

    static final class ApiException extends Exception {
        final int code;
        ApiException(int code, String message) { super(message); this.code = code; }
    }

    static void validateBaseUrl(String input) throws Exception {
        URL url = new URL(input.trim());
        String scheme = url.getProtocol().toLowerCase();
        if (!scheme.equals("https") && !scheme.equals("http")) throw new IllegalArgumentException("Adres https:// ile başlamalıdır.");
        if (url.getUserInfo() != null || url.getQuery() != null || url.getRef() != null) throw new IllegalArgumentException("Sunucu adresinde kullanıcı bilgisi veya ek parametre bulunamaz.");
        if (scheme.equals("http")) {
            String host = url.getHost().toLowerCase();
            boolean privateIp = host.matches("10(?:\\.\\d{1,3}){3}") || host.matches("192\\.168(?:\\.\\d{1,3}){2}") || host.matches("172\\.(1[6-9]|2\\d|3[01])(?:\\.\\d{1,3}){2}") || host.equals("localhost") || host.endsWith(".local");
            if (!privateIp) throw new IllegalArgumentException("Güvenli bağlantı için https kullanın. http yalnızca yerel şirket ağına izinlidir.");
        }
    }

    JSONObject login(String baseUrl, String email, String password) throws Exception {
        validateBaseUrl(baseUrl);
        JSONObject body = new JSONObject().put("email", email.trim()).put("password", password);
        JSONObject response = request(baseUrl, "/api/mobile/login", null, body);
        prefs.setUrl(trim(baseUrl)); prefs.setEmail(email.trim()); prefs.saveToken(response.getString("accessToken"));
        return response.getJSONObject("user");
    }

    JSONObject lookup(String phone) throws Exception { return request(prefs.getUrl(), "/api/mobile/customer?phone=" + java.net.URLEncoder.encode(phone, StandardCharsets.UTF_8), token(), null); }
    JSONObject createCustomer(String name, String contact, String phone, String email, String city) throws Exception {
        JSONObject body = new JSONObject().put("name", name.trim()).put("type", "FIRMA").put("contactName", contact.trim()).put("phone", phone).put("email", email.trim()).put("city", city.trim()).put("category", "POTANSIYEL").put("status", "GORUSULUYOR");
        return request(prefs.getUrl(), "/api/customers", token(), body).getJSONObject("customer");
    }
    JSONObject createCustomerCall(String name, String type, String contact, CallEntry call, String notes) throws Exception {
        JSONObject body = new JSONObject().put("name", name.trim()).put("type", type).put("contactName", contact.trim())
                .put("phone", call.number).put("notes", notes.trim()).put("happenedAt", java.time.Instant.ofEpochMilli(call.date).toString())
                .put("answered", call.answered()).put("durationSeconds", call.durationSeconds);
        return request(prefs.getUrl(), "/api/mobile/customer", token(), body);
    }
    JSONObject saveCall(String customerId, CallEntry call, String notes, boolean followUp) throws Exception {
        JSONObject body = new JSONObject().put("customerId", customerId).put("phone", call.number).put("happenedAt", java.time.Instant.ofEpochMilli(call.date).toString()).put("direction", call.outgoing() ? "GIDEN" : "GELEN").put("answered", call.answered()).put("durationSeconds", call.durationSeconds).put("createFollowUp", followUp);
        if (notes != null && !notes.trim().isEmpty()) body.put("notes", notes.trim());
        return request(prefs.getUrl(), "/api/mobile/calls", token(), body);
    }

    private String token() throws ApiException { String value = prefs.getToken(); if (value == null) throw new ApiException(401, "CRM bağlantınızın süresi doldu. Yeniden giriş yapın."); return value; }
    private static String trim(String value) { return value.trim().replaceAll("/+$", ""); }

    private static JSONObject request(String baseUrl, String path, String token, JSONObject body) throws Exception {
        validateBaseUrl(baseUrl);
        HttpURLConnection connection = (HttpURLConnection) new URL(trim(baseUrl) + path).openConnection();
        connection.setConnectTimeout(12000); connection.setReadTimeout(15000); connection.setRequestMethod(body == null ? "GET" : "POST");
        connection.setRequestProperty("Accept", "application/json");
        if (token != null) connection.setRequestProperty("Authorization", "Bearer " + token);
        if (body != null) {
            connection.setDoOutput(true); connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            try (OutputStream out = connection.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
        }
        int code = connection.getResponseCode();
        InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
        String payload = read(stream);
        connection.disconnect();
        JSONObject json = payload.trim().isEmpty() ? new JSONObject() : new JSONObject(payload);
        if (code < 200 || code >= 300) throw new ApiException(code, json.optString("message", "CRM bağlantısı kurulamadı."));
        return json;
    }
    private static String read(InputStream input) throws Exception {
        if (input == null) return "";
        try (InputStream in = input; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096]; int count;
            while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}

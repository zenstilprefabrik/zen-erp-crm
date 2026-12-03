package com.zenstil.crmphone;

import android.net.Uri;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;

final class MobileApi {
    static final class ApiException extends Exception {
        final int status;
        final JSONObject body;
        ApiException(int status, JSONObject body) { super(body.optString("message", "CRM bağlantısı kurulamadı.")); this.status = status; this.body = body; }
    }

    static String normalizeBaseUrl(String value) throws Exception {
        String input = value.trim().replaceAll("/+$", "");
        URL url = new URL(input);
        String scheme = url.getProtocol().toLowerCase();
        if (!scheme.equals("https") && !scheme.equals("http")) throw new IllegalArgumentException("Sunucu adresi https:// ile başlamalıdır.");
        if (url.getUserInfo() != null || url.getQuery() != null || url.getRef() != null || (url.getPath() != null && !url.getPath().isEmpty() && !"/".equals(url.getPath()))) throw new IllegalArgumentException("Yalnızca sunucunun ana adresini girin; ek yol veya parametre kullanmayın.");
        if (scheme.equals("http")) {
            String host = url.getHost().toLowerCase();
            boolean privateIp = host.matches("10(?:\\.\\d{1,3}){3}") || host.matches("192\\.168(?:\\.\\d{1,3}){2}") || host.matches("172\\.(1[6-9]|2\\d|3[01])(?:\\.\\d{1,3}){2}") || host.equals("localhost") || host.endsWith(".local");
            if (!privateIp) throw new IllegalArgumentException("İnternet üzerinden HTTPS kullanın. HTTP yalnızca yerel şirket ağına açıktır.");
        }
        return input;
    }

    static JSONObject findTenant(String baseUrl, String slug) throws Exception {
        return request(baseUrl, "/api/mobile/tenant?slug=" + URLEncoder.encode(slug.trim(), "UTF-8"), null, null);
    }

    static JSONObject login(String baseUrl, String tenantSlug, String email, String password) throws Exception {
        JSONObject body = new JSONObject().put("tenantSlug", tenantSlug.trim()).put("email", email.trim()).put("password", password);
        return request(baseUrl, "/api/mobile/login", null, body);
    }

    static JSONObject lookup(JSONObject profile, String phone) throws Exception {
        return request(profile.getString("server"), "/api/mobile/call-intake?phone=" + URLEncoder.encode(phone, "UTF-8"), profile.getString("token"), null);
    }

    static JSONObject saveIntake(JSONObject profile, JSONObject call, JSONObject customer, String firstName, String lastName, String company, String notes) throws Exception {
        JSONObject body = new JSONObject()
                .put("phone", call.getString("phone"))
                .put("happenedAt", Instant.ofEpochMilli(call.getLong("dateMillis")).toString())
                .put("durationSeconds", call.optInt("durationSeconds"))
                .put("answered", call.optBoolean("answered"))
                .put("notes", notes.trim());
        if (customer != null) body.put("customerId", customer.getString("id"));
        else body.put("firstName", firstName.trim()).put("lastName", lastName.trim()).put("companyName", company.trim());
        return request(profile.getString("server"), "/api/mobile/call-intake", profile.getString("token"), body);
    }

    static JSONObject request(String baseUrl, String path, String token, JSONObject body) throws Exception {
        String root = normalizeBaseUrl(baseUrl);
        HttpURLConnection connection = (HttpURLConnection) new URL(root + path).openConnection();
        connection.setConnectTimeout(12000); connection.setReadTimeout(15000); connection.setRequestMethod(body == null ? "GET" : "POST");
        connection.setRequestProperty("Accept", "application/json");
        if (token != null) connection.setRequestProperty("Authorization", "Bearer " + token);
        if (body != null) {
            connection.setDoOutput(true); connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            try (OutputStream out = connection.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
        }
        int status = connection.getResponseCode();
        InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
        String payload = read(stream); connection.disconnect();
        JSONObject result = payload.trim().isEmpty() ? new JSONObject() : new JSONObject(payload);
        if (status < 200 || status >= 300) throw new ApiException(status, result);
        return result;
    }

    private static String read(InputStream input) throws Exception {
        if (input == null) return "";
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096]; int length;
            while ((length = stream.read(buffer)) != -1) output.write(buffer, 0, length);
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}

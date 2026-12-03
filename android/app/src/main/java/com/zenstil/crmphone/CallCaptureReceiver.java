package com.zenstil.crmphone;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.provider.CallLog;
import android.telephony.TelephonyManager;

import org.json.JSONObject;

final class CallCaptureReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || !TelephonyManager.ACTION_PHONE_STATE_CHANGED.equals(intent.getAction())) return;
        String state = intent.getStringExtra(TelephonyManager.EXTRA_STATE);
        if (state == null) return;
        String number = intent.hasExtra(TelephonyManager.EXTRA_INCOMING_NUMBER) ? intent.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER) : null;
        SecureStore store = new SecureStore(context);
        if (TelephonyManager.EXTRA_STATE_RINGING.equals(state)) {
            JSONObject active = store.activeCall();
            try {
                if (active == null) {
                    JSONObject profile = store.activeProfile();
                    active = new JSONObject().put("id", SecureStore.newId()).put("startedAt", System.currentTimeMillis()).put("answered", false).put("profileId", profile == null ? "" : profile.optString("id"));
                }
                if (number != null && !number.trim().isEmpty()) active.put("phone", number.trim());
                store.setActiveCall(active);
            } catch (Exception ignored) { }
            return;
        }
        if (TelephonyManager.EXTRA_STATE_OFFHOOK.equals(state)) {
            JSONObject active = store.activeCall();
            if (active != null) try { active.put("answered", true); store.setActiveCall(active); } catch (Exception ignored) { }
            return;
        }
        if (!TelephonyManager.EXTRA_STATE_IDLE.equals(state)) return;
        JSONObject active = store.activeCall();
        if (active == null) return;
        store.setActiveCall(null);
        try {
            JSONObject call = findCall(context, active);
            store.savePendingCall(call);
            IntakeNotification.post(context, call);
        } catch (Exception ignored) { }
    }

    private JSONObject findCall(Context context, JSONObject active) throws Exception {
        long startedAt = active.optLong("startedAt", System.currentTimeMillis());
        String capturedNumber = active.optString("phone", "");
        long date = startedAt; long duration = 0; String number = capturedNumber; int type = CallLog.Calls.INCOMING_TYPE;
        if (context.checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED) {
            String[] projection = { CallLog.Calls.NUMBER, CallLog.Calls.DATE, CallLog.Calls.DURATION, CallLog.Calls.TYPE };
            String selection = CallLog.Calls.DATE + " >= ? AND " + CallLog.Calls.TYPE + " IN (?,?,?)";
            String[] args = { String.valueOf(Math.max(0, startedAt - 120_000L)), String.valueOf(CallLog.Calls.INCOMING_TYPE), String.valueOf(CallLog.Calls.MISSED_TYPE), String.valueOf(CallLog.Calls.REJECTED_TYPE) };
            try (Cursor cursor = context.getContentResolver().query(CallLog.Calls.CONTENT_URI, projection, selection, args, CallLog.Calls.DATE + " DESC")) {
                if (cursor != null) {
                    while (cursor.moveToNext()) {
                        String candidate = cursor.getString(0);
                        if (!capturedNumber.isEmpty() && !samePhone(capturedNumber, candidate)) continue;
                        number = candidate == null || candidate.trim().isEmpty() ? capturedNumber : candidate;
                        date = cursor.getLong(1); duration = cursor.getLong(2); type = cursor.getInt(3); break;
                    }
                }
            }
        }
        String resolved = number == null || number.trim().isEmpty() ? "" : number.trim();
        return new JSONObject().put("id", active.optString("id", SecureStore.newId()))
                .put("profileId", active.optString("profileId", ""))
                .put("phone", resolved)
                .put("dateMillis", date)
                .put("durationSeconds", duration)
                .put("answered", Boolean.TRUE.equals(active.optBoolean("answered")) || duration > 0)
                .put("callType", type);
    }

    private boolean samePhone(String a, String b) {
        if (b == null) return false;
        String left = a.replaceAll("\\D", ""); String right = b.replaceAll("\\D", "");
        if (left.length() > 10) left = left.substring(left.length() - 10);
        if (right.length() > 10) right = right.substring(right.length() - 10);
        return left.equals(right);
    }
}

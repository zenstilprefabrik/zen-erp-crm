package com.zenstil.zencrmphone;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.provider.CallLog;

import java.util.ArrayList;
import java.util.List;

final class CallHistory {
    private CallHistory() {}

    static List<CallEntry> read(Context context, int limit) {
        List<CallEntry> result = new ArrayList<>();
        if (context.checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) return result;
        String[] columns = { CallLog.Calls._ID, CallLog.Calls.NUMBER, CallLog.Calls.DATE, CallLog.Calls.DURATION, CallLog.Calls.TYPE, CallLog.Calls.CACHED_NAME };
        try (Cursor cursor = context.getContentResolver().query(CallLog.Calls.CONTENT_URI, columns, null, null, CallLog.Calls.DATE + " DESC LIMIT " + Math.max(1, Math.min(limit, 200)))) {
            if (cursor == null) return result;
            int id = cursor.getColumnIndexOrThrow(CallLog.Calls._ID);
            int number = cursor.getColumnIndexOrThrow(CallLog.Calls.NUMBER);
            int date = cursor.getColumnIndexOrThrow(CallLog.Calls.DATE);
            int duration = cursor.getColumnIndexOrThrow(CallLog.Calls.DURATION);
            int type = cursor.getColumnIndexOrThrow(CallLog.Calls.TYPE);
            int name = cursor.getColumnIndex(CallLog.Calls.CACHED_NAME);
            while (cursor.moveToNext()) result.add(new CallEntry(cursor.getString(id), cursor.getString(number), cursor.getLong(date), cursor.getLong(duration), cursor.getInt(type), name < 0 ? "" : cursor.getString(name)));
        } catch (SecurityException ignored) { }
        return result;
    }

    static CallEntry find(Context context, String id) {
        for (CallEntry entry : read(context, 100)) if (entry.id.equals(id)) return entry;
        return null;
    }

    static String normalized(String value) {
        String digits = value == null ? "" : value.replaceAll("\\D", "");
        if (digits.startsWith("0090")) digits = digits.substring(4);
        else if (digits.startsWith("90") && digits.length() > 10) digits = digits.substring(2);
        else if (digits.startsWith("0") && digits.length() > 10) digits = digits.substring(1);
        return digits.length() > 10 ? digits.substring(digits.length() - 10) : digits;
    }

    static boolean returned(List<CallEntry> all, CallEntry missed) {
        String normalized = normalized(missed.number);
        for (CallEntry candidate : all) if (candidate.outgoing() && candidate.date > missed.date && normalized(candidate.number).equals(normalized)) return true;
        return false;
    }
}

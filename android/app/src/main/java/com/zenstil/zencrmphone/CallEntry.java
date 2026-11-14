package com.zenstil.zencrmphone;

final class CallEntry {
    final String id;
    final String number;
    final long date;
    final long durationSeconds;
    final int type;
    final String cachedName;

    CallEntry(String id, String number, long date, long durationSeconds, int type, String cachedName) {
        this.id = id;
        this.number = number == null || number.trim().isEmpty() ? "Gizli numara" : number;
        this.date = date;
        this.durationSeconds = durationSeconds;
        this.type = type;
        this.cachedName = cachedName == null ? "" : cachedName;
    }

    boolean answered() { return durationSeconds > 0 && (type == android.provider.CallLog.Calls.INCOMING_TYPE || type == android.provider.CallLog.Calls.OUTGOING_TYPE); }
    boolean outgoing() { return type == android.provider.CallLog.Calls.OUTGOING_TYPE; }
    boolean missed() { return type == android.provider.CallLog.Calls.MISSED_TYPE || type == android.provider.CallLog.Calls.REJECTED_TYPE; }
}

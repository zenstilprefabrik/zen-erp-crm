package com.zenstil.zencrmphone;

import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

final class LocalCallStore extends SQLiteOpenHelper {
    private static final String DB = "local-call-review.db";
    LocalCallStore(Context context) { super(context, DB, null, 1); }
    @Override public void onCreate(SQLiteDatabase db) { db.execSQL("CREATE TABLE decision (call_id TEXT PRIMARY KEY, customer INTEGER NOT NULL, reviewed_at INTEGER NOT NULL)"); }
    @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) { }
    synchronized void mark(Context context, String callId, boolean customer) {
        if (callId == null || callId.trim().isEmpty()) return;
        getWritableDatabase().execSQL("INSERT OR REPLACE INTO decision(call_id, customer, reviewed_at) VALUES(?,?,?)", new Object[]{callId, customer ? 1 : 0, System.currentTimeMillis()});
    }
    synchronized boolean isNonCustomer(String callId) {
        try (android.database.Cursor c = getReadableDatabase().rawQuery("SELECT customer FROM decision WHERE call_id=?", new String[]{callId})) { return c.moveToFirst() && c.getInt(0) == 0; }
    }
    synchronized boolean isReviewed(String callId) {
        try (android.database.Cursor c = getReadableDatabase().rawQuery("SELECT 1 FROM decision WHERE call_id=?", new String[]{callId})) { return c.moveToFirst(); }
    }
}

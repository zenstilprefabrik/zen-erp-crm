package com.zenstil.crmphone;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class CallActionReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || !IntakeNotification.ACTION_NOT_CUSTOMER.equals(intent.getAction())) return;
        String id = intent.getStringExtra(IntakeNotification.EXTRA_CALL_ID);
        if (id == null || id.trim().isEmpty()) return;
        new SecureStore(context).removePendingCall(id);
        IntakeNotification.cancel(context, id);
    }
}

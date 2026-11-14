package com.zenstil.zencrmphone;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class CallActionReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if ("ANSWER".equals(intent.getAction()) && ZenInCallService.activeCall != null) ZenInCallService.activeCall.answer(android.telecom.VideoProfile.STATE_AUDIO_ONLY);
        if ("DECLINE".equals(intent.getAction()) && ZenInCallService.activeCall != null) ZenInCallService.activeCall.disconnect();
    }
}

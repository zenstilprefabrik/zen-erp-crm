package com.zenstil.zenphone;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.telecom.Call;
import android.telecom.CallAudioState;
import android.telecom.Call.Details;
import android.telecom.InCallService;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

public final class ZenInCallService extends InCallService {
    static volatile Call activeCall;
    static volatile ZenInCallService instance;
    static volatile boolean muted;
    static volatile boolean speakerOn;
    private final List<Call> tracked = new CopyOnWriteArrayList<>();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final java.util.Set<Call> finished = java.util.Collections.newSetFromMap(new java.util.concurrent.ConcurrentHashMap<>());

    @Override public void onCreate() { super.onCreate(); instance = this; }
    @Override public void onDestroy() { if (instance == this) instance = null; super.onDestroy(); }
    static void toggleMute() { ZenInCallService service = instance; if (service != null) { muted = !muted; service.setMuted(muted); } }
    static void toggleSpeaker() { ZenInCallService service = instance; if (service != null) { speakerOn = !speakerOn; service.setAudioRoute(speakerOn ? CallAudioState.ROUTE_SPEAKER : CallAudioState.ROUTE_EARPIECE); } }
    @Override public void onMuteStateChanged(boolean isMuted) { super.onMuteStateChanged(isMuted); muted = isMuted; }

    @Override public void onCallAdded(Call call) {
        super.onCallAdded(call); tracked.add(call); activeCall = call;
        call.registerCallback(new Call.Callback() {
            @Override public void onStateChanged(Call changed, int state) {
                activeCall = changed;
                if (state == Call.STATE_RINGING || state == Call.STATE_ACTIVE || state == Call.STATE_DIALING || state == Call.STATE_HOLDING) openInCall(changed);
                if (state == Call.STATE_DISCONNECTED) finishCall(changed);
            }
            @Override public void onDetailsChanged(Call changed, Details details) { activeCall = changed; }
            @Override public void onCallDestroyed(Call changed) { finishCall(changed); tracked.remove(changed); if (activeCall == changed) activeCall = tracked.isEmpty() ? null : tracked.get(tracked.size()-1); }
        });
        openInCall(call);
    }

    @Override public void onCallRemoved(Call call) {
        super.onCallRemoved(call); finishCall(call); tracked.remove(call);
        if (activeCall == call) activeCall = tracked.isEmpty() ? null : tracked.get(tracked.size()-1);
    }

    private void finishCall(Call call) {
        if (!finished.add(call)) return;
        handler.postDelayed(() -> {
            String number = number(call); if (number == null || number.trim().isEmpty()) return;
            long minTime = Math.max(0, call.getDetails().getCreationTimeMillis() - 60_000L);
            CallEntry found = null;
            for (CallEntry entry : CallHistory.read(this, 100)) {
                if (CallHistory.normalized(entry.number).equals(CallHistory.normalized(number)) && entry.date >= minTime) { found = entry; break; }
            }
            if (found != null && !found.outgoing() && CallHistory.normalized(found.number).length() >= 7
                    && (found.cachedName == null || found.cachedName.trim().isEmpty())) promptAfterCall(found);
        }, 2200L);
    }

    private String number(Call call) {
        try { return call.getDetails().getHandle() == null ? "" : call.getDetails().getHandle().getSchemeSpecificPart(); }
        catch (Exception e) { return ""; }
    }

    private void openInCall(Call call) {
        Intent intent = new Intent(this, InCallActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        try { startActivity(intent); } catch (RuntimeException ignored) { }
        if (call.getState() == Call.STATE_RINGING) notifyCall("Gelen arama", number(call), intent, "incoming");
    }

    private void promptAfterCall(CallEntry call) {
        Intent intent = new Intent(this, MainActivity.class).putExtra("reviewCallId", call.id)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        try { startActivity(intent); } catch (RuntimeException ignored) { }
        notifyCall("Arama tamamlandı", call.number, intent, "postcall-" + call.id);
    }

    private void notifyCall(String title, String text, Intent content, String key) {
        NotificationManager manager = getSystemService(NotificationManager.class); if (manager == null) return;
        String channel = "zen-phone-calls";
        if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(channel) == null) manager.createNotificationChannel(new NotificationChannel(channel, "Telefon aramaları", NotificationManager.IMPORTANCE_HIGH));
        PendingIntent pending = PendingIntent.getActivity(this, key.hashCode(), content, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, channel) : new Notification.Builder(this);
        Notification notification = builder.setSmallIcon(android.R.drawable.sym_action_call).setContentTitle(title).setContentText(text)
                .setCategory(Notification.CATEGORY_CALL).setPriority(Notification.PRIORITY_MAX).setAutoCancel(true).setContentIntent(pending)
                .setFullScreenIntent(pending, true).build();
        manager.notify(key, key.hashCode(), notification);
    }

    @Override public void onCallAudioStateChanged(CallAudioState audioState) { super.onCallAudioStateChanged(audioState); muted = audioState.isMuted(); speakerOn = audioState.getRoute() == CallAudioState.ROUTE_SPEAKER; }
}

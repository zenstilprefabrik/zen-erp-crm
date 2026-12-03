package com.zenstil.crmphone;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONObject;

final class IntakeNotification {
    private static final String CHANNEL = "crm-incoming-call-intake";
    static final String EXTRA_CALL_ID = "call_id";
    static final String ACTION_NOT_CUSTOMER = "com.zenstil.crmphone.NOT_CUSTOMER";

    static void post(Context context, JSONObject call) {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL) == null) manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Gelen müşteri araması", NotificationManager.IMPORTANCE_HIGH));
        String id = call.optString("id"); int notificationId = id.hashCode();
        Intent open = new Intent(context, CallReviewActivity.class).putExtra(EXTRA_CALL_ID, id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(context, notificationId, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent decline = new Intent(context, CallActionReceiver.class).setAction(ACTION_NOT_CUSTOMER).putExtra(EXTRA_CALL_ID, id);
        PendingIntent notCustomer = PendingIntent.getBroadcast(context, notificationId ^ 0x40, decline, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String phone = call.optString("phone", "Gizli numara");
        String company = call.optString("companyName", "");
        String body = (company.isEmpty() ? "" : company + " · ") + phone + " numarası sizi aradı.";
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(context, CHANNEL) : new Notification.Builder(context);
        Notification notification = builder.setSmallIcon(android.R.drawable.sym_action_call)
                .setContentTitle("Bu arayan müşteri mi?")
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setCategory(Notification.CATEGORY_CALL)
                .setAutoCancel(true)
                .setContentIntent(content)
                .addAction(android.R.drawable.ic_menu_edit, "Evet, müşteri", content)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Hayır", notCustomer)
                .build();
        manager.notify(notificationId, notification);
    }

    static void cancel(Context context, String id) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null && id != null) manager.cancel(id.hashCode());
    }
}

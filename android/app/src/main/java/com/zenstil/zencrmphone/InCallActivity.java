package com.zenstil.zencrmphone;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.telecom.Call;
import android.telecom.VideoProfile;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class InCallActivity extends Activity {
    private LinearLayout root;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        render();
    }
    @Override protected void onResume() { super.onResume(); render(); }
    @Override protected void onNewIntent(android.content.Intent intent) { super.onNewIntent(intent); setIntent(intent); render(); }

    private void render() {
        Call call = ZenInCallService.activeCall;
        if (call == null) { finish(); return; }
        int state = call.getState(); boolean incoming = state == Call.STATE_RINGING;
        String phone = call.getDetails().getHandle() == null ? "Gizli numara" : call.getDetails().getHandle().getSchemeSpecificPart();
        String contactName = ContactLookup.displayName(this, phone);
        root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.CENTER_HORIZONTAL); root.setPadding(dp(24), dp(26), dp(24), dp(26)); root.setBackgroundColor(0xFF202124); setContentView(root);

        TextView top = text(incoming ? "GELEN ARAMA" : "ZEN ERP TELEFON", 12, 0xFFBDC1C6, true); top.setLetterSpacing(0.12f); root.addView(top);
        LinearLayout.LayoutParams space1 = new LinearLayout.LayoutParams(1, 0, 1); root.addView(new TextView(this), space1);
        String initials = contactName.isEmpty() ? "☎" : contactName.trim().substring(0, 1).toUpperCase(java.util.Locale.forLanguageTag("tr-TR"));
        TextView avatar = text(initials, 38, Color.WHITE, false); avatar.setGravity(Gravity.CENTER); avatar.setBackground(circle(0xFF3C4043)); root.addView(avatar, new LinearLayout.LayoutParams(dp(104), dp(104)));
        TextView number;
        if (!contactName.isEmpty()) {
            TextView name = text(contactName, 26, Color.WHITE, true); name.setGravity(Gravity.CENTER); name.setPadding(0, dp(24), 0, dp(4)); root.addView(name);
            number = text(phone, 17, 0xFFBDC1C6, false); number.setGravity(Gravity.CENTER); number.setPadding(0, 0, 0, dp(8)); root.addView(number);
        } else {
            number = text(phone, 27, Color.WHITE, false); number.setGravity(Gravity.CENTER); number.setPadding(0, dp(24), 0, dp(8)); root.addView(number);
        }
        String stateText = incoming ? "Arıyor…" : state == Call.STATE_DIALING || state == Call.STATE_CONNECTING ? "Bağlanıyor…" : state == Call.STATE_HOLDING ? "Beklemede" : "Görüşme sürüyor";
        TextView status = text(stateText, 15, 0xFFBDC1C6, false); status.setGravity(Gravity.CENTER); root.addView(status);
        LinearLayout.LayoutParams space2 = new LinearLayout.LayoutParams(1, 0, 1); root.addView(new TextView(this), space2);

        if (incoming) {
            LinearLayout actions = new LinearLayout(this); actions.setGravity(Gravity.CENTER); root.addView(actions, new LinearLayout.LayoutParams(-1, dp(94)));
            Button reject = action("×", "Reddet", 0xFFEA4335); actions.addView(reject, weightedAction()); reject.setOnClickListener(v -> call.disconnect());
            Button answer = action("☎", "Cevapla", 0xFF34A853); actions.addView(answer, weightedAction()); answer.setOnClickListener(v -> { call.answer(VideoProfile.STATE_AUDIO_ONLY); render(); });
        } else {
            LinearLayout tools = new LinearLayout(this); tools.setGravity(Gravity.CENTER); root.addView(tools, new LinearLayout.LayoutParams(-1, dp(90)));
            Button mute = action(ZenInCallService.muted ? "◉" : "●", ZenInCallService.muted ? "Sessiz" : "Sessize al", ZenInCallService.muted ? 0xFFD3E3FD : 0xFF3C4043); mute.setTextColor(ZenInCallService.muted ? 0xFF174EA6 : Color.WHITE); tools.addView(mute, weightedAction());
            mute.setOnClickListener(v -> { ZenInCallService.toggleMute(); render(); });
            Button speaker = action("◖))", ZenInCallService.speakerOn ? "Hoparlörü kapat" : "Hoparlör", ZenInCallService.speakerOn ? 0xFFD3E3FD : 0xFF3C4043); speaker.setTextColor(ZenInCallService.speakerOn ? 0xFF174EA6 : Color.WHITE); tools.addView(speaker, weightedAction()); speaker.setOnClickListener(v -> { ZenInCallService.toggleSpeaker(); render(); });
            LinearLayout.LayoutParams endParams = new LinearLayout.LayoutParams(dp(200), dp(62)); endParams.gravity = Gravity.CENTER; endParams.topMargin = dp(28);
            Button end = action("☎", "Görüşmeyi bitir", 0xFFEA4335); root.addView(end, endParams); end.setOnClickListener(v -> call.disconnect());
        }
        LinearLayout.LayoutParams space3 = new LinearLayout.LayoutParams(1, 0, 1); root.addView(new TextView(this), space3);
        TextView info = text("Ses kaydı yapılmaz", 12, 0xFF9AA0A6, false); root.addView(info);
    }

    private LinearLayout.LayoutParams weightedAction() { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, dp(84), 1); p.setMargins(dp(12), 0, dp(12), 0); return p; }
    private Button action(String icon, String title, int background) {
        Button button = new Button(this); button.setText(icon + "\n" + title); button.setTextSize(13); button.setTextColor(Color.WHITE); button.setAllCaps(false); button.setTypeface(null, Typeface.BOLD); button.setMinHeight(dp(72));
        GradientDrawable shape = new GradientDrawable(); shape.setColor(background); shape.setCornerRadius(dp(36)); button.setBackground(shape); return button;
    }
    private TextView text(String value, int size, int color, boolean bold) { TextView view = new TextView(this); view.setText(value); view.setTextSize(size); view.setTextColor(color); if (bold) view.setTypeface(null, Typeface.BOLD); return view; }
    private GradientDrawable circle(int color) { GradientDrawable d = new GradientDrawable(); d.setShape(GradientDrawable.OVAL); d.setColor(color); return d; }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
}

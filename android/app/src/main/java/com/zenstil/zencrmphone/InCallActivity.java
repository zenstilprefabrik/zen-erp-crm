package com.zenstil.zencrmphone;

import android.app.Activity;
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
    private TextView stateText;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        render();
    }

    @Override protected void onResume() { super.onResume(); render(); }
    @Override protected void onNewIntent(android.content.Intent intent) { super.onNewIntent(intent); setIntent(intent); render(); }

    private void render() {
        root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.CENTER); root.setPadding(32,32,32,32); root.setBackgroundColor(0xFFF7F8F5); setContentView(root);
        Call call = ZenInCallService.activeCall;
        if (call == null) { finish(); return; }
        String handle = call.getDetails().getHandle() == null ? "Numara gizli" : call.getDetails().getHandle().getSchemeSpecificPart();
        boolean incoming = call.getState() == Call.STATE_RINGING;
        TextView title = new TextView(this); title.setText(incoming ? "Gelen arama" : "Telefon görüşmesi"); title.setTextSize(17); title.setTextColor(0xFF63716A); title.setGravity(Gravity.CENTER); root.addView(title);
        TextView number = new TextView(this); number.setText(handle); number.setTextSize(30); number.setTextColor(0xFF18211D); number.setGravity(Gravity.CENTER); number.setPadding(0,20,0,12); root.addView(number);
        stateText = new TextView(this); stateText.setText(incoming ? "Aranıyorsunuz" : call.getState() == Call.STATE_DIALING ? "Aranıyor…" : "Görüşme sürüyor"); stateText.setTextSize(16); stateText.setGravity(Gravity.CENTER); root.addView(stateText);
        if (incoming) {
            Button answer = new Button(this); answer.setText("Cevapla"); answer.setAllCaps(false); answer.setOnClickListener(v -> { call.answer(VideoProfile.STATE_AUDIO_ONLY); render(); }); root.addView(answer);
            Button decline = new Button(this); decline.setText("Reddet"); decline.setAllCaps(false); decline.setOnClickListener(v -> call.disconnect()); root.addView(decline);
        } else {
            Button mute = new Button(this); mute.setText(ZenInCallService.muted ? "Mikrofonu aç" : "Mikrofonu sessize al"); mute.setAllCaps(false); mute.setOnClickListener(v -> { ZenInCallService.toggleMute(); render(); }); root.addView(mute);
            Button end = new Button(this); end.setText("Görüşmeyi bitir"); end.setAllCaps(false); end.setOnClickListener(v -> call.disconnect()); root.addView(end);
        }
        TextView info = new TextView(this); info.setText("Görüşme ses kaydı yapılmaz."); info.setTextSize(13); info.setTextColor(0xFF63716A); info.setGravity(Gravity.CENTER); info.setPadding(0,24,0,0); root.addView(info);
    }
}

package com.medaseunitelle.hwesentinel;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.rtsp.RtspMediaSource;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.ui.PlayerView;

public class LivePlayerActivity extends AppCompatActivity {
    public static final String EXTRA_URL = "url";
    public static final String EXTRA_TITLE = "title";

    private ExoPlayer player;
    private String url;
    private String title;
    private boolean triedTcp = false;
    private TextView status;
    private TextView titleView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.activity_live_player);
        url = getIntent().getStringExtra(EXTRA_URL);
        title = getIntent().getStringExtra(EXTRA_TITLE);
        if (title == null || title.isEmpty()) title = "Live";
        titleView = findViewById(R.id.playerTitle);
        status = findViewById(R.id.playerStatus);
        titleView.setText(title);
        findViewById(R.id.btnClose).setOnClickListener(v -> finish());
        findViewById(R.id.btnVlc).setOnClickListener(v -> openExternal());
        if (url == null || url.isEmpty()) {
            status.setText("No stream URL");
            return;
        }
        status.setText("Connecting…");
        startPlayer(shouldForceTcp(url));
    }

    private boolean shouldForceTcp(String u) {
        return u.startsWith("rtsp://");
    }

    private void startPlayer(boolean forceTcp) {
        releasePlayer();
        triedTcp = forceTcp;
        PlayerView view = findViewById(R.id.playerView);
        player = new ExoPlayer.Builder(this).build();
        view.setPlayer(player);
        MediaSource source = buildSource(url, forceTcp);
        player.setMediaSource(source);
        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_BUFFERING) status.setText("Buffering…");
                else if (state == Player.STATE_READY) status.setText("Live · TCP preferred");
                else if (state == Player.STATE_ENDED) status.setText("Ended");
            }
            @Override
            public void onPlayerError(PlaybackException error) {
                String msg = error != null && error.getMessage() != null ? error.getMessage() : "Playback error";
                if (forceTcp && url.startsWith("rtsp://")) {
                    status.setText("TCP failed, trying UDP…");
                    startPlayer(false);
                    return;
                }
                status.setText("Could not play: " + msg + "  Use VLC as a backup.");
            }
        });
        player.prepare();
        player.setPlayWhenReady(true);
    }

    private MediaSource buildSource(String u, boolean forceTcp) {
        MediaItem item = MediaItem.fromUri(Uri.parse(u));
        if (u.startsWith("rtsp://")) {
            return new RtspMediaSource.Factory()
                .setForceUseRtpTcp(forceTcp)
                .setTimeoutMs(8_000)
                .createMediaSource(item);
        }
        return new ProgressiveMediaSource.Factory(new DefaultDataSource.Factory(this))
            .createMediaSource(item);
    }

    private void openExternal() {
        if (url == null) return;
        try {
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(Uri.parse(url), url.startsWith("rtsp://") ? "video/*" : "video/*");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            status.setText("No external player found");
        }
    }

    private void releasePlayer() {
        if (player != null) {
            player.release();
            player = null;
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player != null) player.setPlayWhenReady(false);
    }

    @Override
    protected void onDestroy() {
        releasePlayer();
        super.onDestroy();
    }
}

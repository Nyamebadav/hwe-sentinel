package com.medaseunitelle.hwesentinel;

import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KeepAlivePlugin.class);
        registerPlugin(CamNetPlugin.class);
        registerPlugin(RtspPlayerPlugin.class);
        super.onCreate(savedInstanceState);
        lockTextZoom();
    }

    @Override
    public void onResume() {
        super.onResume();
        lockTextZoom();
    }

    /** Ignore Android system font scale so typography stays as designed. */
    private void lockTextZoom() {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        WebSettings settings = webView.getSettings();
        settings.setTextZoom(100);
    }
}

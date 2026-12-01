package com.medaseunitelle.hwesentinel;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiNetworkSpecifier;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "CamNet")
public class CamNetPlugin extends Plugin {
    private ConnectivityManager.NetworkCallback cb;

    @PluginMethod
    public void join(PluginCall call) {
        String ssid = call.getString("ssid", "");
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("One-tap pairing needs Android 10 or later. Join the camera Wi-Fi in Settings, then tap Connect.");
            return;
        }
        if (ssid == null || ssid.trim().isEmpty()) {
            call.reject("Enter the camera Wi-Fi name first, or join it in system Settings and tap Connect.");
            return;
        }
        try {
            WifiNetworkSpecifier spec = new WifiNetworkSpecifier.Builder()
                .setSsid(ssid.trim())
                .build();
            NetworkRequest req = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .setNetworkSpecifier(spec)
                .build();
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cb != null) cm.unregisterNetworkCallback(cb);
            cb = new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network network) {
                    cm.bindProcessToNetwork(network);
                    JSObject ret = new JSObject();
                    ret.put("bound", true);
                    ret.put("ssid", ssid);
                    call.resolve(ret);
                }
                @Override public void onUnavailable() {
                    call.reject("Android did not join that network. Accept the system Wi-Fi prompt, or join it in Settings.");
                }
            };
            cm.requestNetwork(req, cb);
        } catch (Exception e) {
            call.reject("Pairing failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void unbind(PluginCall call) {
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            cm.bindProcessToNetwork(null);
            if (cb != null) { cm.unregisterNetworkCallback(cb); cb = null; }
        } catch (Exception ignored) {}
        call.resolve();
    }
}

package com.medaseunitelle.hwesentinel;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.RouteInfo;
import android.net.DhcpInfo;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.net.wifi.WifiNetworkSpecifier;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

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
                    fillLan(ret, cm, network);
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

    /** Bind this process to the current Wi-Fi (camera APs have no internet, so Android may otherwise use mobile data). */
    @PluginMethod
    public void bindWifi(PluginCall call) {
        JSObject ret = lanObject(true);
        call.resolve(ret);
    }

    @PluginMethod
    public void lanInfo(PluginCall call) {
        call.resolve(lanObject(false));
    }

    /** Open a TCP socket, optionally write a payload (e.g. RTSP OPTIONS), and return the first bytes. */
    @PluginMethod
    public void tcpProbe(PluginCall call) {
        final String host = call.getString("host", "");
        final Integer portObj = call.getInt("port", 554);
        final int port = portObj == null ? 554 : portObj;
        final String payload = call.getString("payload", "");
        final Integer tObj = call.getInt("timeout", 2000);
        final int timeout = tObj == null ? 2000 : Math.max(400, tObj);
        if (host == null || host.trim().isEmpty() || port < 1 || port > 65535) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("error", "bad host or port");
            call.resolve(ret);
            return;
        }
        new Thread(() -> {
            Socket s = new Socket();
            long t0 = System.currentTimeMillis();
            JSObject ret = new JSObject();
            try {
                s.connect(new InetSocketAddress(host.trim(), port), timeout);
                s.setSoTimeout(timeout);
                if (payload != null && !payload.isEmpty()) {
                    s.getOutputStream().write(payload.getBytes(StandardCharsets.US_ASCII));
                    s.getOutputStream().flush();
                }
                byte[] buf = new byte[512];
                InputStream in = s.getInputStream();
                int n = in.read(buf);
                String body = n > 0 ? new String(buf, 0, n, StandardCharsets.ISO_8859_1) : "";
                ret.put("ok", true);
                ret.put("open", true);
                ret.put("ms", System.currentTimeMillis() - t0);
                ret.put("body", body);
                call.resolve(ret);
            } catch (Exception e) {
                ret.put("ok", false);
                ret.put("open", false);
                ret.put("ms", System.currentTimeMillis() - t0);
                String msg = e.getMessage();
                ret.put("error", e.getClass().getSimpleName() + (msg != null ? ": " + msg : ""));
                call.resolve(ret);
            } finally {
                try { s.close(); } catch (Exception ignored) {}
            }
        }, "hwe-tcp").start();
    }

    private JSObject lanObject(boolean bind) {
        JSObject ret = new JSObject();
        ret.put("bound", false);
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            Network wifi = pickWifi(cm);
            if (wifi != null) {
                if (bind) {
                    cm.bindProcessToNetwork(wifi);
                    ret.put("bound", true);
                }
                fillLan(ret, cm, wifi);
            }
            // DhcpInfo fallback if LinkProperties did not fill fields
            if (!ret.has("gateway") || ret.getString("gateway") == null || ret.getString("gateway").isEmpty()) {
                fillDhcp(ret);
            }
            fillSsid(ret);
        } catch (Exception e) {
            ret.put("error", e.getMessage());
            try { fillDhcp(ret); fillSsid(ret); } catch (Exception ignored) {}
        }
        return ret;
    }

    private Network pickWifi(ConnectivityManager cm) {
        if (cm == null) return null;
        Network preferred = null;
        for (Network n : cm.getAllNetworks()) {
            NetworkCapabilities caps = cm.getNetworkCapabilities(n);
            if (caps == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue;
            // Camera APs usually have no validated internet — prefer those.
            boolean validated = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
            if (!validated) return n;
            if (preferred == null) preferred = n;
        }
        return preferred;
    }

    private void fillLan(JSObject ret, ConnectivityManager cm, Network network) {
        if (cm == null || network == null) return;
        LinkProperties lp = cm.getLinkProperties(network);
        if (lp == null) return;
        for (LinkAddress la : lp.getLinkAddresses()) {
            InetAddress addr = la.getAddress();
            if (addr instanceof Inet4Address) {
                ret.put("ip", addr.getHostAddress());
                int p = la.getPrefixLength();
                ret.put("prefix", p);
            }
        }
        for (RouteInfo r : lp.getRoutes()) {
            if (!r.isDefaultRoute()) continue;
            InetAddress gw = r.getGateway();
            if (gw instanceof Inet4Address) {
                ret.put("gateway", gw.getHostAddress());
                break;
            }
        }
    }

    private void fillDhcp(JSObject ret) {
        WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm == null) return;
        DhcpInfo dhcp = wm.getDhcpInfo();
        if (dhcp == null) return;
        if (!ret.has("ip") || isEmpty(ret, "ip")) {
            String ip = intToIp(dhcp.ipAddress);
            if (!ip.isEmpty()) ret.put("ip", ip);
        }
        if (!ret.has("gateway") || isEmpty(ret, "gateway")) {
            String gw = intToIp(dhcp.gateway);
            if (!gw.isEmpty()) ret.put("gateway", gw);
        }
        String mask = intToIp(dhcp.netmask);
        if (!mask.isEmpty()) ret.put("netmask", mask);
    }

    private void fillSsid(JSObject ret) {
        try {
            WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm == null) return;
            WifiInfo info = wm.getConnectionInfo();
            if (info == null) return;
            String ssid = info.getSSID();
            if (ssid == null) return;
            if (ssid.startsWith("\"") && ssid.endsWith("\"") && ssid.length() >= 2) {
                ssid = ssid.substring(1, ssid.length() - 1);
            }
            if (!ssid.isEmpty() && !"<unknown ssid>".equalsIgnoreCase(ssid)) {
                ret.put("ssid", ssid);
            }
        } catch (Exception ignored) {}
    }

    private static boolean isEmpty(JSObject o, String key) {
        try {
            String v = o.getString(key);
            return v == null || v.isEmpty();
        } catch (Exception e) {
            return true;
        }
    }

    private static String intToIp(int addr) {
        if (addr == 0) return "";
        return String.format(Locale.US, "%d.%d.%d.%d",
            (addr & 0xff), (addr >> 8 & 0xff), (addr >> 16 & 0xff), (addr >> 24 & 0xff));
    }
}

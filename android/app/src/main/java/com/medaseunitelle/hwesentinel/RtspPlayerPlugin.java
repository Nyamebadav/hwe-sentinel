package com.medaseunitelle.hwesentinel;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "RtspPlayer")
public class RtspPlayerPlugin extends Plugin {

    @PluginMethod
    public void openPlayer(PluginCall call) {
        String url = call.getString("url");
        String title = call.getString("title", "Live");
        if (url == null || url.isEmpty()) {
            call.reject("url is required");
            return;
        }
        try {
            Intent i = new Intent(getContext(), LivePlayerActivity.class);
            i.putExtra(LivePlayerActivity.EXTRA_URL, url);
            i.putExtra(LivePlayerActivity.EXTRA_TITLE, title);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("url", url);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String filename = call.getString("filename", "clip.ts");
        if (url == null || url.isEmpty()) {
            call.reject("url is required");
            return;
        }
        try {
            DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) {
                call.reject("Download manager missing");
                return;
            }
            Uri uri = Uri.parse(url);
            DownloadManager.Request req = new DownloadManager.Request(uri);
            req.setTitle("Hwɛ Sentinel");
            req.setDescription(filename);
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setAllowedOverMetered(true);
            req.setAllowedOverRoaming(true);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "HweSentinel/" + filename);
            long id = dm.enqueue(req);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("id", id);
            ret.put("filename", filename);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }
}

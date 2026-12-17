package com.studytracker.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NowPlaying")
public class NowPlayingPlugin extends Plugin {

    @Override
    public void load() {
        super.load();
        MediaNotificationListenerService.setTrackChangeListener(snapshot -> {
            JSObject payload = snapshotToJsObject(snapshot);
            notifyListeners("nowPlayingChanged", payload);
        });
    }

    @Override
    protected void handleOnDestroy() {
        MediaNotificationListenerService.setTrackChangeListener(null);
        super.handleOnDestroy();
    }

    private static JSObject snapshotToJsObject(
        MediaNotificationListenerService.TrackSnapshot snapshot
    ) {
        JSObject obj = new JSObject();
        if (snapshot == null || !snapshot.playing) {
            obj.put("playing", false);
            obj.put("title", "");
            obj.put("artist", "");
            obj.put("source", "");
            obj.put("updated_at", snapshot != null ? snapshot.updatedAt : "");
            return obj;
        }
        obj.put("playing", true);
        obj.put("title", snapshot.title);
        obj.put("artist", snapshot.artist);
        obj.put("source", snapshot.source);
        obj.put("updated_at", snapshot.updatedAt);
        return obj;
    }

    @PluginMethod
    public void checkPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", MediaNotificationListenerService.isPermissionGranted(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void openPermissionSettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context unavailable");
            return;
        }

        try {
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Throwable err) {
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(Uri.fromParts("package", context.getPackageName(), null));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(fallback);
            } catch (Throwable ignored) {
                call.reject("Unable to open notification listener settings");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void getCurrentTrack(PluginCall call) {
        MediaNotificationListenerService.TrackSnapshot snapshot =
            MediaNotificationListenerService.getCurrentSnapshot(getContext());
        call.resolve(snapshotToJsObject(snapshot));
    }
}

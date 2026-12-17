package com.studytracker.app;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.text.TextUtils;

import androidx.core.app.NotificationManagerCompat;

import java.lang.ref.WeakReference;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;

public class MediaNotificationListenerService extends NotificationListenerService {

    public interface TrackChangeListener {
        void onTrackChanged(TrackSnapshot snapshot);
    }

    public static final class TrackSnapshot {
        public final boolean playing;
        public final String title;
        public final String artist;
        public final String source;
        public final String updatedAt;

        public TrackSnapshot(
            boolean playing,
            String title,
            String artist,
            String source,
            String updatedAt
        ) {
            this.playing = playing;
            this.title = title == null ? "" : title;
            this.artist = artist == null ? "" : artist;
            this.source = source == null ? "" : source;
            this.updatedAt = updatedAt == null ? "" : updatedAt;
        }

        public String signature() {
            if (!playing) return "paused";
            return source + "|" + title + "|" + artist;
        }
    }

    private static final String PREFS_NAME = "studytracker_now_playing_prefs";
    private static final String KEY_PLAYING = "playing";
    private static final String KEY_TITLE = "title";
    private static final String KEY_ARTIST = "artist";
    private static final String KEY_SOURCE = "source";
    private static final String KEY_UPDATED_AT = "updated_at";

    private static final Map<String, String> SUPPORTED_PACKAGES = new HashMap<>();

    static {
        SUPPORTED_PACKAGES.put("com.spotify.music", "spotify");
        SUPPORTED_PACKAGES.put("com.spotify.lite", "spotify");
        SUPPORTED_PACKAGES.put("com.google.android.apps.youtube.music", "youtube_music");
        SUPPORTED_PACKAGES.put("com.soundcloud.android", "soundcloud");
    }

    private static WeakReference<MediaNotificationListenerService> sInstance =
        new WeakReference<>(null);
    private static volatile TrackChangeListener sListener = null;
    private static String sLastEmittedSignature = "";

    private final Map<String, MediaController> activeControllers = new HashMap<>();
    private final Map<String, MediaController.Callback> controllerCallbacks = new HashMap<>();
    private MediaSessionManager sessionManager;
    private MediaSessionManager.OnActiveSessionsChangedListener sessionsChangedListener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    public static void setTrackChangeListener(TrackChangeListener listener) {
        sListener = listener;
    }

    public static boolean isPermissionGranted(Context context) {
        if (context == null) return false;
        try {
            Set<String> enabledPackages =
                NotificationManagerCompat.getEnabledListenerPackages(context);
            if (enabledPackages != null && enabledPackages.contains(context.getPackageName())) {
                return true;
            }
        } catch (Throwable ignored) {
            // Fall through to Settings.Secure check
        }
        try {
            String flat = Settings.Secure.getString(
                context.getContentResolver(),
                "enabled_notification_listeners"
            );
            return !TextUtils.isEmpty(flat) && flat.contains(context.getPackageName());
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static TrackSnapshot getCurrentSnapshot(Context context) {
        MediaNotificationListenerService instance = sInstance.get();
        if (instance != null) {
            return instance.evaluateActiveTrack();
        }
        return loadCachedSnapshot(context);
    }

    private static String nowUtcIso() {
        SimpleDateFormat sdf = new SimpleDateFormat(
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            Locale.US
        );
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(new Date());
    }

    private static String trimLimit(String raw, int maxLen) {
        if (raw == null) return "";
        String trimmed = raw.trim().replaceAll("\\s+", " ");
        if (trimmed.length() <= maxLen) return trimmed;
        return trimmed.substring(0, maxLen).trim();
    }

    private static TrackSnapshot loadCachedSnapshot(Context context) {
        if (context == null) {
            return new TrackSnapshot(false, "", "", "", nowUtcIso());
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        boolean playing = prefs.getBoolean(KEY_PLAYING, false);
        String title = prefs.getString(KEY_TITLE, "");
        String artist = prefs.getString(KEY_ARTIST, "");
        String source = prefs.getString(KEY_SOURCE, "");
        String updatedAt = prefs.getString(KEY_UPDATED_AT, nowUtcIso());
        if (!playing || TextUtils.isEmpty(title) || TextUtils.isEmpty(source)) {
            return new TrackSnapshot(false, "", "", "", nowUtcIso());
        }
        return new TrackSnapshot(true, title, artist, source, updatedAt);
    }

    private static void saveSnapshot(Context context, TrackSnapshot snapshot) {
        if (context == null || snapshot == null) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        prefs.edit()
            .putBoolean(KEY_PLAYING, snapshot.playing)
            .putString(KEY_TITLE, snapshot.title)
            .putString(KEY_ARTIST, snapshot.artist)
            .putString(KEY_SOURCE, snapshot.source)
            .putString(KEY_UPDATED_AT, snapshot.updatedAt)
            .apply();
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        sInstance = new WeakReference<>(this);
        attachMediaSessionListener();
        refreshAndNotify(true);
    }

    @Override
    public void onListenerDisconnected() {
        super.onListenerDisconnected();
        detachMediaSessionListener();
        sInstance = new WeakReference<>(null);
    }

    @Override
    public void onDestroy() {
        detachMediaSessionListener();
        sInstance = new WeakReference<>(null);
        super.onDestroy();
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        String pkg = sbn.getPackageName();
        if (SUPPORTED_PACKAGES.containsKey(pkg)) {
            refreshAndNotify(false);
        }
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        if (sbn == null) return;
        String pkg = sbn.getPackageName();
        if (SUPPORTED_PACKAGES.containsKey(pkg)) {
            refreshAndNotify(false);
        }
    }

    private void attachMediaSessionListener() {
        if (!isPermissionGranted(this)) return;
        try {
            sessionManager =
                (MediaSessionManager) getSystemService(Context.MEDIA_SESSION_SERVICE);
            if (sessionManager == null) return;

            ComponentName component =
                new ComponentName(this, MediaNotificationListenerService.class);
            List<MediaController> current = sessionManager.getActiveSessions(component);
            syncControllers(current);

            if (sessionsChangedListener == null) {
                sessionsChangedListener = controllers -> {
                    syncControllers(controllers);
                    refreshAndNotify(false);
                };
                sessionManager.addOnActiveSessionsChangedListener(
                    sessionsChangedListener,
                    component,
                    mainHandler
                );
            }
        } catch (Throwable ignored) {
            // Permission may not be active yet
        }
    }

    private void detachMediaSessionListener() {
        if (sessionManager != null && sessionsChangedListener != null) {
            try {
                sessionManager.removeOnActiveSessionsChangedListener(sessionsChangedListener);
            } catch (Throwable ignored) {
                // Ignore
            }
            sessionsChangedListener = null;
        }
        clearControllerCallbacks();
    }

    private void clearControllerCallbacks() {
        for (Map.Entry<String, MediaController> entry : activeControllers.entrySet()) {
            MediaController controller = entry.getValue();
            MediaController.Callback cb = controllerCallbacks.get(entry.getKey());
            if (controller != null && cb != null) {
                try {
                    controller.unregisterCallback(cb);
                } catch (Throwable ignored) {
                    // Ignore
                }
            }
        }
        activeControllers.clear();
        controllerCallbacks.clear();
    }

    private void syncControllers(List<MediaController> controllers) {
        clearControllerCallbacks();
        if (controllers == null) return;

        for (final MediaController controller : controllers) {
            if (controller == null) continue;
            String pkg = controller.getPackageName();
            if (!SUPPORTED_PACKAGES.containsKey(pkg)) continue;

            String key = pkg + "#" + controller.getSessionToken().toString();
            MediaController.Callback callback = new MediaController.Callback() {
                @Override
                public void onPlaybackStateChanged(PlaybackState state) {
                    refreshAndNotify(false);
                }

                @Override
                public void onMetadataChanged(MediaMetadata metadata) {
                    refreshAndNotify(false);
                }

                @Override
                public void onSessionDestroyed() {
                    refreshAndNotify(false);
                }
            };
            try {
                controller.registerCallback(callback, mainHandler);
                activeControllers.put(key, controller);
                controllerCallbacks.put(key, callback);
            } catch (Throwable ignored) {
                // Ignore dead session
            }
        }
    }

    private TrackSnapshot evaluateActiveTrack() {
        if (!isPermissionGranted(this)) {
            TrackSnapshot empty = new TrackSnapshot(false, "", "", "", nowUtcIso());
            saveSnapshot(this, empty);
            return empty;
        }

        try {
            if (sessionManager == null) {
                sessionManager =
                    (MediaSessionManager) getSystemService(Context.MEDIA_SESSION_SERVICE);
            }
            if (sessionManager != null) {
                ComponentName component =
                    new ComponentName(this, MediaNotificationListenerService.class);
                List<MediaController> controllers =
                    sessionManager.getActiveSessions(component);
                if (controllers != null) {
                    for (MediaController controller : controllers) {
                        if (controller == null) continue;
                        String source = SUPPORTED_PACKAGES.get(controller.getPackageName());
                        if (source == null) continue;

                        PlaybackState state = controller.getPlaybackState();
                        if (state == null || state.getState() != PlaybackState.STATE_PLAYING) {
                            continue;
                        }

                        MediaMetadata meta = controller.getMetadata();
                        String title = "";
                        String artist = "";
                        if (meta != null) {
                            title = firstNonEmpty(
                                meta.getString(MediaMetadata.METADATA_KEY_TITLE),
                                meta.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
                            );
                            artist = firstNonEmpty(
                                meta.getString(MediaMetadata.METADATA_KEY_ARTIST),
                                meta.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST),
                                meta.getString(MediaMetadata.METADATA_KEY_AUTHOR),
                                meta.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE)
                            );
                        }

                        if (TextUtils.isEmpty(title)) {
                            TrackSnapshot fallback = findNotificationFallback(
                                controller.getPackageName(),
                                source
                            );
                            if (fallback != null && fallback.playing) {
                                saveSnapshot(this, fallback);
                                return fallback;
                            }
                            continue;
                        }

                        TrackSnapshot snap = new TrackSnapshot(
                            true,
                            trimLimit(title, 160),
                            trimLimit(artist, 160),
                            source,
                            nowUtcIso()
                        );
                        saveSnapshot(this, snap);
                        return snap;
                    }
                }
            }
        } catch (Throwable ignored) {
            // Fall through to stopped state
        }

        TrackSnapshot stopped = new TrackSnapshot(false, "", "", "", nowUtcIso());
        saveSnapshot(this, stopped);
        return stopped;
    }

    private TrackSnapshot findNotificationFallback(String pkg, String source) {
        try {
            StatusBarNotification[] sbns = getActiveNotifications();
            if (sbns == null) return null;
            for (StatusBarNotification sbn : sbns) {
                if (sbn == null || !pkg.equals(sbn.getPackageName())) continue;
                Notification notification = sbn.getNotification();
                if (notification == null || notification.extras == null) continue;
                Bundle extras = notification.extras;
                CharSequence rawTitle = extras.getCharSequence(Notification.EXTRA_TITLE);
                CharSequence rawText = extras.getCharSequence(Notification.EXTRA_TEXT);
                String title = trimLimit(rawTitle != null ? rawTitle.toString() : "", 160);
                String artist = trimLimit(rawText != null ? rawText.toString() : "", 160);
                if (!TextUtils.isEmpty(title)) {
                    return new TrackSnapshot(true, title, artist, source, nowUtcIso());
                }
            }
        } catch (Throwable ignored) {
            // Ignore
        }
        return null;
    }

    private static String firstNonEmpty(String... values) {
        if (values == null) return "";
        for (String val : values) {
            if (!TextUtils.isEmpty(val) && !TextUtils.isEmpty(val.trim())) {
                return val.trim();
            }
        }
        return "";
    }

    private void refreshAndNotify(boolean force) {
        TrackSnapshot snapshot = evaluateActiveTrack();
        String sig = snapshot.signature();
        if (!force && sig.equals(sLastEmittedSignature)) {
            return;
        }
        sLastEmittedSignature = sig;

        TrackChangeListener listener = sListener;
        if (listener != null) {
            listener.onTrackChanged(snapshot);
        }
    }
}

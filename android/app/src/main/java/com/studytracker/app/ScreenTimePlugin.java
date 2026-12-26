package com.studytracker.app;

import android.app.AppOpsManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@CapacitorPlugin(name = "ScreenTime")
public class ScreenTimePlugin extends Plugin implements SensorEventListener {

    private SensorManager sensorManager;
    private Sensor accelerometer;
    private Sensor proximitySensor;
    private boolean flipListening = false;
    private boolean isNearProximity = false;
    private boolean lastEmittedFaceDown = false;
    private Boolean pendingFaceDown = null;
    private final Handler flipHandler = new Handler(Looper.getMainLooper());
    private final Runnable emitFlipRunnable = new Runnable() {
        @Override
        public void run() {
            if (!flipListening || pendingFaceDown == null) return;
            boolean nextState = pendingFaceDown;
            pendingFaceDown = null;
            if (nextState != lastEmittedFaceDown) {
                lastEmittedFaceDown = nextState;
                JSObject payload = new JSObject();
                payload.put("faceDown", nextState);
                notifyListeners("flipToFocusChanged", payload);
            }
        }
    };

    private static final int EVENT_SCREEN_NON_INTERACTIVE = 16;
    private static final int EVENT_KEYGUARD_SHOWN = 17;
    private static final int EVENT_DEVICE_SHUTDOWN = 26;
    private static final long MAX_OPEN_SESSION_MS = 4L * 60L * 60L * 1000L;
    private static final String LIVE_TIMER_CHANNEL_ID = "studytracker_live_timer_v1";
    private static final int LIVE_TIMER_NOTIFICATION_ID = 4402;

    private static final Set<String> IGNORED_PACKAGES = new HashSet<>();

    static {
        IGNORED_PACKAGES.add("com.android.systemui");
        IGNORED_PACKAGES.add("com.android.launcher");
        IGNORED_PACKAGES.add("com.android.launcher3");
        IGNORED_PACKAGES.add("com.google.android.apps.nexuslauncher");
        IGNORED_PACKAGES.add("com.sec.android.app.launcher");
        IGNORED_PACKAGES.add("com.miui.home");
        IGNORED_PACKAGES.add("com.huawei.android.launcher");
        IGNORED_PACKAGES.add("com.oppo.launcher");
        IGNORED_PACKAGES.add("com.oneplus.launcher");
        IGNORED_PACKAGES.add("com.android.inputmethod.latin");
        IGNORED_PACKAGES.add("com.google.android.inputmethod.latin");
    }

    private boolean hasUsageAccessPermission() {
        Context context = getContext();
        if (context == null) return false;
        AppOpsManager appOps = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
        if (appOps == null) return false;

        int mode;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            mode = appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.getPackageName()
            );
        } else {
            mode = appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.getPackageName()
            );
        }

        if (mode == AppOpsManager.MODE_DEFAULT) {
            return context.checkCallingOrSelfPermission(
                android.Manifest.permission.PACKAGE_USAGE_STATS
            ) == PackageManager.PERMISSION_GRANTED;
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    @SuppressWarnings("deprecation")
    private static boolean isLegacyResumeEvent(int type) {
        return type == UsageEvents.Event.MOVE_TO_FOREGROUND;
    }

    @SuppressWarnings("deprecation")
    private static boolean isLegacyPauseEvent(int type) {
        return type == UsageEvents.Event.MOVE_TO_BACKGROUND;
    }

    private boolean isIgnoredSystemPackage(String pkgName) {
        if (pkgName == null || pkgName.isEmpty()) return true;
        if (IGNORED_PACKAGES.contains(pkgName)) return true;
        return pkgName.contains("launcher") && pkgName.startsWith("com.");
    }

    private String resolveAppLabel(PackageManager pm, String pkgName) {
        if (pm == null) return pkgName;
        try {
            ApplicationInfo info = pm.getApplicationInfo(pkgName, 0);
            CharSequence label = pm.getApplicationLabel(info);
            if (label != null && label.length() > 0) {
                return label.toString();
            }
        } catch (PackageManager.NameNotFoundException ignored) {
            // Fall back to formatted package suffix
        }
        int lastDot = pkgName.lastIndexOf('.');
        return lastDot >= 0 && lastDot < pkgName.length() - 1
            ? pkgName.substring(lastDot + 1)
            : pkgName;
    }

    @PluginMethod
    public void checkPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasUsageAccessPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void openUsageAccessSettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Android context unavailable");
            return;
        }

        try {
            Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            intent.setData(Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Exception firstError) {
            try {
                Intent fallback = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(fallback);
            } catch (Exception secondError) {
                call.reject("Could not open Usage Access settings: " + secondError.getMessage());
                return;
            }
        }

        call.resolve();
    }

    @PluginMethod
    public void openAppDetailsSettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Android context unavailable");
            return;
        }

        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve();
        } catch (Exception err) {
            call.reject("Could not open App Info settings: " + err.getMessage());
        }
    }

    private boolean hasOverlayPermissionInternal() {
        Context context = getContext();
        if (context == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return Settings.canDrawOverlays(context);
        }
        return true;
    }

    @PluginMethod
    public void checkOverlayPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasOverlayPermissionInternal());
        call.resolve(ret);
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Android context unavailable");
            return;
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            }
            call.resolve();
        } catch (Exception err) {
            call.reject("Could not open Overlay settings: " + err.getMessage());
        }
    }

    @PluginMethod
    public void startFocusBlocker(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Android context unavailable");
            return;
        }

        if (!hasUsageAccessPermission() || !hasOverlayPermissionInternal()) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("reason", "permissions_missing");
            call.resolve(ret);
            return;
        }

        String subject = call.getString("subject", "Focus Session");
        ArrayList<String> customList = new ArrayList<>();
        JSArray arr = call.getArray("blockedPackages");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                try {
                    String val = arr.getString(i);
                    if (val != null && !val.trim().isEmpty()) {
                        customList.add(val.trim());
                    }
                } catch (JSONException ignored) {
                    // Skip invalid entry
                }
            }
        }

        ArrayList<String> allowedList = new ArrayList<>();
        JSArray allowedArr = call.getArray("allowedPackages");
        if (allowedArr != null) {
            for (int i = 0; i < allowedArr.length(); i++) {
                try {
                    String val = allowedArr.getString(i);
                    if (val != null && !val.trim().isEmpty()) {
                        allowedList.add(val.trim());
                    }
                } catch (JSONException ignored) {
                    // Skip invalid entry
                }
            }
        }

        Intent intent = new Intent(context, FocusBlockerService.class);
        intent.setAction(FocusBlockerService.ACTION_START);
        intent.putExtra(FocusBlockerService.EXTRA_SUBJECT, subject);
        intent.putStringArrayListExtra(FocusBlockerService.EXTRA_CUSTOM_PACKAGES, customList);
        intent.putStringArrayListExtra(FocusBlockerService.EXTRA_ALLOWED_PACKAGES, allowedList);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            JSObject ret = new JSObject();
            ret.put("started", true);
            call.resolve(ret);
        } catch (Exception err) {
            call.reject("Could not start focus blocker: " + err.getMessage());
        }
    }

    @PluginMethod
    public void stopFocusBlocker(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }
        try {
            Intent intent = new Intent(context, FocusBlockerService.class);
            intent.setAction(FocusBlockerService.ACTION_STOP);
            context.stopService(intent);
        } catch (Exception ignored) {
            // Ignore stop failures
        }
        call.resolve();
    }

    private void addClippedDuration(
        Map<String, Long> durationMsByPackage,
        String pkg,
        long segStart,
        long segEnd,
        List<long[]> windows
    ) {
        if (segEnd <= segStart) return;
        if (windows == null) {
            durationMsByPackage.put(pkg, durationMsByPackage.getOrDefault(pkg, 0L) + (segEnd - segStart));
            return;
        }
        long overlapTotal = 0L;
        for (long[] w : windows) {
            long start = Math.max(segStart, w[0]);
            long end = Math.min(segEnd, w[1]);
            if (end > start) {
                overlapTotal += (end - start);
            }
        }
        if (overlapTotal > 0L) {
            durationMsByPackage.put(pkg, durationMsByPackage.getOrDefault(pkg, 0L) + overlapTotal);
        }
    }

    @PluginMethod
    public void getTodayUsage(PluginCall call) {
        boolean granted = hasUsageAccessPermission();
        if (!granted) {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("totalSeconds", 0);
            ret.put("apps", new JSArray());
            call.resolve(ret);
            return;
        }

        Context context = getContext();
        UsageStatsManager usm = (UsageStatsManager) context.getSystemService(Context.USAGE_STATS_SERVICE);
        if (usm == null) {
            call.reject("UsageStatsManager unavailable");
            return;
        }

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long startOfDayMs = cal.getTimeInMillis();
        long nowMs = System.currentTimeMillis();

        String dateKey = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(nowMs));

        JSArray windowsArg = call.getArray("windows");
        boolean hasExplicitWindows = windowsArg != null;
        List<long[]> mergedWindows = null;
        long queryStart = startOfDayMs;
        long queryEnd = nowMs;

        if (hasExplicitWindows) {
            List<long[]> parsedWindows = new ArrayList<>();
            for (int i = 0; i < windowsArg.length(); i++) {
                try {
                    JSONObject wObj = windowsArg.getJSONObject(i);
                    long rawStart = wObj.optLong("startMs", 0L);
                    long rawEnd = wObj.optLong("endMs", 0L);
                    long clampedStart = Math.max(startOfDayMs, rawStart);
                    long clampedEnd = Math.min(nowMs, rawEnd);
                    if (clampedEnd > clampedStart) {
                        parsedWindows.add(new long[] { clampedStart, clampedEnd });
                    }
                } catch (JSONException ignored) {
                    // Skip invalid window entry
                }
            }

            if (parsedWindows.isEmpty()) {
                JSObject ret = new JSObject();
                ret.put("granted", true);
                ret.put("dateKey", dateKey);
                ret.put("totalSeconds", 0);
                ret.put("apps", new JSArray());
                call.resolve(ret);
                return;
            }

            Collections.sort(parsedWindows, (a, b) -> Long.compare(a[0], b[0]));
            mergedWindows = new ArrayList<>();
            long[] currentWindow = new long[] { parsedWindows.get(0)[0], parsedWindows.get(0)[1] };
            for (int i = 1; i < parsedWindows.size(); i++) {
                long[] next = parsedWindows.get(i);
                if (next[0] <= currentWindow[1]) {
                    currentWindow[1] = Math.max(currentWindow[1], next[1]);
                } else {
                    mergedWindows.add(currentWindow);
                    currentWindow = new long[] { next[0], next[1] };
                }
            }
            mergedWindows.add(currentWindow);

            queryStart = Math.max(startOfDayMs, mergedWindows.get(0)[0] - 30L * 60L * 1000L);
            queryEnd = mergedWindows.get(mergedWindows.size() - 1)[1];
        }

        Map<String, Long> durationMsByPackage = new HashMap<>();
        String currentPkg = null;
        long currentStartMs = 0L;

        UsageEvents events = usm.queryEvents(queryStart, queryEnd);
        if (events != null) {
            UsageEvents.Event event = new UsageEvents.Event();
            while (events.hasNextEvent()) {
                events.getNextEvent(event);
                String pkg = event.getPackageName();
                long ts = event.getTimeStamp();
                int type = event.getEventType();

                boolean isResume = type == UsageEvents.Event.ACTIVITY_RESUMED
                    || (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && isLegacyResumeEvent(type));
                boolean isPause = type == UsageEvents.Event.ACTIVITY_PAUSED
                    || (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && isLegacyPauseEvent(type))
                    || type == UsageEvents.Event.ACTIVITY_STOPPED;
                boolean isScreenOff = type == EVENT_SCREEN_NON_INTERACTIVE
                    || type == EVENT_KEYGUARD_SHOWN
                    || type == EVENT_DEVICE_SHUTDOWN;

                if (isScreenOff) {
                    if (currentPkg != null && !isIgnoredSystemPackage(currentPkg) && ts > currentStartMs) {
                        addClippedDuration(
                            durationMsByPackage,
                            currentPkg,
                            currentStartMs,
                            ts,
                            mergedWindows
                        );
                    }
                    currentPkg = null;
                    currentStartMs = 0L;
                } else if (isResume) {
                    if (currentPkg != null && !currentPkg.equals(pkg)) {
                        if (!isIgnoredSystemPackage(currentPkg) && ts > currentStartMs) {
                            addClippedDuration(
                                durationMsByPackage,
                                currentPkg,
                                currentStartMs,
                                ts,
                                mergedWindows
                            );
                        }
                        currentPkg = null;
                        currentStartMs = 0L;
                    }

                    if (!isIgnoredSystemPackage(pkg) && currentPkg == null) {
                        currentPkg = pkg;
                        currentStartMs = ts;
                    }
                } else if (isPause) {
                    if (currentPkg != null && currentPkg.equals(pkg)) {
                        if (!isIgnoredSystemPackage(currentPkg) && ts > currentStartMs) {
                            addClippedDuration(
                                durationMsByPackage,
                                currentPkg,
                                currentStartMs,
                                ts,
                                mergedWindows
                            );
                        }
                        currentPkg = null;
                        currentStartMs = 0L;
                    }
                }
            }

            // Close the active foreground app up to queryEnd (capped for safety)
            if (currentPkg != null && !isIgnoredSystemPackage(currentPkg) && queryEnd > currentStartMs) {
                long cappedEnd = Math.min(queryEnd, currentStartMs + MAX_OPEN_SESSION_MS);
                if (cappedEnd > currentStartMs) {
                    addClippedDuration(
                        durationMsByPackage,
                        currentPkg,
                        currentStartMs,
                        cappedEnd,
                        mergedWindows
                    );
                }
            }
        }

        // Fallback for whole-day queries where queryEvents is sparse or OEM-restricted
        if (!hasExplicitWindows && durationMsByPackage.isEmpty()) {
            Map<String, UsageStats> stats = usm.queryAndAggregateUsageStats(startOfDayMs, nowMs);
            if (stats != null) {
                for (UsageStats stat : stats.values()) {
                    if (stat == null) continue;
                    String pkg = stat.getPackageName();
                    if (isIgnoredSystemPackage(pkg)) continue;
                    long fgMs = stat.getTotalTimeInForeground();
                    if (fgMs > 0) {
                        durationMsByPackage.put(pkg, fgMs);
                    }
                }
            }
        }

        if (!hasExplicitWindows && durationMsByPackage.isEmpty()) {
            List<UsageStats> dailyStats = usm.queryUsageStats(
                UsageStatsManager.INTERVAL_DAILY,
                startOfDayMs,
                nowMs
            );
            if (dailyStats != null) {
                for (UsageStats stat : dailyStats) {
                    if (stat == null) continue;
                    if (stat.getLastTimeUsed() < startOfDayMs) continue;
                    String pkg = stat.getPackageName();
                    if (isIgnoredSystemPackage(pkg)) continue;
                    long fgMs = stat.getTotalTimeInForeground();
                    if (fgMs > 0) {
                        durationMsByPackage.put(
                            pkg,
                            durationMsByPackage.getOrDefault(pkg, 0L) + fgMs
                        );
                    }
                }
            }
        }

        PackageManager pm = context.getPackageManager();
        List<Map.Entry<String, Long>> entries = new ArrayList<>();
        long totalSeconds = 0L;
        long minSeconds = hasExplicitWindows ? 3L : 5L;

        for (Map.Entry<String, Long> entry : durationMsByPackage.entrySet()) {
            long secs = entry.getValue() / 1000L;
            if (secs >= minSeconds) {
                entries.add(entry);
                totalSeconds += secs;
            }
        }

        Collections.sort(entries, (a, b) -> Long.compare(b.getValue(), a.getValue()));

        JSArray appsArray = new JSArray();
        int limit = Math.min(entries.size(), 25);
        for (int i = 0; i < limit; i++) {
            Map.Entry<String, Long> entry = entries.get(i);
            String pkg = entry.getKey();
            long secs = entry.getValue() / 1000L;

            JSObject appObj = new JSObject();
            appObj.put("id", pkg);
            appObj.put("name", resolveAppLabel(pm, pkg));
            appObj.put("seconds", secs);
            appsArray.put(appObj);
        }

        JSObject ret = new JSObject();
        ret.put("granted", true);
        ret.put("dateKey", dateKey);
        ret.put("totalSeconds", totalSeconds);
        ret.put("apps", appsArray);
        call.resolve(ret);
    }

    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        SharedPreferences prefs = context.getSharedPreferences(
            StudyTrackerWidgetProvider.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        SharedPreferences.Editor editor = prefs.edit();

        Integer todaySeconds = call.getInt("todaySeconds");
        if (todaySeconds != null) {
            editor.putLong(StudyTrackerWidgetProvider.KEY_TODAY_SECONDS, Math.max(0L, todaySeconds.longValue()));
        }

        Integer goalSeconds = call.getInt("goalSeconds");
        if (goalSeconds != null) {
            editor.putLong(StudyTrackerWidgetProvider.KEY_GOAL_SECONDS, Math.max(60L, goalSeconds.longValue()));
        }

        Integer streakDays = call.getInt("streakDays");
        if (streakDays != null) {
            editor.putInt(StudyTrackerWidgetProvider.KEY_STREAK_DAYS, Math.max(0, streakDays));
        }

        String nextExamLabel = call.getString("nextExamLabel");
        if (nextExamLabel != null) {
            editor.putString(StudyTrackerWidgetProvider.KEY_NEXT_EXAM, nextExamLabel);
        }

        String updatedDateKey = call.getString("updatedDateKey");
        if (updatedDateKey != null) {
            editor.putString(StudyTrackerWidgetProvider.KEY_UPDATED_DATE, updatedDateKey);
        }

        if (call.hasOption("timerRunning")) {
            editor.putBoolean(
                StudyTrackerWidgetProvider.KEY_TIMER_RUNNING,
                Boolean.TRUE.equals(call.getBoolean("timerRunning", false))
            );
        }

        String timerSubject = call.getString("timerSubject");
        if (timerSubject != null) {
            editor.putString(StudyTrackerWidgetProvider.KEY_TIMER_SUBJECT, timerSubject);
        }

        if (call.hasOption("timerBaseMs")) {
            Double baseVal = call.getDouble("timerBaseMs");
            editor.putLong(
                StudyTrackerWidgetProvider.KEY_TIMER_BASE_MS,
                baseVal != null && baseVal > 0 ? baseVal.longValue() : 0L
            );
        }

        editor.apply();
        StudyTrackerWidgetProvider.triggerUpdate(context);
        call.resolve();
    }

    @PluginMethod
    public void consumePendingWidgetRoute(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        if (context == null) {
            ret.put("route", JSONObject.NULL);
            call.resolve(ret);
            return;
        }

        SharedPreferences prefs = context.getSharedPreferences(
            StudyTrackerWidgetProvider.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        String route = prefs.getString(StudyTrackerWidgetProvider.KEY_PENDING_ROUTE, null);
        if (route != null) {
            prefs.edit().remove(StudyTrackerWidgetProvider.KEY_PENDING_ROUTE).apply();
            ret.put("route", route);
        } else {
            ret.put("route", JSONObject.NULL);
        }
        call.resolve(ret);
    }

    private void ensureLiveTimerChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel existing = nm.getNotificationChannel(LIVE_TIMER_CHANNEL_ID);
        if (existing != null) return;

        NotificationChannel channel = new NotificationChannel(
            LIVE_TIMER_CHANNEL_ID,
            "Live Study Timer",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Shows your live ticking study timer, subject, and goal progress on your phone and lock screen.");
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        nm.createNotificationChannel(channel);
    }

    @PluginMethod
    public void showLiveTimerNotification(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            int perm = context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS);
            if (perm != PackageManager.PERMISSION_GRANTED) {
                call.resolve();
                return;
            }
        }

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            call.resolve();
            return;
        }

        ensureLiveTimerChannel(context);

        String title = call.getString("title", "StudyTracker");
        String body = call.getString("body", "Study timer is running");
        String subText = call.getString("subText", "");
        Double baseDouble = call.getDouble("chronometerBaseMs");
        long chronometerBaseMs = baseDouble != null ? baseDouble.longValue() : System.currentTimeMillis();
        boolean isCountDown = Boolean.TRUE.equals(call.getBoolean("isCountDown", false));
        boolean isBreak = Boolean.TRUE.equals(call.getBoolean("isBreak", false));
        Integer progressObj = call.getInt("progressPercent", -1);
        int progressPercent = progressObj != null ? progressObj : -1;

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.putExtra(StudyTrackerWidgetProvider.EXTRA_WIDGET_ROUTE, "/timer");
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int pendingFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            LIVE_TIMER_NOTIFICATION_ID,
            openIntent,
            pendingFlags
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(context, LIVE_TIMER_CHANNEL_ID)
            : new Notification.Builder(context);

        builder
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setSmallIcon(context.getApplicationInfo().icon)
            .setContentIntent(contentIntent)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setWhen(chronometerBaseMs)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setColor(isBreak ? Color.parseColor("#3B82F6") : Color.parseColor("#10B981"));

        if (subText != null && !subText.trim().isEmpty()) {
            builder.setSubText(subText.trim());
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.setChronometerCountDown(isCountDown);
        }

        if (progressPercent >= 0) {
            int clampedProgress = Math.max(0, Math.min(100, progressPercent));
            builder.setProgress(100, clampedProgress, false);
        }

        nm.notify(LIVE_TIMER_NOTIFICATION_ID, builder.build());
        call.resolve();
    }

    @PluginMethod
    public void clearLiveTimerNotification(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(LIVE_TIMER_NOTIFICATION_ID);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void startFlipToFocus(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        if (context == null) {
            ret.put("started", false);
            call.resolve(ret);
            return;
        }
        if (sensorManager == null) {
            sensorManager = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
        }
        if (sensorManager == null) {
            ret.put("started", false);
            call.resolve(ret);
            return;
        }
        if (accelerometer == null) {
            accelerometer = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        }
        if (proximitySensor == null) {
            proximitySensor = sensorManager.getDefaultSensor(Sensor.TYPE_PROXIMITY);
        }
        if (accelerometer != null && !flipListening) {
            flipListening = true;
            lastEmittedFaceDown = false;
            pendingFaceDown = null;
            sensorManager.registerListener(this, accelerometer, SensorManager.SENSOR_DELAY_NORMAL);
            if (proximitySensor != null) {
                sensorManager.registerListener(this, proximitySensor, SensorManager.SENSOR_DELAY_NORMAL);
            }
        }
        ret.put("started", flipListening);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopFlipToFocus(PluginCall call) {
        stopFlipSensorsInternal();
        call.resolve();
    }

    private void stopFlipSensorsInternal() {
        flipListening = false;
        pendingFaceDown = null;
        flipHandler.removeCallbacks(emitFlipRunnable);
        if (sensorManager != null) {
            try {
                sensorManager.unregisterListener(this);
            } catch (Exception ignored) {
                // Safe unregister
            }
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopFlipSensorsInternal();
        super.handleOnDestroy();
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!flipListening || event == null || event.sensor == null) return;
        if (event.sensor.getType() == Sensor.TYPE_PROXIMITY) {
            float maxRange = event.sensor.getMaximumRange();
            isNearProximity = event.values.length > 0 && event.values[0] < Math.min(5f, maxRange);
            return;
        }
        if (event.sensor.getType() == Sensor.TYPE_ACCELEROMETER && event.values.length >= 3) {
            float x = event.values[0];
            float y = event.values[1];
            float z = event.values[2];
            boolean tiltedFaceDown = z < -8.0f && Math.abs(x) < 3.5f && Math.abs(y) < 3.5f;
            boolean faceDown = tiltedFaceDown && (proximitySensor == null || isNearProximity);
            if (faceDown == lastEmittedFaceDown) {
                pendingFaceDown = null;
                flipHandler.removeCallbacks(emitFlipRunnable);
                return;
            }
            if (pendingFaceDown == null || pendingFaceDown != faceDown) {
                pendingFaceDown = faceDown;
                flipHandler.removeCallbacks(emitFlipRunnable);
                flipHandler.postDelayed(emitFlipRunnable, faceDown ? 2000L : 1200L);
            }
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // Not needed
    }
}

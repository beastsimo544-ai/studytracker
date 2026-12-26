package com.studytracker.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class StudyTrackerWidgetProvider extends AppWidgetProvider {

    public static final String PREFS_NAME = "studytracker_widget_prefs";
    public static final String KEY_TODAY_SECONDS = "today_seconds";
    public static final String KEY_GOAL_SECONDS = "goal_seconds";
    public static final String KEY_STREAK_DAYS = "streak_days";
    public static final String KEY_NEXT_EXAM = "next_exam_label";
    public static final String KEY_UPDATED_DATE = "updated_date_key";
    public static final String KEY_TIMER_RUNNING = "timer_running";
    public static final String KEY_TIMER_SUBJECT = "timer_subject";
    public static final String KEY_TIMER_BASE_MS = "timer_base_ms";
    public static final String KEY_PENDING_ROUTE = "pending_route";
    public static final String EXTRA_WIDGET_ROUTE = "widget_route";

    private static String getTodayDateKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    private static String formatDuration(long totalSeconds) {
        long safe = Math.max(0L, totalSeconds);
        long hours = safe / 3600L;
        long mins = (safe % 3600L) / 60L;
        if (hours > 0L) {
            return hours + "h " + mins + "m";
        }
        if (mins > 0L) {
            return mins + "m";
        }
        return safe + "s";
    }

    public static void triggerUpdate(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        ComponentName provider = new ComponentName(context, StudyTrackerWidgetProvider.class);
        int[] widgetIds = manager.getAppWidgetIds(provider);
        if (widgetIds != null && widgetIds.length > 0) {
            for (int widgetId : widgetIds) {
                updateAppWidget(context, manager, widgetId);
            }
        }
    }

    static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String todayKey = getTodayDateKey();
        String storedDate = prefs.getString(KEY_UPDATED_DATE, "");

        long todaySeconds = todayKey.equals(storedDate)
                ? Math.max(0L, prefs.getLong(KEY_TODAY_SECONDS, 0L))
                : 0L;
        long goalSeconds = Math.max(60L, prefs.getLong(KEY_GOAL_SECONDS, 7200L));
        int streakDays = Math.max(0, prefs.getInt(KEY_STREAK_DAYS, 0));
        String nextExam = prefs.getString(KEY_NEXT_EXAM, "Open StudyTracker");
        boolean timerRunning = prefs.getBoolean(KEY_TIMER_RUNNING, false);
        String timerSubject = prefs.getString(KEY_TIMER_SUBJECT, "");
        long timerBaseMs = prefs.getLong(KEY_TIMER_BASE_MS, 0L);

        int progressPct = (int) Math.min(100L, Math.max(0L, Math.round((todaySeconds * 100.0) / goalSeconds)));

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_studytracker);
        views.setTextViewText(R.id.widget_today_time, formatDuration(todaySeconds));
        if (timerRunning && timerBaseMs > 0L) {
            long elapsedSinceStart = Math.max(0L, System.currentTimeMillis() - timerBaseMs);
            long chronoBase = SystemClock.elapsedRealtime() - elapsedSinceStart;
            views.setViewVisibility(R.id.widget_today_time, View.GONE);
            views.setViewVisibility(R.id.widget_chronometer, View.VISIBLE);
            views.setChronometer(R.id.widget_chronometer, chronoBase, null, true);
        } else {
            views.setChronometer(R.id.widget_chronometer, SystemClock.elapsedRealtime(), null, false);
            views.setViewVisibility(R.id.widget_chronometer, View.GONE);
            views.setViewVisibility(R.id.widget_today_time, View.VISIBLE);
        }
        views.setTextViewText(R.id.widget_goal_text, "Goal: " + formatDuration(goalSeconds));
        views.setTextViewText(R.id.widget_streak, "🔥 " + streakDays + "d streak");
        String subtitle = timerRunning
                ? (timerSubject != null && !timerSubject.trim().isEmpty()
                    ? "Studying: " + timerSubject.trim()
                    : "Timer running")
                : nextExam;
        views.setTextViewText(R.id.widget_next_exam, subtitle);
        views.setTextViewText(R.id.widget_start_btn, timerRunning ? "⏸ Pause" : "▶ Start");
        views.setProgressBar(R.id.widget_progress, 100, progressPct, false);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent startIntent = new Intent(context, MainActivity.class);
        startIntent.setAction("com.studytracker.app.ACTION_WIDGET_TIMER");
        startIntent.putExtra(EXTRA_WIDGET_ROUTE, "/timer?widgetAction=toggle");
        startIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent startPending = PendingIntent.getActivity(context, 101, startIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_start_btn, startPending);

        Intent rootIntent = new Intent(context, MainActivity.class);
        rootIntent.setAction("com.studytracker.app.ACTION_WIDGET_DASHBOARD");
        rootIntent.putExtra(EXTRA_WIDGET_ROUTE, "/dashboard");
        rootIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent rootPending = PendingIntent.getActivity(context, 102, rootIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_root, rootPending);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }
}

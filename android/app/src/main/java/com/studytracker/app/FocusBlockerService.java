package com.studytracker.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

public class FocusBlockerService extends Service {

    public static final String ACTION_START = "com.studytracker.app.ACTION_START_BLOCKER";
    public static final String ACTION_STOP = "com.studytracker.app.ACTION_STOP_BLOCKER";
    public static final String EXTRA_SUBJECT = "subject";
    public static final String EXTRA_CUSTOM_PACKAGES = "blockedPackages";
    public static final String EXTRA_ALLOWED_PACKAGES = "allowedPackages";

    private static final String CHANNEL_ID = "studytracker_focus_shield";
    private static final int NOTIFICATION_ID = 4401;
    private static final long POLL_INTERVAL_MS = 1500L;
    private static final long SELF_FOREGROUND_POLL_INTERVAL_MS = 2500L;
    private static final long SNOOZE_DURATION_MS = 5L * 60L * 1000L;

    private static final List<String> DEFAULT_DISTRACTING_KEYWORDS = Arrays.asList(
        "tiktok",
        "musically",
        "instagram",
        "youtube",
        "snapchat",
        "facebook",
        "katana",
        "twitter",
        "reddit",
        "twitch",
        "netflix",
        "pinterest",
        "roblox",
        "supercell",
        "pubg",
        "threads",
        "discord"
    );

    private Handler mainHandler;
    private HandlerThread pollThread;
    private Handler pollHandler;
    private PowerManager powerManager;
    private BroadcastReceiver screenStateReceiver;
    private volatile boolean isScreenInteractive = true;
    private volatile boolean isDestroyed = false;
    private WindowManager windowManager;
    private View overlayView;
    private TextView overlayMessageView;
    private volatile String activeSubject = "Focus Session";
    private final Set<String> customBlockedPackages = new HashSet<>();
    private final Set<String> customAllowedKeywords = new HashSet<>();
    private volatile long snoozeUntilMs = 0L;
    private String currentBlockedPkg = null;

    private final Runnable pollRunnable = new Runnable() {
        @Override
        public void run() {
            if (isDestroyed) return;
            if (!isScreenInteractive || !isDeviceInteractive()) {
                isScreenInteractive = false;
                if (mainHandler != null) {
                    mainHandler.post(FocusBlockerService.this::removeOverlay);
                }
                return;
            }
            long nextDelayMs = checkForegroundApp();
            if (!isDestroyed && isScreenInteractive && pollHandler != null) {
                pollHandler.postDelayed(this, nextDelayMs);
            }
        }
    };

    private boolean isDeviceInteractive() {
        if (powerManager == null) return true;
        try {
            return powerManager.isInteractive();
        } catch (Exception ignored) {
            return true;
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        mainHandler = new Handler(Looper.getMainLooper());
        pollThread = new HandlerThread("FocusBlockerPoll");
        pollThread.start();
        pollHandler = new Handler(pollThread.getLooper());
        powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        isScreenInteractive = isDeviceInteractive();
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        createNotificationChannel();

        screenStateReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent == null || intent.getAction() == null) return;
                String action = intent.getAction();
                if (Intent.ACTION_SCREEN_OFF.equals(action)) {
                    isScreenInteractive = false;
                    if (pollHandler != null) {
                        pollHandler.removeCallbacks(pollRunnable);
                    }
                    if (mainHandler != null) {
                        mainHandler.post(FocusBlockerService.this::removeOverlay);
                    }
                } else if (Intent.ACTION_SCREEN_ON.equals(action)) {
                    isScreenInteractive = true;
                    if (!isDestroyed && pollHandler != null) {
                        pollHandler.removeCallbacks(pollRunnable);
                        pollHandler.post(pollRunnable);
                    }
                }
            }
        };
        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(screenStateReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(screenStateReceiver, filter);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            if (pollHandler != null) {
                pollHandler.removeCallbacks(pollRunnable);
            }
            if (mainHandler != null) {
                mainHandler.post(this::removeOverlay);
            }
            stopSelf();
            return START_NOT_STICKY;
        }

        if (intent != null) {
            String subj = intent.getStringExtra(EXTRA_SUBJECT);
            if (subj != null && !subj.trim().isEmpty()) {
                activeSubject = subj.trim();
            }
            ArrayList<String> extras = intent.getStringArrayListExtra(EXTRA_CUSTOM_PACKAGES);
            synchronized (customBlockedPackages) {
                customBlockedPackages.clear();
                if (extras != null) {
                    for (String pkg : extras) {
                        if (pkg != null && !pkg.trim().isEmpty()) {
                            customBlockedPackages.add(pkg.trim().toLowerCase(Locale.US));
                        }
                    }
                }
            }
            ArrayList<String> allowedExtras = intent.getStringArrayListExtra(EXTRA_ALLOWED_PACKAGES);
            synchronized (customAllowedKeywords) {
                customAllowedKeywords.clear();
                if (allowedExtras != null) {
                    for (String pkg : allowedExtras) {
                        if (pkg != null && !pkg.trim().isEmpty()) {
                            customAllowedKeywords.add(pkg.trim().toLowerCase(Locale.US));
                        }
                    }
                }
            }
        }

        Notification notification = buildServiceNotification();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        isScreenInteractive = isDeviceInteractive();
        if (pollHandler != null) {
            pollHandler.removeCallbacks(pollRunnable);
            if (isScreenInteractive) {
                pollHandler.post(pollRunnable);
            }
        }
        return START_STICKY;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "StudyTracker Focus Shield",
                    NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Active while blocking distracting apps during a StudyTracker Focus session.");
                nm.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildServiceNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int pendingFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, pendingFlags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        return builder
            .setContentTitle("StudyTracker Focus Shield Active")
            .setContentText("Blocking distracting apps · " + activeSubject)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentIntent(pi)
            .setOngoing(true)
            .build();
    }

    @SuppressWarnings("deprecation")
    private long checkForegroundApp() {
        long now = System.currentTimeMillis();
        if (now < snoozeUntilMs) {
            if (mainHandler != null) {
                mainHandler.post(this::removeOverlay);
            }
            return SELF_FOREGROUND_POLL_INTERVAL_MS;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            if (mainHandler != null) {
                mainHandler.post(this::removeOverlay);
            }
            return SELF_FOREGROUND_POLL_INTERVAL_MS;
        }

        UsageStatsManager usm = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
        if (usm == null) return POLL_INTERVAL_MS;

        UsageEvents events = usm.queryEvents(now - 10000L, now);
        if (events == null) return POLL_INTERVAL_MS;

        String latestPkg = null;
        long latestTs = 0L;
        UsageEvents.Event event = new UsageEvents.Event();
        while (events.hasNextEvent()) {
            events.getNextEvent(event);
            int type = event.getEventType();
            boolean isResumed = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? (type == UsageEvents.Event.ACTIVITY_RESUMED)
                : (type == UsageEvents.Event.MOVE_TO_FOREGROUND);
            if (isResumed) {
                if (event.getTimeStamp() >= latestTs) {
                    latestTs = event.getTimeStamp();
                    latestPkg = event.getPackageName();
                }
            }
        }

        if (latestPkg == null || latestPkg.equals(getPackageName())) {
            if (mainHandler != null) {
                mainHandler.post(this::removeOverlay);
            }
            return SELF_FOREGROUND_POLL_INTERVAL_MS;
        }

        final String targetPkg = latestPkg;
        if (isPackageDistracting(targetPkg)) {
            if (mainHandler != null) {
                mainHandler.post(() -> showOverlayForPackage(targetPkg));
            }
        } else {
            if (mainHandler != null) {
                mainHandler.post(this::removeOverlay);
            }
        }
        return POLL_INTERVAL_MS;
    }

    private boolean isPackageDistracting(String pkg) {
        String lower = pkg.toLowerCase(Locale.US);
        synchronized (customAllowedKeywords) {
            if (customAllowedKeywords.contains(lower)) {
                return false;
            }
            for (String allowed : customAllowedKeywords) {
                if (allowed.length() >= 4 && lower.contains(allowed)) {
                    return false;
                }
            }
        }
        synchronized (customBlockedPackages) {
            if (customBlockedPackages.contains(lower)) {
                return true;
            }
            for (String blocked : customBlockedPackages) {
                if (blocked.length() >= 4 && lower.contains(blocked)) {
                    return true;
                }
            }
        }
        for (String kw : DEFAULT_DISTRACTING_KEYWORDS) {
            if (lower.contains(kw)) {
                return true;
            }
        }
        return false;
    }

    private String resolveAppLabel(String pkg) {
        PackageManager pm = getPackageManager();
        if (pm != null) {
            try {
                ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
                CharSequence label = pm.getApplicationLabel(info);
                if (label != null && label.length() > 0) {
                    return label.toString();
                }
            } catch (PackageManager.NameNotFoundException ignored) {
                // Fallback below
            }
        }
        return pkg;
    }

    private int dp(int value) {
        return Math.round(
            TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
            )
        );
    }

    private void showOverlayForPackage(String pkg) {
        if (windowManager == null) return;
        String appName = resolveAppLabel(pkg);
        String msgText = appName + " is blocked while studying " + activeSubject + ".";

        if (overlayView != null) {
            if (!pkg.equals(currentBlockedPkg) && overlayMessageView != null) {
                overlayMessageView.setText(msgText);
                currentBlockedPkg = pkg;
            }
            return;
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#F209090B"));
        root.setPadding(dp(24), dp(24), dp(24), dp(24));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(24), dp(28), dp(24), dp(24));

        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.parseColor("#111113"));
        cardBg.setCornerRadius(dp(22));
        cardBg.setStroke(dp(1), Color.parseColor("#5510B981"));
        card.setBackground(cardBg);

        TextView pill = new TextView(this);
        pill.setText("🛡️ STRICT FOCUS SHIELD");
        pill.setTextColor(Color.parseColor("#6EE7B7"));
        pill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        pill.setTypeface(null, Typeface.BOLD);
        pill.setPadding(dp(12), dp(5), dp(12), dp(5));
        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(Color.parseColor("#2410B981"));
        pillBg.setCornerRadius(dp(99));
        pill.setBackground(pillBg);
        card.addView(pill);

        TextView title = new TextView(this);
        title.setText("Stay Locked In");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        titleLp.topMargin = dp(16);
        card.addView(title, titleLp);

        TextView msg = new TextView(this);
        msg.setText(msgText);
        msg.setTextColor(Color.parseColor("#A1A1AA"));
        msg.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        msg.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams msgLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        msgLp.topMargin = dp(8);
        card.addView(msg, msgLp);
        overlayMessageView = msg;

        Button returnBtn = new Button(this);
        returnBtn.setText("Return to StudyTracker");
        returnBtn.setAllCaps(false);
        returnBtn.setTextColor(Color.BLACK);
        returnBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        returnBtn.setTypeface(null, Typeface.BOLD);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.WHITE);
        btnBg.setCornerRadius(dp(12));
        returnBtn.setBackground(btnBg);
        LinearLayout.LayoutParams returnLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(46)
        );
        returnLp.topMargin = dp(22);
        returnBtn.setOnClickListener(v -> {
            removeOverlay();
            Intent openIntent = new Intent(FocusBlockerService.this, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(openIntent);
        });
        card.addView(returnBtn, returnLp);

        Button snoozeBtn = new Button(this);
        snoozeBtn.setText("Snooze Shield for 5 Minutes");
        snoozeBtn.setAllCaps(false);
        snoozeBtn.setTextColor(Color.parseColor("#A1A1AA"));
        snoozeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        GradientDrawable snoozeBg = new GradientDrawable();
        snoozeBg.setColor(Color.TRANSPARENT);
        snoozeBg.setCornerRadius(dp(12));
        snoozeBg.setStroke(dp(1), Color.parseColor("#33FFFFFF"));
        snoozeBtn.setBackground(snoozeBg);
        LinearLayout.LayoutParams snoozeLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(40)
        );
        snoozeLp.topMargin = dp(10);
        snoozeBtn.setOnClickListener(v -> {
            snoozeUntilMs = System.currentTimeMillis() + SNOOZE_DURATION_MS;
            removeOverlay();
        });
        card.addView(snoozeBtn, snoozeLp);

        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        root.addView(card, cardLp);

        int layoutType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            layoutType,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        );
        params.gravity = Gravity.CENTER;

        try {
            windowManager.addView(root, params);
            overlayView = root;
            currentBlockedPkg = pkg;
        } catch (Exception ignored) {
            overlayView = null;
        }
    }

    private void removeOverlay() {
        if (overlayView != null && windowManager != null) {
            try {
                windowManager.removeView(overlayView);
            } catch (Exception ignored) {
                // Ignore if already detached
            }
            overlayView = null;
            overlayMessageView = null;
            currentBlockedPkg = null;
        }
    }

    @Override
    public void onDestroy() {
        isDestroyed = true;
        if (pollHandler != null) {
            pollHandler.removeCallbacks(pollRunnable);
        }
        if (screenStateReceiver != null) {
            try {
                unregisterReceiver(screenStateReceiver);
            } catch (Exception ignored) {
                // Ignore if not registered
            }
            screenStateReceiver = null;
        }
        if (pollThread != null) {
            pollThread.quitSafely();
            pollThread = null;
        }
        removeOverlay();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

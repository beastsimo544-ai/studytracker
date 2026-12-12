package com.studytracker.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private void storeWidgetRouteIfPresent(Intent intent) {
        if (intent == null) return;
        String route = intent.getStringExtra(StudyTrackerWidgetProvider.EXTRA_WIDGET_ROUTE);
        if (route != null && route.startsWith("/")) {
            SharedPreferences prefs = getSharedPreferences(
                StudyTrackerWidgetProvider.PREFS_NAME,
                Context.MODE_PRIVATE
            );
            prefs.edit()
                .putString(StudyTrackerWidgetProvider.KEY_PENDING_ROUTE, route)
                .apply();
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenTimePlugin.class);
        super.onCreate(savedInstanceState);
        storeWidgetRouteIfPresent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        storeWidgetRouteIfPresent(intent);
    }
}

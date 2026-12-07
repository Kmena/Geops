package com.geops.mobile

import android.Manifest
import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationExitInfo
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.PowerManager
import android.os.Bundle
import android.os.SystemClock
import java.nio.charset.StandardCharsets
import java.time.Instant
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

/** Corporate-only lifecycle evidence. It never starts, stops or controls GPS. */
internal object LifecycleDiagnostics {
    private const val PREFS = "geops_lifecycle_diagnostics"
    private const val MAX_EVENTS = 512
    private const val HEARTBEAT_MS = 5 * 60_000L
    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun instant(ms: Long) = Instant.ofEpochMilli(ms).toString()
    private fun time(context: Context, key: String): Any = prefs(context).getLong(key, 0L)
        .takeIf { it > 0L }?.let(::instant) ?: JSONObject.NULL
    private fun bootAt(): Long = System.currentTimeMillis() - SystemClock.elapsedRealtime()
    private fun queue(context: Context): JSONArray = runCatching {
        JSONArray(prefs(context).getString("events", "[]"))
    }.getOrDefault(JSONArray())

    @Synchronized fun record(context: Context, type: String, reason: String? = null,
                             source: String = "ANDROID_CALLBACK", at: Long = System.currentTimeMillis(),
                             id: String = UUID.randomUUID().toString()) {
        if (!AppVariant.corporate) return
        val events = queue(context)
        if (events.length() >= MAX_EVENTS) {
            // Preserve pending evidence. The counter makes any storage exhaustion visible.
            val state = prefs(context)
            state.edit().putInt("overflow", state.getInt("overflow", 0) + 1).commit()
            return
        }
        val event = JSONObject().put("event_id", id).put("type", type)
            .put("occurred_at", instant(at)).put("source", source)
            .put("severity", LifecycleEventRules.severity(type))
            .put("reason_code", reason ?: JSONObject.NULL)
        events.put(event)
        check(prefs(context).edit().putString("events", events.toString())
            .putLong(if (type in setOf("GPS_SERVICE_STOPPED", "GPS_PROVIDER_INTERRUPTED",
                "PROCESS_EXIT_DETECTED", "APPLICATION_CRASH", "NETWORK_LOST"))
                "last_interruption" else if (type in setOf("GPS_SERVICE_STARTED",
                    "GPS_PROVIDER_RECOVERED", "PROCESS_STARTED", "NETWORK_RECOVERED"))
                "last_recovery" else "last_event", at)
            .apply {
                if (type == "PROCESS_EXIT_DETECTED" || type == "APPLICATION_CRASH")
                    putString("last_exit_reason", reason)
                if (type == "GPS_SERVICE_STARTED") putLong("service_activity", at)
                if (type == "GPS_SERVICE_STARTED") putLong("last_gps_started", at)
                if (type == "DEVICE_BOOT_COMPLETED") putLong("last_boot_completed", at)
                if (type == "PROCESS_STARTED") putLong("last_process_started", at)
                if (type == "APPLICATION_FOREGROUND") putLong("last_foreground", at)
            }.commit())
        runCatching {
            if (type in setOf("NETWORK_RECOVERED", "GPS_PROVIDER_INTERRUPTED",
                    "GPS_PROVIDER_RECOVERED")) SyncJobs.enqueuePendingNow(context)
            else SyncJobs.enqueuePending(context, 0)
        }
    }

    @Synchronized fun pending(context: Context, limit: Int = 16): JSONArray {
        val result = JSONArray()
        val events = queue(context)
        for (i in 0 until minOf(limit, events.length())) result.put(events.getJSONObject(i))
        return result
    }

    @Synchronized fun acknowledge(context: Context, ids: Set<String>) {
        if (ids.isEmpty()) return
        val remaining = JSONArray()
        val events = queue(context)
        for (i in 0 until events.length()) {
            val event = events.getJSONObject(i)
            if (event.getString("event_id") !in ids) remaining.put(event)
        }
        check(prefs(context).edit().putString("events", remaining.toString()).commit())
    }

    @Synchronized fun status(context: Context, lastSyncAttempt: Long? = null): JSONObject =
        JSONObject().put("reboot_detected_at", instant(bootAt()))
            .put("last_boot_completed_at", time(context, "last_boot_completed"))
            .put("last_process_started_at", time(context, "last_process_started"))
            .put("last_auto_process_started_at", time(context, "last_auto_process_started"))
            .put("recovery_mechanism", prefs(context).getString("recovery_mechanism", null)
                ?: JSONObject.NULL)
            .put("last_gps_started_at", time(context, "last_gps_started"))
            .put("first_capture_after_boot_at", time(context, "first_capture_after_boot"))
            .put("first_ack_after_boot_at", time(context, "first_ack_after_boot"))
            .put("heartbeat_at", time(context, "heartbeat"))
            .put("last_service_activity_at", time(context, "service_activity"))
            .put("last_interruption_at", time(context, "last_interruption"))
            .put("last_recovery_at", time(context, "last_recovery"))
            .put("last_exit_reason", prefs(context).getString("last_exit_reason", null)
                ?: JSONObject.NULL)
            .put("last_sync_attempt_at", lastSyncAttempt?.let(::instant) ?: JSONObject.NULL)
            .put("pending_events", queue(context).length())

    /** A persisted job can start the process after boot even when BOOT_COMPLETED is suppressed. */
    @Synchronized fun notePersistentJob(context: Context) {
        if (!AppVariant.corporate) return
        val state = prefs(context)
        val started = state.getLong("last_process_started", 0L)
        val firstAfterBoot = state.getLong("first_process_after_boot", 0L)
        val now = System.currentTimeMillis()
        if (firstAfterBoot > 0L && kotlin.math.abs(started - firstAfterBoot) < 10_000L &&
            started >= bootAt() - 5_000L && now - started in 0..120_000L &&
            state.getLong("last_boot_completed", 0L) < started &&
            state.getLong("last_foreground", 0L) < started) {
            check(state.edit().putLong("last_auto_process_started", started)
                .putString("recovery_mechanism", "PERSISTED_JOB_OBSERVED").commit())
        }
    }

    @Synchronized fun observeGpsAfterBoot(context: Context, captureAt: Long?, ackAt: Long?) {
        if (!AppVariant.corporate) return
        val state = prefs(context)
        val boot = bootAt()
        val previousBoot = state.getLong("first_observation_boot", 0L)
        val edit = state.edit()
        if (kotlin.math.abs(previousBoot - boot) > 60_000L) {
            edit.putLong("first_observation_boot", boot)
                .remove("first_capture_after_boot").remove("first_ack_after_boot")
        }
        if (captureAt != null && captureAt >= boot - 5_000L &&
            (previousBoot != boot && kotlin.math.abs(previousBoot - boot) > 60_000L ||
                state.getLong("first_capture_after_boot", 0L) == 0L))
            edit.putLong("first_capture_after_boot", captureAt)
        if (ackAt != null && ackAt >= boot - 5_000L &&
            (previousBoot != boot && kotlin.math.abs(previousBoot - boot) > 60_000L ||
                state.getLong("first_ack_after_boot", 0L) == 0L))
            edit.putLong("first_ack_after_boot", ackAt)
        check(edit.commit())
    }

    /** A heartbeat is an observation, not a claim that the process stayed alive afterward. */
    @Synchronized fun heartbeat(context: Context, report: LocalDiagnosticReport) {
        if (!AppVariant.corporate) return
        val gps = report.telemetry.optJSONObject("gps")
        fun timestamp(key: String) = runCatching { gps?.optString(key)
            ?.takeIf { it.isNotBlank() && it != "null" }?.let { Instant.parse(it).toEpochMilli() }
        }.getOrNull()
        observeGpsAfterBoot(context, timestamp("last_capture_at"), timestamp("last_ack_at"))
        val now = System.currentTimeMillis()
        val state = prefs(context)
        if (now - state.getLong("heartbeat", 0L) < HEARTBEAT_MS) return
        val service = report.telemetry.optJSONObject("gps")?.optString("service") ?: "UNKNOWN"
        val execution = report.telemetry.optJSONObject("execution")
        val permissions = report.telemetry.optJSONObject("permissions")
        val permissionNames = mapOf("fine" to "FINE_LOCATION", "coarse" to "COARSE_LOCATION",
            "background" to "BACKGROUND_LOCATION", "notifications" to "NOTIFICATIONS")
        for ((key, reason) in permissionNames) {
            val current = permissions?.optString(key) ?: "UNKNOWN"
            if (state.getString("perm_$key", null) == "GRANTED" && current != "GRANTED")
                record(context, "PERMISSION_REVOKED", reason, "LOCAL_OBSERVATION", now)
        }
        val exempt = execution?.opt("battery_exempt")?.toString() ?: "null"
        val previousExempt = state.getString("battery_exempt", null)
        if (previousExempt != null && previousExempt != exempt)
            record(context, "BATTERY_OPTIMIZATION_CHANGED", null, "LOCAL_OBSERVATION", now)
        val edit = state.edit().putLong("heartbeat", now)
            .putLong("service_activity", if (service == "RUNNING_OBSERVED") now
                else state.getLong("service_activity", 0L))
            .putString("service", service).putString("battery_exempt", exempt)
        for (key in permissionNames.keys)
            edit.putString("perm_$key", permissions?.optString(key) ?: "UNKNOWN")
        check(edit.commit())
    }

    fun recent(context: Context): List<String> {
        val events = queue(context)
        return (maxOf(0, events.length() - 8) until events.length()).map { index ->
            val event = events.getJSONObject(index)
            "${event.optString("occurred_at")} · ${event.optString("type")} · " +
                (event.optString("reason_code").takeUnless { it == "null" } ?: "sin motivo")
        }.asReversed()
    }

    fun initialize(app: Application) {
        if (!AppVariant.corporate) return
        val state = prefs(app)
        val boot = bootAt()
        val previousBoot = state.getLong("seen_boot_epoch", 0L)
        val firstInNewBoot = previousBoot > 0L &&
            kotlin.math.abs(previousBoot - boot) > 60_000L
        val bootEdit = state.edit().putLong("seen_boot_epoch", boot)
        if (firstInNewBoot) bootEdit.putLong("first_process_after_boot", System.currentTimeMillis())
            .remove("recovery_mechanism")
            .remove("last_auto_process_started")
        check(bootEdit.commit())
        runCatching { recordHistoricalExits(app) }
        record(app, "PROCESS_STARTED")
        var visible = 0
        app.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
            override fun onActivityStarted(activity: Activity) {
                if (++visible == 1) record(app, "APPLICATION_FOREGROUND")
            }
            override fun onActivityStopped(activity: Activity) {
                if (--visible == 0) record(app, "APPLICATION_BACKGROUND")
            }
            override fun onActivityCreated(a: Activity, b: Bundle?) = Unit
            override fun onActivityResumed(a: Activity) = Unit
            override fun onActivityPaused(a: Activity) = Unit
            override fun onActivitySaveInstanceState(a: Activity, b: Bundle) = Unit
            override fun onActivityDestroyed(a: Activity) = Unit
        })
        val power = app.getSystemService(PowerManager::class.java)
        var idle = power.isDeviceIdleMode
        val location = app.getSystemService(LocationManager::class.java)
        var gpsAvailable = location.isProviderEnabled(LocationManager.GPS_PROVIDER)
        app.registerReceiver(object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                when (intent.action) {
                    PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED -> {
                        val next = power.isDeviceIdleMode
                        if (next != idle) { idle = next; record(context,
                            if (next) "DOZE_ENTERED" else "DOZE_EXITED") }
                    }
                    Intent.ACTION_BATTERY_LOW -> record(context, "BATTERY_LOW")
                    LocationManager.PROVIDERS_CHANGED_ACTION -> {
                        val next = location.isProviderEnabled(LocationManager.GPS_PROVIDER)
                        if (next != gpsAvailable) {
                            gpsAvailable = next
                            record(context, if (next) "GPS_PROVIDER_RECOVERED"
                                else "GPS_PROVIDER_INTERRUPTED")
                            if (next) AgentRuntime.requestGpsRecovery(context)
                        }
                    }
                }
            }
        }, IntentFilter().apply {
            addAction(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED)
            addAction(Intent.ACTION_BATTERY_LOW)
            addAction(LocationManager.PROVIDERS_CHANGED_ACTION)
        })
        val network = app.getSystemService(ConnectivityManager::class.java)
        var connected = network.getNetworkCapabilities(network.activeNetwork)
            ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        network.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(n: Network) = Unit
            override fun onCapabilitiesChanged(n: Network, capabilities: NetworkCapabilities) {
                updateNetwork(capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))
            }
            override fun onLost(n: Network) { updateNetwork(false) }
            private fun updateNetwork(next: Boolean) {
                if (next != connected) { connected = next; record(app,
                    if (next) "NETWORK_RECOVERED" else "NETWORK_LOST") }
            }
        })
    }

    private fun recordHistoricalExits(context: Context) {
        if (Build.VERSION.SDK_INT < 30) return
        val manager = context.getSystemService(ActivityManager::class.java)
        val exits = manager.getHistoricalProcessExitReasons(context.packageName, 0, 20)
        val seen = runCatching { JSONArray(prefs(context).getString("exit_ids", "[]")) }
            .getOrDefault(JSONArray())
        for (exit in exits.asReversed()) {
            val reason = when (exit.reason) {
                ApplicationExitInfo.REASON_CRASH -> "JAVA_CRASH"
                ApplicationExitInfo.REASON_CRASH_NATIVE -> "NATIVE_CRASH"
                ApplicationExitInfo.REASON_ANR -> "ANR"
                ApplicationExitInfo.REASON_LOW_MEMORY -> "LOW_MEMORY"
                ApplicationExitInfo.REASON_USER_REQUESTED, ApplicationExitInfo.REASON_USER_STOPPED -> "USER_REQUESTED"
                ApplicationExitInfo.REASON_PACKAGE_UPDATED -> "PACKAGE_UPDATED"
                ApplicationExitInfo.REASON_DEPENDENCY_DIED, ApplicationExitInfo.REASON_SIGNALED,
                ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "SYSTEM_TERMINATED"
                else -> "UNKNOWN_REASON"
            }
            val id = UUID.nameUUIDFromBytes(
                "${context.packageName}:${exit.timestamp}:${exit.pid}:${exit.reason}"
                    .toByteArray(StandardCharsets.UTF_8)).toString()
            if ((0 until seen.length()).any { seen.optString(it) == id }) continue
            if (queue(context).length() >= MAX_EVENTS) break
            record(context, if (reason in setOf("JAVA_CRASH", "NATIVE_CRASH", "ANR"))
                "APPLICATION_CRASH" else "PROCESS_EXIT_DETECTED", reason,
                "PROCESS_EXIT_HISTORY", exit.timestamp, id)
            seen.put(id)
            val bounded = JSONArray()
            for (index in maxOf(0, seen.length() - 64) until seen.length())
                bounded.put(seen.getString(index))
            check(prefs(context).edit().putString("exit_ids", bounded.toString()).commit())
        }
    }
}

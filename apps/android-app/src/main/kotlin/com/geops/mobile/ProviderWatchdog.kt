package com.geops.mobile

/** Monotonic, process-local absence monitor. A callback alone never proves a valid fix. */
internal class ProviderWatchdog(private val startedElapsedMs: Long) {
    enum class Action { NONE, RENEW, FALLBACK }
    data class Decision(val gapMs: Long, val warning: Boolean, val critical: Boolean,
                        val action: Action, val coolingDown: Boolean)

    private var lastCallbackElapsedMs = -1L
    private var lastRequestElapsedMs = -1L
    private var lastValidElapsedMs = -1L
    private var lastPersistedElapsedMs = -1L
    private var lastAttemptElapsedMs = -1L
    private var lastRenewElapsedMs = -1L
    private var lastFallbackElapsedMs = -1L
    private var warnedForMs = -1L
    private var criticalForMs = -1L
    private var attempts = 0

    fun requested(nowElapsedMs: Long) {
        if (nowElapsedMs >= startedElapsedMs)
            lastRequestElapsedMs = maxOf(lastRequestElapsedMs, nowElapsedMs)
    }

    fun callback(nowElapsedMs: Long, valid: Boolean, persisted: Boolean): Boolean {
        if (nowElapsedMs < startedElapsedMs) return false
        val recovered = valid && lastAttemptElapsedMs >= 0 && lastValidElapsedMs < lastAttemptElapsedMs
        lastCallbackElapsedMs = maxOf(lastCallbackElapsedMs, nowElapsedMs)
        if (valid) {
            lastValidElapsedMs = maxOf(lastValidElapsedMs, nowElapsedMs)
            attempts = 0
        }
        if (persisted) lastPersistedElapsedMs = maxOf(lastPersistedElapsedMs, nowElapsedMs)
        return recovered
    }

    fun evaluate(nowElapsedMs: Long, provider: String, authorized: Boolean,
                 storageSafe: Boolean): Decision {
        val basis = if (lastValidElapsedMs >= 0) lastValidElapsedMs else startedElapsedMs
        val gap = (nowElapsedMs - basis).coerceAtLeast(0L)
        val warning = gap >= 120_000L && warnedForMs != basis
        if (warning) warnedForMs = basis
        val critical = gap >= 600_000L && criticalForMs != basis
        if (critical) criticalForMs = basis
        if (!authorized || !storageSafe) return Decision(gap, warning, critical, Action.NONE, false)
        val cooldown = minOf(300_000L, 120_000L shl attempts.coerceAtMost(2))
        val cooling = lastAttemptElapsedMs >= 0 && nowElapsedMs - lastAttemptElapsedMs < cooldown
        val fallback = gap >= 300_000L && lastRenewElapsedMs >= 0 &&
            lastFallbackElapsedMs < lastRenewElapsedMs &&
            nowElapsedMs - lastRenewElapsedMs >= 120_000L &&
            provider in setOf("FUSED_GMS", "GPS_PLATFORM")
        val action = when {
            fallback -> Action.FALLBACK
            gap >= 180_000L && !cooling -> Action.RENEW
            else -> Action.NONE
        }
        return Decision(gap, warning, critical, action, cooling && gap >= 180_000L)
    }

    fun attempted(nowElapsedMs: Long, action: Action) {
        if (action == Action.NONE) return
        lastAttemptElapsedMs = nowElapsedMs
        if (action == Action.RENEW) lastRenewElapsedMs = nowElapsedMs
        if (action == Action.FALLBACK) lastFallbackElapsedMs = nowElapsedMs
        attempts++
    }

    fun lastCallbackElapsedMs() = lastCallbackElapsedMs
    fun lastRequestElapsedMs() = lastRequestElapsedMs
    fun lastValidElapsedMs() = lastValidElapsedMs
    fun lastPersistedElapsedMs() = lastPersistedElapsedMs
    fun lastRecoveryElapsedMs() = lastAttemptElapsedMs
}

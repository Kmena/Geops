package com.geops.mobile

/** Bounds provider recovery without discarding a delayed fused fix during Doze. */
internal object ProviderRecoveryPolicy {
    private const val DEFAULT_STALE_MS = 180_000L
    private const val CORPORATE_FUSED_STALE_MS = 12 * 60_000L
    private const val DEFAULT_PLATFORM_TRIAL_MS = 3_600_000L
    private const val CORPORATE_PLATFORM_TRIAL_MS = 180_000L

    fun shouldRecover(provider: String, registeredAtMs: Long, lastCallbackAtMs: Long,
                      nowMs: Long, corporate: Boolean,
                      lastValidObservationAtMs: Long = lastCallbackAtMs): Boolean {
        val staleMs = if (corporate && provider == "FUSED_GMS")
            CORPORATE_FUSED_STALE_MS else DEFAULT_STALE_MS
        return registeredAtMs >= 0 && nowMs - registeredAtMs > staleMs &&
            lastValidObservationAtMs < nowMs - staleMs
    }

    fun platformTrialMs(corporate: Boolean): Long =
        if (corporate) CORPORATE_PLATFORM_TRIAL_MS else DEFAULT_PLATFORM_TRIAL_MS
}

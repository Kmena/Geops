package com.geops.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProviderWatchdogTest {
    @Test fun stagedRecoveryCoversObservedGaps() {
        val watch = ProviderWatchdog(1_000L)
        assertEquals(ProviderWatchdog.Action.NONE,
            watch.evaluate(120_999L, "FUSED_GMS", true, true).action)
        val warning = watch.evaluate(121_000L, "FUSED_GMS", true, true)
        assertTrue(warning.warning)
        assertFalse(watch.evaluate(121_001L, "FUSED_GMS", true, true).warning)
        val renew = watch.evaluate(181_000L, "FUSED_GMS", true, true)
        assertEquals(ProviderWatchdog.Action.RENEW, renew.action)
        watch.attempted(181_000L, renew.action)
        assertEquals(ProviderWatchdog.Action.FALLBACK,
            watch.evaluate(301_000L, "FUSED_GMS", true, true).action)
        watch.attempted(301_000L, ProviderWatchdog.Action.FALLBACK)
        assertTrue(watch.evaluate(463_000L, "GPS_PLATFORM", true, true).gapMs >= 462_000L)
        val critical = watch.evaluate(618_000L, "GPS_PLATFORM", true, true)
        assertTrue(critical.critical)
        assertEquals(ProviderWatchdog.Action.RENEW, critical.action)
        assertFalse(watch.evaluate(618_001L, "GPS_PLATFORM", true, true).critical)
    }

    @Test fun invalidAndStaleCallbacksNeverResetValidFixGap() {
        val watch = ProviderWatchdog(0L)
        watch.requested(60_000L)
        assertEquals(60_000L, watch.lastRequestElapsedMs())
        watch.callback(90_000L, false, false)
        assertEquals(180_000L, watch.evaluate(180_000L, "FUSED_GMS", true, true).gapMs)
        watch.attempted(180_000L, ProviderWatchdog.Action.RENEW)
        assertTrue(watch.callback(185_000L, true, false))
        assertEquals(5_000L, watch.evaluate(190_000L, "FUSED_GMS", true, true).gapMs)
        assertEquals(-1L, watch.lastPersistedElapsedMs())
        watch.callback(200_000L, true, true)
        assertEquals(200_000L, watch.lastPersistedElapsedMs())
    }

    @Test fun offlineIsIndependentButAuthorizationAndStorageGateActions() {
        val watch = ProviderWatchdog(0L)
        assertEquals(ProviderWatchdog.Action.NONE,
            watch.evaluate(462_000L, "FUSED_GMS", false, true).action)
        assertEquals(ProviderWatchdog.Action.NONE,
            watch.evaluate(462_000L, "FUSED_GMS", true, false).action)
        assertEquals(ProviderWatchdog.Action.RENEW,
            watch.evaluate(462_000L, "FUSED_GMS", true, true).action)
        watch.attempted(462_000L, ProviderWatchdog.Action.RENEW)
        assertEquals(ProviderWatchdog.Action.FALLBACK,
            watch.evaluate(617_000L, "FUSED_GMS", true, true).action)
    }
}

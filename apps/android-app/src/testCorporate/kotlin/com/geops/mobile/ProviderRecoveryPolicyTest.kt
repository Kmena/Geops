package com.geops.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProviderRecoveryPolicyTest {
    @Test fun corporateKeepsFusedProviderLongEnoughForDelayedDozeFix() {
        val registered = 1_000_000L
        assertFalse(ProviderRecoveryPolicy.shouldRecover(
            "FUSED_GMS", registered, registered, registered + 4 * 60_000L, true))
        assertFalse(ProviderRecoveryPolicy.shouldRecover(
            "FUSED_GMS", registered, registered + 10 * 60_000L,
            registered + 13 * 60_000L, true))
        assertTrue(ProviderRecoveryPolicy.shouldRecover(
            "FUSED_GMS", registered, registered, registered + 13 * 60_000L, true))
    }

    @Test fun corporatePlatformTrialReturnsToFusedAfterThreeMinutes() {
        val registered = 1_000_000L
        assertEquals(180_000L, ProviderRecoveryPolicy.platformTrialMs(true))
        assertFalse(ProviderRecoveryPolicy.shouldRecover(
            "GPS_PLATFORM", registered, registered - 1, registered + 179_000L, true))
        assertTrue(ProviderRecoveryPolicy.shouldRecover(
            "GPS_PLATFORM", registered, registered - 1, registered + 181_000L, true))
    }

    @Test fun personalProviderRecoveryRetainsExistingTiming() {
        val registered = 1_000_000L
        assertEquals(3_600_000L, ProviderRecoveryPolicy.platformTrialMs(false))
        assertTrue(ProviderRecoveryPolicy.shouldRecover(
            "FUSED_GMS", registered, registered, registered + 181_000L, false))
    }

    @Test fun invalidCallbacksDoNotMaskLostValidGpsObservations() {
        val registered = 1_000_000L
        val now = registered + 13 * 60_000L
        assertTrue(ProviderRecoveryPolicy.shouldRecover("FUSED_GMS", registered,
            now - 10_000L, now, true, registered))
        assertFalse(ProviderRecoveryPolicy.shouldRecover("FUSED_GMS", registered,
            now - 10_000L, now, true, now - 10_000L))
    }
}

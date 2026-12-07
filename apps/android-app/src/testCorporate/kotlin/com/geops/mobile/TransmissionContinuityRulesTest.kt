package com.geops.mobile

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TransmissionContinuityRulesTest {
    @Test fun staleTransmissionRequiresOldUnacknowledgedPositions() {
        val now = 2_000_000L
        assertFalse(TransmissionContinuityRules.stalled(null, now, 300))
        assertFalse(TransmissionContinuityRules.stalled(now - 9 * 60_000L, now, 300))
        assertTrue(TransmissionContinuityRules.stalled(now - 11 * 60_000L, now, 300))
    }

    @Test fun recoveryRequiresARealAckAfterInterruption() {
        val now = 2_000_000L
        val stalledAt = now - 5 * 60_000L
        assertFalse(TransmissionContinuityRules.recovered(stalledAt, stalledAt - 1, null, now, 300))
        assertFalse(TransmissionContinuityRules.recovered(stalledAt, now, now - 16 * 60_000L, now, 300))
        assertTrue(TransmissionContinuityRules.recovered(stalledAt, now, null, now, 300))
    }

    @Test fun configuredCadenceAndNetworkReturnAreDistinct() {
        val now = 2_000_000L
        assertFalse(TransmissionContinuityRules.shouldDrain(now, now - 299_000L, 300, false))
        assertTrue(TransmissionContinuityRules.shouldDrain(now, now - 300_000L, 300, false))
        assertFalse(TransmissionContinuityRules.shouldDrain(now, now - 20_000L, 300, true))
        assertTrue(TransmissionContinuityRules.shouldDrain(now, now - 31_000L, 300, true))
        assertFalse(TransmissionContinuityRules.shouldDrain(now, now - 599_999L, 600,
            false, 60_000L))
        assertFalse(TransmissionContinuityRules.shouldDrain(now, now - 659_999L, 600,
            false, 60_000L))
        assertTrue(TransmissionContinuityRules.shouldDrain(now, now - 660_000L, 600,
            false, 60_000L))
        assertTrue(TransmissionContinuityRules.shouldDrain(now, now - 31_000L, 600,
            true, 60_000L))
    }
}

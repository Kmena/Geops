package com.geops.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LifecycleEventRulesTest {
    @Test fun severitySeparatesInformationalWarningsAndCriticalEvidence() {
        assertEquals("INFO", LifecycleEventRules.severity("APPLICATION_BACKGROUND"))
        assertEquals("WARNING", LifecycleEventRules.severity("NETWORK_LOST"))
        assertEquals("CRITICAL", LifecycleEventRules.severity("APPLICATION_CRASH"))
    }

    @Test fun onlyAnExactUniqueServerAckReleasesPendingEvents() {
        val sent = setOf("event-a", "event-b")
        val snapshot = "a23a4b85-8fb4-4c02-8022-5738e28d2690"
        assertTrue(LifecycleEventRules.validAck(snapshot, sent, listOf("event-b", "event-a")))
        assertFalse(LifecycleEventRules.validAck("", sent, listOf("event-a", "event-b")))
        assertFalse(LifecycleEventRules.validAck(snapshot, sent, listOf("event-a")))
        assertFalse(LifecycleEventRules.validAck(snapshot, sent, listOf("event-a", "event-a")))
        assertFalse(LifecycleEventRules.validAck(snapshot, sent, listOf("event-a", "other")))
    }
}

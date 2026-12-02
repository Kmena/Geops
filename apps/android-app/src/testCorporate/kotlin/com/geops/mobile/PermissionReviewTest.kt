package com.geops.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PermissionReviewTest {
    private val granted = mapOf("fine" to "GRANTED", "coarse" to "GRANTED",
        "background" to "GRANTED", "notifications" to "GRANTED")
    private val unrestricted = mapOf("location_enabled" to "true", "battery_exempt" to "true",
        "background_restricted" to "false", "data_saver" to "DISABLED")
    private val bootReady = mapOf("permission" to "GRANTED", "receiver" to "ENABLED",
        "motorola" to "false")

    @Test fun allConfiguredSkipsReview() {
        val items = PermissionReview.evaluate(granted, unrestricted, 35, bootReady)
        assertEquals(10, items.size)
        assertEquals(10, items.count { it.tone == PermissionReview.Tone.OK })
        assertFalse(PermissionReview.needsReview(items))
    }

    @Test fun eachMissingPermissionHasItsOwnAction() {
        val items = PermissionReview.evaluate(granted.mapValues { "DENIED" },
            unrestricted + ("location_enabled" to "false") + ("battery_exempt" to "false") +
                ("background_restricted" to "true") + ("data_saver" to "RESTRICTED"), 35,
            bootReady)
        assertTrue(PermissionReview.needsReview(items))
        assertEquals(8, items.count { it.action != PermissionReview.Action.NONE })
        assertEquals(PermissionReview.Tone.PENDING, items[5].tone)
        assertEquals(PermissionReview.Tone.BLOCKED, items[6].tone)
    }

    @Test fun deniedThenGrantedAndRevokedAgainAreObservedAfresh() {
        val denied = PermissionReview.evaluate(granted + ("background" to "DENIED"), unrestricted, 35, bootReady)
        val accepted = PermissionReview.evaluate(granted, unrestricted, 35, bootReady)
        val revoked = PermissionReview.evaluate(granted + ("background" to "DENIED"), unrestricted, 35, bootReady)
        assertTrue(PermissionReview.needsReview(denied))
        assertFalse(PermissionReview.needsReview(accepted))
        assertTrue(PermissionReview.needsReview(revoked))
    }

    @Test fun policyRestrictionCannotBeRequestedAroundMdm() {
        val item = PermissionReview.evaluate(granted + ("fine" to "RESTRICTED"),
            unrestricted, 35).first()
        assertEquals(PermissionReview.Tone.BLOCKED, item.tone)
        assertEquals(PermissionReview.Action.NONE, item.action)
    }

    @Test fun unknownAndOldAndroidAreNotTreatedAsGranted() {
        val items = PermissionReview.evaluate(granted, unrestricted - "battery_exempt", 28)
        assertEquals(PermissionReview.Tone.NOT_APPLICABLE, items[2].tone)
        assertEquals(PermissionReview.Tone.NOT_APPLICABLE, items[4].tone)
        assertEquals(PermissionReview.Tone.UNKNOWN, items[5].tone)
        assertTrue(PermissionReview.needsReview(items))
    }

    @Test fun bootPermissionAndReceiverAreCheckedSeparatelyFromActualRecovery() {
        val ready = PermissionReview.evaluate(granted, unrestricted, 35,
            mapOf("permission" to "GRANTED", "receiver" to "ENABLED", "motorola" to "false"))
        assertEquals(PermissionReview.Tone.OK, ready[8].tone)
        assertEquals(PermissionReview.Tone.OK, ready[9].tone)
        assertFalse(PermissionReview.needsReview(ready))
        val disabled = PermissionReview.evaluate(granted, unrestricted, 35,
            mapOf("permission" to "GRANTED", "receiver" to "DISABLED", "motorola" to "false"))
        assertEquals(PermissionReview.Tone.BLOCKED, disabled[9].tone)
        assertTrue(PermissionReview.needsReview(disabled))
    }

    @Test fun motorolaSettingRemainsManualEvenIfStandardAndroidChecksPass() {
        val items = PermissionReview.evaluate(granted, unrestricted, 35,
            mapOf("permission" to "GRANTED", "receiver" to "ENABLED", "motorola" to "true"))
        assertEquals(11, items.size)
        assertEquals(PermissionReview.Tone.UNKNOWN, items[10].tone)
        assertEquals(PermissionReview.Action.MOTOROLA_SETTINGS, items[10].action)
        assertTrue(PermissionReview.needsReview(items))
    }

    @Test fun missingBootDeclarationIsNotPresentedAsAUserGrant() {
        val items = PermissionReview.evaluate(granted, unrestricted, 35,
            mapOf("permission" to "NOT_DECLARED", "receiver" to "ENABLED", "motorola" to "false"))
        assertEquals(PermissionReview.Tone.BLOCKED, items[8].tone)
        assertEquals(PermissionReview.Action.NONE, items[8].action)
    }
}

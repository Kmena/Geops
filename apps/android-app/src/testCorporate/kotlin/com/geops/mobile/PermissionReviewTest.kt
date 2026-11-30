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

    @Test fun allConfiguredSkipsReview() {
        val items = PermissionReview.evaluate(granted, unrestricted, 35)
        assertEquals(8, items.size)
        assertEquals(8, items.count { it.tone == PermissionReview.Tone.OK })
        assertFalse(PermissionReview.needsReview(items))
    }

    @Test fun eachMissingPermissionHasItsOwnAction() {
        val items = PermissionReview.evaluate(granted.mapValues { "DENIED" },
            unrestricted + ("location_enabled" to "false") + ("battery_exempt" to "false") +
                ("background_restricted" to "true") + ("data_saver" to "RESTRICTED"), 35)
        assertTrue(PermissionReview.needsReview(items))
        assertEquals(8, items.count { it.action != PermissionReview.Action.NONE })
        assertEquals(PermissionReview.Tone.PENDING, items[5].tone)
        assertEquals(PermissionReview.Tone.BLOCKED, items[6].tone)
    }

    @Test fun deniedThenGrantedAndRevokedAgainAreObservedAfresh() {
        val denied = PermissionReview.evaluate(granted + ("background" to "DENIED"), unrestricted, 35)
        val accepted = PermissionReview.evaluate(granted, unrestricted, 35)
        val revoked = PermissionReview.evaluate(granted + ("background" to "DENIED"), unrestricted, 35)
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
}

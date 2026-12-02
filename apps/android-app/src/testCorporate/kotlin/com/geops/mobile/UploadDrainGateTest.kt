package com.geops.mobile

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UploadDrainGateTest {
    @Test fun jobAndForegroundCannotDrainTheSameQueueTogether() {
        assertTrue(UploadDrainGate.tryAcquire())
        try {
            assertFalse(UploadDrainGate.tryAcquire())
        } finally {
            UploadDrainGate.release()
        }
        assertTrue(UploadDrainGate.tryAcquire())
        UploadDrainGate.release()
    }
}

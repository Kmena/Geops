package com.geops.agent

/** V1 recovery is tied to one online-validated window; V2 authorizes local rollover separately. */
object TrackingIntentRules {
    fun legacyInstance(allowed: AuthorizedWindow?, validated: ValidatedInstance?): ValidatedInstance? {
        if (allowed?.snapshot?.schemaVersion != 1 || validated == null) return null
        require(validated.scheduledId == allowed.window.scheduledSessionId) { "instance_changed" }
        return validated
    }
}

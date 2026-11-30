package com.geops.mobile

/** Small wire rules shared by the local queue and its regression tests. */
internal object LifecycleEventRules {
    private val snapshotId = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
    fun severity(type: String): String = when (type) {
        "APPLICATION_CRASH", "PERMISSION_REVOKED" -> "CRITICAL"
        "GPS_SERVICE_STOPPED", "GPS_PROVIDER_INTERRUPTED", "PROCESS_EXIT_DETECTED",
        "NETWORK_LOST", "BATTERY_LOW", "DOZE_ENTERED" -> "WARNING"
        else -> "INFO"
    }

    fun validAck(snapshot: String, sent: Set<String>, accepted: List<String>): Boolean =
        snapshotId.matches(snapshot) && accepted.size == sent.size && accepted.toSet() == sent
}

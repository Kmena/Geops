package com.geops.agent

/** Independent from rollbackable queue files; implementation is backed by AndroidKeyStore. */
interface CorporateRevocationFloor {
    fun highestRevoked(identity: Identity): Long
    fun record(identity: Identity, authorizationVersion: Long)
    /** Monotonic marker outside rollbackable app files, bound to the signed bytes. */
    fun highestApplied(identity: Identity): AppliedCorporatePolicy? = null
    fun recordApplied(identity: Identity, marker: AppliedCorporatePolicy) = Unit
}

data class AppliedCorporatePolicy(
    val assignmentVersion: Long, val authorizationVersion: Long,
    val proofSha256: String
) {
    init {
        require(assignmentVersion >= 0 && authorizationVersion >= 0 &&
            proofSha256.matches(Regex("[0-9a-f]{64}")))
    }
}

package com.geops.agent

import java.security.KeyStore

/** Key aliases survive in-place upgrades and cannot be restored by rolling back app files. */
object AndroidCorporateRevocationFloor : CorporateRevocationFloor {
    private fun prefix(identity: Identity) = "geops-corporate-revoked-${identity.deviceId}-"
    private fun appliedPrefix(identity: Identity) =
        "geops-corporate-applied-${identity.deviceId}-${identity.installationId}-"

    override fun highestApplied(identity: Identity): AppliedCorporatePolicy? {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val prefix = appliedPrefix(identity)
        val aliases = store.aliases()
        return generateSequence { if (aliases.hasMoreElements()) aliases.nextElement() else null }
            .filter { it.startsWith(prefix) }
            .mapNotNull { alias ->
                val parts = alias.removePrefix(prefix).split('-')
                if (parts.size != 3) null else runCatching {
                    AppliedCorporatePolicy(parts[0].toLong(), parts[1].toLong(), parts[2])
                }.getOrNull()
            }.maxWithOrNull(compareBy<AppliedCorporatePolicy> { it.assignmentVersion }
                .thenBy { it.authorizationVersion })
    }

    override fun recordApplied(identity: Identity, marker: AppliedCorporatePolicy) {
        val prior = highestApplied(identity)
        require(prior == null || marker.assignmentVersion >= prior.assignmentVersion &&
            marker.authorizationVersion >= prior.authorizationVersion &&
            (marker.assignmentVersion != prior.assignmentVersion ||
                marker.authorizationVersion != prior.authorizationVersion ||
                marker.proofSha256 == prior.proofSha256)) { "corporate_policy_rollback" }
        val alias = appliedPrefix(identity) + marker.assignmentVersion + "-" +
            marker.authorizationVersion + "-" + marker.proofSha256
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        if (!store.containsAlias(alias)) AndroidKeys.createStateKey(alias)
        require(highestApplied(identity) == marker) { "corporate_marker_not_durable" }
    }

    override fun highestRevoked(identity: Identity): Long {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val prefix = prefix(identity)
        val aliases = store.aliases()
        return generateSequence { if (aliases.hasMoreElements()) aliases.nextElement() else null }
            .filter { it.startsWith(prefix) }
            .mapNotNull { it.removePrefix(prefix).toLongOrNull() }.maxOrNull() ?: -1L
    }

    override fun record(identity: Identity, authorizationVersion: Long) {
        require(authorizationVersion >= 0)
        val alias = prefix(identity) + authorizationVersion
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        if (!store.containsAlias(alias)) AndroidKeys.createStateKey(alias)
        require(highestRevoked(identity) >= authorizationVersion) { "revocation_not_durable" }
    }
}

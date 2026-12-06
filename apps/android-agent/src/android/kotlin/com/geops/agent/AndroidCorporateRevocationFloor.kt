package com.geops.agent

import java.security.KeyStore

/** Key aliases survive in-place upgrades and cannot be restored by rolling back app files. */
object AndroidCorporateRevocationFloor : CorporateRevocationFloor {
    private fun prefix(identity: Identity) = "geops-corporate-revoked-${identity.deviceId}-"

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

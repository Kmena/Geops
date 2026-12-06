package com.geops.agent

/** Independent from rollbackable queue files; implementation is backed by AndroidKeyStore. */
interface CorporateRevocationFloor {
    fun highestRevoked(identity: Identity): Long
    fun record(identity: Identity, authorizationVersion: Long)
}

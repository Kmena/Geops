package com.geops.agent

import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.security.MessageDigest

/** Stable phase per installation. A network recovery bypasses this phase. */
object TransmissionJitter {
    const val WINDOW_MS = 60_000L

    fun delayMs(identity: Identity): Long {
        val bytes = MessageDigest.getInstance("SHA-256").digest(
            "geops-sync-v1:${identity.deviceId}:${identity.installationId}"
                .toByteArray(StandardCharsets.UTF_8))
        return (ByteBuffer.wrap(bytes).long ushr 1) % (WINDOW_MS + 1)
    }

    fun retryDelayMs(identity: Identity, recordId: String, attempts: Int): Long {
        val base = (1000L shl attempts.coerceIn(0, 9)).coerceAtMost(900_000L)
        val bytes = MessageDigest.getInstance("SHA-256").digest(
            "geops-retry-v1:${identity.deviceId}:$recordId:$attempts"
                .toByteArray(StandardCharsets.UTF_8))
        val spread = (base / 5).coerceAtMost(WINDOW_MS)
        return base + ((ByteBuffer.wrap(bytes).long ushr 1) % (spread + 1))
    }
}

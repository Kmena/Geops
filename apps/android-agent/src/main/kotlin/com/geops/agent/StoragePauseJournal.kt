package com.geops.agent

import java.io.RandomAccessFile
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject

data class StorageCapacity(val bytes: Long, val records: Int, val maxBytes: Long,
    val maxRecords: Int, val usableBytes: Long, val reservedBytes: Long) {
    fun exhaustionReason(): String? = when {
        records >= maxRecords -> "queue_full"
        bytes >= maxBytes -> "queue_bytes_full"
        usableBytes - reservedBytes < 1024 * 1024 -> "queue_device_space_full"
        else -> null
    }
    fun belowResumeThreshold(): Boolean = bytes * 10 < maxBytes * 7 &&
        records.toLong() * 10 < maxRecords.toLong() * 7 &&
        usableBytes - reservedBytes >= 1024 * 1024
}

data class StoragePauseIncident(val id: String, val state: String, val openedAtMs: Long,
    val updatedAtMs: Long, val pendingAtOpen: Int, val lastRecoveryPending: Int,
    val reason: String)

/** Two preallocated authenticated slots let a capacity transition survive a full queue.
 * The state key is supplied by AndroidKeyStore in the Android runtime. */
class StoragePauseJournal(private val path: Path, private val key: SecretKey,
    private val identity: Identity) {
    private companion object {
        const val SLOT_BYTES = 4096
        const val SLOT_COUNT = 2
        val locks = java.util.concurrent.ConcurrentHashMap<Path, Any>()
    }
    private val lock = locks.computeIfAbsent(path.toAbsolutePath().normalize()) { Any() }
    private val aad = ("GEOPS-STORAGE-PAUSE-V1:" + identity.deviceId + ":" +
        identity.installationId).toByteArray(Charsets.UTF_8)

    init {
        synchronized(lock) {
            Files.createDirectories(path.parent)
            if (!Files.exists(path)) RandomAccessFile(path.toFile(), "rw").use {
                // Write the blocks now; setLength alone can leave a sparse hole.
                it.write(ByteArray(SLOT_BYTES * SLOT_COUNT)); it.fd.sync()
            }
            require(Files.size(path) == (SLOT_BYTES * SLOT_COUNT).toLong()) { "storage_pause_corrupt" }
            readUnlocked() // Existing corrupt state fails closed before GPS starts.
        }
    }

    fun read(): StoragePauseIncident? = synchronized(lock) { readUnlocked()?.second }

    fun pause(reason: String, pending: Int, atMs: Long): StoragePauseIncident = synchronized(lock) {
        val current = readUnlocked()?.second
        if (current != null && current.state != "RESOLVED") return@synchronized current
        require(reason in setOf("queue_full", "queue_bytes_full", "queue_device_space_full"))
        val incident = StoragePauseIncident(UUID.randomUUID().toString(), "OPEN", atMs,
            atMs, pending, pending, reason)
        writeUnlocked(incident)
        incident
    }

    /** Only a real ACK-driven queue reduction can trigger a compaction and resume. */
    fun tryResume(store: JournalAgentStore, atMs: Long): Boolean = synchronized(lock) {
        val current = readUnlocked()?.second ?: return@synchronized true
        if (current.state == "RESOLVED") return@synchronized true
        val capacity = store.storageCapacity()
        if (current.reason == "queue_device_space_full" && capacity.belowResumeThreshold()) {
            writeUnlocked(current.copy(state = "RESOLVED", updatedAtMs = atMs,
                lastRecoveryPending = capacity.records))
            return@synchronized true
        }
        if (capacity.records >= current.lastRecoveryPending) return@synchronized false
        writeUnlocked(current.copy(state = "RECOVERING", updatedAtMs = atMs,
            lastRecoveryPending = capacity.records))
        try { store.compact() } catch (_: Exception) { return@synchronized false }
        if (!store.storageCapacity().belowResumeThreshold()) return@synchronized false
        writeUnlocked(current.copy(state = "RESOLVED", updatedAtMs = atMs,
            lastRecoveryPending = store.pendingCount()))
        true
    }

    private fun readUnlocked(): Pair<Long, StoragePauseIncident>? {
        var latest: Pair<Long, StoragePauseIncident>? = null
        var nonzero = false
        RandomAccessFile(path.toFile(), "r").use { file ->
            repeat(SLOT_COUNT) { slot ->
                file.seek((slot * SLOT_BYTES).toLong())
                val size = file.readInt()
                if (size == 0) return@repeat
                nonzero = true
                if (size !in 29..SLOT_BYTES - 4) return@repeat
                val frame = ByteArray(size)
                file.readFully(frame)
                val parsed = runCatching {
                    require(frame[0] == 1.toByte())
                    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                    cipher.init(Cipher.DECRYPT_MODE, key,
                        GCMParameterSpec(128, frame.copyOfRange(1, 13)))
                    cipher.updateAAD(aad)
                    val o = JSONObject(String(cipher.doFinal(frame.copyOfRange(13, size)),
                        Charsets.UTF_8))
                    val seq = o.getLong("seq")
                    val incident = StoragePauseIncident(o.getString("id"), o.getString("state"),
                        o.getLong("opened"), o.getLong("updated"), o.getInt("pending"),
                        o.getInt("attempted"), o.getString("reason"))
                    require(seq >= 1 && incident.state in setOf("OPEN", "RECOVERING", "RESOLVED"))
                    seq to incident
                }.getOrNull()
                if (parsed != null && (latest == null || parsed.first > latest!!.first)) latest = parsed
            }
        }
        require(latest != null || !nonzero) { "storage_pause_corrupt" }
        return latest
    }

    private fun writeUnlocked(incident: StoragePauseIncident) {
        val sequence = (readUnlocked()?.first ?: 0L) + 1
        val slot = ((sequence - 1) % SLOT_COUNT).toInt()
        val body = JSONObject().put("seq", sequence).put("id", incident.id)
            .put("state", incident.state).put("opened", incident.openedAtMs)
            .put("updated", incident.updatedAtMs).put("pending", incident.pendingAtOpen)
            .put("attempted", incident.lastRecoveryPending).put("reason", incident.reason)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        cipher.updateAAD(aad)
        val frame = byteArrayOf(1) + cipher.iv + cipher.doFinal(body.toString().toByteArray(Charsets.UTF_8))
        require(frame.size <= SLOT_BYTES - 4) { "storage_pause_frame_too_large" }
        RandomAccessFile(path.toFile(), "rw").use { file ->
            file.seek((slot * SLOT_BYTES + 4).toLong())
            file.write(frame)
            file.seek((slot * SLOT_BYTES).toLong())
            file.writeInt(frame.size)
            file.fd.sync()
        }
    }
}

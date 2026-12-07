package com.geops.agent

import java.io.FileOutputStream
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.BufferedInputStream
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.security.MessageDigest
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.util.concurrent.ConcurrentHashMap
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.CipherOutputStream
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONArray
import org.json.JSONObject

/** W2 encrypted, append-only state journal. The v1 file remains untouched for rollback review. */
class JournalAgentStore(
    private val legacyFile: Path, private val key: SecretKey,
    private val capacityBytes: Long = MAX_BYTES, private val capacityRecords: Int = MAX_RECORDS,
    private val minimumFreeBytes: Long = 64L * 1024 * 1024,
    private val faultHook: ((String) -> Unit)? = null
) : AgentStore {
    companion object {
        const val MAX_BYTES = 128L * 1024 * 1024
        const val MAX_RECORDS = 100_000
        private const val SEGMENT_BYTES = 4L * 1024 * 1024
        private const val COMPACT_BYTES = 24L * 1024 * 1024
        private const val MAX_FRAME_BYTES = 64 * 1024 * 1024
        private val contexts = ConcurrentHashMap<Path, Context>()

        fun exists(path: Path): Boolean = Files.exists(path.toAbsolutePath().normalize()
            .resolveSibling("${path.fileName}.w2").resolve("manifest"))

        fun required(path: Path): Boolean = Files.exists(path.toAbsolutePath().normalize()
            .resolveSibling("${path.fileName}.w2-required"))

        internal fun forgetForTest(path: Path) {
            contexts.remove(path.toAbsolutePath().normalize().resolveSibling("${path.fileName}.w2"))
        }

        fun alertLevel(bytes: Long, records: Int, maxBytes: Long = MAX_BYTES,
                       maxRecords: Int = MAX_RECORDS): Int {
            val percent = maxOf(bytes * 100 / maxBytes, records.toLong() * 100 / maxRecords)
            return when {
                percent >= 100 -> 100
                percent >= 95 -> 95
                percent >= 85 -> 85
                percent >= 70 -> 70
                else -> 0
            }
        }
    }

    private data class Context(
        var state: AgentState? = null, var generation: Int = -1, var sequence: Long = 0,
        var segment: Int = 0, var segmentBytes: Long = 0, var journalBytes: Long = 0,
        var diskBytes: Long = 0
    )

    private val root = legacyFile.toAbsolutePath().normalize().resolveSibling("${legacyFile.fileName}.w2")
    private val requiredMarker = legacyFile.toAbsolutePath().normalize()
        .resolveSibling("${legacyFile.fileName}.w2-required")
    private val context = contexts.computeIfAbsent(root) { Context() }

    init {
        require(capacityBytes in 32L * 1024 * 1024..MAX_BYTES && capacityRecords in 10_000..MAX_RECORDS &&
            minimumFreeBytes >= 0)
        val manifest = root.resolve("manifest")
        if (Files.exists(manifest)) open(Files.readAllBytes(manifest), "GEOPS-AGENT-MANIFEST-V2")
    }

    override fun read(): AgentState = synchronized(context) {
        copyState(load())
    }

    override fun readMetadata(): AgentState = synchronized(context) {
        load().let { it.copy(session = it.session?.copy(), pending = mutableListOf()) }
    }

    override fun pendingCount(): Int = synchronized(context) { load().pending.size }

    override fun update(block: (AgentState) -> Unit) = updateInternal(emptySet(), block)

    override fun updateMetadata(block: (AgentState) -> Unit): Unit = synchronized(context) {
        val before = load()
        val metadata = before.copy(session = before.session?.copy(), pending = mutableListOf())
        block(metadata)
        require(metadata.pending.isEmpty()) { "metadata_pending_change" }
        val entry = JSONObject().put("seq", context.sequence + 1)
            .put("metadata", JSONObject(StateCodec.encode(metadata, includePending = false)))
            .put("remove", JSONArray()).put("upsert", JSONArray())
        commit(entry)
        val state = load()
        copyMetadata(metadata, state)
        refreshUsage(state)
        if (context.journalBytes >= COMPACT_BYTES) runCatching { compact() }
        Unit
    }

    override fun updateWithAck(acknowledgedIds: Set<String>, block: (AgentState) -> Unit) =
        updateInternal(acknowledgedIds, block)

    override fun captureStatus(): CaptureStoreStatus = synchronized(context) {
        load().let { CaptureStoreStatus(it.lastLocationDueMs, it.bufferAlertLevel) }
    }

    fun storageCapacity(): StorageCapacity = synchronized(context) {
        val state = load()
        StorageCapacity(context.diskBytes, state.pending.size, capacityBytes, capacityRecords,
            Files.getFileStore(root).usableSpace, minimumFreeBytes)
    }

    override fun appendLocation(record: PendingRecord, reference: MovementReference?): Unit =
        appendCaptured(record, reference)

    override fun appendEvidence(record: PendingRecord): Unit = appendCaptured(record, null)

    private fun appendCaptured(record: PendingRecord, reference: MovementReference?): Unit = synchronized(context) {
        require(record.kind == RecordKind.LOCATION ||
            (record.kind == RecordKind.EVIDENCE && record.wireVersion == 4)) { "capture_kind" }
        val trajectory = record.kind == RecordKind.LOCATION
        val before = load()
        require(before.pending.size < capacityRecords) { "queue_full" }
        require(before.pending.none { it.id == record.id }) { "queue_duplicate_id" }
        val metadata = before.copy(pending = mutableListOf(), lastLocationDueMs = record.createdAtMs,
            lastLocationCapturedMs = if (trajectory) record.createdAtMs else before.lastLocationCapturedMs,
            locationsCaptured = before.locationsCaptured + if (trajectory) 1 else 0,
            lastValidObservationAtMs = record.createdAtMs,
            movementReference = reference ?: before.movementReference)
        val entry = JSONObject().put("seq", context.sequence + 1)
            .put("metadata", JSONObject(StateCodec.encode(metadata, includePending = false)))
            .put("remove", JSONArray()).put("upsert", JSONArray().put(StateCodec.encodeRecord(record)))
        commit(entry)
        val state = load()
        state.pending.add(record.copy())
        state.lastLocationDueMs = record.createdAtMs
        if (trajectory) state.lastLocationCapturedMs = record.createdAtMs
        state.lastValidObservationAtMs = record.createdAtMs
        if (reference != null) state.movementReference = reference
        if (trajectory) state.locationsCaptured++
        refreshUsage(state)
        if (context.journalBytes >= COMPACT_BYTES) runCatching { compact() }
        Unit
    }

    private fun updateInternal(ackIds: Set<String>, block: (AgentState) -> Unit): Unit = synchronized(context) {
        val before = load()
        val next = copyState(before)
        block(next)
        require(next.pending.size <= capacityRecords) { "queue_full" }
        val old = before.pending.associateBy { it.id }
        require(old.size == before.pending.size) { "queue_duplicate_id" }
        val seen = HashSet<String>(next.pending.size)
        val upserts = ArrayList<PendingRecord>()
        var oldIndex = 0
        var newRecordsStarted = false
        next.pending.forEach { record ->
            require(seen.add(record.id)) { "queue_duplicate_id" }
            val previous = old[record.id]
            if (previous == null) {
                newRecordsStarted = true
                upserts.add(record)
            } else {
                require(!newRecordsStarted) { "queue_reordered" }
                require(previous.kind == record.kind && previous.payload == record.payload &&
                    previous.createdAtMs == record.createdAtMs &&
                    previous.wireVersion == record.wireVersion) { "pending_original_changed" }
                while (oldIndex < before.pending.size && before.pending[oldIndex].id != record.id) {
                    require(before.pending[oldIndex].id in ackIds) { "pending_without_ack" }
                    oldIndex++
                }
                require(oldIndex < before.pending.size) { "queue_reordered" }
                oldIndex++
                if (previous != record) upserts.add(record)
            }
        }
        val removed = old.keys - seen
        require(removed.all { it in ackIds }) { "pending_without_ack" }
        val entry = JSONObject().put("seq", context.sequence + 1)
            .put("metadata", JSONObject(StateCodec.encode(next, includePending = false)))
            .put("remove", JSONArray().also { a -> removed.forEach(a::put) })
            .put("upsert", JSONArray().also { a -> upserts.forEach { a.put(StateCodec.encodeRecord(it)) } })
        commit(entry)
        refreshUsage(next)
        context.state = next
        if (context.journalBytes >= COMPACT_BYTES) runCatching { compact() }
        Unit
    }

    private fun refreshUsage(state: AgentState) {
        state.bufferUsageBytes = context.diskBytes.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        state.bufferAlertLevel = alertLevel(context.diskBytes, state.pending.size, capacityBytes, capacityRecords)
    }

    private fun commit(entry: JSONObject) {
        var frame = seal(entry.toString().toByteArray(Charsets.UTF_8), "GEOPS-AGENT-JOURNAL-V2")
        require(frame.size <= MAX_FRAME_BYTES) { "journal_frame_too_large" }
        var growth = frame.size + 4L
        if (context.diskBytes + growth > capacityBytes) {
            compact()
            entry.put("seq", context.sequence + 1)
            frame = seal(entry.toString().toByteArray(Charsets.UTF_8), "GEOPS-AGENT-JOURNAL-V2")
            require(frame.size <= MAX_FRAME_BYTES) { "journal_frame_too_large" }
            growth = frame.size + 4L
            require(context.diskBytes + growth <= capacityBytes) { "queue_bytes_full" }
        }
        val segment = if (context.segmentBytes > 0 && context.segmentBytes + growth > SEGMENT_BYTES) context.segment + 1
            else context.segment
        val target = segmentPath(context.generation, segment)
        Files.createDirectories(target.parent)
        val available = Files.getFileStore(target.parent).usableSpace
        require(available >= minimumFreeBytes && available - minimumFreeBytes >= growth) {
            "queue_device_space_full"
        }
        try {
            FileOutputStream(target.toFile(), true).use { stream ->
                stream.write(ByteBuffer.allocate(4).putInt(frame.size).array())
                stream.write(frame)
                stream.fd.sync()
            }
            faultHook?.invoke("journal_synced")
        } catch (failure: Exception) {
            context.state = null // A retry must replay or trim an incomplete final frame.
            throw failure
        }
        context.sequence++
        context.segment = segment
        context.segmentBytes = Files.size(target)
        context.journalBytes += growth
        context.diskBytes += growth
    }

    /** Checkpoint switch is atomic; old generations are removed only after new data decrypts. */
    fun compact(): Unit = synchronized(context) {
        val state = load()
        val generation = context.generation + 1
        val target = checkpointPath(generation)
        Files.createDirectories(target.parent)
        writeCheckpoint(target, state)
        backupCheckpoint(target)
        faultHook?.invoke("compaction_checkpoint")
        writeAtomic(root.resolve("manifest"), seal(generation.toString().toByteArray(Charsets.US_ASCII),
            "GEOPS-AGENT-MANIFEST-V2"))
        context.generation = generation
        context.sequence = 0
        context.segment = 0
        context.segmentBytes = 0
        context.journalBytes = 0
        context.diskBytes = Files.size(target) + Files.size(checkpointBackup(generation)) +
            Files.size(root.resolve("manifest"))
        refreshUsage(state)
        context.state = state
        faultHook?.invoke("compaction_manifest")
        Files.list(root).use { paths -> paths.filter { it.fileName.toString().startsWith("gen-") &&
            it.fileName.toString() != generationName(generation) }.forEach { old ->
            Files.list(old).use { files -> files.forEach { Files.deleteIfExists(it) } }
            Files.deleteIfExists(old)
        } }
    }

    private fun load(): AgentState {
        context.state?.let { return it }
        Files.createDirectories(root)
        val manifest = root.resolve("manifest")
        if (!Files.exists(manifest)) {
            require(!Files.exists(requiredMarker)) { "journal_missing_after_migration" }
            val initial = if (Files.exists(legacyFile)) EncryptedFileAgentStore(legacyFile, key).read()
                else AgentState()
            val checkpoint = checkpointPath(0)
            writeCheckpoint(checkpoint, initial)
            // Do not select the new format until the checkpoint has been decrypted and checked.
            backupCheckpoint(checkpoint)
            faultHook?.invoke("migration_checkpoint")
            writeAtomic(manifest, seal("0".toByteArray(Charsets.US_ASCII), "GEOPS-AGENT-MANIFEST-V2"))
            faultHook?.invoke("migration_manifest")
            writeAtomic(requiredMarker, "GEOPS-W2-REQUIRED".toByteArray(Charsets.US_ASCII))
        }
        val generation = String(open(Files.readAllBytes(manifest), "GEOPS-AGENT-MANIFEST-V2"),
            Charsets.US_ASCII).toInt()
        val checkpoint = checkpointPath(generation)
        val state = try { readCheckpoint(checkpoint) } catch (primaryFailure: Exception) {
            val backup = checkpointBackup(generation)
            if (!Files.exists(backup)) throw primaryFailure
            val recovered = readCheckpoint(backup)
            // Restore the exact authenticated bytes; journal replay still follows.
            copyFileAtomic(backup, checkpoint)
            recovered
        }
        if (!Files.exists(checkpointBackup(generation))) backupCheckpoint(checkpoint)
        val pending = LinkedHashMap<String, PendingRecord>(state.pending.size)
        state.pending.forEach { require(pending.put(it.id, it) == null) { "queue_duplicate_id" } }
        var sequence = 0L
        var segment = 0
        var lastSegmentSize = 0L
        var journalBytes = 0L
        val files = Files.list(generationPath(generation)).use { stream ->
            stream.filter { it.fileName.toString().startsWith("segment-") }
                .sorted().collect(java.util.stream.Collectors.toList())
        }
        files.forEachIndexed { index, file ->
            require(file == segmentPath(generation, index)) { "journal_segment_gap" }
            val bytes = Files.readAllBytes(file)
            var offset = 0
            while (offset + 4 <= bytes.size) {
                val size = ByteBuffer.wrap(bytes, offset, 4).int
                require(size in 29..MAX_FRAME_BYTES) { "journal_frame_size" }
                if (offset + 4 + size > bytes.size) break
                val frame = bytes.copyOfRange(offset + 4, offset + 4 + size)
                val entry = JSONObject(String(open(frame, "GEOPS-AGENT-JOURNAL-V2"), Charsets.UTF_8))
                require(entry.getLong("seq") == sequence + 1) { "journal_sequence" }
                applyEntry(state, pending, entry)
                sequence++
                offset += 4 + size
            }
            require(index == files.lastIndex || offset == bytes.size) { "journal_midstream_corrupt" }
            if (offset < bytes.size) FileChannel.open(file, StandardOpenOption.WRITE).use { it.truncate(offset.toLong()) }
            journalBytes += offset
            segment = index
            lastSegmentSize = offset.toLong()
        }
        context.generation = generation
        state.pending.clear()
        state.pending.addAll(pending.values)
        context.sequence = sequence
        context.segment = segment
        context.segmentBytes = lastSegmentSize
        context.journalBytes = journalBytes
        context.diskBytes = Files.size(checkpoint) + Files.size(checkpointBackup(generation)) +
            Files.size(manifest) + journalBytes
        state.bufferUsageBytes = context.diskBytes.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        state.bufferAlertLevel = alertLevel(context.diskBytes, state.pending.size, capacityBytes, capacityRecords)
        context.state = state
        if (!Files.exists(requiredMarker))
            writeAtomic(requiredMarker, "GEOPS-W2-REQUIRED".toByteArray(Charsets.US_ASCII))
        return state
    }

    private fun applyEntry(state: AgentState, pending: LinkedHashMap<String, PendingRecord>,
                           entry: JSONObject) {
        val metadata = StateCodec.decode(entry.getJSONObject("metadata").toString())
        val removed = entry.getJSONArray("remove")
        val upserts = entry.getJSONArray("upsert")
        for (i in 0 until removed.length()) {
            val id = removed.getString(i)
            require(pending.remove(id) != null) { "journal_remove_unknown" }
        }
        for (i in 0 until upserts.length()) {
            val record = StateCodec.decodeRecord(upserts.getJSONObject(i))
            pending[record.id] = record
        }
        // AgentState is mutable; replace its fields through the decoded metadata on replay.
        copyMetadata(metadata, state)
    }

    private fun copyMetadata(from: AgentState, to: AgentState) {
        to.snapshot = from.snapshot; to.highestAssignmentVersion = from.highestAssignmentVersion
        to.highestAuthorizationVersion = from.highestAuthorizationVersion
        to.corporateReceivedAtMs = from.corporateReceivedAtMs
        to.corporateAppliedAtMs = from.corporateAppliedAtMs
        to.corporateRevocationAppliedAtMs = from.corporateRevocationAppliedAtMs
        to.anchorElapsedMs = from.anchorElapsedMs; to.anchorBootId = from.anchorBootId
        to.session = from.session; to.lastLocationDueMs = from.lastLocationDueMs
        to.lastHealthDueMs = from.lastHealthDueMs; to.lastStartAttemptAtMs = from.lastStartAttemptAtMs
        to.lastStartAttemptBootId = from.lastStartAttemptBootId; to.locationsCaptured = from.locationsCaptured
        to.locationsAcked = from.locationsAcked; to.lastLocationCapturedMs = from.lastLocationCapturedMs
        to.lastLocationAckedMs = from.lastLocationAckedMs; to.validatedInstance = from.validatedInstance
        to.trackingIntent = from.trackingIntent; to.uploadAuthBlocked = from.uploadAuthBlocked
        to.timeBootId = from.timeBootId; to.timeWallBaseMs = from.timeWallBaseMs
        to.timeElapsedBaseMs = from.timeElapsedBaseMs; to.lastEvaluatedMs = from.lastEvaluatedMs
        to.bufferUsageBytes = from.bufferUsageBytes; to.bufferAlertLevel = from.bufferAlertLevel
        to.autonomousEnabled = from.autonomousEnabled
        to.movementReference = from.movementReference
        to.lastValidObservationAtMs = from.lastValidObservationAtMs
    }

    private fun copyState(state: AgentState): AgentState = state.copy(
        session = state.session?.copy(),
        pending = state.pending.map { it.copy() }.toMutableList()
    )

    /** V3 checkpoint streams one authenticated AES-GCM message without a giant JSON array. */
    private fun writeCheckpoint(path: Path, state: AgentState) {
        Files.createDirectories(path.parent)
        require(Files.getFileStore(path.parent).usableSpace - minimumFreeBytes >= 1024 * 1024) {
            "queue_device_space_full"
        }
        val tmp = Files.createTempFile(path.parent, ".checkpoint-", ".tmp")
        try {
            val expectedDigest = MessageDigest.getInstance("SHA-256")
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key)
            val nonce = requireNotNull(cipher.iv)
            require(nonce.size == 12) { "state_iv_size" }
            cipher.updateAAD(checkpointAad(path))
            FileOutputStream(tmp.toFile()).use { output ->
                output.write(3)
                output.write(nonce)
                BufferedWriter(OutputStreamWriter(CipherOutputStream(output, cipher), Charsets.UTF_8)).use { writer ->
                    val metadata = StateCodec.encode(state, includePending = false)
                    expectedDigest.update(metadata.toByteArray(Charsets.UTF_8))
                    writer.write(metadata)
                    writer.newLine()
                    state.pending.forEachIndexed { index, record ->
                        val line = StateCodec.encodeRecord(record).toString()
                        require(line.length <= MAX_FRAME_BYTES) { "checkpoint_record_too_large" }
                        expectedDigest.update(0)
                        expectedDigest.update(line.toByteArray(Charsets.UTF_8))
                        writer.write(line)
                        writer.newLine()
                        if (index % 128 == 0) {
                            writer.flush()
                            require(Files.getFileStore(path.parent).usableSpace -
                                minimumFreeBytes >= 1024 * 1024) {
                                "queue_device_space_full"
                            }
                        }
                    }
                }
            }
            FileChannel.open(tmp, StandardOpenOption.WRITE).use { it.force(true) }
            require(Files.size(tmp) <= capacityBytes) { "queue_bytes_full" }
            require(Files.getFileStore(path.parent).usableSpace >= minimumFreeBytes) {
                "queue_device_space_full"
            }
            // Authenticate and parse the entire stream before changing the authority.
            require(verifyCheckpointDigest(tmp).contentEquals(expectedDigest.digest())) {
                "checkpoint_mismatch" }
            Files.move(tmp, path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        } finally { Files.deleteIfExists(tmp) }
    }

    private fun readCheckpoint(path: Path): AgentState {
        BufferedInputStream(Files.newInputStream(path), 64 * 1024).use { input ->
            val format = input.read()
            if (format == 2) {
                // Legacy W2 checkpoints remain readable during in-place upgrade.
                return StateCodec.decode(String(open(Files.readAllBytes(path),
                    "GEOPS-AGENT-CHECKPOINT-V2"), Charsets.UTF_8))
            }
            require(format == 3) { "checkpoint_format" }
            val nonce = ByteArray(12)
            var nonceBytes = 0
            while (nonceBytes < nonce.size) {
                val count = input.read(nonce, nonceBytes, nonce.size - nonceBytes)
                require(count > 0) { "checkpoint_truncated" }
                nonceBytes += count
            }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, nonce))
            cipher.updateAAD(checkpointAad(path))
            BufferedReader(InputStreamReader(CipherInputStream(input, cipher), Charsets.UTF_8),
                64 * 1024).use { reader ->
                val metadata = reader.readLine() ?: error("checkpoint_truncated")
                require(metadata.length <= MAX_FRAME_BYTES) { "checkpoint_metadata_too_large" }
                val state = StateCodec.decode(metadata)
                val ids = HashSet<String>()
                while (true) {
                    val line = reader.readLine() ?: break
                    require(line.length <= MAX_FRAME_BYTES && state.pending.size < capacityRecords) {
                        "checkpoint_record_limit"
                    }
                    val record = StateCodec.decodeRecord(JSONObject(line))
                    require(ids.add(record.id)) { "queue_duplicate_id" }
                    state.pending.add(record)
                }
                return state
            }
        }
    }

    /** Authenticates and validates a checkpoint without retaining a second 100k-record state. */
    private fun verifyCheckpointDigest(path: Path): ByteArray {
        BufferedInputStream(Files.newInputStream(path), 64 * 1024).use { input ->
            require(input.read() == 3) { "checkpoint_format" }
            val nonce = ByteArray(12)
            var filled = 0
            while (filled < nonce.size) {
                val n = input.read(nonce, filled, nonce.size - filled)
                require(n > 0) { "checkpoint_truncated" }
                filled += n
            }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, nonce))
            cipher.updateAAD(checkpointAad(path))
            BufferedReader(InputStreamReader(CipherInputStream(input, cipher), Charsets.UTF_8),
                64 * 1024).use { reader ->
                val metadata = reader.readLine() ?: error("checkpoint_truncated")
                require(metadata.length <= MAX_FRAME_BYTES) { "checkpoint_metadata_too_large" }
                StateCodec.decode(metadata)
                val digest = MessageDigest.getInstance("SHA-256")
                digest.update(metadata.toByteArray(Charsets.UTF_8))
                val ids = HashSet<String>()
                while (true) {
                    val line = reader.readLine() ?: break
                    require(line.length <= MAX_FRAME_BYTES && ids.size < capacityRecords) {
                        "checkpoint_record_limit" }
                    val record = StateCodec.decodeRecord(JSONObject(line))
                    require(ids.add(record.id)) { "queue_duplicate_id" }
                    digest.update(0)
                    digest.update(line.toByteArray(Charsets.UTF_8))
                }
                return digest.digest()
            }
        }
    }

    private fun checkpointAad(path: Path): ByteArray =
        "GEOPS-AGENT-CHECKPOINT-V3:${path.parent.fileName}".toByteArray(Charsets.US_ASCII)

    private fun checkpointBackup(generation: Int) = generationPath(generation).resolve("checkpoint.bak")

    private fun backupCheckpoint(checkpoint: Path) {
        val backup = checkpoint.parent.resolve("checkpoint.bak")
        require(Files.size(checkpoint) <= capacityBytes / 2) { "queue_bytes_full" }
        copyFileAtomic(checkpoint, backup)
        require(fileDigest(backup).contentEquals(fileDigest(checkpoint))) {
            "checkpoint_backup_mismatch" }
    }

    private fun fileDigest(path: Path): ByteArray {
        val digest = MessageDigest.getInstance("SHA-256")
        Files.newInputStream(path).use { stream ->
            val bytes = ByteArray(64 * 1024)
            while (true) {
                val count = stream.read(bytes)
                if (count < 0) break
                digest.update(bytes, 0, count)
            }
        }
        return digest.digest()
    }

    private fun copyFileAtomic(source: Path, target: Path) {
        require(Files.getFileStore(target.parent).usableSpace - minimumFreeBytes >=
            Files.size(source)) { "queue_device_space_full" }
        val tmp = Files.createTempFile(target.parent, ".checkpoint-copy-", ".tmp")
        try {
            Files.copy(source, tmp, StandardCopyOption.REPLACE_EXISTING)
            FileChannel.open(tmp, StandardOpenOption.WRITE).use { it.force(true) }
            require(Files.getFileStore(target.parent).usableSpace >= minimumFreeBytes) {
                "queue_device_space_full" }
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        } finally { Files.deleteIfExists(tmp) }
    }

    private fun seal(raw: ByteArray, aad: String): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        val nonce = cipher.iv ?: error("state_iv_missing")
        require(nonce.size == 12) { "state_iv_size" }
        cipher.updateAAD(aad.toByteArray(Charsets.US_ASCII))
        return byteArrayOf(2) + nonce + cipher.doFinal(raw)
    }

    private fun open(sealed: ByteArray, aad: String): ByteArray {
        require(sealed.size >= 29 && sealed[0] == 2.toByte()) { "state_corrupt" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealed.copyOfRange(1, 13)))
        cipher.updateAAD(aad.toByteArray(Charsets.US_ASCII))
        return cipher.doFinal(sealed.copyOfRange(13, sealed.size))
    }

    private fun writeAtomic(path: Path, bytes: ByteArray) {
        Files.createDirectories(path.parent)
        val tmp = Files.createTempFile(path.parent, ".w2-", ".tmp")
        try {
            FileOutputStream(tmp.toFile()).use { it.write(bytes); it.fd.sync() }
            Files.move(tmp, path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        } finally { Files.deleteIfExists(tmp) }
    }

    private fun generationName(generation: Int) = "gen-${generation.toString().padStart(8, '0')}"
    private fun generationPath(generation: Int) = root.resolve(generationName(generation))
    private fun checkpointPath(generation: Int) = generationPath(generation).resolve("checkpoint.bin")
    private fun segmentPath(generation: Int, index: Int) = generationPath(generation)
        .resolve("segment-${index.toString().padStart(8, '0')}.bin")
}

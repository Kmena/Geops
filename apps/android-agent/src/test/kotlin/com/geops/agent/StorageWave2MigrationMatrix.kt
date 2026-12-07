package com.geops.agent

import java.nio.file.Files
import java.security.MessageDigest
import javax.crypto.KeyGenerator
import org.json.JSONObject

private fun matrixRecord(index: Int): PendingRecord {
    val id = "legacy-$index"
    val at = 1_782_000_000_000L + index * 60_000L
    val payload = JSONObject().put("event_id", id).put("captured_at",
        java.time.Instant.ofEpochMilli(at).toString()).put("latitude", 14.6)
        .put("longitude", -90.5).put("accuracy_m", 8.0).toString()
    return PendingRecord(id, RecordKind.LOCATION, payload, at, wireVersion = 3)
}

private fun matrixDigest(records: List<PendingRecord>): String = MessageDigest.getInstance("SHA-256")
    .digest(records.joinToString("\n") { StateCodec.encodeRecord(it).toString() }.toByteArray())
    .joinToString("") { "%02x".format(it.toInt() and 255) }

fun main() {
    val root = Files.createTempDirectory("geops-w2-migration-matrix-")
    try {
        for (size in listOf(0, 100, 1000, 2880, 10_000)) {
            val path = root.resolve("legacy-$size.bin")
            val key = KeyGenerator.getInstance("AES").run { init(256); generateKey() }
            val legacy = EncryptedFileAgentStore(path, key)
            legacy.update { state -> repeat(size) { state.pending.add(matrixRecord(it)) } }
            val source = legacy.read().pending
            val sourceBytes = Files.readAllBytes(path)
            val expected = matrixDigest(source)
            val started = System.nanoTime()
            val migrated = JournalAgentStore(path, key)
            check(migrated.read().pending == source)
            val migrationMs = (System.nanoTime() - started) / 1_000_000.0
            check(Files.readAllBytes(path).contentEquals(sourceBytes))
            JournalAgentStore.forgetForTest(path)
            val reopened = JournalAgentStore(path, key).read().pending
            check(reopened == source && matrixDigest(reopened) == expected)
            println("W2_MIGRATION ${JSONObject().put("records", size).put("migration_ms", migrationMs)
                .put("digest", expected).put("legacy_bytes", sourceBytes.size)
                .put("reopened", true)}")
        }

        // An orphan checkpoint from a cut before manifest commit cannot supersede v1.
        val key = KeyGenerator.getInstance("AES").run { init(256); generateKey() }
        val path = root.resolve("interrupted.bin")
        EncryptedFileAgentStore(path, key).update { state -> repeat(100) {
            state.pending.add(matrixRecord(it)) } }
        val original = EncryptedFileAgentStore(path, key).read().pending
        val interrupted = JournalAgentStore(path, key, faultHook = { stage ->
            if (stage == "migration_checkpoint") error("simulated_process_stop") })
        check(runCatching { interrupted.read() }.exceptionOrNull()?.message == "simulated_process_stop")
        val directory = path.resolveSibling("${path.fileName}.w2")
        check(!Files.exists(directory.resolve("manifest")))
        JournalAgentStore.forgetForTest(path)
        val recovered = JournalAgentStore(path, key)
        check(recovered.read().pending == original)
        println("W2_MIGRATION interruption_before_manifest=RECOVERED source_records=100")

        val afterPath = root.resolve("after-manifest.bin")
        EncryptedFileAgentStore(afterPath, key).update { state -> repeat(100) {
            state.pending.add(matrixRecord(it)) } }
        val cutAfterManifest = JournalAgentStore(afterPath, key, faultHook = { stage ->
            if (stage == "migration_manifest") error("simulated_process_stop") })
        check(runCatching { cutAfterManifest.read() }.exceptionOrNull()?.message == "simulated_process_stop")
        JournalAgentStore.forgetForTest(afterPath)
        check(JournalAgentStore(afterPath, key).read().pending == original)
        check(JournalAgentStore.required(afterPath))
        println("W2_MIGRATION interruption_after_manifest=RECOVERED source_records=100")

        // A cut before a compacted generation is selected leaves the old generation authoritative.
        val cutCompaction = JournalAgentStore(path, key, faultHook = { stage ->
            if (stage == "compaction_checkpoint") error("simulated_process_stop") })
        check(runCatching { cutCompaction.compact() }.exceptionOrNull()?.message == "simulated_process_stop")
        JournalAgentStore.forgetForTest(path)
        check(JournalAgentStore(path, key).read().pending == original)
        println("W2_MIGRATION interruption_before_compaction_manifest=RECOVERED source_records=100")

        // A synced frame can be committed even if the process exits before returning to caller.
        val id = "after-synced-cut"
        val cutJournal = JournalAgentStore(path, key, faultHook = { stage ->
            if (stage == "journal_synced") error("simulated_process_stop") })
        check(runCatching { cutJournal.appendLocation(PendingRecord(id, RecordKind.LOCATION,
            "{\"event_id\":\"after-synced-cut\"}", 1_782_000_000_000L)) }
            .exceptionOrNull()?.message == "simulated_process_stop")
        JournalAgentStore.forgetForTest(path)
        check(JournalAgentStore(path, key).read().pending.map { it.id } == original.map { it.id } + id)
        println("W2_MIGRATION interruption_after_frame_fsync=RECOVERED source_records=101")
    } finally {
        Files.walk(root).use { paths -> paths.sorted(Comparator.reverseOrder())
            .forEach { Files.deleteIfExists(it) } }
    }
}

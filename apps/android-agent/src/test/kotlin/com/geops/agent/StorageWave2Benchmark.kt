package com.geops.agent

import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import javax.crypto.KeyGenerator
import org.json.JSONObject

private fun percentile(values: List<Double>, percentile: Double): Double {
    val sorted = values.sorted()
    val index = kotlin.math.ceil(percentile * sorted.size).toInt().coerceIn(1, sorted.size) - 1
    return sorted[index]
}

private fun bytes(path: Path): Long = Files.walk(path).use { files ->
    files.filter(Files::isRegularFile).mapToLong(Files::size).sum()
}

private fun record(index: Int): PendingRecord {
    val id = "w2-${index.toString().padStart(8, '0')}"
    val captured = 1_782_000_000_000L + index * 60_000L
    val payload = JSONObject().put("event_id", id).put("client_session_id", "w2-session")
        .put("assignment_version", 7).put("captured_at", java.time.Instant.ofEpochMilli(captured).toString())
        .put("latitude", 14.634915).put("longitude", -90.506881).put("accuracy_m", 7.3)
        .put("boot_id", "w2-boot").put("anchor_elapsed_realtime_ms", 1000)
        .put("elapsed_realtime_ms", 1000 + index * 60_000L).put("capture_anchor_id", "w2-anchor")
    return PendingRecord(id, RecordKind.LOCATION, payload.toString(), captured, wireVersion = 3)
}

private fun digest(records: List<PendingRecord>): String {
    val sha = MessageDigest.getInstance("SHA-256")
    records.forEach { record ->
        sha.update(record.id.toByteArray())
        sha.update(0)
        sha.update(record.payload.toByteArray())
        sha.update(0)
        sha.update(record.createdAtMs.toString().toByteArray())
        sha.update(0)
        sha.update(record.wireVersion.toString().toByteArray())
    }
    return sha.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
}

fun main(args: Array<String>) {
    if (args.firstOrNull() == "legacy") {
        val sizes = args.drop(1).map(String::toInt).ifEmpty { listOf(1000, 9000) }
        val root = Files.createTempDirectory("geops-w2-legacy-bench-")
        try {
            for (size in sizes) {
                val path = root.resolve("legacy-$size.bin")
                val key = KeyGenerator.getInstance("AES").run { init(256); generateKey() }
                val store = EncryptedFileAgentStore(path, key)
                store.update { state -> repeat(size) { state.pending.add(record(it)) } }
                val initialBytes = Files.size(path)
                val times = mutableListOf<Double>()
                val sample = minOf(25, 10_000 - size)
                repeat(sample) { index ->
                    val started = System.nanoTime()
                    store.update { it.pending.add(record(size + index)) }
                    times.add((System.nanoTime() - started) / 1_000_000.0)
                }
                println("W2_LEGACY_BENCH ${JSONObject().put("records", size)
                    .put("sample_writes", sample).put("encrypted_bytes_before", initialBytes)
                    .put("encrypted_bytes_after", Files.size(path))
                    .put("persist_p50_ms", percentile(times, 0.50))
                    .put("persist_p95_ms", percentile(times, 0.95))
                    .put("persist_p99_ms", percentile(times, 0.99))}")
            }
        } finally {
            Files.walk(root).use { paths -> paths.sorted(Comparator.reverseOrder())
                .forEach { Files.deleteIfExists(it) } }
        }
        return
    }
    val sizes = if (args.isEmpty()) listOf(0, 100, 1000, 2880, 10_000, 21_600, 43_200)
        else args.map(String::toInt)
    val report = JSONObject().put("format", "geops-spec07-w2-storage-benchmark-v1")
        .put("heap_max_mib", Runtime.getRuntime().maxMemory() / 1024 / 1024)
        .put("results", org.json.JSONArray())
    val root = Files.createTempDirectory("geops-w2-bench-")
    try {
        for (size in sizes) {
            val key = KeyGenerator.getInstance("AES").run { init(256); generateKey() }
            val path = root.resolve("queue-$size.bin")
            val store = JournalAgentStore(path, key)
            val seedStart = System.nanoTime()
            var index = 0
            while (index < size) {
                val end = minOf(size, index + 5_000)
                store.update { state -> for (i in index until end) state.pending.add(record(i)) }
                index = end
            }
            val seedMs = (System.nanoTime() - seedStart) / 1_000_000.0
            val original = store.read().pending
            check(original.size == size)
            val expected = digest(original)
            val totalBytes = bytes(path.resolveSibling("${path.fileName}.w2"))
            val reopenStart = System.nanoTime()
            JournalAgentStore.forgetForTest(path)
            val reopened = JournalAgentStore(path, key)
            val recovered = reopened.read().pending
            val reopenMs = (System.nanoTime() - reopenStart) / 1_000_000.0
            check(recovered.size == size && digest(recovered) == expected)
            val compactStart = System.nanoTime()
            reopened.compact()
            val compactMs = (System.nanoTime() - compactStart) / 1_000_000.0
            val compactBytes = bytes(path.resolveSibling("${path.fileName}.w2"))
            val times = mutableListOf<Double>()
            val sample = 100
            val cpuBean = java.lang.management.ManagementFactory.getThreadMXBean()
            val cpuStart = if (cpuBean.isCurrentThreadCpuTimeSupported) cpuBean.currentThreadCpuTime else -1
            repeat(sample) { offset ->
                val started = System.nanoTime()
                reopened.appendLocation(record(size + offset))
                times.add((System.nanoTime() - started) / 1_000_000.0)
            }
            val finalRecords = reopened.read().pending
            check(finalRecords.size == size + sample &&
                digest(finalRecords.take(size)) == expected)
            val batchStart = System.nanoTime()
            check(reopened.read().pending.take(100).size == minOf(100, size + sample))
            val batchReadMs = (System.nanoTime() - batchStart) / 1_000_000.0
            val usedHeapMiB = (Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()) /
                1024.0 / 1024.0
            val peakHeapMiB = java.lang.management.ManagementFactory.getMemoryPoolMXBeans()
                .filter { it.type == java.lang.management.MemoryType.HEAP }
                .sumOf { it.peakUsage.used }.toDouble() / 1024.0 / 1024.0
            val cpuMs = if (cpuStart >= 0) (cpuBean.currentThreadCpuTime - cpuStart) / 1_000_000.0
                else -1.0
            val result = JSONObject().put("records", size).put("sample_writes", sample)
                .put("seed_ms", seedMs).put("reopen_ms", reopenMs)
                .put("compact_ms", compactMs).put("batch_read_ms", batchReadMs)
                .put("heap_used_mib", usedHeapMiB)
                .put("heap_peak_mib", peakHeapMiB).put("sample_thread_cpu_ms", cpuMs)
                .put("encrypted_bytes_before_compaction", totalBytes)
                .put("encrypted_bytes_after_compaction", compactBytes)
                .put("encrypted_bytes_after_sample", bytes(path.resolveSibling("${path.fileName}.w2")))
                .put("persist_p50_ms", percentile(times, 0.50))
                .put("persist_p95_ms", percentile(times, 0.95))
                .put("persist_p99_ms", percentile(times, 0.99))
                .put("digest", expected)
            report.getJSONArray("results").put(result)
            println("W2_BENCH ${result}")
            JournalAgentStore.forgetForTest(path)
        }
    } finally {
        Files.walk(root).use { paths -> paths.sorted(Comparator.reverseOrder())
            .forEach { Files.deleteIfExists(it) } }
    }
    println("W2_BENCH_REPORT ${report}")
}

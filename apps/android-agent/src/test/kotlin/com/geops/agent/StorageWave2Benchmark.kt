package com.geops.agent

import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import javax.crypto.KeyGenerator
import org.json.JSONObject

private fun percentile(values: List<Double>, percentile: Double): Double {
    if (values.isEmpty()) return -1.0
    val sorted = values.sorted()
    val index = kotlin.math.ceil(percentile * sorted.size).toInt().coerceIn(1, sorted.size) - 1
    return sorted[index]
}

private fun bytes(path: Path): Long = Files.walk(path).use { files ->
    files.filter(Files::isRegularFile).mapToLong(Files::size).sum()
}

private fun procValue(path: String, key: String): Long = runCatching {
    Files.readAllLines(Path.of(path)).firstOrNull { it.startsWith(key) }
        ?.substringAfter(':')?.trim()?.substringBefore(' ')?.toLong() ?: -1L
}.getOrDefault(-1L)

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

private fun mixedRecord(index: Int): PendingRecord {
    val location = record(index)
    return when (index % 10) {
        7, 8 -> location.copy(kind = RecordKind.HEALTH, payload = JSONObject()
            .put("event_id", location.id).put("observed_at", isoForMix(location.createdAtMs))
            .put("battery_percent", 78).put("provider_available", true)
            .put("network_available", false).put("diagnostic", "offline_capture_continues")
            .toString())
        9 -> location.copy(kind = RecordKind.SESSION, payload = JSONObject()
            .put("event_id", location.id).put("type", "START_ATTEMPT")
            .put("occurred_at", isoForMix(location.createdAtMs))
            .put("reason_code", "GPS_PROVIDER_RECOVERY").toString())
        else -> location
    }
}

private fun isoForMix(time: Long) = java.time.Instant.ofEpochMilli(time).toString()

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
    val mixed = args.firstOrNull() == "mixed"
    val sizeArgs = if (mixed) args.drop(1) else args.toList()
    val sizes = if (sizeArgs.isEmpty()) listOf(0, 100, 1000, 2880, 10_000, 21_600, 43_200)
        else sizeArgs.map(String::toInt)
    val makeRecord = if (mixed) ::mixedRecord else ::record
    val report = JSONObject().put("format", "geops-spec07-w2-storage-benchmark-v1")
        .put("mix", if (mixed) "location_70_health_20_diagnostic_10" else "location_100")
        .put("heap_max_mib", Runtime.getRuntime().maxMemory() / 1024 / 1024)
        .put("results", org.json.JSONArray())
    val root = Files.createTempDirectory("geops-w2-bench-")
    try {
        for (size in sizes) {
            val sampleHeap = AtomicBoolean(true)
            val heapPeakBytes = AtomicLong(0)
            val heapSampler = Thread {
                val memory = java.lang.management.ManagementFactory.getMemoryMXBean()
                while (sampleHeap.get()) {
                    heapPeakBytes.accumulateAndGet(memory.heapMemoryUsage.used) { a, b -> maxOf(a, b) }
                    Thread.sleep(10)
                }
            }.apply { isDaemon = true; start() }
            val processCpuStart = ProcessHandle.current().info().totalCpuDuration().orElse(
                java.time.Duration.ZERO).toMillis()
            val key = KeyGenerator.getInstance("AES").run { init(256); generateKey() }
            val path = root.resolve("queue-$size.bin")
            val store = JournalAgentStore(path, key)
            val processWriteStart = procValue("/proc/self/io", "write_bytes:")
            val seedStart = System.nanoTime()
            var index = 0
            while (index < size) {
                val end = minOf(size, index + 5_000)
                store.update { state -> for (i in index until end) state.pending.add(makeRecord(i)) }
                index = end
            }
            val seedMs = (System.nanoTime() - seedStart) / 1_000_000.0
            val seedHeapPeak = heapPeakBytes.getAndSet(0)
            val expected = store.read().pending.let {
                check(it.size == size)
                digest(it)
            }
            val totalBytes = bytes(path.resolveSibling("${path.fileName}.w2"))
            val reopenStart = System.nanoTime()
            JournalAgentStore.forgetForTest(path)
            val reopened = JournalAgentStore(path, key)
            val reopenMs = (System.nanoTime() - reopenStart) / 1_000_000.0
            check(reopened.read().pending.let { it.size == size && digest(it) == expected })
            val reopenHeapPeak = heapPeakBytes.getAndSet(0)
            val diskSampling = AtomicBoolean(true)
            val diskPeakBytes = AtomicLong(totalBytes)
            val diskRoot = path.resolveSibling("${path.fileName}.w2")
            val diskSampler = Thread {
                while (diskSampling.get()) {
                    runCatching { bytes(diskRoot) }.getOrNull()?.let { measured ->
                        diskPeakBytes.accumulateAndGet(measured) { a, b -> maxOf(a, b) }
                    }
                    Thread.sleep(250)
                }
            }.apply { isDaemon = true; start() }
            val compactStart = System.nanoTime()
            reopened.compact()
            val compactMs = (System.nanoTime() - compactStart) / 1_000_000.0
            val compactHeapPeak = heapPeakBytes.getAndSet(0)
            diskSampling.set(false)
            diskSampler.join()
            val compactBytes = bytes(path.resolveSibling("${path.fileName}.w2"))
            val times = mutableListOf<Double>()
            val sample = minOf(100, JournalAgentStore.MAX_RECORDS - size)
            val cpuBean = java.lang.management.ManagementFactory.getThreadMXBean()
            val cpuStart = if (cpuBean.isCurrentThreadCpuTimeSupported) cpuBean.currentThreadCpuTime else -1
            repeat(sample) { offset ->
                val started = System.nanoTime()
                val next = makeRecord(size + offset)
                if (next.kind == RecordKind.LOCATION) reopened.appendLocation(next)
                else reopened.update { it.pending.add(next) }
                times.add((System.nanoTime() - started) / 1_000_000.0)
            }
            if (size == JournalAgentStore.MAX_RECORDS)
                check(runCatching { reopened.appendLocation(record(size)) }
                    .exceptionOrNull()?.message == "queue_full")
            val finalRecords = reopened.read().pending
            check(finalRecords.size == size + sample &&
                digest(finalRecords.take(size)) == expected)
            val batchStart = System.nanoTime()
            check(reopened.read().pending.take(100).size == minOf(100, size + sample))
            val batchReadMs = (System.nanoTime() - batchStart) / 1_000_000.0
            sampleHeap.set(false)
            heapSampler.join()
            val writeHeapPeak = heapPeakBytes.get()
            val overallHeapPeak = maxOf(seedHeapPeak, reopenHeapPeak,
                compactHeapPeak, writeHeapPeak)
            val processCpuMs = ProcessHandle.current().info().totalCpuDuration().orElse(
                java.time.Duration.ZERO).toMillis() - processCpuStart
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
                .put("heap_peak_sampled_mib", overallHeapPeak / 1024.0 / 1024.0)
                .put("heap_seed_peak_mib", seedHeapPeak / 1024.0 / 1024.0)
                .put("heap_reopen_peak_mib", reopenHeapPeak / 1024.0 / 1024.0)
                .put("heap_compact_peak_mib", compactHeapPeak / 1024.0 / 1024.0)
                .put("heap_write_peak_mib", writeHeapPeak / 1024.0 / 1024.0)
                .put("process_cpu_ms", processCpuMs)
                .put("heap_pool_peak_sum_mib", peakHeapMiB).put("sample_thread_cpu_ms", cpuMs)
                .put("process_rss_kib", procValue("/proc/self/status", "VmRSS:"))
                .put("process_peak_rss_kib", procValue("/proc/self/status", "VmHWM:"))
                .put("process_write_bytes", procValue("/proc/self/io", "write_bytes:") -
                    processWriteStart)
                .put("encrypted_bytes_before_compaction", totalBytes)
                .put("encrypted_bytes_after_compaction", compactBytes)
                .put("temporary_disk_peak_sampled_bytes", diskPeakBytes.get())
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

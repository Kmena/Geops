package com.geops.agent

import java.nio.file.Files
import java.util.UUID
import javax.crypto.KeyGenerator
import org.json.JSONObject

/** Synthetic, per-fix durable writes. Reports logical bytes and actual encrypted journal bytes. */
fun main() {
    val key = KeyGenerator.getInstance("AES").run { init(256); generateKey() }
    val root = Files.createTempDirectory("geops-w4-r1-storage-")
    val client = UUID.randomUUID().toString()
    val boot = UUID.randomUUID().toString()
    val anchor = UUID.randomUUID().toString()
    data class Result(val bytes: Long, val records: Int, val trajectories: Int,
                      val compact: Int, val p50Ms: Double, val p95Ms: Double,
                      val p99Ms: Double, val observedHeapBytes: Long,
                      val reopenMs: Double, val cpuMs: Double)
    fun run(adaptive: Boolean): Result {
        val cpuStart = ProcessHandle.current().info().totalCpuDuration().orElse(java.time.Duration.ZERO)
        val store = JournalAgentStore(root.resolve(if (adaptive) "adaptive.bin" else "baseline.bin"),
            key, minimumFreeBytes = 0)
        val latencies = LongArray(1440)
        var observedHeapBytes = 0L
        for (minute in 0 until 1440) {
            val id = UUID.randomUUID().toString()
            val at = java.time.Instant.ofEpochMilli(1_800_000_000_000L + minute * 60_000L).toString()
            val position = JSONObject().put("event_id", id).put("client_session_id", client)
                .put("assignment_version", 7).put("captured_at", at)
                .put("latitude", 14.61000012).put("longitude", -90.52000034)
                .put("accuracy_m", 8.5).put("boot_id", boot)
                .put("anchor_elapsed_realtime_ms", 1000)
                .put("elapsed_realtime_ms", 1000 + minute * 60_000L)
                .put("capture_anchor_id", anchor)
            val trajectory = !adaptive || minute == 0
            val record = PendingRecord(id,
                if (trajectory) RecordKind.LOCATION else RecordKind.EVIDENCE,
                if (trajectory) position.toString() else CompactEvidence.encode(position),
                1_800_000_000_000L + minute * 60_000L, wireVersion = 4)
            val started = System.nanoTime()
            if (trajectory) store.appendLocation(record,
                if (minute == 0) MovementReference(id, 14.61000012, -90.52000034,
                    record.createdAtMs, 8.5) else null)
            else store.appendEvidence(record)
            latencies[minute] = System.nanoTime() - started
            val heap = Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()
            if (heap > observedHeapBytes) observedHeapBytes = heap
        }
        val before = store.storageCapacity().bytes
        JournalAgentStore.forgetForTest(root.resolve(if (adaptive) "adaptive.bin" else "baseline.bin"))
        val reopenStarted = System.nanoTime()
        val reopened = JournalAgentStore(root.resolve(if (adaptive) "adaptive.bin" else "baseline.bin"),
            key, minimumFreeBytes = 0)
        val pending = reopened.read().pending
        val reopenMs = (System.nanoTime() - reopenStarted) / 1_000_000.0
        val reopenHeap = Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()
        if (reopenHeap > observedHeapBytes) observedHeapBytes = reopenHeap
        check(pending.size == 1440 && pending.map { it.id }.toSet().size == 1440)
        check(reopened.readMetadata().movementReference != null)
        check(reopened.storageCapacity().bytes == before)
        latencies.sort()
        val cpuMs = ProcessHandle.current().info().totalCpuDuration()
            .orElse(java.time.Duration.ZERO).minus(cpuStart).toMillis().toDouble()
        return Result(before, pending.size, pending.count { it.kind == RecordKind.LOCATION },
            pending.count { it.kind == RecordKind.EVIDENCE },
            latencies[719] / 1_000_000.0, latencies[1367] / 1_000_000.0,
            latencies[1425] / 1_000_000.0, observedHeapBytes, reopenMs, cpuMs)
    }
    val baseline = run(false)
    val adaptive = run(true)
    check(adaptive.bytes < baseline.bytes)
    check(adaptive.trajectories == 1 && adaptive.compact == 1439)
    println("W4_R1_STORAGE baseline_bytes=${baseline.bytes} adaptive_bytes=${adaptive.bytes} " +
        "baseline_records=${baseline.records} adaptive_records=${adaptive.records} " +
        "baseline_trajectory=${baseline.trajectories} adaptive_trajectory=${adaptive.trajectories} " +
        "baseline_p50_ms=${baseline.p50Ms} adaptive_p50_ms=${adaptive.p50Ms} " +
        "baseline_p95_ms=${baseline.p95Ms} adaptive_p95_ms=${adaptive.p95Ms} " +
        "baseline_p99_ms=${baseline.p99Ms} adaptive_p99_ms=${adaptive.p99Ms} " +
        "baseline_observed_heap_bytes=${baseline.observedHeapBytes} " +
        "adaptive_observed_heap_bytes=${adaptive.observedHeapBytes} " +
        "baseline_reopen_ms=${baseline.reopenMs} adaptive_reopen_ms=${adaptive.reopenMs} " +
        "baseline_cpu_ms=${baseline.cpuMs} adaptive_cpu_ms=${adaptive.cpuMs}")
}

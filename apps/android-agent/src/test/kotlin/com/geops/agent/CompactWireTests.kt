package com.geops.agent

import java.nio.file.Files
import java.util.UUID
import javax.crypto.KeyGenerator
import org.json.JSONArray
import org.json.JSONObject

fun main() {
    val identity = Identity(UUID.randomUUID().toString(), UUID.randomUUID().toString())
    val client = UUID.randomUUID().toString()
    val startId = UUID.randomUUID().toString()
    val pointId = UUID.randomUUID().toString()
    val boot = UUID.randomUUID().toString()
    val anchor = UUID.randomUUID().toString()
    val startedAt = 1_800_000_000_000L
    val session = JSONObject().put("event_id", startId).put("client_session_id", client)
        .put("scheduled_session_id", UUID.randomUUID().toString()).put("type", "STARTED")
        .put("occurred_at", utc(startedAt)).put("assignment_version", 7)
        .put("boot_id", boot).put("elapsed_realtime_ms", 2000)
        .put("anchor_elapsed_realtime_ms", 1000).put("capture_anchor_id", anchor)
    val location = JSONObject().put("event_id", pointId).put("client_session_id", client)
        .put("assignment_version", 7).put("captured_at", utc(startedAt + 60_000))
        .put("latitude", 14.61000012).put("longitude", -90.52000034)
        .put("accuracy_m", 8.5).put("boot_id", boot)
        .put("anchor_elapsed_realtime_ms", 1000).put("elapsed_realtime_ms", 62000)
        .put("capture_anchor_id", anchor)
    val root = Files.createTempDirectory("geops-compact-wire-")
    val path = root.resolve("state.bin")
    val key = KeyGenerator.getInstance("AES").run { init(256); generateKey() }
    val store = EncryptedFileAgentStore(path, key)
    store.update { state ->
        state.pending.add(PendingRecord(startId, RecordKind.SESSION, session.toString(),
            startedAt, wireVersion = 4))
        state.pending.add(PendingRecord(pointId, RecordKind.LOCATION, location.toString(),
            startedAt + 60_000, wireVersion = 4))
    }
    val recovered = EncryptedFileAgentStore(path, key)
    check(recovered.read().pending.map { it.id } == listOf(startId, pointId))
    check(recovered.read().pending.all { it.wireVersion == 4 })
    var now = startedAt + 120_000
    val clock = object : AgentClock {
        override fun read() = ClockReading(now, 125_000, boot)
    }
    var calls = 0
    var firstBody = ""
    val transport = object : BatchTransport {
        override fun post(kind: RecordKind, body: String): HttpResult = error("legacy_route")
        override fun supportsCompact() = true
        override fun postCompact(body: String): HttpResult {
            calls++
            val batch = JSONObject(body)
            check(batch.getInt("schema_version") == 4)
            check(batch.getString("client_session_id") == client)
            check(batch.getLong("assignment_version") == 7L)
            val entries = batch.getJSONArray("entries")
            check(entries.length() == 2)
            check(entries.getJSONArray(0).getInt(0) == 1)
            check(!entries.getJSONArray(0).getJSONObject(1).has("client_session_id"))
            check(entries.getJSONArray(1).getInt(0) == 0)
            val tuple = entries.getJSONArray(1).getJSONArray(1)
            check(tuple.getString(0) == pointId && tuple.getString(1) == utc(startedAt + 60_000))
            check(tuple.getDouble(2) == 14.61000012 && tuple.getDouble(3) == -90.52000034)
            check(tuple.getDouble(4) == 8.5 && tuple.getString(5) == boot)
            check(tuple.getLong(6) == 1000L && tuple.getLong(7) == 62000L)
            check(tuple.getString(8) == anchor)
            if (calls == 1) { firstBody = body; return HttpResult(500, "{}", null) }
            check(body == firstBody)
            if (calls == 2) return HttpResult(404, "{}", null)
            if (calls == 3) return HttpResult(202, "{}", null)
            return HttpResult(200, JSONObject().put("batch_id", batch.getString("batch_id"))
                .put("persisted_at", utc(now)).put("accepted_event_ids", JSONArray().put(startId).put(pointId))
                .put("duplicate_event_ids", JSONArray())
                .put("session_mappings", JSONArray().put(JSONObject().put("client_session_id", client)
                    .put("session_id", UUID.randomUUID().toString()))).toString(), null)
        }
    }
    val sync = BatchSync(identity, recovered, clock, transport)
    check(sync.once(RecordKind.LOCATION) == SyncOutcome.RETRY)
    check(recovered.read().pending.map { it.id } == listOf(startId, pointId))
    val v3 = JSONObject().put("schema_version", 3).put("batch_id", UUID.randomUUID().toString())
        .put("device_id", identity.deviceId).put("installation_id", identity.installationId)
        .put("client_session_id", client).put("events", JSONArray()
            .put(JSONObject().put("kind", "SESSION").put("payload", session))
            .put(JSONObject().put("kind", "POSITION").put("payload", location)))
    check(firstBody.toByteArray().size < v3.toString().toByteArray().size)
    now = recovered.read().pending.maxOf { it.retryAfterMs } + 1
    check(sync.once(RecordKind.LOCATION) == SyncOutcome.RETRY && calls == 2)
    check(recovered.read().pending.map { it.id } == listOf(startId, pointId))
    now = recovered.read().pending.maxOf { it.retryAfterMs } + 1
    val third = sync.once(RecordKind.LOCATION)
    check(third == SyncOutcome.PENDING && calls == 3) { "third=$third calls=$calls detail=${sync.lastDetail}" }
    check(recovered.read().pending.map { it.id } == listOf(startId, pointId))
    now = recovered.read().pending.maxOf { it.retryAfterMs } + 1
    check(sync.once(RecordKind.LOCATION) == SyncOutcome.ACKED && calls == 4)
    check(EncryptedFileAgentStore(path, key).read().pending.isEmpty())
    val evidenceId = UUID.randomUUID().toString()
    val evidence = location.put("event_id", evidenceId).put("captured_at", utc(startedAt + 120_000))
    val evidenceStore = MemoryAgentStore()
    evidenceStore.appendEvidence(PendingRecord(evidenceId, RecordKind.EVIDENCE,
        CompactEvidence.encode(evidence), startedAt + 120_000, wireVersion = 4))
    val evidenceTransport = object : BatchTransport {
        override fun post(kind: RecordKind, body: String): HttpResult = error("legacy_route")
        override fun supportsCompact() = true
        override fun postCompact(body: String): HttpResult {
            val batch = JSONObject(body)
            val entry = batch.getJSONArray("entries").getJSONArray(0)
            check(entry.getInt(0) == 2)
            check(entry.getJSONArray(1).getString(0) == evidenceId)
            return HttpResult(200, JSONObject().put("batch_id", batch.getString("batch_id"))
                .put("persisted_at", utc(now)).put("accepted_event_ids", JSONArray().put(evidenceId))
                .put("duplicate_event_ids", JSONArray()).put("session_mappings", JSONArray())
                .toString(), null)
        }
    }
    check(BatchSync(identity, evidenceStore, clock, evidenceTransport)
        .once(RecordKind.LOCATION) == SyncOutcome.ACKED)
    check(evidenceStore.pendingCount() == 0)
    println("compact_wire=PASS v3_bytes=${v3.toString().toByteArray().size} v4_bytes=${firstBody.toByteArray().size}")
    Files.deleteIfExists(path)
    Files.deleteIfExists(root)
}

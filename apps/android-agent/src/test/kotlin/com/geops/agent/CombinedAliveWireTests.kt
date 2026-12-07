package com.geops.agent

import java.util.UUID
import java.nio.file.Files
import javax.crypto.KeyGenerator
import org.json.JSONArray
import org.json.JSONObject

fun main() {
    val identity = Identity(UUID.randomUUID().toString(), UUID.randomUUID().toString())
    val client = UUID.randomUUID().toString()
    val eventId = UUID.randomUUID().toString()
    val boot = UUID.randomUUID().toString()
    val event = JSONObject().put("event_id", eventId).put("client_session_id", client)
        .put("assignment_version", 1).put("captured_at", utc(1_800_000_000_000L))
        .put("latitude", 14.61).put("longitude", -90.52).put("accuracy_m", 8.0)
        .put("boot_id", boot).put("anchor_elapsed_realtime_ms", 1000)
        .put("elapsed_realtime_ms", 2000).put("capture_anchor_id", UUID.randomUUID().toString())
    val store = MemoryAgentStore()
    store.appendEvidence(PendingRecord(eventId, RecordKind.EVIDENCE, CompactEvidence.encode(event),
        1_800_000_000_000L, wireVersion = 4))
    var now = 1_800_000_600_000L
    val clock = object : AgentClock {
        override fun read() = ClockReading(now, 602_000L, boot)
    }
    val snapshot = JSONObject().put("schema_version", 1).put("signal_kind", "ALIVE")
        .put("sequence", 1).toString()
    var alivePending = true
    var aliveAcked = 0
    var attached = 0
    val bridge = object : CombinedAliveBridge {
        override fun pending(): String? = if (alivePending) snapshot else null
        override fun sent() { attached++ }
        override fun confirm(sent: String, responseBody: String): Boolean {
            if (sent != snapshot || !JSONObject(responseBody).has("diagnostic_ack")) return false
            alivePending = false
            aliveAcked++
            return true
        }
    }
    var calls = 0
    val transport = object : BatchTransport {
        override fun post(kind: RecordKind, body: String): HttpResult = error("legacy")
        override fun supportsCompact() = true
        override fun postCompact(body: String): HttpResult {
            calls++
            val batch = JSONObject(body)
            check(batch.getJSONObject("diagnostic_snapshot").getInt("sequence") == 1)
            return HttpResult(202, JSONObject().put("pending_event_ids", JSONArray().put(eventId))
                .put("diagnostic_ack", JSONObject().put("snapshot_id", UUID.randomUUID().toString())
                    .put("accepted_event_ids", JSONArray())).toString(), null)
        }
    }
    val sync = BatchSync(identity, store, clock, transport, combinedAlive = bridge)
    check(sync.once(RecordKind.LOCATION) == SyncOutcome.PENDING)
    check(calls == 1 && attached == 1 && aliveAcked == 1 && !alivePending)
    check(store.read().pending.single().id == eventId)
    now = store.read().pending.single().retryAfterMs + 1
    val gpsOnly = object : BatchTransport {
        override fun post(kind: RecordKind, body: String): HttpResult = error("legacy")
        override fun supportsCompact() = true
        override fun postCompact(body: String): HttpResult {
            calls++
            val batch = JSONObject(body)
            check(!batch.has("diagnostic_snapshot"))
            return HttpResult(200, JSONObject().put("batch_id", batch.getString("batch_id"))
                .put("persisted_at", utc(now)).put("accepted_event_ids", JSONArray().put(eventId))
                .put("duplicate_event_ids", JSONArray()).put("session_mappings", JSONArray())
                .toString(), null)
        }
    }
    check(BatchSync(identity, store, clock, gpsOnly, combinedAlive = bridge)
        .once(RecordKind.LOCATION) == SyncOutcome.ACKED)
    check(store.read().pending.isEmpty() && aliveAcked == 1 && calls == 2)
    val nextId = UUID.randomUUID().toString()
    event.put("event_id", nextId)
    store.appendEvidence(PendingRecord(nextId, RecordKind.EVIDENCE, CompactEvidence.encode(event),
        now, wireVersion = 4))
    alivePending = true
    val noAliveReceipt = object : BatchTransport {
        override fun post(kind: RecordKind, body: String): HttpResult = error("legacy")
        override fun supportsCompact() = true
        override fun postCompact(body: String): HttpResult {
            val batch = JSONObject(body)
            check(batch.has("diagnostic_snapshot"))
            return HttpResult(200, JSONObject().put("batch_id", batch.getString("batch_id"))
                .put("persisted_at", utc(now)).put("accepted_event_ids", JSONArray().put(nextId))
                .put("duplicate_event_ids", JSONArray()).put("session_mappings", JSONArray())
                .toString(), null)
        }
    }
    check(BatchSync(identity, store, clock, noAliveReceipt, combinedAlive = bridge)
        .once(RecordKind.LOCATION) == SyncOutcome.ACKED)
    check(store.read().pending.isEmpty() && alivePending && aliveAcked == 1)
    println("combined_alive_wire=PASS gps_partial_retained_alive_ack_independent")
    w6LostResponseAndRestart()
}

/** A server commit followed by a lost HTTP response must replay the same wire IDs. */
private fun w6LostResponseAndRestart() {
    val identity = Identity(UUID.randomUUID().toString(), UUID.randomUUID().toString())
    val clientId = UUID.randomUUID().toString()
    val eventId = UUID.randomUUID().toString()
    val bootId = UUID.randomUUID().toString()
    val capturedAt = 1_800_000_000_000L
    val original = JSONObject().put("event_id", eventId).put("client_session_id", clientId)
        .put("assignment_version", 1).put("captured_at", utc(capturedAt))
        .put("latitude", 14.61).put("longitude", -90.52).put("accuracy_m", 8.0)
        .put("boot_id", bootId).put("anchor_elapsed_realtime_ms", 1000)
        .put("elapsed_realtime_ms", 2000).put("capture_anchor_id", UUID.randomUUID().toString())
    val payload = CompactEvidence.encode(original)
    val path = Files.createTempDirectory("geops-w6-lost-ack-").resolve("state.bin")
    val key = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    val store = JournalAgentStore(path, key, minimumFreeBytes = 0)
    store.appendEvidence(PendingRecord(eventId, RecordKind.EVIDENCE, payload, capturedAt, wireVersion = 4))
    var now = capturedAt + 600_000L
    val clock = object : AgentClock {
        override fun read() = ClockReading(now, 602_000L, bootId)
    }
    val alive = JSONObject().put("schema_version", 1).put("signal_kind", "ALIVE")
        .put("sequence", 7).toString()
    var alivePending = true
    val persistedGps = mutableSetOf<String>()
    val persistedAlive = mutableSetOf<Int>()
    var firstBatchId: String? = null
    var requests = 0
    val transport = object : BatchTransport {
        override fun post(kind: RecordKind, body: String): HttpResult = error("unexpected_legacy")
        override fun supportsCompact() = true
        override fun postCompact(body: String): HttpResult {
            requests++
            val envelope = JSONObject(body)
            check(envelope.getJSONObject("diagnostic_snapshot").getInt("sequence") == 7)
            val batchId = envelope.getString("batch_id")
            check(firstBatchId == null || firstBatchId == batchId)
            firstBatchId = batchId
            val newlyPersisted = persistedGps.add(eventId)
            persistedAlive.add(7)
            if (requests == 1) throw IllegalStateException("response_lost_after_server_commit")
            check(!newlyPersisted)
            return HttpResult(200, JSONObject().put("batch_id", batchId)
                .put("persisted_at", utc(now)).put("accepted_event_ids", JSONArray())
                .put("duplicate_event_ids", JSONArray().put(eventId))
                .put("session_mappings", JSONArray())
                .put("diagnostic_ack", JSONObject().put("snapshot_id", UUID.randomUUID().toString())
                    .put("accepted_event_ids", JSONArray())).toString(), null)
        }
    }
    fun bridge() = object : CombinedAliveBridge {
        override fun pending(): String? = if (alivePending) alive else null
        override fun confirm(sent: String, responseBody: String): Boolean {
            if (sent != alive || !JSONObject(responseBody).has("diagnostic_ack")) return false
            alivePending = false
            return true
        }
    }
    check(BatchSync(identity, store, clock, transport, combinedAlive = bridge())
        .once(RecordKind.LOCATION) == SyncOutcome.RETRY)
    check(persistedGps == setOf(eventId) && persistedAlive == setOf(7) && alivePending)
    val delayed = store.read().pending.single()
    check(delayed.id == eventId && delayed.payload == payload && !delayed.quarantined)
    now = delayed.retryAfterMs + 1
    JournalAgentStore.forgetForTest(path)
    val reopened = JournalAgentStore(path, key, minimumFreeBytes = 0)
    check(reopened.read().pending.single().let {
        it.id == eventId && it.payload == payload &&
            CompactEvidence.decode(it.payload).getString("captured_at") == utc(capturedAt)
    })
    check(BatchSync(identity, reopened, clock, transport, combinedAlive = bridge())
        .once(RecordKind.LOCATION) == SyncOutcome.ACKED)
    JournalAgentStore.forgetForTest(path)
    check(JournalAgentStore(path, key, minimumFreeBytes = 0).pendingCount() == 0)
    check(persistedGps.size == 1 && persistedAlive.size == 1 && requests == 2 && !alivePending)

    // A backend without v4 must retain the original evidence; v3 time rules are not equivalent.
    val legacyStore = MemoryAgentStore()
    legacyStore.appendEvidence(PendingRecord(eventId, RecordKind.EVIDENCE, payload,
        capturedAt, wireVersion = 4))
    var legacyRequests = 0
    val legacy = object : BatchTransport {
        override fun post(kind: RecordKind, body: String): HttpResult = error("unsafe_downgrade")
        override fun supportsCompact() = true
        override fun postCompact(body: String): HttpResult {
            legacyRequests++
            return HttpResult(404, "{}", null)
        }
    }
    check(BatchSync(identity, legacyStore, clock, legacy).once(RecordKind.LOCATION) == SyncOutcome.RETRY)
    check(legacyRequests == 1 && legacyStore.read().pending.single().let {
        it.id == eventId && it.payload == payload && !it.quarantined
    })
    println("w6_lost_response=PASS encrypted_reopen_replay_exactly_once; legacy_v4_404=RETAINED")
}

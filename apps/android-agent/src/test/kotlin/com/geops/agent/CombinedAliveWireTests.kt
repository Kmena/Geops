package com.geops.agent

import java.util.UUID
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
}

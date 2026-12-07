package com.geops.agent

import java.nio.file.Files
import java.util.UUID
import javax.crypto.KeyGenerator
import org.json.JSONObject

private fun observed(metersEast: Double, at: Long = 60_000L, accuracy: Double = 5.0): LocationFix =
    LocationFix(0.0, Math.toDegrees(metersEast / 6_371_008.8), accuracy,
        ClockReading(at, at, "77777777-7777-4777-8777-777777777777"))

fun main() {
    val first = observed(0.0, 0L)
    check(MovementFilter.assess(null, first).advanceReference)
    val reference = MovementReference(UUID.randomUUID().toString(), 0.0, 0.0, 0L, 5.0)
    for (distance in listOf(10.0, 25.0, 45.0, 49.0, 50.0)) {
        val result = MovementFilter.assess(reference, observed(distance))
        check(result.state == MovementState.STATIONARY_CONFIRMED && !result.advanceReference)
    }
    val moved = MovementFilter.assess(reference, observed(55.0))
    check(moved.state == MovementState.MOVING && moved.advanceReference)
    val next = MovementReference(UUID.randomUUID().toString(), 0.0,
        observed(55.0).longitude, 60_000L, 5.0)
    check(MovementFilter.assess(next, observed(65.0, 120_000L)).state ==
        MovementState.STATIONARY_CONFIRMED)
    check(MovementFilter.assess(reference, observed(51.0)).state == MovementState.MOVING)
    check(MovementFilter.assess(reference, observed(55.0, accuracy = 100.0)).state ==
        MovementState.MOVEMENT_UNKNOWN)
    check(MovementFilter.distanceMeters(0.0, 0.0, 0.0, 180.0) > 20_000_000.0)
    check(runCatching { MovementFilter.distanceMeters(91.0, 0.0, 0.0, 0.0) }.isFailure)
    check(MovementFilter.assess(reference, observed(55.0, at = -1L)).state ==
        MovementState.MOVEMENT_UNKNOWN)

    val root = Files.createTempDirectory("geops-w3-reference-")
    val key = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    val path = root.resolve("agent-state.bin")
    val store = JournalAgentStore(path, key, minimumFreeBytes = 0)
    val id = UUID.randomUUID().toString()
    val record = PendingRecord(id, RecordKind.LOCATION, "{\"event_id\":\"$id\"}", 0L)
    store.appendLocation(record, reference.copy(eventId = id))
    check(store.readMetadata().movementReference?.eventId == id)
    check(store.readMetadata().lastValidObservationAtMs == 0L)
    store.updateWithAck(setOf(id)) { state -> state.pending.removeIf { it.id == id } }
    val reopened = JournalAgentStore(path, key, minimumFreeBytes = 0)
    check(reopened.pendingCount() == 0)
    check(reopened.readMetadata().movementReference?.eventId == id)
    check(reopened.readMetadata().lastValidObservationAtMs == 0L)
    val evidenceId = UUID.randomUUID().toString()
    val evidencePoint = JSONObject().put("event_id", evidenceId)
        .put("client_session_id", UUID.randomUUID().toString())
        .put("assignment_version", 7).put("captured_at", "2026-12-07T12:01:00Z")
        .put("latitude", 14.61000012).put("longitude", -90.52000034)
        .put("accuracy_m", 8.5).put("boot_id", UUID.randomUUID().toString())
        .put("anchor_elapsed_realtime_ms", 1000).put("elapsed_realtime_ms", 62000)
        .put("capture_anchor_id", UUID.randomUUID().toString())
    val compactBytes = CompactEvidence.encode(evidencePoint)
    check(compactBytes.toByteArray().size < evidencePoint.toString().toByteArray().size)
    reopened.appendEvidence(PendingRecord(evidenceId, RecordKind.EVIDENCE, compactBytes,
        60_000L, wireVersion = 4))
    val recoveredEvidence = JournalAgentStore(path, key, minimumFreeBytes = 0)
    check(recoveredEvidence.read().pending.single().id == evidenceId)
    check(recoveredEvidence.readMetadata().movementReference?.eventId == id)
    check(recoveredEvidence.readMetadata().lastValidObservationAtMs == 60_000L)
    check(CompactEvidence.decode(recoveredEvidence.read().pending.single().payload)
        .getDouble("longitude") == evidencePoint.getDouble("longitude"))
    recoveredEvidence.compact()
    check(JournalAgentStore(path, key, minimumFreeBytes = 0).read().pending.single().id == evidenceId)
    recoveredEvidence.updateWithAck(setOf(evidenceId)) { state ->
        state.pending.removeIf { it.id == evidenceId }
    }
    check(JournalAgentStore(path, key, minimumFreeBytes = 0).pendingCount() == 0)
    val constrained = JournalAgentStore(root.resolve("full-state.bin"), key,
        capacityRecords = 10_000, minimumFreeBytes = 0)
    constrained.appendLocation(record, reference.copy(eventId = id))
    constrained.update { state -> repeat(9_999) { index ->
        state.pending.add(PendingRecord("fixture-$index", RecordKind.HEALTH, "{}", 0L))
    } }
    val rejectedId = UUID.randomUUID().toString()
    check(runCatching { constrained.appendLocation(record.copy(id = rejectedId),
        reference.copy(eventId = rejectedId)) }.exceptionOrNull()?.message == "queue_full")
    check(constrained.readMetadata().movementReference?.eventId == id)
    check(constrained.pendingCount() == 10_000)
    val malformed = JSONObject(StateCodec.encode(reopened.read()))
    malformed.put("movement_reference", JSONObject().put("format", 1))
    check(StateCodec.decode(malformed.toString()).movementReference == null)
    fun count(hoursMoving: Int, hoursTotal: Int): Pair<Int, Int> {
        var anchor: MovementReference? = null
        var accepted = 0
        var trajectory = 0
        for (minute in 0 until hoursTotal * 60) {
            val east = minOf(minute, hoursMoving * 60) * 60.0
            val fix = observed(east, minute * 60_000L)
            val decision = MovementFilter.assess(anchor, fix)
            accepted++
            if (decision.advanceReference) {
                trajectory++
                anchor = MovementReference("fixture-$minute", fix.latitude, fix.longitude,
                    fix.reading.wallMs, fix.accuracyM)
            }
        }
        return accepted to trajectory
    }
    for (moving in listOf(0, 2, 4, 8, 12)) {
        val (baseline, candidate) = count(moving, 24)
        println("SHADOW 24h moving=${moving}h baseline=$baseline trajectory_candidate=$candidate " +
            "commercial_observations=$baseline")
        check(baseline == 1440 && candidate == 1 + moving * 60)
    }
    for (duration in listOf(48, 168)) {
        val (baseline, candidate) = count(0, duration)
        println("SHADOW offline=${duration}h baseline=$baseline trajectory_candidate=$candidate " +
            "commercial_observations=$baseline")
        check(candidate == 1)
    }
    println("PASS W3 geodesy, boundary, quality, accumulated reference, journal and ACK")
}

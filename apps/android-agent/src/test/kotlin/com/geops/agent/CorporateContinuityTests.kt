package com.geops.agent

import java.security.KeyPairGenerator
import java.security.Signature
import java.time.Instant
import java.util.Base64
import org.json.JSONArray
import org.json.JSONObject

private const val DEVICE = "11111111-1111-4111-8111-111111111111"
private const val INSTALLATION = "22222222-2222-4222-8222-222222222222"
private const val TENANT = "33333333-3333-4333-8333-333333333333"
private const val POLICY = "44444444-4444-4444-8444-444444444444"
private const val ANCHOR = "55555555-5555-4555-8555-555555555555"
private const val WINDOW = "66666666-6666-4666-8666-666666666666"
private const val BOOT = "77777777-7777-4777-8777-777777777777"
private const val HOUR = 3_600_000L
private const val DAY = 24 * HOUR
private val epoch = Instant.parse("2026-01-01T00:00:00Z").toEpochMilli()
private fun iso(time: Long) = Instant.ofEpochMilli(time).toString()

private class TestClock(var now: Long = epoch, var elapsed: Long = 1_000L,
                        var boot: String = BOOT) : AgentClock {
    override fun read() = ClockReading(now, elapsed, boot)
    fun advance(delta: Long) { now += delta; elapsed += delta }
}

private class TestFloor : CorporateRevocationFloor {
    var floor = -1L
    var applied: AppliedCorporatePolicy? = null
    override fun highestRevoked(identity: Identity) = floor
    override fun record(identity: Identity, authorizationVersion: Long) {
        floor = maxOf(floor, authorizationVersion)
    }
    override fun highestApplied(identity: Identity) = applied
    override fun recordApplied(identity: Identity, marker: AppliedCorporatePolicy) {
        applied = marker
    }
}

private fun body(active: Boolean = true, corporate: Boolean = true, version: Long = 1,
                 decision: String = "AUTHORIZE", at: Long = epoch): JSONObject {
    val o = JSONObject().put("schema_version", 2).put("capture_anchor_id", ANCHOR)
        .put("device_id", DEVICE).put("installation_id", INSTALLATION)
        .put("assignment_version", 1).put("active", active)
        .put("server_time", iso(at)).put("verified_at", iso(at))
        .put("offline_not_after", iso(at + 12 * HOUR))
        .put("ownership", if (corporate) "CORPORATE_MANAGED" else "PERSONAL_BYOD")
        .put("tracking_mode", if (!active) "OFF" else if (corporate) "CONTINUOUS" else "WORK_WINDOW")
        .put("authorization_version", version)
        .put("window_instances", JSONArray().also { windows ->
            if (active) windows.put(JSONObject().put("scheduled_session_id", WINDOW)
                .put("start_at", iso(at)).put("end_at", iso(at + DAY)))
        })
    if (corporate) o.put("tenant_id", TENANT).put("corporate_decision", decision)
        .put("corporate_continuity", true)
    if (active) o.put("policy_id", POLICY).put("policy_revision", 1)
        .put("assignment_start", iso(epoch)).put("authorization_until", iso(at + DAY))
        .put("tzdb_version", "test")
        .put("policy", JSONObject().put("name", "Test").put("days_iso",
            JSONArray().also { days -> (1..7).forEach(days::put) })
            .put("start_local", "00:00").put("end_local", if (corporate) "00:00" else "23:59")
            .put("time_zone", "UTC").put("capture_interval_s", 60)
            .put("sync_interval_s", 300).put("heartbeat_missing_after_s", 900)
            .put("health_interval_s", 300)
            .put("valid_from", iso(epoch)).put("valid_until", iso(at + DAY))
            .put("exceptions", JSONArray()).also { if (corporate) it.put("mdm_continuous", true) })
    return o
}

fun main() {
    val pair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    val publicKey = Base64.getEncoder().encodeToString(pair.public.encoded)
    val verifier = CorporatePolicyVerifier(publicKey)
    fun signed(o: JSONObject): Snapshot {
        val payload = o.toString().toByteArray(Charsets.UTF_8)
        val signer = Signature.getInstance("SHA256withRSA")
        signer.initSign(pair.private)
        signer.update("GEOPS-CORPORATE-POLICY-V1\n".toByteArray(Charsets.US_ASCII))
        signer.update(payload)
        val envelope = JSONObject(o.toString()).put("corporate_proof", JSONObject()
            .put("algorithm", "RS256")
            .put("payload", Base64.getUrlEncoder().withoutPadding().encodeToString(payload))
            .put("signature", Base64.getUrlEncoder().withoutPadding().encodeToString(signer.sign())))
        return ConfigParser.parse(envelope.toString(), Identity(DEVICE, INSTALLATION))
    }
    val floor = TestFloor()
    val store = MemoryAgentStore()
    val clock = TestClock()
    val engine = PolicyEngine(Identity(DEVICE, INSTALLATION), clock, store, verifier, floor) { "test" }
    val authorized = signed(body())
    check(verifier.verify(authorized))
    engine.acceptFetched(authorized, clock.read(), clock.read())
    fun captureFixture(corporate: Boolean): List<PendingRecord> {
        val fixtureClock = TestClock()
        val fixtureStore = MemoryAgentStore()
        val fixtureEngine = PolicyEngine(Identity(DEVICE, INSTALLATION), fixtureClock,
            fixtureStore, if (corporate) verifier else null,
            if (corporate) TestFloor() else null) { "test" }
        val policy = if (corporate) authorized else ConfigParser.parse(body(corporate = false)
            .toString(), Identity(DEVICE, INSTALLATION))
        fixtureEngine.acceptFetched(policy, fixtureClock.read(), fixtureClock.read())
        val runtime = object : TrackingRuntime {
            var running = false
            override fun startVisibleAndRegister(intervalSeconds: Int): Boolean {
                running = true; return true
            }
            override fun stopAndUnregister() { running = false }
            override fun isRegistered() = running
        }
        val health = object : HealthProbe {
            override fun observe() = HealthObservation(80, false, false, false, true, true)
        }
        val controller = TrackingController(Identity(DEVICE, INSTALLATION), fixtureClock,
            fixtureEngine, fixtureStore, runtime, health, adaptiveCaptureLab = true)
        controller.tick()
        for (east in listOf(0.0, 40.0, 55.0)) {
            if (east > 0) fixtureClock.advance(60_000L)
            val fix = LocationFix(0.0, Math.toDegrees(east / 6_371_008.8), 5.0,
                fixtureClock.read())
            check(controller.onLocationDecision(fix) == DiagnosticReason.NONE)
        }
        return fixtureStore.read().pending.filter {
            it.kind == RecordKind.LOCATION || it.kind == RecordKind.EVIDENCE
        }
    }
    val adaptive = captureFixture(true)
    check(adaptive.map { it.kind } == listOf(RecordKind.LOCATION,
        RecordKind.EVIDENCE, RecordKind.LOCATION))
    check(CompactEvidence.decode(adaptive[1].payload).getString("event_id") == adaptive[1].id)
    check(captureFixture(false).all { it.kind == RecordKind.LOCATION })
    println("PASS W4-R1 Corporate debug capture filter and Personal isolation")
    for (target in listOf(12 * HOUR, 48 * HOUR, 7 * DAY, 30 * DAY, 35 * DAY)) {
        clock.advance(target - (clock.now - epoch))
        check(engine.assess().window != null && engine.autonomousEligible())
        check(engine.nextWindowStartReadOnly()?.let { it > clock.now } == true)
    }
    clock.now -= HOUR
    check(engine.assess().window == null)
    clock.now += HOUR
    clock.boot = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    clock.elapsed = 1_000L
    check(engine.assess().window != null && engine.autonomousEligible())
    check(PolicyEngine(Identity(DEVICE, INSTALLATION), clock, MemoryAgentStore(),
        verifier, TestFloor()) { "test" }.assess().window == null)
    store.updateMetadata { it.uploadAuthBlocked = true }
    check(engine.assess().window != null && engine.autonomousEligible())
    check(runCatching { engine.refresh(object : AuthenticatedConfigTransport {
        override fun fetch(identity: Identity): Snapshot = error("config_http_503")
    }) }.isFailure && engine.assess().window != null)
    val forged = authorized.copy(corporateTenantId = "88888888-8888-4888-8888-888888888888")
    check(!verifier.verify(forged))
    check(runCatching { engine.acceptFetched(forged, clock.read(), clock.read()) }.isFailure)
    check(!verifier.verify(authorized.copy(identity = Identity(
        "99999999-9999-4999-8999-999999999999", INSTALLATION))))
    val revoked = signed(body(active = false, version = 2, decision = "REVOKE", at = clock.now))
    engine.acceptFetched(revoked, clock.read(), clock.read())
    check(floor.floor == 2L && engine.assess().window == null)
    store.updateMetadata { it.snapshot = authorized; it.highestAuthorizationVersion = 1 }
    check(engine.assess().window == null)
    check(runCatching { engine.acceptFetched(authorized, clock.read(), clock.read()) }.isFailure)
    val renewed = signed(body(version = 3, at = clock.now))
    engine.acceptFetched(renewed, clock.read(), clock.read())
    check(engine.assess().window != null)
    val revised = signed(body(version = 3, at = clock.now)
        .put("assignment_version", 2).put("policy_revision", 2))
    engine.acceptFetched(revised, clock.read(), clock.read())
    store.updateMetadata { it.snapshot = renewed; it.highestAssignmentVersion = 1 }
    check(engine.assess().window == null)
    check(runCatching { engine.acceptFetched(renewed, clock.read(), clock.read()) }.isFailure)
    store.updateMetadata { it.snapshot = revised; it.highestAssignmentVersion = 2 }
    check(engine.assess().window != null)
    println("PASS Corporate signed continuity, revocation, nonrevoking rollback and reauthorization")

    val personalClock = TestClock()
    val personal = PolicyEngine(Identity(DEVICE, INSTALLATION), personalClock,
        MemoryAgentStore(), null, null) { "test" }
    personal.acceptFetched(ConfigParser.parse(body(corporate = false).toString(),
        Identity(DEVICE, INSTALLATION)), personalClock.read(), personalClock.read())
    personalClock.advance(12 * HOUR)
    check(personal.assess().reason == DiagnosticReason.OFFLINE_EXPIRED)
    println("PASS Personal 12-hour offline boundary")
}

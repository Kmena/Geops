package com.geops.agent

import java.nio.file.Files
import javax.crypto.KeyGenerator

fun main() {
    val identity = Identity("11111111-1111-4111-8111-111111111111",
        "22222222-2222-4222-8222-222222222222")
    val key = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    val root = Files.createTempDirectory("geops-storage-pause-")
    val stateFile = root.resolve("state.bin")
    val pauseFile = root.resolve("state.bin.storage-pause")
    val store = JournalAgentStore(stateFile, key)
    val guard = StoragePauseJournal(pauseFile, key, identity)
    check(Files.size(pauseFile) == 8192L)
    val record = PendingRecord("33333333-3333-4333-8333-333333333333",
        RecordKind.LOCATION, "{\"event_id\":\"synthetic\"}", 1000L)
    store.appendLocation(record)
    val incident = guard.pause("queue_full", store.pendingCount(), 2000L)
    check(incident.state == "OPEN")
    check(guard.pause("queue_bytes_full", store.pendingCount(), 3000L).id == incident.id)
    check(!guard.tryResume(store, 4000L))
    JournalAgentStore.forgetForTest(stateFile)
    val reopened = JournalAgentStore(stateFile, key)
    val recovered = StoragePauseJournal(pauseFile, key, identity)
    check(recovered.read()?.id == incident.id && reopened.pendingCount() == 1)
    reopened.updateWithAck(setOf(record.id)) { it.pending.clear() }
    check(recovered.tryResume(reopened, 5000L))
    check(recovered.read()?.state == "RESOLVED" && reopened.pendingCount() == 0)
    check(runCatching {
        StoragePauseJournal(pauseFile, key, identity.copy(installationId = "other"))
    }.isFailure)
    val fullPath = root.resolve("full.bin")
    val full = JournalAgentStore(fullPath, key, capacityBytes = 32L * 1024 * 1024,
        capacityRecords = 10_000)
    for (start in 0 until 10_000 step 1_000) full.update { state ->
        for (i in start until start + 1_000)
            state.pending.add(PendingRecord("full-$i", RecordKind.LOCATION,
                "{\"event_id\":\"full-$i\"}", i.toLong()))
    }
    check(full.pendingCount() == 10_000)
    check(runCatching { full.appendLocation(record) }.exceptionOrNull()?.message == "queue_full")
    val fullGuard = StoragePauseJournal(root.resolve("full.storage-pause"), key, identity)
    fullGuard.pause("queue_full", full.pendingCount(), 10_000L)
    check(!fullGuard.tryResume(full, 11_000L))
    val acked = (0..3_000).map { "full-$it" }.toSet()
    full.updateWithAck(acked) { state -> state.pending.removeAll { it.id in acked } }
    check(fullGuard.tryResume(full, 12_000L))
    JournalAgentStore.forgetForTest(fullPath)
    check(JournalAgentStore(fullPath, key, capacityBytes = 32L * 1024 * 1024,
        capacityRecords = 10_000).read().pending.map { it.id } ==
        (3_001 until 10_000).map { "full-$it" })
    println("PASS durable storage pause, ACK recovery and identity binding")
}

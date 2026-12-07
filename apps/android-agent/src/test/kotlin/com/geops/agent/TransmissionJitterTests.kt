package com.geops.agent

import java.util.UUID

fun main() {
    val installation = UUID.randomUUID().toString()
    val identity = Identity(UUID.randomUUID().toString(), installation)
    val phase = TransmissionJitter.delayMs(identity)
    check(phase in 0..60_000)
    check(phase == TransmissionJitter.delayMs(identity))
    val samples = (0 until 10_000).map {
        TransmissionJitter.delayMs(Identity(UUID.nameUUIDFromBytes("device-$it".toByteArray()).toString(),
            installation))
    }
    check(samples.min() < 1_000 && samples.max() > 59_000)
    val buckets = IntArray(12)
    samples.forEach { buckets[(it / 5_001).toInt().coerceAtMost(11)]++ }
    check(buckets.all { it in 650..1_050 }) { "jitter distribution is too concentrated" }
    val retry = TransmissionJitter.retryDelayMs(identity, UUID.randomUUID().toString(), 3)
    check(retry in 8_000..9_600)
    println("transmission_jitter=PASS samples=${samples.size} min=${samples.min()} max=${samples.max()} buckets=${buckets.joinToString()}")
}

package com.geops.agent

import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** Durable trajectory anchor; it is metadata, independent of pending upload/ACK. */
data class MovementReference(
    val eventId: String, val latitude: Double, val longitude: Double,
    val capturedAtMs: Long, val accuracyM: Double, val formatVersion: Int = 1
)

enum class MovementState { MOVING, STATIONARY_CONFIRMED, MOVEMENT_UNKNOWN }

data class MovementAssessment(val state: MovementState, val distanceM: Double?,
                              val advanceReference: Boolean)

/** A conservative, policy independent classifier. It never grants capture authorization. */
object MovementFilter {
    const val DEFAULT_THRESHOLD_M = 50.0
    // Existing server visit evaluation excludes fixes with >=100 m accuracy.
    const val MAX_QUALIFIED_ACCURACY_M = 100.0

    fun assess(reference: MovementReference?, fix: LocationFix,
               thresholdM: Double = DEFAULT_THRESHOLD_M,
               capturedAtMs: Long = fix.reading.wallMs): MovementAssessment {
        require(thresholdM.isFinite() && thresholdM > 0.0) { "movement_threshold_invalid" }
        if (!valid(fix) || fix.accuracyM >= MAX_QUALIFIED_ACCURACY_M)
            return MovementAssessment(MovementState.MOVEMENT_UNKNOWN, null, false)
        if (reference == null) return MovementAssessment(MovementState.MOVEMENT_UNKNOWN, null, true)
        if (!reference.latitude.isFinite() || !reference.longitude.isFinite() ||
            reference.latitude !in -90.0..90.0 || reference.longitude !in -180.0..180.0 ||
            reference.accuracyM <= 0.0 || reference.accuracyM >= MAX_QUALIFIED_ACCURACY_M ||
            reference.formatVersion != 1)
            return MovementAssessment(MovementState.MOVEMENT_UNKNOWN, null, true)
        if (capturedAtMs < reference.capturedAtMs)
            return MovementAssessment(MovementState.MOVEMENT_UNKNOWN, null, false)
        val distance = distanceMeters(reference.latitude, reference.longitude,
            fix.latitude, fix.longitude)
        // Sub-micrometre rounding tolerance keeps a constructed exact boundary at 50 m.
        return if (distance > thresholdM + 1e-7)
            MovementAssessment(MovementState.MOVING, distance, true)
        else MovementAssessment(MovementState.STATIONARY_CONFIRMED, distance, false)
    }

    fun distanceMeters(latA: Double, lonA: Double, latB: Double, lonB: Double): Double {
        require(listOf(latA, latB, lonA, lonB).all { it.isFinite() } &&
            latA in -90.0..90.0 && latB in -90.0..90.0 &&
            lonA in -180.0..180.0 && lonB in -180.0..180.0) { "coordinates_invalid" }
        val dLat = Math.toRadians(latB - latA)
        val dLon = Math.toRadians(lonB - lonA)
        val a = sin(dLat / 2).pow(2) + cos(Math.toRadians(latA)) *
            cos(Math.toRadians(latB)) * sin(dLon / 2).pow(2)
        return 2 * 6_371_008.8 * asin(sqrt(min(1.0, a)))
    }

    private fun valid(fix: LocationFix): Boolean = fix.latitude.isFinite() &&
        fix.longitude.isFinite() && fix.accuracyM.isFinite() &&
        fix.latitude in -90.0..90.0 && fix.longitude in -180.0..180.0 && fix.accuracyM > 0.0
}

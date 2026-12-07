package com.geops.agent

import org.json.JSONArray
import org.json.JSONObject

/** Fixed-order local representation of an observed fix. Never rounds coordinates or timestamps. */
object CompactEvidence {
    fun encode(position: JSONObject): String = JSONArray()
        .put(position.getString("event_id"))
        .put(position.getString("client_session_id"))
        .put(position.getLong("assignment_version"))
        .put(position.getString("captured_at"))
        .put(position.getDouble("latitude"))
        .put(position.getDouble("longitude"))
        .put(position.getDouble("accuracy_m"))
        .put(position.getString("boot_id"))
        .put(position.getLong("anchor_elapsed_realtime_ms"))
        .put(position.getLong("elapsed_realtime_ms"))
        .put(position.getString("capture_anchor_id"))
        .toString()

    fun decode(encoded: String): JSONObject {
        val a = JSONArray(encoded)
        require(a.length() == 11) { "evidence_shape" }
        return JSONObject().put("event_id", a.getString(0))
            .put("client_session_id", a.getString(1))
            .put("assignment_version", a.getLong(2))
            .put("captured_at", a.getString(3))
            .put("latitude", a.getDouble(4)).put("longitude", a.getDouble(5))
            .put("accuracy_m", a.getDouble(6)).put("boot_id", a.getString(7))
            .put("anchor_elapsed_realtime_ms", a.getLong(8))
            .put("elapsed_realtime_ms", a.getLong(9))
            .put("capture_anchor_id", a.getString(10))
    }
}

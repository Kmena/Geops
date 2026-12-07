package com.geops.mobile

import android.content.Context
import com.geops.agent.CombinedAliveBridge

/** Binds v4 optional diagnostics to the existing encrypted outbox and receipt. */
internal class AndroidCombinedAlive(private val context: Context) : CombinedAliveBridge {
    var attempted = false
        private set
    override fun pending(): String? = if (AppVariant.corporate)
        DiagnosticOutbox.pendingForCombined(context) else null
    override fun sent() { attempted = true }
    override fun confirm(sent: String, responseBody: String): Boolean =
        DiagnosticOutbox.acknowledgeCombined(context, sent, responseBody)
}

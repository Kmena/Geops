package com.geops.mobile

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.Manifest
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import com.geops.agent.AndroidAgentClock
import com.geops.agent.AndroidHealthProbe
import com.geops.agent.AndroidKeys
import com.geops.agent.BatchSync
import com.geops.agent.JournalAgentStore
import com.geops.agent.AgentState
import com.geops.agent.AgentStateFiles
import com.geops.agent.LocationDecision
import com.geops.agent.EncryptedDiagnosticJournal
import com.geops.agent.DiagnosticFiles
import com.geops.agent.DiagnosticKind
import com.geops.agent.DiagnosticReason
import com.geops.agent.DiagnosticEvent
import com.geops.agent.GeopsLocationService
import com.geops.agent.HttpsEnrollmentTransport
import com.geops.agent.Identity
import com.geops.agent.LocationFix
import com.geops.agent.PendingUpload
import com.geops.agent.PopBatchTransport
import com.geops.agent.RecordKind
import com.geops.agent.PopConfigTransport
import com.geops.agent.PopHttpClient
import com.geops.agent.PolicyEngine
import com.geops.agent.RefreshingSessionProvider
import com.geops.agent.SYNTHETIC_STAGING_BASE_URL
import com.geops.agent.TrackingController
import com.geops.agent.TrackingIntent
import com.geops.agent.TrackingIntentRules
import com.geops.agent.TransmissionJitter
import com.geops.agent.UploadStatus
import com.geops.agent.AgentStore
import com.geops.agent.hasUploadWork
import com.geops.agent.summarizeDiagnostics
import com.geops.agent.LocalDiagnosticRules
import com.geops.agent.recordSafely
import java.nio.file.Files
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.net.ConnectException
import java.net.NoRouteToHostException
import org.json.JSONObject
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ExecutorService
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

internal data class LocalRuntimeEvidence(
    val serviceState: String,
    val lastServiceEvent: String?,
    val lastServiceStart: String?,
    val lastServiceInterruption: String?,
    val recentErrors: List<String>,
    val lastCaptureError: String?,
    val lastTransmissionError: String?,
    val lastCaptureAtMs: Long?,
    val lastSyncAttemptAtMs: Long?,
    val lastCallbackAtMs: Long?,
    val lastAckAtMs: Long?,
    val pendingLocations: Int,
    val transmissionState: String,
    val captureIntervalS: Int?,
    val syncIntervalS: Int?,
    val trackingMode: String?,
    val policyRevision: Int?,
    val uploadAuthBlocked: Boolean,
    val lastWake: String?,
    val retainedStarts: Int,
    val sessionRejection: String?,
    val lastValidObservationAtMs: Long? = null,
    val lastTrajectoryAtMs: Long? = null,
    val lastTrajectoryAccuracyM: Double? = null,
    val movementState: String? = null,
    val oldestPendingAtMs: Long? = null,
    val validObservationsRecent: Int? = null,
    val pendingEvidence: Int = 0,
    val providerRecoveryState: String? = null
)

internal object TransmissionContinuityRules {
    fun stalled(oldestPendingMs: Long?, nowMs: Long, syncIntervalS: Int): Boolean =
        oldestPendingMs != null && nowMs - oldestPendingMs > maxOf(600_000L, syncIntervalS * 2_000L)

    fun recovered(stalledAtMs: Long, lastAckMs: Long, oldestPendingMs: Long?,
                  nowMs: Long, syncIntervalS: Int): Boolean =
        stalledAtMs > 0L && lastAckMs >= stalledAtMs &&
            !stalled(oldestPendingMs, nowMs, syncIntervalS)

    fun shouldDrain(nowMs: Long, lastDrainAtMs: Long, syncIntervalS: Int,
                    networkRecovered: Boolean, jitterMs: Long = 0L): Boolean =
        nowMs - lastDrainAtMs >= if (networkRecovered) 30_000L else syncIntervalS * 1_000L + jitterMs
}

/** Foreground tracking run, bounded by the locally authorized assignment. */
object AgentRuntime {
    const val SIGNING_ALIAS = "geops-test-identity-v1"
    internal const val STATE_ALIAS = "geops-test-state-v1"
    private var scheduler: ScheduledExecutorService? = null
    private var captureExecutor: ExecutorService? = null
    private var uploadExecutor: ExecutorService? = null
    private var uploadNetwork: ConnectivityManager? = null
    private var uploadNetworkCallback: ConnectivityManager.NetworkCallback? = null
    private var service: GeopsLocationService? = null
    @Volatile private var lastConfigIssue: String? = null
    @Volatile private var lastRuntimeIssue: String? = null
    @Volatile private var lastGpsCallbackMs: Long = -1
    @Volatile private var lastValidGpsObservationMs: Long = -1
    @Volatile private var lastGpsDecision: LocationDecision? = null
    @Volatile private var providerRecoveryState = "NORMAL"

    @Synchronized fun isRunning(): Boolean = starting || scheduler != null
    @Synchronized fun isGpsActive(): Boolean = scheduler != null && service?.isGpsRegistered() == true
    /** Reassess the signed window on a provider change without opening an Activity. */
    fun requestGpsRecovery(context: Context) {
        if (!AppVariant.corporate) return
        val worker = synchronized(this) { captureExecutor.takeIf { scheduler != null } }
        if (worker == null) {
            WindowWakeScheduler.reconcile(context)
            return
        }
        runCatching { worker.execute {
            synchronized(this) {
                if (scheduler == null) return@execute
                try {
                    if (service?.isGpsRegistered() == true) activeController?.recoverListener()
                    else activeController?.tick()
                }
                catch (_: Exception) { lastRuntimeIssue = "No se pudo recuperar el listener GPS; se reintentará." }
            }
            WindowWakeScheduler.onRecoveryResult(context, isGpsActive(),
                DiagnosticReason.RECOVERY_FAILED)
        } }
    }
    @Synchronized fun isWithinAuthorizedWindow(context: Context): Boolean =
        !AppVariant.corporate && activePolicy?.assessReadOnly()?.window != null
    private var activeStore: AgentStore? = null
    private var activePolicy: PolicyEngine? = null
    private var activeController: TrackingController? = null
    private var starting = false
    private var stopGeneration = 0L

    fun start(locationService: GeopsLocationService): String = startInternal(locationService, recovery = false)

    /** Invoked for system redelivery or an explicitly eligible autonomous start. */
    fun recover(locationService: GeopsLocationService) {
        try {
            startInternal(locationService, recovery = true)
            WindowWakeScheduler.onRecoveryResult(locationService,
                isRunning() && locationService.isGpsRegistered(),
                DiagnosticReason.RECOVERY_FAILED)
        }
        catch (failure: Exception) {
            if (failure.message == "already_running") return
            locationService.stopSelf()
            synchronized(this) { if (service === locationService) stop(preserveRecoveryIntent = true) }
            WindowWakeScheduler.onRecoveryResult(locationService, false, when (failure.message) {
                "recovery_not_authorized" -> DiagnosticReason.RECOVERY_NOT_AUTHORIZED
                "config_http_401", "config_http_403" -> DiagnosticReason.AUTH_REJECTED
                else -> DiagnosticReason.RECOVERY_FAILED
            })
        }
    }

    private fun startInternal(locationService: GeopsLocationService, recovery: Boolean): String {
        val runGeneration: Long
        synchronized(this) {
            if (scheduler != null && service === locationService)
                return "El seguimiento ya está iniciado. Consulta las sesiones y ubicaciones en GEOPS Web."
            require(!starting && scheduler == null) { "already_running" }
            starting = true
            service = locationService
            runGeneration = stopGeneration
        }
        try {
            val context = locationService.applicationContext
            val preferences = context.getSharedPreferences("geops_agent_identity", Context.MODE_PRIVATE)
            AppVariant.requireEnrollment(context)
            val deviceId = preferences.getString("device_id", null) ?: error("device_missing")
            val keyId = preferences.getString("key_id", null) ?: error("key_missing")
            val installationId = preferences.getString("installation_id", null) ?: error("installation_missing")
            val identity = Identity(deviceId, installationId)
            val boot = bootId(context)
            val clock = AndroidAgentClock(context) { boot }
            val stateRoot = context.filesDir.toPath()
            val legacyStateFile = stateRoot.resolve("agent-state.bin")
            val scopedStateFile = AgentStateFiles.scoped(stateRoot, identity)
            val stateKey = try { AndroidKeys.existingStateKey(STATE_ALIAS) } catch (missing: IllegalStateException) {
                if (Files.exists(legacyStateFile) || Files.exists(scopedStateFile) ||
                    JournalAgentStore.exists(legacyStateFile) || JournalAgentStore.exists(scopedStateFile)) throw missing
                AndroidKeys.createStateKey(STATE_ALIAS)
            }
            val stateFile = AgentStateFiles.resolve(stateRoot, identity, stateKey)
            val store = JournalAgentStore(stateFile, stateKey)
            val storagePause = com.geops.agent.StoragePauseJournal(
                stateFile.resolveSibling("${stateFile.fileName}.storage-pause"), stateKey, identity)
            store.storageCapacity().exhaustionReason()?.let { reason ->
                storagePause.pause(reason, store.pendingCount(), clock.read().wallMs)
            }
            synchronized(this) { activeStore = store }
            val diagnostics = EncryptedDiagnosticJournal(DiagnosticFiles.scoped(context.noBackupFilesDir.toPath(), identity), stateKey)
            locationService.attachDiagnostics(diagnostics)
            val signer = AndroidKeys.existingEnrollmentSigner(SIGNING_ALIAS)
            val sessionProvider = RefreshingSessionProvider(deviceId, keyId, signer,
                com.geops.agent.HttpsEnrollmentTransport(SYNTHETIC_STAGING_BASE_URL))
            val http = PopHttpClient(SYNTHETIC_STAGING_BASE_URL, sessionProvider,
                AndroidKeys.existingSigningKey(SIGNING_ALIAS, keyId), clock)
            val policy = PolicyEngine(identity, clock, store, AppVariant.corporatePolicyVerifier,
                AppVariant.corporateRevocationFloor) {
                android.icu.util.TimeZone.getTZDataVersion() }
            synchronized(this) { activePolicy = policy }
            store.read().snapshot?.let(AppVariant::requireSnapshot)
            lastGpsCallbackMs = -1
            lastValidGpsObservationMs = -1
            lastGpsDecision = null
            providerRecoveryState = "NORMAL"
            val priorIntent = store.read().trackingIntent
            if (recovery) {
                val v1Recovery = priorIntent != null && policy.mayRecover(priorIntent) &&
                    !userRequestedExit(context, priorIntent.requestedAtMs)
                require(v1Recovery || policy.autonomousEligible()) { "recovery_not_authorized" }
            }
            // Process death is not evidence of an observed STOPPED event.
            if (storagePause.read()?.state !in setOf("OPEN", "RECOVERING"))
                store.update { if (it.session != null) it.session?.state = "UNKNOWN_END" }
            lateinit var controller: TrackingController
            val uploadAfterCapture = AtomicReference<(() -> Unit)?>(null)
            val providerWatchdog = ProviderWatchdog(SystemClock.elapsedRealtime())
            val capture = Executors.newSingleThreadExecutor()
            synchronized(this) { captureExecutor = capture }
            val runtime = locationService.runtime { fix: Location, listenerToken: Long ->
                val received = clock.read()
                val reading = received.copy(wallMs = fix.time,
                    elapsedMs = fix.elapsedRealtimeNanos / 1_000_000L)
                try {
                    if (!capture.isShutdown) capture.execute {
                        try {
                            synchronized(this) {
                                if (stopGeneration != runGeneration ||
                                    !locationService.isCurrentListener(listenerToken)) return@execute
                                lastGpsCallbackMs = received.wallMs
                                lastGpsDecision = controller.onLocationResult(LocationFix(fix.latitude, fix.longitude,
                                    fix.accuracy.toDouble(), reading, received.wallMs))
                                if (lastGpsDecision == LocationDecision.SAVED ||
                                    lastGpsDecision == LocationDecision.WAITING_INTERVAL)
                                    lastValidGpsObservationMs = received.wallMs
                                val valid = lastGpsDecision == LocationDecision.SAVED ||
                                    lastGpsDecision == LocationDecision.WAITING_INTERVAL
                                val recovered = providerWatchdog.callback(SystemClock.elapsedRealtime(), valid,
                                    lastGpsDecision == LocationDecision.SAVED)
                                if (valid) providerRecoveryState = "NORMAL"
                                if (recovered) {
                                    diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_RECOVERED,
                                        received.wallMs))
                                    val network = context.getSystemService(ConnectivityManager::class.java)
                                    val reachable = network.getNetworkCapabilities(network.activeNetwork)
                                        ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
                                    if (reachable) {
                                        runCatching { SyncJobs.enqueuePending(context, 0L) }
                                        runCatching { uploadAfterCapture.get()?.invoke() }
                                    }
                                }
                            }
                        } catch (_: Exception) {
                            try { controller.stop("BUFFER_UNAVAILABLE") } catch (_: Exception) { }
                            locationService.stopSelf()
                            stop()
                        }
                    }
                } catch (_: RejectedExecutionException) { /* Service is stopping. */ }
            }
            controller = TrackingController(identity, clock, policy, store, runtime,
                AndroidHealthProbe(context), diagnostics, storagePause,
                adaptiveCaptureLab = BuildConfig.DEBUG && AppVariant.corporate) {
                val queued = store.read()
                if (!queued.uploadAuthBlocked) {
                    try { SyncJobs.enqueuePending(context,
                        (queued.snapshot?.policy?.syncIntervalS ?: 600) * 1000L +
                            TransmissionJitter.delayMs(identity)) }
                    finally { if (AppVariant.corporate)
                        runCatching { uploadAfterCapture.get()?.invoke() } }
                }
            }
            synchronized(this) { activeController = controller }
            val config = AppVariant.checked(PopConfigTransport(http))
            try { controller.refreshConfig(config); lastConfigIssue = null }
            catch (failure: Exception) {
                if (!(transientConfigFailure(failure) || policy.autonomousEligible()) ||
                    !(recovery || policy.autonomousEligible())) throw failure
                lastConfigIssue = if (AppVariant.corporate && policy.autonomousEligible())
                    "No se pudo consultar la política; continúa la última autorización Corporate verificada."
                else "Sin conexión; se usa la última política válida dentro de su vigencia."
            }
            // A fresh authenticated config is required to clear a prior upload-auth rejection.
            if (store.read().uploadAuthBlocked) {
                if (!recovery && lastConfigIssue == null) store.update { it.uploadAuthBlocked = false }
            }
            synchronized(this) {
                require(runGeneration == stopGeneration) { "tracking_stopped" }
                controller.tick()
                if (runtime.isRegistered()) providerWatchdog.requested(SystemClock.elapsedRealtime())
                if (!runtime.isRegistered() && !policy.autonomousEligible()) {
                    lastRuntimeIssue = "El GPS no inició: comprueba el horario, el permiso y el GPS del teléfono."
                    locationService.stopSelf()
                    return "Sin ventana autorizada o inicio GPS bloqueado; se conservó el diagnóstico."
                }
                lastRuntimeIssue = null
                if (runtime.isRegistered()) persistIntent(store, policy, identity, clock.read().bootId,
                    priorIntent?.requestedAtMs.takeIf { recovery } ?: clock.read().wallMs)
            }
            if (AppVariant.corporate || store.read().hasUploadWork(identity)) SyncJobs.enqueuePending(context,
                (store.read().snapshot?.policy?.syncIntervalS ?: 600) * 1000L +
                    TransmissionJitter.delayMs(identity))
            // JobScheduler may defer network jobs throughout Doze. While the existing
            // location foreground service is running, try the same ACK-validated drain
            // on its own worker; capture and policy refresh must never wait for HTTP.
            val uploadWorker = if (AppVariant.corporate) Executors.newSingleThreadExecutor() else null
            synchronized(this) { uploadExecutor = uploadWorker }
            val uploadSubmitted = AtomicBoolean(false)
            val lastOfflineRecordAt = AtomicLong(0L)
            val lastForegroundDrainAt = AtomicLong(0L)
            val lastUnvalidatedProbeAt = AtomicLong(0L)
            val priorUploadEvents = runCatching { diagnostics.recent() }.getOrDefault(emptyList())
            val priorStall = priorUploadEvents.lastOrNull { it.kind == DiagnosticKind.SYNC_STALLED }?.atMs ?: 0L
            val priorResume = priorUploadEvents.lastOrNull { it.kind == DiagnosticKind.SYNC_RESUMED }?.atMs ?: 0L
            val stalledAt = AtomicLong(if (priorStall > priorResume) priorStall else 0L)
            val networkManager = if (AppVariant.corporate)
                context.getSystemService(ConnectivityManager::class.java) else null
            fun observeTransmission() {
                if (!AppVariant.corporate || networkManager == null) return
                runCatching {
                    val state = store.read()
                    val pending = state.pending.filter { it.kind == RecordKind.LOCATION && !it.quarantined }
                    val oldest = pending.minOfOrNull { it.createdAtMs }
                    val now = System.currentTimeMillis()
                    val intervalS = state.snapshot?.policy?.syncIntervalS ?: 600
                    if (TransmissionContinuityRules.stalled(oldest, now, intervalS)) {
                        val stalledOldest = oldest ?: return@runCatching
                        if (stalledAt.compareAndSet(0L, now)) {
                            val online = networkManager.getNetworkCapabilities(networkManager.activeNetwork)
                                ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
                            val recent = diagnostics.recent()
                            val lastAttempt = recent.lastOrNull { it.kind == DiagnosticKind.SYNC_ATTEMPT }
                            val lastFailure = recent.lastOrNull { it.kind in setOf(
                                DiagnosticKind.SYNC_RETRY, DiagnosticKind.SYNC_AUTH_REQUIRED) }
                            val reason = when {
                                !online -> DiagnosticReason.NETWORK
                                lastAttempt == null || lastAttempt.atMs < stalledOldest -> DiagnosticReason.SCHEDULING_FAILED
                                lastFailure != null && lastFailure.atMs >= lastAttempt.atMs -> lastFailure.reason
                                else -> DiagnosticReason.BACKOFF
                            }
                            diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.SYNC_STALLED,
                                now, reason, recordKind = RecordKind.LOCATION, count = pending.size))
                        }
                    } else if (TransmissionContinuityRules.recovered(stalledAt.get(),
                            state.lastLocationAckedMs, oldest, now, intervalS)) {
                        stalledAt.set(0L)
                        diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.SYNC_RESUMED,
                            now, recordKind = RecordKind.LOCATION, count = pending.size))
                    }
                }
            }
            fun requestForegroundUpload(afterNetworkRecovery: Boolean = false) {
                try {
                if (uploadWorker == null || networkManager == null ||
                    synchronized(this) { runGeneration != stopGeneration } ||
                    !store.read().hasUploadWork(identity) || store.read().uploadAuthBlocked) return
                val capabilities = networkManager.getNetworkCapabilities(networkManager.activeNetwork)
                val connected = capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
                val unvalidatedInternet = !connected &&
                    capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
                if (!connected && !unvalidatedInternet) {
                    val now = System.currentTimeMillis()
                    val interval = (store.read().snapshot?.policy?.syncIntervalS ?: 600) * 1000L
                    val prior = lastOfflineRecordAt.get()
                    if (now - prior >= interval && lastOfflineRecordAt.compareAndSet(prior, now))
                        diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.SYNC_PENDING, now,
                            DiagnosticReason.NETWORK, recordKind = RecordKind.LOCATION))
                    return
                }
                if (unvalidatedInternet) {
                    val now = System.currentTimeMillis()
                    val previous = lastUnvalidatedProbeAt.get()
                    if (now - previous < 600_000L) return
                }
                if (!uploadSubmitted.compareAndSet(false, true)) return
                try {
                    uploadWorker.execute {
                        var claimed = false
                        try {
                            claimed = UploadDrainGate.tryAcquire()
                            if (!claimed || synchronized(this) { runGeneration != stopGeneration }) return@execute
                            val now = System.currentTimeMillis()
                            val intervalS = store.read().snapshot?.policy?.syncIntervalS ?: 600
                            if (!TransmissionContinuityRules.shouldDrain(now,
                                    lastForegroundDrainAt.get(), intervalS,
                                    afterNetworkRecovery || unvalidatedInternet,
                                    TransmissionJitter.delayMs(identity))) return@execute
                            // INTERNET is only a hint. A verified policy response proves that
                            // this unvalidated network reaches our authenticated endpoint.
                            if (unvalidatedInternet) {
                                val previous = lastUnvalidatedProbeAt.get()
                                if (now - previous < 600_000L ||
                                    !lastUnvalidatedProbeAt.compareAndSet(previous, now)) return@execute
                                try { controller.refreshConfig(config) }
                                catch (_: Exception) { return@execute }
                            }
                            lastForegroundDrainAt.set(now)
                            val uploadClock = AndroidAgentClock(context) { boot }
                            val uploadSession = RefreshingSessionProvider(deviceId, keyId, signer,
                                HttpsEnrollmentTransport(SYNTHETIC_STAGING_BASE_URL))
                            val uploadHttp = PopHttpClient(SYNTHETIC_STAGING_BASE_URL, uploadSession,
                                AndroidKeys.existingSigningKey(SIGNING_ALIAS, keyId), uploadClock)
                            val sync = BatchSync(identity, store, uploadClock,
                                PopBatchTransport(uploadHttp, healthContractApproved = true), diagnostics,
                                DiagnosticReason.FOREGROUND_SERVICE,
                                if (AppVariant.corporate) AndroidCombinedAlive(context) else null)
                            when (PendingUpload(identity, store, uploadClock, sync).run(12, {
                                Thread.currentThread().isInterrupted ||
                                    synchronized(this) { runGeneration != stopGeneration }
                            }, expedite = afterNetworkRecovery || unvalidatedInternet).status) {
                                UploadStatus.AUTH_REQUIRED -> {
                                    if (!AppVariant.corporate) SyncJobs.cancelUploads(context)
                                    onUploadAuthorizationRejected(context)
                                }
                                UploadStatus.IDENTITY_MISMATCH -> SyncJobs.cancelUploads(context)
                                UploadStatus.EMPTY, UploadStatus.PENDING -> Unit
                            }
                        } catch (_: Exception) {
                            diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.SYNC_RETRY,
                                System.currentTimeMillis(), DiagnosticReason.UNKNOWN,
                                recordKind = RecordKind.LOCATION))
                        } finally {
                            if (claimed) UploadDrainGate.release()
                            uploadSubmitted.set(false)
                        }
                    }
                } catch (_: RejectedExecutionException) { uploadSubmitted.set(false) }
                } catch (_: Exception) {
                    // Upload setup must not interrupt the GPS capture timer.
                    diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.SYNC_RETRY,
                        System.currentTimeMillis(), DiagnosticReason.UNKNOWN,
                        recordKind = RecordKind.LOCATION))
                }
            }
            uploadAfterCapture.set { requestForegroundUpload() }
            val timer = Executors.newSingleThreadScheduledExecutor()
            synchronized(this) { scheduler = timer }
            var lastConfigAt = System.currentTimeMillis()
            timer.scheduleAtFixedRate({
                try {
                    if (synchronized(this) { runGeneration != stopGeneration }) return@scheduleAtFixedRate
                    if (System.currentTimeMillis() - lastConfigAt >= 600_000L) {
                        try {
                            controller.refreshConfig(config)
                            lastConfigAt = System.currentTimeMillis()
                            lastConfigIssue = null
                            if (store.readMetadata().uploadAuthBlocked) {
                                store.updateMetadata { it.uploadAuthBlocked = false }
                                SyncJobs.enqueuePending(context,
                                    (store.readMetadata().snapshot?.policy?.syncIntervalS ?: 600) * 1000L)
                            }
                            WindowWakeScheduler.reconcile(context, includeCurrentWindow = false)
                        }
                        catch (failure: Exception) {
                            lastConfigIssue = if (failure.message == "config_http_401" || failure.message == "config_http_403")
                                "El servidor rechazó la consulta de política; la sesión API requiere revisión."
                            else "No se pudo actualizar la política; se usa la última copia válida mientras siga autorizada."
                            if (!transientConfigFailure(failure) && !policy.autonomousEligible()) {
                                WindowWakeScheduler.blockForAuthorization(context)
                                controller.stop("AUTH_REVOKED")
                                locationService.stopSelf()
                                stop()
                                return@scheduleAtFixedRate
                            }
                        }
                    }
                    synchronized(this) {
                        if (runGeneration != stopGeneration) return@scheduleAtFixedRate
                        controller.tick()
                        if (runtime.isRegistered()) persistIntent(store, policy, identity,
                            clock.read().bootId, store.read().trackingIntent?.requestedAtMs ?: clock.read().wallMs)
                    }
                    if (AppVariant.corporate) observeTransmission()
                    if (AppVariant.corporate) requestForegroundUpload()
                    val nowMs = System.currentTimeMillis()
                    val elapsed = SystemClock.elapsedRealtime()
                    val provider = locationService.providerName()
                    val authorized = policy.assessReadOnly().window != null &&
                        store.readMetadata().session?.state == "RUNNING"
                    val permissionGranted = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) ==
                        PackageManager.PERMISSION_GRANTED
                    val storageSafe = storagePause.read()?.state !in setOf("OPEN", "RECOVERING")
                    if (AppVariant.corporate && runtime.isRegistered()) {
                        val decision = providerWatchdog.evaluate(elapsed, provider,
                            authorized && permissionGranted, storageSafe)
                        if (decision.warning) {
                            providerRecoveryState = "WARNING"
                            diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_CAPTURE_WARNING, nowMs))
                            if (providerWatchdog.lastCallbackElapsedMs() < 0)
                                diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_CALLBACK_MISSING, nowMs))
                        }
                        if (decision.critical) {
                            providerRecoveryState = "CRITICAL"
                            diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_CAPTURE_CRITICAL, nowMs))
                        }
                        if (!permissionGranted && decision.gapMs >= 180_000L &&
                            providerRecoveryState != "BLOCKED_PERMISSION") {
                            providerRecoveryState = "BLOCKED_PERMISSION"
                            diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_PROVIDER_RECOVERY_FAILED,
                                nowMs, DiagnosticReason.FINE_LOCATION_MISSING))
                        } else if (!authorized && decision.gapMs >= 180_000L &&
                            providerRecoveryState != "BLOCKED_POLICY") {
                            providerRecoveryState = "BLOCKED_POLICY"
                            diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_CAPTURE_BLOCKED_BY_POLICY, nowMs))
                        } else if (!storageSafe && decision.gapMs >= 180_000L &&
                            providerRecoveryState != "BLOCKED_STORAGE") {
                            providerRecoveryState = "BLOCKED_STORAGE"
                            diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_CAPTURE_BLOCKED_BY_STORAGE, nowMs))
                        }
                        if (decision.action != ProviderWatchdog.Action.NONE) {
                            providerWatchdog.attempted(elapsed, decision.action)
                            providerRecoveryState = if (decision.action == ProviderWatchdog.Action.FALLBACK)
                                "FALLBACK" else "RECOVERING"
                            diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_PROVIDER_RECOVERY_STARTED, nowMs))
                            if (decision.action == ProviderWatchdog.Action.FALLBACK) {
                                if (provider == "FUSED_GMS") locationService.preferPlatformProvider(
                                    ProviderRecoveryPolicy.platformTrialMs(AppVariant.corporate))
                                else if (provider == "GPS_PLATFORM") locationService.preferNetworkProvider()
                                diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_PROVIDER_FALLBACK_STARTED, nowMs))
                            }
                            val renewed = controller.recoverListener()
                            if (renewed) providerWatchdog.requested(SystemClock.elapsedRealtime())
                            diagnostics.recordSafely(DiagnosticEvent(if (renewed)
                                DiagnosticKind.GPS_PROVIDER_REQUEST_RENEWED else
                                DiagnosticKind.GPS_PROVIDER_RECOVERY_FAILED, nowMs))
                        } else if (decision.coolingDown && providerRecoveryState !in setOf("COOLDOWN", "CRITICAL")) {
                            providerRecoveryState = "COOLDOWN"
                            diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_PROVIDER_COOLDOWN, nowMs))
                        }
                        if (authorized && permissionGranted && storageSafe && locationService.fallbackTrialExpired() &&
                            providerWatchdog.lastValidElapsedMs() >= elapsed - 120_000L &&
                            providerWatchdog.lastRecoveryElapsedMs() < elapsed - 120_000L) {
                            locationService.clearFallbackPreference()
                            if (controller.recoverListener()) {
                                providerWatchdog.requested(SystemClock.elapsedRealtime())
                                diagnostics.recordSafely(DiagnosticEvent(DiagnosticKind.GPS_PROVIDER_RECOVERY_COMPLETED, nowMs))
                            }
                        }
                    }
                    if (!AppVariant.corporate && runtime.isRegistered() &&
                        ProviderRecoveryPolicy.shouldRecover(provider, locationService.registeredAtMs(),
                            lastGpsCallbackMs, nowMs, corporate = false,
                            lastValidObservationAtMs = lastValidGpsObservationMs))
                        controller.recoverListener()
                    if (!runtime.isRegistered() && !policy.autonomousEligible()) {
                        lastRuntimeIssue = "El servicio GPS dejó de estar registrado. Reabre GEOPS para revisar la política."
                        locationService.stopSelf(); stop()
                    }
                } catch (_: Exception) {
                    // The encrypted queue is retained for the next visible recovery; no event is ACKed here.
                    lastRuntimeIssue = "El seguimiento se detuvo por un error local. Los eventos pendientes siguen cifrados."
                    locationService.stopSelf()
                    stop()
                }
            }, 0, 30, TimeUnit.SECONDS)
            if (networkManager != null) {
                val networkValidated = AtomicBoolean(networkManager.getNetworkCapabilities(
                    networkManager.activeNetwork)?.hasCapability(
                        NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
                val callback = object : ConnectivityManager.NetworkCallback() {
                    override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
                        if (capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) &&
                            networkValidated.compareAndSet(false, true))
                            requestForegroundUpload(afterNetworkRecovery = true)
                    }
                    override fun onLost(network: Network) { networkValidated.set(false) }
                }
                runCatching {
                    networkManager.registerDefaultNetworkCallback(callback)
                    synchronized(this) {
                        if (runGeneration == stopGeneration) {
                            uploadNetwork = networkManager
                            uploadNetworkCallback = callback
                        } else networkManager.unregisterNetworkCallback(callback)
                    }
                }
                requestForegroundUpload(afterNetworkRecovery = true)
            }
            WindowWakeScheduler.reconcile(context, includeCurrentWindow = false)
            return "Seguimiento autorizado iniciado con notificación visible."
        } catch (failure: Exception) {
            lastRuntimeIssue = when (failure.message) {
                "assignment_downgrade" -> "Versión de asignación anterior a la guardada para este dispositivo; seguimiento bloqueado."
                "legacy_state_identity_unknown", "state_identity_mismatch" ->
                    "La identidad del estado cifrado no pudo verificarse; seguimiento bloqueado."
                "config_http_401", "config_http_403" -> "El servidor rechazó la configuración: verifica la activación."
                else -> "No se pudo iniciar o descargar la política. Revisa conexión, permisos y horario."
            }
            locationService.stopSelf()
            stop(preserveRecoveryIntent = recovery)
            throw failure
        } finally {
            synchronized(this) { starting = false }
        }
    }

    private fun persistIntent(store: AgentStore, policy: PolicyEngine, identity: Identity,
                              boot: String, requestedAtMs: Long) {
        val instance = TrackingIntentRules.legacyInstance(
            policy.current(), store.read().validatedInstance) ?: return
        store.update { it.trackingIntent = TrackingIntent(identity.installationId,
            instance, requestedAtMs, boot) }
    }

    @Synchronized fun stop(preserveRecoveryIntent: Boolean = false) {
        stopGeneration++
        scheduler?.shutdownNow()
        captureExecutor?.shutdownNow()
        uploadExecutor?.shutdownNow()
        uploadNetworkCallback?.let { callback ->
            try { uploadNetwork?.unregisterNetworkCallback(callback) } catch (_: Exception) { }
        }
        if (!preserveRecoveryIntent) {
            try { activeStore?.update { it.trackingIntent = null } } catch (_: Exception) { }
        }
        scheduler = null
        captureExecutor = null
        uploadExecutor = null
        uploadNetwork = null
        uploadNetworkCallback = null
        activeStore = null
        activePolicy = null
        activeController = null
        service = null
    }

    /** Read-only local diagnosis. No coordinates, identifiers, tokens or raw HTTP bodies leave this method. */
    fun diagnostics(context: Context): String {
        val saved = context.getSharedPreferences("geops_agent_identity", Context.MODE_PRIVATE)
        val device = saved.getString("device_id", null)
        val installation = saved.getString("installation_id", null)
        if (device.isNullOrBlank() || installation.isNullOrBlank())
            return "Política: sin inscripción local.\nEnvío: detenido; primero inscribe y activa este teléfono."
        val stateRoot = context.filesDir.toPath()
        val identity = Identity(device, installation)
        val legacyStateFile = stateRoot.resolve("agent-state.bin")
        val scopedStateFile = AgentStateFiles.scoped(stateRoot, identity)
        if (!Files.exists(legacyStateFile) && !Files.exists(scopedStateFile) &&
            !JournalAgentStore.exists(legacyStateFile) && !JournalAgentStore.exists(scopedStateFile))
            return "Política: aún no descargada.\nEnvío: detenido. Pulsa Iniciar seguimiento para consultar la política."
        val state = try {
            val key = AndroidKeys.existingStateKey(STATE_ALIAS)
            val stateFile = AgentStateFiles.resolve(stateRoot, identity, key)
            JournalAgentStore(stateFile, key).read()
        } catch (_: Exception) {
            return "Política: no disponible.\nEnvío: detenido; no se pudo leer el estado cifrado. Revisa la activación."
        }
        val events = try {
            val key = AndroidKeys.existingStateKey(STATE_ALIAS)
            EncryptedDiagnosticJournal(DiagnosticFiles.scoped(context.noBackupFilesDir.toPath(), identity), key).recent()
        } catch (_: Exception) { emptyList() }
        return renderDiagnostics(context, state, device, installation, events)
    }

    private fun renderDiagnostics(context: Context, state: AgentState, device: String,
                                  installation: String, events: List<com.geops.agent.DiagnosticEvent>): String {
        val snapshot = state.snapshot
        val policy = snapshot?.policy
        val display = snapshot?.display
        val evaluation = try {
            PolicyEngine(Identity(device, installation), AndroidAgentClock(context) { observedBootId(context) },
                object : com.geops.agent.AgentStore {
                    override fun read() = state
                    override fun update(block: (AgentState) -> Unit) = error("read_only")
                }, AppVariant.corporatePolicyVerifier, AppVariant.corporateRevocationFloor,
                { android.icu.util.TimeZone.getTZDataVersion() }).evaluateReadOnly()
        } catch (_: Exception) { null }
        val pending = state.pending.count { it.kind == RecordKind.LOCATION && !it.quarantined }
        val quarantined = state.pending.count { it.kind == RecordKind.LOCATION && it.quarantined }
        val summary = summarizeDiagnostics(events, state.pending)
        val lastSync = events.lastOrNull { it.kind.name.startsWith("SYNC_") }
        val lastWakeAttempt = events.lastOrNull { it.kind == DiagnosticKind.WINDOW_WAKE_ATTEMPT }
        val lastWakeOutcome = events.lastOrNull {
            it.kind == DiagnosticKind.WINDOW_WAKE_ACTIVE ||
                it.kind == DiagnosticKind.WINDOW_WAKE_BLOCKED ||
                it.kind == DiagnosticKind.WINDOW_WAKE_DISPATCHED
        }
        val lastWakeSchedule = events.lastOrNull { it.kind == DiagnosticKind.WINDOW_WAKE_SCHEDULED }
        val lastFgsFailure = events.lastOrNull { it.kind == DiagnosticKind.FGS_PROMOTION_FAILED }
        val lastSyncAttemptMs = events.lastOrNull { it.kind == com.geops.agent.DiagnosticKind.SYNC_ATTEMPT }?.atMs ?: -1L
        val activeService = synchronized(this) { scheduler != null && service?.isGpsRegistered() == true }
        val gpsGap = policy?.captureIntervalS?.times(3_000L) ?: 180_000L
        val authorization = when (evaluation?.reason) {
            null -> if (evaluation?.window != null) "Dentro de ventana autorizada" else "No comprobable"
            "NO_CONFIG" -> "Sin política descargada"
            "NO_ACTIVE_POLICY" -> "Sin política publicada y asignada"
            "OUTSIDE_WINDOW" -> "Fuera del horario autorizado"
            "POLICY_NOT_YET_VALID" -> "La política aún no entra en vigencia"
            "POLICY_EXPIRED" -> "La política venció"
            "CONFIG_EXPIRED" -> "La autorización offline venció; se requiere conexión"
            "INSTANCE_NOT_ONLINE_VERIFIED" -> "Esta jornada aún no fue validada en línea; se requiere conexión"
            "REBOOT_REQUIRES_REFRESH" -> "Reinicio detectado; se requiere validar la política con el servidor"
            "CLOCK_DRIFT", "CLOCK_INVALID" -> "La hora del teléfono no coincide con la autorización"
            else -> "La autorización cambió; se requiere actualizar la política"
        }
        val reason = when {
            evaluation?.window == null -> authorization
            context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED ->
                "Falta permiso de ubicación precisa."
            !((context.getSystemService(Context.LOCATION_SERVICE) as LocationManager)
                .isProviderEnabled(LocationManager.GPS_PROVIDER)) -> "GPS del teléfono desactivado."
            lastRuntimeIssue != null -> lastRuntimeIssue!!
            !activeService -> "Servicio de seguimiento detenido; se comprobará el arranque automático dentro de la ventana autorizada."
            quarantined > 0 -> "Hay $quarantined posiciones retenidas por rechazo del servidor; requieren revisión."
            state.uploadAuthBlocked -> "El servidor rechazó el envío por autorización."
            lastSync?.reason == com.geops.agent.DiagnosticReason.RATE_LIMIT && pending > 0 ->
                "El servidor limitó la frecuencia de envíos; la cola esperará y reintentará."
            lastSync?.reason == com.geops.agent.DiagnosticReason.INVALID_ACK && pending > 0 ->
                "La respuesta del servidor no confirmó el lote; se conserva para reintento."
            lastSync?.reason == com.geops.agent.DiagnosticReason.SERVER_ERROR && pending > 0 ->
                "El servidor respondió con error; la cola reintentará."
            lastSync?.reason == com.geops.agent.DiagnosticReason.NETWORK && pending > 0 ->
                "No se completó la conexión al servidor; la cola reintentará."
            lastSync?.reason == com.geops.agent.DiagnosticReason.BACKOFF && pending > 0 ->
                "Los envíos están en espera tras un fallo anterior; se reintentará."
            lastSync?.reason == com.geops.agent.DiagnosticReason.WAITING_SESSION && pending > 0 ->
                "Esperando confirmación de inicio de sesión antes de enviar posiciones."
            lastSync?.reason == com.geops.agent.DiagnosticReason.SERVER_PENDING && pending > 0 ->
                "El servidor aún no confirmó el lote; se reintentará."
            pending > 0 -> "Hay posiciones en cola; próximo intento según la frecuencia de sincronización."
            lastGpsCallbackMs < 0 -> "Android aún no entregó una lectura GPS en este inicio. Comprueba señal y permisos."
            activeService && System.currentTimeMillis() - lastGpsCallbackMs > gpsGap ->
                "Android no ha entregado nuevas lecturas GPS durante más de tres intervalos solicitados."
            lastGpsDecision != null && lastGpsDecision != LocationDecision.SAVED ->
                "Última lectura GPS descartada: ${locationReason(lastGpsDecision!!)}"
            state.locationsCaptured == 0L -> "Aún no hay capturas aceptadas para enviar."
            else -> "Sin posiciones pendientes de envío."
        }
        val days = display?.daysIso?.joinToString(", ") {
            listOf("Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom").getOrElse(it - 1) { "?" }
        } ?: "No disponible"
        return buildString {
            append("Política: ").append(display?.name ?: if (policy == null) "Ninguna activa" else "Nombre no disponible")
            if (policy != null) append(" · versión ").append(policy.revision)
            append("\nÚltima política recibida: ").append(time(snapshot?.verifiedAtMs ?: -1))
            append("\nHorario: ").append(days)
            if (display != null) append(" · ").append(display.startLocal).append("–")
                .append(display.endLocal).append(" (").append(display.timeZone).append(")")
            append("\nAutorización ahora: ").append(authorization)
            append("\nGPS: ").append(if (activeService) "Activo" else "Detenido")
            if (policy != null) append(" · solicitud cada ").append(policy.captureIntervalS).append(" s")
                .append(" · envío cada ").append(policy.syncIntervalS).append(" s")
            append("\nCapturadas en este teléfono desde esta versión: ").append(state.locationsCaptured)
            append("\nÚltima captura: ").append(time(state.lastLocationCapturedMs))
            append("\nÚltima lectura entregada por Android en este inicio: ").append(time(lastGpsCallbackMs))
            if (lastGpsDecision != null) append(" · ").append(locationReason(lastGpsDecision!!))
            append("\nPendientes de confirmación: ").append(pending)
            append("\nBuffer cifrado: ").append(state.bufferUsageBytes).append(" / ")
                .append(JournalAgentStore.MAX_BYTES).append(" bytes")
            if (state.bufferAlertLevel > 0)
                append(" · alerta ").append(state.bufferAlertLevel).append(" %")
            append("\nConfirmadas por servidor desde esta versión: ").append(state.locationsAcked)
            append("\nÚltimo envío confirmado: ").append(time(state.lastLocationAckedMs))
            append("\nÚltima revisión de envíos: ").append(time(lastSyncAttemptMs))
            append("\nDiagnóstico reciente: ").append(summary.callbacks).append(" lecturas, ")
                .append(summary.accepted).append(" aceptadas, ").append(summary.rejected).append(" rechazadas")
            append("\nEstado de envío: ").append(reason)
            if (lastRuntimeIssue != null) append("\nÚltimo bloqueo: ").append(lastRuntimeIssue)
            if (lastConfigIssue != null) append("\nActualización de política: ").append(lastConfigIssue)
            if (lastWakeAttempt != null)
                append("\nÚltimo intento automático: ").append(time(lastWakeAttempt.atMs))
            if (lastWakeOutcome != null &&
                (lastWakeAttempt == null || lastWakeOutcome.atMs >= lastWakeAttempt.atMs))
                append("\nResultado automático: ").append(lastWakeOutcome.kind.name)
                    .append(" · ").append(lastWakeOutcome.reason.name)
                    .append(" · ").append(time(lastWakeOutcome.atMs))
            if (lastFgsFailure != null &&
                (lastWakeAttempt == null || lastFgsFailure.atMs >= lastWakeAttempt.atMs) &&
                (lastWakeOutcome?.kind != DiagnosticKind.WINDOW_WAKE_ACTIVE ||
                    lastWakeOutcome.atMs < lastFgsFailure.atMs))
                append("\nServicio de ubicación bloqueado: ").append(lastFgsFailure.reason.name)
            if (state.autonomousEnabled && !state.uploadAuthBlocked && snapshot?.active == true &&
                lastWakeSchedule?.windowStartMs != null &&
                lastWakeSchedule.windowStartMs > System.currentTimeMillis())
                append("\nPróximo intento programado: ").append(time(lastWakeSchedule.windowStartMs))
            append("\nLa frecuencia GPS es solicitada a Android; cada lectura no está garantizada.")
        }
    }

    private fun time(value: Long): String = if (value < 0) "Aún no" else
        DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss").withZone(ZoneId.systemDefault())
            .format(Instant.ofEpochMilli(value))

    private fun locationReason(value: LocationDecision): String = when (value) {
        LocationDecision.SAVED -> "Guardada en la cola cifrada"
        LocationDecision.NO_WINDOW -> "fuera de ventana autorizada o autorización vencida"
        LocationDecision.NO_SESSION -> "no existe una sesión iniciada"
        LocationDecision.SERVICE_STOPPED -> "servicio GPS detenido"
        LocationDecision.SESSION_CHANGED -> "la sesión o política cambió"
        LocationDecision.INVALID_TIME -> "hora de lectura fuera de la ventana válida"
        LocationDecision.INVALID_FIX -> "lectura GPS inválida"
        LocationDecision.WAITING_INTERVAL -> "aún no se cumple el intervalo de captura"
        LocationDecision.BUFFER_UNAVAILABLE -> "lectura no guardada: almacenamiento lleno o no disponible"
    }

    fun stopByUser(context: Context) {
        require(!AppVariant.corporate && !isWithinAuthorizedWindow(context)) { "stop_not_allowed" }
        val runningService: GeopsLocationService?
        synchronized(this) {
            try { activeController?.stop("USER_REQUESTED") } catch (_: Exception) { }
            try { activeStore?.update { it.autonomousEnabled = false } } catch (_: Exception) { }
            runningService = service
            stop()
        }
        if (runningService == null) {
            val key = AndroidKeys.existingStateKey(STATE_ALIAS)
            val preferences = context.getSharedPreferences("geops_agent_identity", Context.MODE_PRIVATE)
            val identity = Identity(preferences.getString("device_id", null) ?: error("device_missing"),
                preferences.getString("installation_id", null) ?: error("installation_missing"))
            val file = AgentStateFiles.resolve(context.filesDir.toPath(), identity, key)
            JournalAgentStore(file, key)
                .update { it.trackingIntent = null; it.autonomousEnabled = false }
        }
        runningService?.stopSelf()
        WindowWakeScheduler.cancelForUser(context)
    }

    /** Called by upload-only JobService after a definitive 401/403. Never starts capture. */
    fun onUploadAuthorizationRejected(context: Context) {
        val captureContinues = synchronized(this) {
            activePolicy?.autonomousEligible() == true && AppVariant.corporate
        }
        if (captureContinues) {
            synchronized(this) { activeStore?.updateMetadata { it.uploadAuthBlocked = true } }
            return
        }
        val runningService: GeopsLocationService?
        synchronized(this) {
            try { activeController?.stop("AUTH_REVOKED") } catch (_: Exception) { }
            runningService = service
            stop()
        }
        runningService?.stopSelf()
        WindowWakeScheduler.blockForAuthorization(context)
    }

    fun onManagedIdentityMismatch(context: Context) {
        val runningService: GeopsLocationService?
        synchronized(this) {
            try { activeStore?.updateMetadata { it.autonomousEnabled = false } } catch (_: Exception) { }
            try { activeController?.stop("MDM_IDENTITY_MISMATCH") } catch (_: Exception) { }
            runningService = service
            stop()
        }
        runningService?.stopSelf()
        WindowWakeScheduler.cancelForUser(context)
    }

    fun onServiceDestroyed(destroyed: GeopsLocationService) {
        // Android destruction alone is not an explicit user stop. The bounded intent
        // remains subject to the same instance, boot, policy and offline expiry checks.
        synchronized(this) { if (service === destroyed) stop(preserveRecoveryIntent = true) }
        WindowWakeScheduler.onServiceDestroyed(destroyed)
    }

    private fun userRequestedExit(context: Context, sinceMs: Long): Boolean {
        if (Build.VERSION.SDK_INT < 30) return false
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        return manager.getHistoricalProcessExitReasons(context.packageName, 0, 1)
            .any { it.reason == ApplicationExitInfo.REASON_USER_REQUESTED && it.timestamp >= sinceMs }
    }

    private fun transientConfigFailure(failure: Exception): Boolean {
        val code = failure.message?.removePrefix("config_http_")?.toIntOrNull()
        if (code == 429 || (code != null && code in 500..599)) return true
        var cause: Throwable? = failure
        while (cause != null) {
            if (cause is SocketTimeoutException || cause is UnknownHostException ||
                cause is ConnectException || cause is NoRouteToHostException) return true
            cause = cause.cause
        }
        return false
    }

    /** Local, visible-app diagnostic view. No raw queue payload, identifiers or coordinates leave storage. */
    fun diagnosticSummary(context: Context): String {
        val key = AndroidKeys.existingStateKey(STATE_ALIAS)
        val root = context.filesDir.toPath()
        val preferences = context.getSharedPreferences("geops_agent_identity", Context.MODE_PRIVATE)
        val identity = Identity(preferences.getString("device_id", null) ?: error("device_missing"),
            preferences.getString("installation_id", null) ?: error("installation_missing"))
        val events = EncryptedDiagnosticJournal(
            DiagnosticFiles.scoped(context.noBackupFilesDir.toPath(), identity), key).recent()
        val stateFile = AgentStateFiles.resolve(root, identity, key)
        val pending = JournalAgentStore(stateFile, key).read().pending
        val summary = summarizeDiagnostics(events, pending)
        val stall = events.lastOrNull { it.kind == DiagnosticKind.SYNC_STALLED }
        val resume = events.lastOrNull { it.kind == DiagnosticKind.SYNC_RESUMED }
        fun time(value: Long?) = value?.let { Instant.ofEpochMilli(it).toString() } ?: "desconocido"
        return "Diagnóstico local (últimas 24 h)\n" +
            "Callbacks: ${summary.callbacks}; capturas aceptadas: ${summary.accepted}; rechazadas: ${summary.rejected}\n" +
            "Pendientes: ${summary.pendingLocations}; en cuarentena: ${summary.quarantinedLocations}\n" +
            "Último fix original: ${time(summary.lastFixAtMs)}\n" +
            "Último callback recibido: ${time(summary.lastCallbackAtMs)}\n" +
            "Última captura guardada: ${time(summary.lastAcceptedAtMs)}\n" +
            "Último ACK de posiciones: ${time(summary.lastAckAtMs)}\n" +
            "Último rechazo: ${summary.lastRejectReason ?: "ninguno"}\n" +
            "Último estado del servicio: ${summary.lastServiceEvent ?: "desconocido"}\n" +
            "Último resultado de sincronización: ${summary.lastSyncReason ?: "desconocido"}\n" +
            "Interrupción de transmisión detectada: ${time(stall?.atMs)}" +
            (if (stall != null && resume != null && resume.atMs > stall.atMs)
                " · recuperada ${time(resume.atMs)} · duración observada ${(resume.atMs - stall.atMs) / 60_000} min"
            else if (stall != null && (resume == null || resume.atMs < stall.atMs)) " · pendiente de ACK"
            else "")
    }

    /** Read-only, sanitized evidence for the diagnostic screen and exported report. */
    internal fun localEvidence(context: Context): LocalRuntimeEvidence? {
        return runCatching {
        val preferences = context.getSharedPreferences("geops_agent_identity", Context.MODE_PRIVATE)
        val identity = Identity(
            preferences.getString("device_id", null) ?: return null,
            preferences.getString("installation_id", null) ?: return null
        )
        val key = AndroidKeys.existingStateKey(STATE_ALIAS)
        val state = JournalAgentStore(
            AgentStateFiles.resolve(context.filesDir.toPath(), identity, key), key
        ).read()
        val events = EncryptedDiagnosticJournal(
            DiagnosticFiles.scoped(context.noBackupFilesDir.toPath(), identity), key
        ).recent()
        val summary = summarizeDiagnostics(events, state.pending)
        val lastService = events.lastOrNull {
            it.kind.name.startsWith("FGS_") || it.kind.name.startsWith("LISTENER_")
        }
        val lastStart = events.lastOrNull { it.kind == DiagnosticKind.FGS_PROMOTED }
        val lastInterruption = events.lastOrNull {
            it.kind == DiagnosticKind.FGS_DESTROYED ||
                it.kind == DiagnosticKind.FGS_PROMOTION_FAILED ||
                it.kind == DiagnosticKind.LISTENER_UNREGISTERED
        }
        val freshService = lastService?.takeIf {
            System.currentTimeMillis() - it.atMs in 0..900_000L
        }
        val policy = state.snapshot?.policy
        val capture = state.lastLocationCapturedMs.takeIf { it >= 0 }
        val syncAttempt = events.lastOrNull { it.kind == DiagnosticKind.SYNC_ATTEMPT }?.atMs
        val ack = state.lastLocationAckedMs.takeIf { it >= 0 }
        val recentErrors = events.filter {
            it.reason !in setOf(DiagnosticReason.NONE, DiagnosticReason.FOREGROUND_SERVICE) &&
                (it.kind == DiagnosticKind.FGS_PROMOTION_FAILED ||
                    it.kind == DiagnosticKind.WINDOW_WAKE_BLOCKED ||
                    it.kind == DiagnosticKind.CAPTURE_REJECTED ||
                    it.kind.name.startsWith("SYNC_"))
        }.takeLast(5).map {
            "${it.kind.name}: ${it.reason.name} @ ${Instant.ofEpochMilli(it.atMs)}"
        }
        val captureError = events.lastOrNull {
            it.kind == DiagnosticKind.CAPTURE_REJECTED && it.reason != DiagnosticReason.NONE
        }
        val transmissionError = events.lastOrNull {
            it.kind.name.startsWith("SYNC_") &&
                it.reason !in setOf(DiagnosticReason.NONE, DiagnosticReason.FOREGROUND_SERVICE)
        }
        val wake = events.lastOrNull { it.kind.name.startsWith("WINDOW_WAKE_") }
        val starts = state.pending.filter { record ->
            record.kind == RecordKind.SESSION && runCatching {
                JSONObject(record.payload).optString("type") == "STARTED"
            }.getOrDefault(false)
        }
        val rejectedStart = starts.filter { it.rejectionStatus != 0 }.maxByOrNull { it.createdAtMs }
        LocalRuntimeEvidence(
            LocalDiagnosticRules.service(isGpsActive(), freshService?.kind),
            lastService?.let { "${it.kind.name} @ ${Instant.ofEpochMilli(it.atMs)}" },
            lastStart?.let { "${it.kind.name} @ ${Instant.ofEpochMilli(it.atMs)}" },
            lastInterruption?.let { "${it.kind.name} @ ${Instant.ofEpochMilli(it.atMs)}" },
            recentErrors,
            captureError?.let { "${it.reason.name} @ ${Instant.ofEpochMilli(it.atMs)}" },
            transmissionError?.let { "${it.reason.name} @ ${Instant.ofEpochMilli(it.atMs)}" },
            capture, syncAttempt, summary.lastCallbackAtMs, ack, summary.pendingLocations,
            LocalDiagnosticRules.transmission(summary.pendingLocations, capture, ack),
            policy?.captureIntervalS, policy?.syncIntervalS,
            policy?.let { if (it.mdmContinuous) "CONTINUOUS" else "WORK_WINDOW" },
            policy?.revision, state.uploadAuthBlocked,
            wake?.let { "${it.kind.name}: ${it.reason.name} @ ${Instant.ofEpochMilli(it.atMs)}" },
            starts.count { it.quarantined },
            rejectedStart?.let { "HTTP ${it.rejectionStatus} · ${it.rejectionCode}" }
                ?: if (starts.any { it.quarantined }) "Respuesta anterior no conservada" else null,
            state.lastValidObservationAtMs.takeIf { it >= 0 },
            state.movementReference?.capturedAtMs,
            state.movementReference?.accuracyM,
            events.lastOrNull { it.kind in setOf(DiagnosticKind.GPS_MOVING,
                DiagnosticKind.GPS_STATIONARY, DiagnosticKind.GPS_MOVEMENT_UNKNOWN) &&
                System.currentTimeMillis() - it.atMs in 0..180_000L }
                ?.kind?.name?.removePrefix("GPS_"),
            state.pending.filter { !it.quarantined }.minOfOrNull { it.createdAtMs },
            events.count { it.kind == DiagnosticKind.CAPTURE_ACCEPTED &&
                System.currentTimeMillis() - it.atMs in 0..600_000L },
            state.pending.count { it.kind == RecordKind.EVIDENCE && !it.quarantined },
            providerRecoveryState
        )
        }.getOrNull()
    }

    internal fun currentBootId(context: Context): String = bootId(context)

    private fun observedBootId(context: Context): String {
        val preferences = context.getSharedPreferences("geops_agent_boot", Context.MODE_PRIVATE)
        val count = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
        val saved = preferences.getString("id", null)
        return if (saved != null && (count < 0 || count == preferences.getInt("count", -2))) saved
        else "diagnostic-boot-changed"
    }

    private fun bootId(context: Context): String {
        val preferences = context.getSharedPreferences("geops_agent_boot", Context.MODE_PRIVATE)
        val count = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
        val previous = preferences.getInt("count", -2)
        val saved = preferences.getString("id", null)
        val epoch = System.currentTimeMillis() - android.os.SystemClock.elapsedRealtime()
        if (count >= 0 && count == previous && saved != null) return saved
        if (count < 0 && saved != null &&
            kotlin.math.abs(epoch - preferences.getLong("epoch", Long.MIN_VALUE)) <= 120_000L)
            return saved
        val next = UUID.randomUUID().toString()
        preferences.edit().putInt("count", count).putLong("epoch", epoch).putString("id", next).apply()
        return next
    }

    fun markBoot(context: Context) {
        val preferences = context.getSharedPreferences("geops_agent_boot", Context.MODE_PRIVATE)
        val count = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
        val epoch = System.currentTimeMillis() - android.os.SystemClock.elapsedRealtime()
        preferences.edit().putInt("count", count).putLong("epoch", epoch)
            .putString("id", UUID.randomUUID().toString()).commit()
    }

    /** Called by the boot receiver before trying Android's restricted FGS start. */
    fun mayAutostart(context: Context): Boolean = try {
        if (context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED ||
            (Build.VERSION.SDK_INT >= 29 && context.checkSelfPermission(
                Manifest.permission.ACCESS_BACKGROUND_LOCATION) != PackageManager.PERMISSION_GRANTED)) false
        else {
            val preferences = context.getSharedPreferences("geops_agent_identity", Context.MODE_PRIVATE)
            val identity = Identity(preferences.getString("device_id", null) ?: return false,
                preferences.getString("installation_id", null) ?: return false)
            val key = AndroidKeys.existingStateKey(STATE_ALIAS)
            val file = AgentStateFiles.resolve(context.filesDir.toPath(), identity, key)
            PolicyEngine(identity, AndroidAgentClock(context) { bootId(context) },
                JournalAgentStore(file, key), AppVariant.corporatePolicyVerifier,
                AppVariant.corporateRevocationFloor,
                { android.icu.util.TimeZone.getTZDataVersion() }).autonomousEligible()
        }
    } catch (_: Exception) { false }
}

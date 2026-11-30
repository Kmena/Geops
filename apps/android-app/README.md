# GEOPS Android SPEC-04

Two Android product flavors share `android-agent`: `corporate` (`com.geops.corporate`) and `personal` (`com.geops.personal`). Both compile against GEOPS Staging and require an authenticated GPS v2 policy matching the APK. Corporate requires ManageEngine Managed Configurations and individual server authorization; Personal uses visible QR enrollment and work-window tracking. See [the delivery matrix and physical test plan](../../docs/operations/spec04-dual-apk-readiness.md).

SPEC-05 Wave 1 adds a local “Configuración y diagnóstico” screen to the activated Corporate flavor, including sanitized text export. Wave 2 adds a bounded encrypted diagnostic outbox and PoP upload independently of the screen. Wave 4 expands the same screen with administrative login, RBAC-gated Wave 3 ManageEngine reads, preview/request/history and explicit write-disabled messaging. Its session is held only in memory and never controls GPS. See [Wave 4 closeout](../../specs/spec-05-configuration-diagnostics/WAVE4-CLOSEOUT.md) and [controlled update gate](../../specs/spec-05-configuration-diagnostics/WAVE1-R1-LAB-PROTOCOL.md). The Wave 4 lab candidate uses versionCode 4 and versionName 1.0.3-spec05-wave4. Keep the same signer when updating an existing Corporate test installation; package and signature of the installed APK must be checked first.

Corporate staging v5 introduced the fixed local password and the **Estado con servidor** and **Diagnóstico técnico** tabs. The password only gates this screen; it is recoverable from an APK and never grants `mdm.diagnostics.view` or tenant access. Administrative MDM reads still require GEOPS login and RBAC. Corporate staging v6 (`versionCode` 6, `1.0.5-gps-session-recovery`) preserves the same package and debug signer. It retries legacy quarantined `STARTED` events once with their original positions and IDs, then waits for a valid server ACK. Personal remains at `versionCode` 4 and does not gain corporate session recovery.

Corporate staging v7 (`versionCode` 7, `1.0.6-permission-review`) checks the existing local Android diagnostic after each successful GEOPS administrator login. When a setting is missing, it offers individual Android permission requests or settings screens and always allows continuing to the main screen. It requests battery exemption only when the administrator taps the action; Android or device management may refuse it. The same review is available from **Diagnóstico técnico**. Returning from Android settings refreshes the local observation. Login, navigation and this review do not start, stop or reset GPS, installation identity or pending positions. The Personal flavor remains at versionCode 4. The v7 debug candidate must be compared with the installed package and signer before any managed update; passing a match against the v6 file alone is not proof of the installed signer.

Corporate staging v7.1 (`versionCode` 8, `1.0.7.1`) retains the v7 permission review and records bounded lifecycle observations, Android process exit reasons and last activity in the existing diagnostic upload. Events persist locally until an authenticated server ACK names their IDs. The server stores original and receipt times in the existing diagnostic snapshot table; the MDM diagnostic panel displays events and existing continuity alerts. `APPLICATION_CRASH` and exit reasons rely on Android history after the process restarts; force-stop, shutdown and OEM termination can prevent a final callback. The last heartbeat is only the last observed activity, never a proven termination time. GPS capture, position queue and Personal behavior are unchanged. Ledger remains 0042. The debug candidate must be matched against the installed signing certificate before ManageEngine update.

## Authorized debug builds

Use the standard Android debug signer only for authorized physical tests. Keep the local debug signing home outside Git and separate from the discontinued `com.geops.mobile` app:

```powershell
New-Item -ItemType Directory -Path apps/android-app/.spec04-debug -Force | Out-Null
docker run --rm -v "${PWD}:/workspace" -v "${PWD}/apps/android-app/.spec04-debug:/root/.android" -w /workspace/apps/android-app -e GRADLE_USER_HOME=/workspace/apps/android-app/.gradle geops-android-build:local gradle assembleCorporateDebug assemblePersonalDebug --no-daemon
```

The APKs appear under `build/outputs/apk/corporate/debug/` and `build/outputs/apk/personal/debug/`. Verify each with `apksigner verify --verbose --print-certs` and `aapt dump badging` before copying to a controlled test bundle. Preserve the same debug key for updates to these test installations. Never upload a debug APK automatically to MDM or use it for production.

## Future release signing

`assembleCorporateRelease assemblePersonalRelease` produces unsigned APKs until an approved release keystore is provided through all four `GEOPS_ANDROID_RELEASE_*` variables. The existing `geops-test.jks` is excluded. Do not generate or use a release key before the separate key custody procedure is approved. Both new application IDs require new installation and enrollment; an APK for `com.geops.mobile` cannot update either flavor.

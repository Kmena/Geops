# SPEC-07 W6 — integración, validación y actualización segura

**Estado: `SPEC07_W6_PARTIAL_LAB`.** Fecha: 7 diciembre 2026. Rama `codex/spec07-adaptive-gps-v108`; base `fa98b4692f0dd401811e556a5416e6d4e124b017`, worktree limpio al inicio. W6 no añade funcionalidad operativa. Una verificación ADB posterior constató que el Moto G06 conectado tiene Corporate **1.0.7.9/versionCode 16**, no 1.0.7.8/15. El usuario indicó tomar 1.0.7.9 como base actual. El gate in-place sigue bloqueado por firma incompatible del debug local, versionCode inferior, historial de publicación incompleto y falta de ensayo autorizado en Android descartable. La lectura ADB fue solo de APK/metadatos; no hubo instalación ni lectura de datos privados.

## Estado consolidado y reutilización

| Wave | Estado recibido | Evidencia conservada / límite |
|---|---|---|
| W1 | `SPEC07_W1_PASS_LAB` | baseline de ramas y regresión; no se alteró. |
| W2 / W2-R2 | `SPEC07_W2_PARTIAL`, W2-R2 parcial | diario AES-GCM 128 MiB/100.000, reserva 64 MiB y migración 10.000; antirollback transaccional, ACK de revocación, cuarentena restringida, alerta crítica remota y margen de memoria aún abiertos. |
| W3 / W3-R1 | `SPEC07_W3_PARTIAL_LAB`, `SPEC07_W3_R1_PARTIAL_LAB` | filtro >50 m y referencia; estado histórico se mantiene, aunque W4-R1 activó el filtro Corporate debug. |
| W4 / W4-R1 / W4-R2 | `SPEC07_W4_PARTIAL_LAB`, `SPEC07_W4_R1_PARTIAL_LAB`, `SPEC07_W4_R2_PARTIAL_LAB` | 60 s solicitud GPS, 600 s sync/Alive nominal, tag 2, 27/27 comercial legacy y compacto, HTTP 2→1 y ACK independientes; Android Doze/interrupciones pendientes. |
| W5 | `SPEC07_W5_PARTIAL_LAB` | watchdog monotónico 120/180/300/600 s, cooldown y fallback; fix físico no probado. |
| W6 | `SPEC07_W6_PARTIAL_LAB` | auditoría de firma/entorno, nueva prueba de respuesta perdida y reapertura cifrada, matriz de backend y planes de actualización/recuperación. |

No se repitieron los ensayos de capacidad 54.000–100.000 ni la matriz PostGIS W4-R2 de **89 aserciones**, porque W6 solo cambió pruebas JVM y documentación. Se conservan como evidencia para el mismo código de producción los **190 tests raíz**, **24 tests Android Corporate/Personal**, builds debug, lint, scan de secretos, reducción 1.440→1 puntos visuales en 24 h estacionarias con 1.440 evidencias, reducción de diario **14,05 %**, payload del fixture **54,10 %**, y equivalencia comercial **27/27** en ambas modalidades. No son mediciones de la APK 1.0.7.8 ni de Moto G06.

## Matriz de pendientes y dependencias

| Pendiente | Clase | Resultado W6 / paso mínimo |
|---|---|---|
| Replay GPS+Alive tras respuesta perdida y reapertura de diario | Resoluble en laboratorio | PASS JVM W6; ACK Android real aún requiere instrumentación. |
| Política Corporate 48 h/7 d/30 d y Personal 12 h | Resoluble en laboratorio | PASS JVM reutilizado y repetido en test enfocado; sin nueva autorización temporal. |
| 404 v4 de backend antiguo | Requiere backend compatible | PASS JVM: retiene ID/payload y reintenta sin degradar a v3; instalación queda dependiente del backend v4. |
| APK y esquema de la versión realmente instalada | Requiere APK histórica auténtica | APK 1.0.7.9/16 extraída por ADB y verificada; símbolos de alias/formato presentes, pero no se leyó ciphertext ni se probó migración. 1.0.7.8/15 no está disponible. |
| Máximo versionCode publicado y firma de release | Requiere firma autorizada | Instalado 16; debug local 14 y certificado distinto. Confirmar máximo publicado y firma candidata sin exportar clave privada. |
| AndroidKeyStore real, outbox y proceso/reboot | Requiere Android instrumentado | Moto G06 conectado solo para inspección de APK; W6 no autoriza instalarlo. Imagen Docker sin AVD, system image ni `/dev/kvm`. |
| Doze, GPS real, energía, temperatura, 48 h Moto G06 | Requiere dispositivo físico | W7 tras autorización separada; sin simulación física sustitutiva. |
| Antirollback transaccional, ACK revocación, cuarentena, alerta, memoria W2 | Resoluble parcialmente en laboratorio | Gates W2 heredados abiertos; no se ocultaron ni se cambiaron por W6. |
| Backend destino v4 y rollout | Requiere backend compatible / autorización operativa | No se desplegó; comprobar destino antes de instalar v1.0.8. |

## Actualización y AndroidKeyStore

ADB identificó `com.geops.corporate` instalado en el Moto G06 conectado: `versionName=1.0.7.9`, `versionCode=16`, instalación inicial 27 noviembre 2026 y última actualización 5 diciembre 2026. Se copió **solo** `base.apk` por `adb pull` a evidencia local ignorada por Git; SHA-256 del archivo `c992c94be746792b527002c53a0f48ef0f825a459342b30fdc6a0d7c3bc7c3f8`. `aapt` confirmó package/versión y `apksigner verify` confirmó certificado **Android Debug** SHA-256 `539cc2a13063cc67a58749d96179e5b928dd1daef7e70bc21f4089f0a3374be8`.

La APK debug construida desde este worktree declara el mismo package, pero `versionName=1.0.7.7`, `versionCode=14` y otro certificado Android Debug SHA-256 `d92df464b13ab2a23ef0d89ad6edfb20e6d1de7e66759a54bb3a6618c25036c8`. **No puede actualizar in-place a la instalada** por versión inferior y firma distinta. El nombre común `CN=Android Debug` no vuelve intercambiables los certificados. El versionCode instalado es 16; el máximo publicado aún no está verificado y no se supone que 17 esté libre. La referencia 1.0.7.8/15 sigue sin APK verificable, pero el usuario eligió 1.0.7.9/16 como base real para el siguiente ensayo. No se firmó release ni instaló APK.

En fuente, la identidad y firma de dispositivo usan alias `geops-test-identity-v1`, el estado usa `geops-test-state-v1`, y la identidad reside en `geops_agent_identity`. Los cuatro DEX de la APK instalada contienen esos nombres, `agent-state.bin`, `diagnostic-outbox` y `EncryptedFileAgentStore`; no contienen el nombre `JournalAgentStore`. Esto orienta el ensayo de migración legacy, **sin probar el formato de los datos privados instalados**. `AgentRuntime` no genera una nueva clave de estado cuando detecta archivos previos sin clave; el diario segmentado y la referencia de movimiento conservan pendientes tras reapertura JVM. La inspección de APK **no valida AndroidKeyStore real ni migración de su ciphertext**. La imagen de laboratorio carece de AVD y system image; no hubo pruebas instrumentadas, Doze ni in-place. La estrategia de preflight, ensayo y corrección hacia adelante figura en [upgrade-safety-plan.md](upgrade-safety-plan.md).

## ACK, reinicios y concurrencia

La nueva regresión `combinedAliveWireTest` simula commit de GPS+Alive en servidor y pérdida de respuesta. Comprueba que el journal AES-GCM conserva el ID, payload compacto y timestamp; tras olvidar el contexto JVM y reabrir con la misma clave, reenvía el mismo `batch_id` y obtiene ACK duplicado para el mismo ID. El servidor sintético persiste **una** evidencia y **una** secuencia Alive pese a dos solicitudes; el cliente retira GPS y Alive solo con sus recibos respectivos. También verifica que HTTP 404 en v4 deja la evidencia pendiente sin downgrade inseguro. Pasaron `corporateContinuityTest` y `storagePauseTest`. Son simulaciones JVM, no terminación del proceso Android entre persistencia remota y ACK, ni prueba de `AtomicFile` del outbox en dispositivo.

La ejecución enfocada `combinedAliveWireTest corporateContinuityTest storagePauseTest` terminó `BUILD SUCCESSFUL`; el escáner W6 pasó sobre **1.333 archivos elegibles**. Los tests Android y build/lint de W5 se reutilizan porque W6 no cambió código de producción Android. La matriz PostGIS W4-R2 se reutiliza por la misma razón; el servidor no se desplegó ni modificó.

La ruta Android existente serializa el drenaje foreground/job con `UploadDrainGate`; la revisión no halló una segunda cola Alive. No se ejecutó concurrencia instrumentada de recuperación de Internet, recuperación GPS, timer, sweep y reinicio, por falta de Android descartable. La prueba física de Doze sigue pendiente. Ningún ACK Alive retira GPS, y un ACK GPS sin `diagnostic_ack` conserva Alive, según la prueba W4-R2 ya aprobada.

## Matriz de compatibilidad backend

| Cliente | Backend | Resultado verificable |
|---|---|---|
| Corporate 1.0.7.8 auténtico | Legacy | **BLOCKED:** APK y backend histórico verificable no disponibles. |
| Corporate 1.0.7.8 auténtico | SPEC-07 candidato | **PARTIAL:** v1/v2/v3 se mantienen en API y pruebas sintéticas, sin APK auténtica. |
| Corporate 1.0.7.9 instalado | SPEC-07 candidato | **PARTIAL:** package/versionCode/certificado inspeccionados; sin tráfico o actualización desde esa APK. El debug local no coincide en firma ni versión. |
| Personal existente | SPEC-07 candidato | **PASS_LAB** para contratos y 12 h offline sintéticos; APK instalada no inspeccionada. |
| Corporate v1.0.8 candidato | SPEC-07 candidato | **PARTIAL:** v4/Alive, PoP, ACK, replay y PostGIS 89 aserciones W4-R2; no existe APK 1.0.8 firmada. |
| Corporate v1.0.8 candidato | Backend sin v4 | **PASS_LAB del fallo seguro:** 404 conserva pendientes y reintenta; **BLOCKED para instalación** hasta backend compatible. |

El endpoint `/v4/device/gps/batches` valida PoP/TLS, tenant, tiempo, batch/IDs y payload; `diagnostic_snapshot` opcional tiene recibo independiente. v1/v2/v3 y `/v1/device/diagnostics/snapshots` siguen disponibles. La ingesta v4/tag 2 y la vista comercial dependen de migraciones aditivas SPEC-07; no se supone que staging o producción las tengan. El worker comercial operativo y SPEC-06 no se modificaron.

## Rendimiento y seguridad de almacenamiento

W6 dispone ahora del archivo de la APK instalada 1.0.7.9, pero no ejecutó escenarios equivalentes bajo esa versión ni midió sus recursos. El único par HTTP medido en loopback W4-R2 redujo 2 solicitudes a 1, con JSON 1.422→1.445 bytes (+23); no mide cabeceras/TLS, batería ni costo AWS. El fixture W4-R1 preservó 1.440 evidencias aunque redujo la trayectoria visual a 1 punto. El scheduler sintético nominal incluyó 25 dispositivos; W6 no repitió 50/100/250 ni hizo inferencias de escala física. No se midió CPU o RSS nuevos porque el código de producción no cambió. La cuota sigue 128 MiB, 100.000 registros, reserva 64 MiB y avisos 70/85/95/100 %; el gate W2 de margen de memoria sigue fallido y 100.000 no son capacidad garantizada bajo cualquier mezcla.

## Gates independientes

```ini
SPEC07_W6_STATUS=SPEC07_W6_PARTIAL_LAB
W1_W5_INTEGRATION=PARTIAL
CORPORATE_OFFLINE_POLICY=PASS_LAB
PERSONAL_OFFLINE_POLICY=PASS_LAB
ENCRYPTED_JOURNAL_INTEGRITY=PASS_LAB_JVM
ANDROID_KEYSTORE_VALIDATION=BLOCKED
CORPORATE_SIGNATURE_VALIDATION=FAIL_LAB
VERSION_CODE_VALIDATION=FAIL_LAB
IN_PLACE_UPGRADE_VALIDATION=BLOCKED
PENDING_POSITION_PRESERVATION=PARTIAL
ANDROID_ACK_LOSS_RECOVERY=PARTIAL
ANDROID_PROCESS_RESTART_RECOVERY=PARTIAL
ANDROID_DOZE_VALIDATION=BLOCKED
SYNC_CONCURRENCY_VALIDATION=PARTIAL
GPS_V4_CONTRACT_VALIDATION=PASS_LAB
LEGACY_CLIENT_COMPATIBILITY=PARTIAL
LEGACY_BACKEND_BEHAVIOR=PASS_LAB_FAIL_CLOSED
BACKEND_DEPLOYMENT_DEPENDENCY=BLOCKED
GPS_WATCHDOG_INTEGRATION=PARTIAL
GPS_PROVIDER_RECOVERY_LAB=PARTIAL
COMMERCIAL_EVIDENCE_INTEGRITY=PASS_LAB
STORAGE_QUOTA_SAFETY=PARTIAL
UPDATE_RECOVERY_READINESS=PARTIAL
CORPORATE_REGRESSION=PASS_LAB
PERSONAL_REGRESSION=PASS_LAB
MOTO_G06_FIELD_VALIDATION=PENDING_FIELD
W7_PILOT_READINESS=BLOCKED
V108_DISTRIBUTION_READINESS=BLOCKED
SPEC06_ISOLATION=PASS_LAB
OPERATIONAL_ISOLATION=PASS_LAB
APK_V108_RELEASE_PUBLISHED=NO
APK_V108_INSTALLED=NO
DEVICE_UPDATE_AUTHORIZED=NO
MDM_MODIFIED=NO
SPEC06_MODIFIED=NO
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
W7_STARTED=NO
W8_STARTED=NO
```

**Paso hacia W7:** usar 1.0.7.9/16 como base instalada verificada, obtener firma candidata compatible y máximo versionCode publicado, y preparar backend v4 y Android descartable para validar in-place/KeyStore/ACK/Doze. Luego se requerirá autorización explícita para candidata definitiva y Moto G06. El [protocolo físico](field-test-plan.md) está preparado y no se ejecutó.

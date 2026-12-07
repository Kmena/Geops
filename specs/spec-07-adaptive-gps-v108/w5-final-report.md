# SPEC-07 W5 — Recuperación temprana del proveedor GPS, cierre de laboratorio

**Estado:** `SPEC07_W5_PARTIAL_LAB`. **Rama:** `codex/spec07-adaptive-gps-v108`. **Base:** `dec61f18018e37b4552ce0b764bc722280688959`. El watchdog y sus decisiones se prueban con tiempo monotónico simulado; ni la recuperación efectiva de un fix ni los umbrales se han calibrado en Moto G06.

## Arquitectura y umbrales

`ProviderWatchdog` mide tiempo desde el último fix válido usando `elapsedRealtime`; mantiene por separado último callback, último fix válido, última persistencia y último intento de recuperación. Un callback inválido/antiguo, Alive, ACK o renovación de listener no reinicia el gap. A **120 s** emite advertencia, a **180 s** solicita renovar el listener, a partir de **300 s** ensaya proveedor alternativo si no apareció fix válido y a **600 s** emite alerta crítica. El cooldown crece de 120 a 240 y máximo 300 s; una secuencia agotada no desactiva permanentemente la captura. Los umbrales son provisionales.

`TrackingController.recoverListener()` conserva sesión, identidad, cola, referencia de movimiento y política; rechaza recuperación durante pausa de almacenamiento. El timer Corporate verifica autorización vigente, sesión RUNNING, permiso fino y capacidad antes de actuar. Personal mantiene la política de recuperación anterior. `GeopsLocationService` desregistra antes de registrar, usa generación para descartar callbacks tardíos y prueba Fused, GPS_PLATFORM y, durante fallback explícito, NETWORK_PLATFORM si está disponible. Network no presupone Internet; todos los proveedores pasan por validación de calidad/tiempo existente. Tras una lectura válida reciente y vencida la prueba temporal, se intenta regresar al preferido. Una lectura válida posterior solicita sync solo si la red anuncia capacidad INTERNET; sin red conserva pendientes.

El diario diagnóstico acotado registra advertencia, callback ausente, renovación, fallback, cooldown, recuperación y bloqueo por permiso/política/almacenamiento. Alive añade `gps.provider_recovery_state` opcional; no se acreditan visitas ni se interpolan coordenadas durante huecos.

## Evidencia y límites

JUnit simula 120/180/300/600 s, el hueco de **7m42s**, el de **10m17s**, callbacks inválidos, retorno con fix válido, autorización y almacenamiento bloqueados y cooldown. Son decisiones de recuperación, **no pruebas de que Android entregó un fix**. Los builds debug y lint Android se registran en el cierre de ejecución. La ruta física Moto G06, Doze, batería, temperatura, precisión/Network offline y proceso/reboot siguen pendientes en [field-test-plan.md](field-test-plan.md). La regla comercial de 600 s, el filtro >50 m, la evidencia compacta y las políticas W2-R1 no cambiaron.

```ini
SPEC07_W5_STATUS=SPEC07_W5_PARTIAL_LAB
GPS_WATCHDOG_IMPLEMENTATION=PASS_DEBUG_LOCAL
GPS_CALLBACK_MONITORING=PASS_SIMULATED
GPS_VALID_FIX_MONITORING=PASS_SIMULATED
GPS_PROVIDER_RENEWAL=PASS_SIMULATED_DECISION
GPS_PROVIDER_FALLBACK=PARTIAL_LAB_PHYSICAL_PENDING
GPS_PROVIDER_COOLDOWN=PASS_SIMULATED
GPS_RECOVERY_OFFLINE=PARTIAL_LAB_NO_PHYSICAL_FIX
GPS_GAP_7M42S_RECOVERY=ACTION_SIMULATED_FIX_PENDING
GPS_GAP_10M17S_RECOVERY=ACTION_SIMULATED_FIX_PENDING
GPS_RECOVERY_POLICY_COMPLIANCE=PARTIAL_LAB
GPS_STORAGE_SAFETY=PARTIAL_LAB_W2_GATES_OPEN
PENDING_QUEUE_INTEGRITY=PASS_JVM_NO_MUTATION
COMMERCIAL_EVIDENCE_INTEGRITY=PASS_JVM_NO_SYNTHETIC_FIX
CORPORATE_REGRESSION=PARTIAL_LAB
PERSONAL_REGRESSION=PARTIAL_LAB_PREVIOUS_POLICY_PRESERVED
MOTO_G06_FIELD_VALIDATION=PENDING_FIELD
W2_INHERITED_GATES=OPEN
REGRESSION_VALIDATION=PARTIAL_LAB
SPEC06_ISOLATION=YES
OPERATIONAL_ISOLATION=YES
APK_V108_RELEASE_PUBLISHED=NO
APK_V108_INSTALLED=NO
DEVICE_UPDATE_AUTHORIZED=NO
MDM_MODIFIED=NO
SPEC06_MODIFIED=NO
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
W6_STARTED=NO
```

W6–W8 requieren autorización explícita. No se instaló APK ni se intervino dispositivo operativo.

## Cierre de pruebas

El watchdog conserva también la última solicitud GPS mediante reloj monotónico, separada de callback, fix válido, persistencia e intento de recuperación. La suite raíz pasó **190 pruebas** y el build raíz pasó. La regresión JVM del agente pasó. Android Corporate y Personal completaron **24 tests unitarios sin fallos**, builds debug y lint de ambos flavors. El período de prueba del proveedor alternativo usa `elapsedRealtime`, por lo que un cambio del reloj de pared no adelanta el retorno al preferido.

# Diseño de arquitectura (propuesto)

## W4-R2 + W5 — delta de laboratorio

`BatchSync` ofrece `CombinedAliveBridge` opcional solo para v4. `DiagnosticOutbox` prepara el snapshot en su AtomicFile AES-GCM y lo adjunta al JSON GPS sin enviar una segunda solicitud. El servidor valida el snapshot y escribe su recibo con idempotencia propia antes de procesar el batch GPS; devuelve `diagnostic_ack` independiente. Si solo una parte persiste o se pierde la respuesta, cada dominio reenvía sus IDs originales. El endpoint diagnóstico permanece como fallback y para Alive sin lote. `UploadDrainGate` serializa el drenaje del worker y el servicio foreground.

`ProviderWatchdog` es estado monotónico local del proceso. La generación del listener en `GeopsLocationService` evita callbacks de registros antiguos; `recoverListener()` comprueba ventana, sesión y cuota sin tocar identidad ni cola. Fused, GPS y Network comparten el filtro de validez de `TrackingController`; la alternativa es temporal y se intenta volver a Fused tras una lectura válida reciente. `provider_recovery_state` aditivo en Alive distingue advertencia, recuperación, fallback, crítico y bloqueos. Los eventos técnicos se guardan en el diario diagnóstico acotado.

## Adenda W4-R1 — flujo aditivo

`TrackingController` decide `LOCATION`/`EVIDENCE` después de autorizar y evaluar Haversine. `CompactEvidence` guarda once valores originales en un array posicional; `JournalAgentStore.appendEvidence` confirma el registro y `lastValidObservationAtMs` en un único frame AES-GCM. El ACK solo quita IDs confirmados. `BatchSync` mezcla sesiones, trayectoria (tag 0) y evidencia (tag 2) bajo la cabecera v4, sin degradar ante 404/405. La API valida la prueba PoP y el lote, expande tag 2 a `PositionEvent` exacto, exige ancla Corporate MDM continua y confirma en `gps_compact_commercial_evidence`. La vista `gps_visit_observation` une ambas fuentes para SPEC-06, continuidad y diagnóstico. Las consultas de trayectoria del mapa permanecen en `position_event`. La vista construye `geography` desde latitud/longitud sin índice GiST para la evidencia compacta; su costo a escala requiere medir. El worker comercial solo puede ejecutarse en base sintética descartable.

## Adenda W3 — flujo implementado y gate

`TrackingController` valida autorización, sesión, tiempo y coordenadas; `MovementFilter` calcula Haversine contra `AgentState.movementReference`. `JournalAgentStore.appendLocation` confirma en el mismo frame AES-GCM la posición, hora de última observación válida y, cuando corresponde, la nueva referencia. Un ACK/compactación elimina únicamente pendientes y conserva la referencia en metadata; reapertura reproduce el frame. La ruta de 60 s del proveedor, cola y sync 300 s no cambian. `ProviderRecoveryPolicy` conserva los umbrales v16 pero compara última observación válida para que callbacks inválidos no oculten una pérdida real. La clasificación sombra emite diagnósticos sin coordenadas.

Hasta disponer de un evento compacto de observaciones comerciales que el servidor pueda validar/expandir sin cambiar SPEC-06, cada fix sigue persistido como `LOCATION`. No se puede derivar entrada/salida de geozona arbitraria solo de puntos separados >50 m. El filtro de descarte de trayectoria permanece bloqueado por esta dependencia; W3 no debe interpretarse como completo.

## Adenda W2-R2: pausa y recuperación

`TrackingController` detecta rechazo de persistencia, escribe un incidente cifrado de control y retira el listener. `StoragePauseJournal` usa dos ranuras preasignadas AES-GCM de 4 KiB, ligadas a dispositivo/instalación, con secuencia y sincronización física. `tick()` no registra GPS si `OPEN/RECOVERING`; el worker de subida continúa. Tras ACK, compactación y ocupación <70 % por bytes/registros con reserva física, se persiste `RESOLVED` y el scheduler puede conciliar una nueva ventana. La autorización y permisos se evalúan nuevamente antes de capturar. El snapshot diagnóstico transporta el incidente; su semántica de alerta crítica remota sigue pendiente.

La marca de política Corporate en AndroidKeyStore incluye versiones y digest de la decisión firmada estable. Se consulta al evaluar la autoridad local; el respaldo de checkpoint no puede reactivar una política anterior a la marca. La marca se escribe tras el commit del diario, dejando una ventana de caída explícita. El ACK de aplicación de revocación y cuarentena restringida se definen en documentos W2-R2, sin endpoint operativo todavía.

## Adenda W2-R1: dominios y recuperación

La identidad de dispositivo/instalación y tenant se verifica antes de usar una autorización. La autoridad de captura Corporate es una política firmada por el backend y persistida con su contenido original y firma; no deriva del token API, conexión, estado del GPS ni una bandera local de flavor. El vínculo MDM se constata al emitir la política. La sesión API y TLS solo habilitan transmisión. Personal aplica la política offline/jornada existente. `/v3/device/config` agrega prueba RS256 a la respuesta de esquema 2; `/v2/device/config` conserva la forma estricta previa. La clave privada se configura fuera del repositorio y la clave pública se fija en el build Corporate. Sin ambas no se habilita continuidad persistente.

El checkpoint principal y `checkpoint.bak` cifrado se escriben y verifican antes de conmutar el manifiesto; la recuperación autentica el respaldo y después reproduce el diario. La revocación firmada crea primero un marcador independiente en AndroidKeyStore y luego se persiste en el diario antes de cancelar captura; nunca purga pendientes. El marcador impide reactivar una autorización con versión anterior o igual mediante rollback de archivos. La protección completa contra rollback de políticas no revocatorias y la recuperación de una actualización de política posterior al último checkpoint requieren un piso monotónico/backup adicional; permanecen como gate antes de release. Una actualización interrumpida conserva la autoridad confirmada anterior o falla cerrado.

La ingesta usa la entrega histórica inmutable, revisión y secuencia asociadas a cada evidencia. El dispositivo registra localmente recepción/aplicación y el servidor registra emisión; un ACK de aplicación independiente aún está pendiente. Una entrega de revocación Corporate firmada bloquea la ingesta bajo anclas anteriores de evidencia fechada desde esa emisión; evidencia anterior conserva su evaluación histórica. Los eventos desconocidos durante desconexión requieren conciliación auditada. Los rechazados no generan ACK que borre la cola. El worker comercial sigue separado de autorización de captura y no se activa en operación.

El checkpoint de W2-R1 se escribe como flujo AES-GCM autenticado, con metadatos y registros procesados uno a uno. La verificación completa antecede al cambio atómico de manifiesto; los formatos W2 existentes se leen para migración sin alterar IDs, payloads ni timestamps. La reserva de espacio y los dos límites de cuota se comprueban durante escritura.

## Componentes

```mermaid
flowchart LR
  Android[Proveedor Android/Fused] --> C[Motor de captura]
  C --> V[Validador de tiempo y calidad]
  V --> M[Clasificador movimiento/permanencia]
  M --> S[Cola cifrada y referencia persistente]
  S --> T[Motor de transmisión]
  N[Monitor de conectividad] --> T
  R[Watchdog del proveedor] --> C
  R --> T
  H[Estado y heartbeat] --> S
  S --> H
  T --> API[API GPS/diagnóstico]
  API --> ACK[ACK de IDs persistidos]
  ACK --> S
  API --> DB[(PostgreSQL/PostGIS)]
  DB --> COM[SPEC-06 evaluación comercial]
  DB --> MAP[SPEC-06 mapa]
```

Captura y transmisión tienen ejecutores y ciclo de vida separados. La escritura de un fix requiere una transacción local breve; el envío toma snapshot de IDs y payloads, libera el bloqueo de cola, hace I/O de red y aplica ACK en otra transacción. Un fallo de red no pausa el listener. La política de autorización y la identidad siguen siendo entradas comunes, pero no un bloqueo de red común. El JobScheduler existente conserva el drenaje y sweep; cambios de red crean disparos idempotentes.

## Persistencia W2

El runtime Android usa `JournalAgentStore`: el ciphertext v1 se migra con la clave AndroidKeyStore existente a un checkpoint AES-GCM v2 verificado; un manifiesto atómico selecciona la generación. Captura agrega un frame cifrado por posición y actualiza metadatos sin reescribir todos los payloads. Segmentos y checkpoints permiten replay tras proceso muerto, tail parcial y compactación verificada. Los IDs confirmados se retiran solo mediante `updateWithAck` después de validar respuesta durable del servidor. El legado se conserva durante W2; una vuelta a APK antigua requiere migración inversa/conciliación. Capacidad y autorización son separadas: almacenar 30 días de pendientes no habilita 30 días de nueva captura.

## Estados independientes

```mermaid
stateDiagram-v2
  state Captura {
    [*] --> SinCallback
    SinCallback --> GPSValido: fix válido y persistido
    GPSValido --> LecturaInvalida: callback rechazado
    GPSValido --> SinCallback: vence frescura
    LecturaInvalida --> GPSValido: fix válido
    SinCallback --> Recuperando: watchdog
    Recuperando --> GPSValido: fix válido
    Recuperando --> ProveedorNoDisponible: falla/proveedor apagado
    ProveedorNoDisponible --> Recuperando: proveedor habilitado
  }
```

Movimiento: `UNKNOWN` hasta un fix cualificado; después `MOVING` cuando supera 50 m desde referencia o `NO_SIGNIFICANT_DISPLACEMENT` mientras llegan fixes válidos recientes. Si caduca la frescura GPS vuelve a `UNKNOWN`. Transmisión: `SYNCED/PENDING/SENDING/OFFLINE/RETRYING/ERROR`, derivada de cola, red, trabajo y ACK. Comunicación del servidor: `RECENT/STALE/NOT_OBSERVED` por hora de recepción, sin inferir apagado. Ningún estado de comunicación transforma movimiento.

## Secuencias

```mermaid
sequenceDiagram
  participant GPS as Proveedor
  participant C as Captura
  participant Q as Cola cifrada
  participant T as Sync
  participant API as API
  GPS->>C: callback (timestamp original)
  C->>C: autorización, calidad, movimiento/geozona
  C->>Q: escritura atómica de evidencia + referencia
  Q-->>C: persistido
  Note over C,T: Captura sigue durante red ausente
  T->>Q: snapshot de pendientes
  T->>API: lote con IDs estables
  API-->>T: ACK de IDs persistidos
  T->>Q: confirmar solo IDs reconocidos
```

```mermaid
sequenceDiagram
  participant N as Monitor red/GPS
  participant G as Gate de sync
  participant J as JobScheduler
  participant Q as Cola
  N->>G: red utilizable o GPS recuperado
  G->>G: consolidar, cooldown, una operación por identidad
  G->>J: solicitar trabajo pronto
  J->>Q: recuperar backlog por lotes
  Note over J,Q: scheduler sujeto a restricciones Android
```

No hay garantía de callback cada 60 s ni ejecución exacta cada 600 s. La visibilidad, batería, Doze y políticas MDM se medirán en campo.

## Delta de arquitectura W3-R1 + W4

`client-catalog.ts` es el único escritor de `client_geofence_revision`: valida >=60 m antes de insertar, conserva revisión histórica y ofrece límite a Web. En Android, la política firmada proporciona `sync_interval_s`; las políticas MDM nuevas usan 600 s. `TransmissionJitter` deriva un desfase SHA-256 de identidad de instalación, acotado a 60 s, únicamente para la cadencia normal; un retorno de red puede adelantar el drenaje. `UploadDrainGate` mantiene un solo drenaje de cola por proceso y `BatchSync` aplica backoff con jitter, respetando `Retry-After`. El diagnóstico autenticado agrega `signal_kind=ALIVE` y conserva idempotencia por instalación/boot/secuencia; no entra en `position_event`. Para red con INTERNET sin VALIDATED, el servicio foreground intenta como máximo una consulta de política autenticada por 600 s; solo una respuesta válida permite el drenaje temprano. La evaluación comercial y el worker SPEC-06 siguen en el servidor. El codec compacto, su ACK y el filtro real continúan como gates abiertos.

El backend ofrece también `/v4/device/gps/batches` con campos compartidos por lote y tuplas de posición; la verificación PoP cubre el cuerpo original. El parser expande a v3 antes de la ingesta, de forma que cada fix conserva valores, digest, autorización, idempotencia y ACK. Android Corporate MDM continuo usa v4 para capturas nuevas; Personal y las colas históricas conservan la versión previa. La ruta v4 requiere backend compatible antes de rollout Android. Este wire no sustituye el diario compacto comercial durable ni sus pruebas de equivalencia SPEC-06, por lo que el filtro sigue desactivado.

# Diseño de arquitectura (propuesto)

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

# SPEC-06 W6-R1 · Auditoría de carga GPS

## Qué medía W6

W6 inició hasta 100 solicitudes por oleada a los 0, 1, 3 y 4 segundos teóricos. Antes de esperar el siguiente instante aguardó todos los ACK de la oleada anterior. En el registro sin ajuste, la fase de 50 dispositivos duró 31–61 s y la de 100 duró 57–72 s. En el registro ajustado, la fase con worker de 50 tardó 80 s. El p95 medía desde la llamada a `fetch` hasta la lectura del ACK. La demora anterior a `fetch` quedaba fuera y la oferta disminuía cuando el servidor tardaba más. Este sesgo es *coordinated omission*. Las oleadas simultáneas también sobrerrepresentaban reconexiones en el escenario ordinario.

Cada dispositivo enviaba cuatro solicitudes firmadas con 4, 4, 3 y 2 eventos. Once eventos nuevos incluían una posición tardía en el tercer lote. La cuarta solicitud reenviaba dos eventos con un nuevo identificador de lote. El validador exigía ACK completo, disyunción de aceptados y duplicados, y la misma cantidad de eventos nuevos en PostgreSQL. El cliente HTTP utilizaba el dispatcher de `fetch` de Node y un timeout de 120 s por solicitud. No reintentaba solicitudes fallidas. Los reenvíos intencionales verificaban idempotencia. [W6 original](../../output/spec06-w6/gps-load.json) · [W6 ajustado](../../output/spec06-w6/gps-load-tuned.json).

## Qué se ejecutó en R1

Se mantuvieron contrato V1, PoP, orden por dispositivo, payload y reenvíos. Las ofertas se crean a partir de un reloj monotónico, con un intervalo de 50 ms entre dispositivos y un mínimo de 500 ms entre oleadas. Se conserva el orden de envío individual para que un reenvío no adelante al evento nuevo. La demora de esa espera se registra contra la oferta original. El cliente mantiene hasta 128 sockets HTTP y distingue espera del socket, apertura TCP y reutilización. Al cumplir el tiempo de espera de una solicitud HTTP se la considera fallida. Las fases informan cantidad de solicitudes confirmadas, posiciones nuevas y reenvíos, y comprueban el recuento real en BD.

| Fase | GPS | Worker | Consultas de mapa | Oferta |
| --- | --- | --- | --- | --- |
| A | Firmado | Apagado | 0 | Espaciada |
| B | Firmado | Activo | 0 | Espaciada |
| C | Firmado | Activo | 5 supervisores | Espaciada |
| D | Firmado | Activo | 5 supervisores | Tercera oleada simultánea |

Se repite dos veces cada fase para 1, 10, 25, 50 y 100 dispositivos. A/B alterna el orden por repetición. C y D consultan 5.000 sedes y el recorrido de referencia de 100.000 posiciones desde el mismo proceso de carga. El worker usa dos conexiones y un presupuesto de 100 posiciones y un trabajo por tick. El benchmark corto programa un tick cada segundo y usa un debounce de 1 s para provocar solapamiento. El soak usa 5 s entre ticks y debounce de 60 s. Esto permite estudiar saturación en la matriz corta y observar la cadencia prolongada por separado.

La oferta espaciada es de hasta 20 solicitudes/s y 65 eventos/s con ≥10 dispositivos. Se ofrecen hasta 55 eventos nuevos/s y 10 reenvíos/s. El throughput efectivo divide los ACK procesados o posiciones persistidas por el tiempo desde el primer instante ofrecido al último grupo completado. Una fase de un dispositivo aporta cuatro ACK y se presenta por mediana y máximo. Se usa rango entre repeticiones y no se combina un p95 de una fase con otro como si fueran muestras crudas de una misma ejecución. El p95 se publica a partir de 20 observaciones y el p99, de 100.

## Perfil y límites

Windows dispone de 8 procesadores lógicos y 25.603.264.512 bytes de RAM. Docker Desktop usa WSL 2 y reportó 8 CPU y 12.463.390.720 bytes de RAM. PostGIS 18/3.6 se limita a 1 CPU y 1 GiB. El generador, Fastify y el worker de la matriz viven en el mismo Node de Windows. El pool de API admite 12 conexiones, el worker 2 y el observador 1. Las métricas de Node abarcan el proceso compartido y no permiten atribuir toda su CPU al worker. En TCP loopback no se incluye la latencia móvil, TLS, proxy ni retransmisiones de red de campo.

- `ack_ms` va desde el inicio del HTTP a la lectura del cuerpo. `offered_to_ack_ms` agrega la espera del generador y la preparación de la prueba firmada. `response_headers_ms` y `body_ms` separan cabeceras y cuerpo.
- `api_ms` abarca el handler y la respuesta de Fastify. Autenticación, quota, adquisición de conexión, SQL, commit y serialización son etapas parcialmente superpuestas. No se suman sus percentiles. La espera de pool acumula más de una adquisición por solicitud.
- Las consultas de PostgreSQL se agrupan por tabla u operación, sin guardar texto SQL ni parámetros. El muestreo registra conexiones, solicitudes esperando pool, bloqueos, RSS, ticks y cola del worker. Los deltas de buffers, filas y WAL tienen granularidad de base de datos y también incluyen el trabajo concurrente.
- La primera ejecución falló en la instrumentación del contexto de la solicitud. Se corrigió la propagación antes de conservar la referencia. En la referencia, la atribución de algunos callbacks de `pg.Pool.query` se pierde con colas muy profundas. La candidata conserva el contexto explícitamente al adquirir la conexión. La comparación de consultas por lote que sustenta el cambio usa `gps_effective_session`, ejecutada dentro de la transacción y medida en ambos casos. El conteo agregado de SQL asíncrono de la referencia a 100 dispositivos se interpreta como mínimo observado.

## Qué justificó el cambio

1. A 100 dispositivos, esperar conexiones dominó el tiempo de API. En la segunda fase A, p95 fue 11,72 s acumulados esperando pool y 13,22 s en la API. Al mismo tiempo se muestrearon hasta 88 solicitudes esperando conexión. El p95 de oferta a ACK fue 32,33 s. El cliente podía agendar otra solicitud para el mismo dispositivo antes de que terminara la anterior.
2. PostgreSQL fue el recurso compartido. En la misma fase, p95 de commit fue 0,56 s y el de SQL acumulado, 0,68 s. Dentro de la autenticación y la cuota hay escrituras durables que participan en la misma contención. API y worker usan pools propios y siguen compartiendo un PostGIS limitado a 1 CPU. La medición identifica espera y costo de escrituras. La atribución fina entre flush, planificación de CPU y almacenamiento de Windows queda pendiente.
3. La dependencia de sesión se releía durante la verificación previa y nuevamente al insertar cada posición. En cada lado de 10 dispositivos se observaron 240 lecturas de `gps_effective_session` para 40 solicitudes. La candidata reutiliza por `client_session_id` las filas ya bloqueadas, dentro de la misma transacción V1. Conserva la adquisición inicial y los controles de tenant, vínculo, sesión, captura, ventana, estado y duplicados. El cambio no afecta lotes de sesión ni el camino mixto V2. No se modifican ACK, frecuencia, APK, presupuesto de worker, índices ni esquema.

## Reproducción

```powershell
pwsh -NoProfile -File scripts/run-spec06-w6-load.ps1 -R1 -Tuned -Mixed -Targets '1,10,25,50,100' -Rounds 2
```

El archivo [benchmark-before.json](../../output/spec06-w6-r1/benchmark-before.json) conserva la referencia anterior a la optimización. Guardar cada ejecución con un nombre propio antes de repetir. La matriz corta mide el drenaje de una entrada finita. La carga sostenida requiere una ventana en la que se mantenga la tasa y se observe la pendiente del backlog.

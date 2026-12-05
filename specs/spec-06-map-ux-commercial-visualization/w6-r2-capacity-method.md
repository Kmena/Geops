# SPEC-06 W6-R2 · Metodología de capacidad

## Configuración GPS revisada

Los sabores `corporate` y `personal` comparten el agente y el transporte. La variante corporativa requiere un intervalo de captura de **60 s**. La personal recibe el intervalo de la política autorizada. El valor inicial de política del backend y el editor web es **60 s de captura y 300 s de sincronización**. El agente lee ambos campos por separado y usa **300 s** como respaldo para programar la subida cuando falta el valor de sincronización. La política permite configurar sincronización entre 60 y 900 s. La referencia de 60 s del propietario se usa como captura en laboratorio. La política efectiva publicada y almacenada en los teléfonos operativos no se consultó. [Sabores APK](../../apps/android-app/build.gradle.kts) · [Validación del agente](../../apps/android-agent/src/main/kotlin/com/geops/agent/PolicyEngine.kt) · [Programación de subida](../../apps/android-agent/src/main/kotlin/com/geops/agent/PendingUpload.kt) · [Valores de política](../../apps/api/src/gps-policy-service.ts).

El agente intenta leer `/v2/device/config`. Una política de esquema 2 genera posiciones en el formato de subida **v3**. El agente conserva **v2** para posiciones con la evidencia de reloj del contrato anterior. El lote mixto agrupa una sesión, admite hasta 100 eventos y 256 KiB y usa un UUID determinista de los IDs ordenados del lote. La cola retiene posiciones y fechas de captura hasta recibir un ACK válido. Ante pérdida del ACK, el reintento usa los mismos eventos y, si el lote se mantiene, el mismo UUID con un nonce PoP nuevo. El primer backoff de transporte es de 2 s. La agenda Android usa un trabajo con conectividad. La ejecución física depende del sistema operativo. [Selección de versión](../../apps/android-agent/src/main/kotlin/com/geops/agent/TrackingController.kt) · [Transporte, lotes y retry](../../apps/android-agent/src/main/kotlin/com/geops/agent/BatchSync.kt).

## Matriz reproducible

| Escenario | GPS | Supervisores | Sedes | Ventana por variante | Worker |
| --- | ---: | ---: | ---: | ---: | --- |
| Nominal | 25 | 3 | 650 | 15 min | Apagado y activo |
| Crecimiento | 50 | 5 | 2.000 | 10 min | Activo |
| Estrés informativo | 100 | 5 | 5.000 | 10 min | Activo |

Cada escenario se ejecuta con fases de envío distribuidas sobre los 300 s y con envío sincronizado. La ventana comienza con un lote ya acumulado en la cola sintética. Cada teléfono transmite un lote de cinco capturas por ventana de cinco minutos, con un ajuste para retener una posición tardía hasta la segunda transmisión en uno de cada cinco teléfonos. Los siguientes envíos respetan la cadencia real de **300 s**. Los timestamps sintéticos recrean intervalos de captura de **60 s**. La matriz activa usa el contrato v3. El smoke comprueba además v2. El generador usa temporizadores monotónicos y registra su espera por separado del inicio HTTP y de la latencia del servidor. El p95 se calcula desde 20 ACK y el p99 desde 100. Los reenvíos deliberados aparecen por separado.

Los supervisores cargan todas las páginas del catálogo al inicio, y después consultan la vista previa y el contexto comercial cada minuto. Uno consulta un recorrido histórico de una jornada de ocho horas, con 480 posiciones. Se consulta también una semana de asignaciones con la API de cumplimiento. El recorrido sintético de 100.000 posiciones ya quedó cubierto en R1. Ambos lados del nominal usan igual número de dispositivos, política, tamaño del catálogo y consultas. Se invierte el orden de encendido del worker en la variante sincronizada. Cada fase del runner corregido crea identidades sintéticas propias y preserva el historial inmutable de las fases anteriores. La cola efímera se inicializa entre fases después de registrar su estado final.

La simulación de reconexión ensaya los nueve cruces de 5/10/25 dispositivos y 5/15/30 minutos. Acumula un evento sintético por minuto de desconexión y mide con reloj real desde la oferta del lote al ACK y hasta el drenaje comercial. Los minutos de desconexión se representan en las capturas y no se utilizan como tiempo de espera antes de medir el envío. El máximo requiere **750 posiciones** de los 25 desconectados, más tres dispositivos de control que conservan su siguiente envío regular. En los cruces de cinco y diez desconectados se usa el resto del grupo nominal como control. Se pierde de forma deliberada un ACK por cruce para verificar el mismo recibo tras el backoff. El ensayo coteja ID, dispositivo, fecha de captura y evidencia de reloj de cada evento persistido.

El API usa el pool de la aplicación con cinco conexiones y los timeouts vigentes. El worker se ejecuta en otro proceso con dos conexiones, 100 posiciones por barrido, un trabajo por ciclo, cinco segundos entre ciclos y consolidación de 60 s. El runner mide CPU y memoria de ambos procesos por separado y CPU/memoria de PostGIS con Docker. PostGIS se limita a 1 CPU y 1 GiB, con una imagen local y una base desechable por ejecución. Se registra cola, antigüedad, intentos, escaneos, trabajos terminados y evaluaciones de 600 s. Se espera el drenaje del worker después de la ventana GPS y se mide por separado. En las fases con worker apagado, las capturas permanecen persistidas y pendientes de un posible escaneo. La calibración comercial sigue reservada para evidencia física autorizada.

```powershell
pwsh -NoProfile -File scripts/run-spec06-w6-r1-soak.ps1 -CapacityPlan all
```

El wrapper usa una solicitud temporal de energía durante el laboratorio y la libera al salir. Los registros de matriz y energía quedan bajo `output/spec06-w6-r2`. El modo `smoke` usa una desconexión sintética corta para verificar los contratos y el drenaje antes de medir. Los modos `nominal`, `growth-stress` y `reconnection` permiten repetir cada grupo independientemente. El primer ensayo completo terminó el par distribuido y se detuvo al preparar la fase sincronizada por la protección del historial inmutable. El modo explícito `remaining` completa la comparación sincronizada, reconexiones y escalas de 50 y 100 con el runner corregido. Se conserva la evidencia R1 de integridad, resiliencia, restauración, rollback y 120 minutos continuos. [Cierre W6-R1](w6-r1-lab-report.md).

Las primeras ejecuciones limitaron el envío a tres intentos y verificaron el reenvío deliberado con un intento. El runner actualizado permite hasta seis intentos de transporte, incluida la verificación del recibo tras perder el ACK, y conserva la evidencia de escritura si falla el reenvío. El modo `recheck` registra la repetición por separado y recibe casos explícitos en `-CapacityCases`. Las reconexiones usan `reconnection-<dispositivos>-<minutos>`. Para carga regular se usa `<escenario>-<dispositivos>-<modulación>-<estado>`, como `stress-100-synchronized-on`.

```powershell
pwsh -NoProfile -File scripts/run-spec06-w6-r1-soak.ps1 -CapacityPlan recheck -CapacityCases 'reconnection-10-30'
```

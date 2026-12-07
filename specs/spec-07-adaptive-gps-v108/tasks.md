# Plan por waves

## W7-A — recuperación del mecanismo original de firma (7 diciembre 2026)

- [x] Identificar el comando Docker/Gradle y almacén debug persistente de SPEC-04, el ajuste local 1.0.7.9/16 y el APK histórico idéntico al instalado.
- [x] Verificar package, versiones, certificado y esquemas de firma de v15 y v16 con `aapt` y `apksigner`.
- [x] Localizar copias idénticas del almacén original sin copiarlas, modificarlas ni exponer credenciales.
- [x] Compilar Corporate debug local con el almacén histórico montado en lectura y confirmar certificado SHA-256 idéntico al instalado; no apto para actualizar por código 14.
- [ ] Confirmar máximo versionCode publicado o reservado en ManageEngine antes de asignar 17; Git y GitHub no prueban ese inventario.
- [ ] Preparar backend v4 y ensayo in-place en laboratorio durante W7-B autorizado; no ejecutados en W7-A.

Detalle y gates en [w7-a-signing-recovery-report.md](w7-a-signing-recovery-report.md). W7-B/C/D no comenzaron.

## W6 — integración y actualización segura (7 diciembre 2026)

- [x] Auditar identidad, versión/firma debug, backend v4, diario/KeyStore en fuente y gates heredados; registrar matriz de pendientes en [w6-integration-report.md](w6-integration-report.md).
- [x] Ensayar en JVM respuesta HTTP perdida después de commit remoto, reapertura AES-GCM, replay idempotente y 404 v4 sin downgrade; repetir continuidad Corporate/Personal y pausa de almacenamiento.
- [x] Actualizar [upgrade-safety-plan.md](upgrade-safety-plan.md), [field-test-plan.md](field-test-plan.md) y trazabilidad sin cambiar parámetros de captura.
- [x] Inspeccionar por ADB la APK Corporate realmente instalada: 1.0.7.9/versionCode 16, package y certificado verificados; copia local y SHA-256 registrados sin tocar datos de app.
- [ ] Validar firma candidata idéntica, máximo versionCode publicado e in-place desde 1.0.7.9: debug local 1.0.7.7/14 tiene firma distinta.
- [ ] Instrumentar AndroidKeyStore, proceso/reboot, outbox/ACK, concurrencia y Doze: el Moto G06 solo se usó para lectura de APK; W6 no autoriza instalar. No hay AVD, system image ni `/dev/kvm`.
- [ ] Cerrar gates W2 heredados y validación física Moto G06 antes de piloto/distribución.

W6 termina `SPEC07_W6_PARTIAL_LAB`. W7/W8 no comenzaron; el código de producción y SPEC-06 permanecen intactos.

## Ejecución W4-R2 + W5 (7 diciembre 2026)

- [x] Auditar endpoint Alive, v4, outbox, PoP, scheduler y ACK; conservar contratos legacy.
- [x] Implementar campo Alive opcional, recibos independientes y ruta Alive-only existente.
- [x] Implementar watchdog monotónico y umbrales iniciales 120/180/300/600 s.
- [x] Añadir renovación con cooldown y fallback Fused → GPS → Network con listener por generación.
- [x] Añadir estado de recuperación y eventos diagnósticos acotados.
- [ ] Verificar todas las rutas Android de ACK perdido, proceso terminado y concurrencia de disparadores en emulador/físico.
- [ ] Calibrar umbrales, energía, Doze y proveedores en Moto G06 exclusivo de laboratorio.
- [ ] Cerrar gates W2 heredados y validar actualización in-place/MDM antes de release.

W6–W8 no están autorizadas; no instalar APK ni modificar SPEC-06, staging, producción o dispositivos operativos.

## W3 autorizado — ejecución incremental de laboratorio

| Bloque | Resultado actual | Pendiente |
|---|---|---|
| A/B/C/D | Auditoría de flujo, Haversine >50 m, calificación <100 m, referencia cifrada y prueba de ACK/reapertura | Contrato de política configurable y reducción real de trayectoria |
| E/F | Clasificación sombra y frescura local de observación válida; recovery v16 por callback conservado | Matriz de GPS ausente/reinicio/Android físico y remoto |
| G/H | Originales `LOCATION` y cola/ACK conservados | Evento compacto, ingesta versionada, equivalencia SPEC-06/geozonas |
| I/J/K/L | Baseline y proyección sombra, regresión JVM/Android | Reducción real, memoria/CPU/RSS/bytes/escrituras, matriz completa |

El filtro no se activa mientras el bloque G esté abierto. W2 sigue `PARTIAL_LAB`; W4, release y despliegue no están autorizados. La tabla histórica W3 inferior refleja el plan anterior y queda supersedida por esta autorización.

## W2-R2 autorizado — estado de ejecución

| Bloque | Estado verificado / restante |
|---|---|
| A | Pausa cifrada, listener retirado y recuperación por ACK/<70 % implementados; prueba JVM pasó. Falta física/Android e interrupciones. |
| B | Incidente local y snapshot/finding backend implementados; alerta crítica de primera clase, ACK de cierre y superficies pendientes. |
| C | Piso AndroidKeyStore para políticas no revocatorias implementado; ventana de commit y doble falla pendientes. |
| D–E | ACK de aplicación y cuarentena restringida documentados; implementación pendiente. |
| F | Eliminada copia completa de checkpoint en verificación y mapas/listas de actualización; benchmarks repetidos pendientes. |
| G–K | Build debug y regresión JVM parcial; PostGIS, matriz completa, Moto G06 y MDM pendientes. |

No iniciar W3 ni promoción operativa a partir de esta tabla.

## W2-R1 autorizado (sin promoción operativa)

| Bloque | Entrega y verificación | Estado |
|---|---|---|
| A–E | Prueba firmada Corporate, política principal/respaldo, revocación durable, contrato e ingesta histórica, aislamiento Personal | `PASS_LAB` funcional; anti-rollback completo, ACK de aplicación y conciliación restringida pendientes |
| F | Compactación por flujo y matriz 100–100 000 con 512 MiB; memoria, latencia, disco, CPU, recuperación y concurrencia | `PASS_LAB` sintético; margen de heap estrecho, pico temporal de 54 000 medido; pico de 100 000 y Moto G06 pendientes |
| G–H | Digests/IDs históricos; matriz temporal y de fallos Corporate/Personal; conciliación sin descarte | `PASS_LAB` sintético; revisión de evidencia ambigua pendiente |
| I | Inspección de APK y procedimiento in-place no destructivo; sin versionCode final | Pendiente de evidencia externa verificable |
| J | Regresión SPEC-05/06, GPS v16, W1/W2, API/PostGIS, builds y worker sintético | `PASS_LOCAL_WITH_LIMITS`; dashboard repetido sin carga Android pasó, CI remoto y dispositivo pendientes |

W2-R1 no autoriza W3, despliegue, ManageEngine ni intervención en dispositivos o datos operativos. Una simulación temporal no equivale a 30 días físicos; resultados JVM/emulador no prueban Moto G06.

| Wave | Entrega | Gate de salida |
|---|---|---|
| W0 | auditoría, arquitectura, contratos, trazabilidad, actualización/campo | commit documental y decisiones abiertas visibles |
| W1 | consolidar SPEC-06 y GPS v16 con baselines independientes, integración trazable y regresión de laboratorio | cero regresiones nuevas, cola intacta, datos/migraciones compatibles y muestra de 25 dispositivos |
| W2 | persistencia cifrada incremental, capacidad offline de 30 días, migración y recuperación de pendientes | IDs/payloads/timestamps íntegros, 43 200 nominales + margen, ACK y almacenamiento lleno seguros |
| W3 | sync 600 s, recuperación red/GPS, lotes, fase/jitter/backoff; movimiento >50 m y permanencia solo tras redefinir alcance y aprobarlo | ACK parcial y backlog sin duplicar; equivalencia de evidencia SPEC-06 para cualquier filtro |
| W4 | heartbeat 600 s, API/estados/Web y compatibilidad comercial | estados/frescura separados y contratos aprobados |
| W5 | watchdog y proveedor alterno, cooldown/diagnóstico | huecos y recuperación calibrados Moto G06 |
| W6 | migración, actualización in-place, capacidad, rendimiento, seguridad, CI | identidad/claves/pendientes íntegros, API y PostGIS reales |
| W7 | candidata v1.0.8 firmada, piloto ManageEngine, 48 h física | evidencia integral y autorización específica |
| W8 | revisión, aprobación explícita, promoción/monitoreo y recuperación | gate operativo firmado |

W1 cerró `SPEC07_W1_PASS_LAB`. W2 cerró `SPEC07_W2_PARTIAL`: capacidad sintética 54 000, migración, integridad, recuperación y regresión local pasaron; autorización offline v2, firma/upgrade MDM y perfilado físico quedan abiertos. El propietario autorizó W2 **solo para almacenamiento, capacidad, migración y sus regresiones** en `codex/spec07-adaptive-gps-v108`; el filtro >50 m y la transmisión 600 s quedan fuera de W2. La autorización offline vigente no se amplía. Ningún cambio en main, ramas fuente ni promoción SPEC-06 desde esta rama. W3 requiere autorización separada.

El párrafo anterior registra el cierre histórico de W2. La autorización W2-R1 al inicio de este documento amplía exclusivamente la continuidad Corporate MDM verificada; no cambia Personal ni habilita W3.

## Ejecución W4-R1 (7 diciembre 2026)

- [x] Almacenamiento AES-GCM `EVIDENCE` con ACK por observación, tag 2 v4 y tabla PostGIS separada.
- [x] Filtro >50 m activado para Corporate debug con política firmada; Personal y legacy conservados.
- [x] Vista comercial y lectura por evaluadores SPEC-06, continuidad y diagnóstico.
- [x] Alive diagnóstico ampliado con conteo de evidencia pendiente; sin trayectoria artificial.
- [x] Migración limpia 0046 y regresión GPS mixta sintética.
- [x] Demostrar ingesta tag 2 bajo política Corporate firmada y rechazo no Corporate en PostGIS sintético.
- [x] Demostrar equivalencia de visita/extra visita del fixture SPEC-06 R2 en PostGIS: 27/27 por variante.
- [ ] Consolidar Alive diagnóstico y evidencia en una solicitud con reducción HTTP demostrada.
- [ ] Reducir registros totales y escrituras físicas sin perder durabilidad.
- [ ] Perfil de memoria/energía, carga de ingesta 25/50/100 y Moto G06 de laboratorio.
- [ ] Cerrar gates W2, firma/MDM, actualización in-place y W5 solo con autorización separada.

## Ejecución W3-R1 + W4 (7 diciembre 2026; estado histórico)

- [x] Radio mínimo API/Web 60 m, predeterminado 100 m; auditoría SQL y migración sintética por nueva revisión.
- [ ] Evidencia comercial compacta durable e igualdad exacta SPEC-06. El wire v4 de sesiones/posiciones y su productor Corporate están probados sintéticamente, pero el almacenamiento sigue usando una `LOCATION` completa por fix y no existe tipo comercial.
- [ ] Activación del filtro >50 m y medición real de trayectoria, registros, almacenamiento y red.
- [x] Valor nominal 600 s para política Corporate MDM nueva y editor de nuevas políticas; políticas firmadas previas se conservan.
- [x] Alive tipado mediante diagnóstico autenticado y periódico Corporate, sin crear `position_event`.
- [x] Desfase estable de 60 s, backoff con jitter, `Retry-After` y gate existente.
- [ ] Probar recuperación física de Wi-Fi sin VALIDATED y medir cadencia real bajo Doze.
- [ ] Integración de evidencia comercial compacta y Alive en un único request; el v4 actual solo comparte metadatos de sesiones/posiciones.
- [ ] Capacidad 25/50/100, reducción HTTP y energía con fixtures equivalentes.
- [ ] Gates W2, firma/MDM y Moto G06; no iniciar W5.

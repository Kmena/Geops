# SPEC-07 W2-R1 — informe de laboratorio

**Estado:** `SPEC07_W2_R1_PARTIAL_LAB`. La autorización Corporate firmada, la ingesta histórica y la compactación por flujo resuelven los dos bloqueos reproducidos de W2 en laboratorio. No es una candidata operativa: faltan controles de recuperación/anti-rollback completos, conciliación supervisada de evidencia ambigua y verificación física/MDM. No se autoriza W3 ni despliegue.

## A — autorización Corporate MDM

`/v3/device/config` entrega una decisión Corporate `AUTHORIZE`, `REVOKE` o `NO_CHANGE` con payload JSON original y firma RS256 separada, ligada a dispositivo, instalación, tenant, versión de autorización, asignación y política. Android verifica una clave pública fijada en el build (mínimo RSA 2048). Sin clave pública configurada, ninguna copia adquiere continuidad persistente. Una APK Personal no puede convertirse en Corporate por configuración local. La captura previamente autorizada no caduca por `offline_not_after`, `authorization_until`, fin de política, token API, HTTP genérico o falta de Internet; transmisión sigue con bearer, PoP y TLS. No se extienden tokens locales.

Los escenarios simulados de 12/48 horas y 7/30/35 días, reloj atrasado, reinicio offline, política manipulada, identidad ajena, revocación y nueva autorización pasaron en `corporateContinuityTest`. Personal mantiene el límite de 12 horas y su jornada. Android puede impedir el arranque de un foreground service tras muerte de proceso o reinicio; esa restricción requiere prueba de dispositivo.

## B — persistencia y recuperación de política

El estado cifrado conserva identidad, tenant, payload/firma originales, revisión, decisión, secuencia y horas locales de recepción/aplicación. El checkpoint v3 AES-GCM escribe registros uno por uno, verifica digest antes de conmutar el manifiesto y mantiene `checkpoint.bak` autenticado. Tras daño de la copia principal recupera respaldo y reproduce el diario. El AndroidKeyStore guarda un piso independiente para cada versión de revocación conocida; un rollback de archivos a una autorización anterior o igual no reactiva captura. Migración de checkpoints W2/v1, cortes antes/después de manifiesto y tras `fsync`, conteo y digest pasaron.

**Puerta abierta:** el piso de AndroidKeyStore cubre revocaciones, pero no cada actualización no revocatoria. Si el diario posterior al último checkpoint queda inutilizable, el respaldo no siempre contiene la última política confirmada. Antes de release se necesita un mecanismo transaccional/replicado que preserve la última autorización válida frente a corrupción y evite rollback de cualquier versión conocida sin detener erróneamente una política previa por una actualización fallida. Una rotación de la clave pública fijada en la APK también necesita transición de confianza en ambas claves para conservar políticas anteriores durante un upgrade offline.

## C — revocación y reconexión

Una decisión `REVOKE` debe verificar firma y secuencia; Android graba primero el marcador durable y luego el diario antes de detener nuevas capturas. No borra pendientes. Un 401/403 genérico bloquea transmisión y permite reintentar credenciales/política, pero no equivale a revocación Corporate. La reconexión mantiene IDs, tiempos originales y ACK idempotente. La API conserva la entrega firmada que originó la autorización.

La API rechaza sin ACK una evidencia fechada desde una revocación firmada posterior a su ancla; los eventos anteriores conservan evaluación histórica. La prueba PostGIS con emisión de revocación a los 31 días aceptó evidencia original de 48 horas, 7 días y 30 días y rechazó la de 32 días. Queda pendiente un ACK independiente de recepción/aplicación de revocación y una operación restringida de revisión para la zona ambigua entre emisión y recepción.

## D — contrato e ingesta histórica

La migración `0045` distingue entregas Corporate firmadas; solo esas omiten el límite de `offline_not_after` y el vencimiento finito al evaluar eventos v3. Conserva comprobaciones de dispositivo, instalación, tenant, política/revisión, reloj por boot, coordenadas, precisión e idempotencia. Una asignación supersedida no invalida retroactivamente evidencia bajo la última política conocida. `/v2` conserva su wire estricto y Personal/v1 conserva su vencimiento. OpenAPI documenta el contrato aditivo `/v3`.

## E — Personal

El flavor Personal no carga el verificador Corporate ni el piso AndroidKeyStore. La política local exige `PERSONAL_BYOD`, `WORK_WINDOW`, jornada vigente, 12 horas offline y autenticación para transmitir. La suite Kotlin y las integraciones de contrato/API confirman aislamiento; no se cambió la regla de jornada.

## F — almacenamiento y memoria

Se mantuvieron cuota de 128 MiB, 100.000 registros configurados, reserva física de 64 MiB y alertas 70/85/95/100 %. La causa reproducible del OOM de W2 era materializar todo el checkpoint JSON y cifrarlo de forma monolítica. El flujo v3 limita buffers y conserva AES-GCM, AAD, unicidad de nonce, verificación completa y manifiesto atómico. La prueba anterior con OOM ahora completó 86.400 registros a `-Xmx512m`; también completó 100.000 LOCATION sintéticos.

| LOCATION sintético | 86.400 | 100.000 |
|---|---:|---:|
| Heap máximo permitido | 512 MiB | 512 MiB |
| RSS máximo del proceso | 695 MiB | 701 MiB |
| Directorio cifrado tras compactar | 92,41 MB | 106,96 MB |
| Reapertura | 74,4 s | 272,3 s |
| Compactación | 270,9 s | 238,9 s |
| Persistencia p50/p95/p99 posterior | 23/76/146 ms | Sin muestra: límite lleno |
| Conteo y SHA-256 | Conservados | Conservados |

El perfil conservador de 54.000 registros mezclados (70 % LOCATION, 20 % HEALTH, 10 % SESSION/START_ATTEMPT como proxy de diagnóstico en esta cola) pasó con `-Xmx256m`: pico de heap muestreado 251,5 MiB, RSS 436 MiB, 52,70 MB cifrados tras compactar, 90,3 s de reapertura, 57,3 s de compactación, p50/p95/p99 de 360/614/886 ms y 132,5 MB de escrituras de proceso. El diario de diagnósticos separado no forma parte de esta matriz. El margen de heap fue de apenas 4,5 MiB, insuficiente para extrapolar compatibilidad física de gama baja.

La matriz mixta completa con `-Xmx512m` pasó con conteo y SHA-256 intactos en los siete tamaños. El resultado de 100.000 se refiere exactamente a esta mezcla y a estos tamaños de payload; el límite de bytes o la reserva física pueden detener una mezcla más pesada antes de llegar al límite de registros.

| Registros | Heap pico muestreado MiB | RSS pico MiB | Cifrado tras compactar MB | Reapertura s | Compactación s | p50/p95/p99 persistencia ms | CPU proceso s | Escrituras MB |
|---:|---:|---:|---:|---:|---:|---|---:|---:|
| 100 | 22,9 | 83,1 | 0,10 | 0,05 | 0,42 | 35/669/925 | 1,8 | 0,69 |
| 1.000 | 92,8 | 206,0 | 0,97 | 0,07 | 2,09 | 531/979/1.239 | 4,7 | 2,05 |
| 10.000 | 297,1 | 581,8 | 9,75 | 0,25 | 3,42 | 362/563/721 | 6,1 | 15,19 |
| 43.200 | 501,5 | 632,0 | 42,16 | 1,27 | 45,85 | 363/541/708 | 58,5 | 63,86 |
| 54.000 | 487,8 | 642,9 | 52,70 | 85,43 | 50,59 | 34/79/197 | 295,9 | 132,53 |
| 86.400 | 508,2 | 643,9 | 84,34 | 95,29 | 153,66 | 34/182/217 | 807,1 | 181,13 |
| 100.000 | 501,6 | 646,0 | 97,62 | 97,92 | 184,89 | Sin muestra: límite de registros lleno | 790,0 | 200,52 |

Los picos muestreados son observaciones cada 10 ms, no una cota formal; el mayor deja 3,8 MiB de margen a 512 MiB. La carga y la compactación generan escrituras superiores al tamaño final. Una repetición de 54.000 mixtos midió cada 250 ms un pico temporal de **105,40 MB** durante compactación, frente a 52,70 MB finales; el pico de 100.000 no se midió y la capacidad física Moto G06 sigue abierta. El benchmark mezcló eventos pendientes; ACK y compactación de confirmados se probaron separadamente en las pruebas sintéticas de diario.

El valor heredado `heap_peak_mib` sumaba picos no simultáneos de pools y no representaba el heap máximo instantáneo; la matriz nueva lo denomina `heap_pool_peak_sum_mib` y agrega `heap_peak_sampled_mib`, CPU de proceso, RSS, escrituras físicas y mezcla LOCATION/HEALTH/diagnóstico. Los 100.000 son límite configurado y un caso sintético, **no** capacidad garantizada para cualquier payload o espacio físico. Las duraciones reflejan Docker sobre el host de prueba, no Moto G06.

## G — pendientes existentes

La migración ensayó 0/100/1.000/2.880/10.000 registros y cortes de escritura, con conteo/digest conservados. La cola elimina solo IDs con ACK durable validado; un rechazo o revocación conserva payload, ID, tiempo y wire version. El [procedimiento de conciliación](w2-r1-pending-reconciliation.md) clasifica evidencia válida, rechazada y pendiente de revisión sin falsificar autorizaciones históricas. La operación de revisión restringida aún no existe en la API.

## H — matriz de continuidad

Las pruebas Kotlin cubrieron continuidad temporal, token/consulta fallida, reinicio y cambio de reloj simulados, manipulación, cruce de identidad, revocación, reautorización y falta de autorización. Las pruebas de diario cubrieron corrupción principal, respaldo, migración, espacio lleno y ACK/captura concurrentes. Son simulaciones; no equivalen a 30 días físicos ni prueban todos los estados de Android y radios en Moto G06.

## I — ManageEngine e in-place

No se encontró una APK Corporate anterior verificable en el repositorio. [El plan no destructivo](w2-r1-mdm-in-place-plan.md) define cómo comparar applicationId, versionName/code, certificado, MDM, identidad, claves, política y cola en laboratorio. Historial publicado, APK instalada, firma real, actualización in-place y Moto G06 permanecen `PENDING_VERIFICATION`. No se asignó versionCode final ni se instaló APK.

## J — SPEC-06

Se conservaron posiciones/precisión/timestamps, evaluación de geozonas, trayectorias, jornada y regla comercial de 600 segundos. Captura Corporate y visita comercial siguen separadas. La suite de visitas extra pasó 27 comprobaciones y el worker W5 18 en modo sintético; ningún worker operativo se activó. El dashboard pasó al repetirse sin carga Android concurrente: p95 de 147/146/92 ms para 1/7/31 días. La primera corrida bajo el benchmark Android falló el umbral de 31 días; se conserva ese resultado como límite de reproducibilidad del host.

## CI, compilación y límites

Pasaron: Kotlin Corporate/Personal, diario/criptografía/recuperación/migración, matriz de capacidad mixta 100–100.000 y perfil 54.000 a 256 MiB, API unitarias, integración Corporate firmada y revocación en PostGIS, siete suites GPS, MDM/política y migraciones, Web 91 pruebas, SPEC-06 sintético, OpenAPI, build API/Web, builds y lint debug Android de ambos flavors, lint Biome y escáner de secretos. El build web requiere salir del sandbox Windows para lanzar el proceso hijo de Vite; repetido así pasó. CI remoto no se ejecutó.

## Estado de salida

```ini
SPEC07_W2_R1_STATUS=SPEC07_W2_R1_PARTIAL_LAB
CORPORATE_SIGNED_CONTINUITY=PASS_LAB
PERSONAL_12H_ISOLATION=PASS_LAB
CORPORATE_REVOCATION_FLOOR=PASS_LAB_SIMULATED
CORPORATE_POLICY_ROLLBACK_PROTECTION=PARTIAL
CORPORATE_POLICY_LATEST_BACKUP=PARTIAL
CORPORATE_REVOCATION_APPLICATION_ACK=PENDING
CORPORATE_AMBIGUOUS_EVIDENCE_RECONCILIATION=PENDING
STORAGE_86400_512M=PASS_LAB_SYNTHETIC
STORAGE_100000_MIXED_512M=PASS_LAB_SYNTHETIC
STORAGE_54000_MIXED_256M=PASS_WITH_LOW_HEADROOM
STORAGE_TEMPORARY_DISK=PARTIAL_54000_MEASURED
GPS_PENDING_DATA_INTEGRITY=PASS_LAB
SPEC06_COMMERCIAL_COMPATIBILITY=PASS_LAB_SYNTHETIC
GPS_MDM_UPGRADE_COMPATIBILITY=PENDING_VERIFICATION
MOTO_G06_PHYSICAL_COMPATIBILITY=PENDING_VERIFICATION
REMOTE_CI=PENDING
APK_V108_RELEASE_READY=NO
SPEC07_W3_AUTHORIZED=NO
```

**No se hizo:** instalación/desinstalación, limpieza de datos, modificación de ManageEngine, datos operativos, staging, producción, worker comercial operativo, filtro 50 m, sync 600 s, Alive Signal nuevo ni W3. No hay afirmación de compatibilidad física Moto G06.

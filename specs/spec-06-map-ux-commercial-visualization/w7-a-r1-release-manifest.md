# W7-A-R1 · Manifiesto de ejecución futura

**Candidata de laboratorio `57e62fddab0de45a8378e362d9c49802c59e85f7`**, rama `codex/spec06-w7-a-integrated-release`. Origen de staging `97e1b26f07b92cad8f4377e328075ce5f66893d4`. El destino esperado es 0044 tras aplicar 0043 y 0044 con el procedimiento supervisado. Esta ficha prepara una decisión posterior y conserva la falta de autorización de despliegue.

| Campo | Referencia |
| --- | --- |
| API, Web y puente locales | Inventario de los ids inmutables locales, digests de build, SHA del runtime, checksums y esquema de cada imagen. [Inventario](../../output/spec06-w7-a-r1/images.json). |
| Imágenes activas verificadas | Digests de staging preservados y referencia de PostgreSQL/PostGIS. [Línea base](w7-a-staging-baseline.md). |
| Ledger, respaldo y rollback | Prefijo exacto de 42 y destino de 44. Antes de aprobar, validar respaldo de staging y el canal protegido para activar el puente. [Migraciones](w7-a-r1-migration-reconciliation.md) · [Respaldo](w7-a-r1-backup-validation.md) · [Diseño](w7-a-r1-recovery-design.md). |
| Preflight de staging | Certificación de aislamiento, capacidad, configuración efectiva, destino, worker apagado e identidades de laboratorio. [Inventario pendiente](w7-a-r1-staging-isolation.md). |
| Smoke y validación nominal futura | API, Web, PostgreSQL/PostGIS, auth, RBAC, recepción, mapa y Chromium. Escalonado y sincronizado de 25, ráfaga de 125 posiciones, 375 con pérdida de ACK y reconexión de 1.500. Umbral ACK p95 ≤ 2 s, cero 500 inesperados y cero 503 del mapa nominal. |
| Ensayo continuo y observación | 7.200 s continuos y 3.000 posiciones conciliadas. Si pasa, conservar 48 h de observación real, con cortes al inicio y a 1, 6, 12, 24 y 48 h. |

| Imagen local | Id de configuración usado por Docker |
| --- | --- |
| API equivalente a staging 0042 | `sha256:b6a930d148356cb428f58da83afd3042af3730c85fc42163ef121b73bd47cfef` |
| Web equivalente a staging | `sha256:96712f9161027f651d0befed79094befd48829e80925bfcb0b91b7b1ccaf45be` |
| API integrada 0044 | `sha256:5d30c4e2e6ad6f4e903737e6109287d5a34db414097da8c9558922e874b4fbe5` |
| Web integrada | `sha256:352cef2c064162dce68b6ea599b592c595cf38ef145a40a524ff4a59a4ca351a` |
| Puente API 0044 | `sha256:f5f2fb5b42085322f5ac08bab0e73661ee7b866c37c737276e315a6213b4f629` |

Los valores corresponden a las imágenes cargadas en Docker local. Las imágenes equivalentes de staging se reconstruyeron desde su código fijado y tienen ids locales propios. La publicación y los digests de registro de una futura promoción se validarán cuando exista autorización para ese paso.

Para repetir la construcción y el ensayo local desde la rama integrada, usar el SHA funcional explícito. Docker debe tener las bases y dependencias del build en su caché. Guardar la evidencia anterior porque estos arneses escriben en el mismo directorio local.

```powershell
pwsh -File scripts/run-spec06-w7-a-r1-images.ps1 -Candidate 57e62fddab0de45a8378e362d9c49802c59e85f7
pwsh -File scripts/run-spec06-w7-a-r1-recovery.ps1
```

Detener ante corrupción, pérdidas, discrepancias ACK–persistencia, pérdida de aislamiento, fallo de migración, worker activo o saturación crítica. Evaluar retorno al puente ante indisponibilidad sostenida, 500/503 repetidos, OOM, reinicios o degradación de ACK. Tras cualquier cambio, reconciliar las posiciones y recibos del mismo almacenamiento. Producción y W7-B requieren autorizaciones independientes.

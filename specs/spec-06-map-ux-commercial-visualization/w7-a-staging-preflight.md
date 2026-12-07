# W7-A · Preflight de staging

**`STAGING_ISOLATION=BLOCKED` · `STAGING_RESOURCE_VALIDATION=PARTIAL`.** Preflight de solo lectura del 7 de diciembre de 2026. La excepción de W6-R5 autoriza staging sujeto a aislamiento, respaldo y recuperación verificables.

| Control | Evidencia del entorno existente |
| --- | --- |
| Identidad | Alias `geops-staging`, host `ip-172-31-17-155`, proyecto `geops-spec02-staging`, endpoint `https://geops-staging.duckdns.org`. EC2 `t2.large` en `us-east-1b`, región `us-east-1`. |
| CPU y memoria | 2 vCPU, 7,75 GiB de RAM total y aproximadamente 6,28 GiB disponibles. Sin swap. El breve muestreo de reposo observó 95–100 % de CPU ociosa y 0 % de steal. Faltan los créditos de CPU y las medidas bajo carga. |
| Disco | Dispositivo no rotacional `xvda` de 30 GiB, raíz `ext4`, 69 % ocupada y unos 8,9 GiB libres. En la muestra de tres segundos solo hubo escrituras en un intervalo, con `w_await` de 0,33 ms. Tipo de volumen AWS, IOPS y rendimiento aprovisionado pendientes de verificación. |
| Docker y servicios | Docker 29.8.1. El controlador lista API, Web y PostGIS saludables. El socket Docker rechazó la lectura directa y `sudo -n docker ps` requirió contraseña. Faltan topología, límites, reinicios, OOM, worker y volúmenes efectivos. |
| Red y TLS | `/`, `/health/live` y `/health/ready` devolvieron HTTP 200 por HTTPS validado. Certificado Let’s Encrypt vigente hasta el 17 de enero de 2027 UTC. El host escucha, entre otros puertos, en 80 y 443. La exposición efectiva de servicios internos y reglas de red queda pendiente. |
| Separación | El inventario histórico documenta una integración MDM y dispositivos de prueba en este staging. El historial de la versión activa usa este mismo servicio para la recuperación de un teléfono físico. Eso no confirma qué dispositivos están conectados hoy. Faltan pruebas actuales de separación de producción, credenciales, almacenamiento, colas, worker y alcance de los dispositivos sintéticos. |

Se detuvo la ejecución remota después del inventario. Las muestras describen el reposo del host. No establecen su capacidad sostenida para 25 equipos. [Estado del controlador](../../output/spec06-w7-a/controller-status.json) · [Telemetría y certificado](../../output/spec06-w7-a/infrastructure-readonly.json) · [Inventario histórico](../spec-05-configuration-diagnostics/WAVE6-R2-PRIVILEGED-INVENTORY.md).

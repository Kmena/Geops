# W2-R2 — Tiempo muerto prolongado por almacenamiento lleno

Código: `GPS_EXTENDED_DEAD_TIME_STORAGE_FULL`. Nombre visible previsto: **Tiempo muerto prolongado por almacenamiento lleno**. Severidad requerida: `CRITICAL`.

La APK guarda localmente `incident_id`, `OPEN|RECOVERING|RESOLVED`, inicio, última transición, causa y conteo al abrir. `LocalDiagnostics` expone ese estado sin coordenadas. El snapshot de diagnóstico autenticado admite `storage_incident` opcional con vocabulario cerrado; el servidor conserva el objeto en el payload inmutable y genera un hallazgo independiente mientras siga abierto, incluso si el último diagnóstico ya está desactualizado. El mismo ID en snapshots posteriores permite reconstruir el ciclo; la cola diagnóstica cifrada existente transmite al recuperar conectividad. Una transición de estado fuerza un snapshot sin esperar el intervalo ordinario de 60 s; si la cola diagnóstica de 16 está llena, el job solicita reintento tras drenarla.

**Puerta abierta:** el hallazgo todavía no es una alerta `CRITICAL` de primera clase en `gps_continuity_alert` ni tiene ACK de transición por incidente. No atribuir como confirmado el cierre remoto hasta recibir ACK del snapshot que contiene `RESOLVED`. Falta mostrar explícitamente el intervalo en mapa comercial sin clasificarlo como visita. No se inventa ubicación ni se cambia el timestamp de la última posición real.

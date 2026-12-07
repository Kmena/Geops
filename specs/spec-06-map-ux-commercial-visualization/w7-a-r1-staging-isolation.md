# W7-A-R1 · Aislamiento de staging

**`STAGING_ISOLATION=BLOCKED`.** El controlador autorizado confirmó el 7 de diciembre de 2026 el proyecto `geops-spec02-staging`, el SHA `97e1b26`, la puerta abierta, el ledger 0042 y los digests y salud ya registrados. El host EC2 observado anteriormente es `ip-172-31-17-155`, `t2.large` en `us-east-1b`, con 2 vCPU, 7,75 GiB de RAM y raíz ext4 de aproximadamente 29 GiB. El muestreo anterior fue en reposo. La sesión SSH pudo consultar el controlador. Docker y PostgreSQL requieren autenticación privilegiada adicional. [Línea base W7-A](w7-a-staging-baseline.md) · [Preflight de recursos W7-A](w7-a-staging-preflight.md).

El inventario se ejecutó por SSH y guardó el resumen del host. La sesión devolvió `docker_inventory_privileges_unavailable` al llegar al acceso Docker. Se solicita al operador con acceso autorizado que ejecute el mismo [script sanitizado](../../scripts/staging/spec06-w7-a-r1-inventory.sh). No hace falta cambiar grupos, sudoers, puertos ni configuración. Desde PowerShell en la raíz del worktree, el operador puede autenticarse en la propia terminal. El script se envía por stdin y no deja archivos en el servidor.

```powershell
$inventoryScript = Get-Content -Raw -LiteralPath 'scripts/staging/spec06-w7-a-r1-inventory.sh'
$inventoryPayload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($inventoryScript.Replace("`r", '')))
ssh -tt -o StrictHostKeyChecking=yes geops-staging "sudo -v && printf '%s' '$inventoryPayload' | base64 -d | sudo -n bash -s"
```

Compartir solo el inventario desde `observed_utc` hasta `inventory_status`. La alternativa es un informe equivalente emitido desde la consola autorizada. El operador debe certificar si el entorno comparte base, credenciales, broker, cola, red, worker, volúmenes, cuenta o dependencias críticas con producción y si las identidades de laboratorio están autorizadas. Basta compartir la conclusión, sin identificar dispositivos. Comparar recursos, EBS, IOPS, rendimiento y créditos de CPU desde la consola autorizada sin sondear producción. El comando restringe el host y el proyecto, filtra la salida y establece SQL de solo lectura. [Salida sanitizada disponible](../../output/spec06-w7-a-r1/staging-inventory.txt).

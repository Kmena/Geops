# Promoción y rollback — plan, no ejecución

W0 no genera artefactos Web, imágenes, migraciones ni despliegues. W7 requiere autorización explícita distinta de la aprobación documental, después de W6 local y de revisar la prueba de campo activa.

## Preparación W7

1. Congelar commit de Web y dependencias, listar cambios; exigir que APK Corporate/Personal, servicio GPS, frecuencia, ingesta, MDM y migraciones estén fuera del diff salvo proyecto separado autorizado.
2. Ejecutar CI: lint, typecheck, unit/component/integration, E2E, visual, performance, build y compatibilidad de contratos GPS. Conservar reportes y capturas revisadas.
3. Verificar permisos/capacidades y ausencia de datos comerciales sintéticos en paquete operativo. Confirmar URL/licencia de teselas y límites. Registrar revisión de seguridad/privacidad de cache local y motivos de acceso.
4. Preparar flag o ruta de retorno a `GpsMap` anterior, sin DB ni cambio de API. Ensayar rollback en laboratorio con mismo dataset sintético, incluyendo pérdida de teselas y falla de adaptador comercial.
5. Solicitar autorización de promoción con entorno, horario, responsable, versión, evidencia y plan de observación concretos. No usar la autorización de W0 para desplegar.

## Canary y monitoreo propuestos

Habilitar primero a un grupo pequeño autorizado. Observar errores de mapa/teselas, duración de render, memoria, 401/403/429, número de consultas y diferencias de conteos de cumplimiento con `/compliance`. Ningún cambio de telemetría debe exponer coordenadas o nombres. Comparar resultados API, no inferir visitas desde la UI. Mantener las páginas existentes hasta completar revisión.

## Condiciones de rollback

Revertir flag/paquete Web si se pierde acceso GPS, se dibuja recorrido engañoso, se muestran estados comerciales falsos, falla autorización, aumenta carga fuera del umbral acordado o falla navegación accesible. El rollback es Web; no se revierte ni reinicia el servicio GPS y no se altera evidencia almacenada. Registrar incidente, hora, commit y verificaciones posteriores. Si el problema es dato comercial/backend, apagar solo esa capa y mantener GPS cuando sea seguro.

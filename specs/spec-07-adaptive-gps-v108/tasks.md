# Plan por waves

| Wave | Entrega | Gate de salida |
|---|---|---|
| W0 | auditoría, arquitectura, contratos, trazabilidad, actualización/campo | commit documental y decisiones abiertas visibles |
| W1 | consolidar SPEC-06 y GPS v16 con baselines independientes, integración trazable y regresión de laboratorio | cero regresiones nuevas, cola intacta, datos/migraciones compatibles y muestra de 25 dispositivos |
| W2 | movimiento >50 m, referencia persistente, calidad y permanencia original | equivalencia de evidencia SPEC-06 |
| W3 | sync 600 s, recuperación red/GPS, lotes, fase/jitter/backoff | ACK parcial y backlog sin duplicar |
| W4 | heartbeat 600 s, API/estados/Web y compatibilidad comercial | estados/frescura separados y contratos aprobados |
| W5 | watchdog y proveedor alterno, cooldown/diagnóstico | huecos y recuperación calibrados Moto G06 |
| W6 | migración, actualización in-place, capacidad, rendimiento, seguridad, CI | identidad/claves/pendientes íntegros, API y PostGIS reales |
| W7 | candidata v1.0.8 firmada, piloto ManageEngine, 48 h física | evidencia integral y autorización específica |
| W8 | revisión, aprobación explícita, promoción/monitoreo y recuperación | gate operativo firmado |

W1 fue autorizado expresamente para la rama `codex/spec07-adaptive-gps-v108` y cerró `SPEC07_W1_PASS_LAB`: auditoría, tres cherry-picks funcionales, regresión Android/API/Web/PostGIS/Chromium, upgrade/restore y cinco fases de rendimiento sintético. Los límites y problemas históricos están trazados en los reportes W1. W2 requiere autorización separada. Ningún cambio en main ni promoción SPEC-06 desde esta rama.

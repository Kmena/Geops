# W4 — Integridad de datos

Las rutas de posición y el diario AES-GCM W2 no se cambiaron. `PendingUpload` conserva IDs hasta ACK y permite adelanto solo al recuperar red; `BatchSync` mantiene cuarentena/ACK previos. Alive tiene identidad de instalación, secuencia y ACK del snapshot; no modifica timestamps GPS. La migración sintética de geozona preservó la revisión histórica de 50 m. Faltan digest de capacidad, concurrencia captura/ACK/compactación con formato compacto y pruebas de interrupción Android; integridad W4 total `PARTIAL_LAB`.

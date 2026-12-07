# W7-A-R1 · Auditoría de divergencia

| Referencia | SHA verificado |
| --- | --- |
| Aplicación activa de staging | `97e1b26f07b92cad8f4377e328075ce5f66893d4` |
| Promoción activa y ramas locales GPS Recovery / Connectivity P0 | `9fbc315a27ce6fa3dedba1768d81885c37342581` |
| HEAD de W6-R5, rama `codex/spec06-map-ux-commercial-visualization` | `554614115cfd6dcd026cbe5d6b732c336a2c904e` |
| Ancestro común staging ↔ W6-R5 | `84367b3f42fa6f59d1eea4d83e8d811171a3b9bf` |
| `main` del remoto confirmado por GitHub | `f1b0aa8d3662c25634820ba5b9bf762433580a77`, ancestro de ambos SHA |
| `main` local | `b5a5b5d25b96f6e4d134739fbcb7383cd8bfef4c` |

El conjunto exclusivo del SHA activo tiene cinco commits. `d94d1fb` y `59244a2` cambian el agente, el manejo de sesiones offline y de posiciones tardías en Android. `df18b3f` y `3d50433` son CI móvil. `97e1b26` mezcla Android con los únicos cambios funcionales de backend y Web de esa línea. La promoción `9fbc315` está por encima de la aplicación desplegada y publica artefactos. Ninguno de los cambios Android, de versionado o publicación entra a la candidata.

Los 79 commits exclusivos de SPEC-06 incorporan el mapa, capas y catálogos autorizados, geometría y visitas GET, soporte 0043/0044 y optimizaciones del backend. Entre sus cambios de autenticación, seguridad y persistencia están el reintento de lectura, la renovación simultánea por sesión, los nonces PoP, la cuota durable, las escrituras agrupadas y el ACK después del commit. El catálogo GPS/OpenAPI y la configuración Compose de staging no difieren entre el SHA activo y W6-R5. El ledger comparte los primeros 42 archivos byte a byte y agrega 0043/0044 en SPEC-06.

Se eligió partir de W6-R5. Todas las funciones visuales, las dos migraciones y la calificación local están en esa rama. La diferencia desplegada se limita a cuatro módulos API, un modelo Web y sus regresiones. El único archivo productivo con cambios en ambos lados es `gps-event-service.ts`. El parche de `MISSED_START` aplicó sobre la implementación optimizada. Partir de staging habría incorporado los cambios Android que esta fase excluye y habría requerido trasplantar los 79 commits de SPEC-06. [Matriz de capacidades](w7-a-r1-capability-matrix.md) · [Ledger 0042/0044](../../output/spec06-w7-a/ledger-comparison.json).

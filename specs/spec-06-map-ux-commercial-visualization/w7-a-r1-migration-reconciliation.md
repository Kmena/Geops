# W7-A-R1 · Reconciliación del ledger

| Esquema | Entradas | SHA-256 del ledger ordenado |
| --- | ---: | --- |
| Serie activa 0042 | 42 | `1589cb3bf483e171b4e50aa0e33c06f71e504564b4a6e402eda4ecb4e5ac21a8` |
| Candidata y puente 0044 | 44 | `b98eabec52ff000081619a1c6b36baa0e517c303f64e1e2d6c9f62c251d76e01` |

Se comparó el prefijo 0001–0042 por nombre y SHA-256 con Git y con el hash que reportó el controlador de staging. La candidata conserva todos los hashes históricos. `0043_spec06_commercial_workdays.sql`, SHA-256 `395b4e963fae74c3a0584c75a933d7ec9f5134e570be95ff984fd790bdc46bd0`, agrega las tablas y restricciones de jornadas y evidencia comercial. `0044_spec06_commercial_queue.sql`, SHA-256 `d6598678eabb9b5e32f9b475d8d4599c7cbc538a5af378dd60af8bafcbd97f3a`, agrega una columna nullable, índices y cola, en ese orden después de 0043. No hubo conflicto de numeración ni cambio de tipos o borrado de filas GPS históricas en esos SQL.

| Imagen API local | Expectativa y control |
| --- | --- |
| Equivalente a `97e1b26` | Readiness con 0042. Rechazo en 0044 por coincidencia exacta del ledger. |
| Integrada | Readiness con 0044 y checksums exactos. Rechazo en 0042. |
| Puente | Código de `97e1b26` con los archivos inmutables 0043 y 0044 incorporados. Conserva el readiness estricto y solo acepta 0044. |

La transición física se ensaya con el CLI existente y el marcador de mantenimiento en la misma base descartable. Staging permanece en 0042. El comportamiento funcional de imagen y esquema se verifica en un informe aparte. [Comparación previa](../../output/spec06-w7-a/ledger-comparison.json) · [Inspección de imágenes](../../output/spec06-w7-a-r1/images.json) · [Ensayo](w7-a-r1-recovery-lab-report.md).

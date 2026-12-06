# W2-B — dimensionamiento offline

La referencia es **una solicitud cada 60 s**: 43 200 posiciones en 30 días y 54 000 con margen de 25 %. No se presupone que Android entregue cada callback ni que la política autorice capturar todo ese plazo. El fixture sintético usa el payload LOCATION v3 con ID, sesión, asignación, `captured_at`, coordenadas, precisión, boot y ancla/tiempo monotónico, además de los metadatos `PendingRecord`, JSON, índice lógico de orden y sobrecarga AES-GCM. Los diagnósticos técnicos están en archivo separado de hasta 128 KiB; el futuro payload de permanencia W3 aún no está definido ni medido.

| Registros | Ciphertext checkpoint medido | Bytes/registro incluyendo JSON y formato |
|---:|---:|---:|
| 100 | 53 616 B | 536,2 B |
| 1 000 | 533 250 B | 533,2 B |
| 2 880 | 1 536 504 B | 533,5 B |
| 10 000 | 5 338 584 B | 533,9 B |
| 21 600 | 11 537 918 B | 534,2 B |
| 43 200 | 23 093 918 B (22,02 MiB) | 534,6 B |
| 54 000 | 28 871 918 B (27,53 MiB) | 534,7 B |

Fuente: `output/spec07-w2-results/storage-benchmark.log` y `storage-margin-exploratory.log`, JDK 17, heap máximo 512 MiB, filesystem de contenedor descartable. Este tamaño es una **medición de fixture**, no un tamaño fijo garantizado por posición real. En el checkpoint se incluyen metadatos, payload, IDs y sobrecarga criptográfica; el diario agrega frames/longitud/nonce/tag hasta el siguiente checkpoint. Los ensayos de 43 200 y 54 000 conservaron conteos y digest después de reabrir el almacenamiento.

| Tope activo | Evaluación |
|---:|---|
| 32 MiB | Límite anterior: además restringe a 10 000 registros. En v2 deja poco espacio entre checkpoint de 54 000 estimado (~27,5 MiB) y frames nuevos. |
| 64 MiB | Cubre el fixture nominal y un diario entre checkpoints, pero el margen para payloads más grandes y W3 es estrecho. |
| **128 MiB** | Seleccionado junto con 100 000 registros; cubre 54 000 nominales con margen adicional y reserva física separada de 64 MiB. |
| 256 MiB | Sin necesidad justificada por la muestra actual; elevarlo requeriría medición de payloads reales y espacio Moto G06. |

La corrida real de **54 000** produjo 28 871 918 B (27,53 MiB) después de compactar y verificó digest tras reapertura. Todos esos registros eran LOCATION; no se ejecutó una mezcla de 30 días con HEALTH pendiente, aunque la cuota de 100 000 registros y 128 MiB permite esa clase. La exploración de 86 400 agotó el heap de 512 MiB durante compactación: **no está validada**. Ninguna de estas mediciones incluye carga de permanencia W3. Una compactación puede exigir un segundo checkpoint temporal más el legado v1; la reserva de espacio libre de 64 MiB protege de agotar el dispositivo, pero deberá calibrarse físicamente en Moto G06. La cuota es un máximo, no una preasignación de 128 MiB.

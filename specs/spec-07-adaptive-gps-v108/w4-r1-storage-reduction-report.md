# W4-R1 — Almacenamiento local

Fixture inmóvil de 24 h a 60 s: 1.440 observaciones; 1 `LOCATION` y 1.439 `EVIDENCE` frente a 1.440 `LOCATION` anteriores. Reducción de filas de trayectoria: **99,93 %**. Registros lógicos totales: 1.440 en ambos casos, reducción **0 %**. El benchmark del diario AES-GCM con heap 512 MiB y `/tmp` tmpfs midió **2.123.391 bytes** baseline frente a **1.825.061 bytes** adaptativo, ahorro local **14,05 %**. Recuperó los 1.440 IDs únicos tras reapertura. El resultado no se extrapola a 30 días, Moto G06 ni mezcla móvil. No se amplía cuota ni se eliminan pendientes.

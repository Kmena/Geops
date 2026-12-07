# W3 — Perfil de memoria y riesgo residual

La clasificación Haversine retiene un único `MovementReference` de cinco campos y una evaluación por callback; no carga la cola en `MovementFilter`. El fixture sombra de 7 días itera 10.080 observaciones sin crecimiento de referencias, pero no mide heap pico, RSS, GC, CPU, I/O ni almacenamiento cifrado de 10.080 eventos. El efecto real del filtro sobre acumulación de cola es **cero** mientras cada fix siga como `LOCATION`.

W2-R2 registró 251,85 MiB pico con 54.000/256 MiB y 504,22 MiB con 100.000/512 MiB; no alcanzó margen ≥25 %. Ese gate continúa abierto. No se aumentaron cuota, heap ni reserva. Se requieren perfiles repetidos de memoria retenida tras GC y proceso total en gama baja/Moto G06 antes de release; ningún fixture JVM certifica ese equipo.

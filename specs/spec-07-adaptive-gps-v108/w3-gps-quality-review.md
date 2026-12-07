# W3 — Calidad GPS y ruido

Controles preexistentes: coordenadas finitas/rango, precisión positiva ≤10 km, ancla monotónica y fix ≤120 s. W3 clasifica movimiento solo cuando precisión <100 m y conserva la evidencia GPS original aunque la clasificación sea desconocida. Esto evita llamar movimiento a un fix de calidad débil; no detecta todavía saltos falsos de >50 m con precisión nominal pequeña. No se añadió histéresis ni confirmación de dos fixes sin datos comparativos: retrasaría desplazamientos reales.

Fixtures JVM cubren 10/25/45/49/50/51/55 m, precisión 100 m, distancia grande y coordenada inválida. Faltan trayectorias interiores, redes, cambios de proveedor, velocidad improbable y Moto G06. `STATIONARY_CONFIRMED` describe distancia al ancla en un fix calificado, no acredita permanencia comercial ni garantiza que el proveedor esté disponible después.

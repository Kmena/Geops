# W1-C — estrategia de integración

Se elige **cherry-pick selectivo** de los tres commits funcionales GPS en orden `d94d1fb` → `59244a2` → `97e1b26` sobre la rama SPEC-07, con commits trazables. El diff del último se reconcilia por hunks en tres archivos cruzados; no usar resolución global `ours`/`theirs`. Esta estrategia mantiene los 55 commits SPEC-06 como base, incorpora todo el código/pruebas funcionales GPS v16 y evita copiar workflows de publicación de imágenes de candidatas previas. Los tres commits CI se conservan como evidencia histórica en la rama fuente, sin ejecutarlos.

Antes de cada cherry-pick: verificar HEAD y árbol limpio. Después: inspeccionar diff, probar código afectado y documentar conflictos. Si aparece incompatibilidad de cifrado, migraciones, política comercial o riesgo de pérdida de posiciones, detener la integración y dejar la rama recuperable. No cambiar 50 m, 600 s, autorización offline, esquema local ni versionCode 1.0.8 en W1.

El resultado no equivale a promoción comercial ni capacidad operativa. El cierre exige comparación contra [w1-baseline-before.md](w1-baseline-before.md), migración de bases sintéticas y regresión de ambas líneas.

# Alcance funcional — SPEC-06

## Propósito

Un supervisor debe responder en una sola vista: ¿por dónde se desplazó el dispositivo?, ¿cuál es su última posición observada y qué antigüedad tiene?, ¿qué clientes y paradas autorizados pertenecen a la ruta?, y ¿qué resultados de visita existen con qué frescura y calidad de evidencia? El modo principal es **operar**: lectura rápida del recorrido y exploración detallada bajo demanda. La tabla de evidencia conserva una vía accesible cuando el mapa o las teselas fallan.

La primera entrega de implementación se centra en el recorrido GPS. Las capas comerciales aparecen solo si sus endpoints, capacidades y procedencia permiten mostrarlas. No se genera cumplimiento en la web.

## Alcance W0 y límites

W0 entrega únicamente diseño, auditoría, trazabilidad y plan. No edita código de aplicaciones, APK, servicio GPS, contratos de ingesta, frecuencia, ManageEngine, bases de datos, staging, producción o main. No se reinician servicios ni se interrumpe la captura de evidencia de resiliencia. Los futuros cambios Web tendrán revisión y promoción separadas.

La propuesta conserva Leaflet 1.9.4 y la fuente de teselas existente; no hace map matching, navegación vial, optimización, asignación de rutas, reconciliación de clientes ni cálculo de visitas. Los trazos entre paradas se etiquetarán como **secuencia esquemática** cuando no exista geometría vial autorizada.

## Resultado esperado

El recorrido se lee como línea azul por orden de captura, con sentido, inicio, fin y antigüedad de la última posición. Los puntos crudos quedan ocultos por defecto y se activan para diagnóstico. Los huecos y saltos inciertos no forman un trayecto confirmado. El usuario puede activar capas comerciales autorizadas sin perder el contexto GPS. Una vista sin catálogo sigue siendo útil y dice “Información comercial no disponible”, nunca cero clientes o cero visitas.

## Compatibilidad con SPEC-03/05

SPEC-03 ya implementa, en la rama base local, `/clients`, `/routes`, `/compliance` y mapas separados; no debe duplicarse su evaluación ni simplificarse sus permisos. Su motor `dwell-pair-v1` y dashboard son técnicos/provisionales, sujetos a calibración y cierre. Los 600 segundos acumulados son un valor del snapshot de visita usado en pruebas, no una constante visual global. SPEC-05 conserva la autoridad ManageEngine y su workspace de diagnóstico; el mapa solo consume señales autorizadas. La vista GPS existe incluso sin asignación comercial, y las posiciones fuera de ruta permanecen visibles.

## Waves

W0 auditoría y diseño; W1 trazo, discontinuidades, sentido y extremos; W2 controles, leyenda y navegación; W3 pines, clustering y geozonas con fixtures de laboratorio; W4 adaptadores comerciales, estados, filtros, detalle y ruta planificada cuando exista contrato suficiente; W5 rendimiento, accesibilidad y pruebas; W6 validación integrada de laboratorio; W7 promoción controlada tras autorización separada. Los gates están en [tasks.md](tasks.md) y [rollout-rollback.md](rollout-rollback.md).

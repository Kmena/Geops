# Diseño de experiencia y wireframes

## Jerarquía de la vista

La primera lectura es espacial: recorrido azul, interrupciones claras, inicio y última conocida. El segundo nivel responde contexto comercial con pines y paradas autorizados. El tercero es diagnóstico: puntos individuales, precisión, recepción y detalle de evaluación. El mapa conserva la ruta y período visibles en el encabezado; no presenta un recorrido histórico como posición actual.

### Escritorio (estructura, no captura de producto)

```text
┌ Dispositivo · período / zona ───────┬ Actualizado / alcance de datos ┐
│ [Centrar recorrido] [Última] [Seguir] [Pantalla completa]          │
│ [Resumen comercial autorizado o «No disponible»]                  │
├───────────────────────────────────────┬───────────────────────────────┤
│                                       │ Capas / filtros               │
│  mapa y recorrido azul                │ [✓] Recorrido [✓] Dirección  │
│  ○ inicio  → →  ⋯ hueco  ◉ última     │ [ ] Puntos   [ ] Geozonas    │
│  ◇ clientes (si autorizados)          │ [ ] Ruta planificada         │
│                                       │ Leyenda + frescura            │
│                                       │ Cliente/visita seleccionada   │
├───────────────────────────────────────┴───────────────────────────────┤
│ Tabla de posiciones / visitas con foco, estado y tiempos           │
└───────────────────────────────────────────────────────────────────────┘
```

### Móvil

```text
┌ Dispositivo · período ┐
│ [Mapa] [Lista] [Capas]│
│ recorrido / marcadores│
│ ◉ última · hace 8 min │
│ leyenda compacta      │
├───────────────────────┤
│ detalle en panel      │
│ inferior desplazable  │
└───────────────────────┘
```

El panel móvil no tapa permanentemente el mapa; selección abre hoja inferior con cierre y retorno de foco. La lista permite operar sin puntero ni teselas. Una agrupación muestra número, resumen por estado y acción “Acercar”; coordenadas idénticas abren una lista de sedes separadas.

## Tokens visuales propuestos

| Uso | Token semántico | Trazo / icono / etiqueta |
| --- | --- | --- |
| Recorrido observado | `--map-track` azul `#176B82` | Línea continua redondeada; flechas azules. |
| Hueco/hipótesis | `--map-uncertain` gris `#697786` | Línea discontinua o corte + texto “Sin evidencia continua”. |
| Plan autorizado | `--map-plan` morado `#6845A2` | Línea discontinua distinta de hueco; leyenda “Secuencia planificada”. |
| VERIFIED | `--map-verified` verde `#147D6F` | ✓ / “Completada”, más etiqueta provisional si corresponde. |
| PENDING | `--map-pending` amarillo `#9A6700` | reloj / “Pendiente”. |
| MISSED | `--map-missed` rojo `#B42318` | ! / “Sin visita acreditada” solo con estado definitivo. |
| NOT_ASSIGNED | `--map-unassigned` gris `#697786` | círculo vacío / “Fuera de ruta seleccionada”. |
| OFF_ROUTE_VERIFIED | `--map-off-route` morado `#6F4BA8` | ✓+ / “Completada fuera de ruta”, solo fuente explícita. |
| UNVERIFIABLE | `--map-unverifiable` naranja `#B54708` | ? / “Evidencia insuficiente”. |
| UNKNOWN | `--map-unknown` neutral `#4C5667` | — / “Estado no disponible”. |

Los hex son una propuesta W0 para tokens CSS centralizados, no una modificación del producto. W1 verificará contraste sobre teselas y fondos reales, con halo/casing cuando haga falta, y tema oscuro solo si existe. El color nunca es única señal. Pines de otros clientes son menores visualmente pero la lista/teclado conserva objetivo accesible. Nombre oculto salvo selección, hover/foco o capa activada; el popup no se activa por hover exclusivamente.

## Interacciones y estados

- Al cargar: mostrar esqueleto discreto y estado textual; el mapa aparece con recorrido completo o mensaje de límite, jamás con una página parcial presentada como totalidad.
- Al seleccionar posición: resaltar sin cambiar orden, mostrar captura, recepción, retraso, precisión y edad. Velocidad/diagnóstico “No disponible” si el DTO no los incluye.
- Al seleccionar sede: tarjeta con fuente, ruta, visita y evaluación separadas; campos faltantes explícitos. Geozona del snapshot se muestra con versión.
- Al cambiar capas: conservar centro/zoom; geozonas y nombres parten apagados. Si la capa está prohibida, explicar permiso sin exponer contenido.
- Al explorar manualmente: pausar “Seguir última”; botón para reanudar. `fitBounds` solo por acción o cambio de contexto.
- Sin catálogo: mantener recorrido y mostrar una única nota “Información comercial no disponible”. Sin permiso, informar acceso restringido; sin resultados, decir “No hay registros para el período”.
- En errores de teselas: mantener fondo simple, trazos, leyenda y tabla. En zoom bajo con muchos pines: cluster; en zoom alto: sede individual y selector para coincidencias.

La leyenda explica siempre que el recorrido es evidencia GPS observada, el plan puede ser secuencia esquemática y los resultados de visita pueden ser provisionales. Fechas muestran zona IANA elegida en GPS y zona de jornada en evaluación; no se mezclan sin etiqueta.

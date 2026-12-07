# W1 — matriz de integración

| Funcionalidad | Origen | Estado esperado en baseline | Prueba de conservación |
|---|---|---|---|
| foreground service, captura continua autorizada, Personal por jornada | ancestro común | conservar; Corporate y Personal separados | Android synthetic + flavors |
| cola AES-GCM/Keystore, archivo atómico, ID y ACK | ancestro común | sin cambio de esquema ni alias | cola/ACK/reinicio sintéticos |
| rollover offline y `TrackingIntentRules` | GPS `d94d1fb` | incorporar sin cambiar 12 h | rollover/autorización |
| drenaje foreground separado de captura, gate de un envío | GPS `d94d1fb` | incorporar; JobScheduler preservado | captura sin red + `UploadDrainGateTest` |
| provider recovery Fused y trial plataforma | GPS `d94d1fb` | incorporar con umbrales vigentes v16 | `ProviderRecoveryPolicyTest` |
| ancla previa para callback retrasado | GPS `59244a2` | incorporar con timestamp/anchor originales | SyntheticTests v2 |
| recuperación tras FGS bloqueado y ventana `MISSED` legada | GPS `97e1b26` | integrar sin ampliar autorización revocada | MDM/API integración |
| mapa, track preview, puntos originales, geozonas y clustering | SPEC-06 | intactos | Web/API/Chromium |
| visitas adicionales y 600 s acumulados | SPEC-06 | intactos; worker no operativo | API/PostGIS sintético |
| migraciones 0043/0044 y checksums 0001–0042 | SPEC-06 | intactos | upgrade 42→44 y fresh 44 |
| RBAC, tenant, auditoría y diagnósticos MDM | ambas | combinar sin bajar cobertura | seguridad/API/Web |
| workflow de publicación de imágenes v1.0.7.7 | GPS `9fbc315` | no incorporar ni ejecutar | revisión de diff |

Categorías: **compatibles**: cola, cifrado, migraciones 0001–0042; **complementarios**: Android GPS y SPEC-06 comercial; **conflictivos**: tres cruces API/test; **obsoletos**: CI de candidatas anteriores; **pendientes de decisión**: versión final, capacidad, autorización offline >12 h y estrategia W2.

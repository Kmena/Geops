# W2-R2 — Política de almacenamiento agotado

La primera condición entre 128 MiB cifrados, 100.000 registros y 64 MiB de reserva física bloquea una nueva escritura. Siguen vigentes los avisos al 70/85/95/100 %. El límite de 100.000 es una configuración, no una promesa de capacidad efectiva para cualquier mezcla. Ningún pendiente se borra para liberar espacio.

En la ruta de captura, `queue_full`, `queue_bytes_full` y `queue_device_space_full` abren un incidente cifrado antes de retirar el listener. La posición que falló no se contabiliza como guardada. El servicio visible, la consulta de política y el worker de subida pueden continuar. Un reinicio lee el incidente antes de registrar GPS; los intentos periódicos de captura quedan inhibidos. Si ni siquiera puede escribirse la ranura preasignada, la ruta falla y desregistra el listener; esa limitación requiere diagnóstico local y prueba física de disco absolutamente lleno.

La recuperación exige espacio físico superior a la reserva más 1 MiB, ocupación estrictamente inferior al 70 % por bytes **y** registros, y autorización de captura vigente. Un ACK validado puede reducir la cola; solo entonces se intenta compactación para recuperar bytes. Si el problema era espacio físico ajeno a la cuota, se acepta el retorno de espacio verificable sin inventar un ACK. No se exige vaciar la cola. La histéresis 100→<70 % evita reingresos inmediatos; falta calibrarla en dispositivo.

No se altera el intervalo de captura, transmisión, filtro de movimiento, Alive Signal ni evaluación comercial. La reserva de control usa dos ranuras AES-GCM de 4 KiB preasignadas fuera del diario GPS; no aumenta la cuota de la cola ni consume su reserva física completa.

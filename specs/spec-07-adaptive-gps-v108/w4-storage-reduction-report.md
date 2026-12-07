# W4 — Reducción de almacenamiento

**No demostrada.** Alive usa outbox separado acotado a 16 snapshots y puede añadir bytes. La captura W3 todavía conserva una `LOCATION` por fix, así que la reducción real de registros GPS es 0 %. Cuota 128 MiB, 100.000 registros y reserva 64 MiB sin cambios. No se elimina ninguna posición para reducir espacio. Los digest y conteos de una mezcla con evidencia compacta se medirán después de implementar ese formato.

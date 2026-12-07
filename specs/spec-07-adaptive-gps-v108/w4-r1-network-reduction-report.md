# W4-R1 — Red sintética

Para las mismas 12 observaciones inmóviles y un lote, JSON v3 completo: **5.501 bytes**; wire v4 con 1 trayectoria y 11 tags 2: **2.525 bytes** (54,10 % menos payload). El fixture conserva todos los IDs, coordenadas y timestamps. Solicitudes GPS: 1 antes y 1 después. No se midieron cabeceras PoP, TLS, compresión, retransmisiones ni Alive diagnóstico; no se afirma reducción del total de red ni de solicitudes HTTP. La cadencia nominal 600 s y jitter 60 s provienen de W4 y no se cambiaron.

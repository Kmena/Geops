# W3 — Recuperación del proveedor

Se conservaron umbrales de `ProviderRecoveryPolicy` GPS v16: Corporate Fused se recupera tras >12 min sin observación válida; otros proveedores tras >3 min. `AgentRuntime` conserva por separado último callback y última observación válida; los callbacks inválidos no enmascaran pérdida de GPS y la recuperación nunca usa última posición persistida. La prueba Android cubre callbacks recientes inválidos con ausencia de fix válido, además del caso de fix válido reciente. `registeredAtMs` evita confundir un hueco anterior al registro actual.

La frescura local de UI usa `lastValidObservationAtMs` cuando está disponible. Siguen pendientes ensayos de pérdida/retorno GPS en Android y calibración física; no se modificaron umbrales v16 ni el mecanismo Fused/plataforma.

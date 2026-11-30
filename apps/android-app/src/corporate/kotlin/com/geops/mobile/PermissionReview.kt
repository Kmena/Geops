package com.geops.mobile

/** Presentation of the existing LocalDiagnostics snapshot; it never changes GPS state. */
internal object PermissionReview {
    enum class Tone { OK, PENDING, BLOCKED, UNKNOWN, NOT_APPLICABLE }
    enum class Action {
        PRECISE, APPROXIMATE, BACKGROUND, NOTIFICATIONS,
        LOCATION_SETTINGS, BATTERY_EXEMPTION, APP_SETTINGS, DATA_SETTINGS, NONE
    }

    data class Item(
        val label: String,
        val observed: String,
        val required: String,
        val impact: String,
        val tone: Tone,
        val action: Action = Action.NONE
    )

    fun evaluate(
        permissions: Map<String, String?>,
        execution: Map<String, String?>,
        androidApi: Int
    ): List<Item> {
        fun permission(label: String, key: String, required: String, impact: String,
                       action: Action, applicable: Boolean = true): Item {
            val value = permissions[key]
            if (!applicable || value == "NOT_APPLICABLE")
                return Item(label, "No aplicable en este Android", required, impact, Tone.NOT_APPLICABLE)
            return when (value) {
                "GRANTED" -> Item(label, "Concedido", required, "Sin discrepancia observada", Tone.OK)
                "RESTRICTED" -> Item(label, "Restringido por política", required,
                    "La política del administrador impide cambiarlo en la APK.", Tone.BLOCKED)
                "DENIED" -> Item(label, "No concedido", required, impact, Tone.BLOCKED, action)
                "NOT_DECLARED" -> Item(label, "No declarado en la APK", required,
                    "Requiere una actualización de la aplicación.", Tone.BLOCKED)
                else -> Item(label, "No verificable", required, impact, Tone.UNKNOWN, action)
            }
        }
        fun flag(label: String, key: String, required: String, impact: String,
                 action: Action, restrictedWhen: String, healthyWhen: String,
                 applicable: Boolean = true,
                 warning: Boolean = false): Item {
            if (!applicable) return Item(label, "No aplicable en este Android", required,
                impact, Tone.NOT_APPLICABLE)
            val value = execution[key]
            if (value == restrictedWhen) return Item(label, "Restricción observada", required,
                impact, if (warning) Tone.PENDING else Tone.BLOCKED, action)
            if (value == healthyWhen) return Item(label, "Configurado", required,
                "Sin discrepancia observada", Tone.OK)
            return Item(label, "No verificable", required, impact, Tone.UNKNOWN, action)
        }
        return listOf(
            permission("Ubicación precisa", "fine", "Concedida",
                "Sin precisión, GEOPS no puede capturar el GPS corporativo requerido.", Action.PRECISE),
            permission("Ubicación aproximada", "coarse", "Concedida según política",
                "La ubicación aproximada por sí sola no cumple la precisión requerida.", Action.APPROXIMATE),
            permission("Ubicación en segundo plano", "background", "Concedida",
                "Sin ella Android limita la captura fuera de la pantalla de GEOPS.",
                Action.BACKGROUND, androidApi >= 29),
            flag("Servicios de ubicación", "location_enabled", "Activados",
                "Android no entregará ubicaciones mientras estén desactivados.",
                Action.LOCATION_SETTINGS, "false", "true"),
            permission("Notificaciones", "notifications", "Concedidas",
                "La política corporativa requiere la notificación visible del servicio GPS.",
                Action.NOTIFICATIONS, androidApi >= 33),
            flag("Exención de batería", "battery_exempt", "Exenta de optimización",
                "La optimización puede retrasar capturas y transmisiones con la pantalla apagada.",
                Action.BATTERY_EXEMPTION, "false", "true", warning = true),
            flag("Ejecución en segundo plano", "background_restricted", "Sin restricción",
                "Android restringe la ejecución en segundo plano de GEOPS.",
                Action.APP_SETTINGS, "true", "false", androidApi >= 28),
            when (execution["data_saver"]) {
                "DISABLED", "EXEMPT" -> Item("Datos en segundo plano", "Sin restricción",
                    "Transmisión permitida", "Sin discrepancia observada", Tone.OK)
                "RESTRICTED" -> Item("Datos en segundo plano", "Restringidos",
                    "Transmisión permitida", "El ahorro de datos puede retrasar las subidas.",
                    Tone.BLOCKED, Action.DATA_SETTINGS)
                else -> Item("Datos en segundo plano", "No verificable", "Transmisión permitida",
                    "Revisa el acceso de datos en Android.", Tone.UNKNOWN, Action.DATA_SETTINGS)
            }
        )
    }

    fun needsReview(items: List<Item>): Boolean = items.any {
        it.tone != Tone.OK && it.tone != Tone.NOT_APPLICABLE
    }
}

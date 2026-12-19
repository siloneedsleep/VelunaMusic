package xyz.siloneedsleep.haloisland.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import xyz.siloneedsleep.haloisland.model.HaloConfig

object HaloPreferences {
    private const val PREFS_NAME = "halo_island_prefs"
    private const val KEY_OVERLAY_ENABLED = "overlay_enabled"
    private const val KEY_ACCESSIBILITY_OVERLAY = "accessibility_overlay"
    private const val KEY_OFFSET_X = "offset_x_dp"
    private const val KEY_OFFSET_Y = "offset_y_dp"
    private const val KEY_PILL_WIDTH = "pill_width_dp"
    private const val KEY_PILL_HEIGHT = "pill_height_dp"
    private const val KEY_CORNER_RADIUS = "corner_radius_dp"
    private const val KEY_DISC_MOTION = "disc_motion"
    private const val KEY_COMET_ENABLED = "comet_enabled"
    private const val KEY_LYRICS_ENABLED = "lyrics_enabled"
    private const val KEY_GLASS_BLUR = "glass_blur"

    @Volatile
    private var prefs: SharedPreferences? = null

    private val _config = MutableStateFlow(HaloConfig())
    val config: StateFlow<HaloConfig> = _config.asStateFlow()

    fun init(context: Context) {
        if (prefs != null) return
        val store = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs = store
        _config.value = read(store)
    }

    fun update(transform: (HaloConfig) -> HaloConfig) {
        val next = transform(_config.value).let { cfg ->
            cfg.copy(
                offsetXDp = cfg.offsetXDp.coerceIn(-120f, 120f),
                offsetYDp = cfg.offsetYDp.coerceIn(0f, 80f),
                pillWidthDp = cfg.pillWidthDp.coerceIn(112f, 260f),
                pillHeightDp = cfg.pillHeightDp.coerceIn(28f, 52f),
                cornerRadiusDp = cfg.cornerRadiusDp.coerceIn(12f, 36f)
            )
        }
        _config.value = next
        val store = prefs ?: return
        store.edit()
            .putBoolean(KEY_OVERLAY_ENABLED, next.overlayEnabled)
            .putBoolean(KEY_ACCESSIBILITY_OVERLAY, next.useAccessibilityOverlay)
            .putFloat(KEY_OFFSET_X, next.offsetXDp)
            .putFloat(KEY_OFFSET_Y, next.offsetYDp)
            .putFloat(KEY_PILL_WIDTH, next.pillWidthDp)
            .putFloat(KEY_PILL_HEIGHT, next.pillHeightDp)
            .putFloat(KEY_CORNER_RADIUS, next.cornerRadiusDp)
            .putBoolean(KEY_DISC_MOTION, next.discMotionEnabled)
            .putBoolean(KEY_COMET_ENABLED, next.cometEnabled)
            .putBoolean(KEY_LYRICS_ENABLED, next.lyricsEnabled)
            .putBoolean(KEY_GLASS_BLUR, next.glassBlurEnabled)
            .apply()
    }

    private fun read(store: SharedPreferences): HaloConfig {
        return HaloConfig(
            overlayEnabled = store.getBoolean(KEY_OVERLAY_ENABLED, true),
            useAccessibilityOverlay = store.getBoolean(KEY_ACCESSIBILITY_OVERLAY, false),
            offsetXDp = store.getFloat(KEY_OFFSET_X, 0f),
            offsetYDp = store.getFloat(KEY_OFFSET_Y, 10f),
            pillWidthDp = store.getFloat(KEY_PILL_WIDTH, 164f),
            pillHeightDp = store.getFloat(KEY_PILL_HEIGHT, 36f),
            cornerRadiusDp = store.getFloat(KEY_CORNER_RADIUS, 24f),
            discMotionEnabled = store.getBoolean(KEY_DISC_MOTION, true),
            cometEnabled = store.getBoolean(KEY_COMET_ENABLED, true),
            lyricsEnabled = store.getBoolean(KEY_LYRICS_ENABLED, true),
            glassBlurEnabled = store.getBoolean(KEY_GLASS_BLUR, true)
        )
    }
}

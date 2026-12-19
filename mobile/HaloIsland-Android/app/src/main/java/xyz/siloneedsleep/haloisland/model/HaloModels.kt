package xyz.siloneedsleep.haloisland.model

import android.graphics.Bitmap
import android.os.SystemClock

enum class HaloSourceMode {
    IDLE,
    VELUNA_IPC,
    MEDIA_SESSION
}

data class HaloTrackState(
    val id: String = "",
    val title: String = "",
    val artist: String = "",
    val artworkUri: String? = null,
    val fallbackArtwork: Bitmap? = null,
    val durationMs: Long = 0L,
    val positionMs: Long = 0L,
    val anchorElapsedRealtimeMs: Long = SystemClock.elapsedRealtime(),
    val playing: Boolean = false,
    val playbackRate: Float = 1.0f,
    val accentHex: String = "#38BDF8",
    val sourcePackage: String = ""
) {
    fun hasTrack(): Boolean = title.isNotBlank() || id.isNotBlank()

    fun computeLivePositionMs(nowElapsedRealtimeMs: Long = SystemClock.elapsedRealtime()): Long {
        if (durationMs <= 0L) return 0L
        if (!playing) return positionMs.coerceIn(0L, durationMs)
        val delta = (nowElapsedRealtimeMs - anchorElapsedRealtimeMs).coerceAtLeast(0L)
        val scaledRate = if (playbackRate > 0f) playbackRate else 1.0f
        return (positionMs + (delta * scaledRate).toLong()).coerceIn(0L, durationMs)
    }
}

data class HaloLyricState(
    val currentLine: String = "",
    val lineStartMs: Long = 0L,
    val lineEndMs: Long = 0L,
    val synced: Boolean = false
)

data class HaloConfig(
    val overlayEnabled: Boolean = true,
    val useAccessibilityOverlay: Boolean = false,
    val offsetXDp: Float = 0f,
    val offsetYDp: Float = 10f,
    val pillWidthDp: Float = 164f,
    val pillHeightDp: Float = 36f,
    val cornerRadiusDp: Float = 24f,
    val discMotionEnabled: Boolean = true,
    val cometEnabled: Boolean = true,
    val lyricsEnabled: Boolean = true,
    val glassBlurEnabled: Boolean = true
)

data class HaloUiSnapshot(
    val sourceMode: HaloSourceMode = HaloSourceMode.IDLE,
    val velunaConnected: Boolean = false,
    val velunaVersion: String = "",
    val velunaAvatarUri: String? = null,
    val velunaInBackground: Boolean = false,
    val track: HaloTrackState = HaloTrackState(),
    val lyric: HaloLyricState = HaloLyricState(),
    val isInteractive: Boolean = true,
    val isExpanded: Boolean = false,
    val calibrationActive: Boolean = false,
    val overlayRunning: Boolean = false,
    val accessibilityActive: Boolean = false,
    val handoffPulseToken: Int = 0,
    val skipDirectionToken: Int = 0,
    val skipDirection: Int = 1
)

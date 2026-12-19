package xyz.siloneedsleep.haloisland.media

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import xyz.siloneedsleep.haloisland.data.HaloStateStore
import xyz.siloneedsleep.haloisland.ipc.VelunaIpcClient
import xyz.siloneedsleep.haloisland.model.HaloTrackState

class HaloMediaFallbackManager(private val context: Context) {

    private val mainHandler = Handler(Looper.getMainLooper())
    private val sessionManager = context.getSystemService(MediaSessionManager::class.java)
    private val listenerComponent = ComponentName(context, HaloNotificationListener::class.java)

    private var started = false
    private var activeController: MediaController? = null

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
        selectBestController(controllers.orEmpty())
    }

    private val controllerCallback = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(state: PlaybackState?) {
            pushFromActive()
        }

        override fun onMetadataChanged(metadata: MediaMetadata?) {
            pushFromActive()
        }

        override fun onSessionDestroyed() {
            activeController?.unregisterCallback(this)
            activeController = null
            refreshSessions()
        }
    }

    fun start() {
        if (started) return
        started = true
        try {
            sessionManager?.addOnActiveSessionsChangedListener(sessionsListener, listenerComponent, mainHandler)
            refreshSessions()
        } catch (_: SecurityException) {
        }
    }

    fun stop() {
        if (!started) return
        started = false
        try {
            sessionManager?.removeOnActiveSessionsChangedListener(sessionsListener)
        } catch (_: SecurityException) {
        }
        activeController?.unregisterCallback(controllerCallback)
        activeController = null
    }

    fun refreshSessions() {
        if (!started) return
        val controllers = try {
            sessionManager?.getActiveSessions(listenerComponent).orEmpty()
        } catch (_: SecurityException) {
            return
        }
        selectBestController(controllers)
    }

    fun playPause() {
        val controller = activeController ?: return
        val playing = controller.playbackState?.state == PlaybackState.STATE_PLAYING
        if (playing) {
            controller.transportControls.pause()
        } else {
            controller.transportControls.play()
        }
    }

    fun next() {
        activeController?.transportControls?.skipToNext()
    }

    fun previous() {
        activeController?.transportControls?.skipToPrevious()
    }

    fun seekTo(positionMs: Long) {
        activeController?.transportControls?.seekTo(positionMs)
    }

    fun focusApp() {
        val controller = activeController ?: return
        val sessionActivity = controller.sessionActivity
        if (sessionActivity != null) {
            try {
                sessionActivity.send()
                return
            } catch (_: PendingIntent.CanceledException) {
            }
        }
        val launchIntent = context.packageManager.getLaunchIntentForPackage(controller.packageName) ?: return
        launchIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(launchIntent)
        } catch (_: RuntimeException) {
        }
    }

    private fun selectBestController(controllers: List<MediaController>) {
        if (controllers.any { it.packageName == VelunaIpcClient.VELUNA_PACKAGE }) {
            HaloStateStore.onVelunaPackageActive()
        }
        val best = controllers.firstOrNull {
            it.playbackState?.state == PlaybackState.STATE_PLAYING
        } ?: controllers.firstOrNull()

        if (best?.sessionToken != activeController?.sessionToken) {
            activeController?.unregisterCallback(controllerCallback)
            activeController = best
            activeController?.registerCallback(controllerCallback, mainHandler)
        }
        pushFromActive()
    }

    private fun pushFromActive() {
        val controller = activeController
        if (controller == null) {
            HaloStateStore.onFallbackTrack(HaloTrackState())
            return
        }
        val metadata = controller.metadata
        val state = controller.playbackState
        val title = metadata?.getString(MediaMetadata.METADATA_KEY_TITLE)
            ?: metadata?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
            ?: ""
        val artist = metadata?.getString(MediaMetadata.METADATA_KEY_ARTIST)
            ?: metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
            ?: ""
        val id = metadata?.getString(MediaMetadata.METADATA_KEY_MEDIA_ID)
            ?: "$title|$artist|${controller.packageName}"
        val duration = metadata?.getLong(MediaMetadata.METADATA_KEY_DURATION)?.coerceAtLeast(0L) ?: 0L
        val rawPos = state?.position?.coerceAtLeast(0L) ?: 0L
        val updateTime = state?.lastPositionUpdateTime?.takeIf { it > 0L } ?: SystemClock.elapsedRealtime()
        val rate = state?.playbackSpeed?.takeIf { it > 0f } ?: 1.0f
        val playing = state?.state == PlaybackState.STATE_PLAYING
        val artUri = metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI)
            ?: metadata?.getString(MediaMetadata.METADATA_KEY_ART_URI)
        val rawBmp = if (artUri.isNullOrBlank()) {
            metadata?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
                ?: metadata?.getBitmap(MediaMetadata.METADATA_KEY_ART)
        } else {
            null
        }
        val boundedBmp = rawBmp?.let { downscaleBounded(it, MAX_FALLBACK_ART_PX) }

        HaloStateStore.onFallbackTrack(
            HaloTrackState(
                id = id,
                title = title,
                artist = artist,
                artworkUri = artUri?.takeIf { it.isNotBlank() },
                fallbackArtwork = boundedBmp,
                durationMs = duration,
                positionMs = rawPos,
                anchorElapsedRealtimeMs = updateTime,
                playing = playing,
                playbackRate = rate,
                accentHex = "#38BDF8",
                sourcePackage = controller.packageName
            )
        )
    }

    private fun downscaleBounded(source: Bitmap, maxPx: Int): Bitmap {
        val w = source.width
        val h = source.height
        if (w <= 0 || h <= 0) return source
        if (w <= maxPx && h <= maxPx) {
            return source.copy(Bitmap.Config.ARGB_8888, false) ?: source
        }
        val scale = maxPx.toFloat() / maxOf(w, h).toFloat()
        val targetW = (w * scale).toInt().coerceAtLeast(1)
        val targetH = (h * scale).toInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(source, targetW, targetH, true)
    }

    companion object {
        private const val MAX_FALLBACK_ART_PX = 192
    }
}

package xyz.siloneedsleep.velunamusic.media

import android.content.Context
import android.os.SystemClock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.concurrent.CopyOnWriteArraySet

data class VelunaTrackSnapshot(
    val id: String = "",
    val title: String = "",
    val artist: String = "",
    val artworkUri: String = "",
    val durationMs: Long = 0L,
    val positionMs: Long = 0L,
    val anchorElapsedRealtimeMs: Long = SystemClock.elapsedRealtime(),
    val playing: Boolean = false,
    val playbackRate: Float = 1.0f,
    val accentHex: String = "#38BDF8"
)

data class VelunaLyricSnapshot(
    val currentLine: String = "",
    val lineStartMs: Long = 0L,
    val lineEndMs: Long = 0L,
    val synced: Boolean = false
)

interface HaloBridgeListener {
    fun onHello(version: String, accentHex: String, avatarUri: String)
    fun onTrackState(snapshot: VelunaTrackSnapshot)
    fun onLyricLine(lyric: VelunaLyricSnapshot)
    fun onVisibilityChanged(inBackground: Boolean)
}

interface TransportTarget {
    fun playPause()
    fun next()
    fun previous()
    fun seekTo(positionMs: Long)
    fun focusApp()
}

object VelunaPlaybackHolder {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val listeners = CopyOnWriteArraySet<HaloBridgeListener>()

    @Volatile
    private var appContext: Context? = null

    @Volatile
    private var currentTrack = VelunaTrackSnapshot()

    @Volatile
    private var currentLyric = VelunaLyricSnapshot()

    @Volatile
    private var appInBackground = false

    @Volatile
    private var transportTarget: TransportTarget? = null

    @Volatile
    private var webCallback: ((String, Long) -> Unit)? = null

    @Volatile
    var connectedClientsCount: Int = 0

    fun init(context: Context) {
        appContext = context.applicationContext
    }

    fun registerListener(listener: HaloBridgeListener) {
        listeners.add(listener)
    }

    fun unregisterListener(listener: HaloBridgeListener) {
        listeners.remove(listener)
    }

    fun setTransportTarget(target: TransportTarget?) {
        transportTarget = target
    }

    fun setWebCallback(cb: ((String, Long) -> Unit)?) {
        webCallback = cb
    }

    fun getCurrentTrack(): VelunaTrackSnapshot = currentTrack

    fun getCurrentLyric(): VelunaLyricSnapshot = currentLyric

    fun getAvatarUri(): String {
        val ctx = appContext ?: return ""
        return VelunaArtworkStore.getCurrentAvatarUri(ctx)
    }

    fun getAppVersion(): String {
        val ctx = appContext ?: return "1.0.0"
        return try {
            ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "1.0.0"
        } catch (_: Exception) {
            "1.0.0"
        }
    }

    fun publishHello() {
        val ver = getAppVersion()
        val accent = currentTrack.accentHex
        val avatar = getAvatarUri()
        listeners.forEach { it.onHello(ver, accent, avatar) }
    }

    fun publishTrackFromUi(
        id: String,
        title: String,
        artist: String,
        artworkUrl: String,
        durationMs: Long,
        positionMs: Long,
        playing: Boolean,
        playbackRate: Float,
        accentHex: String
    ) {
        val anchor = SystemClock.elapsedRealtime()
        val sameTrack = currentTrack.id == id && id.isNotBlank()
        val immediateArtUri = if (sameTrack) currentTrack.artworkUri else ""
        val immediateAccent = if (sameTrack && currentTrack.accentHex.isNotBlank()) {
            currentTrack.accentHex
        } else {
            accentHex.ifBlank { "#38BDF8" }
        }
        val next = VelunaTrackSnapshot(
            id = id,
            title = title,
            artist = artist,
            artworkUri = immediateArtUri,
            durationMs = durationMs.coerceAtLeast(0L),
            positionMs = positionMs.coerceAtLeast(0L),
            anchorElapsedRealtimeMs = anchor,
            playing = playing,
            playbackRate = if (playbackRate > 0f) playbackRate else 1.0f,
            accentHex = immediateAccent
        )
        currentTrack = next
        listeners.forEach { it.onTrackState(next) }

        val ctx = appContext ?: return
        if (!sameTrack && artworkUrl.isNotBlank()) {
            scope.launch {
                val cached = VelunaArtworkStore.cacheArtworkAndAccent(ctx, id, artworkUrl)
                if (currentTrack.id == id) {
                    val enriched = currentTrack.copy(
                        artworkUri = cached.contentUri,
                        accentHex = cached.accentHex
                    )
                    currentTrack = enriched
                    listeners.forEach { it.onTrackState(enriched) }
                }
            }
        }
    }

    fun publishDiscretePlaybackChange(
        playing: Boolean,
        positionMs: Long,
        durationMs: Long,
        playbackRate: Float
    ) {
        val next = currentTrack.copy(
            playing = playing,
            positionMs = positionMs.coerceAtLeast(0L),
            durationMs = if (durationMs > 0L) durationMs else currentTrack.durationMs,
            playbackRate = if (playbackRate > 0f) playbackRate else 1.0f,
            anchorElapsedRealtimeMs = SystemClock.elapsedRealtime()
        )
        currentTrack = next
        listeners.forEach { it.onTrackState(next) }
    }

    fun publishLyric(line: String, startMs: Long, endMs: Long, synced: Boolean) {
        val next = VelunaLyricSnapshot(line, startMs, endMs, synced)
        if (next == currentLyric) return
        currentLyric = next
        listeners.forEach { it.onLyricLine(next) }
    }

    fun notifyVisibilityChanged(inBackground: Boolean) {
        if (appInBackground == inBackground) return
        appInBackground = inBackground
        listeners.forEach { it.onVisibilityChanged(inBackground) }
    }

    fun dispatchPlayPause() {
        transportTarget?.playPause()
        webCallback?.invoke("playPause", 0L)
    }

    fun dispatchNext() {
        transportTarget?.next()
        webCallback?.invoke("next", 0L)
    }

    fun dispatchPrevious() {
        transportTarget?.previous()
        webCallback?.invoke("previous", 0L)
    }

    fun dispatchSeek(positionMs: Long) {
        transportTarget?.seekTo(positionMs)
        webCallback?.invoke("seek", positionMs)
    }

    fun dispatchFocusApp() {
        transportTarget?.focusApp()
    }
}

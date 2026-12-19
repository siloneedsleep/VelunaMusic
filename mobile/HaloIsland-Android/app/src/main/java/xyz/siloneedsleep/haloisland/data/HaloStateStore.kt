package xyz.siloneedsleep.haloisland.data

import android.content.Context
import android.os.PowerManager
import android.os.SystemClock
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import xyz.siloneedsleep.haloisland.ipc.VelunaIpcClient
import xyz.siloneedsleep.haloisland.media.HaloMediaFallbackManager
import xyz.siloneedsleep.haloisland.model.HaloLyricState
import xyz.siloneedsleep.haloisland.model.HaloSourceMode
import xyz.siloneedsleep.haloisland.model.HaloTrackState
import xyz.siloneedsleep.haloisland.model.HaloUiSnapshot

object HaloStateStore {
    private val _snapshot = MutableStateFlow(HaloUiSnapshot())
    val snapshot: StateFlow<HaloUiSnapshot> = _snapshot.asStateFlow()

    @Volatile
    private var appContext: Context? = null

    @Volatile
    private var ipcClient: VelunaIpcClient? = null

    @Volatile
    private var fallbackManager: HaloMediaFallbackManager? = null

    private var ipcTrack = HaloTrackState()
    private var ipcLyric = HaloLyricState()
    private var fallbackTrack = HaloTrackState()

    fun init(context: Context) {
        if (appContext != null) return
        val ctx = context.applicationContext
        appContext = ctx
        val power = ctx.getSystemService(PowerManager::class.java)
        _snapshot.update { it.copy(isInteractive = power?.isInteractive ?: true) }
        ipcClient = VelunaIpcClient(ctx)
        fallbackManager = HaloMediaFallbackManager(ctx)
    }

    fun startBridge() {
        ipcClient?.start()
        fallbackManager?.start()
    }

    fun stopBridge() {
        ipcClient?.stop()
        fallbackManager?.stop()
    }

    fun onVelunaPackageActive() {
        ipcClient?.tryBindFromHint()
    }

    fun refreshFallbackSessions() {
        fallbackManager?.refreshSessions()
    }

    fun setInteractive(interactive: Boolean) {
        _snapshot.update { it.copy(isInteractive = interactive) }
    }

    fun setOverlayRunning(running: Boolean) {
        _snapshot.update { it.copy(overlayRunning = running) }
    }

    fun setAccessibilityActive(active: Boolean) {
        _snapshot.update { it.copy(accessibilityActive = active) }
    }

    fun setExpanded(expanded: Boolean) {
        _snapshot.update { it.copy(isExpanded = expanded) }
    }

    fun toggleExpanded() {
        _snapshot.update { it.copy(isExpanded = !it.isExpanded) }
    }

    fun setCalibrationActive(active: Boolean) {
        _snapshot.update { it.copy(calibrationActive = active) }
    }

    fun onVelunaHello(version: String, accentHex: String, avatarUri: String?) {
        val safeAccent = sanitizeAccentHex(accentHex)
        ipcTrack = ipcTrack.copy(accentHex = safeAccent)
        _snapshot.update { current ->
            current.copy(
                velunaConnected = true,
                velunaVersion = version,
                velunaAvatarUri = avatarUri?.takeIf { uri -> uri.isNotBlank() },
                sourceMode = HaloSourceMode.VELUNA_IPC,
                track = if (ipcTrack.hasTrack()) ipcTrack else current.track.copy(accentHex = safeAccent)
            )
        }
    }

    fun onVelunaConnectedChanged(connected: Boolean) {
        synchronized(this) {
            if (!connected) {
                ipcTrack = HaloTrackState()
                ipcLyric = HaloLyricState()
            }
            _snapshot.update { current ->
                if (connected) {
                    current.copy(
                        velunaConnected = true,
                        sourceMode = HaloSourceMode.VELUNA_IPC
                    )
                } else {
                    val useFallback = fallbackTrack.hasTrack()
                    current.copy(
                        velunaConnected = false,
                        velunaVersion = "",
                        velunaInBackground = false,
                        sourceMode = if (useFallback) HaloSourceMode.MEDIA_SESSION else HaloSourceMode.IDLE,
                        track = if (useFallback) fallbackTrack else HaloTrackState(),
                        lyric = HaloLyricState()
                    )
                }
            }
        }
    }

    fun onVelunaTrack(track: HaloTrackState) {
        synchronized(this) {
            val sanitized = track.copy(accentHex = sanitizeAccentHex(track.accentHex))
            val changed = ipcTrack.id != sanitized.id && sanitized.id.isNotBlank()
            ipcTrack = sanitized
            _snapshot.update { current ->
                val mode = if (sanitized.hasTrack()) HaloSourceMode.VELUNA_IPC else if (fallbackTrack.hasTrack()) HaloSourceMode.MEDIA_SESSION else HaloSourceMode.IDLE
                current.copy(
                    velunaConnected = true,
                    sourceMode = mode,
                    track = if (mode == HaloSourceMode.VELUNA_IPC) sanitized else fallbackTrack,
                    skipDirectionToken = if (changed) current.skipDirectionToken + 1 else current.skipDirectionToken,
                    skipDirection = 1
                )
            }
        }
    }

    fun onVelunaLyric(lyric: HaloLyricState) {
        synchronized(this) {
            ipcLyric = lyric
            _snapshot.update { current ->
                if (current.velunaConnected) current.copy(lyric = lyric) else current
            }
        }
    }

    fun onVelunaVisibility(inBackground: Boolean) {
        _snapshot.update { current ->
            val shouldPulse = inBackground && current.track.playing
            current.copy(
                velunaInBackground = inBackground,
                handoffPulseToken = if (shouldPulse) current.handoffPulseToken + 1 else current.handoffPulseToken
            )
        }
    }

    fun onFallbackTrack(track: HaloTrackState) {
        synchronized(this) {
            val sanitized = track.copy(accentHex = sanitizeAccentHex(track.accentHex))
            val changed = fallbackTrack.id != sanitized.id && sanitized.id.isNotBlank()
            fallbackTrack = sanitized
            _snapshot.update { current ->
                if (current.velunaConnected && ipcTrack.hasTrack()) {
                    current
                } else {
                    val mode = if (sanitized.hasTrack()) HaloSourceMode.MEDIA_SESSION else HaloSourceMode.IDLE
                    current.copy(
                        sourceMode = mode,
                        track = sanitized,
                        lyric = if (mode == HaloSourceMode.MEDIA_SESSION) HaloLyricState() else current.lyric,
                        skipDirectionToken = if (changed && !current.velunaConnected) current.skipDirectionToken + 1 else current.skipDirectionToken,
                        skipDirection = 1
                    )
                }
            }
        }
    }

    fun playPause() {
        val current = _snapshot.value
        if (current.velunaConnected && ipcClient?.playPause() == true) {
            return
        }
        fallbackManager?.playPause()
    }

    fun next() {
        _snapshot.update { it.copy(skipDirectionToken = it.skipDirectionToken + 1, skipDirection = 1) }
        val current = _snapshot.value
        if (current.velunaConnected && ipcClient?.next() == true) {
            return
        }
        fallbackManager?.next()
    }

    fun previous() {
        _snapshot.update { it.copy(skipDirectionToken = it.skipDirectionToken + 1, skipDirection = -1) }
        val current = _snapshot.value
        if (current.velunaConnected && ipcClient?.previous() == true) {
            return
        }
        fallbackManager?.previous()
    }

    fun seekTo(positionMs: Long) {
        val now = SystemClock.elapsedRealtime()
        val current = _snapshot.value
        val clamped = positionMs.coerceIn(0L, current.track.durationMs.coerceAtLeast(0L))
        _snapshot.update {
            it.copy(
                track = it.track.copy(
                    positionMs = clamped,
                    anchorElapsedRealtimeMs = now
                )
            )
        }
        if (current.velunaConnected && ipcClient?.seekTo(clamped) == true) {
            return
        }
        fallbackManager?.seekTo(clamped)
    }

    fun focusActiveApp() {
        val current = _snapshot.value
        if (current.velunaConnected && ipcClient?.focusApp() == true) {
            setExpanded(false)
            return
        }
        fallbackManager?.focusApp()
        setExpanded(false)
    }

    private fun sanitizeAccentHex(raw: String): String {
        val cleaned = raw.trim()
        if (Regex("^#[0-9a-fA-F]{6}$").matches(cleaned)) return cleaned
        if (Regex("^#[0-9a-fA-F]{8}$").matches(cleaned)) return cleaned
        return "#38BDF8"
    }
}

package xyz.siloneedsleep.velunamusic.ipc

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.RemoteCallbackList
import android.os.RemoteException
import xyz.siloneedsleep.veluna.ipc.IVelunaHaloBridge
import xyz.siloneedsleep.veluna.ipc.IVelunaHaloCallback
import xyz.siloneedsleep.velunamusic.media.HaloBridgeListener
import xyz.siloneedsleep.velunamusic.media.VelunaLyricSnapshot
import xyz.siloneedsleep.velunamusic.media.VelunaPlaybackHolder
import xyz.siloneedsleep.velunamusic.media.VelunaTrackSnapshot

class VelunaHaloBridgeService : Service(), HaloBridgeListener {

    private val callbacks = object : RemoteCallbackList<IVelunaHaloCallback>() {
        override fun onCallbackDied(callback: IVelunaHaloCallback?) {
            super.onCallbackDied(callback)
            updateConnectedCount()
        }
    }

    private val binder = object : IVelunaHaloBridge.Stub() {
        override fun registerCallback(callback: IVelunaHaloCallback?) {
            if (callback == null) return
            callbacks.register(callback)
            updateConnectedCount()
            sendSnapshotTo(callback)
        }

        override fun unregisterCallback(callback: IVelunaHaloCallback?) {
            if (callback == null) return
            callbacks.unregister(callback)
            updateConnectedCount()
        }

        override fun requestSnapshot() {
            broadcastSnapshot()
        }

        override fun playPause() {
            VelunaPlaybackHolder.dispatchPlayPause()
        }

        override fun next() {
            VelunaPlaybackHolder.dispatchNext()
        }

        override fun previous() {
            VelunaPlaybackHolder.dispatchPrevious()
        }

        override fun seekTo(positionMs: Long) {
            VelunaPlaybackHolder.dispatchSeek(positionMs)
        }

        override fun focusApp() {
            VelunaPlaybackHolder.dispatchFocusApp()
        }
    }

    override fun onCreate() {
        super.onCreate()
        VelunaPlaybackHolder.registerListener(this)
        sendBridgeReadyBroadcast(this)
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onDestroy() {
        VelunaPlaybackHolder.unregisterListener(this)
        callbacks.kill()
        VelunaPlaybackHolder.connectedClientsCount = 0
        super.onDestroy()
    }

    override fun onHello(version: String, accentHex: String, avatarUri: String) {
        forEachCallback { cb ->
            cb.onHello(version, accentHex, avatarUri)
        }
    }

    override fun onTrackState(snapshot: VelunaTrackSnapshot) {
        forEachCallback { cb ->
            cb.onTrackState(
                snapshot.id,
                snapshot.title,
                snapshot.artist,
                snapshot.artworkUri,
                snapshot.durationMs,
                snapshot.positionMs,
                snapshot.anchorElapsedRealtimeMs,
                snapshot.playing,
                snapshot.playbackRate,
                snapshot.accentHex
            )
        }
    }

    override fun onLyricLine(lyric: VelunaLyricSnapshot) {
        forEachCallback { cb ->
            cb.onLyricLine(lyric.currentLine, lyric.lineStartMs, lyric.lineEndMs, lyric.synced)
        }
    }

    override fun onVisibilityChanged(inBackground: Boolean) {
        forEachCallback { cb ->
            cb.onAppVisibilityChanged(inBackground)
        }
    }

    private fun broadcastSnapshot() {
        val version = VelunaPlaybackHolder.getAppVersion()
        val track = VelunaPlaybackHolder.getCurrentTrack()
        val avatar = VelunaPlaybackHolder.getAvatarUri()
        val lyric = VelunaPlaybackHolder.getCurrentLyric()
        forEachCallback { cb ->
            cb.onHello(version, track.accentHex, avatar)
            if (track.title.isNotBlank() || track.id.isNotBlank()) {
                cb.onTrackState(
                    track.id,
                    track.title,
                    track.artist,
                    track.artworkUri,
                    track.durationMs,
                    track.positionMs,
                    track.anchorElapsedRealtimeMs,
                    track.playing,
                    track.playbackRate,
                    track.accentHex
                )
            }
            if (lyric.currentLine.isNotBlank()) {
                cb.onLyricLine(lyric.currentLine, lyric.lineStartMs, lyric.lineEndMs, lyric.synced)
            }
        }
    }

    private fun sendSnapshotTo(cb: IVelunaHaloCallback) {
        val version = VelunaPlaybackHolder.getAppVersion()
        val track = VelunaPlaybackHolder.getCurrentTrack()
        val avatar = VelunaPlaybackHolder.getAvatarUri()
        val lyric = VelunaPlaybackHolder.getCurrentLyric()
        try {
            cb.onHello(version, track.accentHex, avatar)
            if (track.title.isNotBlank() || track.id.isNotBlank()) {
                cb.onTrackState(
                    track.id,
                    track.title,
                    track.artist,
                    track.artworkUri,
                    track.durationMs,
                    track.positionMs,
                    track.anchorElapsedRealtimeMs,
                    track.playing,
                    track.playbackRate,
                    track.accentHex
                )
            }
            if (lyric.currentLine.isNotBlank()) {
                cb.onLyricLine(lyric.currentLine, lyric.lineStartMs, lyric.lineEndMs, lyric.synced)
            }
        } catch (_: RemoteException) {
        }
    }

    private fun forEachCallback(action: (IVelunaHaloCallback) -> Unit) {
        val count = callbacks.beginBroadcast()
        try {
            for (i in 0 until count) {
                try {
                    action(callbacks.getBroadcastItem(i))
                } catch (_: RemoteException) {
                }
            }
        } finally {
            callbacks.finishBroadcast()
        }
        VelunaPlaybackHolder.connectedClientsCount = count
    }

    private fun updateConnectedCount() {
        val count = callbacks.registeredCallbackCount
        VelunaPlaybackHolder.connectedClientsCount = count
    }

    companion object {
        const val ACTION_BRIDGE_READY = "xyz.siloneedsleep.veluna.ACTION_BRIDGE_READY"
        const val PERMISSION_HALO_IPC = "xyz.siloneedsleep.veluna.permission.HALO_IPC"
        const val HALO_PACKAGE = "xyz.siloneedsleep.haloisland"

        fun sendBridgeReadyBroadcast(context: Context) {
            val intent = Intent(ACTION_BRIDGE_READY).apply {
                `package` = HALO_PACKAGE
            }
            try {
                context.sendBroadcast(intent, PERMISSION_HALO_IPC)
            } catch (_: SecurityException) {
            }
        }
    }
}

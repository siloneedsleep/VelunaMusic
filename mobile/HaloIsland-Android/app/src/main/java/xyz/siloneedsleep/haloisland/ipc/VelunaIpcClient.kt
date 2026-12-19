package xyz.siloneedsleep.haloisland.ipc

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.RemoteException
import android.os.SystemClock
import androidx.core.content.ContextCompat
import xyz.siloneedsleep.haloisland.data.HaloStateStore
import xyz.siloneedsleep.haloisland.model.HaloLyricState
import xyz.siloneedsleep.haloisland.model.HaloTrackState
import xyz.siloneedsleep.veluna.ipc.IVelunaHaloBridge
import xyz.siloneedsleep.veluna.ipc.IVelunaHaloCallback

class VelunaIpcClient(private val context: Context) {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var started = false
    private var isBound = false
    private var bindingInProgress = false
    private var retryAttempt = 0

    @Volatile
    private var bridge: IVelunaHaloBridge? = null

    private val deathRecipient = IBinder.DeathRecipient {
        mainHandler.post {
            handleRemoteLost(scheduleRetry = false)
        }
    }

    private val callback = object : IVelunaHaloCallback.Stub() {
        override fun onHello(appVersion: String?, accentHex: String?, avatarUri: String?) {
            HaloStateStore.onVelunaHello(
                version = appVersion.orEmpty(),
                accentHex = accentHex ?: DEFAULT_ACCENT,
                avatarUri = avatarUri
            )
        }

        override fun onTrackState(
            id: String?,
            title: String?,
            artist: String?,
            artworkUri: String?,
            durationMs: Long,
            positionMs: Long,
            anchorElapsedRealtimeMs: Long,
            playing: Boolean,
            playbackRate: Float,
            accentHex: String?
        ) {
            val anchor = if (anchorElapsedRealtimeMs > 0L) anchorElapsedRealtimeMs else SystemClock.elapsedRealtime()
            HaloStateStore.onVelunaTrack(
                HaloTrackState(
                    id = id.orEmpty(),
                    title = title.orEmpty(),
                    artist = artist.orEmpty(),
                    artworkUri = artworkUri?.takeIf { it.isNotBlank() },
                    fallbackArtwork = null,
                    durationMs = durationMs.coerceAtLeast(0L),
                    positionMs = positionMs.coerceAtLeast(0L),
                    anchorElapsedRealtimeMs = anchor,
                    playing = playing,
                    playbackRate = if (playbackRate > 0f) playbackRate else 1.0f,
                    accentHex = accentHex ?: DEFAULT_ACCENT,
                    sourcePackage = VELUNA_PACKAGE
                )
            )
        }

        override fun onLyricLine(
            currentLine: String?,
            lineStartMs: Long,
            lineEndMs: Long,
            synced: Boolean
        ) {
            HaloStateStore.onVelunaLyric(
                HaloLyricState(
                    currentLine = currentLine.orEmpty(),
                    lineStartMs = lineStartMs,
                    lineEndMs = lineEndMs,
                    synced = synced
                )
            )
        }

        override fun onAppVisibilityChanged(inBackground: Boolean) {
            HaloStateStore.onVelunaVisibility(inBackground)
        }
    }

    private val serviceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            bindingInProgress = false
            if (service == null) {
                handleRemoteLost(scheduleRetry = true)
                return
            }
            retryAttempt = 0
            try {
                service.linkToDeath(deathRecipient, 0)
            } catch (_: RemoteException) {
                handleRemoteLost(scheduleRetry = false)
                return
            }
            val proxy = IVelunaHaloBridge.Stub.asInterface(service)
            bridge = proxy
            HaloStateStore.onVelunaConnectedChanged(true)
            try {
                proxy.registerCallback(callback)
                proxy.requestSnapshot()
            } catch (_: RemoteException) {
                handleRemoteLost(scheduleRetry = false)
            }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            handleRemoteLost(scheduleRetry = false)
        }

        override fun onBindingDied(name: ComponentName?) {
            handleRemoteLost(scheduleRetry = false)
        }
    }

    private val readyReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            if (intent?.action == ACTION_BRIDGE_READY) {
                retryAttempt = 0
                tryBindInternal()
            }
        }
    }

    private val retryRunnable = Runnable {
        if (started && bridge == null && !bindingInProgress) {
            tryBindInternal()
        }
    }

    fun start() {
        if (started) return
        started = true
        val filter = IntentFilter(ACTION_BRIDGE_READY)
        ContextCompat.registerReceiver(
            context,
            readyReceiver,
            filter,
            PERMISSION_HALO_IPC,
            mainHandler,
            ContextCompat.RECEIVER_EXPORTED
        )
        tryBindInternal()
    }

    fun stop() {
        if (!started) return
        started = false
        mainHandler.removeCallbacks(retryRunnable)
        try {
            context.unregisterReceiver(readyReceiver)
        } catch (_: IllegalArgumentException) {
        }
        detachAndUnbind()
        HaloStateStore.onVelunaConnectedChanged(false)
    }

    fun tryBindFromHint() {
        if (!started || bridge != null || bindingInProgress) return
        retryAttempt = 0
        tryBindInternal()
    }

    fun playPause(): Boolean = dispatch { it.playPause() }

    fun next(): Boolean = dispatch { it.next() }

    fun previous(): Boolean = dispatch { it.previous() }

    fun seekTo(positionMs: Long): Boolean = dispatch { it.seekTo(positionMs) }

    fun focusApp(): Boolean = dispatch { it.focusApp() }

    private fun dispatch(block: (IVelunaHaloBridge) -> Unit): Boolean {
        val proxy = bridge ?: return false
        return try {
            block(proxy)
            true
        } catch (_: RemoteException) {
            mainHandler.post { handleRemoteLost(scheduleRetry = false) }
            false
        }
    }

    private fun tryBindInternal() {
        if (!started || bridge != null || bindingInProgress) return
        if (!isVelunaInstalled()) {
            return
        }
        val intent = Intent(ACTION_BIND_BRIDGE).apply {
            `package` = VELUNA_PACKAGE
        }
        val resolved = context.packageManager.resolveService(intent, 0) ?: return
        intent.component = ComponentName(resolved.serviceInfo.packageName, resolved.serviceInfo.name)
        bindingInProgress = true
        val ok = try {
            context.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE)
        } catch (_: SecurityException) {
            false
        } catch (_: IllegalArgumentException) {
            false
        }
        if (ok) {
            isBound = true
        } else {
            bindingInProgress = false
            scheduleBackoffRetry()
        }
    }

    private fun handleRemoteLost(scheduleRetry: Boolean) {
        detachAndUnbind()
        HaloStateStore.onVelunaConnectedChanged(false)
        if (scheduleRetry) {
            scheduleBackoffRetry()
        }
    }

    private fun scheduleBackoffRetry() {
        if (!started || retryAttempt >= BACKOFF_DELAYS_MS.size) return
        val delay = BACKOFF_DELAYS_MS[retryAttempt]
        retryAttempt += 1
        mainHandler.removeCallbacks(retryRunnable)
        mainHandler.postDelayed(retryRunnable, delay)
    }

    private fun detachAndUnbind() {
        val proxy = bridge
        bridge = null
        bindingInProgress = false
        if (proxy != null) {
            try {
                proxy.unregisterCallback(callback)
            } catch (_: RemoteException) {
            }
            try {
                proxy.asBinder().unlinkToDeath(deathRecipient, 0)
            } catch (_: NoSuchElementException) {
            }
        }
        if (isBound) {
            isBound = false
            try {
                context.unbindService(serviceConnection)
            } catch (_: IllegalArgumentException) {
            }
        }
    }

    private fun isVelunaInstalled(): Boolean {
        return try {
            context.packageManager.getPackageInfo(
                VELUNA_PACKAGE,
                PackageManager.PackageInfoFlags.of(0L)
            )
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        } catch (_: NoSuchMethodError) {
            try {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageInfo(VELUNA_PACKAGE, 0)
                true
            } catch (_: PackageManager.NameNotFoundException) {
                false
            }
        }
    }

    companion object {
        const val VELUNA_PACKAGE = "xyz.siloneedsleep.velunamusic"
        const val ACTION_BIND_BRIDGE = "xyz.siloneedsleep.veluna.ACTION_BIND_HALO_BRIDGE"
        const val ACTION_BRIDGE_READY = "xyz.siloneedsleep.veluna.ACTION_BRIDGE_READY"
        const val PERMISSION_HALO_IPC = "xyz.siloneedsleep.veluna.permission.HALO_IPC"
        private const val DEFAULT_ACCENT = "#38BDF8"
        private val BACKOFF_DELAYS_MS = longArrayOf(2000L, 6000L, 18000L)
    }
}

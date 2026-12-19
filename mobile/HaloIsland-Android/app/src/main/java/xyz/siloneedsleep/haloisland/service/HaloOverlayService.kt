package xyz.siloneedsleep.haloisland.service

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import xyz.siloneedsleep.haloisland.HaloApplication
import xyz.siloneedsleep.haloisland.MainActivity
import xyz.siloneedsleep.haloisland.R
import xyz.siloneedsleep.haloisland.data.HaloPreferences
import xyz.siloneedsleep.haloisland.data.HaloStateStore
import xyz.siloneedsleep.haloisland.model.HaloSourceMode
import xyz.siloneedsleep.haloisland.overlay.OverlayComposeHost

class HaloOverlayService : Service() {

    private var serviceScope: CoroutineScope? = null
    private var overlayHost: OverlayComposeHost? = null
    private var screenReceiverRegistered = false

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_ON -> HaloStateStore.setInteractive(true)
                Intent.ACTION_SCREEN_OFF -> HaloStateStore.setInteractive(false)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        startForegroundSafely()
        registerScreenReceiver()
        HaloStateStore.setOverlayRunning(true)
        HaloStateStore.startBridge()

        overlayHost = OverlayComposeHost(
            context = this,
            windowType = WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            onOpenSettings = ::openSettingsActivity
        )

        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        serviceScope = scope
        scope.launch {
            combine(HaloPreferences.config, HaloStateStore.snapshot) { cfg, snap ->
                Triple(cfg.overlayEnabled, cfg.useAccessibilityOverlay && snap.accessibilityActive, snap.sourceMode)
            }.collect { (enabled, hostedByAccessibility, sourceMode) ->
                if (!enabled) {
                    overlayHost?.detach()
                    stopSelf()
                    return@collect
                }
                if (hostedByAccessibility || !Settings.canDrawOverlays(this@HaloOverlayService)) {
                    overlayHost?.detach()
                } else {
                    overlayHost?.attach()
                }
                updateNotification(sourceMode)
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            HaloPreferences.update { it.copy(overlayEnabled = false) }
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onDestroy() {
        serviceScope?.cancel()
        serviceScope = null
        overlayHost?.detach()
        overlayHost = null
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenReceiver)
            } catch (_: IllegalArgumentException) {
            }
            screenReceiverRegistered = false
        }
        HaloStateStore.setOverlayRunning(false)
        if (!HaloStateStore.snapshot.value.accessibilityActive) {
            HaloStateStore.stopBridge()
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun registerScreenReceiver() {
        if (screenReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
        }
        ContextCompat.registerReceiver(
            this,
            screenReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
        screenReceiverRegistered = true
    }

    private fun startForegroundSafely() {
        val notification = buildNotification(HaloStateStore.snapshot.value.sourceMode)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun updateNotification(mode: HaloSourceMode) {
        val manager = getSystemService(android.app.NotificationManager::class.java) ?: return
        manager.notify(NOTIFICATION_ID, buildNotification(mode))
    }

    private fun buildNotification(mode: HaloSourceMode): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            100,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            101,
            Intent(this, HaloOverlayService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val contentText = when (mode) {
            HaloSourceMode.VELUNA_IPC -> getString(R.string.overlay_notification_connected)
            HaloSourceMode.MEDIA_SESSION -> getString(R.string.overlay_notification_fallback)
            HaloSourceMode.IDLE -> getString(R.string.overlay_notification_waiting)
        }
        return NotificationCompat.Builder(this, HaloApplication.OVERLAY_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_halo_notification)
            .setContentTitle(getString(R.string.overlay_notification_title))
            .setContentText(contentText)
            .setContentIntent(openIntent)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(0, getString(R.string.overlay_action_stop), stopIntent)
            .build()
    }

    private fun openSettingsActivity() {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        startActivity(intent)
    }

    companion object {
        const val ACTION_STOP = "xyz.siloneedsleep.haloisland.ACTION_STOP_OVERLAY"
        private const val NOTIFICATION_ID = 7001

        fun start(context: Context) {
            val intent = Intent(context, HaloOverlayService::class.java)
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, HaloOverlayService::class.java))
        }
    }
}

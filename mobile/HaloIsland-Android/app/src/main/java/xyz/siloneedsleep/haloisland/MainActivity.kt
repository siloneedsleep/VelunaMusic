package xyz.siloneedsleep.haloisland

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import xyz.siloneedsleep.haloisland.data.HaloPreferences
import xyz.siloneedsleep.haloisland.data.HaloStateStore
import xyz.siloneedsleep.haloisland.service.HaloAccessibilityService
import xyz.siloneedsleep.haloisland.service.HaloOverlayService
import xyz.siloneedsleep.haloisland.ui.settings.HaloSettingsScreen
import xyz.siloneedsleep.haloisland.ui.settings.PermissionStatus
import xyz.siloneedsleep.haloisland.ui.theme.HaloTheme

class MainActivity : ComponentActivity() {

    private var permissionStatus by mutableStateOf(PermissionStatus())

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {
        refreshPermissionsAndOverlay()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        refreshPermissionsAndOverlay()
        setContent {
            HaloTheme {
                val snapshot by HaloStateStore.snapshot.collectAsState()
                val config by HaloPreferences.config.collectAsState()
                HaloSettingsScreen(
                    snapshot = snapshot,
                    config = config,
                    permissions = permissionStatus,
                    onUpdateConfig = { transform ->
                        HaloPreferences.update(transform)
                        syncOverlayServiceState()
                    },
                    onToggleTestExpand = { HaloStateStore.toggleExpanded() },
                    onOpenOverlayPermission = { openOverlaySettings() },
                    onOpenNotificationListener = { openNotificationListenerSettings() },
                    onOpenBatterySettings = { openBatteryOptimizationSettings() },
                    onRequestPostNotifications = { requestPostNotificationPermission() },
                    onOpenAccessibilitySettings = { openAccessibilitySettings() }
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        refreshPermissionsAndOverlay()
    }

    private fun refreshPermissionsAndOverlay() {
        val power = getSystemService(PowerManager::class.java)
        val hasOverlay = Settings.canDrawOverlays(this)
        val hasNotifListener = NotificationManagerCompat.getEnabledListenerPackages(this)
            .contains(packageName)
        val ignoringBattery = power?.isIgnoringBatteryOptimizations(packageName) ?: false
        val hasPostNotif = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
        val hasAccessibility = isAccessibilityServiceEnabled(this)

        permissionStatus = PermissionStatus(
            overlayGranted = hasOverlay,
            notificationListenerGranted = hasNotifListener,
            batteryUnrestricted = ignoringBattery,
            postNotificationsGranted = hasPostNotif,
            accessibilityEnabled = hasAccessibility
        )
        syncOverlayServiceState()
    }

    private fun syncOverlayServiceState() {
        val cfg = HaloPreferences.config.value
        val canStart = Settings.canDrawOverlays(this) || permissionStatus.accessibilityEnabled
        val running = HaloStateStore.snapshot.value.overlayRunning
        if (cfg.overlayEnabled && canStart && !running) {
            HaloOverlayService.start(this)
        } else if (!cfg.overlayEnabled && running) {
            HaloOverlayService.stop(this)
        }
    }

    private fun openOverlaySettings() {
        val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:$packageName")
        )
        startActivity(intent)
    }

    private fun openNotificationListenerSettings() {
        startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
    }

    private fun openBatteryOptimizationSettings() {
        val directIntent = Intent(
            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:$packageName")
        )
        try {
            startActivity(directIntent)
        } catch (_: RuntimeException) {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
    }

    private fun requestPostNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    private fun openAccessibilitySettings() {
        startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
    }

    private fun isAccessibilityServiceEnabled(context: Context): Boolean {
        val expected = ComponentName(context, HaloAccessibilityService::class.java).flattenToString()
        val enabled = Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ) ?: return false
        return enabled.split(':').any { it.equals(expected, ignoreCase = true) }
    }
}

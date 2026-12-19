package xyz.siloneedsleep.haloisland.service

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import xyz.siloneedsleep.haloisland.MainActivity
import xyz.siloneedsleep.haloisland.data.HaloPreferences
import xyz.siloneedsleep.haloisland.data.HaloStateStore
import xyz.siloneedsleep.haloisland.overlay.OverlayComposeHost

class HaloAccessibilityService : AccessibilityService() {

    private var scope: CoroutineScope? = null
    private var overlayHost: OverlayComposeHost? = null

    override fun onServiceConnected() {
        super.onServiceConnected()
        HaloStateStore.setAccessibilityActive(true)
        HaloStateStore.startBridge()
        overlayHost = OverlayComposeHost(
            context = this,
            windowType = WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            onOpenSettings = {
                startActivity(
                    Intent(this, MainActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    }
                )
            }
        )
        val localScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        scope = localScope
        localScope.launch {
            HaloPreferences.config.collect { cfg ->
                if (cfg.overlayEnabled && cfg.useAccessibilityOverlay) {
                    overlayHost?.attach()
                } else {
                    overlayHost?.detach()
                }
            }
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    }

    override fun onInterrupt() {
    }

    override fun onDestroy() {
        scope?.cancel()
        scope = null
        overlayHost?.detach()
        overlayHost = null
        HaloStateStore.setAccessibilityActive(false)
        if (!HaloStateStore.snapshot.value.overlayRunning) {
            HaloStateStore.stopBridge()
        }
        super.onDestroy()
    }
}

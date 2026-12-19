package xyz.siloneedsleep.haloisland.overlay

import android.content.Context
import android.graphics.PixelFormat
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.SavedStateRegistry
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import xyz.siloneedsleep.haloisland.data.HaloPreferences
import xyz.siloneedsleep.haloisland.data.HaloStateStore
import xyz.siloneedsleep.haloisland.model.HaloConfig
import xyz.siloneedsleep.haloisland.ui.overlay.HaloIslandOverlay
import xyz.siloneedsleep.haloisland.ui.theme.HaloTheme
import kotlin.math.min
import kotlin.math.roundToInt

class OverlayComposeHost(
    private val context: Context,
    private val windowType: Int,
    private val onOpenSettings: () -> Unit
) : SavedStateRegistryOwner, ViewModelStoreOwner {

    private val windowManager = context.getSystemService(WindowManager::class.java)
    private val lifecycleRegistry = LifecycleRegistry(this)
    private val savedStateController = SavedStateRegistryController.create(this)
    private val store = ViewModelStore()
    private var scope: CoroutineScope? = null
    private var layoutJob: Job? = null
    private var rootContainer: FrameLayout? = null
    private var composeView: ComposeView? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private var attached = false

    override val lifecycle: Lifecycle
        get() = lifecycleRegistry

    override val savedStateRegistry: SavedStateRegistry
        get() = savedStateController.savedStateRegistry

    override val viewModelStore: ViewModelStore
        get() = store

    fun attach() {
        if (attached || windowManager == null) return
        savedStateController.performAttach()
        savedStateController.performRestore(null)
        lifecycleRegistry.handleLifecycleEvent(Lifecycle.Event.ON_CREATE)
        lifecycleRegistry.handleLifecycleEvent(Lifecycle.Event.ON_START)
        lifecycleRegistry.handleLifecycleEvent(Lifecycle.Event.ON_RESUME)

        val container = object : FrameLayout(context) {
            override fun dispatchTouchEvent(ev: MotionEvent?): Boolean {
                if (ev?.actionMasked == MotionEvent.ACTION_OUTSIDE) {
                    if (HaloStateStore.snapshot.value.isExpanded) {
                        HaloStateStore.setExpanded(false)
                    }
                    return false
                }
                return super.dispatchTouchEvent(ev)
            }
        }
        container.setViewTreeLifecycleOwner(this)
        container.setViewTreeSavedStateRegistryOwner(this)
        container.setViewTreeViewModelStoreOwner(this)

        val view = ComposeView(context).apply {
            setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
            setViewTreeLifecycleOwner(this@OverlayComposeHost)
            setViewTreeSavedStateRegistryOwner(this@OverlayComposeHost)
            setViewTreeViewModelStoreOwner(this@OverlayComposeHost)
            setContent {
                HaloTheme {
                    val snapshot by HaloStateStore.snapshot.collectAsState()
                    val config by HaloPreferences.config.collectAsState()
                    HaloIslandOverlay(
                        snapshot = snapshot,
                        config = config,
                        isPreview = false,
                        onToggleExpand = { HaloStateStore.toggleExpanded() },
                        onCollapse = { HaloStateStore.setExpanded(false) },
                        onPlayPause = { HaloStateStore.playPause() },
                        onNext = { HaloStateStore.next() },
                        onPrevious = { HaloStateStore.previous() },
                        onSeekTo = { pos -> HaloStateStore.seekTo(pos) },
                        onFocusApp = { HaloStateStore.focusActiveApp() },
                        onLongPressSettings = onOpenSettings
                    )
                }
            }
        }
        container.addView(
            view,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        val params = buildLayoutParams(HaloPreferences.config.value, false)
        try {
            windowManager.addView(container, params)
            rootContainer = container
            composeView = view
            layoutParams = params
            attached = true
            startObservingLayout()
        } catch (_: RuntimeException) {
            tearDownLifecycle()
        }
    }

    fun detach() {
        layoutJob?.cancel()
        layoutJob = null
        scope?.cancel()
        scope = null
        val container = rootContainer
        if (attached && container != null && windowManager != null) {
            try {
                windowManager.removeViewImmediate(container)
            } catch (_: IllegalArgumentException) {
            }
        }
        rootContainer = null
        composeView = null
        layoutParams = null
        attached = false
        tearDownLifecycle()
    }

    private fun startObservingLayout() {
        val localScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        scope = localScope
        layoutJob = localScope.launch {
            combine(HaloPreferences.config, HaloStateStore.snapshot) { cfg, snap ->
                Pair(cfg, snap.isExpanded)
            }.collect { (cfg, expanded) ->
                updateWindowBounds(cfg, expanded)
            }
        }
    }

    private fun buildLayoutParams(config: HaloConfig, expanded: Boolean): WindowManager.LayoutParams {
        val shadowPadX = if (expanded) 20f else 12f
        val shadowPadY = if (expanded) 20f else 10f
        val screenWidthDp = context.resources.displayMetrics.widthPixels /
            context.resources.displayMetrics.density
        val targetWidthDp = if (expanded) {
            min(screenWidthDp - 16f, 360f)
        } else {
            config.pillWidthDp
        }
        val targetHeightDp = if (expanded) 186f else config.pillHeightDp

        val baseFlags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
        val flags = if (expanded) {
            baseFlags or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
        } else {
            baseFlags
        }

        return WindowManager.LayoutParams(
            dpToPx(targetWidthDp + shadowPadX),
            dpToPx(targetHeightDp + shadowPadY),
            windowType,
            flags,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            x = dpToPx(config.offsetXDp)
            y = dpToPx((config.offsetYDp - shadowPadY * 0.35f).coerceAtLeast(0f))
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
    }

    private fun updateWindowBounds(config: HaloConfig, expanded: Boolean) {
        val container = rootContainer ?: return
        val wm = windowManager ?: return
        if (!attached) return
        val next = buildLayoutParams(config, expanded)
        val prev = layoutParams
        if (prev != null &&
            prev.width == next.width &&
            prev.height == next.height &&
            prev.x == next.x &&
            prev.y == next.y &&
            prev.flags == next.flags
        ) {
            return
        }
        layoutParams = next
        try {
            wm.updateViewLayout(container, next)
        } catch (_: IllegalArgumentException) {
        }
    }

    private fun dpToPx(dp: Float): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            dp,
            context.resources.displayMetrics
        ).roundToInt().coerceAtLeast(1)
    }

    private fun tearDownLifecycle() {
        if (lifecycleRegistry.currentState.isAtLeast(Lifecycle.State.STARTED)) {
            lifecycleRegistry.handleLifecycleEvent(Lifecycle.Event.ON_PAUSE)
            lifecycleRegistry.handleLifecycleEvent(Lifecycle.Event.ON_STOP)
        }
        if (lifecycleRegistry.currentState != Lifecycle.State.DESTROYED) {
            lifecycleRegistry.handleLifecycleEvent(Lifecycle.Event.ON_DESTROY)
        }
        store.clear()
    }
}

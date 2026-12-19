package xyz.siloneedsleep.velunamusic

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.webkit.WebViewAssetLoader
import xyz.siloneedsleep.velunamusic.ipc.VelunaHaloBridgeService
import xyz.siloneedsleep.velunamusic.media.TransportTarget
import xyz.siloneedsleep.velunamusic.media.VelunaArtworkStore
import xyz.siloneedsleep.velunamusic.media.VelunaMediaService
import xyz.siloneedsleep.velunamusic.media.VelunaPlaybackHolder
import xyz.siloneedsleep.velunamusic.plugin.VelunaBridgePlugin

class MainActivity : AppCompatActivity(), TransportTarget {

    private var webViewRef: WebView? = null
    private var pendingFileChooser: ValueCallback<Array<Uri>>? = null

    private val photoPickerLauncher = registerForActivityResult(
        ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        val callback = pendingFileChooser
        pendingFileChooser = null
        if (callback != null) {
            callback.onReceiveValue(if (uri != null) arrayOf(uri) else emptyArray())
        }
        if (uri != null) {
            VelunaArtworkStore.saveCustomAvatarFromUri(this, uri)
            VelunaPlaybackHolder.publishHello()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT

        VelunaPlaybackHolder.setTransportTarget(this)
        VelunaPlaybackHolder.setWebCallback { action, value ->
            runOnUiThread {
                webViewRef?.evaluateJavascript(
                    "window.__velunaTransportEvent && window.__velunaTransportEvent('$action', $value);",
                    null
                )
            }
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        val webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#08090D"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }
            }
        }
        attachVelunaBridge(webView)
        setContentView(webView)
        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val wv = webViewRef
                if (wv != null && wv.canGoBack()) {
                    wv.goBack()
                } else {
                    moveTaskToBack(true)
                }
            }
        })

        startService(Intent(this, VelunaMediaService::class.java))
        VelunaHaloBridgeService.sendBridgeReadyBroadcast(this)
    }

    fun attachVelunaBridge(webView: WebView) {
        webViewRef = webView
        webView.addJavascriptInterface(
            VelunaBridgePlugin(
                context = applicationContext,
                onRequestPhotoPicker = { runOnUiThread { launchPhotoPicker() } }
            ),
            "VelunaAndroid"
        )
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                pendingFileChooser?.onReceiveValue(emptyArray())
                pendingFileChooser = filePathCallback
                launchPhotoPicker()
                return true
            }
        }
    }

    override fun playPause() {
        VelunaMediaService.activeInstance?.togglePlayPause()
    }

    override fun next() {
    }

    override fun previous() {
    }

    override fun seekTo(positionMs: Long) {
        VelunaMediaService.activeInstance?.seekTo(positionMs)
    }

    override fun focusApp() {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        }
        startActivity(intent)
    }

    override fun onDestroy() {
        VelunaPlaybackHolder.setTransportTarget(null)
        VelunaPlaybackHolder.setWebCallback(null)
        pendingFileChooser?.onReceiveValue(emptyArray())
        pendingFileChooser = null
        webViewRef?.destroy()
        webViewRef = null
        super.onDestroy()
    }

    private fun launchPhotoPicker() {
        photoPickerLauncher.launch(
            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
        )
    }
}

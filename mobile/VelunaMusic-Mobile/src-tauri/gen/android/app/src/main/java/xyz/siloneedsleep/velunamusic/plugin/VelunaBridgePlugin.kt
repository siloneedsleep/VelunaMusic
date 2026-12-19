package xyz.siloneedsleep.velunamusic.plugin

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.webkit.JavascriptInterface
import org.json.JSONObject
import xyz.siloneedsleep.velunamusic.ipc.VelunaHaloBridgeService
import xyz.siloneedsleep.velunamusic.media.VelunaArtworkStore
import xyz.siloneedsleep.velunamusic.media.VelunaMediaService
import xyz.siloneedsleep.velunamusic.media.VelunaPlaybackHolder

class VelunaBridgePlugin(
    private val context: Context,
    private val onRequestPhotoPicker: () -> Unit
) {

    @JavascriptInterface
    fun playTrack(json: String) {
        try {
            val obj = JSONObject(json)
            val id = obj.optString("id", "")
            val title = obj.optString("title", "")
            val artist = obj.optString("artist", "")
            val artworkUrl = obj.optString("artworkUrl", "")
            val streamUrl = obj.optString("streamUrl", "")
            val durationMs = obj.optLong("durationMs", 0L)
            val positionMs = obj.optLong("positionMs", 0L)
            val playing = obj.optBoolean("playing", true)
            val accentHex = obj.optString("accentHex", "#38BDF8")

            if (streamUrl.isNotBlank()) {
                VelunaMediaService.activeInstance?.playStream(
                    streamUrl = streamUrl,
                    title = title,
                    artist = artist,
                    artworkUrl = artworkUrl,
                    positionMs = positionMs,
                    autoPlay = playing
                )
            }

            VelunaPlaybackHolder.publishTrackFromUi(
                id = id,
                title = title,
                artist = artist,
                artworkUrl = artworkUrl,
                durationMs = durationMs,
                positionMs = positionMs,
                playing = playing,
                playbackRate = 1.0f,
                accentHex = accentHex
            )
            VelunaHaloBridgeService.sendBridgeReadyBroadcast(context)
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun togglePlayPause() {
        VelunaMediaService.activeInstance?.togglePlayPause()
    }

    @JavascriptInterface
    fun seekTo(positionMs: Long) {
        VelunaMediaService.activeInstance?.seekTo(positionMs)
    }

    @JavascriptInterface
    fun skipNext() {
    }

    @JavascriptInterface
    fun skipPrevious() {
    }

    @JavascriptInterface
    fun setLyricLine(line: String, startMs: Long, endMs: Long, synced: Boolean) {
        VelunaPlaybackHolder.publishLyric(line, startMs, endMs, synced)
    }

    @JavascriptInterface
    fun saveCustomAvatar(base64Png: String) {
        VelunaArtworkStore.saveCustomAvatarFromBase64(context, base64Png)
        VelunaPlaybackHolder.publishHello()
    }

    @JavascriptInterface
    fun clearCustomAvatar() {
        VelunaArtworkStore.clearCustomAvatar(context)
        VelunaPlaybackHolder.publishHello()
    }

    @JavascriptInterface
    fun openPhotoPicker() {
        onRequestPhotoPicker()
    }

    @JavascriptInterface
    fun installApk(filePath: String) {
        val uri = VelunaArtworkStore.getApkInstallUri(context, filePath) ?: return
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            context.startActivity(intent)
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun getHaloStatus(): String {
        val connected = VelunaPlaybackHolder.connectedClientsCount > 0
        val installed = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.getPackageInfo(
                    VelunaHaloBridgeService.HALO_PACKAGE,
                    PackageManager.PackageInfoFlags.of(0L)
                )
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageInfo(VelunaHaloBridgeService.HALO_PACKAGE, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
        return JSONObject()
            .put("connected", connected)
            .put("serviceRunning", installed)
            .put("permissionGranted", installed)
            .put("platform", "android")
            .toString()
    }
}

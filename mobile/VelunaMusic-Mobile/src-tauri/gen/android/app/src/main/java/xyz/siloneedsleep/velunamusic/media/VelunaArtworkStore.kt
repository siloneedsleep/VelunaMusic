package xyz.siloneedsleep.velunamusic.media

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.util.Base64
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import kotlin.math.max
import kotlin.math.min

data class CachedArtworkResult(
    val contentUri: String,
    val accentHex: String
)

object VelunaArtworkStore {
    const val FILE_PROVIDER_AUTHORITY = "xyz.siloneedsleep.velunamusic.haloprovider"
    const val HALO_PACKAGE = "xyz.siloneedsleep.haloisland"
    private const val DEFAULT_ACCENT = "#38BDF8"
    private const val MAX_ARTWORK_PX = 512
    private const val AVATAR_PX = 256

    private val httpClient = OkHttpClient.Builder().build()

    suspend fun cacheArtworkAndAccent(
        context: Context,
        trackId: String,
        artworkUrl: String
    ): CachedArtworkResult = withContext(Dispatchers.IO) {
        if (artworkUrl.isBlank() || !artworkUrl.startsWith("https://")) {
            return@withContext CachedArtworkResult("", DEFAULT_ACCENT)
        }
        val dir = File(context.cacheDir, "halo_share").apply { mkdirs() }
        pruneOldArtwork(dir)
        val safeKey = sha256Short(if (trackId.isNotBlank()) trackId else artworkUrl)
        val outFile = File(dir, "artwork_$safeKey.png")
        val decoded: Bitmap? = if (outFile.exists() && outFile.length() > 0L) {
            BitmapFactory.decodeFile(outFile.absolutePath)
        } else {
            val request = Request.Builder().url(artworkUrl).build()
            val bytes = try {
                httpClient.newCall(request).execute().use { resp ->
                    if (resp.isSuccessful) resp.body?.bytes() else null
                }
            } catch (_: Exception) {
                null
            } ?: return@withContext CachedArtworkResult("", DEFAULT_ACCENT)
            val raw = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                ?: return@withContext CachedArtworkResult("", DEFAULT_ACCENT)
            val scaled = scaleDown(raw, MAX_ARTWORK_PX)
            if (scaled !== raw) raw.recycle()
            FileOutputStream(outFile).use { stream ->
                scaled.compress(Bitmap.CompressFormat.PNG, 90, stream)
            }
            scaled
        }
        if (decoded == null) {
            return@withContext CachedArtworkResult("", DEFAULT_ACCENT)
        }
        val accent = extractAccentHex(decoded)
        decoded.recycle()
        val uri = toGrantedUri(context, outFile)
        CachedArtworkResult(uri, accent)
    }

    fun saveCustomAvatarFromBase64(context: Context, base64Png: String): String? {
        return try {
            val clean = base64Png.substringAfter("base64,").trim()
            val bytes = Base64.decode(clean, Base64.DEFAULT)
            val raw = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
            saveSquareAvatarBitmap(context, raw)
        } catch (_: Exception) {
            null
        }
    }

    fun saveCustomAvatarFromUri(context: Context, sourceUri: Uri): String? {
        return try {
            val input = context.contentResolver.openInputStream(sourceUri) ?: return null
            val raw = input.use { BitmapFactory.decodeStream(it) } ?: return null
            saveSquareAvatarBitmap(context, raw)
        } catch (_: Exception) {
            null
        }
    }

    fun clearCustomAvatar(context: Context) {
        val file = File(File(context.filesDir, "halo_share"), "custom_avatar.png")
        if (file.exists()) {
            file.delete()
        }
    }

    fun getCurrentAvatarUri(context: Context): String {
        val file = File(File(context.filesDir, "halo_share"), "custom_avatar.png")
        if (!file.exists() || file.length() == 0L) return ""
        return toGrantedUri(context, file)
    }

    fun getApkInstallUri(context: Context, apkPath: String): Uri? {
        val file = File(apkPath)
        if (!file.exists()) return null
        return FileProvider.getUriForFile(context, FILE_PROVIDER_AUTHORITY, file)
    }

    private fun saveSquareAvatarBitmap(context: Context, raw: Bitmap): String {
        val side = min(raw.width, raw.height).coerceAtLeast(1)
        val x = ((raw.width - side) / 2).coerceAtLeast(0)
        val y = ((raw.height - side) / 2).coerceAtLeast(0)
        val cropped = Bitmap.createBitmap(raw, x, y, side, side)
        val scaled = Bitmap.createScaledBitmap(cropped, AVATAR_PX, AVATAR_PX, true)
        if (cropped !== raw) raw.recycle()
        if (scaled !== cropped) cropped.recycle()
        val dir = File(context.filesDir, "halo_share").apply { mkdirs() }
        val file = File(dir, "custom_avatar.png")
        FileOutputStream(file).use { stream ->
            scaled.compress(Bitmap.CompressFormat.PNG, 95, stream)
        }
        scaled.recycle()
        return toGrantedUri(context, file)
    }

    private fun toGrantedUri(context: Context, file: File): String {
        val uri = FileProvider.getUriForFile(context, FILE_PROVIDER_AUTHORITY, file)
        try {
            context.grantUriPermission(
                HALO_PACKAGE,
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
        } catch (_: Exception) {
        }
        return uri.toString()
    }

    private fun extractAccentHex(bitmap: Bitmap): String {
        val sample = Bitmap.createScaledBitmap(bitmap, 24, 24, true)
        val hsv = FloatArray(3)
        var bestWeight = -1f
        var sumR = 0f
        var sumG = 0f
        var sumB = 0f
        var totalWeight = 0f

        for (y in 0 until sample.height) {
            for (x in 0 until sample.width) {
                val pixel = sample.getPixel(x, y)
                if (Color.alpha(pixel) < 180) continue
                Color.colorToHSV(pixel, hsv)
                val sat = hsv[1]
                val valB = hsv[2]
                if (valB < 0.16f || valB > 0.96f) continue
                val weight = sat * sat * (0.4f + valB)
                if (weight > 0.04f) {
                    sumR += Color.red(pixel) * weight
                    sumG += Color.green(pixel) * weight
                    sumB += Color.blue(pixel) * weight
                    totalWeight += weight
                }
                if (weight > bestWeight) bestWeight = weight
            }
        }
        sample.recycle()
        if (totalWeight <= 0.01f) return DEFAULT_ACCENT
        val r = (sumR / totalWeight).toInt().coerceIn(0, 255)
        val g = (sumG / totalWeight).toInt().coerceIn(0, 255)
        val b = (sumB / totalWeight).toInt().coerceIn(0, 255)
        return String.format("#%02X%02X%02X", r, g, b)
    }

    private fun scaleDown(bitmap: Bitmap, maxPx: Int): Bitmap {
        val w = bitmap.width
        val h = bitmap.height
        if (w <= maxPx && h <= maxPx) return bitmap
        val ratio = maxPx.toFloat() / max(w, h).toFloat()
        return Bitmap.createScaledBitmap(
            bitmap,
            (w * ratio).toInt().coerceAtLeast(1),
            (h * ratio).toInt().coerceAtLeast(1),
            true
        )
    }

    private fun pruneOldArtwork(dir: File) {
        val files = dir.listFiles { f -> f.name.startsWith("artwork_") } ?: return
        if (files.size <= 8) return
        files.sortedBy { it.lastModified() }
            .take(files.size - 8)
            .forEach { it.delete() }
    }

    private fun sha256Short(raw: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(Charsets.UTF_8))
        return digest.take(8).joinToString("") { "%02x".format(it) }
    }
}

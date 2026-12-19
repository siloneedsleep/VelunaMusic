package xyz.siloneedsleep.velunamusic.media

import android.app.PendingIntent
import android.content.Intent
import android.os.Handler
import android.os.Looper
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import xyz.siloneedsleep.velunamusic.MainActivity

class VelunaMediaService : MediaSessionService() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var player: ExoPlayer? = null
    private var mediaSession: MediaSession? = null

    override fun onCreate() {
        super.onCreate()
        activeInstance = this

        val exo = ExoPlayer.Builder(this)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .setUsage(C.USAGE_MEDIA)
                    .build(),
                true
            )
            .setHandleAudioBecomingNoisy(true)
            .build()

        exo.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                VelunaPlaybackHolder.publishDiscretePlaybackChange(
                    playing = isPlaying,
                    positionMs = exo.currentPosition,
                    durationMs = exo.duration,
                    playbackRate = exo.playbackParameters.speed
                )
            }

            override fun onPositionDiscontinuity(
                oldPosition: Player.PositionInfo,
                newPosition: Player.PositionInfo,
                reason: Int
            ) {
                VelunaPlaybackHolder.publishDiscretePlaybackChange(
                    playing = exo.isPlaying,
                    positionMs = newPosition.positionMs,
                    durationMs = exo.duration,
                    playbackRate = exo.playbackParameters.speed
                )
            }

            override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) {
                VelunaPlaybackHolder.publishDiscretePlaybackChange(
                    playing = exo.isPlaying,
                    positionMs = exo.currentPosition,
                    durationMs = exo.duration,
                    playbackRate = playbackParameters.speed
                )
            }
        })

        val sessionActivity = PendingIntent.getActivity(
            this,
            200,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        player = exo
        mediaSession = MediaSession.Builder(this, exo)
            .setSessionActivity(sessionActivity)
            .build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        return mediaSession
    }

    override fun onDestroy() {
        if (activeInstance === this) {
            activeInstance = null
        }
        mediaSession?.release()
        mediaSession = null
        player?.release()
        player = null
        super.onDestroy()
    }

    fun playStream(
        streamUrl: String,
        title: String,
        artist: String,
        artworkUrl: String,
        positionMs: Long,
        autoPlay: Boolean
    ) {
        if (streamUrl.isBlank()) return
        mainHandler.post {
            val exo = player ?: return@post
            val metadata = MediaMetadata.Builder()
                .setTitle(title)
                .setArtist(artist)
                .build()
            val item = MediaItem.Builder()
                .setUri(streamUrl)
                .setMediaMetadata(metadata)
                .build()
            exo.setMediaItem(item, positionMs.coerceAtLeast(0L))
            exo.prepare()
            exo.playWhenReady = autoPlay
        }
    }

    fun togglePlayPause() {
        mainHandler.post {
            val exo = player ?: return@post
            if (exo.isPlaying) exo.pause() else exo.play()
        }
    }

    fun seekTo(positionMs: Long) {
        mainHandler.post {
            player?.seekTo(positionMs.coerceAtLeast(0L))
        }
    }

    companion object {
        @Volatile
        var activeInstance: VelunaMediaService? = null
    }
}

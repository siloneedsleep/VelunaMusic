package xyz.siloneedsleep.haloisland.ui.overlay

import android.graphics.RenderEffect
import android.graphics.Shader
import android.os.Build
import android.os.SystemClock
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import xyz.siloneedsleep.haloisland.model.HaloConfig
import xyz.siloneedsleep.haloisland.model.HaloTrackState
import xyz.siloneedsleep.haloisland.model.HaloUiSnapshot
import xyz.siloneedsleep.haloisland.physics.DiscMotion
import xyz.siloneedsleep.haloisland.physics.G2RoundedRectShape
import xyz.siloneedsleep.haloisland.physics.PopupCometSpeedMotion
import xyz.siloneedsleep.haloisland.physics.PopupProgressMotion
import xyz.siloneedsleep.haloisland.physics.parseAccentColor
import xyz.siloneedsleep.haloisland.ui.theme.HaloPalette
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.sin

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun HaloIslandOverlay(
    snapshot: HaloUiSnapshot,
    config: HaloConfig,
    isPreview: Boolean,
    onToggleExpand: () -> Unit,
    onCollapse: () -> Unit,
    onPlayPause: () -> Unit,
    onNext: () -> Unit,
    onPrevious: () -> Unit,
    onSeekTo: (Long) -> Unit,
    onFocusApp: () -> Unit,
    onLongPressSettings: () -> Unit
) {
    val track = snapshot.track
    val accent = remember(track.accentHex) { parseAccentColor(track.accentHex, HaloPalette.VelunaBlue) }
    val expanded = if (isPreview) false else snapshot.isExpanded
    val configScreenWidth = LocalConfiguration.current.screenWidthDp.toFloat()
    val targetWidth = if (expanded) {
        min(configScreenWidth - 20f, 352f).dp
    } else {
        config.pillWidthDp.dp
    }
    val targetHeight = if (expanded) 174.dp else config.pillHeightDp.dp
    val targetCorner = if (expanded) config.cornerRadiusDp.dp else (config.pillHeightDp * 0.5f).dp

    val animatedWidth by animateDpAsState(
        targetValue = targetWidth,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioLowBouncy,
            stiffness = Spring.StiffnessMediumLow
        ),
        label = "width"
    )
    val animatedHeight by animateDpAsState(
        targetValue = targetHeight,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioLowBouncy,
            stiffness = Spring.StiffnessMediumLow
        ),
        label = "height"
    )
    val animatedCorner by animateDpAsState(
        targetValue = targetCorner,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioLowBouncy,
            stiffness = Spring.StiffnessMediumLow
        ),
        label = "corner"
    )

    val pulseScale = remember { Animatable(1f) }
    LaunchedEffect(snapshot.handoffPulseToken) {
        if (snapshot.handoffPulseToken > 0) {
            pulseScale.snapTo(1f)
            pulseScale.animateTo(
                1.07f,
                animationSpec = spring(dampingRatio = 0.55f, stiffness = Spring.StiffnessMedium)
            )
            pulseScale.animateTo(
                1f,
                animationSpec = spring(dampingRatio = Spring.DampingRatioLowBouncy, stiffness = Spring.StiffnessMediumLow)
            )
        }
    }

    val discMotion = remember { DiscMotion() }
    var discAngleDeg by remember { mutableFloatStateOf(0f) }

    LaunchedEffect(snapshot.skipDirectionToken) {
        if (snapshot.skipDirectionToken > 0 && config.discMotionEnabled) {
            discMotion.prepare(track = true, navigation = snapshot.skipDirection)
        }
    }

    LaunchedEffect(track.playing, snapshot.isInteractive, config.discMotionEnabled, snapshot.skipDirectionToken) {
        if (!config.discMotionEnabled || !snapshot.isInteractive) {
            discMotion.target(false)
            return@LaunchedEffect
        }
        discMotion.target(track.playing)
        if (!discMotion.isActive) return@LaunchedEffect
        var lastNs = 0L
        while (discMotion.isActive && snapshot.isInteractive) {
            withFrameNanos { frameNs ->
                if (lastNs != 0L) {
                    val dt = ((frameNs - lastNs) / 1_000_000_000.0).coerceIn(0.0, 0.05)
                    discMotion.step(dt)
                    discAngleDeg = (discMotion.angle % 360.0).toFloat()
                }
                lastNs = frameNs
            }
        }
    }

    var breathAlpha by remember { mutableFloatStateOf(0.24f) }
    LaunchedEffect(track.playing, snapshot.isInteractive, expanded) {
        if (!snapshot.isInteractive || (!track.playing && !expanded)) {
            breathAlpha = 0.18f
            return@LaunchedEffect
        }
        var lastNs = 0L
        var elapsed = 0.0
        while (snapshot.isInteractive && (track.playing || expanded)) {
            withFrameNanos { frameNs ->
                if (lastNs != 0L) {
                    val dt = ((frameNs - lastNs) / 1_000_000_000.0).coerceIn(0.0, 0.05)
                    elapsed += dt
                    val wave = sin(2.0 * PI * (elapsed / 4.8))
                    breathAlpha = (0.24f + (wave * 0.035f).toFloat()).coerceIn(0.14f, 0.34f)
                }
                lastNs = frameNs
            }
        }
    }

    val shape = remember(animatedCorner) { G2RoundedRectShape(animatedCorner) }
    val rimBrush = remember {
        Brush.verticalGradient(
            colors = listOf(
                Color.White.copy(alpha = 0.16f),
                Color.White.copy(alpha = 0.08f),
                Color.White.copy(alpha = 0.04f)
            )
        )
    }

    var dragAccumulated by remember { mutableFloatStateOf(0f) }

    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.TopCenter
    ) {
        Box(
            modifier = Modifier
                .padding(top = if (isPreview) 0.dp else 2.dp)
                .graphicsLayer {
                    scaleX = pulseScale.value
                    scaleY = pulseScale.value
                }
                .width(animatedWidth)
                .height(animatedHeight)
                .clip(shape)
                .background(
                    if (config.glassBlurEnabled) HaloPalette.GlassSurface else HaloPalette.GlassSolidFallback
                )
                .border(width = 1.dp, brush = rimBrush, shape = shape)
                .pointerInput(expanded, track.hasTrack()) {
                    detectHorizontalDragGestures(
                        onDragStart = { dragAccumulated = 0f },
                        onHorizontalDrag = { _, dragAmount ->
                            dragAccumulated += dragAmount
                        },
                        onDragEnd = {
                            if (abs(dragAccumulated) > 56f) {
                                if (dragAccumulated < 0f) onNext() else onPrevious()
                            }
                            dragAccumulated = 0f
                        },
                        onDragCancel = { dragAccumulated = 0f }
                    )
                }
                .then(
                    if (!expanded && !isPreview) {
                        Modifier.combinedClickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = onToggleExpand,
                            onLongClick = onLongPressSettings
                        )
                    } else {
                        Modifier
                    }
                )
        ) {
            AmbientWashLayer(
                track = track,
                accent = accent,
                alpha = breathAlpha,
                blurEnabled = config.glassBlurEnabled
            )

            if (expanded) {
                ExpandedMediaContent(
                    snapshot = snapshot,
                    config = config,
                    accent = accent,
                    discAngleDeg = discAngleDeg,
                    onCollapse = onCollapse,
                    onPlayPause = onPlayPause,
                    onNext = onNext,
                    onPrevious = onPrevious,
                    onSeekTo = onSeekTo,
                    onFocusApp = onFocusApp
                )
            } else {
                CollapsedPillContent(
                    snapshot = snapshot,
                    config = config,
                    accent = accent,
                    discAngleDeg = discAngleDeg
                )
            }
        }
    }
}

@Composable
private fun AmbientWashLayer(
    track: HaloTrackState,
    accent: Color,
    alpha: Float,
    blurEnabled: Boolean
) {
    Box(modifier = Modifier.fillMaxSize()) {
        if (blurEnabled && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val blurEffect = remember {
                RenderEffect.createBlurEffect(36f, 36f, Shader.TileMode.CLAMP).asComposeRenderEffect()
            }
            if (!track.artworkUri.isNullOrBlank()) {
                AsyncImage(
                    model = track.artworkUri,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxSize()
                        .alpha(alpha * 0.72f)
                        .graphicsLayer { renderEffect = blurEffect }
                )
            } else if (track.fallbackArtwork != null) {
                Image(
                    bitmap = track.fallbackArtwork.asImageBitmap(),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxSize()
                        .alpha(alpha * 0.72f)
                        .graphicsLayer { renderEffect = blurEffect }
                )
            }
        }
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.radialGradient(
                        colors = listOf(
                            accent.copy(alpha = alpha),
                            HaloPalette.VelunaDeepBlue.copy(alpha = alpha * 0.25f),
                            Color.Transparent
                        )
                    )
                )
        )
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(14.dp)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            Color.White.copy(alpha = 0.08f),
                            Color.Transparent
                        )
                    )
                )
        )
    }
}

@Composable
private fun CollapsedPillContent(
    snapshot: HaloUiSnapshot,
    config: HaloConfig,
    accent: Color,
    discAngleDeg: Float
) {
    val track = snapshot.track
    val lyric = snapshot.lyric.currentLine.takeIf { config.lyricsEnabled && it.isNotBlank() }

    Row(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Box(
            modifier = Modifier
                .size((config.pillHeightDp - 12f).coerceIn(18f, 28f).dp)
                .graphicsLayer {
                    rotationZ = if (config.discMotionEnabled) discAngleDeg else 0f
                }
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.08f))
                .border(1.dp, Color.White.copy(alpha = 0.14f), CircleShape),
            contentAlignment = Alignment.Center
        ) {
            when {
                !track.artworkUri.isNullOrBlank() -> {
                    AsyncImage(
                        model = track.artworkUri,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                track.fallbackArtwork != null -> {
                    Image(
                        bitmap = track.fallbackArtwork.asImageBitmap(),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                !snapshot.velunaAvatarUri.isNullOrBlank() -> {
                    AsyncImage(
                        model = snapshot.velunaAvatarUri,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                else -> {
                    Icon(
                        imageVector = if (track.playing) Icons.Rounded.GraphicEq else Icons.Rounded.MusicNote,
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(14.dp)
                    )
                }
            }
        }

        Spacer(modifier = Modifier.width(8.dp))

        if (lyric != null) {
            AnimatedContent(
                targetState = lyric,
                transitionSpec = { fadeIn(tween(220)) togetherWith fadeOut(tween(180)) },
                label = "pillLyric",
                modifier = Modifier.weight(1f)
            ) { line ->
                Text(
                    text = line,
                    color = HaloPalette.TextPrimary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        } else {
            MiniAudioBars(
                playing = track.playing && snapshot.isInteractive,
                accent = accent,
                modifier = Modifier.padding(end = 2.dp)
            )
        }
    }
}

@Composable
private fun MiniAudioBars(
    playing: Boolean,
    accent: Color,
    modifier: Modifier = Modifier
) {
    val heights = if (playing) {
        val transition = rememberInfiniteTransition(label = "bars")
        val a by transition.animateFloat(
            initialValue = 0.35f,
            targetValue = 1.0f,
            animationSpec = infiniteRepeatable(tween(420, easing = FastOutSlowInEasing), RepeatMode.Reverse),
            label = "b0"
        )
        val b by transition.animateFloat(
            initialValue = 0.9f,
            targetValue = 0.25f,
            animationSpec = infiniteRepeatable(tween(520, easing = FastOutSlowInEasing), RepeatMode.Reverse),
            label = "b1"
        )
        val c by transition.animateFloat(
            initialValue = 0.45f,
            targetValue = 0.95f,
            animationSpec = infiniteRepeatable(tween(380, easing = FastOutSlowInEasing), RepeatMode.Reverse),
            label = "b2"
        )
        listOf(a, b, c)
    } else {
        listOf(0.32f, 0.48f, 0.32f)
    }

    Row(
        modifier = modifier.height(14.dp),
        horizontalArrangement = Arrangement.spacedBy(2.5.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        heights.forEach { fraction ->
            Box(
                modifier = Modifier
                    .width(2.5.dp)
                    .height((12f * fraction).dp)
                    .clip(CircleShape)
                    .background(accent)
            )
        }
    }
}

@Composable
private fun ExpandedMediaContent(
    snapshot: HaloUiSnapshot,
    config: HaloConfig,
    accent: Color,
    discAngleDeg: Float,
    onCollapse: () -> Unit,
    onPlayPause: () -> Unit,
    onNext: () -> Unit,
    onPrevious: () -> Unit,
    onSeekTo: (Long) -> Unit,
    onFocusApp: () -> Unit
) {
    val track = snapshot.track
    val artShape = remember { G2RoundedRectShape(14.dp) }
    val displayTitle = track.title.ifBlank { "Chưa có bài hát" }
    val displayArtist = track.artist.ifBlank {
        if (snapshot.velunaConnected) "VelunaMusic đã kết nối" else "Đang chờ trình phát nhạc"
    }
    val lyricLine = snapshot.lyric.currentLine.takeIf { config.lyricsEnabled && it.isNotBlank() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(50.dp)
                    .clip(artShape)
                    .background(Color.White.copy(alpha = 0.08f))
                    .border(1.dp, Color.White.copy(alpha = 0.14f), artShape)
                    .pointerInput(Unit) {
                        detectTapGestures(onTap = { onFocusApp() })
                    },
                contentAlignment = Alignment.Center
            ) {
                when {
                    !track.artworkUri.isNullOrBlank() -> {
                        AsyncImage(
                            model = track.artworkUri,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                    }
                    track.fallbackArtwork != null -> {
                        Image(
                            bitmap = track.fallbackArtwork.asImageBitmap(),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                    }
                    else -> {
                        Icon(
                            imageVector = Icons.Rounded.MusicNote,
                            contentDescription = null,
                            tint = accent,
                            modifier = Modifier
                                .size(24.dp)
                                .graphicsLayer {
                                    rotationZ = if (config.discMotionEnabled) discAngleDeg else 0f
                                }
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.width(12.dp))

            Column(
                modifier = Modifier
                    .weight(1f)
                    .pointerInput(Unit) {
                        detectTapGestures(onTap = { onFocusApp() })
                    }
            ) {
                Text(
                    text = displayTitle,
                    color = HaloPalette.TextPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = displayArtist,
                    color = HaloPalette.TextSecondary,
                    fontSize = 12.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (lyricLine != null) {
                    AnimatedContent(
                        targetState = lyricLine,
                        transitionSpec = { fadeIn(tween(240)) togetherWith fadeOut(tween(180)) },
                        label = "expandedLyric"
                    ) { line ->
                        Text(
                            text = line,
                            color = accent.copy(alpha = 0.92f),
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            MiniAudioBars(
                playing = track.playing && snapshot.isInteractive,
                accent = accent,
                modifier = Modifier
                    .padding(start = 8.dp)
                    .pointerInput(Unit) {
                        detectTapGestures(onTap = { onCollapse() })
                    }
            )
        }

        CometProgressScrubber(
            track = track,
            isInteractive = snapshot.isInteractive,
            cometEnabled = config.cometEnabled,
            accent = accent,
            onSeekTo = onSeekTo
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(
                onClick = onPrevious,
                modifier = Modifier.size(40.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.SkipPrevious,
                    contentDescription = "Bài trước",
                    tint = HaloPalette.TextPrimary,
                    modifier = Modifier.size(26.dp)
                )
            }

            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.14f))
                    .border(1.dp, Color.White.copy(alpha = 0.22f), CircleShape)
                    .pointerInput(Unit) {
                        detectTapGestures(onTap = { onPlayPause() })
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (track.playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                    contentDescription = if (track.playing) "Tạm dừng" else "Phát",
                    tint = Color.White,
                    modifier = Modifier.size(26.dp)
                )
            }

            IconButton(
                onClick = onNext,
                modifier = Modifier.size(40.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.SkipNext,
                    contentDescription = "Bài tiếp",
                    tint = HaloPalette.TextPrimary,
                    modifier = Modifier.size(26.dp)
                )
            }
        }
    }
}

@Composable
private fun CometProgressScrubber(
    track: HaloTrackState,
    isInteractive: Boolean,
    cometEnabled: Boolean,
    accent: Color,
    onSeekTo: (Long) -> Unit
) {
    val progressMotion = remember { PopupProgressMotion() }
    val speedMotion = remember { PopupCometSpeedMotion() }
    var dragging by remember { mutableStateOf(false) }
    var dragFraction by remember { mutableFloatStateOf(0f) }
    var livePosMs by remember { mutableLongStateOf(track.computeLivePositionMs()) }
    var renderFraction by remember { mutableFloatStateOf(0f) }
    var haloScale by remember { mutableFloatStateOf(1f) }
    var canvasWidthPx by remember { mutableFloatStateOf(1f) }

    val duration = track.durationMs.coerceAtLeast(1L)

    LaunchedEffect(
        track.id,
        track.positionMs,
        track.anchorElapsedRealtimeMs,
        track.playing,
        track.playbackRate,
        isInteractive,
        dragging,
        dragFraction,
        cometEnabled
    ) {
        val currentNow = SystemClock.elapsedRealtime()
        val initialLive = if (dragging) (dragFraction * duration).toLong() else track.computeLivePositionMs(currentNow)
        livePosMs = initialLive
        val initialTarget = if (track.durationMs > 0L) initialLive.toDouble() / duration.toDouble() else 0.0
        if (!cometEnabled || !isInteractive) {
            progressMotion.reset(initialTarget)
            renderFraction = initialTarget.toFloat()
            haloScale = 1f
            return@LaunchedEffect
        }
        var lastNs = 0L
        while (true) {
            val now = SystemClock.elapsedRealtime()
            val targetPos = if (dragging) (dragFraction * duration).toLong() else track.computeLivePositionMs(now)
            livePosMs = targetPos
            val targetFrac = if (track.durationMs > 0L) targetPos.toDouble() / duration.toDouble() else 0.0
            withFrameNanos { frameNs ->
                val dt = if (lastNs == 0L) 0.016 else ((frameNs - lastNs) / 1_000_000_000.0).coerceIn(0.001, 0.05)
                lastNs = frameNs
                progressMotion.step(targetFrac, dt)
                speedMotion.step(progressMotion.velocity, dt)
                renderFraction = progressMotion.value.toFloat()
                haloScale = speedMotion.aperture.toFloat()
            }
            if (!track.playing && !dragging && progressMotion.isSettled(targetFrac) && !speedMotion.settling) {
                break
            }
        }
    }

    val displayedFraction = if (dragging) dragFraction else renderFraction
    val displayedMs = if (dragging) (dragFraction * duration).toLong() else livePosMs

    Column(modifier = Modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(22.dp)
                .onSizeChanged { canvasWidthPx = it.width.coerceAtLeast(1).toFloat() }
                .pointerInput(track.durationMs) {
                    detectTapGestures { offset ->
                        if (track.durationMs > 0L) {
                            val frac = (offset.x / canvasWidthPx).coerceIn(0f, 1f)
                            onSeekTo((frac * track.durationMs).toLong())
                        }
                    }
                }
                .pointerInput(track.durationMs) {
                    detectHorizontalDragGestures(
                        onDragStart = { start ->
                            if (track.durationMs > 0L) {
                                dragging = true
                                dragFraction = (start.x / canvasWidthPx).coerceIn(0f, 1f)
                            }
                        },
                        onHorizontalDrag = { change, _ ->
                            if (track.durationMs > 0L) {
                                change.consume()
                                dragFraction = (change.position.x / canvasWidthPx).coerceIn(0f, 1f)
                            }
                        },
                        onDragEnd = {
                            if (dragging && track.durationMs > 0L) {
                                onSeekTo((dragFraction * track.durationMs).toLong())
                            }
                            dragging = false
                        },
                        onDragCancel = { dragging = false }
                    )
                },
            contentAlignment = Alignment.Center
        ) {
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(22.dp)
            ) {
                val trackHeight = if (dragging) 5.dp.toPx() else 3.5.dp.toPx()
                val cy = size.height * 0.5f
                val trackTop = cy - trackHeight * 0.5f
                val headX = (size.width * displayedFraction).coerceIn(0f, size.width)

                drawRoundRect(
                    color = Color.White.copy(alpha = 0.16f),
                    topLeft = Offset(0f, trackTop),
                    size = Size(size.width, trackHeight),
                    cornerRadius = CornerRadius(trackHeight * 0.5f, trackHeight * 0.5f)
                )

                if (headX > 0.5f) {
                    drawRoundRect(
                        brush = Brush.horizontalGradient(
                            colors = if (cometEnabled) {
                                listOf(
                                    HaloPalette.VelunaDeepBlue.copy(alpha = 0.72f),
                                    accent,
                                    Color.White
                                )
                            } else {
                                listOf(accent, accent)
                            },
                            startX = 0f,
                            endX = headX
                        ),
                        topLeft = Offset(0f, trackTop),
                        size = Size(headX, trackHeight),
                        cornerRadius = CornerRadius(trackHeight * 0.5f, trackHeight * 0.5f)
                    )

                    if (cometEnabled) {
                        val haloR = (if (dragging) 15.dp.toPx() else 11.dp.toPx()) * haloScale.coerceIn(0.45f, 1.15f)
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.85f),
                                    accent.copy(alpha = 0.48f),
                                    Color.Transparent
                                ),
                                center = Offset(headX, cy),
                                radius = haloR
                            ),
                            radius = haloR,
                            center = Offset(headX, cy)
                        )
                        drawCircle(
                            color = Color.White,
                            radius = if (dragging) 4.dp.toPx() else 2.8.dp.toPx(),
                            center = Offset(headX, cy)
                        )
                    }
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = formatTime(displayedMs),
                color = HaloPalette.TextSecondary,
                fontSize = 10.5.sp,
                style = TextStyle(fontFeatureSettings = "tnum")
            )
            Text(
                text = formatTime(track.durationMs),
                color = HaloPalette.TextSecondary,
                fontSize = 10.5.sp,
                style = TextStyle(fontFeatureSettings = "tnum")
            )
        }
    }
}

private fun formatTime(ms: Long): String {
    if (ms <= 0L) return "0:00"
    val totalSec = ms / 1000L
    val min = totalSec / 60L
    val sec = totalSec % 60L
    return "%d:%02d".format(min, sec)
}

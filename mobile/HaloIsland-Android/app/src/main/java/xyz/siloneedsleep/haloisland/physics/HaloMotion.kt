package xyz.siloneedsleep.haloisland.physics

import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

const val CONTINUOUS_CORNER_MID = 0.80f
const val CONTINUOUS_CORNER_IN = 2.0f * CONTINUOUS_CORNER_MID - 1.0f
const val CONTINUOUS_CORNER_OUT = 4.0f * CONTINUOUS_CORNER_MID - 3.0f

fun createG2RoundedRectPath(width: Float, height: Float, radius: Float): Path {
    val path = Path()
    if (width <= 0.5f || height <= 0.5f) return path
    val r = radius.coerceIn(0f, min(width, height) * 0.5f)
    val kMid = CONTINUOUS_CORNER_MID
    val kIn = CONTINUOUS_CORNER_IN
    val kOut = CONTINUOUS_CORNER_OUT
    val l = 0f
    val t = 0f
    val right = width
    val bottom = height

    path.moveTo(l + r, t)
    path.lineTo(right - r, t)
    path.cubicTo(
        right - r * (1f - kOut), t,
        right - r * (1f - kIn), t,
        right - r * (1f - kMid), t + r * (1f - kMid)
    )
    path.cubicTo(
        right, t + r * (1f - kIn),
        right, t + r * (1f - kOut),
        right, t + r
    )
    path.lineTo(right, bottom - r)
    path.cubicTo(
        right, bottom - r * (1f - kOut),
        right, bottom - r * (1f - kIn),
        right - r * (1f - kMid), bottom - r * (1f - kMid)
    )
    path.cubicTo(
        right - r * (1f - kIn), bottom,
        right - r * (1f - kOut), bottom,
        right - r, bottom
    )
    path.lineTo(l + r, bottom)
    path.cubicTo(
        l + r * (1f - kOut), bottom,
        l + r * (1f - kIn), bottom,
        l + r * (1f - kMid), bottom - r * (1f - kMid)
    )
    path.cubicTo(
        l, bottom - r * (1f - kIn),
        l, bottom - r * (1f - kOut),
        l, bottom - r
    )
    path.lineTo(l, t + r)
    path.cubicTo(
        l, t + r * (1f - kOut),
        l, t + r * (1f - kIn),
        l + r * (1f - kMid), t + r * (1f - kMid)
    )
    path.cubicTo(
        l + r * (1f - kIn), t,
        l + r * (1f - kOut), t,
        l + r, t
    )
    path.close()
    return path
}

class G2RoundedRectShape(private val cornerRadius: Dp) : Shape {
    override fun createOutline(
        size: Size,
        layoutDirection: LayoutDirection,
        density: Density
    ): Outline {
        val radiusPx = with(density) { cornerRadius.toPx() }
        return Outline.Generic(createG2RoundedRectPath(size.width, size.height, radiusPx))
    }
}

class PopupProgressMotion {
    var value: Double = 0.0
        private set
    var velocity: Double = 0.0
        private set
    private var valid: Boolean = false

    fun reset(target: Double) {
        value = target.coerceIn(0.0, 1.0)
        velocity = 0.0
        valid = true
    }

    fun step(targetRaw: Double, dtRaw: Double) {
        val target = targetRaw.coerceIn(0.0, 1.0)
        if (!valid) {
            reset(target)
            return
        }
        val dt = dtRaw.coerceIn(0.0, 0.05)
        val omega = 42.0
        val offset = value - target
        val c = velocity + omega * offset
        val decay = exp(-omega * dt)
        val next = target + (offset + c * dt) * decay
        velocity = (velocity - omega * c * dt) * decay
        val lo = min(value, target)
        val hi = max(value, target)
        val bounded = next.coerceIn(lo, hi)
        if (bounded != next) velocity = 0.0
        value = bounded
        if (abs(value - target) < 0.00001 && abs(velocity) < 0.0005) {
            reset(target)
        }
    }

    fun isSettled(targetRaw: Double): Boolean {
        val target = targetRaw.coerceIn(0.0, 1.0)
        return valid && abs(value - target) < 0.0002 && abs(velocity) < 0.001
    }
}

class PopupCometSpeedMotion {
    var aperture: Double = 1.0
        private set
    var settling: Boolean = false
        private set

    fun step(velocity: Double, dtRaw: Double) {
        val speed = max(0.0, abs(velocity) - 0.08) / 1.8
        val target = 1.0 - 0.84 * speed / (1.0 + speed)
        val tau = if (target < aperture) 0.035 else 0.120
        val blend = 1.0 - exp(-dtRaw.coerceIn(0.0, 0.05) / tau)
        aperture += (target - aperture) * blend
        if (abs(aperture - target) < 0.0001) aperture = target
        settling = abs(aperture - target) > 0.005
    }
}

class DiscMotion {
    var angle: Double = 0.0
        private set
    var velocity: Double = 0.0
        private set
    var phase: Int = 0
        private set

    private var elapsed: Double = 0.0
    private var from: Double = 0.0
    private var fromVelocity: Double = 0.0
    private var home: Double = 0.0
    private var duration: Double = 0.0
    private var direction: Int = 1
    private var playing: Boolean = false
    private var manual: Boolean = false
    private var peak: Boolean = false

    val isActive: Boolean
        get() = phase != 0

    private fun segment(next: Int, seconds: Double) {
        phase = next
        elapsed = 0.0
        from = angle
        fromVelocity = velocity
        duration = seconds
    }

    fun prepare(track: Boolean = false, navigation: Int = 1) {
        direction = if (track && navigation < 0) -1 else 1
        manual = track
        peak = false
        segment(3, if (track) 0.20 else 0.24)
        home = angle - direction * (if (track) 14.0 else 32.0)
    }

    fun target(value: Boolean) {
        if (value == playing) return
        playing = value
        if (value) {
            manual = false
            peak = false
            segment(4, 0.08)
        } else {
            manual = false
            peak = false
            segment(2, 0.85)
        }
    }

    fun step(dtRaw: Double) {
        var dt = max(0.0, dtRaw)
        while (dt > 1e-9 && phase != 0) {
            val step = if (phase == 1) dt else min(dt, max(0.0, duration - elapsed))
            elapsed += step
            dt -= step
            if (phase == 1) {
                angle = from + SPEED_DEG_PER_SEC * elapsed
                velocity = SPEED_DEG_PER_SEC
                return
            }
            val safeDuration = max(1e-6, duration)
            val t = (elapsed / safeDuration).coerceIn(0.0, 1.0)
            when (phase) {
                3 -> {
                    val omega = 8.0 / safeDuration
                    val decay = 0.72 * omega
                    val freq = omega * sqrt(1.0 - 0.72 * 0.72)
                    val a = from - home
                    val b = (fromVelocity + decay * a) / freq
                    fun eval(time: Double): Pair<Double, Double> {
                        val c = cos(freq * time)
                        val sn = sin(freq * time)
                        val e = exp(-decay * time)
                        val v = a * c + b * sn
                        return Pair(e * v, e * (-decay * v + freq * (-a * sn + b * c)))
                    }
                    val cur = eval(elapsed)
                    val end = eval(safeDuration)
                    angle = home + cur.first - end.first * (3.0 * t * t - 2.0 * t * t * t) -
                        end.second * safeDuration * (t * t * t - t * t)
                    velocity = cur.second - end.first * (6.0 * t - 6.0 * t * t) / safeDuration -
                        end.second * (3.0 * t * t - 2.0 * t)
                }
                5 -> {
                    val targetVel = if (playing) SPEED_DEG_PER_SEC else 0.0
                    val k = 8.0 / safeDuration
                    val end = 9.0 * exp(-8.0)
                    val decay = exp(-k * elapsed)
                    val q = ((1.0 + k * elapsed) * decay - end) / (1.0 - end)
                    val integral = ((2.0 - (2.0 + k * elapsed) * decay) / k - end * elapsed) / (1.0 - end)
                    angle = from + targetVel * elapsed + (fromVelocity - targetVel) * integral
                    velocity = targetVel + (fromVelocity - targetVel) * q
                }
                else -> {
                    val targetVel = when (phase) {
                        2 -> 0.0
                        4 -> if (manual) 720.0 * direction else SPEED_DEG_PER_SEC
                        else -> if (playing) SPEED_DEG_PER_SEC else 0.0
                    }
                    val integral = t * t * t - 0.5 * t * t * t * t
                    angle = from + fromVelocity * elapsed + (targetVel - fromVelocity) * safeDuration * integral
                    velocity = fromVelocity + (targetVel - fromVelocity) * (3.0 * t * t - 2.0 * t * t * t)
                }
            }
            if (t < 1.0) return
            when (phase) {
                2 -> {
                    velocity = 0.0
                    phase = 0
                }
                3 -> {
                    velocity = 0.0
                    segment(4, if (manual) 0.18 else RAMP_SEC)
                }
                4 -> {
                    if (manual) {
                        peak = true
                        segment(5, 0.55)
                        return
                    } else {
                        segment(1, 0.0)
                    }
                }
                else -> {
                    manual = false
                    if (playing) {
                        segment(1, 0.0)
                    } else {
                        velocity = 0.0
                        phase = 0
                    }
                }
            }
        }
    }

    companion object {
        private const val SPEED_DEG_PER_SEC = 36.0
        private const val RAMP_SEC = 0.18
    }
}

fun parseAccentColor(hex: String, fallback: Color = Color(0xFF38BDF8)): Color {
    return try {
        val parsed = android.graphics.Color.parseColor(hex)
        Color(parsed)
    } catch (_: IllegalArgumentException) {
        fallback
    }
}

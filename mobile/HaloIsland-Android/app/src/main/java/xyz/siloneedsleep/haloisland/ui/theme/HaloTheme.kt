package xyz.siloneedsleep.haloisland.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object HaloPalette {
    val ObsidianCanvas = Color(0xFF08090D)
    val GlassSurface = Color(0xB810121A)
    val GlassElevated = Color(0xCC161A24)
    val GlassSolidFallback = Color(0xEA0C0E14)
    val SpecularRim = Color(0x1AFFFFFF)
    val SpecularRimHover = Color(0x2EFFFFFF)
    val VelunaBlue = Color(0xFF38BDF8)
    val VelunaDeepBlue = Color(0xFF2563EB)
    val TextPrimary = Color(0xFFFFFFFF)
    val TextSecondary = Color(0xFF9CA3AF)
    val TextMuted = Color(0x6BFFFFFF)
    val StatusConnected = Color(0xFF34D399)
    val StatusFallback = Color(0xFFFBBF24)
}

private val HaloColorScheme = darkColorScheme(
    primary = HaloPalette.VelunaBlue,
    onPrimary = HaloPalette.ObsidianCanvas,
    secondary = HaloPalette.VelunaDeepBlue,
    onSecondary = Color.White,
    background = HaloPalette.ObsidianCanvas,
    onBackground = HaloPalette.TextPrimary,
    surface = Color(0xFF10121A),
    onSurface = HaloPalette.TextPrimary,
    surfaceVariant = Color(0xFF161A24),
    onSurfaceVariant = HaloPalette.TextSecondary,
    outline = HaloPalette.SpecularRim
)

private val HaloTypography = Typography(
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.4).sp,
        color = HaloPalette.TextPrimary
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
        color = HaloPalette.TextPrimary
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.5.sp,
        lineHeight = 19.sp,
        color = HaloPalette.TextSecondary
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 11.5.sp,
        lineHeight = 15.sp,
        color = HaloPalette.TextSecondary
    )
)

@Composable
fun HaloTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = HaloColorScheme,
        typography = HaloTypography,
        content = content
    )
}

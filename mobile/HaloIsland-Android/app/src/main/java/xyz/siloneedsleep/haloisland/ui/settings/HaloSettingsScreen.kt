package xyz.siloneedsleep.haloisland.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccessibilityNew
import androidx.compose.material.icons.rounded.BatteryChargingFull
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.LinkOff
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import xyz.siloneedsleep.haloisland.model.HaloConfig
import xyz.siloneedsleep.haloisland.model.HaloSourceMode
import xyz.siloneedsleep.haloisland.model.HaloUiSnapshot
import xyz.siloneedsleep.haloisland.physics.G2RoundedRectShape
import xyz.siloneedsleep.haloisland.physics.parseAccentColor
import xyz.siloneedsleep.haloisland.ui.overlay.HaloIslandOverlay
import xyz.siloneedsleep.haloisland.ui.theme.HaloPalette
import kotlin.math.roundToInt

data class PermissionStatus(
    val overlayGranted: Boolean = false,
    val notificationListenerGranted: Boolean = false,
    val batteryUnrestricted: Boolean = false,
    val postNotificationsGranted: Boolean = true,
    val accessibilityEnabled: Boolean = false
)

@Composable
fun HaloSettingsScreen(
    snapshot: HaloUiSnapshot,
    config: HaloConfig,
    permissions: PermissionStatus,
    onUpdateConfig: ((HaloConfig) -> HaloConfig) -> Unit,
    onToggleTestExpand: () -> Unit,
    onOpenOverlayPermission: () -> Unit,
    onOpenNotificationListener: () -> Unit,
    onOpenBatterySettings: () -> Unit,
    onRequestPostNotifications: () -> Unit,
    onOpenAccessibilitySettings: () -> Unit
) {
    val accent = remember(snapshot.track.accentHex) {
        parseAccentColor(snapshot.track.accentHex, HaloPalette.VelunaBlue)
    }
    val scrollState = rememberScrollState()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(HaloPalette.ObsidianCanvas)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(260.dp)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            accent.copy(alpha = 0.20f),
                            HaloPalette.VelunaDeepBlue.copy(alpha = 0.08f),
                            Color.Transparent
                        )
                    )
                )
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .verticalScroll(scrollState)
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            HeaderSection(
                overlayEnabled = config.overlayEnabled,
                onToggleOverlay = { enabled ->
                    onUpdateConfig { it.copy(overlayEnabled = enabled) }
                }
            )

            ConnectionCard(
                snapshot = snapshot,
                accent = accent,
                onToggleTestExpand = onToggleTestExpand
            )

            PreviewAndCalibrationCard(
                snapshot = snapshot,
                config = config,
                onUpdateConfig = onUpdateConfig
            )

            PermissionsCard(
                permissions = permissions,
                onOpenOverlayPermission = onOpenOverlayPermission,
                onOpenNotificationListener = onOpenNotificationListener,
                onOpenBatterySettings = onOpenBatterySettings,
                onRequestPostNotifications = onRequestPostNotifications,
                onOpenAccessibilitySettings = onOpenAccessibilitySettings
            )

            FeatureTogglesCard(
                config = config,
                accessibilityGranted = permissions.accessibilityEnabled,
                onUpdateConfig = onUpdateConfig
            )

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@Composable
private fun HeaderSection(
    overlayEnabled: Boolean,
    onToggleOverlay: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = "HaloIsland",
                color = HaloPalette.TextPrimary,
                fontSize = 26.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.5).sp
            )
            Text(
                text = "Đảo kính mờ Liquid Glass cho Android",
                color = HaloPalette.TextSecondary,
                fontSize = 13.sp
            )
        }
        Switch(
            checked = overlayEnabled,
            onCheckedChange = onToggleOverlay,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = HaloPalette.VelunaDeepBlue,
                uncheckedThumbColor = HaloPalette.TextSecondary,
                uncheckedTrackColor = Color.White.copy(alpha = 0.08f)
            )
        )
    }
}

@Composable
private fun ConnectionCard(
    snapshot: HaloUiSnapshot,
    accent: Color,
    onToggleTestExpand: () -> Unit
) {
    val (statusLabel, detailLabel, statusColor, icon) = when {
        snapshot.velunaConnected -> Quadruple(
            "VelunaMusic IPC: Đã kết nối",
            "Đồng bộ trực tiếp qua Binder AIDL (${snapshot.velunaVersion.ifBlank { "1.0" }})",
            HaloPalette.StatusConnected,
            Icons.Rounded.Link
        )
        snapshot.sourceMode == HaloSourceMode.MEDIA_SESSION -> Quadruple(
            "VelunaMusic IPC: Chờ ứng dụng (Đang dùng MediaSession)",
            "Đang bắt nhạc từ ${snapshot.track.sourcePackage.ifBlank { "trình phát hệ thống" }}",
            HaloPalette.StatusFallback,
            Icons.Rounded.LinkOff
        )
        else -> Quadruple(
            "VelunaMusic IPC: Chờ ứng dụng (Đang dùng MediaSession)",
            "Mở VelunaMusic hoặc trình phát nhạc để kích hoạt đảo",
            HaloPalette.TextSecondary,
            Icons.Rounded.LinkOff
        )
    }

    GlassCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(statusColor.copy(alpha = 0.14f))
                    .border(1.dp, statusColor.copy(alpha = 0.32f), CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = statusColor,
                    modifier = Modifier.size(20.dp)
                )
            }
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = statusLabel,
                    color = HaloPalette.TextPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = detailLabel,
                    color = HaloPalette.TextSecondary,
                    fontSize = 12.sp
                )
            }
        }
        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End
        ) {
            TextButton(
                onClick = onToggleTestExpand,
                colors = ButtonDefaults.textButtonColors(contentColor = accent)
            ) {
                Text(
                    text = if (snapshot.isExpanded) "Thu gọn đảo" else "Mở thử thẻ đảo",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }
}

@Composable
private fun PreviewAndCalibrationCard(
    snapshot: HaloUiSnapshot,
    config: HaloConfig,
    onUpdateConfig: ((HaloConfig) -> HaloConfig) -> Unit
) {
    val stageShape = remember { G2RoundedRectShape(18.dp) }

    GlassCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Rounded.Tune,
                    contentDescription = null,
                    tint = HaloPalette.VelunaBlue,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Căn chỉnh cụm camera",
                    color = HaloPalette.TextPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
            TextButton(
                onClick = {
                    onUpdateConfig {
                        it.copy(
                            offsetXDp = 0f,
                            offsetYDp = 10f,
                            pillWidthDp = 164f,
                            pillHeightDp = 36f,
                            cornerRadiusDp = 24f
                        )
                    }
                },
                colors = ButtonDefaults.textButtonColors(contentColor = HaloPalette.VelunaBlue)
            ) {
                Text(text = "Đặt lại", fontSize = 12.sp)
            }
        }

        Spacer(modifier = Modifier.height(6.dp))

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(82.dp)
                .clip(stageShape)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(Color(0xFF040507), Color(0xFF10131C))
                    )
                )
                .border(1.dp, HaloPalette.SpecularRim, stageShape),
            contentAlignment = Alignment.TopCenter
        ) {
            Box(
                modifier = Modifier
                    .padding(top = config.offsetYDp.coerceIn(0f, 34f).dp)
                    .offset(x = (config.offsetXDp * 0.5f).dp)
            ) {
                HaloIslandOverlay(
                    snapshot = snapshot,
                    config = config,
                    isPreview = true,
                    onToggleExpand = {},
                    onCollapse = {},
                    onPlayPause = {},
                    onNext = {},
                    onPrevious = {},
                    onSeekTo = {},
                    onFocusApp = {},
                    onLongPressSettings = {}
                )
            }
        }

        Spacer(modifier = Modifier.height(12.dp))

        CalibrationSlider(
            label = "Vị trí X",
            value = config.offsetXDp,
            range = -120f..120f,
            unit = "dp",
            onValueChange = { v -> onUpdateConfig { it.copy(offsetXDp = v) } }
        )
        CalibrationSlider(
            label = "Vị trí Y",
            value = config.offsetYDp,
            range = 0f..80f,
            unit = "dp",
            onValueChange = { v -> onUpdateConfig { it.copy(offsetYDp = v) } }
        )
        CalibrationSlider(
            label = "Chiều rộng",
            value = config.pillWidthDp,
            range = 112f..260f,
            unit = "dp",
            onValueChange = { v -> onUpdateConfig { it.copy(pillWidthDp = v) } }
        )
        CalibrationSlider(
            label = "Chiều cao",
            value = config.pillHeightDp,
            range = 28f..52f,
            unit = "dp",
            onValueChange = { v -> onUpdateConfig { it.copy(pillHeightDp = v) } }
        )
        CalibrationSlider(
            label = "Độ bo góc",
            value = config.cornerRadiusDp,
            range = 12f..36f,
            unit = "dp",
            onValueChange = { v -> onUpdateConfig { it.copy(cornerRadiusDp = v) } }
        )
    }
}

@Composable
private fun CalibrationSlider(
    label: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    unit: String,
    onValueChange: (Float) -> Unit
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = label,
                color = HaloPalette.TextSecondary,
                fontSize = 12.5.sp
            )
            Text(
                text = "${value.roundToInt()} $unit",
                color = HaloPalette.TextPrimary,
                fontSize = 12.5.sp,
                style = TextStyle(fontFeatureSettings = "tnum"),
                fontWeight = FontWeight.Medium
            )
        }
        Slider(
            value = value,
            onValueChange = onValueChange,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = Color.White,
                activeTrackColor = HaloPalette.VelunaBlue,
                inactiveTrackColor = Color.White.copy(alpha = 0.14f)
            )
        )
    }
}

@Composable
private fun PermissionsCard(
    permissions: PermissionStatus,
    onOpenOverlayPermission: () -> Unit,
    onOpenNotificationListener: () -> Unit,
    onOpenBatterySettings: () -> Unit,
    onRequestPostNotifications: () -> Unit,
    onOpenAccessibilitySettings: () -> Unit
) {
    GlassCard {
        Text(
            text = "Quyền hệ thống & One UI",
            color = HaloPalette.TextPrimary,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold
        )
        Spacer(modifier = Modifier.height(8.dp))

        PermissionRow(
            icon = Icons.Rounded.Layers,
            title = "Vẽ trên ứng dụng khác",
            subtitle = "Bắt buộc để hiển thị đảo nổi",
            granted = permissions.overlayGranted,
            onClick = onOpenOverlayPermission
        )
        RowDivider()
        PermissionRow(
            icon = Icons.Rounded.NotificationsActive,
            title = "Truy cập thông báo",
            subtitle = "Dùng làm fallback MediaSession khi tắt VelunaMusic",
            granted = permissions.notificationListenerGranted,
            onClick = onOpenNotificationListener
        )
        RowDivider()
        PermissionRow(
            icon = Icons.Rounded.BatteryChargingFull,
            title = "Tắt tối ưu pin / Không hạn chế",
            subtitle = "Giữ đảo ổn định trên Samsung One UI & Android 14+",
            granted = permissions.batteryUnrestricted,
            onClick = onOpenBatterySettings
        )
        RowDivider()
        PermissionRow(
            icon = Icons.Rounded.NotificationsActive,
            title = "Thông báo nền (Android 13+)",
            subtitle = "Duy trì dịch vụ lớp phủ không bị hệ thống tắt",
            granted = permissions.postNotificationsGranted,
            onClick = onRequestPostNotifications
        )
        RowDivider()
        PermissionRow(
            icon = Icons.Rounded.AccessibilityNew,
            title = "Trợ năng (tùy chọn)",
            subtitle = "Vẽ đè trực tiếp vùng thanh trạng thái quanh camera",
            granted = permissions.accessibilityEnabled,
            onClick = onOpenAccessibilitySettings
        )
    }
}

@Composable
private fun PermissionRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    granted: Boolean,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (granted) HaloPalette.StatusConnected else HaloPalette.VelunaBlue,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                color = HaloPalette.TextPrimary,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Medium
            )
            Text(
                text = subtitle,
                color = HaloPalette.TextSecondary,
                fontSize = 11.5.sp
            )
        }
        Icon(
            imageVector = if (granted) Icons.Rounded.CheckCircle else Icons.Rounded.Warning,
            contentDescription = null,
            tint = if (granted) HaloPalette.StatusConnected else HaloPalette.StatusFallback,
            modifier = Modifier.size(18.dp)
        )
        Spacer(modifier = Modifier.width(4.dp))
        Icon(
            imageVector = Icons.Rounded.ChevronRight,
            contentDescription = null,
            tint = HaloPalette.TextMuted,
            modifier = Modifier.size(18.dp)
        )
    }
}

@Composable
private fun FeatureTogglesCard(
    config: HaloConfig,
    accessibilityGranted: Boolean,
    onUpdateConfig: ((HaloConfig) -> HaloConfig) -> Unit
) {
    GlassCard {
        Text(
            text = "Hiệu ứng & Hiển thị",
            color = HaloPalette.TextPrimary,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold
        )
        Spacer(modifier = Modifier.height(6.dp))

        ToggleRow(
            title = "DiscMotion",
            subtitle = "Quay đĩa than quán tính khi phát và phản lực khi đổi bài",
            checked = config.discMotionEnabled,
            onCheckedChange = { v -> onUpdateConfig { it.copy(discMotionEnabled = v) } }
        )
        RowDivider()
        ToggleRow(
            title = "Thanh tiến trình Comet",
            subtitle = "Hiệu ứng sao chổi giảm chấn tới hạn khi phát và tua",
            checked = config.cometEnabled,
            onCheckedChange = { v -> onUpdateConfig { it.copy(cometEnabled = v) } }
        )
        RowDivider()
        ToggleRow(
            title = "Hiển thị lời bài hát",
            subtitle = "Hiển thị 1 dòng lời đồng bộ nhận trực tiếp từ VelunaMusic",
            checked = config.lyricsEnabled,
            onCheckedChange = { v -> onUpdateConfig { it.copy(lyricsEnabled = v) } }
        )
        RowDivider()
        ToggleRow(
            title = "Hiệu ứng kính mờ",
            subtitle = "Nền mờ theo ảnh bìa (Android 12+ RenderEffect)",
            checked = config.glassBlurEnabled,
            onCheckedChange = { v -> onUpdateConfig { it.copy(glassBlurEnabled = v) } }
        )
        RowDivider()
        ToggleRow(
            title = "Chế độ phủ thanh trạng thái (Trợ năng)",
            subtitle = if (accessibilityGranted) {
                "Đã cấp quyền — dùng TYPE_ACCESSIBILITY_OVERLAY"
            } else {
                "Cần bật quyền Trợ năng ở mục bên trên"
            },
            checked = config.useAccessibilityOverlay,
            enabled = accessibilityGranted,
            onCheckedChange = { v -> onUpdateConfig { it.copy(useAccessibilityOverlay = v) } }
        )
    }
}

@Composable
private fun ToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    enabled: Boolean = true,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
            Text(
                text = title,
                color = if (enabled) HaloPalette.TextPrimary else HaloPalette.TextMuted,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Medium
            )
            Text(
                text = subtitle,
                color = HaloPalette.TextSecondary,
                fontSize = 11.5.sp
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            enabled = enabled,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = HaloPalette.VelunaDeepBlue,
                uncheckedThumbColor = HaloPalette.TextSecondary,
                uncheckedTrackColor = Color.White.copy(alpha = 0.08f)
            )
        )
    }
}

@Composable
private fun GlassCard(content: @Composable ColumnScope.() -> Unit) {
    val shape = remember { G2RoundedRectShape(22.dp) }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(HaloPalette.GlassSurface)
            .border(1.dp, HaloPalette.SpecularRim, shape)
            .padding(16.dp),
        content = content
    )
}

@Composable
private fun RowDivider() {
    HorizontalDivider(
        color = Color.White.copy(alpha = 0.06f),
        thickness = 1.dp
    )
}

private data class Quadruple<A, B, C, D>(
    val first: A,
    val second: B,
    val third: C,
    val fourth: D
)

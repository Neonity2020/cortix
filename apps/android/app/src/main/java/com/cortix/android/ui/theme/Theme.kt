package com.cortix.android.ui.theme

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoStories
import androidx.compose.material.icons.outlined.Book
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Hexagon
import androidx.compose.material.icons.outlined.Label
import androidx.compose.material.icons.outlined.Lightbulb
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.PlayCircle
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material.icons.outlined.WorkOutline
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import com.cortix.android.domain.SelectOptionColor

object CortixColors {
    val Background = Color(0xFFFAF9F7)
    val Surface = Color(0xFFFFFFFF)
    val SurfaceMuted = Color(0xFFF2EFE9)
    val Border = Color(0xFFE7E5E0)
    val BorderSubtle = Color(0xFFEFECE6)
    val InkPrimary = Color(0xFF1C1B18)
    val InkSecondary = Color(0xFF4A4740)
    val InkMuted = Color(0xFF6E6A61)
    val InkSubtle = Color(0xFF8C877C)
    val Accent = Color(0xFFD97706)
    val Danger = Color(0xFFDC2626)
    val DangerBg = Color(0xFFFEF2F2)
}

private val LightColors = lightColorScheme(
    primary = CortixColors.InkPrimary,
    onPrimary = Color.White,
    secondary = CortixColors.Accent,
    onSecondary = Color.White,
    background = CortixColors.Background,
    onBackground = CortixColors.InkPrimary,
    surface = CortixColors.Surface,
    onSurface = CortixColors.InkPrimary,
    surfaceVariant = CortixColors.SurfaceMuted,
    onSurfaceVariant = CortixColors.InkMuted,
    outline = CortixColors.Border,
    error = CortixColors.Danger,
)

data class OptionColorStyle(
    val bg: Color,
    val text: Color,
    val border: Color,
    val dot: Color,
)

fun optionColorStyle(color: SelectOptionColor): OptionColorStyle = when (color) {
    SelectOptionColor.GRAY -> OptionColorStyle(
        bg = Color(0xFFF4F4F5),
        text = Color(0xFF3F3F46),
        border = Color(0xFFE4E4E7),
        dot = Color(0xFF71717A),
    )
    SelectOptionColor.RED -> OptionColorStyle(
        bg = Color(0xFFFEF2F2),
        text = Color(0xFFB91C1C),
        border = Color(0xFFFECACA),
        dot = Color(0xFFEF4444),
    )
    SelectOptionColor.ORANGE -> OptionColorStyle(
        bg = Color(0xFFFFF7ED),
        text = Color(0xFFC2410C),
        border = Color(0xFFFED7AA),
        dot = Color(0xFFF97316),
    )
    SelectOptionColor.AMBER -> OptionColorStyle(
        bg = Color(0xFFFFFBEB),
        text = Color(0xFFB45309),
        border = Color(0xFFFDE68A),
        dot = Color(0xFFF59E0B),
    )
    SelectOptionColor.GREEN -> OptionColorStyle(
        bg = Color(0xFFF0FDF4),
        text = Color(0xFF15803D),
        border = Color(0xFFBBF7D0),
        dot = Color(0xFF22C55E),
    )
    SelectOptionColor.BLUE -> OptionColorStyle(
        bg = Color(0xFFEFF6FF),
        text = Color(0xFF1D4ED8),
        border = Color(0xFFBFDBFE),
        dot = Color(0xFF3B82F6),
    )
    SelectOptionColor.PURPLE -> OptionColorStyle(
        bg = Color(0xFFF5F3FF),
        text = Color(0xFF6D28D9),
        border = Color(0xFFDDD6FE),
        dot = Color(0xFF8B5CF6),
    )
    SelectOptionColor.PINK -> OptionColorStyle(
        bg = Color(0xFFFDF2F8),
        text = Color(0xFFBE185D),
        border = Color(0xFFFBCFE8),
        dot = Color(0xFFEC4899),
    )
}

fun parseHexColor(hex: String?, fallback: Color = CortixColors.Accent): Color {
    if (hex.isNullOrBlank()) return fallback
    return try {
        val clean = hex.trim().removePrefix("#")
        val parsed = clean.toLong(16)
        when (clean.length) {
            6 -> Color(0xFF000000L or parsed)
            8 -> Color(parsed)
            else -> fallback
        }
    } catch (_: Exception) {
        fallback
    }
}

val COVER_PRESETS = listOf(
    "preset:amber" to listOf(Color(0xFFFEF3C7), Color(0xFFFDE68A)),
    "preset:sky" to listOf(Color(0xFFE0F2FE), Color(0xFFBAE6FD)),
    "preset:purple" to listOf(Color(0xFFEDE9FE), Color(0xFFDDD6FE)),
    "preset:pink" to listOf(Color(0xFFFCE7F3), Color(0xFFFBCFE8)),
)

fun coverBrushFor(coverImage: String?): Brush? {
    if (coverImage.isNullOrBlank()) return null
    val preset = COVER_PRESETS.find { it.first == coverImage }
    if (preset != null) {
        return Brush.linearGradient(preset.second)
    }
    if (coverImage.contains("fef3c7", ignoreCase = true)) return Brush.linearGradient(COVER_PRESETS[0].second)
    if (coverImage.contains("e0f2fe", ignoreCase = true)) return Brush.linearGradient(COVER_PRESETS[1].second)
    if (coverImage.contains("ede9fe", ignoreCase = true)) return Brush.linearGradient(COVER_PRESETS[2].second)
    if (coverImage.contains("fce7f3", ignoreCase = true)) return Brush.linearGradient(COVER_PRESETS[3].second)
    return Brush.linearGradient(listOf(Color(0xFFF2EFE9), Color(0xFFE7E5E0)))
}

fun lucideIconVector(name: String): ImageVector? = when (name) {
    "Tag" -> Icons.Outlined.Label
    "FileText" -> Icons.Outlined.Description
    "User" -> Icons.Outlined.Person
    "BookOpen" -> Icons.Outlined.AutoStories
    "Book" -> Icons.Outlined.Book
    "Bookmark" -> Icons.Outlined.BookmarkBorder
    "Folder" -> Icons.Outlined.Folder
    "Lightbulb" -> Icons.Outlined.Lightbulb
    "Briefcase" -> Icons.Outlined.WorkOutline
    "Star" -> Icons.Outlined.StarBorder
    "Play" -> Icons.Outlined.PlayCircle
    "Hexagon" -> Icons.Outlined.Hexagon
    else -> null
}

val KNOWN_ICON_NAMES = listOf(
    "BookOpen",
    "FileText",
    "User",
    "Tag",
    "Lightbulb",
    "Briefcase",
    "Folder",
    "Star",
    "Play",
    "Hexagon",
)

val TYPE_COLOR_PRESETS = listOf(
    "#D97706",
    "#0EA5E9",
    "#8B5CF6",
    "#10B981",
    "#EC4899",
    "#EF4444",
    "#57534E",
    "#1C1B18",
)

val EMOJI_PRESETS = listOf(
    "\uD83D\uDCDA",
    "\u2728",
    "\uD83D\uDC64",
    "\uD83C\uDFF7\uFE0F",
    "\uD83D\uDCA1",
    "\uD83D\uDCC4",
    "\uD83C\uDFAF",
    "\uD83E\uDDE0",
    "\uD83D\uDD17",
    "\u2B50",
)

@Composable
fun CortixTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightColors,
        typography = Typography(),
        content = content,
    )
}

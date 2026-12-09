package com.cortix.android.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.FormatListBulleted
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Numbers
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.RadioButtonChecked
import androidx.compose.material.icons.outlined.TextFields
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cortix.android.domain.PropertyType
import com.cortix.android.domain.SelectOption
import com.cortix.android.i18n.LocalCortixStrings
import com.cortix.android.ui.theme.CortixColors
import com.cortix.android.ui.theme.lucideIconVector
import com.cortix.android.ui.theme.optionColorStyle
import com.cortix.android.ui.theme.parseHexColor

@Composable
fun ObjectIconView(
    icon: String?,
    colorHex: String?,
    size: Dp = 18.dp,
) {
    val value = icon?.trim().orEmpty()
    val tint = parseHexColor(colorHex)
    val vector = lucideIconVector(value)

    if (vector != null) {
        Icon(
            imageVector = vector,
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(size),
        )
    } else if (value.isNotEmpty()) {
        Text(
            text = value,
            fontSize = (size.value * 0.85f).sp,
            lineHeight = (size.value * 1.0f).sp,
        )
    } else {
        Icon(
            imageVector = lucideIconVector("Hexagon")!!,
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(size),
        )
    }
}

fun propertyTypeIcon(type: PropertyType): ImageVector = when (type) {
    PropertyType.TEXT -> Icons.Outlined.TextFields
    PropertyType.URL -> Icons.Outlined.Public
    PropertyType.NUMBER -> Icons.Outlined.Numbers
    PropertyType.DATE -> Icons.Outlined.CalendarMonth
    PropertyType.CHECKBOX -> Icons.Outlined.CheckBox
    PropertyType.SELECT -> Icons.Outlined.RadioButtonChecked
    PropertyType.MULTI_SELECT -> Icons.Outlined.FormatListBulleted
    PropertyType.RELATION -> Icons.Outlined.Link
}

@Composable
fun SelectOptionChip(
    option: SelectOption,
    onRemove: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val style = optionColorStyle(option.color)
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(999.dp),
        color = style.bg,
        border = BorderStroke(1.dp, style.border),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(6.dp)
                    .clip(CircleShape)
                    .background(style.dot),
            )
            Text(
                text = option.label,
                color = style.text,
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (onRemove != null) {
                Icon(
                    imageVector = Icons.Outlined.Close,
                    contentDescription = null,
                    tint = style.text,
                    modifier = Modifier
                        .size(12.dp)
                        .clickable { onRemove() },
                )
            }
        }
    }
}

@Composable
fun RelationChip(
    title: String,
    icon: String?,
    colorHex: String?,
    onClick: (() -> Unit)? = null,
    onRemove: (() -> Unit)? = null,
) {
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = CortixColors.Background,
        border = BorderStroke(1.dp, CortixColors.Border),
        modifier = if (onClick != null) Modifier.clickable { onClick() } else Modifier,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 7.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            ObjectIconView(icon = icon, colorHex = colorHex, size = 13.dp)
            Text(
                text = title,
                color = CortixColors.InkPrimary,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (onRemove != null) {
                Icon(
                    imageVector = Icons.Outlined.Close,
                    contentDescription = null,
                    tint = CortixColors.InkSubtle,
                    modifier = Modifier
                        .size(13.dp)
                        .clickable { onRemove() },
                )
            }
        }
    }
}

@Composable
fun ConfirmActionDialog(
    title: String,
    description: String,
    confirmLabel: String,
    destructive: Boolean = false,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    val strings = LocalCortixStrings.current
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color.White,
        title = {
            Text(
                text = title,
                color = CortixColors.InkPrimary,
                fontWeight = FontWeight.SemiBold,
                fontSize = 17.sp,
            )
        },
        text = {
            Text(
                text = description,
                color = CortixColors.InkMuted,
                fontSize = 14.sp,
            )
        },
        confirmButton = {
            Button(
                onClick = {
                    onConfirm()
                    onDismiss()
                },
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (destructive) CortixColors.Danger else CortixColors.InkPrimary,
                    contentColor = Color.White,
                ),
            ) {
                Text(confirmLabel)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(strings.commonCancel, color = CortixColors.InkMuted)
            }
        },
    )
}

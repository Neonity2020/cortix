package com.cortix.android.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ArrowDownward
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cortix.android.domain.ObjectTypeSchema
import com.cortix.android.domain.PropertyConfig
import com.cortix.android.domain.PropertySchema
import com.cortix.android.domain.PropertyType
import com.cortix.android.domain.SelectOption
import com.cortix.android.domain.SelectOptionColor
import com.cortix.android.domain.generateId
import com.cortix.android.i18n.LocalCortixStrings
import com.cortix.android.ui.components.ConfirmActionDialog
import com.cortix.android.ui.components.ObjectIconView
import com.cortix.android.ui.components.propertyTypeIcon
import com.cortix.android.ui.theme.CortixColors
import com.cortix.android.ui.theme.KNOWN_ICON_NAMES
import com.cortix.android.ui.theme.TYPE_COLOR_PRESETS
import com.cortix.android.ui.theme.optionColorStyle
import com.cortix.android.ui.theme.parseHexColor

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ObjectTypeEditorDialog(
    initial: ObjectTypeSchema?,
    allTypes: List<ObjectTypeSchema>,
    onSaveNew: (
        name: String,
        pluralName: String,
        icon: String,
        color: String,
        description: String?,
        properties: List<PropertySchema>,
    ) -> Unit,
    onUpdateExisting: (ObjectTypeSchema) -> Unit,
    onDeleteType: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val strings = LocalCortixStrings.current
    val isEditing = initial != null

    var name by remember(initial?.id) { mutableStateOf(initial?.name ?: "") }
    var pluralName by remember(initial?.id) { mutableStateOf(initial?.pluralName ?: "") }
    var description by remember(initial?.id) { mutableStateOf(initial?.description ?: "") }
    var icon by remember(initial?.id) { mutableStateOf(initial?.icon ?: "BookOpen") }
    var color by remember(initial?.id) { mutableStateOf(initial?.color ?: "#D97706") }
    var properties by remember(initial?.id) { mutableStateOf(initial?.properties ?: emptyList()) }

    var editingPropIndex by remember { mutableStateOf<Int?>(null) }
    var addingProp by remember { mutableStateOf(false) }
    var confirmDeleteType by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color.White,
        title = {
            Text(
                text = if (isEditing) strings.schemaConfigureTitle(initial!!.name) else strings.schemaNewTypeTitle,
                fontWeight = FontWeight.Bold,
                fontSize = 17.sp,
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 460.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { next ->
                        name = next
                        if (!isEditing && pluralName.isBlank()) {
                            pluralName = if (next.isNotBlank()) "${next.trim()}s" else ""
                        }
                    },
                    label = { Text(strings.schemaSingularName) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = pluralName,
                    onValueChange = { pluralName = it },
                    label = { Text(strings.schemaPluralName) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text(strings.schemaDescription) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                Text(strings.schemaColor, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = CortixColors.InkMuted)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TYPE_COLOR_PRESETS.forEach { presetHex ->
                        val selected = color.equals(presetHex, ignoreCase = true)
                        Box(
                            modifier = Modifier
                                .size(26.dp)
                                .clip(CircleShape)
                                .background(parseHexColor(presetHex))
                                .border(
                                    width = if (selected) 2.5.dp else 0.dp,
                                    color = if (selected) CortixColors.InkPrimary else Color.Transparent,
                                    shape = CircleShape,
                                )
                                .clickable { color = presetHex },
                        )
                    }
                }

                Text(strings.schemaIcon, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = CortixColors.InkMuted)
                OutlinedTextField(
                    value = icon,
                    onValueChange = { icon = it },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    KNOWN_ICON_NAMES.take(6).forEach { candidate ->
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (icon == candidate) CortixColors.SurfaceMuted else CortixColors.Background,
                            border = BorderStroke(1.dp, CortixColors.Border),
                            modifier = Modifier
                                .size(34.dp)
                                .clickable { icon = candidate },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                ObjectIconView(icon = candidate, colorHex = color, size = 16.dp)
                            }
                        }
                    }
                }

                HorizontalDivider(color = CortixColors.BorderSubtle)

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        strings.schemaProperties(properties.size),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    TextButton(onClick = { addingProp = true }) {
                        Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(strings.detailAddProperty, fontSize = 12.sp)
                    }
                }

                properties.forEachIndexed { idx, prop ->
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = CortixColors.Background,
                        border = BorderStroke(1.dp, CortixColors.Border),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 8.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                imageVector = propertyTypeIcon(prop.type),
                                contentDescription = null,
                                tint = CortixColors.InkMuted,
                                modifier = Modifier.size(15.dp),
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    prop.name,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    strings.propertyTypeLabel(prop.type),
                                    fontSize = 11.sp,
                                    color = CortixColors.InkSubtle,
                                )
                            }
                            IconButton(
                                onClick = {
                                    properties = properties.mapIndexed { i, p ->
                                        if (i == idx) p.copy(isVisibleInCard = !p.isVisibleInCard) else p
                                    }
                                },
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(
                                    imageVector = if (prop.isVisibleInCard) Icons.Outlined.Visibility else Icons.Outlined.VisibilityOff,
                                    contentDescription = null,
                                    tint = if (prop.isVisibleInCard) CortixColors.Accent else CortixColors.InkSubtle,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                            if (idx > 0) {
                                IconButton(
                                    onClick = {
                                        val mutable = properties.toMutableList()
                                        val tmp = mutable[idx - 1]
                                        mutable[idx - 1] = mutable[idx]
                                        mutable[idx] = tmp
                                        properties = mutable
                                    },
                                    modifier = Modifier.size(26.dp),
                                ) {
                                    Icon(Icons.Outlined.ArrowUpward, contentDescription = null, modifier = Modifier.size(14.dp))
                                }
                            }
                            if (idx < properties.lastIndex) {
                                IconButton(
                                    onClick = {
                                        val mutable = properties.toMutableList()
                                        val tmp = mutable[idx + 1]
                                        mutable[idx + 1] = mutable[idx]
                                        mutable[idx] = tmp
                                        properties = mutable
                                    },
                                    modifier = Modifier.size(26.dp),
                                ) {
                                    Icon(Icons.Outlined.ArrowDownward, contentDescription = null, modifier = Modifier.size(14.dp))
                                }
                            }
                            IconButton(
                                onClick = { editingPropIndex = idx },
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(Icons.Outlined.Edit, contentDescription = null, modifier = Modifier.size(15.dp))
                            }
                            IconButton(
                                onClick = { properties = properties.filterIndexed { i, _ -> i != idx } },
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(Icons.Outlined.DeleteOutline, contentDescription = null, tint = CortixColors.Danger, modifier = Modifier.size(15.dp))
                            }
                        }
                    }
                }

                if (isEditing) {
                    HorizontalDivider(color = CortixColors.BorderSubtle)
                    if (initial!!.isSystem) {
                        Text(strings.schemaSystemLocked, fontSize = 11.sp, color = CortixColors.InkSubtle)
                    } else {
                        TextButton(onClick = { confirmDeleteType = true }) {
                            Text(strings.schemaDeleteType, color = CortixColors.Danger, fontSize = 13.sp)
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(
                enabled = name.trim().isNotEmpty(),
                onClick = {
                    val cleanName = name.trim()
                    val cleanPlural = pluralName.trim().ifEmpty { "${cleanName}s" }
                    val cleanDesc = description.trim().takeIf { it.isNotEmpty() }
                    if (initial == null) {
                        onSaveNew(cleanName, cleanPlural, icon.ifBlank { "Hexagon" }, color, cleanDesc, properties)
                    } else {
                        onUpdateExisting(
                            initial.copy(
                                name = cleanName,
                                pluralName = cleanPlural,
                                icon = icon.ifBlank { "Hexagon" },
                                color = color,
                                description = cleanDesc,
                                properties = properties,
                            ),
                        )
                    }
                    onDismiss()
                },
            ) {
                Text(strings.commonSave)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(strings.commonCancel) }
        },
    )

    if (addingProp || editingPropIndex != null) {
        val targetIdx = editingPropIndex
        val existingProp = targetIdx?.let { properties.getOrNull(it) }
        PropertyConfigDialog(
            initial = existingProp,
            currentTypeId = initial?.id.orEmpty(),
            allTypes = allTypes,
            onSave = { savedProp ->
                properties = if (targetIdx == null) {
                    properties + savedProp
                } else {
                    properties.mapIndexed { i, p -> if (i == targetIdx) savedProp else p }
                }
                addingProp = false
                editingPropIndex = null
            },
            onDismiss = {
                addingProp = false
                editingPropIndex = null
            },
        )
    }

    if (confirmDeleteType && initial != null) {
        ConfirmActionDialog(
            title = strings.schemaDeleteType,
            description = strings.schemaConfirmDeleteTypeDesc,
            confirmLabel = strings.commonDelete,
            destructive = true,
            onConfirm = {
                onDeleteType(initial.id)
                onDismiss()
            },
            onDismiss = { confirmDeleteType = false },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PropertyConfigDialog(
    initial: PropertySchema?,
    currentTypeId: String,
    allTypes: List<ObjectTypeSchema>,
    onSave: (PropertySchema) -> Unit,
    onDismiss: () -> Unit,
) {
    val strings = LocalCortixStrings.current
    val initialType = initial?.type ?: PropertyType.TEXT

    var name by remember(initial?.id) { mutableStateOf(initial?.name ?: "") }
    var type by remember(initial?.id) { mutableStateOf(initialType) }
    var placeholder by remember(initial?.id) { mutableStateOf(initial?.config?.placeholder ?: "") }
    var numberFormat by remember(initial?.id) { mutableStateOf(initial?.config?.format ?: "decimal") }
    var includeTime by remember(initial?.id) { mutableStateOf(initial?.config?.includeTime ?: false) }
    var options by remember(initial?.id) { mutableStateOf(initial?.config?.options ?: emptyList()) }
    var newOptionLabel by remember { mutableStateOf("") }
    var targetTypeId by remember(initial?.id) {
        mutableStateOf(
            initial?.config?.targetTypeId
                ?: allTypes.firstOrNull { it.id != currentTypeId }?.id
                ?: allTypes.firstOrNull()?.id.orEmpty(),
        )
    }
    var allowMultiple by remember(initial?.id) { mutableStateOf(initial?.config?.allowMultiple ?: true) }
    var visibleInCard by remember(initial?.id) { mutableStateOf(initial?.isVisibleInCard ?: true) }
    var confirmConversion by remember { mutableStateOf(false) }

    fun buildSchema(): PropertySchema {
        val cleanName = name.trim().ifEmpty { strings.propertyTypeLabel(type) }
        val cfg = when (type) {
            PropertyType.TEXT, PropertyType.URL -> PropertyConfig(
                placeholder = placeholder.trim().takeIf { it.isNotEmpty() },
            )
            PropertyType.NUMBER -> PropertyConfig(
                format = numberFormat,
                precision = if (numberFormat == "integer") 0 else if (numberFormat == "currency") 2 else 1,
            )
            PropertyType.DATE -> PropertyConfig(includeTime = includeTime)
            PropertyType.CHECKBOX -> PropertyConfig()
            PropertyType.SELECT, PropertyType.MULTI_SELECT -> PropertyConfig(options = options)
            PropertyType.RELATION -> PropertyConfig(
                targetTypeId = targetTypeId,
                allowMultiple = allowMultiple,
            )
        }
        return PropertySchema(
            id = initial?.id ?: generateId("prop"),
            name = cleanName,
            type = type,
            isVisibleInCard = visibleInCard,
            config = cfg,
        )
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color.White,
        title = {
            Text(
                if (initial == null) strings.detailAddProperty else initial.name,
                fontWeight = FontWeight.Bold,
                fontSize = 17.sp,
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 440.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text(strings.propName) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                Text(strings.propType, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = CortixColors.InkMuted)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    PropertyType.entries.forEach { candidate ->
                        FilterChip(
                            selected = type == candidate,
                            onClick = { type = candidate },
                            label = { Text(strings.propertyTypeLabel(candidate), fontSize = 12.sp) },
                            leadingIcon = {
                                Icon(propertyTypeIcon(candidate), contentDescription = null, modifier = Modifier.size(14.dp))
                            },
                        )
                    }
                }

                when (type) {
                    PropertyType.TEXT, PropertyType.URL -> {
                        OutlinedTextField(
                            value = placeholder,
                            onValueChange = { placeholder = it },
                            label = { Text(strings.propPlaceholder) },
                            placeholder = {
                                Text(if (type == PropertyType.URL) strings.cellsUrlHint else strings.propPlaceholder)
                            },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    PropertyType.NUMBER -> {
                        Text(strings.propNumberFormat, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(
                                "integer" to strings.propFormatInteger,
                                "decimal" to strings.propFormatDecimal,
                                "currency" to strings.propFormatCurrency,
                            ).forEach { (fmt, label) ->
                                FilterChip(
                                    selected = numberFormat == fmt,
                                    onClick = { numberFormat = fmt },
                                    label = { Text(label, fontSize = 11.sp) },
                                )
                            }
                        }
                    }
                    PropertyType.DATE -> {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Checkbox(checked = includeTime, onCheckedChange = { includeTime = it })
                            Text(strings.propIncludeTime, fontSize = 13.sp)
                        }
                    }
                    PropertyType.SELECT, PropertyType.MULTI_SELECT -> {
                        Text(strings.propOptions, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        options.forEach { opt ->
                            val style = optionColorStyle(opt.color)
                            var colorMenu by remember(opt.id) { mutableStateOf(false) }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box {
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = style.bg,
                                        border = BorderStroke(1.dp, style.border),
                                        modifier = Modifier.clickable { colorMenu = true },
                                    ) {
                                        Text(
                                            strings.colorLabel(opt.color),
                                            color = style.text,
                                            fontSize = 11.sp,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                        )
                                    }
                                    DropdownMenu(expanded = colorMenu, onDismissRequest = { colorMenu = false }) {
                                        SelectOptionColor.entries.forEach { c ->
                                            DropdownMenuItem(
                                                text = { Text(strings.colorLabel(c)) },
                                                onClick = {
                                                    colorMenu = false
                                                    options = options.map { if (it.id == opt.id) it.copy(color = c) else it }
                                                },
                                            )
                                        }
                                    }
                                }
                                Text(opt.label, fontSize = 13.sp, modifier = Modifier.weight(1f))
                                IconButton(
                                    onClick = { options = options.filter { it.id != opt.id } },
                                    modifier = Modifier.size(26.dp),
                                ) {
                                    Icon(Icons.Outlined.Close, contentDescription = null, modifier = Modifier.size(14.dp))
                                }
                            }
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            OutlinedTextField(
                                value = newOptionLabel,
                                onValueChange = { newOptionLabel = it },
                                placeholder = { Text(strings.propAddOptionHint) },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                            )
                            OutlinedButton(
                                onClick = {
                                    val clean = newOptionLabel.trim()
                                    if (clean.isNotEmpty()) {
                                        val nextColor = SelectOptionColor.entries[options.size % SelectOptionColor.entries.size]
                                        options = options + SelectOption(generateId("opt"), clean, nextColor)
                                        newOptionLabel = ""
                                    }
                                },
                            ) {
                                Text("+")
                            }
                        }
                    }
                    PropertyType.RELATION -> {
                        var targetMenu by remember { mutableStateOf(false) }
                        Text(strings.propTargetType, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        Box {
                            val selectedType = allTypes.find { it.id == targetTypeId }
                            OutlinedButton(onClick = { targetMenu = true }) {
                                Text(selectedType?.pluralName ?: targetTypeId)
                            }
                            DropdownMenu(expanded = targetMenu, onDismissRequest = { targetMenu = false }) {
                                allTypes.forEach { t ->
                                    DropdownMenuItem(
                                        text = { Text(t.pluralName) },
                                        onClick = {
                                            targetTypeId = t.id
                                            targetMenu = false
                                        },
                                    )
                                }
                            }
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Checkbox(checked = allowMultiple, onCheckedChange = { allowMultiple = it })
                            Text(strings.propAllowMultiple, fontSize = 13.sp)
                        }
                    }
                    PropertyType.CHECKBOX -> Unit
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(strings.propShowOnCards, fontSize = 13.sp)
                    Switch(checked = visibleInCard, onCheckedChange = { visibleInCard = it })
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (initial != null && initial.type != type) {
                        confirmConversion = true
                    } else {
                        onSave(buildSchema())
                    }
                },
            ) {
                Text(strings.propSaveProperty)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(strings.commonCancel) }
        },
    )

    if (confirmConversion) {
        ConfirmActionDialog(
            title = strings.propConvertWarningTitle,
            description = strings.propConvertWarningDesc,
            confirmLabel = strings.commonConfirm,
            onConfirm = { onSave(buildSchema()) },
            onDismiss = { confirmConversion = false },
        )
    }
}

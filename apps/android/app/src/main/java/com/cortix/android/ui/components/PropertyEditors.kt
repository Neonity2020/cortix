package com.cortix.android.ui.components

import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cortix.android.domain.ObjectSummary
import com.cortix.android.domain.ObjectTypeSchema
import com.cortix.android.domain.PropertySchema
import com.cortix.android.domain.PropertyType
import com.cortix.android.domain.PropertyValue
import com.cortix.android.domain.formatDateValue
import com.cortix.android.domain.formatNumberValue
import com.cortix.android.domain.formatUrlDisplay
import com.cortix.android.domain.normalizeUrl
import com.cortix.android.i18n.LocalCortixStrings
import com.cortix.android.ui.theme.CortixColors
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PropertyValuePreview(
    property: PropertySchema,
    value: PropertyValue?,
    typesById: Map<String, ObjectTypeSchema>,
    summariesById: Map<String, ObjectSummary>,
) {
    val strings = LocalCortixStrings.current
    when (property.type) {
        PropertyType.TEXT -> {
            val text = (value as? PropertyValue.TextValue)?.value.orEmpty()
            Text(
                text = text.ifEmpty { "—" },
                color = if (text.isEmpty()) CortixColors.InkSubtle else CortixColors.InkSecondary,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        PropertyType.URL -> {
            val url = (value as? PropertyValue.TextValue)?.value.orEmpty()
            Text(
                text = if (url.isEmpty()) "—" else formatUrlDisplay(url),
                color = if (url.isEmpty()) CortixColors.InkSubtle else Color(0xFF0284C7),
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        PropertyType.NUMBER -> {
            val formatted = formatNumberValue((value as? PropertyValue.NumberValue)?.value, property.config)
            Text(
                text = formatted.ifEmpty { "—" },
                fontFamily = FontFamily.Monospace,
                color = if (formatted.isEmpty()) CortixColors.InkSubtle else CortixColors.InkPrimary,
                fontSize = 12.sp,
            )
        }
        PropertyType.DATE -> {
            val formatted = formatDateValue((value as? PropertyValue.TextValue)?.value, property.config.includeTime)
            Text(
                text = formatted.ifEmpty { "—" },
                color = if (formatted.isEmpty()) CortixColors.InkSubtle else CortixColors.InkSecondary,
                fontSize = 12.sp,
            )
        }
        PropertyType.CHECKBOX -> {
            val checked = (value as? PropertyValue.BoolValue)?.value == true
            Text(
                text = if (checked) "☑ ${strings.filterChecked}" else "☐ ${strings.filterUnchecked}",
                color = CortixColors.InkMuted,
                fontSize = 12.sp,
            )
        }
        PropertyType.SELECT -> {
            val id = (value as? PropertyValue.TextValue)?.value
            val opt = property.config.options.find { it.id == id }
            if (opt == null) {
                Text("—", color = CortixColors.InkSubtle, fontSize = 12.sp)
            } else {
                SelectOptionChip(option = opt)
            }
        }
        PropertyType.MULTI_SELECT -> {
            val ids = (value as? PropertyValue.StringListValue)?.values.orEmpty()
            val opts = ids.mapNotNull { id -> property.config.options.find { it.id == id } }
            if (opts.isEmpty()) {
                Text("—", color = CortixColors.InkSubtle, fontSize = 12.sp)
            } else {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    opts.take(3).forEach { SelectOptionChip(option = it) }
                }
            }
        }
        PropertyType.RELATION -> {
            val ids = (value as? PropertyValue.StringListValue)?.values.orEmpty()
            val targetType = property.config.targetTypeId?.let { typesById[it] }
            if (ids.isEmpty()) {
                Text("—", color = CortixColors.InkSubtle, fontSize = 12.sp)
            } else {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    ids.take(3).forEach { id ->
                        val summary = summariesById[id]
                        RelationChip(
                            title = summary?.title?.ifBlank { strings.commonUntitled } ?: strings.commonUntitled,
                            icon = summary?.icon ?: targetType?.icon,
                            colorHex = targetType?.color,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun PropertyFieldEditor(
    typeId: String,
    property: PropertySchema,
    value: PropertyValue?,
    typesById: Map<String, ObjectTypeSchema>,
    summariesById: Map<String, ObjectSummary>,
    onChange: (PropertyValue?) -> Unit,
    onOpenObject: (String) -> Unit,
    onAddSelectOption: suspend (String, String, String) -> String,
    onSearchCandidates: suspend (String, String) -> List<ObjectSummary>,
    onCreateAndLink: suspend (String, String, String, String, List<String>, Boolean) -> Unit,
    sourceObjectId: String,
) {
    when (property.type) {
        PropertyType.TEXT -> TextFieldEditor(property, value, onChange)
        PropertyType.URL -> UrlFieldEditor(property, value, onChange)
        PropertyType.NUMBER -> NumberFieldEditor(property, value, onChange)
        PropertyType.DATE -> DateFieldEditor(property, value, onChange)
        PropertyType.CHECKBOX -> CheckboxFieldEditor(value, onChange)
        PropertyType.SELECT, PropertyType.MULTI_SELECT -> SelectFieldEditor(
            typeId = typeId,
            property = property,
            value = value,
            onChange = onChange,
            onAddOption = onAddSelectOption,
        )
        PropertyType.RELATION -> RelationFieldEditor(
            sourceObjectId = sourceObjectId,
            property = property,
            value = value,
            typesById = typesById,
            summariesById = summariesById,
            onChange = onChange,
            onOpenObject = onOpenObject,
            onSearchCandidates = onSearchCandidates,
            onCreateAndLink = onCreateAndLink,
        )
    }
}

@Composable
private fun TextFieldEditor(
    property: PropertySchema,
    value: PropertyValue?,
    onChange: (PropertyValue?) -> Unit,
) {
    val strings = LocalCortixStrings.current
    val current = (value as? PropertyValue.TextValue)?.value.orEmpty()
    var showDialog by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable { showDialog = true }
            .padding(horizontal = 8.dp, vertical = 6.dp),
    ) {
        Text(
            text = current.ifEmpty { property.config.placeholder ?: strings.commonEmpty },
            color = if (current.isEmpty()) CortixColors.InkSubtle else CortixColors.InkPrimary,
            fontSize = 14.sp,
        )
    }

    if (showDialog) {
        var draft by remember(current) { mutableStateOf(current) }
        AlertDialog(
            onDismissRequest = { showDialog = false },
            containerColor = Color.White,
            title = { Text(property.name, fontWeight = FontWeight.SemiBold, fontSize = 16.sp) },
            text = {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text(property.config.placeholder ?: strings.commonEmpty) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        val trimmed = draft.trim()
                        onChange(if (trimmed.isEmpty()) null else PropertyValue.TextValue(trimmed))
                        showDialog = false
                    },
                ) {
                    Text(strings.commonSave)
                }
            },
            dismissButton = {
                TextButton(onClick = { showDialog = false }) { Text(strings.commonCancel) }
            },
        )
    }
}

@Composable
private fun UrlFieldEditor(
    property: PropertySchema,
    value: PropertyValue?,
    onChange: (PropertyValue?) -> Unit,
) {
    val strings = LocalCortixStrings.current
    val context = LocalContext.current
    val current = (value as? PropertyValue.TextValue)?.value.orEmpty()
    var showDialog by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (current.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(8.dp))
                    .clickable {
                        runCatching {
                            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(current))
                            context.startActivity(intent)
                        }
                    }
                    .padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Public,
                    contentDescription = null,
                    tint = Color(0xFF0284C7),
                    modifier = Modifier.size(14.dp),
                )
                Text(
                    text = formatUrlDisplay(current),
                    color = Color(0xFF0284C7),
                    fontSize = 14.sp,
                    textDecoration = TextDecoration.Underline,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.OpenInNew,
                    contentDescription = null,
                    tint = Color(0xFF0284C7),
                    modifier = Modifier.size(13.dp),
                )
            }
            IconButton(
                onClick = { showDialog = true },
                modifier = Modifier.size(28.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Edit,
                    contentDescription = strings.commonEdit,
                    tint = CortixColors.InkSubtle,
                    modifier = Modifier.size(15.dp),
                )
            }
        } else {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .clickable { showDialog = true }
                    .padding(horizontal = 8.dp, vertical = 6.dp),
            ) {
                Text(
                    text = property.config.placeholder ?: strings.cellsUrlHint,
                    color = CortixColors.InkSubtle,
                    fontSize = 14.sp,
                )
            }
        }
    }

    if (showDialog) {
        var draft by remember(current) { mutableStateOf(current) }
        var error by remember { mutableStateOf(false) }

        fun submit() {
            val trimmed = draft.trim()
            if (trimmed.isEmpty()) {
                onChange(null)
                showDialog = false
                return
            }
            val normalized = normalizeUrl(trimmed)
            if (normalized == null) {
                error = true
            } else {
                onChange(PropertyValue.TextValue(normalized))
                showDialog = false
            }
        }

        AlertDialog(
            onDismissRequest = { showDialog = false },
            containerColor = Color.White,
            title = { Text(property.name, fontWeight = FontWeight.SemiBold, fontSize = 16.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(
                        value = draft,
                        onValueChange = {
                            draft = it
                            error = false
                        },
                        isError = error,
                        placeholder = { Text(property.config.placeholder ?: strings.cellsUrlHint) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Uri,
                            imeAction = ImeAction.Done,
                        ),
                        keyboardActions = KeyboardActions(onDone = { submit() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (error) {
                        Text(
                            text = strings.cellsInvalidUrl,
                            color = CortixColors.Danger,
                            fontSize = 12.sp,
                        )
                    }
                }
            },
            confirmButton = {
                Button(onClick = { submit() }) { Text(strings.commonSave) }
            },
            dismissButton = {
                TextButton(onClick = { showDialog = false }) { Text(strings.commonCancel) }
            },
        )
    }
}

@Composable
private fun NumberFieldEditor(
    property: PropertySchema,
    value: PropertyValue?,
    onChange: (PropertyValue?) -> Unit,
) {
    val strings = LocalCortixStrings.current
    val num = (value as? PropertyValue.NumberValue)?.value
    val formatted = formatNumberValue(num, property.config)
    var showDialog by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable { showDialog = true }
            .padding(horizontal = 8.dp, vertical = 6.dp),
    ) {
        Text(
            text = formatted.ifEmpty { strings.commonEmpty },
            color = if (formatted.isEmpty()) CortixColors.InkSubtle else CortixColors.InkPrimary,
            fontFamily = if (formatted.isEmpty()) FontFamily.Default else FontFamily.Monospace,
            fontSize = 14.sp,
        )
    }

    if (showDialog) {
        var draft by remember(num) {
            mutableStateOf(
                num?.let {
                    val asLong = it.toLong()
                    if (it == asLong.toDouble()) asLong.toString() else it.toString()
                }.orEmpty(),
            )
        }
        AlertDialog(
            onDismissRequest = { showDialog = false },
            containerColor = Color.White,
            title = { Text(property.name, fontWeight = FontWeight.SemiBold, fontSize = 16.sp) },
            text = {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        val trimmed = draft.trim()
                        if (trimmed.isEmpty()) {
                            onChange(null)
                        } else {
                            trimmed.toDoubleOrNull()?.takeIf { it.isFinite() }?.let {
                                onChange(PropertyValue.NumberValue(it))
                            }
                        }
                        showDialog = false
                    },
                ) {
                    Text(strings.commonSave)
                }
            },
            dismissButton = {
                TextButton(onClick = { showDialog = false }) { Text(strings.commonCancel) }
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DateFieldEditor(
    property: PropertySchema,
    value: PropertyValue?,
    onChange: (PropertyValue?) -> Unit,
) {
    val strings = LocalCortixStrings.current
    val current = (value as? PropertyValue.TextValue)?.value
    val formatted = formatDateValue(current, property.config.includeTime)
    var showPicker by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable { showPicker = true }
            .padding(horizontal = 8.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (formatted.isNotEmpty()) {
            Surface(
                shape = RoundedCornerShape(6.dp),
                color = CortixColors.SurfaceMuted,
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.CalendarMonth,
                        contentDescription = null,
                        tint = CortixColors.InkMuted,
                        modifier = Modifier.size(13.dp),
                    )
                    Text(
                        text = formatted,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        color = CortixColors.InkPrimary,
                    )
                }
            }
        } else {
            Text(
                text = strings.cellsPickDate,
                color = CortixColors.InkSubtle,
                fontSize = 14.sp,
            )
        }
    }

    if (showPicker) {
        val initialMillis = current?.take(10)?.let {
            runCatching {
                LocalDate.parse(it).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
            }.getOrNull()
        }
        val state = rememberDatePickerState(initialSelectedDateMillis = initialMillis)
        DatePickerDialog(
            onDismissRequest = { showPicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        val ms = state.selectedDateMillis
                        if (ms != null) {
                            val date = Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate()
                            val iso = date.format(DateTimeFormatter.ISO_LOCAL_DATE)
                            onChange(PropertyValue.TextValue(if (property.config.includeTime) "${iso}T09:00" else iso))
                        }
                        showPicker = false
                    },
                ) {
                    Text(strings.commonConfirm)
                }
            },
            dismissButton = {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (current != null) {
                        TextButton(
                            onClick = {
                                onChange(null)
                                showPicker = false
                            },
                        ) {
                            Text(strings.commonClear, color = CortixColors.Danger)
                        }
                    }
                    TextButton(onClick = { showPicker = false }) {
                        Text(strings.commonCancel)
                    }
                }
            },
        ) {
            DatePicker(state = state)
        }
    }
}

@Composable
private fun CheckboxFieldEditor(
    value: PropertyValue?,
    onChange: (PropertyValue?) -> Unit,
) {
    val checked = (value as? PropertyValue.BoolValue)?.value == true
    Box(modifier = Modifier.padding(horizontal = 4.dp)) {
        Checkbox(
            checked = checked,
            onCheckedChange = { onChange(PropertyValue.BoolValue(it)) },
            colors = CheckboxDefaults.colors(
                checkedColor = CortixColors.InkPrimary,
                checkmarkColor = Color.White,
                uncheckedColor = CortixColors.InkSubtle,
            ),
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SelectFieldEditor(
    typeId: String,
    property: PropertySchema,
    value: PropertyValue?,
    onChange: (PropertyValue?) -> Unit,
    onAddOption: suspend (String, String, String) -> String,
) {
    val strings = LocalCortixStrings.current
    val scope = rememberCoroutineScope()
    val isMulti = property.type == PropertyType.MULTI_SELECT
    val options = property.config.options
    val optionById = remember(options) { options.associateBy { it.id } }

    val selectedIds = when {
        isMulti -> (value as? PropertyValue.StringListValue)?.values.orEmpty()
        else -> listOfNotNull((value as? PropertyValue.TextValue)?.value?.takeIf { it.isNotEmpty() })
    }

    var showDialog by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable { showDialog = true }
            .padding(horizontal = 8.dp, vertical = 6.dp),
    ) {
        if (selectedIds.isEmpty()) {
            Text(
                text = strings.cellsSelectPrompt,
                color = CortixColors.InkSubtle,
                fontSize = 14.sp,
            )
        } else {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                selectedIds.mapNotNull { optionById[it] }.forEach { opt ->
                    SelectOptionChip(
                        option = opt,
                        onRemove = if (isMulti) {
                            {
                                val next = selectedIds.filter { it != opt.id }
                                onChange(PropertyValue.StringListValue(next))
                            }
                        } else null,
                    )
                }
            }
        }
    }

    if (showDialog) {
        var query by remember { mutableStateOf("") }
        val filtered = remember(options, query) {
            val q = query.trim().lowercase()
            if (q.isEmpty()) options else options.filter { it.label.lowercase().contains(q) }
        }
        val exactMatch = query.trim().isEmpty() || options.any { it.label.equals(query.trim(), ignoreCase = true) }

        AlertDialog(
            onDismissRequest = { showDialog = false },
            containerColor = Color.White,
            title = { Text(property.name, fontWeight = FontWeight.SemiBold, fontSize = 16.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it },
                        placeholder = { Text(strings.cellsSearchOrCreateOption) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    LazyColumn(modifier = Modifier.heightIn(max = 260.dp)) {
                        items(filtered, key = { it.id }) { opt ->
                            val isSelected = selectedIds.contains(opt.id)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(if (isSelected) CortixColors.Background else Color.Transparent)
                                    .clickable {
                                        if (!isMulti) {
                                            onChange(if (isSelected) null else PropertyValue.TextValue(opt.id))
                                            showDialog = false
                                        } else {
                                            val next = if (isSelected) selectedIds - opt.id else selectedIds + opt.id
                                            onChange(PropertyValue.StringListValue(next))
                                        }
                                    }
                                    .padding(horizontal = 8.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                SelectOptionChip(option = opt)
                                if (isSelected) {
                                    Icon(
                                        imageVector = Icons.Outlined.Check,
                                        contentDescription = null,
                                        tint = CortixColors.InkPrimary,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            }
                        }
                    }

                    if (!exactMatch && query.trim().isNotEmpty()) {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = Color(0xFFFFFBEB),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    val label = query.trim()
                                    scope.launch {
                                        val createdId = onAddOption(typeId, property.id, label)
                                        if (isMulti) {
                                            onChange(PropertyValue.StringListValue((selectedIds + createdId).distinct()))
                                        } else {
                                            onChange(PropertyValue.TextValue(createdId))
                                            showDialog = false
                                        }
                                        query = ""
                                    }
                                },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(Icons.Outlined.Add, contentDescription = null, tint = CortixColors.Accent, modifier = Modifier.size(16.dp))
                                Text(strings.cellsCreateLabel(query.trim()), fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showDialog = false }) { Text(strings.commonClose) }
            },
            dismissButton = {
                if (!isMulti && selectedIds.isNotEmpty()) {
                    TextButton(
                        onClick = {
                            onChange(null)
                            showDialog = false
                        },
                    ) {
                        Text(strings.commonClear, color = CortixColors.Danger)
                    }
                }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RelationFieldEditor(
    sourceObjectId: String,
    property: PropertySchema,
    value: PropertyValue?,
    typesById: Map<String, ObjectTypeSchema>,
    summariesById: Map<String, ObjectSummary>,
    onChange: (PropertyValue?) -> Unit,
    onOpenObject: (String) -> Unit,
    onSearchCandidates: suspend (String, String) -> List<ObjectSummary>,
    onCreateAndLink: suspend (String, String, String, String, List<String>, Boolean) -> Unit,
) {
    val strings = LocalCortixStrings.current
    val scope = rememberCoroutineScope()
    val targetTypeId = property.config.targetTypeId.orEmpty()
    val targetType = typesById[targetTypeId]
    val selectedIds = (value as? PropertyValue.StringListValue)?.values.orEmpty()
    var showDialog by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(modifier = Modifier.weight(1f)) {
            if (selectedIds.isEmpty()) {
                Text(
                    text = strings.cellsLinkTarget(targetType?.name ?: "Object"),
                    color = CortixColors.InkSubtle,
                    fontSize = 14.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { showDialog = true }
                        .padding(horizontal = 8.dp, vertical = 6.dp),
                )
            } else {
                FlowRow(
                    modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    selectedIds.forEach { targetId ->
                        val summary = summariesById[targetId]
                        RelationChip(
                            title = summary?.title?.ifBlank { strings.commonUntitled } ?: strings.commonUntitled,
                            icon = summary?.icon ?: targetType?.icon,
                            colorHex = targetType?.color,
                            onClick = { onOpenObject(targetId) },
                            onRemove = {
                                val next = selectedIds.filter { it != targetId }
                                onChange(PropertyValue.StringListValue(next))
                            },
                        )
                    }
                }
            }
        }

        IconButton(
            onClick = { showDialog = true },
            modifier = Modifier.size(30.dp),
        ) {
            Icon(
                imageVector = Icons.Outlined.Add,
                contentDescription = null,
                tint = CortixColors.InkMuted,
                modifier = Modifier.size(16.dp),
            )
        }
    }

    if (showDialog) {
        var query by remember { mutableStateOf("") }
        var candidates by remember { mutableStateOf<List<ObjectSummary>>(emptyList()) }

        LaunchedEffect(showDialog, query, targetTypeId) {
            if (targetTypeId.isNotEmpty()) {
                candidates = onSearchCandidates(targetTypeId, query)
            }
        }

        val exactExists = query.trim().isEmpty() ||
            candidates.any { it.title.equals(query.trim(), ignoreCase = true) }

        AlertDialog(
            onDismissRequest = { showDialog = false },
            containerColor = Color.White,
            title = {
                Text(
                    text = strings.cellsLinkTarget(targetType?.pluralName ?: "Objects"),
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 16.sp,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it },
                        placeholder = { Text(strings.collectionSearchHint) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    LazyColumn(modifier = Modifier.heightIn(max = 260.dp)) {
                        items(candidates, key = { it.id }) { item ->
                            val isSelected = selectedIds.contains(item.id)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable {
                                        if (!property.config.allowMultiple) {
                                            val next = if (isSelected) emptyList() else listOf(item.id)
                                            onChange(if (next.isEmpty()) null else PropertyValue.StringListValue(next))
                                            showDialog = false
                                        } else {
                                            val next = if (isSelected) selectedIds - item.id else selectedIds + item.id
                                            onChange(PropertyValue.StringListValue(next))
                                        }
                                    }
                                    .padding(horizontal = 8.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    ObjectIconView(
                                        icon = item.icon ?: targetType?.icon,
                                        colorHex = targetType?.color,
                                        size = 15.dp,
                                    )
                                    Text(
                                        text = item.title.ifBlank { strings.commonUntitled },
                                        fontSize = 13.sp,
                                        color = CortixColors.InkPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                if (isSelected) {
                                    Icon(Icons.Outlined.Check, contentDescription = null, tint = CortixColors.InkPrimary, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }

                    if (candidates.isEmpty() && query.trim().isEmpty()) {
                        Text(
                            text = strings.cellsNoCandidates(targetType?.pluralName ?: "objects"),
                            color = CortixColors.InkSubtle,
                            fontSize = 12.sp,
                        )
                    }

                    if (!exactExists && targetType != null && query.trim().isNotEmpty()) {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = Color(0xFFFFFBEB),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    val title = query.trim()
                                    scope.launch {
                                        onCreateAndLink(
                                            sourceObjectId,
                                            property.id,
                                            targetType.id,
                                            title,
                                            selectedIds,
                                            property.config.allowMultiple,
                                        )
                                        if (!property.config.allowMultiple) {
                                            showDialog = false
                                        }
                                        query = ""
                                    }
                                },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(Icons.Outlined.Add, contentDescription = null, tint = CortixColors.Accent, modifier = Modifier.size(16.dp))
                                Text(
                                    text = strings.cellsCreateAndLink(targetType.name, query.trim()),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showDialog = false }) { Text(strings.commonClose) }
            },
        )
    }
}

package com.cortix.android.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cortix.android.domain.NoteTextSegment
import com.cortix.android.domain.ObjectSummary
import com.cortix.android.domain.PropertySchema
import com.cortix.android.domain.PropertyValue
import com.cortix.android.domain.extractUniqueNoteLinks
import com.cortix.android.domain.formatTimestamp
import com.cortix.android.domain.parseNoteLinks
import com.cortix.android.i18n.LocalCortixStrings
import com.cortix.android.ui.CortixUiState
import com.cortix.android.ui.components.ConfirmActionDialog
import com.cortix.android.ui.components.ObjectIconView
import com.cortix.android.ui.components.PropertyFieldEditor
import com.cortix.android.ui.components.propertyTypeIcon
import com.cortix.android.ui.theme.COVER_PRESETS
import com.cortix.android.ui.theme.CortixColors
import com.cortix.android.ui.theme.EMOJI_PRESETS
import com.cortix.android.ui.theme.KNOWN_ICON_NAMES
import com.cortix.android.ui.theme.coverBrushFor

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ObjectDetailScreen(
    state: CortixUiState,
    onBack: () -> Unit,
    onOpenObject: (String) -> Unit,
    onUpdateDetails: (
        objectId: String,
        title: String?,
        icon: String?,
        coverImage: String?,
        clearCover: Boolean,
        plainBody: String?,
    ) -> Unit,
    onUpdateProperty: (String, String, PropertyValue?) -> Unit,
    onDeleteObject: (String) -> Unit,
    onAddProperty: (String, PropertySchema) -> Unit,
    onAddSelectOption: suspend (String, String, String) -> String,
    onSearchCandidates: suspend (String, String) -> List<ObjectSummary>,
    onCreateAndLink: suspend (String, String, String, String, List<String>, Boolean) -> Unit,
) {
    val strings = LocalCortixStrings.current
    val obj = state.activeDetailObject ?: return
    val typesById = remember(state.objectTypes) { state.objectTypes.associateBy { it.id } }
    val schema = typesById[obj.typeId] ?: return

    var titleDraft by remember(obj.id) { mutableStateOf(obj.title) }
    var bodyDraft by remember(obj.id) { mutableStateOf(obj.plainBody) }
    var bodyPreview by remember(obj.id) { mutableStateOf(false) }
    var showCoverDialog by remember { mutableStateOf(false) }
    var showIconDialog by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }
    var showAddProperty by remember { mutableStateOf(false) }

    Scaffold(
        containerColor = Color.White,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.White),
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = strings.detailBack,
                            tint = CortixColors.InkPrimary,
                        )
                    }
                },
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = CortixColors.Background,
                            border = BorderStroke(1.dp, CortixColors.Border),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                ObjectIconView(icon = schema.icon, colorHex = schema.color, size = 13.dp)
                                Text(schema.name, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                        if (state.objectStack.size > 1) {
                            Text(
                                text = "${strings.detailBack} (${state.objectStack.size - 1})",
                                fontSize = 11.sp,
                                color = CortixColors.InkSubtle,
                            )
                        }
                    }
                },
                actions = {
                    IconButton(onClick = { showCoverDialog = true }) {
                        Icon(Icons.Outlined.Image, contentDescription = strings.detailCover, tint = CortixColors.InkMuted)
                    }
                    IconButton(onClick = { showDeleteConfirm = true }) {
                        Icon(Icons.Outlined.DeleteOutline, contentDescription = strings.detailDeleteObject, tint = CortixColors.Danger)
                    }
                },
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState()),
        ) {
            val coverBrush = coverBrushFor(obj.coverImage)
            if (coverBrush != null) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(84.dp)
                        .background(coverBrush),
                )
            }

            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                // Icon + Title
                Row(
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = CortixColors.Background,
                        border = BorderStroke(1.dp, CortixColors.Border),
                        modifier = Modifier
                            .size(46.dp)
                            .clickable { showIconDialog = true },
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            ObjectIconView(
                                icon = obj.icon ?: schema.icon,
                                colorHex = schema.color,
                                size = 22.dp,
                            )
                        }
                    }

                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        OutlinedTextField(
                            value = titleDraft,
                            onValueChange = { next ->
                                titleDraft = next
                                onUpdateDetails(obj.id, next, null, null, false, null)
                            },
                            placeholder = { Text(strings.commonUntitled) },
                            singleLine = false,
                            maxLines = 3,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Text(
                            text = strings.detailCreatedUpdated(
                                formatTimestamp(obj.createdAt),
                                formatTimestamp(obj.updatedAt),
                            ),
                            fontSize = 11.sp,
                            color = CortixColors.InkSubtle,
                        )
                    }
                }

                // Properties Panel
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Color.White,
                    border = BorderStroke(1.dp, CortixColors.Border),
                ) {
                    Column {
                        schema.properties.forEachIndexed { idx, prop ->
                            if (idx > 0) HorizontalDivider(color = CortixColors.BorderSubtle)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Row(
                                    modifier = Modifier.width(114.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(
                                        imageVector = propertyTypeIcon(prop.type),
                                        contentDescription = null,
                                        tint = CortixColors.InkSubtle,
                                        modifier = Modifier.size(14.dp),
                                    )
                                    Text(
                                        text = prop.name,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = CortixColors.InkMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }

                                Box(modifier = Modifier.weight(1f)) {
                                    PropertyFieldEditor(
                                        typeId = schema.id,
                                        property = prop,
                                        value = obj.properties[prop.id],
                                        typesById = typesById,
                                        summariesById = state.summariesById,
                                        onChange = { nextVal -> onUpdateProperty(obj.id, prop.id, nextVal) },
                                        onOpenObject = onOpenObject,
                                        onAddSelectOption = onAddSelectOption,
                                        onSearchCandidates = onSearchCandidates,
                                        onCreateAndLink = onCreateAndLink,
                                        sourceObjectId = obj.id,
                                    )
                                }
                            }
                        }

                        if (schema.properties.isNotEmpty()) {
                            HorizontalDivider(color = CortixColors.BorderSubtle)
                        }

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { showAddProperty = true }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(Icons.Outlined.Add, contentDescription = null, tint = CortixColors.InkMuted, modifier = Modifier.size(15.dp))
                            Text(
                                text = strings.detailAddProperty,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = CortixColors.InkMuted,
                            )
                        }
                    }
                }

                // Referenced By Backlinks
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = CortixColors.Background,
                    border = BorderStroke(1.dp, CortixColors.Border),
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(Icons.Outlined.Link, contentDescription = null, tint = CortixColors.InkMuted, modifier = Modifier.size(14.dp))
                            Text(
                                text = strings.backlinksHeading(state.activeBacklinks.size),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = CortixColors.InkMuted,
                            )
                        }

                        if (state.activeBacklinks.isEmpty()) {
                            Text(
                                text = strings.backlinksEmpty,
                                fontSize = 12.sp,
                                color = CortixColors.InkSubtle,
                            )
                        } else {
                            state.activeBacklinks.forEach { ref ->
                                val srcType = typesById[ref.sourceTypeId]
                                Surface(
                                    shape = RoundedCornerShape(8.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, CortixColors.Border),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { onOpenObject(ref.sourceObject.id) },
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            modifier = Modifier.weight(1f),
                                        ) {
                                            ObjectIconView(
                                                icon = ref.sourceObject.icon ?: srcType?.icon,
                                                colorHex = srcType?.color,
                                                size = 15.dp,
                                            )
                                            Column {
                                                Text(
                                                    text = ref.sourceObject.title.ifBlank { strings.commonUntitled },
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.Medium,
                                                    color = CortixColors.InkPrimary,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                                Text(
                                                    text = "${srcType?.name ?: ref.sourceTypeId} · ${strings.backlinksVia(ref.propertyName)}",
                                                    fontSize = 11.sp,
                                                    color = CortixColors.InkSubtle,
                                                )
                                            }
                                        }
                                        Icon(
                                            imageVector = Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                                            contentDescription = null,
                                            tint = CortixColors.InkSubtle,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                // Notes Write / Preview
                val context = LocalContext.current
                val detectedLinks = remember(bodyDraft) { extractUniqueNoteLinks(bodyDraft) }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = strings.detailNotes,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = CortixColors.InkMuted,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            FilterChip(
                                selected = !bodyPreview,
                                onClick = { bodyPreview = false },
                                label = { Text(strings.detailWrite, fontSize = 11.sp) },
                            )
                            FilterChip(
                                selected = bodyPreview,
                                onClick = { bodyPreview = true },
                                label = { Text(strings.detailPreview, fontSize = 11.sp) },
                            )
                        }
                    }

                    if (!bodyPreview) {
                        OutlinedTextField(
                            value = bodyDraft,
                            onValueChange = { next ->
                                bodyDraft = next
                                onUpdateDetails(obj.id, null, null, null, false, next)
                            },
                            placeholder = { Text(strings.detailNotesHint) },
                            minLines = 6,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        if (detectedLinks.isNotEmpty()) {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = CortixColors.Background,
                                border = BorderStroke(1.dp, CortixColors.Border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier.padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Text(
                                        text = strings.detailDetectedLinks(detectedLinks.size),
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = CortixColors.InkMuted,
                                    )
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        detectedLinks.forEach { link ->
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = Color.White,
                                                border = BorderStroke(1.dp, Color(0xFFBAE6FD)),
                                                modifier = Modifier.clickable {
                                                    runCatching {
                                                        context.startActivity(
                                                            Intent(Intent.ACTION_VIEW, Uri.parse(link.href)),
                                                        )
                                                    }
                                                },
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                ) {
                                                    Icon(
                                                        imageVector = Icons.Outlined.Public,
                                                        contentDescription = null,
                                                        tint = Color(0xFF0284C7),
                                                        modifier = Modifier.size(12.dp),
                                                    )
                                                    Text(
                                                        text = link.label,
                                                        fontSize = 12.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        color = Color(0xFF0284C7),
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    Icon(
                                                        imageVector = Icons.AutoMirrored.Outlined.OpenInNew,
                                                        contentDescription = null,
                                                        tint = Color(0xFF0284C7),
                                                        modifier = Modifier.size(12.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    } else {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = CortixColors.Background,
                            border = BorderStroke(1.dp, CortixColors.Border),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            if (bodyDraft.isBlank()) {
                                Text(
                                    text = strings.detailNothingWritten,
                                    color = CortixColors.InkSubtle,
                                    fontSize = 14.sp,
                                    lineHeight = 20.sp,
                                    modifier = Modifier.padding(14.dp),
                                )
                            } else {
                                val segments = remember(bodyDraft) { parseNoteLinks(bodyDraft) }
                                val linkStyles = TextLinkStyles(
                                    style = SpanStyle(
                                        color = Color(0xFF0284C7),
                                        textDecoration = TextDecoration.Underline,
                                    ),
                                )
                                val annotated = buildAnnotatedString {
                                    for (seg in segments) {
                                        when (seg) {
                                            is NoteTextSegment.Text -> append(seg.text)
                                            is NoteTextSegment.Link -> {
                                                withLink(LinkAnnotation.Url(seg.href, linkStyles)) {
                                                    append(seg.label)
                                                }
                                            }
                                        }
                                    }
                                }
                                Text(
                                    text = annotated,
                                    color = CortixColors.InkPrimary,
                                    fontSize = 14.sp,
                                    lineHeight = 20.sp,
                                    modifier = Modifier.padding(14.dp),
                                )
                            }
                        }
                    }
                }

                Spacer(Modifier.height(24.dp))
            }
        }
    }

    if (showCoverDialog) {
        AlertDialog(
            onDismissRequest = { showCoverDialog = false },
            containerColor = Color.White,
            title = { Text(strings.detailCover, fontWeight = FontWeight.SemiBold, fontSize = 16.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        COVER_PRESETS.forEach { (id, colors) ->
                            Box(
                                modifier = Modifier
                                    .size(48.dp, 32.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(Brush.linearGradient(colors))
                                    .clickable {
                                        onUpdateDetails(obj.id, null, null, id, false, null)
                                        showCoverDialog = false
                                    },
                            )
                        }
                    }
                    if (!obj.coverImage.isNullOrBlank()) {
                        TextButton(
                            onClick = {
                                onUpdateDetails(obj.id, null, null, null, true, null)
                                showCoverDialog = false
                            },
                        ) {
                            Text(strings.detailRemoveCover, color = CortixColors.Danger)
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showCoverDialog = false }) { Text(strings.commonClose) }
            },
        )
    }

    if (showIconDialog) {
        AlertDialog(
            onDismissRequest = { showIconDialog = false },
            containerColor = Color.White,
            title = { Text(strings.schemaIcon, fontWeight = FontWeight.SemiBold, fontSize = 16.sp) },
            text = {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    EMOJI_PRESETS.forEach { emoji ->
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = CortixColors.Background,
                            modifier = Modifier
                                .size(38.dp)
                                .clickable {
                                    onUpdateDetails(obj.id, null, emoji, null, false, null)
                                    showIconDialog = false
                                },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(emoji, fontSize = 18.sp)
                            }
                        }
                    }
                    KNOWN_ICON_NAMES.forEach { iconName ->
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = CortixColors.Background,
                            modifier = Modifier
                                .size(38.dp)
                                .clickable {
                                    onUpdateDetails(obj.id, null, iconName, null, false, null)
                                    showIconDialog = false
                                },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                ObjectIconView(icon = iconName, colorHex = schema.color, size = 18.dp)
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showIconDialog = false }) { Text(strings.commonClose) }
            },
        )
    }

    if (showDeleteConfirm) {
        ConfirmActionDialog(
            title = strings.detailDeleteConfirmTitle,
            description = strings.detailDeleteConfirmDesc,
            confirmLabel = strings.commonDelete,
            destructive = true,
            onConfirm = { onDeleteObject(obj.id) },
            onDismiss = { showDeleteConfirm = false },
        )
    }

    if (showAddProperty) {
        PropertyConfigDialog(
            initial = null,
            currentTypeId = schema.id,
            allTypes = state.objectTypes,
            onSave = { prop ->
                onAddProperty(schema.id, prop)
                showAddProperty = false
            },
            onDismiss = { showAddProperty = false },
        )
    }
}

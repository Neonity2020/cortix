package com.cortix.android.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ViewList
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.FilterList
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SwapVert
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cortix.android.domain.FilterConjunction
import com.cortix.android.domain.FilterOperator
import com.cortix.android.domain.FilterRule
import com.cortix.android.domain.ObjectTypeSchema
import com.cortix.android.domain.PropertyType
import com.cortix.android.domain.PropertyValue
import com.cortix.android.domain.SortDirection
import com.cortix.android.domain.SortRule
import com.cortix.android.domain.SpaceObject
import com.cortix.android.domain.ViewLayout
import com.cortix.android.domain.generateId
import com.cortix.android.i18n.CortixStrings
import com.cortix.android.i18n.LocalCortixStrings
import com.cortix.android.ui.CortixUiState
import com.cortix.android.ui.components.ConfirmActionDialog
import com.cortix.android.ui.components.ObjectIconView
import com.cortix.android.ui.components.PropertyValuePreview
import com.cortix.android.ui.theme.CortixColors
import com.cortix.android.ui.theme.coverBrushFor

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CollectionScreen(
    state: CortixUiState,
    onOpenDrawer: () -> Unit,
    onEditSchema: (ObjectTypeSchema) -> Unit,
    onCreateObject: () -> Unit,
    onOpenObject: (String) -> Unit,
    onSelectView: (String) -> Unit,
    onSetLayout: (ViewLayout) -> Unit,
    onCreateView: (String, ViewLayout) -> Unit,
    onDeleteView: (String) -> Unit,
    onSearchChange: (String) -> Unit,
    onUpdateFilters: (List<FilterRule>, FilterConjunction) -> Unit,
    onUpdateSorts: (List<SortRule>) -> Unit,
) {
    val strings = LocalCortixStrings.current
    val activeType = state.activeType
    val typesById = remember(state.objectTypes) { state.objectTypes.associateBy { it.id } }

    var showCreateView by remember { mutableStateOf(false) }
    var viewToDelete by remember { mutableStateOf<String?>(null) }
    var showFilterSheet by remember { mutableStateOf(false) }
    var showSortSheet by remember { mutableStateOf(false) }

    Scaffold(
        containerColor = CortixColors.Background,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = CortixColors.Surface),
                navigationIcon = {
                    IconButton(onClick = onOpenDrawer) {
                        Icon(Icons.Outlined.Menu, contentDescription = null, tint = CortixColors.InkPrimary)
                    }
                },
                title = {
                    if (activeType != null) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            ObjectIconView(
                                icon = activeType.icon,
                                colorHex = activeType.color,
                                size = 20.dp,
                            )
                            Text(
                                text = activeType.pluralName,
                                fontWeight = FontWeight.Bold,
                                fontSize = 18.sp,
                                color = CortixColors.InkPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = CortixColors.SurfaceMuted,
                            ) {
                                Text(
                                    text = "${state.objects.size}",
                                    fontSize = 11.sp,
                                    color = CortixColors.InkMuted,
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                )
                            }
                            if (state.settings.showQueryStats) {
                                Text(
                                    text = "${state.lastQueryMs} ms",
                                    fontSize = 11.sp,
                                    color = CortixColors.InkSubtle,
                                )
                            }
                        }
                    }
                },
                actions = {
                    if (activeType != null) {
                        IconButton(onClick = { onEditSchema(activeType) }) {
                            Icon(
                                imageVector = Icons.Outlined.Tune,
                                contentDescription = strings.collectionSchema,
                                tint = CortixColors.InkMuted,
                            )
                        }
                    }
                },
            )
        },
        floatingActionButton = {
            if (activeType != null) {
                FloatingActionButton(
                    onClick = onCreateObject,
                    containerColor = CortixColors.InkPrimary,
                    contentColor = Color.White,
                ) {
                    Icon(Icons.Outlined.Add, contentDescription = strings.collectionNewObject)
                }
            }
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            // View Tabs + Layout Switcher
            Surface(color = CortixColors.Surface) {
                Column {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        state.views.forEach { view ->
                            val selected = view.id == state.activeView?.id
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = if (selected) CortixColors.SurfaceMuted else Color.Transparent,
                                border = if (selected) BorderStroke(1.dp, CortixColors.Border) else null,
                                modifier = Modifier.clickable { onSelectView(view.id) },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Text(
                                        text = view.name,
                                        fontSize = 12.sp,
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                        color = if (selected) CortixColors.InkPrimary else CortixColors.InkMuted,
                                    )
                                    if (state.views.size > 1 && selected) {
                                        Icon(
                                            imageVector = Icons.Outlined.Close,
                                            contentDescription = strings.commonDelete,
                                            tint = CortixColors.InkSubtle,
                                            modifier = Modifier
                                                .size(13.dp)
                                                .clickable { viewToDelete = view.id },
                                        )
                                    }
                                }
                            }
                        }

                        TextButton(
                            onClick = { showCreateView = true },
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text(strings.collectionAddView, fontSize = 12.sp, color = CortixColors.InkMuted)
                        }
                    }

                    // Search + Filter + Sort + Layout Row
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedTextField(
                            value = state.searchQuery,
                            onValueChange = onSearchChange,
                            placeholder = {
                                Text(
                                    strings.collectionSearchHint,
                                    fontSize = 12.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                            leadingIcon = {
                                Icon(
                                    Icons.Outlined.Search,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                    tint = CortixColors.InkSubtle,
                                )
                            },
                            trailingIcon = {
                                if (state.searchQuery.isNotEmpty()) {
                                    IconButton(onClick = { onSearchChange("") }) {
                                        Icon(Icons.Outlined.Close, contentDescription = null, modifier = Modifier.size(15.dp))
                                    }
                                }
                            },
                            singleLine = true,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f),
                        )

                        FilterChip(
                            selected = state.filters.isNotEmpty(),
                            onClick = { showFilterSheet = true },
                            label = {
                                Text(
                                    if (state.filters.isEmpty()) strings.collectionFilter
                                    else "${strings.collectionFilter} (${state.filters.size})",
                                    fontSize = 11.sp,
                                )
                            },
                            leadingIcon = {
                                Icon(Icons.Outlined.FilterList, contentDescription = null, modifier = Modifier.size(15.dp))
                            },
                        )

                        FilterChip(
                            selected = state.sorts.isNotEmpty(),
                            onClick = { showSortSheet = true },
                            label = {
                                Text(
                                    if (state.sorts.isEmpty()) strings.collectionSort
                                    else "${strings.collectionSort} (${state.sorts.size})",
                                    fontSize = 11.sp,
                                )
                            },
                            leadingIcon = {
                                Icon(Icons.Outlined.SwapVert, contentDescription = null, modifier = Modifier.size(15.dp))
                            },
                        )
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 4.dp),
                        horizontalArrangement = Arrangement.End,
                    ) {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = CortixColors.SurfaceMuted,
                            border = BorderStroke(1.dp, CortixColors.Border),
                        ) {
                            Row(modifier = Modifier.padding(2.dp)) {
                                LayoutTogglePill(
                                    label = strings.collectionList,
                                    icon = Icons.AutoMirrored.Outlined.ViewList,
                                    selected = state.effectiveLayout == ViewLayout.LIST,
                                    onClick = { onSetLayout(ViewLayout.LIST) },
                                )
                                LayoutTogglePill(
                                    label = strings.collectionGallery,
                                    icon = Icons.Outlined.GridView,
                                    selected = state.effectiveLayout == ViewLayout.GALLERY,
                                    onClick = { onSetLayout(ViewLayout.GALLERY) },
                                )
                            }
                        }
                    }

                    HorizontalDivider(color = CortixColors.BorderSubtle)
                }
            }

            if (activeType == null) return@Column

            if (state.objects.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(24.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(
                            text = strings.collectionNoMatches,
                            color = CortixColors.InkMuted,
                            fontSize = 14.sp,
                        )
                        Button(
                            onClick = onCreateObject,
                            colors = ButtonDefaults.buttonColors(containerColor = CortixColors.InkPrimary),
                        ) {
                            Text("${strings.collectionNewObject} ${activeType.name}")
                        }
                    }
                }
            } else if (state.effectiveLayout == ViewLayout.LIST) {
                val previewProps = remember(activeType) {
                    activeType.properties.filter { it.isVisibleInCard }.ifEmpty { activeType.properties.take(3) }
                }
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(state.objects, key = { it.id }) { obj ->
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = CortixColors.Surface,
                            border = BorderStroke(1.dp, CortixColors.Border),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onOpenObject(obj.id) },
                        ) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    ObjectIconView(
                                        icon = obj.icon ?: activeType.icon,
                                        colorHex = activeType.color,
                                        size = 18.dp,
                                    )
                                    Text(
                                        text = obj.title.ifBlank { strings.commonUntitled },
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 15.sp,
                                        color = CortixColors.InkPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }

                                previewProps.forEach { prop ->
                                    val propVal = obj.properties[prop.id]
                                    if (propVal != null) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            Text(
                                                text = prop.name,
                                                fontSize = 11.sp,
                                                color = CortixColors.InkSubtle,
                                                modifier = Modifier.width(76.dp),
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            PropertyValuePreview(
                                                property = prop,
                                                value = propVal,
                                                typesById = typesById,
                                                summariesById = state.summariesById,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                val cardProps = remember(activeType) {
                    activeType.properties.filter { it.isVisibleInCard }
                }
                LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 164.dp),
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(state.objects, key = { it.id }) { obj ->
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = CortixColors.Surface,
                            border = BorderStroke(1.dp, CortixColors.Border),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onOpenObject(obj.id) },
                        ) {
                            Column {
                                val brush = coverBrushFor(obj.coverImage)
                                if (brush != null) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(48.dp)
                                            .background(brush),
                                    )
                                }
                                Column(
                                    modifier = Modifier.padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        ObjectIconView(
                                            icon = obj.icon ?: activeType.icon,
                                            colorHex = activeType.color,
                                            size = 16.dp,
                                        )
                                        Text(
                                            text = obj.title.ifBlank { strings.commonUntitled },
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 14.sp,
                                            color = CortixColors.InkPrimary,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    if (obj.plainBody.isNotBlank()) {
                                        Text(
                                            text = obj.plainBody,
                                            fontSize = 11.sp,
                                            color = CortixColors.InkMuted,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    } else if (cardProps.isEmpty()) {
                                        Text(
                                            text = strings.collectionNoNotes,
                                            fontSize = 11.sp,
                                            color = CortixColors.InkSubtle,
                                        )
                                    }
                                    cardProps.take(3).forEach { prop ->
                                        val propVal = obj.properties[prop.id]
                                        if (propVal != null) {
                                            PropertyValuePreview(
                                                property = prop,
                                                value = propVal,
                                                typesById = typesById,
                                                summariesById = state.summariesById,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showCreateView) {
        var name by remember { mutableStateOf("") }
        var layout by remember { mutableStateOf(ViewLayout.LIST) }
        AlertDialog(
            onDismissRequest = { showCreateView = false },
            containerColor = Color.White,
            title = { Text(strings.collectionCreateViewTitle, fontWeight = FontWeight.SemiBold, fontSize = 16.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        placeholder = { Text(strings.collectionViewNameHint) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = layout == ViewLayout.LIST,
                            onClick = { layout = ViewLayout.LIST },
                            label = { Text(strings.collectionList) },
                        )
                        FilterChip(
                            selected = layout == ViewLayout.GALLERY,
                            onClick = { layout = ViewLayout.GALLERY },
                            label = { Text(strings.collectionGallery) },
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        onCreateView(name.trim().ifEmpty { "View" }, layout)
                        showCreateView = false
                    },
                ) {
                    Text(strings.commonConfirm)
                }
            },
            dismissButton = {
                TextButton(onClick = { showCreateView = false }) { Text(strings.commonCancel) }
            },
        )
    }

    if (viewToDelete != null) {
        ConfirmActionDialog(
            title = strings.collectionDeleteViewTitle,
            description = strings.collectionDeleteViewTitle,
            confirmLabel = strings.commonDelete,
            destructive = true,
            onConfirm = { onDeleteView(viewToDelete!!) },
            onDismiss = { viewToDelete = null },
        )
    }

    if (showFilterSheet && activeType != null) {
        ModalBottomSheet(
            onDismissRequest = { showFilterSheet = false },
            containerColor = Color.White,
        ) {
            FilterSheetContent(
                schema = activeType,
                filters = state.filters,
                conjunction = state.filterConjunction,
                strings = strings,
                onChange = onUpdateFilters,
                onClose = { showFilterSheet = false },
            )
        }
    }

    if (showSortSheet && activeType != null) {
        ModalBottomSheet(
            onDismissRequest = { showSortSheet = false },
            containerColor = Color.White,
        ) {
            SortSheetContent(
                schema = activeType,
                sorts = state.sorts,
                strings = strings,
                onChange = onUpdateSorts,
                onClose = { showSortSheet = false },
            )
        }
    }
}

@Composable
private fun LayoutTogglePill(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = if (selected) Color.White else Color.Transparent,
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .clickable { onClick() },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) CortixColors.InkPrimary else CortixColors.InkMuted,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = label,
                fontSize = 11.sp,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                color = if (selected) CortixColors.InkPrimary else CortixColors.InkMuted,
            )
        }
    }
}

@Composable
private fun FilterSheetContent(
    schema: ObjectTypeSchema,
    filters: List<FilterRule>,
    conjunction: FilterConjunction,
    strings: CortixStrings,
    onChange: (List<FilterRule>, FilterConjunction) -> Unit,
    onClose: () -> Unit,
) {
    val fieldChoices = remember(schema, strings) {
        listOf(
            "title" to strings.commonTitle,
            "createdAt" to strings.commonCreatedAt,
            "updatedAt" to strings.commonUpdatedAt,
        ) + schema.properties.map { it.id to it.name }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(strings.filterHeading, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                FilterChip(
                    selected = conjunction == FilterConjunction.AND,
                    onClick = { onChange(filters, FilterConjunction.AND) },
                    label = { Text(strings.commonAnd, fontSize = 11.sp) },
                )
                FilterChip(
                    selected = conjunction == FilterConjunction.OR,
                    onClick = { onChange(filters, FilterConjunction.OR) },
                    label = { Text(strings.commonOr, fontSize = 11.sp) },
                )
                if (filters.isNotEmpty()) {
                    TextButton(onClick = { onChange(emptyList(), conjunction) }) {
                        Text(strings.commonClearAll, color = CortixColors.Danger, fontSize = 12.sp)
                    }
                }
            }
        }

        if (filters.isEmpty()) {
            Text(strings.filterEmpty, color = CortixColors.InkMuted, fontSize = 13.sp)
        }

        filters.forEach { rule ->
            val propSchema = schema.properties.find { it.id == rule.propertyId }
            val propType = when (rule.propertyId) {
                "title" -> PropertyType.TEXT
                "createdAt", "updatedAt" -> PropertyType.DATE
                else -> propSchema?.type
            }
            val operators = operatorsForType(propType)

            Surface(
                shape = RoundedCornerShape(10.dp),
                color = CortixColors.Background,
                border = BorderStroke(1.dp, CortixColors.Border),
            ) {
                Column(
                    modifier = Modifier.padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        var fieldMenuOpen by remember { mutableStateOf(false) }
                        Box(modifier = Modifier.weight(1f)) {
                            OutlinedButton(
                                onClick = { fieldMenuOpen = true },
                                modifier = Modifier.fillMaxWidth(),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                            ) {
                                val label = fieldChoices.find { it.first == rule.propertyId }?.second ?: rule.propertyId
                                Text(label, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            DropdownMenu(expanded = fieldMenuOpen, onDismissRequest = { fieldMenuOpen = false }) {
                                fieldChoices.forEach { (id, label) ->
                                    DropdownMenuItem(
                                        text = { Text(label) },
                                        onClick = {
                                            fieldMenuOpen = false
                                            val newType = when (id) {
                                                "title" -> PropertyType.TEXT
                                                "createdAt", "updatedAt" -> PropertyType.DATE
                                                else -> schema.properties.find { it.id == id }?.type
                                            }
                                            val nextOp = operatorsForType(newType).first()
                                            onChange(
                                                filters.map {
                                                    if (it.id == rule.id) it.copy(propertyId = id, operator = nextOp, value = null) else it
                                                },
                                                conjunction,
                                            )
                                        },
                                    )
                                }
                            }
                        }

                        var opMenuOpen by remember { mutableStateOf(false) }
                        Box(modifier = Modifier.weight(1f)) {
                            OutlinedButton(
                                onClick = { opMenuOpen = true },
                                modifier = Modifier.fillMaxWidth(),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                            ) {
                                Text(
                                    strings.operatorLabel(rule.operator, propType),
                                    fontSize = 12.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            DropdownMenu(expanded = opMenuOpen, onDismissRequest = { opMenuOpen = false }) {
                                operators.forEach { op ->
                                    DropdownMenuItem(
                                        text = { Text(strings.operatorLabel(op, propType)) },
                                        onClick = {
                                            opMenuOpen = false
                                            onChange(
                                                filters.map { if (it.id == rule.id) it.copy(operator = op) else it },
                                                conjunction,
                                            )
                                        },
                                    )
                                }
                            }
                        }

                        IconButton(
                            onClick = { onChange(filters.filter { it.id != rule.id }, conjunction) },
                            modifier = Modifier.size(30.dp),
                        ) {
                            Icon(Icons.Outlined.DeleteOutline, contentDescription = null, tint = CortixColors.Danger, modifier = Modifier.size(16.dp))
                        }
                    }

                    if (rule.operator != FilterOperator.IS_EMPTY && rule.operator != FilterOperator.IS_NOT_EMPTY) {
                        when (propType) {
                            PropertyType.CHECKBOX -> {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    FilterChip(
                                        selected = rule.value == "true",
                                        onClick = {
                                            onChange(filters.map { if (it.id == rule.id) it.copy(value = "true") else it }, conjunction)
                                        },
                                        label = { Text(strings.filterChecked) },
                                    )
                                    FilterChip(
                                        selected = rule.value == "false",
                                        onClick = {
                                            onChange(filters.map { if (it.id == rule.id) it.copy(value = "false") else it }, conjunction)
                                        },
                                        label = { Text(strings.filterUnchecked) },
                                    )
                                }
                            }
                            PropertyType.SELECT, PropertyType.MULTI_SELECT -> {
                                val options = propSchema?.config?.options.orEmpty()
                                var optMenu by remember { mutableStateOf(false) }
                                Box {
                                    OutlinedButton(onClick = { optMenu = true }) {
                                        val selectedOpt = options.find { it.id == rule.value }
                                        Text(selectedOpt?.label ?: strings.cellsSelectPrompt, fontSize = 12.sp)
                                    }
                                    DropdownMenu(expanded = optMenu, onDismissRequest = { optMenu = false }) {
                                        options.forEach { opt ->
                                            DropdownMenuItem(
                                                text = { Text(opt.label) },
                                                onClick = {
                                                    optMenu = false
                                                    onChange(filters.map { if (it.id == rule.id) it.copy(value = opt.id) else it }, conjunction)
                                                },
                                            )
                                        }
                                    }
                                }
                            }
                            else -> {
                                OutlinedTextField(
                                    value = rule.value.orEmpty(),
                                    onValueChange = { next ->
                                        onChange(filters.map { if (it.id == rule.id) it.copy(value = next) else it }, conjunction)
                                    },
                                    placeholder = { Text(strings.filterValueHint) },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            OutlinedButton(
                onClick = {
                    val defaultProp = schema.properties.firstOrNull()?.id ?: "title"
                    val defaultType = schema.properties.firstOrNull()?.type ?: PropertyType.TEXT
                    val nextRule = FilterRule(
                        id = generateId("flt"),
                        propertyId = defaultProp,
                        operator = operatorsForType(defaultType).first(),
                    )
                    onChange(filters + nextRule, conjunction)
                },
            ) {
                Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text(strings.filterAdd)
            }
            Button(onClick = onClose) { Text(strings.commonClose) }
        }
    }
}

@Composable
private fun SortSheetContent(
    schema: ObjectTypeSchema,
    sorts: List<SortRule>,
    strings: CortixStrings,
    onChange: (List<SortRule>) -> Unit,
    onClose: () -> Unit,
) {
    val fieldChoices = remember(schema, strings) {
        listOf(
            "title" to strings.commonTitle,
            "createdAt" to strings.commonCreatedAt,
            "updatedAt" to strings.commonUpdatedAt,
        ) + schema.properties.map { it.id to it.name }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(strings.sortHeading, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            if (sorts.isNotEmpty()) {
                TextButton(onClick = { onChange(emptyList()) }) {
                    Text(strings.commonClearAll, color = CortixColors.Danger, fontSize = 12.sp)
                }
            }
        }

        if (sorts.isEmpty()) {
            Text(strings.sortEmpty, color = CortixColors.InkMuted, fontSize = 13.sp)
        }

        sorts.forEachIndexed { idx, rule ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                var fieldMenu by remember { mutableStateOf(false) }
                Box(modifier = Modifier.weight(1f)) {
                    OutlinedButton(
                        onClick = { fieldMenu = true },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        val label = fieldChoices.find { it.first == rule.propertyId }?.second ?: rule.propertyId
                        Text(label, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    DropdownMenu(expanded = fieldMenu, onDismissRequest = { fieldMenu = false }) {
                        fieldChoices.forEach { (id, label) ->
                            DropdownMenuItem(
                                text = { Text(label) },
                                onClick = {
                                    fieldMenu = false
                                    onChange(sorts.mapIndexed { i, r -> if (i == idx) r.copy(propertyId = id) else r })
                                },
                            )
                        }
                    }
                }

                FilterChip(
                    selected = rule.direction == SortDirection.ASC,
                    onClick = {
                        val nextDir = if (rule.direction == SortDirection.ASC) SortDirection.DESC else SortDirection.ASC
                        onChange(sorts.mapIndexed { i, r -> if (i == idx) r.copy(direction = nextDir) else r })
                    },
                    label = {
                        Text(if (rule.direction == SortDirection.ASC) strings.commonAsc else strings.commonDesc, fontSize = 12.sp)
                    },
                )

                IconButton(
                    onClick = { onChange(sorts.filterIndexed { i, _ -> i != idx }) },
                ) {
                    Icon(Icons.Outlined.DeleteOutline, contentDescription = null, tint = CortixColors.Danger)
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            OutlinedButton(
                onClick = {
                    val nextId = schema.properties.firstOrNull()?.id ?: "title"
                    onChange(sorts + SortRule(propertyId = nextId, direction = SortDirection.DESC))
                },
            ) {
                Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text(strings.sortAdd)
            }
            Button(onClick = onClose) { Text(strings.commonClose) }
        }
    }
}

private fun operatorsForType(type: PropertyType?): List<FilterOperator> = when (type) {
    PropertyType.NUMBER -> listOf(
        FilterOperator.EQ,
        FilterOperator.NEQ,
        FilterOperator.GT,
        FilterOperator.GTE,
        FilterOperator.LT,
        FilterOperator.LTE,
        FilterOperator.IS_EMPTY,
        FilterOperator.IS_NOT_EMPTY,
    )
    PropertyType.DATE -> listOf(
        FilterOperator.EQ,
        FilterOperator.GT,
        FilterOperator.GTE,
        FilterOperator.LT,
        FilterOperator.LTE,
        FilterOperator.IS_EMPTY,
        FilterOperator.IS_NOT_EMPTY,
    )
    PropertyType.CHECKBOX -> listOf(FilterOperator.EQ, FilterOperator.NEQ)
    PropertyType.SELECT -> listOf(FilterOperator.EQ, FilterOperator.NEQ, FilterOperator.IS_EMPTY, FilterOperator.IS_NOT_EMPTY)
    PropertyType.MULTI_SELECT, PropertyType.RELATION -> listOf(
        FilterOperator.CONTAINS,
        FilterOperator.NOT_CONTAINS,
        FilterOperator.IS_EMPTY,
        FilterOperator.IS_NOT_EMPTY,
    )
    else -> listOf(
        FilterOperator.CONTAINS,
        FilterOperator.NOT_CONTAINS,
        FilterOperator.EQ,
        FilterOperator.NEQ,
        FilterOperator.IS_EMPTY,
        FilterOperator.IS_NOT_EMPTY,
    )
}

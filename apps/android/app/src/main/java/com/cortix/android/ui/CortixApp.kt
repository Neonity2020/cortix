package com.cortix.android.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Storage
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.NavigationDrawerItemDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cortix.android.domain.ObjectTypeSchema
import com.cortix.android.i18n.LocalCortixStrings
import com.cortix.android.i18n.stringsFor
import com.cortix.android.ui.components.ObjectIconView
import com.cortix.android.ui.screens.CollectionScreen
import com.cortix.android.ui.screens.ObjectDetailScreen
import com.cortix.android.ui.screens.ObjectTypeEditorDialog
import com.cortix.android.ui.screens.SettingsScreen
import com.cortix.android.ui.theme.CortixColors
import kotlinx.coroutines.launch

@Composable
fun CortixApp(viewModel: CortixViewModel) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val strings = remember(state.settings.locale) { stringsFor(state.settings.locale) }
    val drawerState = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()

    var editingTypeSchema by remember { mutableStateOf<ObjectTypeSchema?>(null) }
    var creatingNewType by remember { mutableStateOf(false) }

    CompositionLocalProvider(LocalCortixStrings provides strings) {
        if (!state.initialized) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(CortixColors.Background),
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator(color = CortixColors.InkPrimary)
            }
            return@CompositionLocalProvider
        }

        BackHandler(enabled = drawerState.isOpen || state.settingsOpen || state.objectStack.isNotEmpty()) {
            when {
                drawerState.isOpen -> scope.launch { drawerState.close() }
                state.settingsOpen -> viewModel.closeSettings()
                state.objectStack.isNotEmpty() -> viewModel.popObject()
            }
        }

        ModalNavigationDrawer(
            drawerState = drawerState,
            gesturesEnabled = state.objectStack.isEmpty() && !state.settingsOpen,
            drawerContent = {
                ModalDrawerSheet(
                    drawerContainerColor = CortixColors.Background,
                    modifier = Modifier.width(292.dp),
                ) {
                    Column(modifier = Modifier.fillMaxHeight()) {
                        // Brand header
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 18.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = CortixColors.InkPrimary,
                                modifier = Modifier.size(34.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    ObjectIconView(icon = "Hexagon", colorHex = "#F59E0B", size = 18.dp)
                                }
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = state.settings.spaceName,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    color = CortixColors.InkPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = state.settings.spaceSubtitle.ifBlank { strings.sidebarDefaultSubtitle },
                                    fontSize = 11.sp,
                                    color = CortixColors.InkMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }

                        HorizontalDivider(color = CortixColors.Border)

                        // Object Types Header
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 16.dp, end = 8.dp, top = 12.dp, bottom = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = strings.sidebarObjectTypes,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = CortixColors.InkSubtle,
                            )
                            IconButton(
                                onClick = { creatingNewType = true },
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(Icons.Outlined.Add, contentDescription = strings.sidebarNewObjectType, tint = CortixColors.InkMuted, modifier = Modifier.size(16.dp))
                            }
                        }

                        LazyColumn(
                            modifier = Modifier
                                .weight(1f)
                                .padding(horizontal = 8.dp),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            items(state.objectTypes, key = { it.id }) { t ->
                                val selected = t.id == state.activeTypeId && !state.settingsOpen && state.objectStack.isEmpty()
                                val count = state.typeCounts[t.id] ?: 0
                                NavigationDrawerItem(
                                    selected = selected,
                                    onClick = {
                                        viewModel.selectType(t.id)
                                        scope.launch { drawerState.close() }
                                    },
                                    colors = NavigationDrawerItemDefaults.colors(
                                        selectedContainerColor = Color.White,
                                        unselectedContainerColor = Color.Transparent,
                                    ),
                                    icon = { ObjectIconView(icon = t.icon, colorHex = t.color, size = 18.dp) },
                                    label = {
                                        Text(
                                            text = t.pluralName,
                                            fontSize = 13.sp,
                                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    },
                                    badge = {
                                        Text(
                                            text = "$count",
                                            fontSize = 11.sp,
                                            color = CortixColors.InkSubtle,
                                        )
                                    },
                                )
                            }

                            item {
                                Spacer(Modifier.size(6.dp))
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = Color.Transparent,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 4.dp)
                                        .clickable { creatingNewType = true },
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Icon(Icons.Outlined.Add, contentDescription = null, tint = CortixColors.InkMuted, modifier = Modifier.size(16.dp))
                                        Text(strings.sidebarNewObjectType, fontSize = 13.sp, color = CortixColors.InkMuted)
                                    }
                                }
                            }
                        }

                        HorizontalDivider(color = CortixColors.Border)

                        // Bottom SQLite Engine + Settings
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 6.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(Icons.Outlined.Storage, contentDescription = null, tint = Color(0xFF16A34A), modifier = Modifier.size(14.dp))
                                    Text(strings.sidebarEngineLocal, fontSize = 11.sp, color = CortixColors.InkMuted)
                                }
                                if (state.settings.showQueryStats) {
                                    Text("${state.lastQueryMs} ms", fontSize = 11.sp, color = CortixColors.InkSubtle)
                                }
                            }

                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = if (state.settingsOpen) Color.White else Color.Transparent,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        viewModel.openSettings()
                                        scope.launch { drawerState.close() }
                                    },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(Icons.Outlined.Settings, contentDescription = null, tint = CortixColors.InkMuted, modifier = Modifier.size(17.dp))
                                    Text(strings.sidebarSettings, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = CortixColors.InkPrimary)
                                }
                            }
                        }
                    }
                }
            },
        ) {
            when {
                state.settingsOpen -> {
                    SettingsScreen(
                        state = state,
                        onClose = viewModel::closeSettings,
                        onSetLocale = viewModel::setLocale,
                        onSetSpaceName = viewModel::setSpaceName,
                        onSetSpaceSubtitle = viewModel::setSpaceSubtitle,
                        onSetShowLatency = viewModel::setShowQueryStats,
                        onResetSettings = viewModel::resetSettings,
                        onNewObjectType = { creatingNewType = true },
                        onEditObjectType = { editingTypeSchema = it },
                        onExportJson = viewModel::exportWorkspaceJson,
                        onShowBanner = viewModel::showBanner,
                        onSeedBenchmark = viewModel::seedBenchmark,
                        onResetWorkspace = viewModel::resetWorkspace,
                    )
                }
                state.activeDetailObject != null -> {
                    ObjectDetailScreen(
                        state = state,
                        onBack = viewModel::popObject,
                        onOpenObject = viewModel::openObject,
                        onUpdateDetails = viewModel::updateObjectDetails,
                        onUpdateProperty = viewModel::updateObjectProperty,
                        onDeleteObject = viewModel::deleteObject,
                        onAddProperty = viewModel::addPropertyToType,
                        onAddSelectOption = viewModel::addInlineSelectOption,
                        onSearchCandidates = viewModel::searchCandidates,
                        onCreateAndLink = viewModel::createAndLinkTarget,
                    )
                }
                else -> {
                    CollectionScreen(
                        state = state,
                        onOpenDrawer = { scope.launch { drawerState.open() } },
                        onEditSchema = { editingTypeSchema = it },
                        onCreateObject = {
                            val typeName = state.activeType?.name.orEmpty()
                            val defaultTitle = if (typeName.isBlank()) strings.commonUntitled else "${strings.commonUntitled} $typeName"
                            viewModel.createNewObject(defaultTitle)
                        },
                        onOpenObject = viewModel::openObject,
                        onSelectView = viewModel::selectView,
                        onSetLayout = viewModel::setLayout,
                        onCreateView = viewModel::createView,
                        onDeleteView = viewModel::deleteView,
                        onSearchChange = viewModel::updateSearch,
                        onUpdateFilters = viewModel::updateFilters,
                        onUpdateSorts = viewModel::updateSorts,
                    )
                }
            }
        }

        if (creatingNewType || editingTypeSchema != null) {
            ObjectTypeEditorDialog(
                initial = editingTypeSchema,
                allTypes = state.objectTypes,
                onSaveNew = { name, plural, icon, color, desc, props ->
                    viewModel.createObjectType(name, plural, icon, color, desc, props)
                },
                onUpdateExisting = viewModel::updateObjectType,
                onDeleteType = viewModel::deleteObjectType,
                onDismiss = {
                    creatingNewType = false
                    editingTypeSchema = null
                },
            )
        }
    }
}

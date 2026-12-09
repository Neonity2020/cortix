package com.cortix.android.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.RestartAlt
import androidx.compose.material.icons.outlined.Storage
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cortix.android.data.AppLocale
import com.cortix.android.domain.ObjectTypeSchema
import com.cortix.android.i18n.LocalCortixStrings
import com.cortix.android.ui.CortixUiState
import com.cortix.android.ui.components.ConfirmActionDialog
import com.cortix.android.ui.components.ObjectIconView
import com.cortix.android.ui.theme.CortixColors
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    state: CortixUiState,
    onClose: () -> Unit,
    onSetLocale: (AppLocale) -> Unit,
    onSetSpaceName: (String) -> Unit,
    onSetSpaceSubtitle: (String) -> Unit,
    onSetShowLatency: (Boolean) -> Unit,
    onResetSettings: () -> Unit,
    onNewObjectType: () -> Unit,
    onEditObjectType: (ObjectTypeSchema) -> Unit,
    onExportJson: suspend () -> String,
    onShowBanner: (String) -> Unit,
    onSeedBenchmark: (String, (Int) -> String) -> Unit,
    onResetWorkspace: () -> Unit,
) {
    val strings = LocalCortixStrings.current
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    var selectedTab by remember { mutableIntStateOf(0) }
    var confirmReset by remember { mutableStateOf(false) }

    val tabs = listOf(
        strings.settingsTabGeneral to Icons.Outlined.Tune,
        strings.settingsTabTypes to Icons.Outlined.Layers,
        strings.settingsTabData to Icons.Outlined.Storage,
        strings.settingsTabAbout to Icons.Outlined.Info,
    )

    Scaffold(
        containerColor = CortixColors.Background,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.White),
                navigationIcon = {
                    IconButton(onClick = onClose) {
                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = strings.commonClose)
                    }
                },
                title = {
                    Text(
                        strings.settingsTitle,
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp,
                        color = CortixColors.InkPrimary,
                    )
                },
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            ScrollableTabRow(
                selectedTabIndex = selectedTab,
                containerColor = Color.White,
                edgePadding = 12.dp,
            ) {
                tabs.forEachIndexed { idx, (label, icon) ->
                    Tab(
                        selected = selectedTab == idx,
                        onClick = { selectedTab = idx },
                        text = {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Icon(icon, contentDescription = null, modifier = Modifier.size(15.dp))
                                Text(label, fontSize = 13.sp)
                            }
                        },
                    )
                }
            }

            if (!state.statusBanner.isNullOrBlank()) {
                Surface(
                    color = Color(0xFFF0FDF4),
                    border = BorderStroke(1.dp, Color(0xFFBBF7D0)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text(
                        text = state.statusBanner,
                        color = Color(0xFF15803D),
                        fontSize = 12.sp,
                        modifier = Modifier.padding(10.dp),
                    )
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                when (selectedTab) {
                    0 -> {
                        // Language Selector
                        SettingsCard {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(Icons.Outlined.Language, contentDescription = null, modifier = Modifier.size(18.dp))
                                Text(strings.settingsLanguageTitle, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            }
                            Text(strings.settingsLanguageDesc, fontSize = 12.sp, color = CortixColors.InkMuted)
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                LanguageRow(
                                    label = strings.settingsEnglish,
                                    selected = state.settings.locale == AppLocale.EN,
                                    onClick = { onSetLocale(AppLocale.EN) },
                                )
                                LanguageRow(
                                    label = strings.settingsChinese,
                                    selected = state.settings.locale == AppLocale.ZH,
                                    onClick = { onSetLocale(AppLocale.ZH) },
                                )
                            }
                        }

                        // Space Identity
                        SettingsCard {
                            OutlinedTextField(
                                value = state.settings.spaceName,
                                onValueChange = onSetSpaceName,
                                label = { Text(strings.settingsSpaceName) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = state.settings.spaceSubtitle,
                                onValueChange = onSetSpaceSubtitle,
                                label = { Text(strings.settingsSpaceSubtitle) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }

                        // Latency Toggle + Restore
                        SettingsCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(strings.settingsShowLatency, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                    Text(strings.settingsShowLatencyDesc, fontSize = 12.sp, color = CortixColors.InkMuted)
                                }
                                Switch(
                                    checked = state.settings.showQueryStats,
                                    onCheckedChange = onSetShowLatency,
                                )
                            }
                            HorizontalDivider(color = CortixColors.BorderSubtle)
                            TextButton(onClick = onResetSettings) {
                                Text(strings.settingsRestoreDefaults, color = CortixColors.InkMuted)
                            }
                        }
                    }

                    1 -> {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "${strings.settingsTabTypes} (${state.objectTypes.size})",
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 15.sp,
                            )
                            OutlinedButton(onClick = onNewObjectType) {
                                Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(strings.collectionNewObject)
                            }
                        }

                        state.objectTypes.forEach { t ->
                            SettingsCard {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { onEditObjectType(t) },
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        ObjectIconView(icon = t.icon, colorHex = t.color, size = 20.dp)
                                        Column {
                                            Text(t.pluralName, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                            Text(
                                                "${t.properties.size} props · ${state.typeCounts[t.id] ?: 0} objects",
                                                fontSize = 12.sp,
                                                color = CortixColors.InkMuted,
                                            )
                                        }
                                    }
                                    Text(strings.commonConfigure, fontSize = 12.sp, color = CortixColors.Accent)
                                }
                            }
                        }
                    }

                    2 -> {
                        val totalObjects = state.typeCounts.values.sum()
                        SettingsCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(strings.settingsTotalObjects, color = CortixColors.InkMuted, fontSize = 13.sp)
                                Text("$totalObjects", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(strings.settingsLastQuery, color = CortixColors.InkMuted, fontSize = 13.sp)
                                Text("${state.lastQueryMs} ms", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            }
                        }

                        SettingsCard {
                            Text(strings.settingsExportTitle, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text(strings.settingsExportDesc, fontSize = 12.sp, color = CortixColors.InkMuted)
                            Button(
                                onClick = {
                                    scope.launch {
                                        val json = onExportJson()
                                        clipboard.setText(AnnotatedString(json))
                                        onShowBanner(strings.settingsExportSuccess(state.objectTypes.size, totalObjects))
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = CortixColors.InkPrimary),
                            ) {
                                Icon(Icons.Outlined.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(strings.settingsExportBtn)
                            }
                        }

                        var seedTypeId by remember(state.objectTypes) {
                            mutableStateOf(state.activeTypeId.ifEmpty { state.objectTypes.firstOrNull()?.id.orEmpty() })
                        }
                        var seedMenu by remember { mutableStateOf(false) }

                        SettingsCard {
                            Text(strings.settingsSeedTitle, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text(strings.settingsSeedDesc, fontSize = 12.sp, color = CortixColors.InkMuted)
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box {
                                    val selected = state.objectTypes.find { it.id == seedTypeId }
                                    OutlinedButton(onClick = { seedMenu = true }) {
                                        Text(selected?.pluralName ?: seedTypeId, fontSize = 12.sp)
                                    }
                                    DropdownMenu(expanded = seedMenu, onDismissRequest = { seedMenu = false }) {
                                        state.objectTypes.forEach { t ->
                                            DropdownMenuItem(
                                                text = { Text(t.pluralName) },
                                                onClick = {
                                                    seedTypeId = t.id
                                                    seedMenu = false
                                                },
                                            )
                                        }
                                    }
                                }
                                OutlinedButton(
                                    onClick = {
                                        if (seedTypeId.isNotEmpty()) {
                                            onSeedBenchmark(seedTypeId, strings.settingsSeedSuccess)
                                        }
                                    },
                                ) {
                                    Text(strings.settingsSeedBtn, fontSize = 12.sp)
                                }
                            }
                        }

                        SettingsCard(borderColor = Color(0xFFFECACA)) {
                            Text(strings.settingsResetTitle, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = CortixColors.Danger)
                            Text(strings.settingsResetDesc, fontSize = 12.sp, color = CortixColors.InkMuted)
                            Button(
                                onClick = { confirmReset = true },
                                colors = ButtonDefaults.buttonColors(containerColor = CortixColors.Danger),
                            ) {
                                Icon(Icons.Outlined.RestartAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(strings.settingsResetBtn)
                            }
                        }
                    }

                    3 -> {
                        SettingsCard {
                            Text(strings.settingsAboutTagline, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Text(strings.settingsAboutLocalOnly, fontSize = 13.sp, color = CortixColors.InkMuted)
                        }
                    }
                }
            }
        }
    }

    if (confirmReset) {
        ConfirmActionDialog(
            title = strings.settingsResetTitle,
            description = strings.settingsResetConfirmDesc,
            confirmLabel = strings.settingsResetBtn,
            destructive = true,
            onConfirm = onResetWorkspace,
            onDismiss = { confirmReset = false },
        )
    }
}

@Composable
private fun LanguageRow(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (selected) CortixColors.Background else Color.White,
        border = BorderStroke(1.dp, if (selected) CortixColors.InkPrimary else CortixColors.Border),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            RadioButton(selected = selected, onClick = onClick)
            Text(
                text = label,
                fontSize = 14.sp,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                color = CortixColors.InkPrimary,
            )
        }
    }
}

@Composable
private fun SettingsCard(
    borderColor: Color = CortixColors.Border,
    content: @Composable () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color.White,
        border = BorderStroke(1.dp, borderColor),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            content()
        }
    }
}

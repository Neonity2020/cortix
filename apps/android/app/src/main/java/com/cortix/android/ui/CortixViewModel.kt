package com.cortix.android.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.cortix.android.data.AppLocale
import com.cortix.android.data.AppSettings
import com.cortix.android.data.CortixRepository
import com.cortix.android.data.SettingsRepository
import com.cortix.android.domain.BacklinkReference
import com.cortix.android.domain.CollectionView
import com.cortix.android.domain.FilterConjunction
import com.cortix.android.domain.FilterOperator
import com.cortix.android.domain.FilterRule
import com.cortix.android.domain.ObjectSummary
import com.cortix.android.domain.ObjectTypeSchema
import com.cortix.android.domain.PropertySchema
import com.cortix.android.domain.PropertyType
import com.cortix.android.domain.PropertyValue
import com.cortix.android.domain.SelectOptionColor
import com.cortix.android.domain.SortDirection
import com.cortix.android.domain.SortRule
import com.cortix.android.domain.SpaceObject
import com.cortix.android.domain.ViewLayout
import com.cortix.android.domain.generateId
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CortixUiState(
    val initialized: Boolean = false,
    val loadingCollection: Boolean = false,
    val objectTypes: List<ObjectTypeSchema> = emptyList(),
    val typeCounts: Map<String, Int> = emptyMap(),
    val summariesById: Map<String, ObjectSummary> = emptyMap(),
    val activeTypeId: String = "",
    val views: List<CollectionView> = emptyList(),
    val activeViewId: String = "",
    val layoutOverride: ViewLayout? = null,
    val searchQuery: String = "",
    val filters: List<FilterRule> = emptyList(),
    val filterConjunction: FilterConjunction = FilterConjunction.AND,
    val sorts: List<SortRule> = emptyList(),
    val objects: List<SpaceObject> = emptyList(),
    val lastQueryMs: Double = 0.0,
    val objectStack: List<String> = emptyList(),
    val activeDetailObject: SpaceObject? = null,
    val activeBacklinks: List<BacklinkReference> = emptyList(),
    val settingsOpen: Boolean = false,
    val settings: AppSettings = AppSettings(),
    val statusBanner: String? = null,
) {
    val activeType: ObjectTypeSchema?
        get() = objectTypes.find { it.id == activeTypeId } ?: objectTypes.firstOrNull()

    val activeView: CollectionView?
        get() = views.find { it.id == activeViewId } ?: views.firstOrNull()

    val effectiveLayout: ViewLayout
        get() = layoutOverride ?: activeView?.layout ?: ViewLayout.LIST

    val activeObjectId: String?
        get() = objectStack.lastOrNull()
}

class CortixViewModel(
    private val repository: CortixRepository,
    private val settingsRepository: SettingsRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(CortixUiState(settings = settingsRepository.settings.value))
    val state: StateFlow<CortixUiState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            settingsRepository.settings.collect { nextSettings ->
                _state.update { it.copy(settings = nextSettings) }
            }
        }
        viewModelScope.launch {
            bootstrap()
        }
    }

    private suspend fun bootstrap() {
        repository.ensureSeeded()
        val types = repository.getAllObjectTypes()
        val counts = repository.getTypeCounts()
        val summaries = repository.getAllSummaries().associateBy { it.id }
        val defaultTypeId = types.find { it.id == "type_book" }?.id
            ?: types.firstOrNull()?.id.orEmpty()

        _state.update {
            it.copy(
                initialized = true,
                objectTypes = types,
                typeCounts = counts,
                summariesById = summaries,
                activeTypeId = defaultTypeId,
            )
        }
        if (defaultTypeId.isNotEmpty()) {
            loadTypeWorkspace(defaultTypeId)
        }
    }

    fun selectType(typeId: String) {
        if (typeId == _state.value.activeTypeId && _state.value.objectStack.isEmpty() && !_state.value.settingsOpen) {
            return
        }
        viewModelScope.launch {
            _state.update {
                it.copy(
                    activeTypeId = typeId,
                    objectStack = emptyList(),
                    activeDetailObject = null,
                    activeBacklinks = emptyList(),
                    settingsOpen = false,
                    searchQuery = "",
                    layoutOverride = null,
                )
            }
            loadTypeWorkspace(typeId)
        }
    }

    private suspend fun loadTypeWorkspace(typeId: String) {
        val views = repository.getViewsForType(typeId)
        val firstView = views.firstOrNull()
        _state.update {
            it.copy(
                views = views,
                activeViewId = firstView?.id.orEmpty(),
                filters = firstView?.filters.orEmpty(),
                filterConjunction = firstView?.filterConjunction ?: FilterConjunction.AND,
                sorts = firstView?.sorts.orEmpty(),
            )
        }
        refreshCollectionQuery()
    }

    fun selectView(viewId: String) {
        val view = _state.value.views.find { it.id == viewId } ?: return
        viewModelScope.launch {
            _state.update {
                it.copy(
                    activeViewId = view.id,
                    layoutOverride = null,
                    filters = view.filters,
                    filterConjunction = view.filterConjunction,
                    sorts = view.sorts,
                )
            }
            refreshCollectionQuery()
        }
    }

    fun setLayout(layout: ViewLayout) {
        val currentView = _state.value.activeView
        _state.update { it.copy(layoutOverride = layout) }
        if (currentView != null && currentView.layout != layout) {
            viewModelScope.launch {
                val saved = repository.updateView(currentView.copy(layout = layout))
                _state.update { st ->
                    st.copy(views = st.views.map { if (it.id == saved.id) saved else it })
                }
            }
        }
    }

    fun createView(name: String, layout: ViewLayout) {
        val typeId = _state.value.activeTypeId
        if (typeId.isEmpty()) return
        viewModelScope.launch {
            val created = repository.createView(typeId, name, layout)
            _state.update { st ->
                st.copy(
                    views = st.views + created,
                    activeViewId = created.id,
                    layoutOverride = null,
                    filters = emptyList(),
                    sorts = emptyList(),
                )
            }
            refreshCollectionQuery()
        }
    }

    fun deleteView(viewId: String) {
        val currentViews = _state.value.views
        if (currentViews.size <= 1) return
        viewModelScope.launch {
            repository.deleteView(viewId)
            val remaining = currentViews.filter { it.id != viewId }
            val nextActive = if (_state.value.activeViewId == viewId) remaining.first() else _state.value.activeView ?: remaining.first()
            _state.update {
                it.copy(
                    views = remaining,
                    activeViewId = nextActive.id,
                    filters = nextActive.filters,
                    filterConjunction = nextActive.filterConjunction,
                    sorts = nextActive.sorts,
                    layoutOverride = null,
                )
            }
            refreshCollectionQuery()
        }
    }

    fun updateSearch(query: String) {
        _state.update { it.copy(searchQuery = query) }
        viewModelScope.launch { refreshCollectionQuery() }
    }

    fun updateFilters(filters: List<FilterRule>, conjunction: FilterConjunction) {
        _state.update { it.copy(filters = filters, filterConjunction = conjunction) }
        val activeView = _state.value.activeView
        viewModelScope.launch {
            if (activeView != null) {
                val updated = repository.updateView(
                    activeView.copy(filters = filters, filterConjunction = conjunction),
                )
                _state.update { st ->
                    st.copy(views = st.views.map { if (it.id == updated.id) updated else it })
                }
            }
            refreshCollectionQuery()
        }
    }

    fun updateSorts(sorts: List<SortRule>) {
        _state.update { it.copy(sorts = sorts) }
        val activeView = _state.value.activeView
        viewModelScope.launch {
            if (activeView != null) {
                val updated = repository.updateView(activeView.copy(sorts = sorts))
                _state.update { st ->
                    st.copy(views = st.views.map { if (it.id == updated.id) updated else it })
                }
            }
            refreshCollectionQuery()
        }
    }

    private suspend fun refreshCollectionQuery() {
        val st = _state.value
        val typeId = st.activeTypeId
        if (typeId.isEmpty()) return
        _state.update { it.copy(loadingCollection = true) }
        val res = repository.queryObjects(
            typeId = typeId,
            search = st.searchQuery,
            filters = st.filters,
            conjunction = st.filterConjunction,
            sorts = st.sorts,
        )
        _state.update {
            it.copy(
                loadingCollection = false,
                objects = res.items,
                lastQueryMs = res.durationMs,
            )
        }
    }

    private suspend fun refreshGlobalMetadata() {
        val types = repository.getAllObjectTypes()
        val counts = repository.getTypeCounts()
        val summaries = repository.getAllSummaries().associateBy { it.id }
        _state.update {
            it.copy(
                objectTypes = types,
                typeCounts = counts,
                summariesById = summaries,
            )
        }
    }

    fun createNewObject(defaultTitle: String) {
        val type = _state.value.activeType ?: return
        viewModelScope.launch {
            val created = repository.createObject(
                typeId = type.id,
                title = defaultTitle,
                icon = type.icon,
            )
            refreshGlobalMetadata()
            refreshCollectionQuery()
            openObject(created.id)
        }
    }

    fun openObject(objectId: String) {
        viewModelScope.launch {
            val loaded = repository.getObjectById(objectId) ?: return@launch
            val backlinks = repository.getBacklinks(objectId)
            _state.update { st ->
                val nextStack = if (st.objectStack.lastOrNull() == objectId) {
                    st.objectStack
                } else {
                    st.objectStack + objectId
                }
                st.copy(
                    objectStack = nextStack,
                    activeDetailObject = loaded,
                    activeBacklinks = backlinks,
                    settingsOpen = false,
                )
            }
        }
    }

    fun popObject() {
        val currentStack = _state.value.objectStack
        if (currentStack.size <= 1) {
            closeObjectDetail()
            return
        }
        val nextStack = currentStack.dropLast(1)
        val prevId = nextStack.last()
        viewModelScope.launch {
            val loaded = repository.getObjectById(prevId)
            val backlinks = repository.getBacklinks(prevId)
            _state.update {
                it.copy(
                    objectStack = nextStack,
                    activeDetailObject = loaded,
                    activeBacklinks = backlinks,
                )
            }
        }
    }

    fun closeObjectDetail() {
        _state.update {
            it.copy(
                objectStack = emptyList(),
                activeDetailObject = null,
                activeBacklinks = emptyList(),
            )
        }
        viewModelScope.launch {
            refreshCollectionQuery()
        }
    }

    fun updateObjectDetails(
        objectId: String,
        title: String? = null,
        icon: String? = null,
        coverImage: String? = null,
        clearCover: Boolean = false,
        plainBody: String? = null,
    ) {
        viewModelScope.launch {
            val current = repository.getObjectById(objectId) ?: return@launch
            val next = current.copy(
                title = title ?: current.title,
                icon = icon ?: current.icon,
                coverImage = if (clearCover) null else (coverImage ?: current.coverImage),
                plainBody = plainBody ?: current.plainBody,
            )
            val saved = repository.updateObject(next)
            if (_state.value.activeObjectId == saved.id) {
                val backlinks = repository.getBacklinks(saved.id)
                _state.update {
                    it.copy(
                        activeDetailObject = saved,
                        activeBacklinks = backlinks,
                    )
                }
            }
            refreshGlobalMetadata()
            refreshCollectionQuery()
        }
    }

    fun updateObjectProperty(
        objectId: String,
        propertyId: String,
        value: PropertyValue?,
    ) {
        viewModelScope.launch {
            val saved = repository.updateObjectProperty(objectId, propertyId, value)
            if (_state.value.activeObjectId == saved.id) {
                val backlinks = repository.getBacklinks(saved.id)
                _state.update {
                    it.copy(
                        activeDetailObject = saved,
                        activeBacklinks = backlinks,
                    )
                }
            }
            refreshGlobalMetadata()
            refreshCollectionQuery()
        }
    }

    fun deleteObject(objectId: String) {
        viewModelScope.launch {
            repository.deleteObject(objectId)
            refreshGlobalMetadata()
            refreshCollectionQuery()
            if (_state.value.activeObjectId == objectId) {
                popObject()
            }
        }
    }

    suspend fun searchCandidates(targetTypeId: String, query: String): List<ObjectSummary> {
        return repository.searchByType(targetTypeId, query, 40)
    }

    suspend fun createAndLinkTarget(
        sourceObjectId: String,
        propertyId: String,
        targetTypeId: String,
        title: String,
        currentSelected: List<String>,
        allowMultiple: Boolean,
    ) {
        val created = repository.createObject(typeId = targetTypeId, title = title.trim())
        val nextIds = if (allowMultiple) (currentSelected + created.id).distinct() else listOf(created.id)
        val saved = repository.updateObjectProperty(
            sourceObjectId,
            propertyId,
            PropertyValue.StringListValue(nextIds),
        )
        if (_state.value.activeObjectId == saved.id) {
            val backlinks = repository.getBacklinks(saved.id)
            _state.update {
                it.copy(
                    activeDetailObject = saved,
                    activeBacklinks = backlinks,
                )
            }
        }
        refreshGlobalMetadata()
        refreshCollectionQuery()
    }

    suspend fun addInlineSelectOption(
        typeId: String,
        propertyId: String,
        label: String,
    ): String {
        val (_, newOption) = repository.addSelectOption(typeId, propertyId, label)
        refreshGlobalMetadata()
        return newOption.id
    }

    fun createObjectType(
        name: String,
        pluralName: String,
        icon: String,
        color: String,
        description: String?,
        properties: List<PropertySchema>,
    ) {
        viewModelScope.launch {
            val created = repository.createObjectType(
                name = name,
                pluralName = pluralName,
                icon = icon,
                color = color,
                description = description,
                properties = properties,
            )
            refreshGlobalMetadata()
            selectType(created.id)
        }
    }

    fun updateObjectType(schema: ObjectTypeSchema) {
        viewModelScope.launch {
            repository.updateObjectType(schema)
            refreshGlobalMetadata()
            if (_state.value.activeObjectId != null) {
                val reloaded = repository.getObjectById(_state.value.activeObjectId!!)
                val backlinks = reloaded?.let { repository.getBacklinks(it.id) }.orEmpty()
                _state.update {
                    it.copy(
                        activeDetailObject = reloaded,
                        activeBacklinks = backlinks,
                    )
                }
            }
            refreshCollectionQuery()
        }
    }

    fun addPropertyToType(typeId: String, prop: PropertySchema) {
        viewModelScope.launch {
            repository.addProperty(typeId, prop)
            refreshGlobalMetadata()
            refreshCollectionQuery()
        }
    }

    fun deleteObjectType(typeId: String) {
        viewModelScope.launch {
            repository.deleteObjectType(typeId)
            refreshGlobalMetadata()
            val fallbackId = _state.value.objectTypes.firstOrNull()?.id.orEmpty()
            if (_state.value.activeTypeId == typeId && fallbackId.isNotEmpty()) {
                selectType(fallbackId)
            }
        }
    }

    fun openSettings() {
        _state.update { it.copy(settingsOpen = true, statusBanner = null) }
    }

    fun closeSettings() {
        _state.update { it.copy(settingsOpen = false, statusBanner = null) }
    }

    fun setLocale(locale: AppLocale) = settingsRepository.setLocale(locale)

    fun setSpaceName(name: String) = settingsRepository.setSpaceName(name)

    fun setSpaceSubtitle(subtitle: String) = settingsRepository.setSpaceSubtitle(subtitle)

    fun setShowQueryStats(show: Boolean) = settingsRepository.setShowQueryStats(show)

    fun resetSettings() = settingsRepository.resetSettings()

    fun clearStatusBanner() {
        _state.update { it.copy(statusBanner = null) }
    }

    suspend fun exportWorkspaceJson(): String {
        return repository.exportWorkspaceJson()
    }

    fun showBanner(message: String) {
        _state.update { it.copy(statusBanner = message) }
    }

    fun seedBenchmark(typeId: String, messageBuilder: (Int) -> String) {
        viewModelScope.launch {
            val count = repository.seedBenchmarkObjects(typeId, 1000)
            refreshGlobalMetadata()
            if (_state.value.activeTypeId == typeId) {
                refreshCollectionQuery()
            }
            _state.update { it.copy(statusBanner = messageBuilder(count)) }
        }
    }

    fun resetWorkspace() {
        viewModelScope.launch {
            repository.resetDemoWorkspace()
            val types = repository.getAllObjectTypes()
            val counts = repository.getTypeCounts()
            val summaries = repository.getAllSummaries().associateBy { it.id }
            val nextType = types.find { it.id == "type_book" }?.id
                ?: types.firstOrNull()?.id.orEmpty()
            _state.update {
                it.copy(
                    objectTypes = types,
                    typeCounts = counts,
                    summariesById = summaries,
                    activeTypeId = nextType,
                    objectStack = emptyList(),
                    activeDetailObject = null,
                    activeBacklinks = emptyList(),
                )
            }
            if (nextType.isNotEmpty()) {
                loadTypeWorkspace(nextType)
            }
        }
    }

    fun quickFilterRuleFor(propertyId: String, op: FilterOperator, value: String? = null): FilterRule =
        FilterRule(
            id = generateId("flt"),
            propertyId = propertyId,
            operator = op,
            value = value,
        )

    fun quickSortRuleFor(propertyId: String, direction: SortDirection = SortDirection.ASC): SortRule =
        SortRule(propertyId = propertyId, direction = direction)

    fun defaultPropertyTypeIcon(type: PropertyType): String = type.wireName
}

class CortixViewModelFactory(
    private val repository: CortixRepository,
    private val settingsRepository: SettingsRepository,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        return CortixViewModel(repository, settingsRepository) as T
    }
}

package com.cortix.android.data

import android.content.ContentValues
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import com.cortix.android.domain.BacklinkReference
import com.cortix.android.domain.CollectionView
import com.cortix.android.domain.CortixJson
import com.cortix.android.domain.FilterConjunction
import com.cortix.android.domain.FilterRule
import com.cortix.android.domain.ObjectSummary
import com.cortix.android.domain.ObjectTypeSchema
import com.cortix.android.domain.PropertySchema
import com.cortix.android.domain.PropertyType
import com.cortix.android.domain.PropertyValue
import com.cortix.android.domain.QueryEvaluator
import com.cortix.android.domain.QueryResult
import com.cortix.android.domain.SelectOption
import com.cortix.android.domain.SelectOptionColor
import com.cortix.android.domain.SortRule
import com.cortix.android.domain.SpaceObject
import com.cortix.android.domain.ValidationResult
import com.cortix.android.domain.ViewConfigJson
import com.cortix.android.domain.ViewLayout
import com.cortix.android.domain.coercePropertyValue
import com.cortix.android.domain.generateId
import com.cortix.android.domain.propertiesMapFromJson
import com.cortix.android.domain.propertiesMapToJson
import com.cortix.android.domain.validatePropertyValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlin.math.roundToInt

@Serializable
data class RelationExportRow(
    val sourceObjectId: String,
    val propertyId: String,
    val targetObjectId: String,
)

@Serializable
data class ObjectExportRow(
    val id: String,
    val spaceId: String,
    val typeId: String,
    val title: String,
    val icon: String? = null,
    val coverImage: String? = null,
    val properties: JsonObject,
    val plainBody: String,
    val isArchived: Boolean,
    val createdAt: Long,
    val updatedAt: Long,
)

@Serializable
data class ViewExportRow(
    val id: String,
    val typeId: String,
    val name: String,
    val layout: ViewLayout,
    val filters: List<FilterRule>,
    val filterConjunction: FilterConjunction,
    val sorts: List<SortRule>,
)

@Serializable
data class WorkspaceExportSnapshot(
    val version: Int = 1,
    val exportedAt: Long,
    val objectTypes: List<ObjectTypeSchema>,
    val objects: List<ObjectExportRow>,
    val relations: List<RelationExportRow>,
    val views: List<ViewExportRow>,
)

class CortixRepository(
    private val dbHelper: CortixDatabaseHelper,
) {
    private val prettyJson = Json(CortixJson) { prettyPrint = true }

    suspend fun ensureSeeded() = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        val count = db.rawQuery("SELECT COUNT(*) FROM object_types", null).use { cursor ->
            if (cursor.moveToFirst()) cursor.getLong(0) else 0L
        }
        if (count == 0L) {
            seedInsideTransaction(db)
        }
    }

    suspend fun resetDemoWorkspace() = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        db.beginTransaction()
        try {
            dbHelper.resetTables(db)
            insertSeedData(db)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private fun seedInsideTransaction(db: SQLiteDatabase) {
        db.beginTransaction()
        try {
            insertSeedData(db)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private fun insertSeedData(db: SQLiteDatabase) {
        val bundle = CortixSeedData.create()
        bundle.types.forEach { insertTypeRow(db, it) }
        val typeMap = bundle.types.associateBy { it.id }
        bundle.objects.forEach { obj ->
            insertObjectRow(db, obj)
        }
        bundle.objects.forEach { obj ->
            typeMap[obj.typeId]?.let { schema ->
                syncRelationsForObject(db, obj, schema)
            }
        }
        bundle.views.forEach { insertViewRow(db, it) }
    }

    suspend fun getAllObjectTypes(): List<ObjectTypeSchema> = withContext(Dispatchers.IO) {
        getAllObjectTypesSync(dbHelper.readableDatabase)
    }

    private fun getAllObjectTypesSync(db: SQLiteDatabase): List<ObjectTypeSchema> {
        return db.rawQuery("SELECT * FROM object_types ORDER BY created_at ASC", null).use { c ->
            buildList {
                while (c.moveToNext()) add(mapTypeRow(c))
            }
        }
    }

    suspend fun getObjectTypeById(typeId: String): ObjectTypeSchema? = withContext(Dispatchers.IO) {
        getObjectTypeByIdSync(dbHelper.readableDatabase, typeId)
    }

    private fun getObjectTypeByIdSync(db: SQLiteDatabase, typeId: String): ObjectTypeSchema? {
        return db.rawQuery("SELECT * FROM object_types WHERE id = ?", arrayOf(typeId)).use { c ->
            if (c.moveToFirst()) mapTypeRow(c) else null
        }
    }

    suspend fun getTypeCounts(): Map<String, Int> = withContext(Dispatchers.IO) {
        val db = dbHelper.readableDatabase
        db.rawQuery(
            "SELECT type_id, COUNT(*) AS cnt FROM space_objects WHERE is_archived = 0 GROUP BY type_id",
            null,
        ).use { c ->
            buildMap {
                while (c.moveToNext()) {
                    put(c.getString(0), c.getInt(1))
                }
            }
        }
    }

    suspend fun getAllSummaries(): List<ObjectSummary> = withContext(Dispatchers.IO) {
        val db = dbHelper.readableDatabase
        db.rawQuery(
            "SELECT id, type_id, title, icon FROM space_objects WHERE is_archived = 0 ORDER BY updated_at DESC",
            null,
        ).use { c ->
            buildList {
                while (c.moveToNext()) {
                    add(
                        ObjectSummary(
                            id = c.getString(0),
                            typeId = c.getString(1),
                            title = c.getString(2),
                            icon = c.getString(3),
                        ),
                    )
                }
            }
        }
    }

    suspend fun createObjectType(
        name: String,
        pluralName: String,
        icon: String,
        color: String,
        description: String? = null,
        properties: List<PropertySchema> = emptyList(),
        spaceId: String = CortixSeedData.DEFAULT_SPACE_ID,
    ): ObjectTypeSchema = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val cleanName = name.trim().ifEmpty { "Untitled Type" }
        val schema = ObjectTypeSchema(
            id = generateId("type"),
            spaceId = spaceId,
            name = cleanName,
            pluralName = pluralName.trim().ifEmpty { "${cleanName}s" },
            icon = icon.ifBlank { "Hexagon" },
            color = color.ifBlank { "#D97706" },
            description = description?.trim()?.takeIf { it.isNotEmpty() },
            properties = properties,
            isSystem = false,
            createdAt = now,
            updatedAt = now,
        )

        val db = dbHelper.writableDatabase
        db.beginTransaction()
        try {
            insertTypeRow(db, schema)
            insertViewRow(
                db,
                CollectionView(
                    id = generateId("view"),
                    typeId = schema.id,
                    name = "All",
                    layout = ViewLayout.LIST,
                ),
            )
            insertViewRow(
                db,
                CollectionView(
                    id = generateId("view"),
                    typeId = schema.id,
                    name = "Cards",
                    layout = ViewLayout.GALLERY,
                ),
            )
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        schema
    }

    suspend fun updateObjectType(updated: ObjectTypeSchema): ObjectTypeSchema = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        val existing = getObjectTypeByIdSync(db, updated.id)
            ?: throw IllegalArgumentException("ObjectType not found: ${updated.id}")
        val nextSchema = updated.copy(updatedAt = System.currentTimeMillis())

        db.beginTransaction()
        try {
            updateTypeRow(db, nextSchema)

            val oldById = existing.properties.associateBy { it.id }
            val newById = nextSchema.properties.associateBy { it.id }

            val changedOrRemoved = oldById.keys.any { oldId ->
                val newProp = newById[oldId] ?: return@any true
                val oldProp = oldById.getValue(oldId)
                oldProp.type != newProp.type ||
                    oldProp.config.targetTypeId != newProp.config.targetTypeId ||
                    oldProp.config.allowMultiple != newProp.config.allowMultiple
            }

            if (changedOrRemoved) {
                val objs = getObjectsByTypeSync(db, nextSchema.id, includeArchived = true)
                for (obj in objs) {
                    val coerced = buildMap<String, PropertyValue> {
                        for (prop in nextSchema.properties) {
                            val raw = obj.properties[prop.id] ?: continue
                            val oldProp = oldById[prop.id]
                            val nextVal = if (oldProp == null) {
                                raw
                            } else {
                                coercePropertyValue(raw, oldProp, prop)
                            }
                            if (nextVal != null) put(prop.id, nextVal)
                        }
                    }
                    val updatedObj = obj.copy(properties = coerced)
                    val cv = ContentValues().apply {
                        put("properties_json", propertiesMapToJson(coerced))
                    }
                    db.update("space_objects", cv, "id = ?", arrayOf(obj.id))
                    syncRelationsForObject(db, updatedObj, nextSchema)
                }
            }

            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        nextSchema
    }

    suspend fun deleteObjectType(typeId: String) = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        db.delete("object_types", "id = ?", arrayOf(typeId))
    }

    suspend fun addProperty(typeId: String, prop: PropertySchema): ObjectTypeSchema {
        val current = getObjectTypeById(typeId)
            ?: throw IllegalArgumentException("ObjectType not found: $typeId")
        val next = current.copy(properties = current.properties + prop)
        return updateObjectType(next)
    }

    suspend fun addSelectOption(
        typeId: String,
        propertyId: String,
        label: String,
        color: SelectOptionColor? = null,
    ): Pair<ObjectTypeSchema, SelectOption> {
        val current = getObjectTypeById(typeId)
            ?: throw IllegalArgumentException("ObjectType not found: $typeId")
        val prop = current.properties.find { it.id == propertyId }
            ?: throw IllegalArgumentException("Property not found: $propertyId")

        val palette = SelectOptionColor.entries
        val nextColor = color ?: palette[prop.config.options.size % palette.size]
        val newOption = SelectOption(
            id = generateId("opt"),
            label = label.trim(),
            color = nextColor,
        )
        val nextProps = current.properties.map { p ->
            if (p.id != propertyId) p
            else p.copy(config = p.config.copy(options = p.config.options + newOption))
        }
        val saved = updateObjectType(current.copy(properties = nextProps))
        return saved to newOption
    }

    suspend fun queryObjects(
        typeId: String,
        search: String = "",
        filters: List<FilterRule> = emptyList(),
        conjunction: FilterConjunction = FilterConjunction.AND,
        sorts: List<SortRule> = emptyList(),
    ): QueryResult<SpaceObject> = withContext(Dispatchers.IO) {
        val db = dbHelper.readableDatabase
        val startNs = System.nanoTime()
        val schema = getObjectTypeByIdSync(db, typeId)
            ?: return@withContext QueryResult(emptyList(), 0.0)
        val allOfType = getObjectsByTypeSync(db, typeId, includeArchived = false)
        val result = QueryEvaluator.filterAndSort(
            objects = allOfType,
            schema = schema,
            search = search,
            filters = filters,
            conjunction = conjunction,
            sorts = sorts,
        )
        val durationMs = ((System.nanoTime() - startNs) / 1_000_000.0 * 10.0).roundToInt() / 10.0
        QueryResult(items = result, durationMs = durationMs)
    }

    suspend fun getObjectById(objectId: String): SpaceObject? = withContext(Dispatchers.IO) {
        getObjectByIdSync(dbHelper.readableDatabase, objectId)
    }

    private fun getObjectByIdSync(db: SQLiteDatabase, objectId: String): SpaceObject? {
        return db.rawQuery("SELECT * FROM space_objects WHERE id = ?", arrayOf(objectId)).use { c ->
            if (c.moveToFirst()) mapObjectRow(c) else null
        }
    }

    suspend fun searchByType(
        typeId: String,
        query: String = "",
        limit: Int = 50,
    ): List<ObjectSummary> = withContext(Dispatchers.IO) {
        val db = dbHelper.readableDatabase
        val trimmed = query.trim()
        val cursor = if (trimmed.isEmpty()) {
            db.rawQuery(
                "SELECT id, type_id, title, icon FROM space_objects WHERE type_id = ? AND is_archived = 0 ORDER BY updated_at DESC LIMIT ?",
                arrayOf(typeId, limit.toString()),
            )
        } else {
            db.rawQuery(
                "SELECT id, type_id, title, icon FROM space_objects WHERE type_id = ? AND is_archived = 0 AND LOWER(title) LIKE ? ORDER BY updated_at DESC LIMIT ?",
                arrayOf(typeId, "%${trimmed.lowercase()}%", limit.toString()),
            )
        }
        cursor.use { c ->
            buildList {
                while (c.moveToNext()) {
                    add(
                        ObjectSummary(
                            id = c.getString(0),
                            typeId = c.getString(1),
                            title = c.getString(2),
                            icon = c.getString(3),
                        ),
                    )
                }
            }
        }
    }

    suspend fun createObject(
        typeId: String,
        title: String,
        icon: String? = null,
        coverImage: String? = null,
        properties: Map<String, PropertyValue> = emptyMap(),
        plainBody: String = "",
    ): SpaceObject = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        val schema = getObjectTypeByIdSync(db, typeId)
            ?: throw IllegalArgumentException("ObjectType not found: $typeId")
        val now = System.currentTimeMillis()
        val obj = SpaceObject(
            id = generateId("obj"),
            spaceId = schema.spaceId,
            typeId = typeId,
            title = title,
            icon = icon ?: schema.icon,
            coverImage = coverImage,
            properties = sanitizeProperties(properties, schema),
            plainBody = plainBody,
            isArchived = false,
            createdAt = now,
            updatedAt = now,
        )

        db.beginTransaction()
        try {
            insertObjectRow(db, obj)
            syncRelationsForObject(db, obj, schema)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        obj
    }

    suspend fun updateObject(obj: SpaceObject): SpaceObject = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        val schema = getObjectTypeByIdSync(db, obj.typeId)
            ?: throw IllegalArgumentException("ObjectType not found: ${obj.typeId}")
        val sanitized = obj.copy(
            properties = sanitizeProperties(obj.properties, schema),
            updatedAt = System.currentTimeMillis(),
        )
        db.beginTransaction()
        try {
            updateObjectRow(db, sanitized)
            syncRelationsForObject(db, sanitized, schema)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        sanitized
    }

    suspend fun updateObjectProperty(
        objectId: String,
        propertyId: String,
        rawValue: PropertyValue?,
    ): SpaceObject = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        val current = getObjectByIdSync(db, objectId)
            ?: throw IllegalArgumentException("Object not found: $objectId")
        val schema = getObjectTypeByIdSync(db, current.typeId)
            ?: throw IllegalArgumentException("ObjectType not found: ${current.typeId}")
        val propSchema = schema.properties.find { it.id == propertyId }
            ?: throw IllegalArgumentException("Property not found: $propertyId")

        val validated = when (val res = validatePropertyValue(rawValue, propSchema)) {
            is ValidationResult.Valid -> res.value
            is ValidationResult.Invalid -> throw IllegalArgumentException(res.error)
        }

        val nextProps = current.properties.toMutableMap()
        if (validated == null) {
            nextProps.remove(propertyId)
        } else {
            nextProps[propertyId] = validated
        }

        val updated = current.copy(
            properties = nextProps,
            updatedAt = System.currentTimeMillis(),
        )

        db.beginTransaction()
        try {
            val cv = ContentValues().apply {
                put("properties_json", propertiesMapToJson(nextProps))
                put("updated_at", updated.updatedAt)
            }
            db.update("space_objects", cv, "id = ?", arrayOf(objectId))
            syncRelationsForObject(db, updated, schema)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        updated
    }

    suspend fun deleteObject(objectId: String) = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        db.beginTransaction()
        try {
            // Also prune references pointing to this object from other objects' properties_json
            val referencingSources = db.rawQuery(
                "SELECT DISTINCT source_object_id, property_id FROM object_relations WHERE target_object_id = ?",
                arrayOf(objectId),
            ).use { c ->
                buildList {
                    while (c.moveToNext()) add(c.getString(0) to c.getString(1))
                }
            }
            for ((sourceId, propId) in referencingSources) {
                val srcObj = getObjectByIdSync(db, sourceId) ?: continue
                val currentList = (srcObj.properties[propId] as? PropertyValue.StringListValue)?.values ?: continue
                val nextList = currentList.filter { it != objectId }
                val nextProps = srcObj.properties.toMutableMap()
                if (nextList.isEmpty()) nextProps.remove(propId)
                else nextProps[propId] = PropertyValue.StringListValue(nextList)
                val cv = ContentValues().apply {
                    put("properties_json", propertiesMapToJson(nextProps))
                }
                db.update("space_objects", cv, "id = ?", arrayOf(sourceId))
            }
            db.delete("space_objects", "id = ?", arrayOf(objectId))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    suspend fun getBacklinks(targetObjectId: String): List<BacklinkReference> = withContext(Dispatchers.IO) {
        val db = dbHelper.readableDatabase
        val typesById = getAllObjectTypesSync(db).associateBy { it.id }
        val sql = """
            SELECT r.property_id, s.*
            FROM object_relations r
            JOIN space_objects s ON s.id = r.source_object_id
            WHERE r.target_object_id = ? AND s.is_archived = 0
            ORDER BY s.updated_at DESC
        """.trimIndent()
        db.rawQuery(sql, arrayOf(targetObjectId)).use { c ->
            buildList {
                while (c.moveToNext()) {
                    val propId = c.getString(0)
                    val srcObj = mapObjectRow(c, colOffset = 1)
                    val propName = typesById[srcObj.typeId]
                        ?.properties
                        ?.find { it.id == propId }
                        ?.name ?: propId
                    add(
                        BacklinkReference(
                            sourceObject = srcObj,
                            sourceTypeId = srcObj.typeId,
                            propertyId = propId,
                            propertyName = propName,
                        ),
                    )
                }
            }
        }
    }

    suspend fun getViewsForType(typeId: String): List<CollectionView> = withContext(Dispatchers.IO) {
        val db = dbHelper.readableDatabase
        db.rawQuery("SELECT * FROM collection_views WHERE type_id = ?", arrayOf(typeId)).use { c ->
            buildList {
                while (c.moveToNext()) add(mapViewRow(c))
            }
        }
    }

    suspend fun createView(
        typeId: String,
        name: String,
        layout: ViewLayout,
    ): CollectionView = withContext(Dispatchers.IO) {
        val view = CollectionView(
            id = generateId("view"),
            typeId = typeId,
            name = name.trim().ifEmpty { "View" },
            layout = layout,
        )
        insertViewRow(dbHelper.writableDatabase, view)
        view
    }

    suspend fun updateView(view: CollectionView): CollectionView = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        val cfg = ViewConfigJson(
            filters = view.filters,
            filterConjunction = view.filterConjunction,
            sorts = view.sorts,
        )
        val cv = ContentValues().apply {
            put("name", view.name)
            put("layout", view.layout.wireName)
            put("config_json", CortixJson.encodeToString(ViewConfigJson.serializer(), cfg))
        }
        db.update("collection_views", cv, "id = ?", arrayOf(view.id))
        view
    }

    suspend fun deleteView(viewId: String) = withContext(Dispatchers.IO) {
        dbHelper.writableDatabase.delete("collection_views", "id = ?", arrayOf(viewId))
    }

    suspend fun seedBenchmarkObjects(typeId: String, count: Int = 1000): Int = withContext(Dispatchers.IO) {
        val db = dbHelper.writableDatabase
        val schema = getObjectTypeByIdSync(db, typeId)
            ?: throw IllegalArgumentException("ObjectType not found: $typeId")
        val now = System.currentTimeMillis()

        db.beginTransaction()
        try {
            for (i in 1..count) {
                val props = buildMap<String, PropertyValue> {
                    for (prop in schema.properties) {
                        when (prop.type) {
                            PropertyType.TEXT -> put(prop.id, PropertyValue.TextValue("Sample ${prop.name} #$i"))
                            PropertyType.URL -> put(prop.id, PropertyValue.TextValue("https://cortix.local/items/$i"))
                            PropertyType.NUMBER -> {
                                val rating = ((i % 50) / 10.0)
                                put(prop.id, PropertyValue.NumberValue(rating))
                            }
                            PropertyType.DATE -> {
                                val day = ((i % 28) + 1).toString().padStart(2, '0')
                                put(prop.id, PropertyValue.TextValue("2025-03-$day"))
                            }
                            PropertyType.CHECKBOX -> put(prop.id, PropertyValue.BoolValue(i % 2 == 0))
                            PropertyType.SELECT -> {
                                val opts = prop.config.options
                                if (opts.isNotEmpty()) {
                                    put(prop.id, PropertyValue.TextValue(opts[i % opts.size].id))
                                }
                            }
                            PropertyType.MULTI_SELECT -> {
                                val opts = prop.config.options
                                if (opts.isNotEmpty()) {
                                    put(prop.id, PropertyValue.StringListValue(listOf(opts[i % opts.size].id)))
                                }
                            }
                            PropertyType.RELATION -> Unit
                        }
                    }
                }
                val obj = SpaceObject(
                    id = generateId("obj"),
                    spaceId = schema.spaceId,
                    typeId = schema.id,
                    title = "${schema.name} Benchmark #$i",
                    icon = schema.icon,
                    properties = props,
                    plainBody = "Benchmark object #$i for local SQLite query speed verification.",
                    createdAt = now + i,
                    updatedAt = now + i,
                )
                insertObjectRow(db, obj)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        count
    }

    suspend fun exportWorkspaceJson(): String = withContext(Dispatchers.IO) {
        val db = dbHelper.readableDatabase
        val types = getAllObjectTypesSync(db)
        val objects = db.rawQuery("SELECT * FROM space_objects ORDER BY created_at ASC", null).use { c ->
            buildList {
                while (c.moveToNext()) {
                    val obj = mapObjectRow(c)
                    val jsonObj = JsonObject(obj.properties.mapValues { (_, v) ->
                        when (v) {
                            is PropertyValue.TextValue -> kotlinx.serialization.json.JsonPrimitive(v.value)
                            is PropertyValue.NumberValue -> kotlinx.serialization.json.JsonPrimitive(v.value)
                            is PropertyValue.BoolValue -> kotlinx.serialization.json.JsonPrimitive(v.value)
                            is PropertyValue.StringListValue -> kotlinx.serialization.json.JsonArray(
                                v.values.map { kotlinx.serialization.json.JsonPrimitive(it) },
                            )
                        }
                    })
                    add(
                        ObjectExportRow(
                            id = obj.id,
                            spaceId = obj.spaceId,
                            typeId = obj.typeId,
                            title = obj.title,
                            icon = obj.icon,
                            coverImage = obj.coverImage,
                            properties = jsonObj,
                            plainBody = obj.plainBody,
                            isArchived = obj.isArchived,
                            createdAt = obj.createdAt,
                            updatedAt = obj.updatedAt,
                        ),
                    )
                }
            }
        }
        val relations = db.rawQuery(
            "SELECT source_object_id, property_id, target_object_id FROM object_relations",
            null,
        ).use { c ->
            buildList {
                while (c.moveToNext()) {
                    add(RelationExportRow(c.getString(0), c.getString(1), c.getString(2)))
                }
            }
        }
        val views = db.rawQuery("SELECT * FROM collection_views", null).use { c ->
            buildList {
                while (c.moveToNext()) {
                    val v = mapViewRow(c)
                    add(
                        ViewExportRow(
                            id = v.id,
                            typeId = v.typeId,
                            name = v.name,
                            layout = v.layout,
                            filters = v.filters,
                            filterConjunction = v.filterConjunction,
                            sorts = v.sorts,
                        ),
                    )
                }
            }
        }

        val snapshot = WorkspaceExportSnapshot(
            exportedAt = System.currentTimeMillis(),
            objectTypes = types,
            objects = objects,
            relations = relations,
            views = views,
        )
        prettyJson.encodeToString(WorkspaceExportSnapshot.serializer(), snapshot)
    }

    private fun sanitizeProperties(
        raw: Map<String, PropertyValue>,
        schema: ObjectTypeSchema,
    ): Map<String, PropertyValue> {
        val propsById = schema.properties.associateBy { it.id }
        return buildMap {
            for ((propId, value) in raw) {
                val propSchema = propsById[propId] ?: continue
                when (val res = validatePropertyValue(value, propSchema)) {
                    is ValidationResult.Valid -> if (res.value != null) put(propId, res.value)
                    is ValidationResult.Invalid -> Unit
                }
            }
        }
    }

    private fun syncRelationsForObject(
        db: SQLiteDatabase,
        obj: SpaceObject,
        schema: ObjectTypeSchema,
    ) {
        db.delete("object_relations", "source_object_id = ?", arrayOf(obj.id))
        val relationProps = schema.properties.filter { it.type == PropertyType.RELATION }
        if (relationProps.isEmpty()) return

        for (prop in relationProps) {
            val targetIds = (obj.properties[prop.id] as? PropertyValue.StringListValue)?.values
                ?.distinct()
                .orEmpty()
            for (targetId in targetIds) {
                val exists = db.rawQuery(
                    "SELECT 1 FROM space_objects WHERE id = ? LIMIT 1",
                    arrayOf(targetId),
                ).use { it.moveToFirst() }
                if (exists) {
                    val cv = ContentValues().apply {
                        put("source_object_id", obj.id)
                        put("property_id", prop.id)
                        put("target_object_id", targetId)
                    }
                    db.insertWithOnConflict(
                        "object_relations",
                        null,
                        cv,
                        SQLiteDatabase.CONFLICT_IGNORE,
                    )
                }
            }
        }
    }

    private fun getObjectsByTypeSync(
        db: SQLiteDatabase,
        typeId: String,
        includeArchived: Boolean,
    ): List<SpaceObject> {
        val sql = if (includeArchived) {
            "SELECT * FROM space_objects WHERE type_id = ? ORDER BY created_at DESC"
        } else {
            "SELECT * FROM space_objects WHERE type_id = ? AND is_archived = 0 ORDER BY created_at DESC"
        }
        return db.rawQuery(sql, arrayOf(typeId)).use { c ->
            buildList {
                while (c.moveToNext()) add(mapObjectRow(c))
            }
        }
    }

    private fun insertTypeRow(db: SQLiteDatabase, schema: ObjectTypeSchema) {
        val cv = ContentValues().apply {
            put("id", schema.id)
            put("space_id", schema.spaceId)
            put("name", schema.name)
            put("plural_name", schema.pluralName)
            put("icon", schema.icon)
            put("color", schema.color)
            put("description", schema.description)
            put(
                "properties_json",
                CortixJson.encodeToString(ListSerializer(PropertySchema.serializer()), schema.properties),
            )
            put("is_system", if (schema.isSystem) 1 else 0)
            put("created_at", schema.createdAt)
            put("updated_at", schema.updatedAt)
        }
        db.insertOrThrow("object_types", null, cv)
    }

    private fun updateTypeRow(db: SQLiteDatabase, schema: ObjectTypeSchema) {
        val cv = ContentValues().apply {
            put("name", schema.name)
            put("plural_name", schema.pluralName)
            put("icon", schema.icon)
            put("color", schema.color)
            put("description", schema.description)
            put(
                "properties_json",
                CortixJson.encodeToString(ListSerializer(PropertySchema.serializer()), schema.properties),
            )
            put("updated_at", schema.updatedAt)
        }
        db.update("object_types", cv, "id = ?", arrayOf(schema.id))
    }

    private fun insertObjectRow(db: SQLiteDatabase, obj: SpaceObject) {
        val cv = ContentValues().apply {
            put("id", obj.id)
            put("space_id", obj.spaceId)
            put("type_id", obj.typeId)
            put("title", obj.title)
            put("icon", obj.icon)
            put("cover_image", obj.coverImage)
            put("properties_json", propertiesMapToJson(obj.properties))
            put("plain_body", obj.plainBody)
            put("is_archived", if (obj.isArchived) 1 else 0)
            put("created_at", obj.createdAt)
            put("updated_at", obj.updatedAt)
        }
        db.insertOrThrow("space_objects", null, cv)
    }

    private fun updateObjectRow(db: SQLiteDatabase, obj: SpaceObject) {
        val cv = ContentValues().apply {
            put("title", obj.title)
            put("icon", obj.icon)
            put("cover_image", obj.coverImage)
            put("properties_json", propertiesMapToJson(obj.properties))
            put("plain_body", obj.plainBody)
            put("is_archived", if (obj.isArchived) 1 else 0)
            put("updated_at", obj.updatedAt)
        }
        db.update("space_objects", cv, "id = ?", arrayOf(obj.id))
    }

    private fun insertViewRow(db: SQLiteDatabase, view: CollectionView) {
        val cfg = ViewConfigJson(
            filters = view.filters,
            filterConjunction = view.filterConjunction,
            sorts = view.sorts,
        )
        val cv = ContentValues().apply {
            put("id", view.id)
            put("type_id", view.typeId)
            put("name", view.name)
            put("layout", view.layout.wireName)
            put("config_json", CortixJson.encodeToString(ViewConfigJson.serializer(), cfg))
        }
        db.insertOrThrow("collection_views", null, cv)
    }

    private fun mapTypeRow(c: Cursor): ObjectTypeSchema {
        val propsJson = c.getString(c.getColumnIndexOrThrow("properties_json"))
        val props = runCatching {
            CortixJson.decodeFromString(ListSerializer(PropertySchema.serializer()), propsJson)
        }.getOrDefault(emptyList())
        return ObjectTypeSchema(
            id = c.getString(c.getColumnIndexOrThrow("id")),
            spaceId = c.getString(c.getColumnIndexOrThrow("space_id")),
            name = c.getString(c.getColumnIndexOrThrow("name")),
            pluralName = c.getString(c.getColumnIndexOrThrow("plural_name")),
            icon = c.getString(c.getColumnIndexOrThrow("icon")),
            color = c.getString(c.getColumnIndexOrThrow("color")),
            description = c.getString(c.getColumnIndexOrThrow("description")),
            properties = props,
            isSystem = c.getInt(c.getColumnIndexOrThrow("is_system")) == 1,
            createdAt = c.getLong(c.getColumnIndexOrThrow("created_at")),
            updatedAt = c.getLong(c.getColumnIndexOrThrow("updated_at")),
        )
    }

    private fun mapObjectRow(c: Cursor, colOffset: Int = 0): SpaceObject {
        return SpaceObject(
            id = c.getString(colOffset + 0),
            spaceId = c.getString(colOffset + 1),
            typeId = c.getString(colOffset + 2),
            title = c.getString(colOffset + 3),
            icon = c.getString(colOffset + 4),
            coverImage = c.getString(colOffset + 5),
            properties = propertiesMapFromJson(c.getString(colOffset + 6)),
            plainBody = c.getString(colOffset + 7),
            isArchived = c.getInt(colOffset + 8) == 1,
            createdAt = c.getLong(colOffset + 9),
            updatedAt = c.getLong(colOffset + 10),
        )
    }

    private fun mapViewRow(c: Cursor): CollectionView {
        val layoutRaw = c.getString(c.getColumnIndexOrThrow("layout"))
        val layout = if (layoutRaw == ViewLayout.GALLERY.wireName) ViewLayout.GALLERY else ViewLayout.LIST
        val configRaw = c.getString(c.getColumnIndexOrThrow("config_json"))
        val config = runCatching {
            CortixJson.decodeFromString(ViewConfigJson.serializer(), configRaw)
        }.getOrDefault(ViewConfigJson())
        return CollectionView(
            id = c.getString(c.getColumnIndexOrThrow("id")),
            typeId = c.getString(c.getColumnIndexOrThrow("type_id")),
            name = c.getString(c.getColumnIndexOrThrow("name")),
            layout = layout,
            filters = config.filters,
            filterConjunction = config.filterConjunction,
            sorts = config.sorts,
        )
    }
}

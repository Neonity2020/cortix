package com.cortix.android.domain

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonPrimitive

val CortixJson: Json = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
}

@Serializable
enum class PropertyType(val wireName: String) {
    @SerialName("text") TEXT("text"),
    @SerialName("url") URL("url"),
    @SerialName("number") NUMBER("number"),
    @SerialName("date") DATE("date"),
    @SerialName("checkbox") CHECKBOX("checkbox"),
    @SerialName("select") SELECT("select"),
    @SerialName("multi_select") MULTI_SELECT("multi_select"),
    @SerialName("relation") RELATION("relation"),
}

@Serializable
enum class SelectOptionColor(val wireName: String) {
    @SerialName("gray") GRAY("gray"),
    @SerialName("red") RED("red"),
    @SerialName("orange") ORANGE("orange"),
    @SerialName("amber") AMBER("amber"),
    @SerialName("green") GREEN("green"),
    @SerialName("blue") BLUE("blue"),
    @SerialName("purple") PURPLE("purple"),
    @SerialName("pink") PINK("pink"),
}

@Serializable
data class SelectOption(
    val id: String,
    val label: String,
    val color: SelectOptionColor = SelectOptionColor.GRAY,
)

@Serializable
data class PropertyConfig(
    val placeholder: String? = null,
    val format: String? = null,
    val precision: Int? = null,
    val includeTime: Boolean = false,
    val options: List<SelectOption> = emptyList(),
    val targetTypeId: String? = null,
    val allowMultiple: Boolean = true,
)

@Serializable
data class PropertySchema(
    val id: String,
    val name: String,
    val type: PropertyType,
    val icon: String? = null,
    val required: Boolean = false,
    val isVisibleInCard: Boolean = false,
    val config: PropertyConfig = PropertyConfig(),
)

@Serializable
data class ObjectTypeSchema(
    val id: String,
    val spaceId: String,
    val name: String,
    val pluralName: String,
    val icon: String,
    val color: String,
    val description: String? = null,
    val properties: List<PropertySchema> = emptyList(),
    val isSystem: Boolean = false,
    val createdAt: Long,
    val updatedAt: Long,
)

sealed interface PropertyValue {
    data class TextValue(val value: String) : PropertyValue
    data class NumberValue(val value: Double) : PropertyValue
    data class BoolValue(val value: Boolean) : PropertyValue
    data class StringListValue(val values: List<String>) : PropertyValue
}

fun PropertyValue?.toJsonElement(): JsonElement = when (this) {
    null -> JsonNull
    is PropertyValue.TextValue -> JsonPrimitive(value)
    is PropertyValue.NumberValue -> {
        val asLong = value.toLong()
        if (value == asLong.toDouble()) JsonPrimitive(asLong) else JsonPrimitive(value)
    }
    is PropertyValue.BoolValue -> JsonPrimitive(value)
    is PropertyValue.StringListValue -> JsonArray(values.map { JsonPrimitive(it) })
}

fun jsonElementToPropertyValue(element: JsonElement?): PropertyValue? = when (element) {
    null, JsonNull -> null
    is JsonPrimitive -> when {
        element.isString -> PropertyValue.TextValue(element.content)
        element.booleanOrNull != null -> PropertyValue.BoolValue(element.booleanOrNull!!)
        element.doubleOrNull != null -> PropertyValue.NumberValue(element.doubleOrNull!!)
        else -> PropertyValue.TextValue(element.content)
    }
    is JsonArray -> PropertyValue.StringListValue(
        element.mapNotNull { item ->
            (item as? JsonPrimitive)?.content?.takeIf { it.isNotEmpty() }
                ?: runCatching { item.jsonPrimitive.content }.getOrNull()
        },
    )
    is JsonObject -> null
}

fun propertiesMapToJson(map: Map<String, PropertyValue>): String {
    val obj = JsonObject(map.mapValues { (_, v) -> v.toJsonElement() })
    return CortixJson.encodeToString(JsonObject.serializer(), obj)
}

fun propertiesMapFromJson(raw: String?): Map<String, PropertyValue> {
    if (raw.isNullOrBlank()) return emptyMap()
    return runCatching {
        val parsed = CortixJson.parseToJsonElement(raw) as? JsonObject ?: return emptyMap()
        buildMap {
            for ((k, v) in parsed) {
                val propVal = jsonElementToPropertyValue(v)
                if (propVal != null) put(k, propVal)
            }
        }
    }.getOrDefault(emptyMap())
}

data class SpaceObject(
    val id: String,
    val spaceId: String,
    val typeId: String,
    val title: String,
    val icon: String? = null,
    val coverImage: String? = null,
    val properties: Map<String, PropertyValue> = emptyMap(),
    val plainBody: String = "",
    val isArchived: Boolean = false,
    val createdAt: Long,
    val updatedAt: Long,
)

data class ObjectSummary(
    val id: String,
    val typeId: String,
    val title: String,
    val icon: String? = null,
)

data class BacklinkReference(
    val sourceObject: SpaceObject,
    val sourceTypeId: String,
    val propertyId: String,
    val propertyName: String,
)

@Serializable
enum class ViewLayout(val wireName: String) {
    @SerialName("table") LIST("table"),
    @SerialName("gallery") GALLERY("gallery"),
}

@Serializable
enum class FilterOperator(val wireName: String) {
    @SerialName("eq") EQ("eq"),
    @SerialName("neq") NEQ("neq"),
    @SerialName("contains") CONTAINS("contains"),
    @SerialName("not_contains") NOT_CONTAINS("not_contains"),
    @SerialName("gt") GT("gt"),
    @SerialName("gte") GTE("gte"),
    @SerialName("lt") LT("lt"),
    @SerialName("lte") LTE("lte"),
    @SerialName("is_empty") IS_EMPTY("is_empty"),
    @SerialName("is_not_empty") IS_NOT_EMPTY("is_not_empty"),
}

@Serializable
enum class FilterConjunction(val wireName: String) {
    @SerialName("and") AND("and"),
    @SerialName("or") OR("or"),
}

@Serializable
enum class SortDirection(val wireName: String) {
    @SerialName("asc") ASC("asc"),
    @SerialName("desc") DESC("desc"),
}

@Serializable
data class FilterRule(
    val id: String,
    val propertyId: String,
    val operator: FilterOperator,
    val value: String? = null,
)

@Serializable
data class SortRule(
    val propertyId: String,
    val direction: SortDirection = SortDirection.ASC,
)

@Serializable
data class ViewConfigJson(
    val filters: List<FilterRule> = emptyList(),
    val filterConjunction: FilterConjunction = FilterConjunction.AND,
    val sorts: List<SortRule> = emptyList(),
)

data class CollectionView(
    val id: String,
    val typeId: String,
    val name: String,
    val layout: ViewLayout,
    val filters: List<FilterRule> = emptyList(),
    val filterConjunction: FilterConjunction = FilterConjunction.AND,
    val sorts: List<SortRule> = emptyList(),
)

data class QueryResult<T>(
    val items: List<T>,
    val durationMs: Double,
)

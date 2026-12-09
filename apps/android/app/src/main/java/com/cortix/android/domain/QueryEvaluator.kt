package com.cortix.android.domain

import java.util.Locale

object QueryEvaluator {

    fun filterAndSort(
        objects: List<SpaceObject>,
        schema: ObjectTypeSchema,
        search: String = "",
        filters: List<FilterRule> = emptyList(),
        conjunction: FilterConjunction = FilterConjunction.AND,
        sorts: List<SortRule> = emptyList(),
        includeArchived: Boolean = false,
    ): List<SpaceObject> {
        val trimmedSearch = search.trim().lowercase(Locale.US)
        val filtered = objects.filter { obj ->
            if (!includeArchived && obj.isArchived) return@filter false
            if (trimmedSearch.isNotEmpty() && !matchesSearch(obj, schema, trimmedSearch)) {
                return@filter false
            }
            if (filters.isEmpty()) return@filter true
            val activeClauses = filters.mapNotNull { evaluateFilter(obj, schema, it) }
            if (activeClauses.isEmpty()) return@filter true
            when (conjunction) {
                FilterConjunction.AND -> activeClauses.all { it }
                FilterConjunction.OR -> activeClauses.any { it }
            }
        }

        if (sorts.isEmpty()) {
            return filtered.sortedByDescending { it.createdAt }
        }

        return filtered.sortedWith { a, b ->
            for (rule in sorts) {
                val cmp = compareByRule(a, b, schema, rule)
                if (cmp != 0) return@sortedWith cmp
            }
            b.createdAt.compareTo(a.createdAt)
        }
    }

    private fun matchesSearch(
        obj: SpaceObject,
        schema: ObjectTypeSchema,
        lowerQuery: String,
    ): Boolean {
        if (obj.title.lowercase(Locale.US).contains(lowerQuery)) return true
        if (obj.plainBody.lowercase(Locale.US).contains(lowerQuery)) return true
        for (prop in schema.properties) {
            if (prop.type == PropertyType.TEXT || prop.type == PropertyType.URL) {
                val raw = (obj.properties[prop.id] as? PropertyValue.TextValue)?.value ?: continue
                if (raw.lowercase(Locale.US).contains(lowerQuery)) return true
            }
        }
        return false
    }

    private fun evaluateFilter(
        obj: SpaceObject,
        schema: ObjectTypeSchema,
        rule: FilterRule,
    ): Boolean? {
        when (rule.propertyId) {
            "title" -> return evalText(obj.title.ifEmpty { null }, rule.operator, rule.value)
            "createdAt" -> return evalNumber(obj.createdAt.toDouble(), rule.operator, rule.value)
            "updatedAt" -> return evalNumber(obj.updatedAt.toDouble(), rule.operator, rule.value)
        }

        val prop = schema.properties.find { it.id == rule.propertyId } ?: return null
        val propVal = obj.properties[prop.id]

        return when (prop.type) {
            PropertyType.TEXT, PropertyType.URL -> {
                val text = (propVal as? PropertyValue.TextValue)?.value
                evalText(text, rule.operator, rule.value)
            }
            PropertyType.NUMBER -> {
                val num = (propVal as? PropertyValue.NumberValue)?.value
                evalNumber(num, rule.operator, rule.value)
            }
            PropertyType.DATE -> {
                val dateStr = (propVal as? PropertyValue.TextValue)?.value
                evalDate(dateStr, rule.operator, rule.value)
            }
            PropertyType.CHECKBOX -> {
                val boolVal = (propVal as? PropertyValue.BoolValue)?.value ?: false
                evalCheckbox(propVal, boolVal, rule.operator, rule.value)
            }
            PropertyType.SELECT -> {
                val selected = (propVal as? PropertyValue.TextValue)?.value
                evalSelect(selected, rule.operator, rule.value)
            }
            PropertyType.MULTI_SELECT, PropertyType.RELATION -> {
                val items = (propVal as? PropertyValue.StringListValue)?.values ?: emptyList()
                evalArray(items, rule.operator, rule.value)
            }
        }
    }

    private fun evalText(text: String?, op: FilterOperator, target: String?): Boolean? {
        val normalized = text?.trim().orEmpty()
        return when (op) {
            FilterOperator.IS_EMPTY -> normalized.isEmpty()
            FilterOperator.IS_NOT_EMPTY -> normalized.isNotEmpty()
            FilterOperator.EQ -> normalized.equals(target.orEmpty(), ignoreCase = true)
            FilterOperator.NEQ -> !normalized.equals(target.orEmpty(), ignoreCase = true)
            FilterOperator.CONTAINS -> {
                val q = target?.trim().orEmpty()
                if (q.isEmpty()) return null
                normalized.lowercase(Locale.US).contains(q.lowercase(Locale.US))
            }
            FilterOperator.NOT_CONTAINS -> {
                val q = target?.trim().orEmpty()
                if (q.isEmpty()) return null
                !normalized.lowercase(Locale.US).contains(q.lowercase(Locale.US))
            }
            else -> null
        }
    }

    private fun evalNumber(num: Double?, op: FilterOperator, target: String?): Boolean? {
        if (op == FilterOperator.IS_EMPTY) return num == null
        if (op == FilterOperator.IS_NOT_EMPTY) return num != null
        val targetNum = target?.trim()?.toDoubleOrNull()?.takeIf { it.isFinite() } ?: return null
        return when (op) {
            FilterOperator.EQ -> num != null && num == targetNum
            FilterOperator.NEQ -> num == null || num != targetNum
            FilterOperator.GT -> num != null && num > targetNum
            FilterOperator.GTE -> num != null && num >= targetNum
            FilterOperator.LT -> num != null && num < targetNum
            FilterOperator.LTE -> num != null && num <= targetNum
            else -> null
        }
    }

    private fun evalDate(dateStr: String?, op: FilterOperator, target: String?): Boolean? {
        val current = dateStr?.takeIf { it.isNotBlank() }?.take(10)
        if (op == FilterOperator.IS_EMPTY) return current == null
        if (op == FilterOperator.IS_NOT_EMPTY) return current != null
        val expected = target?.trim()?.takeIf { it.isNotBlank() }?.take(10) ?: return null
        return when (op) {
            FilterOperator.EQ -> current == expected
            FilterOperator.NEQ -> current == null || current != expected
            FilterOperator.GT -> current != null && current > expected
            FilterOperator.GTE -> current != null && current >= expected
            FilterOperator.LT -> current != null && current < expected
            FilterOperator.LTE -> current != null && current <= expected
            else -> null
        }
    }

    private fun evalCheckbox(
        rawValue: PropertyValue?,
        checked: Boolean,
        op: FilterOperator,
        target: String?,
    ): Boolean? {
        if (op == FilterOperator.IS_EMPTY) return rawValue == null
        if (op == FilterOperator.IS_NOT_EMPTY) return rawValue != null
        val expected = when (target?.trim()?.lowercase(Locale.US)) {
            "true", "1" -> true
            "false", "0" -> false
            else -> return null
        }
        return when (op) {
            FilterOperator.EQ -> checked == expected
            FilterOperator.NEQ -> checked != expected
            else -> null
        }
    }

    private fun evalSelect(selected: String?, op: FilterOperator, target: String?): Boolean? {
        if (op == FilterOperator.IS_EMPTY) return selected.isNullOrEmpty()
        if (op == FilterOperator.IS_NOT_EMPTY) return !selected.isNullOrEmpty()
        val expected = target?.trim().orEmpty()
        if (expected.isEmpty()) return null
        return when (op) {
            FilterOperator.EQ -> selected == expected
            FilterOperator.NEQ -> selected == null || selected != expected
            else -> null
        }
    }

    private fun evalArray(items: List<String>, op: FilterOperator, target: String?): Boolean? {
        if (op == FilterOperator.IS_EMPTY) return items.isEmpty()
        if (op == FilterOperator.IS_NOT_EMPTY) return items.isNotEmpty()
        val expected = target?.trim().orEmpty()
        if (expected.isEmpty()) return null
        return when (op) {
            FilterOperator.CONTAINS, FilterOperator.EQ -> items.contains(expected)
            FilterOperator.NOT_CONTAINS, FilterOperator.NEQ -> !items.contains(expected)
            else -> null
        }
    }

    private fun compareByRule(
        a: SpaceObject,
        b: SpaceObject,
        schema: ObjectTypeSchema,
        rule: SortRule,
    ): Int {
        val factor = if (rule.direction == SortDirection.ASC) 1 else -1

        when (rule.propertyId) {
            "title" -> return factor * a.title.compareTo(b.title, ignoreCase = true)
            "createdAt" -> return factor * a.createdAt.compareTo(b.createdAt)
            "updatedAt" -> return factor * a.updatedAt.compareTo(b.updatedAt)
        }

        val prop = schema.properties.find { it.id == rule.propertyId } ?: return 0
        val va = a.properties[prop.id]
        val vb = b.properties[prop.id]

        if (va == null && vb == null) return 0
        if (va == null) return 1
        if (vb == null) return -1

        val rawCmp = when (prop.type) {
            PropertyType.NUMBER -> {
                val na = (va as? PropertyValue.NumberValue)?.value ?: Double.MAX_VALUE
                val nb = (vb as? PropertyValue.NumberValue)?.value ?: Double.MAX_VALUE
                na.compareTo(nb)
            }
            PropertyType.CHECKBOX -> {
                val ba = if ((va as? PropertyValue.BoolValue)?.value == true) 1 else 0
                val bb = if ((vb as? PropertyValue.BoolValue)?.value == true) 1 else 0
                ba.compareTo(bb)
            }
            PropertyType.TEXT, PropertyType.URL, PropertyType.DATE, PropertyType.SELECT -> {
                val sa = (va as? PropertyValue.TextValue)?.value.orEmpty()
                val sb = (vb as? PropertyValue.TextValue)?.value.orEmpty()
                sa.compareTo(sb, ignoreCase = true)
            }
            PropertyType.MULTI_SELECT, PropertyType.RELATION -> {
                val la = (va as? PropertyValue.StringListValue)?.values?.joinToString(",").orEmpty()
                val lb = (vb as? PropertyValue.StringListValue)?.values?.joinToString(",").orEmpty()
                la.compareTo(lb, ignoreCase = true)
            }
        }
        return factor * rawCmp
    }
}

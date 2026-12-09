package com.cortix.android.domain

import java.net.URI
import java.text.DecimalFormat
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID
import kotlin.math.roundToLong

private val SAFE_PROPERTY_ID_RE = Regex("^[a-zA-Z0-9_-]+$")
private val HAS_SCHEME_RE = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*:")
private val IPV4_RE = Regex("^\\d{1,3}(\\.\\d{1,3}){3}$")
private val DATE_PREFIX_RE = Regex("^\\d{4}-\\d{2}-\\d{2}")
private val WHITESPACE_RE = Regex("\\s")

private val DATE_ONLY_FORMATTER = DateTimeFormatter.ofPattern("yyyy-MM-dd", Locale.US)
private val DATE_TIME_FORMATTER = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm", Locale.US)

sealed interface ValidationResult {
    data class Valid(val value: PropertyValue?) : ValidationResult
    data class Invalid(val error: String) : ValidationResult
}

fun generateId(prefix: String? = null): String {
    val raw = UUID.randomUUID().toString().replace("-", "").take(16).uppercase()
    return if (prefix.isNullOrBlank()) raw else "${prefix}_$raw"
}

fun isSafePropertyId(propertyId: String): Boolean = SAFE_PROPERTY_ID_RE.matches(propertyId)

fun normalizeUrl(raw: String): String? {
    val trimmed = raw.trim()
    if (trimmed.isEmpty() || WHITESPACE_RE.containsMatchIn(trimmed)) return null

    val hasScheme = HAS_SCHEME_RE.containsMatchIn(trimmed)
    if (hasScheme && !trimmed.startsWith("http://", ignoreCase = true) && !trimmed.startsWith("https://", ignoreCase = true)) {
        return null
    }

    val candidate = if (hasScheme) trimmed else "https://$trimmed"
    return try {
        val uri = URI(candidate)
        val scheme = uri.scheme?.lowercase(Locale.US) ?: return null
        if (scheme != "http" && scheme != "https") return null

        val host = uri.host ?: return null
        if (host.isEmpty()) return null

        val isLocalOrIp = host.equals("localhost", ignoreCase = true) ||
            host.startsWith("[") ||
            IPV4_RE.matches(host)

        if (!isLocalOrIp && (!host.contains('.') || host.startsWith('.') || host.endsWith('.'))) {
            return null
        }

        val normalizedScheme = scheme
        val normalizedAuthority = uri.rawAuthority ?: return null
        val path = uri.rawPath.orEmpty().ifEmpty { "/" }
        val query = uri.rawQuery?.let { "?$it" }.orEmpty()
        val fragment = uri.rawFragment?.let { "#$it" }.orEmpty()
        "$normalizedScheme://$normalizedAuthority$path$query$fragment"
    } catch (_: Exception) {
        null
    }
}

fun formatUrlDisplay(url: String): String =
    url.replace(Regex("^https?://", RegexOption.IGNORE_CASE), "").trimEnd('/')

fun validatePropertyValue(
    value: PropertyValue?,
    schema: PropertySchema,
): ValidationResult {
    if (value == null) return ValidationResult.Valid(null)

    return when (schema.type) {
        PropertyType.TEXT -> {
            if (value !is PropertyValue.TextValue) {
                ValidationResult.Invalid("Expected text string")
            } else {
                ValidationResult.Valid(if (value.value.isEmpty()) null else value)
            }
        }
        PropertyType.URL -> {
            if (value !is PropertyValue.TextValue) {
                ValidationResult.Invalid("Expected URL string")
            } else if (value.value.trim().isEmpty()) {
                ValidationResult.Valid(null)
            } else {
                val normalized = normalizeUrl(value.value)
                if (normalized == null) {
                    ValidationResult.Invalid("Expected a valid http(s) URL")
                } else {
                    ValidationResult.Valid(PropertyValue.TextValue(normalized))
                }
            }
        }
        PropertyType.NUMBER -> {
            if (value !is PropertyValue.NumberValue || !value.value.isFinite()) {
                ValidationResult.Invalid("Expected finite number")
            } else {
                ValidationResult.Valid(value)
            }
        }
        PropertyType.DATE -> {
            if (value !is PropertyValue.TextValue || value.value.isBlank()) {
                ValidationResult.Invalid("Expected ISO date string")
            } else {
                ValidationResult.Valid(value)
            }
        }
        PropertyType.CHECKBOX -> {
            if (value !is PropertyValue.BoolValue) {
                ValidationResult.Invalid("Expected boolean")
            } else {
                ValidationResult.Valid(value)
            }
        }
        PropertyType.SELECT -> {
            if (value !is PropertyValue.TextValue || value.value.isEmpty()) {
                ValidationResult.Invalid("Expected option ID string")
            } else {
                ValidationResult.Valid(value)
            }
        }
        PropertyType.MULTI_SELECT -> {
            if (value !is PropertyValue.StringListValue) {
                ValidationResult.Invalid("Expected list of option IDs")
            } else {
                val unique = value.values.filter { it.isNotEmpty() }.distinct()
                ValidationResult.Valid(PropertyValue.StringListValue(unique))
            }
        }
        PropertyType.RELATION -> {
            if (value !is PropertyValue.StringListValue) {
                ValidationResult.Invalid("Expected list of object IDs")
            } else {
                val unique = value.values.filter { it.isNotEmpty() }.distinct()
                val limited = if (!schema.config.allowMultiple && unique.size > 1) {
                    listOf(unique.first())
                } else {
                    unique
                }
                ValidationResult.Valid(PropertyValue.StringListValue(limited))
            }
        }
    }
}

fun coercePropertyValue(
    value: PropertyValue?,
    oldSchema: PropertySchema,
    newSchema: PropertySchema,
): PropertyValue? {
    if (value == null) return null

    if (oldSchema.type == newSchema.type) {
        if (newSchema.type == PropertyType.RELATION) {
            if (oldSchema.config.targetTypeId != newSchema.config.targetTypeId) {
                return null
            }
            if (!newSchema.config.allowMultiple && value is PropertyValue.StringListValue && value.values.size > 1) {
                return PropertyValue.StringListValue(listOf(value.values.first()))
            }
        }
        return value
    }

    return when (newSchema.type) {
        PropertyType.TEXT -> when (value) {
            is PropertyValue.TextValue -> value
            is PropertyValue.NumberValue -> {
                val asLong = value.value.toLong()
                val text = if (value.value == asLong.toDouble()) asLong.toString() else value.value.toString()
                PropertyValue.TextValue(text)
            }
            is PropertyValue.BoolValue -> PropertyValue.TextValue(value.value.toString())
            is PropertyValue.StringListValue -> null
        }
        PropertyType.URL -> when (value) {
            is PropertyValue.TextValue -> normalizeUrl(value.value)?.let { PropertyValue.TextValue(it) }
            else -> null
        }
        PropertyType.NUMBER -> when (value) {
            is PropertyValue.NumberValue -> if (value.value.isFinite()) value else null
            is PropertyValue.TextValue -> {
                val trimmed = value.value.trim()
                val parsed = trimmed.toDoubleOrNull()
                if (parsed != null && parsed.isFinite()) PropertyValue.NumberValue(parsed) else null
            }
            is PropertyValue.BoolValue -> PropertyValue.NumberValue(if (value.value) 1.0 else 0.0)
            is PropertyValue.StringListValue -> null
        }
        PropertyType.CHECKBOX -> when (value) {
            is PropertyValue.BoolValue -> value
            is PropertyValue.NumberValue -> PropertyValue.BoolValue(value.value != 0.0)
            is PropertyValue.TextValue -> when (value.value.trim().lowercase(Locale.US)) {
                "true", "1", "yes" -> PropertyValue.BoolValue(true)
                "false", "0", "no" -> PropertyValue.BoolValue(false)
                else -> null
            }
            is PropertyValue.StringListValue -> null
        }
        PropertyType.DATE -> when (value) {
            is PropertyValue.TextValue -> if (DATE_PREFIX_RE.containsMatchIn(value.value)) value else null
            else -> null
        }
        PropertyType.SELECT -> {
            if (oldSchema.type == PropertyType.MULTI_SELECT && value is PropertyValue.StringListValue) {
                value.values.firstOrNull()?.let { PropertyValue.TextValue(it) }
            } else {
                null
            }
        }
        PropertyType.MULTI_SELECT -> {
            if (oldSchema.type == PropertyType.SELECT && value is PropertyValue.TextValue && value.value.isNotEmpty()) {
                PropertyValue.StringListValue(listOf(value.value))
            } else {
                null
            }
        }
        PropertyType.RELATION -> null
    }
}

fun formatNumberValue(
    value: Double?,
    config: PropertyConfig? = null,
): String {
    if (value == null || value.isNaN() || !value.isFinite()) return ""
    val formatType = config?.format ?: "decimal"
    val precision = config?.precision?.coerceIn(0, 6)
        ?: when (formatType) {
            "integer" -> 0
            "currency" -> 2
            else -> null
        }

    return when (formatType) {
        "currency" -> {
            val nf = NumberFormat.getCurrencyInstance(Locale.US)
            val p = precision ?: 2
            nf.minimumFractionDigits = p
            nf.maximumFractionDigits = p
            nf.format(value)
        }
        "integer" -> {
            val nf = NumberFormat.getIntegerInstance(Locale.US)
            nf.format(value.roundToLong())
        }
        else -> {
            val nf = (NumberFormat.getNumberInstance(Locale.US) as? DecimalFormat)
                ?: return value.toString()
            nf.minimumFractionDigits = precision ?: 0
            nf.maximumFractionDigits = precision ?: 4
            nf.format(value)
        }
    }
}

fun formatDateValue(
    value: String?,
    includeTime: Boolean = false,
): String {
    if (value.isNullOrBlank()) return ""
    return try {
        val dt = if (value.length == 10) {
            LocalDate.parse(value, DATE_ONLY_FORMATTER).atStartOfDay()
        } else {
            LocalDateTime.parse(value)
        }
        if (includeTime) dt.format(DATE_TIME_FORMATTER) else dt.format(DATE_ONLY_FORMATTER)
    } catch (_: Exception) {
        value
    }
}

fun formatTimestamp(timestampMs: Long): String {
    return try {
        val dt = LocalDateTime.ofInstant(Instant.ofEpochMilli(timestampMs), ZoneId.systemDefault())
        dt.format(DATE_TIME_FORMATTER)
    } catch (_: Exception) {
        ""
    }
}

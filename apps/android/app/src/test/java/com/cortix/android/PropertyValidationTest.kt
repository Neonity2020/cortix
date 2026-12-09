package com.cortix.android.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PropertyValidationTest {

    @Test
    fun normalizeUrl_acceptsHttpAndHttpsAndPrependsHttps() {
        assertEquals("https://capacities.io/", normalizeUrl("capacities.io"))
        assertEquals("https://example.com/docs?q=1", normalizeUrl("  https://example.com/docs?q=1 "))
        assertEquals("http://localhost:5173/", normalizeUrl("http://localhost:5173"))
    }

    @Test
    fun normalizeUrl_rejectsUnsafeOrMalformedUrls() {
        assertNull(normalizeUrl(""))
        assertNull(normalizeUrl("javascript:alert(1)"))
        assertNull(normalizeUrl("data:text/html,hi"))
        assertNull(normalizeUrl("not a url"))
        assertNull(normalizeUrl("singleword"))
    }

    @Test
    fun validatePropertyValue_validatesAllEightPropertyTypes() {
        val textSchema = PropertySchema("p_text", "Note", PropertyType.TEXT)
        assertEquals(
            ValidationResult.Valid(PropertyValue.TextValue("hello")),
            validatePropertyValue(PropertyValue.TextValue("hello"), textSchema),
        )
        assertEquals(
            ValidationResult.Valid(null),
            validatePropertyValue(PropertyValue.TextValue(""), textSchema),
        )

        val urlSchema = PropertySchema("p_url", "Website", PropertyType.URL)
        assertEquals(
            ValidationResult.Valid(PropertyValue.TextValue("https://kotlinlang.org/")),
            validatePropertyValue(PropertyValue.TextValue("kotlinlang.org"), urlSchema),
        )
        assertTrue(validatePropertyValue(PropertyValue.TextValue("javascript:evil()"), urlSchema) is ValidationResult.Invalid)

        val numSchema = PropertySchema("p_num", "Rating", PropertyType.NUMBER)
        assertEquals(
            ValidationResult.Valid(PropertyValue.NumberValue(4.5)),
            validatePropertyValue(PropertyValue.NumberValue(4.5), numSchema),
        )
        assertTrue(validatePropertyValue(PropertyValue.TextValue("nan"), numSchema) is ValidationResult.Invalid)

        val dateSchema = PropertySchema("p_date", "Published", PropertyType.DATE)
        assertEquals(
            ValidationResult.Valid(PropertyValue.TextValue("2025-02-14")),
            validatePropertyValue(PropertyValue.TextValue("2025-02-14"), dateSchema),
        )

        val checkSchema = PropertySchema("p_check", "Done", PropertyType.CHECKBOX)
        assertEquals(
            ValidationResult.Valid(PropertyValue.BoolValue(true)),
            validatePropertyValue(PropertyValue.BoolValue(true), checkSchema),
        )

        val selectSchema = PropertySchema("p_sel", "Status", PropertyType.SELECT)
        assertEquals(
            ValidationResult.Valid(PropertyValue.TextValue("opt_1")),
            validatePropertyValue(PropertyValue.TextValue("opt_1"), selectSchema),
        )

        val multiSchema = PropertySchema("p_multi", "Topics", PropertyType.MULTI_SELECT)
        assertEquals(
            ValidationResult.Valid(PropertyValue.StringListValue(listOf("a", "b"))),
            validatePropertyValue(PropertyValue.StringListValue(listOf("a", "b", "a")), multiSchema),
        )

        val relSingle = PropertySchema(
            "p_rel",
            "Author",
            PropertyType.RELATION,
            config = PropertyConfig(targetTypeId = "type_person", allowMultiple = false),
        )
        assertEquals(
            ValidationResult.Valid(PropertyValue.StringListValue(listOf("obj_1"))),
            validatePropertyValue(PropertyValue.StringListValue(listOf("obj_1", "obj_2")), relSingle),
        )
    }

    @Test
    fun coercePropertyValue_handlesCompatibleConversionsAndResetsIncompatible() {
        val textSchema = PropertySchema("p", "Field", PropertyType.TEXT)
        val numSchema = PropertySchema("p", "Field", PropertyType.NUMBER)
        val urlSchema = PropertySchema("p", "Field", PropertyType.URL)
        val selectSchema = PropertySchema("p", "Field", PropertyType.SELECT)
        val multiSchema = PropertySchema("p", "Field", PropertyType.MULTI_SELECT)
        val relSchema = PropertySchema(
            "p",
            "Field",
            PropertyType.RELATION,
            config = PropertyConfig(targetTypeId = "type_person", allowMultiple = true),
        )

        assertEquals(
            PropertyValue.NumberValue(42.5),
            coercePropertyValue(PropertyValue.TextValue(" 42.5 "), textSchema, numSchema),
        )
        assertNull(coercePropertyValue(PropertyValue.TextValue("abc"), textSchema, numSchema))

        assertEquals(
            PropertyValue.TextValue("https://cortix.app/"),
            coercePropertyValue(PropertyValue.TextValue("cortix.app"), textSchema, urlSchema),
        )
        assertNull(coercePropertyValue(PropertyValue.TextValue("not valid"), textSchema, urlSchema))

        assertEquals(
            PropertyValue.TextValue("opt_1"),
            coercePropertyValue(PropertyValue.StringListValue(listOf("opt_1", "opt_2")), multiSchema, selectSchema),
        )
        assertEquals(
            PropertyValue.StringListValue(listOf("opt_1")),
            coercePropertyValue(PropertyValue.TextValue("opt_1"), selectSchema, multiSchema),
        )
        assertNull(coercePropertyValue(PropertyValue.TextValue("hello"), textSchema, relSchema))
    }
}

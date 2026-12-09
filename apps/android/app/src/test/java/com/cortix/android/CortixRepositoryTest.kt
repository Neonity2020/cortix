package com.cortix.android

import androidx.test.core.app.ApplicationProvider
import com.cortix.android.data.CortixDatabaseHelper
import com.cortix.android.data.CortixRepository
import com.cortix.android.domain.CortixJson
import com.cortix.android.domain.FilterConjunction
import com.cortix.android.domain.FilterOperator
import com.cortix.android.domain.FilterRule
import com.cortix.android.domain.PropertyConfig
import com.cortix.android.domain.PropertySchema
import com.cortix.android.domain.PropertyType
import com.cortix.android.domain.PropertyValue
import com.cortix.android.domain.SortDirection
import com.cortix.android.domain.SortRule
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CortixRepositoryTest {

    private lateinit var dbHelper: CortixDatabaseHelper
    private lateinit var repository: CortixRepository

    @Before
    fun setUp() {
        dbHelper = CortixDatabaseHelper(
            context = ApplicationProvider.getApplicationContext(),
            databaseName = null, // in-memory SQLite per test
        )
        repository = CortixRepository(dbHelper)
    }

    @After
    fun tearDown() {
        dbHelper.close()
    }

    @Test
    fun ensureSeeded_populatesTypesObjectsRelationsAndViews() = runTest {
        repository.ensureSeeded()
        val types = repository.getAllObjectTypes()
        assertEquals(4, types.size)

        val counts = repository.getTypeCounts()
        assertEquals(4, counts["type_book"])
        assertEquals(3, counts["type_person"])
        assertEquals(2, counts["type_page"])
        assertEquals(2, counts["type_tag"])

        // Backlinks on Ursula K. Le Guin should include The Dispossessed and Steering the Craft
        val backlinks = repository.getBacklinks("obj_person_leguin")
        assertEquals(2, backlinks.size)
        val backlinkTitles = backlinks.map { it.sourceObject.title }.toSet()
        assertTrue(backlinkTitles.contains("The Dispossessed"))
        assertTrue(backlinkTitles.contains("Steering the Craft"))
    }

    @Test
    fun queryObjects_executesMultiConditionFilterAndSortOnLocalSqlite() = runTest {
        repository.ensureSeeded()

        val filters = listOf(
            FilterRule("f1", "prop_book_status", FilterOperator.EQ, "opt_reading"),
            FilterRule("f2", "prop_book_rating", FilterOperator.GTE, "4.5"),
        )
        val sorts = listOf(
            SortRule("prop_book_pubdate", SortDirection.DESC),
        )

        val result = repository.queryObjects(
            typeId = "type_book",
            filters = filters,
            conjunction = FilterConjunction.AND,
            sorts = sorts,
        )

        assertEquals(1, result.items.size)
        assertEquals("The Dispossessed", result.items.first().title)
    }

    @Test
    fun objectCrudAndUrlAndBacklinkCleanupWorkAtomically() = runTest {
        repository.ensureSeeded()

        val created = repository.createObject(
            typeId = "type_book",
            title = "Local SQLite Handbook",
            properties = mapOf(
                "prop_book_author" to PropertyValue.StringListValue(listOf("obj_person_andy")),
                "prop_book_url" to PropertyValue.TextValue("sqlite.org"),
            ),
        )
        assertEquals(
            PropertyValue.TextValue("https://sqlite.org/"),
            created.properties["prop_book_url"],
        )

        val andyLinksAfterCreate = repository.getBacklinks("obj_person_andy")
        assertTrue(andyLinksAfterCreate.any { it.sourceObject.id == created.id })

        repository.deleteObject(created.id)
        assertNull(repository.getObjectById(created.id))
        val andyLinksAfterDelete = repository.getBacklinks("obj_person_andy")
        assertTrue(andyLinksAfterDelete.none { it.sourceObject.id == created.id })
    }

    @Test
    fun schemaConversionAndBenchmarkAndExportAndResetWorkEndToEnd() = runTest {
        repository.ensureSeeded()

        // Create custom type and convert a TEXT property containing numbers into NUMBER
        val customType = repository.createObjectType(
            name = "Course",
            pluralName = "Courses",
            icon = "Play",
            color = "#0EA5E9",
            properties = listOf(
                PropertySchema("prop_score_raw", "Score", PropertyType.TEXT),
            ),
        )
        val course = repository.createObject(
            typeId = customType.id,
            title = "Android SQLite",
            properties = mapOf("prop_score_raw" to PropertyValue.TextValue("9.5")),
        )

        repository.updateObjectType(
            customType.copy(
                properties = listOf(
                    PropertySchema(
                        "prop_score_raw",
                        "Score",
                        PropertyType.NUMBER,
                        config = PropertyConfig(format = "decimal", precision = 1),
                    ),
                ),
            ),
        )

        val reloadedCourse = repository.getObjectById(course.id)
        assertNotNull(reloadedCourse)
        assertEquals(PropertyValue.NumberValue(9.5), reloadedCourse?.properties?.get("prop_score_raw"))

        // Seed 1,000 objects and verify query
        val seededCount = repository.seedBenchmarkObjects("type_book", 1000)
        assertEquals(1000, seededCount)
        val queried = repository.queryObjects("type_book")
        assertEquals(1004, queried.items.size)

        // Export JSON snapshot contains expected fields
        val json = repository.exportWorkspaceJson()
        val parsed = CortixJson.parseToJsonElement(json)
        assertTrue(parsed.toString().contains("Android SQLite"))

        // Reset restores cleanly to initial 4 books
        repository.resetDemoWorkspace()
        assertEquals(4, repository.getTypeCounts()["type_book"])
        assertNull(repository.getObjectById(course.id))
    }
}

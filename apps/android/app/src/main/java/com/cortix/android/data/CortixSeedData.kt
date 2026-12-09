package com.cortix.android.data

import com.cortix.android.domain.CollectionView
import com.cortix.android.domain.ObjectTypeSchema
import com.cortix.android.domain.PropertyConfig
import com.cortix.android.domain.PropertySchema
import com.cortix.android.domain.PropertyType
import com.cortix.android.domain.PropertyValue
import com.cortix.android.domain.SelectOption
import com.cortix.android.domain.SelectOptionColor
import com.cortix.android.domain.SpaceObject
import com.cortix.android.domain.ViewLayout

object CortixSeedData {
    const val DEFAULT_SPACE_ID = "space_default"

    data class SeedBundle(
        val types: List<ObjectTypeSchema>,
        val objects: List<SpaceObject>,
        val views: List<CollectionView>,
    )

    fun create(now: Long = System.currentTimeMillis()): SeedBundle {
        val tagType = ObjectTypeSchema(
            id = "type_tag",
            spaceId = DEFAULT_SPACE_ID,
            name = "Tag",
            pluralName = "Tags",
            icon = "Tag",
            color = "#57534E",
            description = "Cross-cutting labels and topics across your knowledge graph.",
            isSystem = true,
            createdAt = now,
            updatedAt = now,
            properties = listOf(
                PropertySchema(
                    id = "prop_tag_group",
                    name = "Category",
                    type = PropertyType.SELECT,
                    isVisibleInCard = true,
                    config = PropertyConfig(
                        options = listOf(
                            SelectOption("opt_domain", "Domain", SelectOptionColor.BLUE),
                            SelectOption("opt_method", "Methodology", SelectOptionColor.PURPLE),
                            SelectOption("opt_status", "Workflow", SelectOptionColor.AMBER),
                        ),
                    ),
                ),
                PropertySchema(
                    id = "prop_tag_desc",
                    name = "Summary",
                    type = PropertyType.TEXT,
                    isVisibleInCard = true,
                    config = PropertyConfig(placeholder = "What does this tag represent?"),
                ),
            ),
        )

        val pageType = ObjectTypeSchema(
            id = "type_page",
            spaceId = DEFAULT_SPACE_ID,
            name = "Page",
            pluralName = "Pages",
            icon = "FileText",
            color = "#0EA5E9",
            description = "Evergreen notes, essays, and structured thoughts.",
            isSystem = false,
            createdAt = now + 1,
            updatedAt = now + 1,
            properties = listOf(
                PropertySchema(
                    id = "prop_page_stage",
                    name = "Maturity",
                    type = PropertyType.SELECT,
                    isVisibleInCard = true,
                    config = PropertyConfig(
                        options = listOf(
                            SelectOption("opt_seedling", "Seedling", SelectOptionColor.GREEN),
                            SelectOption("opt_budding", "Budding", SelectOptionColor.AMBER),
                            SelectOption("opt_evergreen", "Evergreen", SelectOptionColor.PURPLE),
                        ),
                    ),
                ),
                PropertySchema(
                    id = "prop_page_tags",
                    name = "Tags",
                    type = PropertyType.RELATION,
                    isVisibleInCard = true,
                    config = PropertyConfig(targetTypeId = "type_tag", allowMultiple = true),
                ),
                PropertySchema(
                    id = "prop_page_pinned",
                    name = "Pinned",
                    type = PropertyType.CHECKBOX,
                    isVisibleInCard = false,
                ),
            ),
        )

        val personType = ObjectTypeSchema(
            id = "type_person",
            spaceId = DEFAULT_SPACE_ID,
            name = "Person",
            pluralName = "People",
            icon = "User",
            color = "#8B5CF6",
            description = "Authors, researchers, thinkers, and collaborators.",
            isSystem = false,
            createdAt = now + 2,
            updatedAt = now + 2,
            properties = listOf(
                PropertySchema(
                    id = "prop_person_role",
                    name = "Role",
                    type = PropertyType.TEXT,
                    isVisibleInCard = true,
                    config = PropertyConfig(placeholder = "e.g. Systems Thinker"),
                ),
                PropertySchema(
                    id = "prop_person_field",
                    name = "Disciplines",
                    type = PropertyType.MULTI_SELECT,
                    isVisibleInCard = true,
                    config = PropertyConfig(
                        options = listOf(
                            SelectOption("opt_systems", "Systems", SelectOptionColor.BLUE),
                            SelectOption("opt_design", "Tools for Thought", SelectOptionColor.PURPLE),
                            SelectOption("opt_fiction", "Literature", SelectOptionColor.PINK),
                            SelectOption("opt_science", "Science", SelectOptionColor.GREEN),
                        ),
                    ),
                ),
                PropertySchema(
                    id = "prop_person_active",
                    name = "Follow",
                    type = PropertyType.CHECKBOX,
                    isVisibleInCard = false,
                ),
            ),
        )

        val bookType = ObjectTypeSchema(
            id = "type_book",
            spaceId = DEFAULT_SPACE_ID,
            name = "Book",
            pluralName = "Books",
            icon = "BookOpen",
            color = "#D97706",
            description = "Reading list, structured highlights, and author links.",
            isSystem = false,
            createdAt = now + 3,
            updatedAt = now + 3,
            properties = listOf(
                PropertySchema(
                    id = "prop_book_author",
                    name = "Author",
                    type = PropertyType.RELATION,
                    isVisibleInCard = true,
                    config = PropertyConfig(targetTypeId = "type_person", allowMultiple = true),
                ),
                PropertySchema(
                    id = "prop_book_status",
                    name = "Status",
                    type = PropertyType.SELECT,
                    isVisibleInCard = true,
                    config = PropertyConfig(
                        options = listOf(
                            SelectOption("opt_want", "Want to Read", SelectOptionColor.GRAY),
                            SelectOption("opt_reading", "Reading", SelectOptionColor.AMBER),
                            SelectOption("opt_finished", "Finished", SelectOptionColor.GREEN),
                        ),
                    ),
                ),
                PropertySchema(
                    id = "prop_book_rating",
                    name = "Rating",
                    type = PropertyType.NUMBER,
                    isVisibleInCard = true,
                    config = PropertyConfig(format = "decimal", precision = 1),
                ),
                PropertySchema(
                    id = "prop_book_pubdate",
                    name = "Published",
                    type = PropertyType.DATE,
                    isVisibleInCard = false,
                    config = PropertyConfig(includeTime = false),
                ),
                PropertySchema(
                    id = "prop_book_topics",
                    name = "Topics",
                    type = PropertyType.MULTI_SELECT,
                    isVisibleInCard = true,
                    config = PropertyConfig(
                        options = listOf(
                            SelectOption("opt_topic_pkm", "PKM", SelectOptionColor.BLUE),
                            SelectOption("opt_topic_sys", "Systems Thinking", SelectOptionColor.PURPLE),
                            SelectOption("opt_topic_craft", "Craft", SelectOptionColor.ORANGE),
                            SelectOption("opt_topic_scifi", "Sci-Fi", SelectOptionColor.PINK),
                        ),
                    ),
                ),
                PropertySchema(
                    id = "prop_book_favorite",
                    name = "Favorite",
                    type = PropertyType.CHECKBOX,
                    isVisibleInCard = false,
                ),
                PropertySchema(
                    id = "prop_book_url",
                    name = "Reference URL",
                    type = PropertyType.URL,
                    isVisibleInCard = false,
                    config = PropertyConfig(placeholder = "https://example.com"),
                ),
            ),
        )

        val types = listOf(tagType, pageType, personType, bookType)

        val objects = listOf(
            SpaceObject(
                id = "obj_tag_1",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_tag",
                title = "Object-Oriented PKM",
                icon = "\uD83C\uDFF7\uFE0F",
                properties = mapOf(
                    "prop_tag_group" to PropertyValue.TextValue("opt_method"),
                    "prop_tag_desc" to PropertyValue.TextValue("Organizing notes as typed entities with typed relations."),
                ),
                plainBody = "Core architectural paradigm behind Cortix and Capacities.",
                createdAt = now,
                updatedAt = now,
            ),
            SpaceObject(
                id = "obj_tag_2",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_tag",
                title = "Systems Thinking",
                icon = "\uD83D\uDD78\uFE0F",
                properties = mapOf(
                    "prop_tag_group" to PropertyValue.TextValue("opt_domain"),
                    "prop_tag_desc" to PropertyValue.TextValue("Feedback loops, leverage points, and emergent behavior."),
                ),
                plainBody = "",
                createdAt = now + 1,
                updatedAt = now + 1,
            ),
            SpaceObject(
                id = "obj_page_welcome",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_page",
                title = "Welcome to Cortix — Everything is an Object",
                icon = "\u2728",
                properties = mapOf(
                    "prop_page_stage" to PropertyValue.TextValue("opt_evergreen"),
                    "prop_page_tags" to PropertyValue.StringListValue(listOf("obj_tag_1")),
                    "prop_page_pinned" to PropertyValue.BoolValue(true),
                ),
                plainBody = "# Welcome to Cortix\n\nIn Cortix, every note is a typed Object instead of a loose file in folders.\n\n- Define custom Object Types (Books, Authors, Projects, Ideas)\n- Attach 8 rich Property Types including URLs and cross-type Relations\n- Switch seamlessly between List and Gallery views with local SQLite Filter & Sort\n- Inspect **Referenced By** backlinks on any object detail screen.",
                createdAt = now + 2,
                updatedAt = now + 2,
            ),
            SpaceObject(
                id = "obj_page_evergreen",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_page",
                title = "Why Typed Relations Beat Flat Folders",
                icon = "\uD83D\uDCC4",
                properties = mapOf(
                    "prop_page_stage" to PropertyValue.TextValue("opt_budding"),
                    "prop_page_tags" to PropertyValue.StringListValue(listOf("obj_tag_1", "obj_tag_2")),
                    "prop_page_pinned" to PropertyValue.BoolValue(false),
                ),
                plainBody = "Folders force a single hierarchy. Typed relations let a Book connect to an Author, a Topic, and a Project simultaneously—while surfacing automatic Referenced By links.",
                createdAt = now + 3,
                updatedAt = now + 3,
            ),
            SpaceObject(
                id = "obj_person_donella",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_person",
                title = "Donella Meadows",
                icon = "\uD83D\uDC64",
                properties = mapOf(
                    "prop_person_role" to PropertyValue.TextValue("Environmental Scientist & Systems Thinker"),
                    "prop_person_field" to PropertyValue.StringListValue(listOf("opt_systems", "opt_science")),
                    "prop_person_active" to PropertyValue.BoolValue(true),
                ),
                plainBody = "Lead author of Limits to Growth and Thinking in Systems.",
                createdAt = now + 4,
                updatedAt = now + 4,
            ),
            SpaceObject(
                id = "obj_person_andy",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_person",
                title = "Andy Matuschak",
                icon = "\uD83D\uDC64",
                properties = mapOf(
                    "prop_person_role" to PropertyValue.TextValue("Independent Researcher (Tools for Thought)"),
                    "prop_person_field" to PropertyValue.StringListValue(listOf("opt_design")),
                    "prop_person_active" to PropertyValue.BoolValue(true),
                ),
                plainBody = "Known for Evergreen Notes, Quantum Country, and Orbit.",
                createdAt = now + 5,
                updatedAt = now + 5,
            ),
            SpaceObject(
                id = "obj_person_leguin",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_person",
                title = "Ursula K. Le Guin",
                icon = "\uD83D\uDC64",
                properties = mapOf(
                    "prop_person_role" to PropertyValue.TextValue("Novelist & Essayist"),
                    "prop_person_field" to PropertyValue.StringListValue(listOf("opt_fiction")),
                    "prop_person_active" to PropertyValue.BoolValue(false),
                ),
                plainBody = "Author of The Dispossessed and The Left Hand of Darkness.",
                createdAt = now + 6,
                updatedAt = now + 6,
            ),
            SpaceObject(
                id = "obj_book_systems",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_book",
                title = "Thinking in Systems: A Primer",
                icon = "\uD83D\uDCDA",
                coverImage = "preset:amber",
                properties = mapOf(
                    "prop_book_author" to PropertyValue.StringListValue(listOf("obj_person_donella")),
                    "prop_book_status" to PropertyValue.TextValue("opt_finished"),
                    "prop_book_rating" to PropertyValue.NumberValue(4.9),
                    "prop_book_pubdate" to PropertyValue.TextValue("2008-12-03"),
                    "prop_book_topics" to PropertyValue.StringListValue(listOf("opt_topic_sys")),
                    "prop_book_favorite" to PropertyValue.BoolValue(true),
                ),
                plainBody = "Stocks, flows, feedback loops, and the 12 leverage points to intervene in a system.",
                createdAt = now + 7,
                updatedAt = now + 7,
            ),
            SpaceObject(
                id = "obj_book_dispossessed",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_book",
                title = "The Dispossessed",
                icon = "\uD83D\uDCDA",
                coverImage = "preset:purple",
                properties = mapOf(
                    "prop_book_author" to PropertyValue.StringListValue(listOf("obj_person_leguin")),
                    "prop_book_status" to PropertyValue.TextValue("opt_reading"),
                    "prop_book_rating" to PropertyValue.NumberValue(4.8),
                    "prop_book_pubdate" to PropertyValue.TextValue("1974-05-01"),
                    "prop_book_topics" to PropertyValue.StringListValue(listOf("opt_topic_scifi", "opt_topic_craft")),
                    "prop_book_favorite" to PropertyValue.BoolValue(true),
                ),
                plainBody = "An ambiguous utopia exploring time, freedom, and reciprocity.",
                createdAt = now + 8,
                updatedAt = now + 8,
            ),
            SpaceObject(
                id = "obj_book_notes",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_book",
                title = "How to Take Smart Notes",
                icon = "\uD83D\uDCDA",
                coverImage = "preset:sky",
                properties = mapOf(
                    "prop_book_author" to PropertyValue.StringListValue(listOf("obj_person_andy")),
                    "prop_book_status" to PropertyValue.TextValue("opt_reading"),
                    "prop_book_rating" to PropertyValue.NumberValue(4.3),
                    "prop_book_pubdate" to PropertyValue.TextValue("2017-02-25"),
                    "prop_book_topics" to PropertyValue.StringListValue(listOf("opt_topic_pkm")),
                    "prop_book_favorite" to PropertyValue.BoolValue(false),
                ),
                plainBody = "Slip-box methodology applied to cumulative writing and insight.",
                createdAt = now + 9,
                updatedAt = now + 9,
            ),
            SpaceObject(
                id = "obj_book_steering",
                spaceId = DEFAULT_SPACE_ID,
                typeId = "type_book",
                title = "Steering the Craft",
                icon = "\uD83D\uDCDA",
                coverImage = "preset:pink",
                properties = mapOf(
                    "prop_book_author" to PropertyValue.StringListValue(listOf("obj_person_leguin")),
                    "prop_book_status" to PropertyValue.TextValue("opt_want"),
                    "prop_book_rating" to PropertyValue.NumberValue(4.5),
                    "prop_book_pubdate" to PropertyValue.TextValue("2015-09-01"),
                    "prop_book_topics" to PropertyValue.StringListValue(listOf("opt_topic_craft")),
                    "prop_book_favorite" to PropertyValue.BoolValue(false),
                ),
                plainBody = "A twenty-first-century guide to sailing the sea of story.",
                createdAt = now + 10,
                updatedAt = now + 10,
            ),
        )

        val views = types.flatMap { type ->
            listOf(
                CollectionView(
                    id = "view_${type.id}_all",
                    typeId = type.id,
                    name = "All",
                    layout = ViewLayout.LIST,
                ),
                CollectionView(
                    id = "view_${type.id}_gallery",
                    typeId = type.id,
                    name = "Cards",
                    layout = ViewLayout.GALLERY,
                ),
            )
        }

        return SeedBundle(types = types, objects = objects, views = views)
    }
}

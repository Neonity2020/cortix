package com.cortix.android.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NoteLinkParserTest {

    @Test
    fun extractUniqueNoteLinks_detectsHttpsHttpAndBareWwwUrls() {
        val input = "Visit https://capacities.io, http://localhost:5173 or www.github.com/Neonity2020/cortix."
        val links = extractUniqueNoteLinks(input)
        assertEquals(
            listOf(
                "https://capacities.io/",
                "http://localhost:5173/",
                "https://www.github.com/Neonity2020/cortix",
            ),
            links.map { it.href },
        )
    }

    @Test
    fun parseNoteLinks_supportsMarkdownLinksAndCustomLabels() {
        val segments = parseNoteLinks("Read [Kotlin Docs](https://kotlinlang.org/docs) today.")
        assertEquals(
            listOf(
                NoteTextSegment.Text("Read "),
                NoteTextSegment.Link(
                    label = "Kotlin Docs",
                    href = "https://kotlinlang.org/docs",
                    raw = "[Kotlin Docs](https://kotlinlang.org/docs)",
                ),
                NoteTextSegment.Text(" today."),
            ),
            segments,
        )
    }

    @Test
    fun extractUniqueNoteLinks_preservesBalancedParensAndTrimsCjkPunctuation() {
        val input = "参考 https://en.wikipedia.org/wiki/Kotlin_(programming_language)，以及 https://example.com。"
        val links = extractUniqueNoteLinks(input)
        assertEquals(
            listOf(
                "https://en.wikipedia.org/wiki/Kotlin_(programming_language)",
                "https://example.com/",
            ),
            links.map { it.href },
        )
    }

    @Test
    fun parseNoteLinks_rejectsUnsafeSchemes() {
        val input = "Bad [click](javascript:alert(1)) or data:text/html,<script>"
        assertTrue(extractUniqueNoteLinks(input).isEmpty())
        assertEquals(listOf(NoteTextSegment.Text(input)), parseNoteLinks(input))
    }

    @Test
    fun extractUniqueNoteLinks_deduplicatesByNormalizedHref() {
        val input = "See https://example.com and again https://example.com/"
        val links = extractUniqueNoteLinks(input)
        assertEquals(1, links.size)
        assertEquals("https://example.com/", links.first().href)
    }
}

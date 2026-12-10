package com.cortix.android.domain

sealed interface NoteTextSegment {
    data class Text(val text: String) : NoteTextSegment
    data class Link(val label: String, val href: String, val raw: String) : NoteTextSegment
}

data class NoteLinkItem(
    val label: String,
    val href: String,
    val raw: String,
)

private val COMBINED_LINK_REGEX = Regex(
    """\[([^\]\n]+)\]\(([^)\s]+)\)|(https?://[^\s<>"'\u4E00-\u9FFF\u3000-\u303F\uFF00-\uFFEF]+)|(www\.[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+[^\s<>"'\u4E00-\u9FFF\u3000-\u303F\uFF00-\uFFEF]*)""",
)

private val SIMPLE_TRAILING_PUNCT = setOf(
    '.',
    ',',
    ';',
    ':',
    '!',
    '?',
    '\'',
    '"',
    '。',
    '，',
    '；',
    '：',
    '！',
    '？',
    '）',
    '】',
    '》',
    '」',
    '』',
    '、',
)

private fun trimTrailingPunctuation(candidate: String): Pair<String, String> {
    var end = candidate.length
    while (end > 0) {
        val ch = candidate[end - 1]
        if (ch in SIMPLE_TRAILING_PUNCT) {
            end -= 1
            continue
        }
        if (ch == ')') {
            val slice = candidate.substring(0, end)
            if (slice.count { it == ')' } > slice.count { it == '(' }) {
                end -= 1
                continue
            }
        }
        if (ch == ']') {
            val slice = candidate.substring(0, end)
            if (slice.count { it == ']' } > slice.count { it == '[' }) {
                end -= 1
                continue
            }
        }
        break
    }
    return candidate.substring(0, end) to candidate.substring(end)
}

fun parseNoteLinks(text: String): List<NoteTextSegment> {
    if (text.isEmpty()) return emptyList()

    val segments = mutableListOf<NoteTextSegment>()
    fun appendText(chunk: String) {
        if (chunk.isEmpty()) return
        val last = segments.lastOrNull()
        if (last is NoteTextSegment.Text) {
            segments[segments.lastIndex] = NoteTextSegment.Text(last.text + chunk)
        } else {
            segments.add(NoteTextSegment.Text(chunk))
        }
    }

    var lastIndex = 0
    for (match in COMBINED_LINK_REGEX.findAll(text)) {
        val start = match.range.first
        val fullMatch = match.value

        if (start > lastIndex) {
            appendText(text.substring(lastIndex, start))
        }

        val mdLabel = match.groupValues[1]
        val mdRawUrl = match.groupValues[2]
        val bareUrl = match.groupValues[3].ifEmpty { match.groupValues[4] }

        if (mdLabel.isNotEmpty() && mdRawUrl.isNotEmpty()) {
            val normalized = normalizeUrl(mdRawUrl)
            if (normalized != null) {
                segments.add(NoteTextSegment.Link(label = mdLabel, href = normalized, raw = fullMatch))
            } else {
                appendText(fullMatch)
            }
        } else if (bareUrl.isNotEmpty()) {
            val (clean, trailing) = trimTrailingPunctuation(bareUrl)
            val normalized = if (clean.isNotEmpty()) normalizeUrl(clean) else null
            if (normalized != null) {
                segments.add(
                    NoteTextSegment.Link(
                        label = formatUrlDisplay(normalized),
                        href = normalized,
                        raw = clean,
                    ),
                )
                appendText(trailing)
            } else {
                appendText(fullMatch)
            }
        }

        lastIndex = match.range.last + 1
    }

    if (lastIndex < text.length) {
        appendText(text.substring(lastIndex))
    }

    return segments
}

fun extractUniqueNoteLinks(text: String): List<NoteLinkItem> {
    val seen = LinkedHashSet<String>()
    val items = mutableListOf<NoteLinkItem>()
    for (seg in parseNoteLinks(text)) {
        if (seg !is NoteTextSegment.Link) continue
        if (seen.add(seg.href)) {
            items.add(NoteLinkItem(label = seg.label, href = seg.href, raw = seg.raw))
        }
    }
    return items
}

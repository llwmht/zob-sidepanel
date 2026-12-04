package io.github.llwmht.sidepanel

import org.xml.sax.Attributes
import org.xml.sax.InputSource
import org.xml.sax.SAXException
import org.xml.sax.helpers.DefaultHandler
import java.io.StringReader
import java.net.URI
import java.util.GregorianCalendar
import java.util.Locale
import java.util.TimeZone
import javax.xml.parsers.SAXParserFactory

class FeedException(message: String) : Exception(message)

data class FeedItem(
    val id: String, val title: String, val link: String, val published: Long?, // epoch ms or null
    val summary: String, // plain text, <= 300 chars, whitespace collapsed
    val content: String?, // raw HTML of the full article when the feed carries it, else null
    val image: String?, // absolute http(s) URL
)

data class Feed(val title: String, val items: List<FeedItem>) // newest first (null dates last), at most 30

private const val MAX_ITEMS = 30
private const val MAX_SUMMARY = 300
private const val MAX_DEPTH = 100 // bounds the recursive walks; real feeds nest a dozen levels at most
private const val MAX_IMG_SCAN = 50_000 // chars searched for a first <img>
private const val MAX_PLAIN = 20_000 // chars of an element read for a title or summary
private const val MAX_TEXT = 8_000_000 // characters of text one parse collects (the tree holds each twice)

/** A parsed element: local name (namespaces are matched leniently by local name), attributes by local name. */
private class Node(val name: String, val attrs: Map<String, String>, val uri: String = "") {
    val children = ArrayList<Node>()
    val text = StringBuilder()
    fun child(n: String) = children.firstOrNull { it.name == n }
    fun descendants(): Sequence<Node> = children.asSequence().flatMap { sequenceOf(it) + it.descendants() }
    /** Children as markup; text runs are "#text" children so mixed content keeps its order. */
    fun markup(): String = children.joinToString("") { c ->
        if (c.name == "#text") return@joinToString escape(c.text.toString())
        val a = c.attrs.entries.joinToString("") { " ${it.key}=\"${it.value.replace("\"", "&quot;")}\"" }
        "<${c.name}$a>${c.markup()}</${c.name}>"
    }
}

private fun escape(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

private class TreeHandler : DefaultHandler() {
    var root: Node? = null
    var tooLarge = false
    private var total = 0L
    private val stack = ArrayList<Node>()
    override fun resolveEntity(publicId: String?, systemId: String?) = InputSource(StringReader(""))
    override fun startElement(uri: String?, localName: String?, qName: String?, atts: Attributes) {
        val name = localName?.takeIf { it.isNotEmpty() } ?: qName.orEmpty().substringAfter(':')
        val a = HashMap<String, String>()
        for (i in 0 until atts.length) a[atts.getLocalName(i).ifEmpty { atts.getQName(i).substringAfter(':') }] = atts.getValue(i)
        if (stack.size >= MAX_DEPTH) throw SAXException("Too deep")
        val n = Node(name, a, uri.orEmpty())
        if (stack.isEmpty()) root = n else stack.last().children.add(n)
        stack.add(n)
    }
    override fun endElement(uri: String?, localName: String?, qName: String?) { stack.removeAt(stack.size - 1) }
    override fun characters(ch: CharArray, start: Int, length: Int) {
        val n = stack.lastOrNull() ?: return
        total += length
        if (total > MAX_TEXT) { tooLarge = true; throw SAXException("Too large") }
        n.text.append(ch, start, length)
        val last = n.children.lastOrNull()?.takeIf { it.name == "#text" } ?: Node("#text", emptyMap()).also { n.children.add(it) }
        last.text.append(ch, start, length)
    }
}

private val ENTITIES = mapOf("amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to " ")
private val ENTITY = Regex("&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);")
private val BLOCK_TAGS = setOf("p", "br", "div", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "td", "table", "blockquote")
private val IMG = Regex("<img\\b[^>]{0,1000}?\\ssrc\\s*=\\s*[\"']([^\"']+)[\"']", RegexOption.IGNORE_CASE)

private fun decodeEntities(s: String) = ENTITY.replace(s) { m ->
    val e = m.groupValues[1]
    when {
        e[0] != '#' -> ENTITIES[e] ?: LATIN[e]?.let { String(Character.toChars(it)) } ?: m.value
        else -> (if (e[1] == 'x' || e[1] == 'X') e.substring(2).toIntOrNull(16) else e.substring(1).toIntOrNull())
            ?.takeIf { it in 1..0x10FFFF }?.let { String(Character.toChars(it)) } ?: m.value
    }
}

/** Drops tags (block tags become a space) and script/style bodies in one forward pass: an unmatched "<" costs nothing extra. */
private fun stripTags(s: String): String {
    val out = StringBuilder(s.length)
    var noClose = emptySet<String>() // script/style with no closing tag later: the rest is plain text
    var i = 0
    while (i < s.length) {
        if (s[i] != '<') { out.append(s[i++]); continue }
        val j = s.indexOf('>', i)
        if (j < 0) { out.append(s, i, s.length); break }
        val closing = s.startsWith("/", i + 1)
        val name = s.substring(i + (if (closing) 2 else 1), j).takeWhile { it.isLetterOrDigit() }.lowercase(Locale.US)
        i = j + 1
        if (!closing && (name == "script" || name == "style") && name !in noClose) {
            val end = s.indexOf("</$name", i, ignoreCase = true)
            val gt = if (end < 0) -1 else s.indexOf('>', end)
            if (gt < 0) noClose = noClose + name else { i = gt + 1; out.append(' ') }
        } else if (name in BLOCK_TAGS) out.append(' ')
    }
    return out.toString()
}

/** HTML or text to one line of plain text (reads at most MAX_PLAIN chars). */
private fun plain(html: String) =
    decodeEntities(stripTags(html.take(MAX_PLAIN))).replace(Regex("\\s+"), " ").trim()

private fun resolve(ref: String, base: String): String? = try {
    val r = decodeEntities(ref).trim()
    URI(r.replace(" ", "%20")).let { if (it.isAbsolute) it else URI(base).resolve(it) }
        .takeIf { it.scheme.equals("http", true) || it.scheme.equals("https", true) }?.toString()
} catch (e: Exception) { null }

private val LATIN = mapOf("nbsp" to 160, "copy" to 169, "reg" to 174, "eacute" to 233, "egrave" to 232, "ecirc" to 234,
    "agrave" to 224, "acirc" to 226, "ccedil" to 231, "ocirc" to 244, "ucirc" to 251, "ugrave" to 249, "icirc" to 238,
    "iuml" to 239, "euml" to 235, "rsquo" to 8217, "lsquo" to 8216, "rdquo" to 8221, "ldquo" to 8220, "hellip" to 8230,
    "mdash" to 8212, "ndash" to 8211, "laquo" to 171, "raquo" to 187, "euro" to 8364, "deg" to 176, "middot" to 183,
    "trade" to 8482, "bull" to 8226, "Eacute" to 201, "Egrave" to 200, "Ecirc" to 202, "Agrave" to 192, "Acirc" to 194,
    "Ccedil" to 199, "Ocirc" to 212, "Ucirc" to 219, "Icirc" to 206, "oelig" to 339, "OElig" to 338, "aelig" to 230,
    "AElig" to 198, "uuml" to 252, "ouml" to 246, "auml" to 228, "szlig" to 223)
private val XML_ENTITIES = setOf("amp", "lt", "gt", "quot", "apos")

/** Real feeds use HTML entities XML does not know; they must not fail the parse. CDATA stays as it is. One forward pass. */
private fun fixEntities(text: String): String {
    val out = StringBuilder(text.length + 16)
    var i = 0
    while (i < text.length) {
        val c = text[i]
        if (c == '<' && text.startsWith("<![CDATA[", i)) {
            val end = text.indexOf("]]>", i)
            val stop = if (end < 0) text.length else end + 3
            out.append(text, i, stop); i = stop
        } else if (c == '&' && i + 1 < text.length && text[i + 1].isLetter()) {
            var j = i + 1
            while (j < text.length && j - i <= 32 && text[j].let { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' }) j++
            if (j >= text.length || text[j] != ';' || j - i > 32) { out.append(c); i++; continue }
            val name = text.substring(i + 1, j)
            when {
                name in XML_ENTITIES -> out.append(text, i, j + 1)
                else -> out.append(LATIN[name]?.let { "&#$it;" } ?: "&amp;$name;")
            }
            i = j + 1
        } else { out.append(c); i++ }
    }
    return out.toString()
}

private fun secureParse(text: String): Node {
    // Real feeds declare no entities; declared ones can expand without bound (billion laughs).
    if (text.contains("<!ENTITY")) throw FeedException("Not a feed")
    val f = SAXParserFactory.newInstance()
    f.isNamespaceAware = true
    // Each feature is best effort: Android's parser knows fewer of them than Xerces, and ignores external DTDs anyway.
    for ((k, v) in listOf(
        "http://javax.xml.XMLConstants/feature/secure-processing" to true,
        "http://xml.org/sax/features/external-general-entities" to false,
        "http://xml.org/sax/features/external-parameter-entities" to false,
        "http://apache.org/xml/features/nonvalidating/load-external-dtd" to false,
    )) try { f.setFeature(k, v) } catch (e: Exception) { /* unsupported here */ }
    val h = TreeHandler()
    try {
        val r = f.newSAXParser().xmlReader
        r.contentHandler = h
        r.entityResolver = h
        r.parse(InputSource(StringReader(fixEntities(text).trimStart('\uFEFF', ' ', '\r', '\n', '\t'))))
    } catch (e: Exception) { throw FeedException(if (h.tooLarge) "Too large" else "Not a feed") }
    return h.root ?: throw FeedException("Not a feed")
}

fun parseFeed(text: String, baseUrl: String): Feed {
    val root = secureParse(text)
    if (root.name !in setOf("rss", "feed", "RDF")) throw FeedException("Not a feed")
    val head = root.child("channel") ?: root
    val items = root.descendants().filter { it.name == "item" || it.name == "entry" }
        .mapNotNull { item(it, baseUrl) }.toList()
        .sortedByDescending { it.published ?: Long.MIN_VALUE } // stable: ties and undated keep feed order
        .take(MAX_ITEMS)
    return Feed(plain(head.child("title")?.text?.toString().orEmpty()), items)
}

private fun item(n: Node, baseUrl: String): FeedItem? {
    fun txt(vararg names: String) = names.firstNotNullOfOrNull { nm -> n.children.firstOrNull { it.name == nm && it.attrs["url"] == null && !it.uri.contains("mrss") }?.text?.toString()?.trim()?.takeIf { it.isNotEmpty() } }
    val title = plain(txt("title").orEmpty())
    val linkEl = n.children.filter { it.name == "link" }
    val rawLink = linkEl.firstOrNull { it.attrs["href"] != null && (it.attrs["rel"] ?: "alternate") == "alternate" }?.attrs?.get("href")
        ?: linkEl.firstNotNullOfOrNull { it.text.toString().trim().takeIf { t -> t.isNotEmpty() } }
        ?: linkEl.firstNotNullOfOrNull { it.attrs["href"] }
    val link = rawLink?.let { resolve(it, baseUrl) }.orEmpty()
    if (title.isEmpty() && link.isEmpty()) return null
    val published = txt("pubDate", "published", "updated", "date", "issued")?.let { parseFeedDate(it) }
    val atomContent = n.children.firstOrNull { it.name == "content" && it.attrs["url"] == null }
    val type = atomContent?.attrs?.get("type")
    val atomHtml = when (type) {
        "xhtml" -> atomContent.markup()
        "html", "text/html" -> atomContent.text.toString()
        else -> null
    }
    val content = (txt("encoded") ?: atomHtml?.trim())?.takeIf { it.isNotEmpty() }
    val description = txt("description", "summary") ?: atomHtml ?: atomContent?.text?.toString()
    var summary = plain(description ?: content.orEmpty()).ifEmpty { plain(content.orEmpty()) }
    if (summary.length > MAX_SUMMARY) summary = summary.take(MAX_SUMMARY - 1).trimEnd() + "…"
    val base = link.ifEmpty { baseUrl }
    val image = n.descendants().firstNotNullOfOrNull { c ->
        val url = c.attrs["url"] ?: return@firstNotNullOfOrNull null
        val t = c.attrs["type"].orEmpty()
        when (c.name) {
            "thumbnail" -> url
            "content" -> if (c.attrs["medium"] == "image" || t.startsWith("image/")) url else null
            "enclosure" -> if (t.startsWith("image/")) url else null
            else -> null
        }
    }?.let { resolve(it, base) }
        ?: listOfNotNull(content, description).firstNotNullOfOrNull { IMG.find(it.take(MAX_IMG_SCAN))?.groupValues?.get(1) }?.let { resolve(it, base) }
    val id = txt("guid", "id") ?: link.ifEmpty { "$title|$published" }
    return FeedItem(id, title, link, published, summary, content, image)
}

private val MONTHS = listOf("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
private val ZONES = mapOf("gmt" to 0, "ut" to 0, "utc" to 0, "z" to 0, "est" to -5, "edt" to -4, "cst" to -6, "cdt" to -5,
    "mst" to -7, "mdt" to -6, "pst" to -8, "pdt" to -7, "wet" to 0, "west" to 1, "cet" to 1, "cest" to 2, "met" to 1,
    "mest" to 2, "bst" to 1, "eet" to 2, "eest" to 3)
private val RFC822 = Regex("^(?:[A-Za-z]{3,9},?\\s*)?(\\d{1,2})\\s+([A-Za-z]{3})[A-Za-z]*\\s+(\\d{2,4})\\s+(\\d{1,2}):(\\d{2})(?::(\\d{2}))?\\s*([A-Za-z]+|[+-]\\d{4})?$")
private val ISO = Regex("^(\\d{4})-(\\d{2})-(\\d{2})(?:[Tt ](\\d{2}):(\\d{2})(?::(\\d{2}))?(?:[.,]\\d+)?\\s*([Zz]|[+-]\\d{2}(?::?\\d{2})?)?)?$")

private fun offsetMs(z: String?): Long = when {
    z.isNullOrEmpty() -> 0L
    z[0] == '+' || z[0] == '-' -> {
        val d = z.substring(1).replace(":", "")
        val h = d.take(2).toInt(); val m = if (d.length > 2) d.substring(2).toInt() else 0
        (if (z[0] == '-') -1 else 1) * (h * 60L + m) * 60_000
    }
    else -> (ZONES[z.lowercase(Locale.US)] ?: 0) * 3_600_000L // an unknown zone name reads as UTC
}

private fun utcMs(y: Int, mo: Int, d: Int, h: Int, mi: Int, s: Int, offset: Long): Long? {
    if (mo !in 0..11 || d !in 1..31 || h > 23 || mi > 59 || s > 60) return null
    val c = GregorianCalendar(TimeZone.getTimeZone("UTC"), Locale.US)
    c.clear()
    c.set(y, mo, d, h, mi, s)
    return c.timeInMillis - offset
}

/** RFC 822/1123 and ISO 8601; null when [s] is neither. */
fun parseFeedDate(s: String): Long? {
    val t = s.trim()
    RFC822.matchEntire(t)?.let { m ->
        val mo = MONTHS.indexOf(m.groupValues[2].lowercase(Locale.US)).takeIf { it >= 0 } ?: return null
        var y = m.groupValues[3].toInt()
        if (m.groupValues[3].length == 2) y += if (y < 50) 2000 else 1900
        val off = offsetMs(m.groupValues[7])
        return utcMs(y, mo, m.groupValues[1].toInt(), m.groupValues[4].toInt(), m.groupValues[5].toInt(),
            m.groupValues[6].ifEmpty { "0" }.toInt(), off)
    }
    ISO.matchEntire(t)?.let { m ->
        val off = offsetMs(m.groupValues[7].uppercase(Locale.US))
        return utcMs(m.groupValues[1].toInt(), m.groupValues[2].toInt() - 1, m.groupValues[3].toInt(),
            m.groupValues[4].ifEmpty { "0" }.toInt(), m.groupValues[5].ifEmpty { "0" }.toInt(),
            m.groupValues[6].ifEmpty { "0" }.toInt(), off)
    }
    return null
}

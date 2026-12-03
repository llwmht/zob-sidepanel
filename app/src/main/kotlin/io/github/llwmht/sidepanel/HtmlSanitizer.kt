package io.github.llwmht.sidepanel

import java.net.URI

private val KEEP = setOf("p", "br", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "em", "strong", "b", "i",
    "figure", "figcaption", "img", "a")
private val DROP = setOf("script", "style", "iframe", "object", "embed", "form", "svg", "math", "template", "noscript")
private val INLINE = setOf("em", "strong", "b", "i", "a")
// Unknown blocks are unwrapped, but still separate their text (a <br> between): div-per-paragraph feeds stay readable.
private val BREAKS = setOf("div", "section", "article", "header", "footer", "main", "aside", "nav", "table", "tr", "dl",
    "dt", "dd", "center", "pre")
private const val MAX_NEST = 50 // deeper kept elements are unwrapped; real articles nest a handful
private const val MAX_REF = 32 // longest character reference looked at
private const val MAX_URLS = 2_000 // URLs checked per article; a hostile one cannot cost a URI parse per tag
private val NAMED = mapOf("amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to "\u00a0",
    "Tab" to "\t", "NewLine" to "\n", "colon" to ":")

private class Tag(val name: String, val closing: Boolean, val attrs: Map<String, String>, val end: Int)

/**
 * Untrusted article HTML to a small safe subset. One forward pass; the output is rebuilt from our own tag literals,
 * checked URLs and re-escaped text, never copied markup. Input ending inside a tag, comment or dropped element
 * drops the rest, as browsers do, so no search ever restarts.
 */
fun sanitizeHtml(html: String, baseUrl: String): String {
    val s = html
    val n = s.length
    val out = StringBuilder(n / 2)
    val open = ArrayList<String>()
    val urls = UrlCheck(baseUrl)
    var afterText = false // the last thing written was text, not a block tag or <br>
    var breakDue = false // an unknown block ended some text: a <br> goes before the next text or image
    var i = 0
    while (i < n) {
        val lt = s.indexOf('<', i)
        if (lt != i) {
            val to = if (lt < 0) n else lt
            val text = hasText(s, i, to)
            if (text && breakDue) { out.append("<br>"); breakDue = false }
            appendText(s, i, to, out)
            if (text) afterText = true
            if (lt < 0) break
            i = lt
        }
        val c = if (i + 1 < n) s[i + 1] else ' '
        when {
            s.startsWith("<!--", i) -> i = after(s, "-->", i + 2)
            s.startsWith("<![CDATA[", i) -> i = after(s, "]]>", i + 9)
            c == '!' || c == '?' || (c == '/' && !(i + 2 < n && isLetter(s[i + 2]))) -> i = after(s, ">", i + 1)
            c == '/' || isLetter(c) -> {
                val t = readTag(s, i) ?: break
                i = t.end
                val name = if (t.name == "h1") "h2" else t.name
                if (name in BREAKS) {
                    if (afterText) breakDue = true
                    afterText = false
                } else if (t.closing) {
                    val k = open.lastIndexOf(name)
                    if (k >= 0) {
                        while (open.size > k) out.append("</").append(open.removeAt(open.size - 1)).append('>')
                        if (name !in INLINE) { afterText = false; breakDue = false }
                    }
                } else if (name in DROP && name != "embed") {
                    i = skipElement(s, name, i)
                } else if (name in KEEP) {
                    if (name == "img") {
                        if (breakDue) { out.append("<br>"); breakDue = false }
                        afterText = true
                    } else if (name !in INLINE) { afterText = false; breakDue = false }
                    openTag(name, t.attrs, urls, out, open)
                }
            }
            else -> { out.append("&lt;"); i++ }
        }
    }
    while (open.isNotEmpty()) out.append("</").append(open.removeAt(open.size - 1)).append('>')
    return out.toString()
}

private fun openTag(name: String, attrs: Map<String, String>, urls: UrlCheck, out: StringBuilder, open: MutableList<String>) {
    when (name) {
        "br" -> out.append("<br>")
        "img" -> {
            out.append("<img")
            urls.safe(attrs["src"])?.let { out.append(" src=\""); appendEscaped(it, out); out.append('"') }
            attrs["alt"]?.let { out.append(" alt=\""); appendText(it, 0, it.length, out); out.append('"') }
            out.append('>')
        }
        else -> {
            if (open.size >= MAX_NEST) return
            if ((name == "p" || name == "li") && open.lastOrNull() == name) out.append("</").append(open.removeAt(open.size - 1)).append('>')
            if (name == "a") {
                val href = urls.safe(attrs["href"]) ?: return // a link we cannot keep leaves its text
                out.append("<a href=\""); appendEscaped(href, out); out.append("\">")
            } else out.append('<').append(name).append('>')
            open.add(name)
        }
    }
}

private fun isLetter(c: Char) = c in 'a'..'z' || c in 'A'..'Z'
private fun isSpace(c: Char) = c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\u000c'

private fun hasText(s: String, from: Int, to: Int): Boolean {
    for (k in from until to) if (!isSpace(s[k])) return true
    return false
}

/** Index just past [end] found from [from], or the input's end when it never comes. */
private fun after(s: String, end: String, from: Int) = s.indexOf(end, from).let { if (it < 0) s.length else it + end.length }

/** Past the end tag of a dropped element (content and all); the input's end when it has none. */
// shortcut: no nesting count, so <svg><svg></svg>x</svg> leaves "x" as text (escaped, harmless); count if it shows up.
private fun skipElement(s: String, name: String, from: Int): Int {
    var j = from
    while (true) {
        j = s.indexOf("</$name", j, ignoreCase = true)
        if (j < 0) return s.length
        val d = j + 2 + name.length
        if (d >= s.length) return s.length
        if (isSpace(s[d]) || s[d] == '/' || s[d] == '>') return readTag(s, j)?.end ?: s.length
        j = d
    }
}

/** Tokenizes the tag at s[start] == '<' as browsers do; null when the input ends inside it. Keeps src, href, alt. */
private fun readTag(s: String, start: Int): Tag? {
    val n = s.length
    val closing = s[start + 1] == '/'
    var i = start + if (closing) 2 else 1
    val nameStart = i
    while (i < n && !isSpace(s[i]) && s[i] != '/' && s[i] != '>') i++
    if (i >= n) return null
    val name = s.substring(nameStart, i).lowercase()
    val attrs = HashMap<String, String>(4)
    while (true) {
        while (i < n && (isSpace(s[i]) || s[i] == '/')) i++
        if (i >= n) return null
        if (s[i] == '>') return Tag(name, closing, attrs, i + 1)
        val keyStart = i++ // a first '=' belongs to the name
        while (i < n && !isSpace(s[i]) && s[i] != '/' && s[i] != '>' && s[i] != '=') i++
        val keyEnd = i
        while (i < n && isSpace(s[i])) i++
        var vStart = i
        var vEnd = i
        if (i < n && s[i] == '=') {
            i++
            while (i < n && isSpace(s[i])) i++
            if (i >= n) return null
            val q = s[i]
            if (q == '"' || q == '\'') {
                val e = s.indexOf(q, i + 1)
                if (e < 0) return null
                vStart = i + 1; vEnd = e; i = e + 1
            } else {
                vStart = i
                while (i < n && !isSpace(s[i]) && s[i] != '>') i++
                vEnd = i
            }
        }
        if (keyEnd - keyStart <= 4) {
            val key = s.substring(keyStart, keyEnd).lowercase()
            if (key == "src" || key == "href" || key == "alt") attrs.putIfAbsent(key, s.substring(vStart, vEnd))
        }
    }
}

/** The character reference at s[at] == '&': (end, value), value null for a well-formed name we do not know; null if malformed. */
private fun ref(s: String, at: Int, to: Int): Pair<Int, String?>? {
    val num = at + 1 < to && s[at + 1] == '#'
    val hex = num && at + 2 < to && (s[at + 2] == 'x' || s[at + 2] == 'X')
    val start = at + 1 + (if (hex) 2 else if (num) 1 else 0)
    var k = start
    val limit = minOf(to, at + MAX_REF)
    while (k < limit && s[k].let {
            if (hex) it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' else if (num) it in '0'..'9' else isLetter(it) || it in '0'..'9'
        }) k++
    if (k == start || k >= limit || s[k] != ';' || (!num && !isLetter(s[start]))) return null
    val body = s.substring(start, k)
    if (!num) return k + 1 to NAMED[body]
    val cp = body.toIntOrNull(if (hex) 16 else 10)
    return k + 1 to if (cp == null || cp == 0 || cp > 0x10FFFF || cp in 0xD800..0xDFFF) "�" else String(Character.toChars(cp))
}

private fun appendEscaped(c: Char, out: StringBuilder) {
    when (c) {
        '&' -> out.append("&amp;"); '<' -> out.append("&lt;"); '>' -> out.append("&gt;"); '"' -> out.append("&quot;")
        else -> out.append(c)
    }
}

private fun appendEscaped(v: String, out: StringBuilder) { for (c in v) appendEscaped(c, out) }

/** Text or alt: references decoded then re-escaped; a well-formed name we do not know is left for the browser (it is only a character). */
private fun appendText(s: String, from: Int, to: Int, out: StringBuilder) {
    var i = from
    while (i < to) {
        val r = if (s[i] == '&') ref(s, i, to) else null
        when {
            r == null -> appendEscaped(s[i++], out)
            r.second == null -> { out.append(s, i, r.first); i = r.first }
            else -> { appendEscaped(r.second!!, out); i = r.first }
        }
    }
}

private fun decode(v: String): String {
    val out = StringBuilder(v.length)
    var i = 0
    while (i < v.length) {
        val r = if (v[i] == '&') ref(v, i, v.length) else null
        if (r?.second == null) out.append(v[i++]) else { out.append(r.second); i = r.first }
    }
    return out.toString()
}

/** Link and image URLs: absolute http(s) with an authority (underscores allowed in hosts), else null. */
private class UrlCheck(baseUrl: String) {
    // "https://h" + "x" gives "https://hx" on some runtimes: a base without a path gets "/"
    private val base = try { URI(baseUrl).let { if (it.rawPath.isNullOrEmpty()) it.resolve("/") else it } } catch (e: Exception) { null }
    private var left = MAX_URLS

    /** Like browsers: outer spaces and controls trimmed, tabs and newlines removed. */
    fun safe(raw: String?): String? {
        if (raw == null || left-- <= 0) return null
        val v = decode(raw).trim { it <= ' ' }.filter { it != '\t' && it != '\n' && it != '\r' }.replace(" ", "%20")
        if (v.isEmpty()) return null
        return try {
            val u = URI(v).let { if (it.isAbsolute) it else base?.resolve(it) ?: return null }
            u.toString().takeIf { (u.scheme.equals("http", true) || u.scheme.equals("https", true)) && !u.rawAuthority.isNullOrEmpty() }
        } catch (e: Exception) {
            null
        }
    }
}

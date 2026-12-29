package io.github.llwmht.sidepanel

/** Persists one count. The Android store must write synchronously so it survives a sudden death. */
interface CountStore {
    var unfinished: Int
}

/**
 * Safe mode when the last [MAX] starts in a row never became healthy. On Android 7 the WebView runs in the app
 * process, so renderer crashes and OOM kills never reach a crash handler; counting the starts "not yet healthy"
 * catches them all. One alone is no proof: a power cut or an update during the start looks the same, and nobody may
 * be there to press "Try again". Safe mode stays until reset().
 */
class StartGuard(private val store: CountStore) {
    /** True when the current start was counted (a normal start), false in safe mode. */
    private var counted = false

    /** Returns true when this start must be in safe mode. */
    fun begin(): Boolean {
        counted = store.unfinished < MAX
        if (counted) store.unfinished++
        return !counted
    }

    /**
     * The activity is being destroyed in an orderly way (recreate, config change) before it was
     * confirmed healthy. That is not a failed start; safe mode, if active, stays.
     */
    fun stopOrderly() {
        if (counted && store.unfinished > 0) store.unfinished--
        counted = false
    }

    fun confirmHealthy() {
        store.unfinished = 0
        counted = false
    }

    fun reset() {
        store.unfinished = 0
    }

    private companion object {
        const val MAX = 2
    }
}

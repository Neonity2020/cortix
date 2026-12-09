package com.cortix.android.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class AppLocale(val code: String) {
    EN("en"),
    ZH("zh");

    companion object {
        fun fromCode(code: String?): AppLocale = if (code == "zh") ZH else EN
    }
}

data class AppSettings(
    val locale: AppLocale = AppLocale.EN,
    val spaceName: String = DEFAULT_SPACE_NAME,
    val spaceSubtitle: String = DEFAULT_SPACE_SUBTITLE,
    val showQueryStats: Boolean = true,
) {
    companion object {
        const val DEFAULT_SPACE_NAME = "Cortix"
        const val DEFAULT_SPACE_SUBTITLE = "Personal Object Space"
    }
}

class SettingsRepository(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val _settings = MutableStateFlow(read())
    val settings: StateFlow<AppSettings> = _settings.asStateFlow()

    private fun read(): AppSettings {
        val locale = AppLocale.fromCode(prefs.getString(KEY_LOCALE, AppLocale.EN.code))
        val name = prefs.getString(KEY_SPACE_NAME, null)
            ?.takeIf { it.isNotBlank() }
            ?: AppSettings.DEFAULT_SPACE_NAME
        val subtitle = prefs.getString(KEY_SPACE_SUBTITLE, null)
            ?: AppSettings.DEFAULT_SPACE_SUBTITLE
        val showStats = prefs.getBoolean(KEY_SHOW_STATS, true)
        return AppSettings(
            locale = locale,
            spaceName = name,
            spaceSubtitle = subtitle,
            showQueryStats = showStats,
        )
    }

    private fun save(next: AppSettings) {
        prefs.edit()
            .putString(KEY_LOCALE, next.locale.code)
            .putString(KEY_SPACE_NAME, next.spaceName)
            .putString(KEY_SPACE_SUBTITLE, next.spaceSubtitle)
            .putBoolean(KEY_SHOW_STATS, next.showQueryStats)
            .apply()
        _settings.value = next
    }

    fun setLocale(locale: AppLocale) = save(_settings.value.copy(locale = locale))

    fun setSpaceName(name: String) = save(_settings.value.copy(spaceName = name))

    fun setSpaceSubtitle(subtitle: String) = save(_settings.value.copy(spaceSubtitle = subtitle))

    fun setShowQueryStats(show: Boolean) = save(_settings.value.copy(showQueryStats = show))

    fun resetSettings() = save(AppSettings())

    companion object {
        private const val PREFS_NAME = "cortix_settings"
        private const val KEY_LOCALE = "locale"
        private const val KEY_SPACE_NAME = "space_name"
        private const val KEY_SPACE_SUBTITLE = "space_subtitle"
        private const val KEY_SHOW_STATS = "show_query_stats"
    }
}

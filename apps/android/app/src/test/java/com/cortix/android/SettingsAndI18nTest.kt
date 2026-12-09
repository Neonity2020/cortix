package com.cortix.android

import androidx.test.core.app.ApplicationProvider
import com.cortix.android.data.AppLocale
import com.cortix.android.data.SettingsRepository
import com.cortix.android.domain.PropertyType
import com.cortix.android.i18n.ChineseStrings
import com.cortix.android.i18n.EnglishStrings
import com.cortix.android.i18n.stringsFor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SettingsAndI18nTest {

    @Test
    fun settingsRepository_defaultsToEnglishAndPersistsLocale() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val repo1 = SettingsRepository(context)
        repo1.resetSettings()
        assertEquals(AppLocale.EN, repo1.settings.value.locale)
        assertTrue(repo1.settings.value.showQueryStats)

        repo1.setLocale(AppLocale.ZH)
        repo1.setSpaceName("Cortix Local")
        repo1.setShowQueryStats(false)

        val repo2 = SettingsRepository(context)
        assertEquals(AppLocale.ZH, repo2.settings.value.locale)
        assertEquals("Cortix Local", repo2.settings.value.spaceName)
        assertFalse(repo2.settings.value.showQueryStats)

        repo2.resetSettings()
        assertEquals(AppLocale.EN, repo2.settings.value.locale)
    }

    @Test
    fun i18nDictionaries_localizePropertyTypesAndChromeInEnAndZh() {
        val en = stringsFor(AppLocale.EN)
        val zh = stringsFor(AppLocale.ZH)

        assertEquals(EnglishStrings, en)
        assertEquals(ChineseStrings, zh)

        assertEquals("Settings", en.settingsTitle)
        assertEquals("设置", zh.settingsTitle)
        assertEquals("Language", en.settingsLanguageTitle)
        assertEquals("语言 (Language)", zh.settingsLanguageTitle)

        assertEquals("URL", en.propertyTypeLabel(PropertyType.URL))
        assertEquals("超链接", zh.propertyTypeLabel(PropertyType.URL))
        assertEquals("Relation", en.propertyTypeLabel(PropertyType.RELATION))
        assertEquals("关联", zh.propertyTypeLabel(PropertyType.RELATION))
    }
}

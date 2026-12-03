package com.example.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.example.i18n.AppLanguage
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "talent_prefs")

class UserPreferences(context: Context) {
    private val appContext = context.applicationContext

    private object Keys {
        val LANGUAGE = stringPreferencesKey("app_language")
        val DARK_THEME = booleanPreferencesKey("dark_theme")
    }

    private fun onboardingKey(uid: String) = booleanPreferencesKey("onboarding_done_$uid")
    private fun birthDateKey(uid: String) = stringPreferencesKey("birth_date_$uid")
    private fun genderKey(uid: String) = stringPreferencesKey("gender_$uid")
    private fun locationKey(uid: String) = stringPreferencesKey("location_$uid")
    private fun interestsKey(uid: String) = stringPreferencesKey("interests_$uid")
    private fun termsAcceptedKey(uid: String) = booleanPreferencesKey("terms_accepted_$uid")

    val languageFlow: Flow<AppLanguage> = appContext.dataStore.data.map { prefs ->
        AppLanguage.fromCode(prefs[Keys.LANGUAGE])
    }

    val darkThemeFlow: Flow<Boolean> = appContext.dataStore.data.map { prefs ->
        prefs[Keys.DARK_THEME] ?: true
    }

    fun onboardingDoneFlow(uid: String): Flow<Boolean> = appContext.dataStore.data.map { prefs ->
        prefs[onboardingKey(uid)] ?: false
    }

    fun locationFlow(uid: String): Flow<String> = appContext.dataStore.data.map { prefs ->
        prefs[locationKey(uid)] ?: ""
    }

    fun interestsFlow(uid: String): Flow<List<String>> = appContext.dataStore.data.map { prefs ->
        prefs[interestsKey(uid)]
            ?.split("|")
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?: emptyList()
    }

    suspend fun setLanguage(language: AppLanguage) {
        appContext.dataStore.edit { prefs ->
            prefs[Keys.LANGUAGE] = language.code
        }
    }

    suspend fun setDarkTheme(dark: Boolean) {
        appContext.dataStore.edit { prefs ->
            prefs[Keys.DARK_THEME] = dark
        }
    }

    suspend fun setOnboardingDone(uid: String, done: Boolean) {
        appContext.dataStore.edit { prefs ->
            prefs[onboardingKey(uid)] = done
        }
    }

    suspend fun savePersonalBasics(
        uid: String,
        birthDate: String?,
        gender: String?,
        location: String? = null,
        interests: List<String> = emptyList(),
        termsAccepted: Boolean = false
    ) {
        appContext.dataStore.edit { prefs ->
            if (!birthDate.isNullOrBlank()) prefs[birthDateKey(uid)] = birthDate.trim()
            if (!gender.isNullOrBlank()) prefs[genderKey(uid)] = gender.trim()
            if (!location.isNullOrBlank()) prefs[locationKey(uid)] = location.trim()
            if (interests.isNotEmpty()) prefs[interestsKey(uid)] = interests.joinToString("|")
            if (termsAccepted) prefs[termsAcceptedKey(uid)] = true
        }
    }
}

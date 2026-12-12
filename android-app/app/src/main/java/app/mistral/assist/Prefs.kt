package app.mistral.assist

import android.content.Context

object Prefs {

    private const val FILE = "mistral_assist"
    private const val KEY = "mistral_api_key"

    fun getApiKey(context: Context): String {
        return context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, "") ?: ""
    }

    fun setApiKey(context: Context, value: String) {
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
            .edit().putString(KEY, value.trim()).apply()
    }
}

package app.mistral.assist

import android.os.Bundle
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : AppCompatActivity() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        val apiKeyInput = findViewById<EditText>(R.id.api_key_input)
        val saveButton = findViewById<Button>(R.id.save_button)
        val saveStatus = findViewById<TextView>(R.id.save_status)
        val testInput = findViewById<EditText>(R.id.test_input)
        val testButton = findViewById<Button>(R.id.test_button)
        val testOutput = findViewById<TextView>(R.id.test_output)

        apiKeyInput.setText(Prefs.getApiKey(this))

        saveButton.setOnClickListener {
            Prefs.setApiKey(this, apiKeyInput.text.toString())
            saveStatus.text =
                if (Prefs.getApiKey(this).isBlank()) getString(R.string.key_cleared)
                else getString(R.string.key_saved)
        }

        testButton.setOnClickListener {
            val prompt = testInput.text.toString().trim()
            if (prompt.isEmpty()) return@setOnClickListener

            val apiKey = Prefs.getApiKey(this)
            if (apiKey.isBlank()) {
                testOutput.text = getString(R.string.no_api_key)
                return@setOnClickListener
            }

            testOutput.text = getString(R.string.thinking)
            testButton.isEnabled = false

            scope.launch {
                try {
                    val reply = withContext(Dispatchers.IO) { MistralClient.ask(apiKey, prompt) }
                    testOutput.text = reply
                } catch (e: Exception) {
                    testOutput.text = getString(R.string.error_prefix, e.message ?: e.javaClass.simpleName)
                } finally {
                    testButton.isEnabled = true
                }
            }
        }

        testInput.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_DONE) {
                testButton.performClick()
                true
            } else {
                false
            }
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}

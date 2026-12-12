package app.mistral.assist

import android.content.Context
import android.os.Bundle
import android.service.voice.VoiceInteractionSession
import android.view.Gravity
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class AssistSession : VoiceInteractionSession {

    constructor(context: Context) : super(context)

    constructor(context: Context, theme: Int) : super(context, theme)

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private lateinit var input: EditText
    private lateinit var answer: TextView
    private lateinit var status: TextView
    private lateinit var send: Button

    override fun onReady() {
        window.setGravity(Gravity.BOTTOM)
        setContentView(R.layout.session_assist)

        input = findViewById(R.id.assist_input)
        answer = findViewById(R.id.assist_answer)
        status = findViewById(R.id.assist_status)
        send = findViewById(R.id.assist_send)
        val close = findViewById<Button>(R.id.assist_close)

        send.setOnClickListener { submit() }
        input.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEND) {
                submit()
                true
            } else {
                false
            }
        }
        close.setOnClickListener { dismiss() }
    }

    override fun onShow(args: Bundle?, showFlags: Int) {
        input.requestFocus()
        val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        imm.showSoftInput(input, InputMethodManager.SHOW_IMPLICIT)
    }

    private fun submit() {
        val prompt = input.text.toString().trim()
        if (prompt.isEmpty() || send.isEnabled.not()) return

        val apiKey = Prefs.getApiKey(context)
        if (apiKey.isBlank()) {
            status.text = ""
            answer.text = context.getString(R.string.no_api_key)
            return
        }

        answer.text = ""
        status.text = context.getString(R.string.thinking)
        send.isEnabled = false
        hideKeyboard()

        scope.launch {
            try {
                val reply = withContext(Dispatchers.IO) { MistralClient.ask(apiKey, prompt) }
                answer.text = reply
            } catch (e: Exception) {
                answer.text = context.getString(R.string.error_prefix, e.message ?: e.javaClass.simpleName)
            } finally {
                status.text = ""
                send.isEnabled = true
            }
        }
    }

    private fun hideKeyboard() {
        val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        imm.hideSoftInputFromWindow(input.windowToken, 0)
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}

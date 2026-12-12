package app.mistral.assist

import android.os.Bundle
import android.service.voice.VoiceInteractionSessionService

class AssistSessionService : VoiceInteractionSessionService() {
    override fun onNewSession(args: Bundle?): AssistSession {
        return AssistSession(this)
    }
}

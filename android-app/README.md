# Mistral Assist — Gemini-style power-button overlay for Mistral

A small Android companion app that lets **long-pressing the power button** open a
floating "ask anything" box over any screen (the same mechanism the Gemini app
uses as the system's device assistance app). Your typed question goes to the
Mistral API and the answer renders inside the same box, so you never leave what
you were doing.

The stock Mistral app (Vibe / Le Chat, `ai.mistral.chat`) does not register as a
device assistant, so Android opens it full-screen instead of as an overlay.
This app fills that gap as an assistant session.

## What you need

- Android Studio (any recent version) — one-time, to build the APK
- A Mistral API key from [console.mistral.ai](https://console.mistral.ai) (free tier is fine)

## Build and install

1. Open Android Studio → **File → Open** → select the `android-app` folder.
2. If prompted about a missing Gradle wrapper, accept the defaults
   (Android Studio configures it automatically), then let Gradle sync finish.
3. Enable USB debugging on your S23 Ultra (Settings → Developer options), plug it in,
   and press **Run ▶** in Android Studio. The app installs on your phone.

## Set up (one time, on the phone)

1. Open the **Mistral Assist** app, paste your API key, tap **Save**, and use the
   test box to confirm the connection works.
2. Go to **Settings → Apps → Choose default apps → Digital assistant app**
   and select **Mistral Assist**.
3. **Long-press the power button** anywhere → the floating prompt box appears
   over your current screen. Type, tap **Send**, read the answer, tap **Close**.

### If the power button still wakes Bixby on the S23 Ultra

Samsung's **Side button** setting can capture the long-press. Options:

- Settings → Advanced features → Side button → set **Press and hold** to the
  assistant option, **or**
- Install Samsung's free **Good Lock** suite → **RegiStar** module → remap the
  side button's press-and-hold to the assistant, **or**
- Keep Bixby on the power button and use Mistral Assist through the corner-swipe
  assist gesture (gesture navigation: swipe diagonally in from a bottom corner).

## Notes

- The API key is stored in the app's private preferences on your phone; it is
  sent only to `api.mistral.ai`.
- Answers are single-shot quick answers; there is no chat history here. Use your
  normal Mistral app when you need a full conversation.
- Requires Android 8.0+ (minSdk 26).

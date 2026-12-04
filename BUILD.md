# Building Victis Sleep for Android

The Android app lives in `android-app/`. It wraps the web app (`index.html` and `themes.js` in the repo root) with [Capacitor](https://capacitorjs.com) 8, and adds Whisper for offline speech to text.

| | |
| --- | --- |
| App ID (package name) | `systems.victis.sleep` (renamed from `systems.victis.dreamjournal` before the first release) |
| Target and compile SDK | Android 16 (API 36) |
| Minimum Android version | 7.0 (API 24) |
| ABIs | arm64-v8a (phones, ARMv8.2 and later), x86_64 (emulator) |
| Permissions | Microphone (to hear the dream); Internet (only for the paid AI reading); foreground service (media playback) and wake lock (sounds with the screen off, and the alarm); exact alarms (`USE_EXACT_ALARM`, and `SCHEDULE_EXACT_ALARM` up to Android 12); full-screen intent (the alarm over the lock screen); notifications; boot completed (re-arm the alarm and reminder) |

## What you need

- Node.js 22 or newer
- JDK 21 (Android Studio's own `jbr` works)
- The Android SDK with API 36, NDK 28.0.13004108 and CMake 3.31.6 (`sdkmanager "ndk;28.0.13004108" "cmake;3.31.6"`)

## Build a debug APK

```
git submodule update --init
cd android-app
npm ci
npm run sync
cd android
./gradlew assembleDebug
```

On Windows, type `gradlew.bat` instead of `./gradlew`.

The first build downloads Whisper's English model (`ggml-base.en-q5_1.bin`, about 57 MB, MIT licence) from the whisper.cpp project on Hugging Face, pinned to one commit, and stops if its SHA-256 doesn't match. It's packed into the app uncompressed and read straight from the APK, so the app never downloads anything for speech. The file is ignored by git.

whisper.cpp itself is the git submodule `android-app/whisper.cpp`, pinned to v1.9.5, and is compiled from source with the NDK by `android-app/android/app/src/main/cpp/CMakeLists.txt`. The native code is an optimised build in debug too, because Whisper is far too slow without it.

Run `npm run sync` again whenever `index.html` or `themes.js` changes.

## Checks

- `npm test` in the repo root: the free themes (plain Node, no dependencies).
- On an emulator (debug builds only): the DreamVoice plugin has a `transcribeFile` test hook that reads a 16 kHz mono 16-bit WAV from the app's own files folder. Make a WAV of a made-up dream (for example with Windows' speech synthesiser), copy it in with `adb shell run-as systems.victis.dreamjournal`, and call `Capacitor.nativePromise("DreamVoice", "transcribeFile", { name: "dream-test.wav" })` from the WebView's DevTools. Release builds refuse the hook.
- Night checks (debug builds; run the emulator silent with `-no-audio` and check sound by app state, never by listening): `window.victisSleepDebug.mixer.state()` shows the sounds playing and the master volume, and `victisSleepDebug.status()` the night service, the alarm (`ringing`, `alarmLevel`) and permissions. `mixer.setTimer(30, 10)` is a short timer with a 10-second fade. The plugin's `testRing` rings the alarm now (debug only); a real check uses `setAlarm` with a time a minute ahead.
- Victis Sleep checks on 2026-12-04 (x86_64 emulator, silent once Derek's silent-emulator rule arrived): a 30-second timer held the volume at 0.8 for 20 s, faded to 0 over the last 10 s, stopped both sounds and released the audio, with the app in the background; with the app in the background and the phone forced into deep Doze, the audio clock ran 75.1 s in 75.1 s; a real AlarmManager alarm fired on time, turned the screen on over the lock screen, ramped 4% to 12.5% in its first 15 s, snoozed 9 minutes, and Stop led into the dream and the sleep log.
- First run on 2026-12-04 (x86_64 emulator on Derek's PC): model load 264 ms, 18 s of speech transcribed in 1.7 s, word for word. A phone is slower; expect a few seconds per minute of speech.

## F-Droid

F-Droid reads the listing from `fastlane/metadata/android/en-US/`. Each release needs `changelogs/<versionCode>.txt` and a git tag such as `v1.0.0`. The F-Droid recipe needs `submodules: true`, the NDK version above, and the model download, which `fetchWhisperModel` does in `preBuild`.

## Signed release

Signing works the same way as the other Victis Life apps: set `VICTIS_KEYSTORE_PROPERTIES` to the full path of a `keystore.properties` kept outside the repo (see Budget Life's BUILD.md for the four lines it holds), then run `./gradlew assembleRelease` or `bundleRelease`. Never commit the keystore or its passwords.

Before each release, raise `versionCode` (by 1) and `versionName` in `android-app/android/app/build.gradle`.

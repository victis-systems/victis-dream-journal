# Victis Sleep

Victis Sleep (renamed from Dream Journal before its first F-Droid filing, Derek 2026-12-04; package `systems.victis.sleep`) is an Android app from Victis for the whole night: wind down with sleep sounds made in code (Web Audio, mix up to 5 of 13, named mixes, sleep timer 15/30/45/60/90 min or all night with a 2-minute fade, 4-7-8 and box breathing, a worries note), sleep with the sounds kept going by a foreground service, and wake to a real alarm (AlarmManager.setAlarmClock, quiet then louder, snooze). Then the person speaks a dream (one big button), Whisper turns it into text on the phone, offline, and a two-tap sleep log (quality 1-10, wakings; bedtime and wake time filled in) is saved with the dream. Code-heavy, offline and free: AI is used only for dream readings and Wild Dreams. The free layer (recording, the journal, themes, patterns, backup) needs no internet and no account. The paid layer is an AI reading of one dream through the Victis brain, paid with AI blocks; Wild Dreams is offered only when the free reading (themes and Hall and Van de Castle, plain code) finds nothing in a dream, never as a style to pick, so AI comes after the code has had its turn; it's free 5 times a month per AI key (1,000 a day for everyone), then AI blocks. Readings paid with blocks have no cap (Derek's calls, 2026-12-04). The brain reads only dreams or experiences the person describes and turns away questions and requests, above all how to build, make, remove or do anything.

## Rules

- **Android first, F-Droid first.** The same `index.html` also works in a browser, where the dream is typed (no voice).
- **No Google.** No Google libraries, no Firebase, no Google fonts, and never the browser's or Android's own speech recogniser (they can send audio to Google). Voice is Whisper on the phone only.
- **System fonts only.** Nothing is loaded from outside the app.
- **Dreams stay on the phone.** Don't add accounts, cloud sync or analytics. The only network call is the AI reading the person asks for (`/api/ai/dream.analyze` on `https://systems-api.victis.systems`), which sends that one dream's text and the free theme names, plus the AI key's own wallet calls (`/api/key`, `/api/wallet`, `/api/wallet/redeem`).
- **Free stays free.** Sounds, timers, the alarm, the sleep log, recording, the journal, themes and patterns are never put behind AI blocks, and never use AI.
- **No audio files.** Sleep sounds are generated in `sounds.js`. Recordings may be added only if they're CC0. Nothing is streamed.
- **The sleep timer stops the sound on the audio clock** (Web Audio scheduling), not with page timers, which slow down with the screen off.
- **Readings are interpretation, not science.** The app and the brain both say so. Wild Dreams is a playful read plus a genuine analysis; its tone is Derek's call.
- **Secrets never go in the repo** (keystores, passwords, `local.properties`, keys).
- **Never put sample dreams from real people in the app or the tests.** Test dreams are made up.

## Layout

- `index.html`: the whole app (readable JavaScript, no build step). `themes.js`: the free themes, plain word matching after Hall and Van de Castle's content categories plus common dream themes. `sounds.js`: the 13 sounds rendered into seamless loops, and SleepMixer (Web Audio). `sleep.js`: the sleep log, its patterns, the breathing pacer and the one backup file.
- Android night side (`android/app/src/main/java/systems/victis/sleep/`): `SleepPlugin` (the page's bridge), `SleepSoundService` (foreground service + wake lock while sounds play), `AlarmReceiver`/`AlarmService` (the alarm: a chime made in code, USAGE_ALARM, 4% to full over 2 minutes, snooze/stop, over the lock screen), `ReminderReceiver` (bedtime reminder), `BootReceiver` (re-arms both after a restart), `SleepAlarms` (scheduling and channels).
- `android-app/`: Capacitor 8 wrapper. `android/app/src/main/java/.../DreamVoicePlugin.java` records and runs Whisper; `android/app/src/main/cpp/` is the JNI bridge and CMake file; `whisper.cpp/` is the pinned submodule (v1.9.5). The model (`ggml-base.en-q5_1.bin`, 57 MB) is downloaded at build time by `fetchWhisperModel` and checked against its SHA-256.
- `tests/`: `npm test` for the themes, the sounds (seamless loops, levels), the timer plan, the sleep patterns, the backup and the pacer. Emulator checks are described in BUILD.md. Emulators run silent (`-no-audio`); check sound by app state, never by listening.

# Dream Journal

Dream Journal is an Android app from Victis. The person speaks a dream as soon as they wake (one big button), Whisper turns it into text on the phone, offline, and it's kept as a dated journal. The free layer (recording, the journal, themes, patterns, backup) needs no internet and no account. The paid layer is an AI reading of one dream through the Victis brain, paid with AI blocks; Wild Dreams is offered only when the free reading (themes and Hall and Van de Castle, plain code) finds nothing in a dream, never as a style to pick, so AI comes after the code has had its turn; it's free 5 times a month per AI key (1,000 a day for everyone), then AI blocks. Readings paid with blocks have no cap (Derek's calls, 2026-12-04). The brain reads only dreams or experiences the person describes and turns away questions and requests, above all how to build, make, remove or do anything.

## Rules

- **Android first, F-Droid first.** The same `index.html` also works in a browser, where the dream is typed (no voice).
- **No Google.** No Google libraries, no Firebase, no Google fonts, and never the browser's or Android's own speech recogniser (they can send audio to Google). Voice is Whisper on the phone only.
- **System fonts only.** Nothing is loaded from outside the app.
- **Dreams stay on the phone.** Don't add accounts, cloud sync or analytics. The only network call is the AI reading the person asks for (`/api/ai/dream.analyze` on `https://systems-api.victis.systems`), which sends that one dream's text and the free theme names, plus the AI key's own wallet calls (`/api/key`, `/api/wallet`, `/api/wallet/redeem`).
- **Free stays free.** Recording, the journal, themes and patterns are never put behind AI blocks.
- **Readings are interpretation, not science.** The app and the brain both say so. Wild Dreams is a playful read plus a genuine analysis; its tone is Derek's call.
- **Secrets never go in the repo** (keystores, passwords, `local.properties`, keys).
- **Never put sample dreams from real people in the app or the tests.** Test dreams are made up.

## Layout

- `index.html`: the whole app (readable JavaScript, no build step). `themes.js`: the free themes, plain word matching after Hall and Van de Castle's content categories plus common dream themes.
- `android-app/`: Capacitor 8 wrapper. `android/app/src/main/java/.../DreamVoicePlugin.java` records and runs Whisper; `android/app/src/main/cpp/` is the JNI bridge and CMake file; `whisper.cpp/` is the pinned submodule (v1.9.5). The model (`ggml-base.en-q5_1.bin`, 57 MB) is downloaded at build time by `fetchWhisperModel` and checked against its SHA-256.
- `tests/`: `npm test` for the themes. Emulator checks are described in BUILD.md.

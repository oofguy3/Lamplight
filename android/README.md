# Lamplight's "Open with" helper for Android

Android's **Open with** list (in Google Drive, Files, a mail app…) shows only Android apps. Chrome gives an
installed web app the **share sheet**, never "Open with". This tiny app fills that gap:

- It is called **Lamplight** and has Lamplight's icon. It has no screen and no icon in the app drawer.
- When a PDF, EPUB, DOCX, TXT, Markdown or HTML file is opened with it, it copies the file and hands
  the copy to the installed Lamplight web app through the web app's own share target. You get the same
  app, the same library and the same reading positions.
- A Google Doc that Drive exports as a PDF arrives without an extension. The helper (and Lamplight
  itself) names it after its type, so it opens as a PDF.

## Install

1. Install Lamplight from Chrome first: open https://oofguy3.github.io/Lamplight/, then tap ⋮ →
   **Install app** (or **Add to Home screen**).
2. In Lamplight, open Settings › Reading › **Open with** → **Get the Android helper**. You can also
   download https://oofguy3.github.io/Lamplight/get/lamplight-open-with.apk directly.
3. Open the downloaded file. Android asks you to allow installs from your browser or Files app; allow
   it, then tap **Install**.
4. In Drive, tap ⋮ on a file → **Open with** → **Lamplight**.

The helper asks for no permissions. It reads only the one file it is handed. Copies are kept in its
cache for a day, then removed.

## Build

The **Build the Android "Open with" helper** workflow (`.github/workflows/android-helper.yml`) builds it
on GitHub's Ubuntu runner, which already has the Android SDK. Locally:

```sh
ANDROID_HOME=/path/to/android-sdk sh android/build.sh   # → android/build/lamplight-open-with.apk
```

Each build is signed with a key made for that build, unless `KEYSTORE`, `KEY_ALIAS` and `KEY_PASS`
are set. To install a build signed with a different key, remove the old helper first. Nothing is
lost, because the helper keeps no data.

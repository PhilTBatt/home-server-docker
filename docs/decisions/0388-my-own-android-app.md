# 0388. My own Android app, and how it logs in

- Date: 2026-12-29
- Status: accepted

## Context
The hub's page is installed on the phone from Chrome (record 0077). A web page can't put my next train on the home screen, open Jarvis's microphone from there, or be taken out of Chrome's reach. Phil asked for a first version of an app of his own to try, and said yes to Kotlin, the Android Gradle plugin and official AndroidX libraries, in `android/` only.

## Options considered
Chosen by Phil (29 Dec): a small Kotlin app that shows the hub's own pages in a locked-down web view, opens only `https://hub.home`, trusts only Caddy's own root certificate (put in at build time, git-ignored), leaves alerts to ntfy and has no location. Its login is one of its own that he can end from the phone's page.

Claude's picks, not discussed:
- **The hub's own login form, not one in the app.** The app never sees the hub's token: he types it into the hub's page inside the web view, the API answers with the `hub_session` cookie of record 0107, and the app copies that session's id for the widget and for talking. Not a login screen in Kotlin, which would handle the master token itself. Not a new kind of key: a session is already random, one device's, kept on the server as a hash, and ended from Security on the phone's page.
- **One word on the server.** `labelFor` in `auth/sessions.ts` knows the app by `HomeHubApp/` in its User-Agent and calls its login "Android phone · Home Hub app", so it can be told from Chrome's. It's a fixed word like the rest, and anyone could send it: it only names a login, and decides nothing.
- **The copy is sealed with a key in Android's Keystore**, in the app's no-backup folder, and is deleted when the hub answers 401, when the cookie goes and when he logs out. The web view keeps its own copy of the cookie in the app's private folder, as every Android browser does: that copy isn't under the Keystore. Android gives an app no way to stop it, short of logging him out each time he leaves.
- **The `hub_token` cookie is never copied.** With `LOGIN_SESSIONS=off` a login's cookie is the hub's token, so the app leaves it alone: the pages work, and the widget says to log in.
- **No bridge.** The page can't call into the app: there's no `addJavascriptInterface`. The app only hands the web view an address, answers its own questions (camera, microphone, a file) and takes `navigator.usb` and `NDEFReader` away, because Android's web view has the names but not the things ([MDN on USB](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/usb); reading a tag was refused at once when tried), so a page would otherwise show a button that does nothing.
- **No library in the app at all**, AndroidX included: Android's own classes do it, which leaves nothing to keep up to date. The tests use AndroidX's test library, which brings JUnit with it.
- **It targets Android 16's rules, not 17's.** An app that targets 17 needs a new permission, asked on screen, to reach a home network address ([Android's page](https://developer.android.com/privacy-and-security/local-network-permission)). It runs on Android 11 and later, so a Fire tablet can have it too: where 11 lacks something newer, the app uses the older way.

## Decision
`android/` holds a small app that shows `https://hub.home` and nothing else, logs in through the hub's own form, and keeps one session's id, sealed, for what runs outside the page.

## Confidence and the case against
Confident in the login: it's record 0107's, with nothing new on the server but a word. Less in the rest until it has run on the real phone. The case against is that it's a second place to keep working: a page that starts using something a web view lacks breaks here and not in Chrome, and each change to the Kotlin means a cable and Android Studio. A debug build, which is what Android Studio puts on the phone, can be read over USB by a computer the phone has said yes to: turn USB debugging off again afterwards.

## Consequences
The certificate is built into the app, so if Caddy's authority is ever replaced the app has to be built again. Going back to a version before this one makes the API refuse its saved logins file once the app has logged in, because that version doesn't know the new word, so every device logs in again. Anything that lets a page call into the app, or lets the app open another address, is its own decision.

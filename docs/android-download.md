# Android download on Pages

The Android browser and installed Android PWA offer **Download Android app**
below the launcher's update controls. Only a click requests the APK. The
link is omitted on iOS, desktop, Android WebView and the local appassets
origin, including when the bridge is unavailable. Platform detection is a
presentation rule. Anyone with the public URL can request the file.

## Release order

1. The static channel is `modem-preview`. First carry the exact signed APK
   there at `downloads/android/OfflineGames-1.0.0-2.apk`. Keep the existing
   web tree and empty `.nojekyll`. The file has 6,675,708 bytes and SHA-256
   `031b8fc99d799eb1d00b7c551163b14502779b3acb4a2d148e705109f043fd05`.
   Verify the artifact, existing application ID `org.offlinegames.shell`,
   expected signing certificate, version code 2 and disabled debugging.
2. Integrate the source patch into the next normally signed web release.
   Changing the launcher or worker invalidates the old build lock. Never
   label a rebuilt launcher as signed .80. The APK belongs exclusively on
   the static channel, outside `public/`, Vite input assets and `dist/`.
3. After the normal web build, stage the **combined** Pages tree with
   `node scripts/stage-pages.mjs /path/to/current-pages` from the source
   checkout. Pass the root containing `downloads/android/`. This verifies
   the pin in `src/library/android-app.json` before refreshing the disposable
   `site/` directory with rsync. The default for `npm run pages:stage` and
   `npm run deploy` is an existing staged installer or the adjacent
   `../pages` checkout. Missing or changed bytes fail staging. The Pages
   workflow checks out the static download after building the web payload.
4. For a manual release, use a fresh checkout of the verified Pages parent.
   Mirror `site/` with its marker and download into that checkout while
   preserving Git metadata. Review the diff before publishing. Confirm
   the installer path and hash after every release, including web-only
   releases. Never mirror a bare `dist/` over the static branch. The GitHub
   Actions path likewise uploads `site/`.

## Verification

Run `node node_modules/typescript/bin/tsc --noEmit`, the Vitest suite in
`tests/android-download.test.ts`, and `node scripts/e2e-android-download.mjs`
with the existing Playwright WebKit installation. The browser fixture uses
in-memory Vite output and simulated user agents. It cancels the user click
before transfer and rejects any automatic APK request.

After the release owner publishes, verify the real download on Android.
Open the launcher in the browser and installed PWA. Check that opening
Games and updating offline content make no APK request. Tap the link once
and verify that the response is the signed binary at
`https://cyclicalventures.github.io/offline-games/downloads/android/OfflineGames-1.0.0-2.apk`.
Check the size, SHA-256 and `apksigner verify --verbose --print-certs`
against the release record. Test a previously installed PWA after a fresh
online worker load. Check iOS, desktop and the APK itself for no link and
no installer traffic. Check the worker precache, Cache Storage and peer
envelope for no APK entries.

## Two update paths

The APK contains a signed 0.22.73 web seed. Its adapter can stage a newer
publisher-verified web payload with differential HTTP requests. A fresh
Games launcher can activate the staged cache. Reopen to load the newer
document. Verify first launch offline, reconnect, activation, and another
offline restart on a real Android device. APK and PWA storage are separate.

Native upgrades require a separately signed APK with the same application
ID and Android signing identity, a higher version code and user approval
through the Android installer. This link supplies no in-app APK updater.
Use a new versioned filename and update the download pin for each new
native binary. Keep older download URLs available to older launchers.

# GameStrike Admin APK

Capacitor 8 / Android Gradle plugin require **JDK 21** (not 17).

## One-time setup (macOS)

```bash
brew install --cask temurin@21
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
```

Add to `~/.zshrc` (use **21**, not 17):

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
```

## Build debug APK

```bash
cd /path/to/game_strike.io
npm run build   # optional if using live server.url in capacitor.config.ts
cd admin-app && npx cap sync android
cd android
./gradlew --stop
./gradlew assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`

The app loads: `https://gamestrike.io/?gs_admin=1#/gs-secure-desk-7f3a` (see `capacitor.config.ts`).

**Important:** Deploy the latest frontend to the VPS (`npm run build` on the server) so `?gs_admin=1` opens AdminSuite instead of player login.
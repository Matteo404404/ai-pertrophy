# Releasing ai-pertrophy

Nothing here is automated and nothing is published by the build. The signing key is never created or stored in this repository.

## Version

`versionName` and `versionCode` live in `web/android/app/build.gradle`; `version` in `web/package.json` and `web/package-lock.json` must equal `versionName` (a test checks this). Raise `versionCode` by 1 with every release. Tag the release commit `vX.Y.Z`; F-Droid builds from that tag.

## Signing key (once, outside the repository)

Create a keystore in a private folder that is not inside a repository, for example `~/keys`:

```bash
mkdir -p ~/keys && chmod 700 ~/keys
keytool -genkeypair -v -keystore ~/keys/aipertrophy-release.jks -alias aipertrophy \
  -keyalg RSA -keysize 4096 -validity 10000
```

`keytool` asks for the passwords and your name. Keep a backup of the keystore and the passwords: without the key, updates of an installed app cannot be signed.

Then add the path and passwords to `~/.gradle/gradle.properties` (a file of your own, outside this repository; `chmod 600`):

```properties
AIPERTROPHY_STORE_FILE=/home/you/keys/aipertrophy-release.jks
AIPERTROPHY_STORE_PASSWORD=...
AIPERTROPHY_KEY_ALIAS=aipertrophy
AIPERTROPHY_KEY_PASSWORD=...
```

`web/android/app/build.gradle` reads these four properties. If they are missing, the release build is unsigned, which is what F-Droid wants: it signs with its own key.

## Build a signed release APK

```bash
cd web
npm ci
npm run build && npx cap sync android
cd android
JAVA_HOME=~/.local/share/jdks/jdk-21 ./gradlew assembleRelease
# APK: web/android/app/build/outputs/apk/release/app-release.apk (app-release-unsigned.apk without a key)
```

Check it with `apksigner verify --print-certs app-release.apk` (Android SDK build tools).

## F-Droid

The build recipe for fdroiddata is in `docs/fdroid/io.github.matteo404404.aipertrophy.yml`; the store texts and screenshots are in `fastlane/metadata/android/en-US`. To submit, follow the F-Droid quick start guide: fork fdroiddata, copy the recipe to `metadata/`, run `fdroid lint`, `fdroid rewritemeta` and `fdroid build`, and open a merge request. Create the tag first. F-Droid updates through tags (`UpdateCheckMode: Tags`).

If you sign your own releases too, F-Droid can only offer them to the same users if its build is reproducible and verified against yours; otherwise F-Droid's build is signed with F-Droid's key and cannot be installed over yours.

## Reproducibility

- `web/package-lock.json` is committed; builds use `npm ci`.
- The repository holds no prebuilt binaries or jars except the Gradle wrapper (`web/android/gradle/wrapper/gradle-wrapper.jar`).
- `web/public/foods.json` is built from public USDA FoodData Central tables by `web/scripts/build_foods.py`; `web/public/body.bin` is built from the Z-Anatomy model by `web/scripts/build_body.mjs`. Sources and licences are in `docs/ASSETS.md` and `docs/FOOD_SOURCES.md`.
- The launcher icon and splash are drawn by `web/scripts/make_icons.py`.

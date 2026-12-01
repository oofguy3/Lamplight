#!/bin/sh
# Builds Lamplight's "Open with" helper (a few kilobytes of Java) into a signed APK with the Android
# SDK's own tools, no Gradle: aapt2 for the manifest and the icon, javac and d8 for the code, zipalign
# and apksigner. Needs ANDROID_HOME with a platform and build-tools installed, and a JDK.
#   ANDROID_HOME=... sh android/build.sh             → android/build/lamplight-open-with.apk
# KEYSTORE, KEY_ALIAS and KEY_PASS sign it with a key of your own; without them a key is made for the
# build (a later build signed with another key installs only after the old helper is removed, which
# loses nothing: the helper keeps no data).
set -eu
cd "$(dirname "$0")"
: "${ANDROID_HOME:?set ANDROID_HOME to the Android SDK}"
# the newest build-tools that has every tool used here, and the newest platform with an android.jar
BT=${BUILD_TOOLS:-}
if [ -z "$BT" ]; then
  for v in $(ls "$ANDROID_HOME/build-tools" | sort -V); do
    t="$ANDROID_HOME/build-tools/$v"
    if [ -x "$t/aapt2" ] && [ -x "$t/d8" ] && [ -x "$t/zipalign" ] && [ -x "$t/apksigner" ]; then BT=$v; fi
  done
fi
PLAT=${PLATFORM:-}
if [ -z "$PLAT" ]; then
  # a released platform first (android-36, android-36.1), a preview (android-37.2-beta3) only if there is none
  for v in $(ls "$ANDROID_HOME/platforms" | sort -V); do if [ -f "$ANDROID_HOME/platforms/$v/android.jar" ]; then PLAT=$v; fi; done
  for v in $(ls "$ANDROID_HOME/platforms" | grep -E '^android-[0-9]+(\.[0-9]+)?$' | sort -V); do if [ -f "$ANDROID_HOME/platforms/$v/android.jar" ]; then PLAT=$v; fi; done
fi
[ -n "$BT" ] && [ -n "$PLAT" ] || { echo "no usable build-tools or platform under $ANDROID_HOME" >&2; exit 1; }
TOOLS="$ANDROID_HOME/build-tools/$BT"
JAR="$ANDROID_HOME/platforms/$PLAT/android.jar"
VERSION_CODE=${VERSION_CODE:-1}
VERSION_NAME=${VERSION_NAME:-1.0}
OUT=build
rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex"
echo "build-tools $BT, $PLAT"

"$TOOLS/aapt2" compile --dir res -o "$OUT/res.zip"
"$TOOLS/aapt2" link -o "$OUT/base.apk" -I "$JAR" --manifest AndroidManifest.xml "$OUT/res.zip" \
  --min-sdk-version 24 --target-sdk-version 35 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME"

javac -source 8 -target 8 -Xlint:-options -encoding UTF-8 -bootclasspath "$JAR" -d "$OUT/classes" $(find src -name '*.java')
"$TOOLS/d8" --min-api 24 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')

cp "$OUT/base.apk" "$OUT/unsigned.apk"
(cd "$OUT/dex" && zip -q ../unsigned.apk classes.dex)
"$TOOLS/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

KS=${KEYSTORE:-$OUT/build-key.jks}
ALIAS=${KEY_ALIAS:-lamplight}
PASS=${KEY_PASS:-lamplight-build}
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -alias "$ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PASS" -keypass "$PASS" -dname "CN=Lamplight Open with helper" > /dev/null 2>&1
fi
"$TOOLS/apksigner" sign --ks "$KS" --ks-key-alias "$ALIAS" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" \
  --out "$OUT/lamplight-open-with.apk" "$OUT/aligned.apk"
"$TOOLS/apksigner" verify "$OUT/lamplight-open-with.apk"
ls -l "$OUT/lamplight-open-with.apk"

#!/bin/sh
# Builds the Google TV app with plain tools, no Gradle and no Android Studio.
# On Ubuntu:  apt-get install aapt zipalign apksigner dalvik-exchange android-sdk-platform-23 default-jdk-headless
# Use:        KEYSTORE=/path/to/release.jks KEYPASS=... sh build.sh      (writes ../tv/mini-display.apk)
# An update only installs over the old app when it is signed with the same key, so keep the key file somewhere safe
# and out of this repository. Without KEYSTORE a throwaway key is made in build/, good for trying things out.
set -e
cd "$(dirname "$0")"
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
rm -rf build && mkdir -p build/gen build/obj
aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -I "$JAR"
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$JAR" -d build/obj $(find src build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=23 --output=build/classes.dex build/obj
aapt package -f -0 arsc -M AndroidManifest.xml -S res -I "$JAR" -F build/unaligned.apk
(cd build && aapt add -0 arsc unaligned.apk classes.dex >/dev/null)
zipalign -f -p 4 build/unaligned.apk build/aligned.apk
if [ -z "$KEYSTORE" ]; then
  KEYSTORE=build/throwaway.jks; KEYPASS=throwaway
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KEYPASS" -alias mini -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Mini display (throwaway)" 2>/dev/null
  echo "No KEYSTORE given: signed with a throwaway key."
fi
apksigner sign --ks "$KEYSTORE" --ks-pass "pass:$KEYPASS" --min-sdk-version 23 --out ../tv/mini-display.apk build/aligned.apk
rm -f ../tv/mini-display.apk.idsig
apksigner verify --min-sdk-version 23 ../tv/mini-display.apk && ls -l ../tv/mini-display.apk

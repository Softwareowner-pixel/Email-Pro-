#!/bin/bash
# Builds Mail-Secure.apk (needs: openjdk-17, aapt, dalvik-exchange, zipalign, apksigner, libandroid-23-java)
set -e
cd "$(dirname "$0")"
AJAR=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf build && mkdir -p build/gen build/classes
# APP_URL / VERSION_CODE / VERSION_NAME can be given as environment variables (GitHub Actions does this)
if [ -n "$APP_URL" ]; then
  sed -i "s#<string name=\"app_url\">[^<]*</string>#<string name=\"app_url\">${APP_URL}</string>#" res/values/strings.xml
fi
FLAGS="--min-sdk-version 24 --target-sdk-version 34 --version-code ${VERSION_CODE:-3} --version-name ${VERSION_NAME:-1.2}"
aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -I $AJAR $FLAGS
javac -source 8 -target 8 -bootclasspath $AJAR -Xlint:-options -d build/classes $(find src build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
aapt package -f -M AndroidManifest.xml -S res -I $AJAR $FLAGS -F build/unsigned.apk
(cd build && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 build/unsigned.apk build/aligned.apk
[ -f debug.keystore ] || keytool -genkeypair -keystore debug.keystore -storepass android -keypass android \
  -alias mailkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Mail Secure"
apksigner sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android --out Mail-Secure.apk build/aligned.apk
apksigner verify -v Mail-Secure.apk
echo BUILD_OK

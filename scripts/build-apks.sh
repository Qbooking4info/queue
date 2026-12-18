#!/usr/bin/env bash
# Builds a release APK for all four apps locally, from the generated native
# projects, and drops them in apks/.
#
# Local builds, not EAS: no cloud quota and no network dependency. Two things
# follow from that and are deliberate:
#
#   * Signing. There is no release keystore on this machine, so the generated
#     build.gradle falls back to the debug keystore (see the withReleaseSigning
#     plugin). These APKs install and run, and must not be distributed. To sign
#     properly, set QUEUE_RELEASE_STORE_FILE and friends in ~/.gradle/gradle.properties.
#   * Environment. gradle's release bundling never reads eas.json, so the values
#     come from each app's checked-in .env.production. .env.local is loaded for
#     every build type including release, which is why EXPO_PUBLIC_API_URL is
#     deliberately absent from it.
#
# arm64-v8a only, matching the preview-arm64 EAS profile and the existing
# apks/*-arm64.apk -- every Android phone shipped in years is arm64, and
# building four architectures quadruples the NDK work for nothing.
#
#   * Sentry. sentry.gradle hooks the release bundle task and tries to upload
#     source maps; with no auth token that fails the whole build (it cost one
#     72-minute run). eas.json sets SENTRY_DISABLE_AUTO_UPLOAD for the cloud
#     builds; we set it here for the same reason.
#
#   bash scripts/build-apks.sh [app ...]           # default: all four
#   QUEUE_SKIP_PREBUILD=1 bash scripts/build-apks.sh client   # retry without
#     regenerating android/, which keeps the compiled native work from the
#     previous run instead of rebuilding it from scratch.
set -u
export SENTRY_DISABLE_AUTO_UPLOAD=true
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APKS="$ROOT/apks"
STAMP=$(date +%Y%m%d)
APPS=${*:-"client doctor hospital ambulance"}
mkdir -p "$APKS"
fail=0

for app in $APPS; do
  echo ""
  echo "######################## $app ########################"
  cd "$ROOT/apps/$app" || { echo "$app: no such app"; fail=1; continue; }

  if [ "${QUEUE_SKIP_PREBUILD:-0}" = 1 ] && [ -d android ]; then
    echo "--- prebuild skipped (QUEUE_SKIP_PREBUILD) ---"
  else
    echo "--- prebuild ---"
    if ! npx expo prebuild -p android --clean --no-install 2>&1 | tail -4; then
      echo "$app: PREBUILD FAILED"; fail=1; continue
    fi
  fi

  echo "--- assembleRelease ---"
  cd android || { echo "$app: no android dir"; fail=1; continue; }
  # All four apps compile the SAME node_modules/expo-modules-core/android/build
  # directory. A daemon left over from the previous app keeps classes.jar open,
  # and the next build dies with "Unable to delete file ... classes.jar". Stop
  # every daemon first so each app starts with no stale locks on shared output.
  ./gradlew --stop >/dev/null 2>&1 || true
  if ! ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a \
        --console=plain --warning-mode=none 2>&1 | tail -25; then
    echo "$app: GRADLE FAILED"; fail=1; continue
  fi

  out=$(ls app/build/outputs/apk/release/*.apk 2>/dev/null | head -1)
  if [ -z "$out" ]; then echo "$app: NO APK PRODUCED"; fail=1; continue; fi
  cp "$out" "$APKS/queue-$app-arm64-$STAMP.apk"
  echo "$app: WROTE apks/queue-$app-arm64-$STAMP.apk ($(du -m "$out" | cut -f1) MB)"
done

echo ""
echo "======================== done ========================"
ls -la "$APKS"
exit $fail

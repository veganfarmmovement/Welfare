# VEGANFARM Android app

This Android project packages the existing VEGANFARM Movement website in an Android WebView.

- Application ID: `com.veganfarm.movement`
- Website: https://veganfarmmovement.github.io/Welfare/
- Minimum Android version: Android 6.0 (API 23)
- Build: GitHub Actions workflow `.github/workflows/android-apk.yml`

## Build and download the test APK

1. Open the repository's **Actions** tab.
2. Select **Build VEGANFARM Android APK**.
3. Open the latest successful run.
4. Download the `VEGANFARM-Android-debug-APK` artifact.
5. Extract the ZIP and install `app-debug.apk` on an Android test device.

The debug APK is for testing only. It is not the signed release APK for public distribution.

## Release signing

A public release must be signed with a private Android keystore. Keep the keystore and passwords private. Do not commit them to this repository or send them in chat. Configure signing secrets in GitHub Actions before producing a release APK.

## Current integration notes

The app loads the live website, so website content and Supabase-backed data continue to come from the existing hosted platform. File selection for website upload forms, external web links, telephone and email links, and Android back navigation are supported.

Native Android push notifications are not included in this initial wrapper. Web Push inside Android WebView is not a reliable substitute for native Firebase Cloud Messaging (FCM); native push requires a separate, secure FCM integration. The website's normal browser notifications should not be assumed to work inside this APK.

The app requires an internet connection. It does not bundle private website data or Supabase secrets.

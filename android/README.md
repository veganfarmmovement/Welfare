# VEGANFARM Android app

This Android project packages the existing VEGANFARM Movement website in an Android WebView.

- Application ID: `com.veganfarm.movement`
- Website: https://veganfarmmovement.github.io/Welfare/
- Minimum Android version: Android 6.0 (API 23)
- Debug workflow: `.github/workflows/android-apk.yml`
- Signed release workflow: `.github/workflows/android-release.yml`

## Build and download the test APK

1. Open the repository's **Actions** tab.
2. Select **Build VEGANFARM Android APK**.
3. Open the latest successful run.
4. Download the `VEGANFARM-Android-debug-APK` artifact.
5. Extract the ZIP and install `app-debug.apk` on an Android test device.

The debug APK is for testing only. It uses a different Android application ID (`com.veganfarm.movement.debug`) and cannot update the public release app.

## Prepare a signed release APK

The release workflow is manual and requires four GitHub Actions repository secrets. Create a private signing keystore on your own trusted computer. Never commit the keystore, put its passwords in source code, or send them in chat.

### 1. Create the keystore on macOS

Install a Java JDK if `keytool` is not already available. In Terminal, run:

```bash
keytool -genkeypair -v \
  -keystore veganfarm-release.jks \
  -alias veganfarm \
  -keyalg RSA -keysize 2048 -validity 10000
```

Choose strong, unique passwords and keep them in a password manager. Keep at least two secure offline backups of `veganfarm-release.jks`. Losing this key can prevent Android users from installing future updates over the same app.

### 2. Add four repository secrets

In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**. Add:

| Secret name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded contents of `veganfarm-release.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | `veganfarm` |
| `ANDROID_KEY_PASSWORD` | Key password |

On macOS, copy the Base64 value to your clipboard with:

```bash
base64 < veganfarm-release.jks | pbcopy
```

Paste it directly into the GitHub secret form. Do not paste it into chat, a GitHub issue, or a repository file.

### 3. Build the release APK

1. Open the repository's **Actions** tab.
2. Select **Build signed VEGANFARM release APK**.
3. Click **Run workflow**.
4. After the run succeeds, download the `VEGANFARM-Android-release-APK` artifact.
5. Extract the ZIP; it contains `app-release.apk`.

The release APK uses application ID `com.veganfarm.movement`. The debug APK has a separate ID and is only for testing. Keep the same release keystore and alias for every future update. Do not generate a new key for each release.

Before public distribution, install and test the signed APK on a physical Android device. Check sign-in/OTP, file uploads, payment handoff, external links, back navigation, and the adoption/rescue flows.

## Current integration notes

The app loads the live website, so website content and Supabase-backed data continue to come from the existing hosted platform. File selection for website upload forms, external web links, telephone and email links, and Android back navigation are supported.

Native Android push notifications are not included in this initial wrapper. Web Push inside Android WebView is not a reliable substitute for native Firebase Cloud Messaging (FCM); native push requires a separate, secure FCM integration. The website's normal browser notifications should not be assumed to work inside this APK.

The app requires an internet connection. It does not bundle private website data or Supabase secrets.

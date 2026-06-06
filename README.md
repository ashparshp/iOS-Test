# Vocallabs iOS Test

Minimal Expo app + one-file backend to debug **Vocallabs voice on iOS** without auth.

Official SDK docs: [github.com/Vocallabsai/vocal-sdk](https://github.com/Vocallabsai/vocal-sdk)

## iOS setup checklist (vs official SDK)

| Requirement | This project | loandoctor-app |
|-------------|--------------|----------------|
| `vocallabsai-sdk@1.2.0` | yes | yes |
| `react-native-audio-api@0.11.7` | yes | yes |
| `base-64` | yes | yes |
| **Dev build** (not Expo Go) | `npx expo run:ios` | EAS / `expo run:ios` |
| Pod `VocalLabsAudioEffects` | `plugins/with-vocallabs-ios.js` | same plugin |
| `NSMicrophoneUsageDescription` | `app.json` | `app.json` |
| iOS mic permission before connect | `AudioManager.requestRecordingPermissions()` | `chat.tsx` |
| Native module `VocalLabsAudioEffectsModule` | postinstall script | postinstall + pnpm patch |
| iOS AEC (`setVoiceProcessingEnabled`) | SDK `apply-deps-patches.js` on install | same |
| ATS for `*.vocallabs.ai` | `app.json` | `app.json` |

## Why iOS fails in the main app (common causes)

1. **Expo Go or OTA update without native rebuild** — `react-native-audio-api` and the Vocallabs pod are native; JS-only updates break voice.
2. **Pod not linked** — `VocalLabsAudioEffects` must be in `Podfile` (config plugin adds it at prebuild). Re-run `npx expo prebuild --clean && npx expo run:ios`.
3. **Mic permission** — The SDK returns `true` for iOS without prompting ([SDK bug/limitation](https://github.com/Vocallabsai/vocal-sdk)). The app **must** call `AudioManager.requestRecordingPermissions()` before `sdk.connect()` (loandoctor-app does this in `chat.tsx`).
4. **Native module name** — iOS registers `VocalLabsAudioEffectsModule`, not `VocalLabsAudioEffects`. Postinstall script fixes the JS fallback.
5. **WebSocket URL** — Backend strips `_web_8000` suffix; native SDK must not receive web-only URLs.

## Structure

```
iOS-Test/
├── server/           # One-file Node backend
└── vocallabs-test/   # Expo dev-client app
```

## 1. Start backend

```bash
cd server
npm install
npm start
```

## 2. Install app

```bash
cd vocallabs-test
npm install    # runs apply-ios-fixes.js
```

## 3. Run iOS dev build

```bash
cd vocallabs-test
npx expo run:ios
```

## Backend URL

| Target | URL |
|--------|-----|
| iOS Simulator | `http://localhost:3847` |
| Android Emulator | `http://10.0.2.2:3847` |
| Physical iPhone | `http://<mac-lan-ip>:3847` |

## Test flow

1. Start server
2. Launch app via `npx expo run:ios`
3. Check event log: `native VocalLabsAudioEffectsModule: OK`
4. Tap **Start Call** — expect `onAudioConnected`

## Rebuild iOS after dependency changes

```bash
cd vocallabs-test
npm install
npx expo prebuild --clean
npx expo run:ios
```

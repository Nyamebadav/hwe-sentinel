# HWƐ Sentinel

On-device AI co-pilot for a 4-channel dashcam (GD340 / Viidure and Novatek-style cameras). Made by **Medase Unitelle LLC**.

The Android label is **Hwɛ Sentinel**. This repository is the v2 source. It is meant to be **sideloaded** (not published on the Play Store).

## What it does

- **Drive HUD** with on-device object detection (TensorFlow.js COCO-SSD, bundled in the app — no CDN, works on camera Wi-Fi).
- **In-app live view**: HTTP/MJPEG plays inside the app; RTSP is shown as snapshots in-app, with a button to open the full stream in VLC.
- **Quad view** of Front / Rear / Cabin / Side, with channel switching commands when the camera answers them.
- **Vault** lists, opens and saves real files from the camera when linked.
- **Voice co-pilot** in English and Asante Twi (`Hwɛ, fa mfonin`, `Sie clip no`), plus typed commands. Spoken replies are in English.
- **Crash evidence pack**: on a hard impact, locks a clip and saves a JSON+HTML zip on the phone for sharing. Nothing is uploaded to a cloud.
- **Insights** from real GPS trips stored in IndexedDB. Demo trails are not counted as learned trips.
- **Health**: SD card space is read from the camera (never guessed or hardcoded). One-tap Wi-Fi pairing is best-effort on Android 10+ when you enter the SSID.
- **Units**: mph, km/h, or both.
- **Privacy**: on-device AI, `allowBackup` is off, cleartext HTTP is allowed only to the camera IPs `192.168.169.1`, `192.168.1.254`, and localhost.

A **Demo mode** works without a dashcam, using bundled road stills and the on-device model.

## Sideload install

1. Copy `hwe-sentinel-v2.1.0.apk` to your phone (Drive, USB, or a link).
2. On the phone: Settings → allow install from this source if Android asks.
3. Open the APK and install. This is a signed release build (`debuggable` is off).
4. Grant location, microphone (for the voice co-pilot) and, on Android 13+, notifications (for the drive keep-awake service).

To update later, install the newer APK over this one (same package `com.medaseunitelle.hwesentinel`, same signing key). v2.1.0 installs over v2.0–v2.0.3 without uninstalling.

## Use with a dashcam

1. Power on the camera and turn on its Wi-Fi (often named after the model).
2. On the phone, join that network and choose **Stay connected** when Android says there is no internet.
3. Open HWƐ Sentinel → Health (Link). The Camera IP field is filled with your Wi-Fi gateway when the app can read it (on a GD340_S this is often `192.168.60.1`). You can type a different IP; it is saved.
4. Optional: type the Wi-Fi name and try **One-tap pair**, then accept the system prompt.
5. Tap **Connect** (Auto-detect scans the gateway, `x.x.x.1` and `x.x.x.254` for Viidure `/app`, HiSilicon hisnet, Novatek, JieLi and DDPAI APIs). The log shows which host and protocol answered.
6. After Connect, tap **Play live in this app** for the RTSP feed (`rtsp://192.168.1.1:554/liveRTSP/av4`). VLC remains a backup.
7. If something fails, tap **Run camera test**, then **Copy report**. The report now includes a GD340 PROTOCOL section (settings, folder counts, download URL form, and which `/liveRTSP/av*` paths work). State-changing commands only run when you press Rec, Photo, Lock, Sync clock, or a channel button.
7. If the live stream is RTSP, use **Open live stream in VLC** for full video. The HUD keeps using snapshots so AI vision still runs.

HTTP cleartext is allowed for any host in this sideload build (`network_security_config` `base-config cleartextTrafficPermitted=true`). The app has no cloud backend; it must reach whatever private-LAN IP the camera uses, and Android cannot wildcard IP ranges in a domain allowlist. Known camera addresses are still listed in that file for documentation.

Default camera HTTP APIs (LAN only):

- Viidure / GD340: `http://192.168.169.1` — `/app/getproductinfo`, `/app/getdeviceattr`, `/app/getmediainfo`, `/app/getfilelist`, `/app/snapshot`, `/app/setparamvalue`, `/app/lockvideo`. Stream: `rtsp://192.168.169.1:554`.
- Novatek-style: `http://192.168.1.254` — `cmd=3014/3015/1001/2001/2017`, stream `:8192`.

Exact file paths, multi-channel RTSP URLs and storage fields vary by firmware. Until those are confirmed on a real GD340, unknown values stay **Unknown** rather than faked.

## Build from source

You need JDK 17 and the Android SDK (platform 34, build-tools 34).

```bash
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk
npm install
npx cap sync android
# Release signing: create a keystore outside the repo and a keystore.properties
# file that build.gradle reads from /workspace/hwe-sentinel-keys/ (see that folder
# on the build machine; it is not committed).
cd android && ./gradlew assembleRelease
```

Do not commit keystores, `*.jks`, or password files.

## Version

- Package: `com.medaseunitelle.hwesentinel`
- versionName `2.1.0` · versionCode `6`
- v2.1.0: GD340 AIT/Config.cgi is the primary driver at 192.168.1.1. Real settings, vault listings (Normal/Event/Photo), SD CardInfo, clock sync, record/photo/lock, and channel switching over Config.cgi. In-app live view uses ExoPlayer (media3 RTSP, TCP first) with VLC as backup. Default channels: Front, Cabin, Side on; Rear off. Installs over v2.0.3.
- v2.0.3: RTSP DESCRIBE (SDP hits only), GoAhead/SStar CGI, TCP port sweep, UDP discovery, and Viidure/Xiaozhen dialect probes (GPSOCKET :8080/:8081, UDP 7080/3703). “Use this stream” saves a confirmed RTSP URL. Installs over v2.0.2.
- v2.0.2: auto-discovers the camera via the Wi-Fi gateway (including 192.168.60.1 on GD340_S), probes Viidure / hisnet / Novatek / JieLi / DDPAI and common RTSP paths, and adds a Camera test + Copy report panel on the Link tab. Installs over v2.0.1.
- v2.0.1: single-line header on narrow/large-font phones, system status bar no longer overlays the title, WebView text zoom locked to 100%, Drive HUD labels stay inside the frame. Installs over v2.0.

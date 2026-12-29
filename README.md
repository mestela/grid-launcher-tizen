# Grid Launcher for Samsung Tizen TVs

An ultra-minimal, pure **X × Y icon grid** home screen for Samsung Tizen TVs — built for people who just want buttons on an OLED-black screen, with **no clocks, no weather, no recommendations, no top bar, and no single-row horizontal scrolling**.

![Grid Launcher 5x4 layout](docs/screenshot.png)

## Features

* **Pure X × Y Grid (default 5 × 4):** Top rows show your selected apps (pure icons, optional labels), anchored above a dedicated bottom row for **HDMI 1–4** (and optional Live TV / customize gear tile).
* **Zero-latency remote navigation:** Plain ES5 JavaScript with zero frameworks, zero blur passes, and immediate `keydown` launch (no artificial key-repeat or release lag).
* **On-TV customization:** Press **Back** (or **Play/Pause**, or click the bottom-right **⚙** tile) to choose which apps appear, reorder tiles, hide/rename HDMI inputs, adjust columns (`3–7`) and rows (`2–6`), toggle labels, or hide the gear tile once configured.
* **Vetro-ready (Home button + live HDMI names):** Uses `appId: GridLaunch.Home` with `reload="disable"` app-control so pressing **Home** returns instantaneously. When paired with [Vetro](https://github.com/andrearicci93/vetro), it automatically reads connected HDMI-CEC device names from `http://127.0.0.1:8099/inputs` and switches inputs via Vetro (with native Tizen `tv-viewer` fallback when unrooted).
* **Optional Synology / LAN OLED Photo Screensaver:**
  * Includes a tiny, zero-dependency Python photo server ([nas_photo_server.py](nas_photo_server.py)) that recursively indexes a NAS photo directory (e.g. `/volume1/photo`), skips `@eaDir` / `#recycle`, and prefers Synology's fast pre-scaled XL thumbnails when present.
  * Automatically fixes JPEG EXIF orientation (`1–8`) on canvas, crossfades in `450ms`, and mixes full-screen single photos with occasional **2-up**, **3-up**, **hero + 2**, and **2×2** gallery collages.
  * Works around Samsung OLEDs' hardcoded 2-minute *Auto Protection Time* screensaver using a full-screen 16:9 silent black H.264 keep-awake loop behind the canvas alongside `webapis.appcommon.setScreenSaver(SCREEN_SAVER_OFF)`.

## Remote Controls

| Key | Action |
| --- | --- |
| **Arrows** | Move across the grid / bottom HDMI row |
| **OK** | Launch app or switch HDMI input immediately |
| **Back** / **Play-Pause** / **⚙** | Open **Customize Grid** menu (Choose Apps, Move, Hide, HDMI & Bottom Row, Screensaver, Grid Size) |
| **▶ (Right)** *(during screensaver)* | Skip immediately to next random photo |
| **Any other key** *(during screensaver)* | Wake straight back to the grid |

## Build & Install

### 1. Optional Local Config & Custom Tiles
* Copy `config.local.example.js` to `config.local.js` if you want to bake in your NAS IP (`http://<nas-ip>:8787`) or default HDMI labels before building.
* Out of the box, the launcher uses each TV app's native icon and auto-unifies background colours and padding. You can optionally drop custom `500×300` PNGs into `tiles/` (see [tiles/README.md](tiles/README.md)).

### 2. Package the `.wgt`
```bash
python3 build_wgt.py
```
This generates `icon.png` and packs `GridLauncher.wgt`.

### 3. Sideload to Your Samsung TV
Using [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) (CLI or desktop app) with Developer Mode enabled on your TV (works with a standard Public certificate):
```bash
apps2samsung-cli install GridLauncher.wgt --tv <TV_IP> --launch
```

### 4. Optional: Take Over the Home Button with Vetro
1. Install [Vetro](https://github.com/andrearicci93/vetro) (and Apps2Samsung's **TV-Store** with Local Relay enabled if you want to keep pushing updates after switching Developer Mode Host PC IP to `127.0.0.1`).
2. In Vetro's web dashboard (`http://<TV_IP>:8099`):
   * **Vetro UI → Launcher → Home and sources → Home button → Another app → `Grid Launcher` (`GridLaunch.Home`)**.
   * Toggle **Let Grid Launcher control Vetro** **On** so Grid Launcher can read live HDMI device names and switch inputs via Vetro.
   * *(Recommended)* Turn on **Quick settings → General → Block firmware and software updates**.

### 5. Optional: Synology / LAN Photo Screensaver
1. Copy `nas_photo_server.py` onto your Synology NAS (e.g. `/volume1/photo/nas_photo_server.py`).
2. In DSM **Control Panel → Task Scheduler → Create → Triggered Task → User-defined script** (`Boot-up`), set the command to:
   ```bash
   python3 /volume1/photo/nas_photo_server.py
   ```
   *(Override defaults with `PHOTO_DIR=/your/path PORT=8787` if needed.)*
3. Run the task once, verify `http://<NAS_IP>:8787/status`, and configure idle timeout / layout under **Customize Grid → Screensaver (Synology)** on the TV.

## Tested On
* Samsung 77" S90C QD-OLED (`QA77S90CAWXXY`, Tizen 9.0, firmware `T-PTMCUABC-0090-2220.4`) with Vetro `0.7.9` and TV-Store relay `0.3.62`.

## License
Code is licensed under the [MIT License](LICENSE). Any third-party brand logos shown in `docs/screenshot.png` belong to their respective owners and are not distributed in this repository.

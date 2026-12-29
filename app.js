(function () {
    "use strict";

    var MY_APP_ID = "GridLaunch.Home";
    var PREFS_KEY = "gridlaunch.prefs.v2";
    var APPS_CACHE_KEY = "gridlaunch.appsCache.v2";
    var VETRO_INPUTS_CACHE_KEY = "gridlaunch.vetroInputs.v1";
    var VETRO_BASES = ["http://127.0.0.1:8099", "http://[::ffff:127.0.0.1]:8099"];
    var vetroBase = VETRO_BASES[0];
    var vetroInputsByType = loadVetroInputsCache();
    var vetroStatusText = "Checking…";

    var KEY = {
        LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40,
        ENTER: 13,
        RETURN: 10009,
        ESC: 27, BACKSPACE: 8,
        PLAY_PAUSE: 10252,
        PLAY: 415,
        INFO: 457,
        RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406
    };

    var SYSTEM_ID = /^(com\.samsung\.|org\.tizen\.|com\.tizen\.|tizen\.|dir\.|org\.volt\.|samsung\.)/i;
    var TECH_NAME = /plugin|provider|service|display|daemon|agent|widget|^setting$|channel-?list|multifunction/i;
    var PRELOADED = {
        "org.tizen.netflix-app": true,
        "org.tizen.primevideo": true,
        "com.samsung.tv.aria-video": true,
        "org.tizen.browser": true,
        "org.tizen.browser.wrt": true,
        "com.samsung.tv.store": true
    };

    var HDMI_PRESETS = [
        "HDMI 1", "HDMI 2", "HDMI 3", "HDMI 4",
        "Apple TV", "PS5", "Xbox", "Switch", "PC", "Mac", "Soundbar", "Console", "Cable", "Live TV"
    ];

    var LOCAL_CFG = window.GRID_LOCAL_CONFIG || {};
    var LOCAL_DEVICES = LOCAL_CFG.defaultDevices || {};

    var SOURCE_ITEMS = [
        { id: "source.hdmi1", name: "HDMI 1", type: "source", sourceType: 13, iconType: "hdmi", defaultDevice: LOCAL_DEVICES["source.hdmi1"] || "" },
        { id: "source.hdmi2", name: "HDMI 2", type: "source", sourceType: 14, iconType: "hdmi", defaultDevice: LOCAL_DEVICES["source.hdmi2"] || "" },
        { id: "source.hdmi3", name: "HDMI 3", type: "source", sourceType: 15, iconType: "hdmi", defaultDevice: LOCAL_DEVICES["source.hdmi3"] || "" },
        { id: "source.hdmi4", name: "HDMI 4", type: "source", sourceType: 16, iconType: "hdmi", defaultDevice: LOCAL_DEVICES["source.hdmi4"] || "" },
        { id: "source.tv",    name: "Live TV", type: "source", sourceType: 0,  iconType: "tv" }
    ];

    var GEAR_ITEM = { id: "action.customize", name: "Customize", type: "gear" };

    var DEMO_APPS = [
        { id: "org.tizen.netflix-app",      name: "Netflix",      icon: "" },
        { id: "9Ur5IzDKqV.TizenYouTube",    name: "YouTube",      icon: "" },
        { id: "com.samsung.tv.aria-video",  name: "Apple TV",     icon: "" },
        { id: "org.tizen.primevideo",       name: "Prime Video",  icon: "" },
        { id: "MCmYXNxgcu.DisneyPlus",      name: "Disney+",      icon: "" },
        { id: "5b8c3eb16b.BeamCTVDev",      name: "HBO Max",      icon: "" },
        { id: "rJyOSqC6Up.PPlusIntl",       name: "Paramount+",   icon: "" },
        { id: "rJeHak5zRg.Spotify",         name: "Spotify",      icon: "" },
        { id: "vYmY3ACVaa.emby",            name: "Emby",         icon: "" },
        { id: "OGLLvqej7u.CrunchyrollWebApp", name: "Crunchyroll", icon: "" },
        { id: "mWK87Xghap.ABCiview",        name: "ABC iview",    icon: "" },
        { id: "OyE7OuxlUi.SBSOnDemand",     name: "SBS",          icon: "" },
        { id: "KaLitts8bq.tenplaySamsungTizen", name: "10",       icon: "" },
        { id: "GHI3a0zMSx.XboxGamePass",    name: "Xbox",         icon: "" },
        { id: "org.tizen.browser",          name: "Internet",     icon: "" }
    ];

    var prefs = loadPrefs();
    var allApps = [];
    var visibleApps = [];
    var bottomItems = [];

    // Focus: area is "apps" or "bottom"
    var focusArea = "apps";
    var focusIdx = 0;
    var scrollRow = 0;
    var movingAppIdx = -1;
    var movingBackupOrder = null;

    var modalState = null; // { title, items, index, onBack }
    var toastTimer = null;

    // Photo screensaver state
    var ssActive = false;
    var ssIdleTimer = null;
    var ssSlideTimer = null;
    var ssQueue = [];
    var ssFetching = false;
    var ssLayer = 0; // 0 -> ssImgA, 1 -> ssImgB
    var ssServerStatus = "Not checked";

    var appGridEl = document.getElementById("appGrid");
    var bottomRowEl = document.getElementById("bottomRow");
    var screensaverEl = document.getElementById("screensaver");
    var ssKeepAwake = document.getElementById("ssKeepAwake");
    var ssCanvasA = document.getElementById("ssCanvasA");
    var ssCanvasB = document.getElementById("ssCanvasB");
    var moveBannerEl = document.getElementById("moveBanner");
    var toastEl = document.getElementById("toast");
    var modalBackdropEl = document.getElementById("modalBackdrop");
    var modalTitleEl = document.getElementById("modalTitle");
    var modalListEl = document.getElementById("modalList");

    function defaultPrefs() {
        return {
            cols: 5,
            rows: 4, // total rows (top rows-1 for apps, bottom 1 row for HDMI inputs)
            showLabels: false,
            showCustomizeTile: true,
            ssIdleMins: 1,
            ssIntervalSecs: 20,
            ssFill: false,
            ssMulti: true,
            ssServer: LOCAL_CFG.ssServer || "http://nas.local:8787",
            order: [],
            hidden: {
                "source.tv": true // default bottom row = 4 HDMI inputs (+ optional Customize tile)
            },
            labels: {}
        };
    }

    function loadPrefs() {
        var d = defaultPrefs();
        try {
            var raw = localStorage.getItem(PREFS_KEY);
            if (!raw) return d;
            var p = JSON.parse(raw);
            if (p && typeof p === "object") {
                if (typeof p.cols === "number" && p.cols >= 3 && p.cols <= 7) d.cols = p.cols;
                if (typeof p.rows === "number" && p.rows >= 2 && p.rows <= 6) d.rows = p.rows;
                if (typeof p.showLabels === "boolean") d.showLabels = p.showLabels;
                if (typeof p.showCustomizeTile === "boolean") d.showCustomizeTile = p.showCustomizeTile;
                if (typeof p.ssIdleMins === "number") d.ssIdleMins = p.ssIdleMins;
                if (typeof p.ssIntervalSecs === "number" && p.ssIntervalSecs >= 5) d.ssIntervalSecs = p.ssIntervalSecs;
                if (typeof p.ssFill === "boolean") d.ssFill = p.ssFill;
                if (typeof p.ssMulti === "boolean") d.ssMulti = p.ssMulti;
                if (typeof p.ssServer === "string" && p.ssServer) d.ssServer = p.ssServer;
                if (Array.isArray(p.order)) d.order = p.order;
                if (p.hidden && typeof p.hidden === "object") d.hidden = p.hidden;
                if (p.labels && typeof p.labels === "object") d.labels = p.labels;
            }
        } catch (e) {}
        return d;
    }

    function savePrefs() {
        try {
            localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        } catch (e) {}
    }

    function loadVetroInputsCache() {
        try {
            var raw = localStorage.getItem(VETRO_INPUTS_CACHE_KEY);
            if (raw) {
                var parsed = JSON.parse(raw);
                if (parsed && typeof parsed === "object") return parsed;
            }
        } catch (e) {}
        return {};
    }

    function fetchVetroInputs() {
        if (!hasTizen()) return;
        function tryIdx(idx) {
            if (idx >= VETRO_BASES.length) {
                vetroStatusText = "Unreachable";
                return;
            }
            var base = VETRO_BASES[idx];
            var xhr = new XMLHttpRequest();
            xhr.open("GET", base + "/inputs", true);
            xhr.timeout = 2500;
            xhr.onreadystatechange = function () {
                if (xhr.readyState !== 4) return;
                if (xhr.status >= 200 && xhr.status < 300 && xhr.responseText) {
                    try {
                        var data = JSON.parse(xhr.responseText);
                        if (data && Array.isArray(data.items)) {
                            vetroBase = base;
                            var nextMap = {};
                            for (var i = 0; i < data.items.length; i++) {
                                var it = data.items[i];
                                if (typeof it.sourceType === "number") {
                                    nextMap[String(it.sourceType)] = {
                                        name: it.name || it.label || "",
                                        label: it.label || "",
                                        connected: it.connected === true,
                                        present: it.present !== false
                                    };
                                }
                            }
                            var prevStr = JSON.stringify(vetroInputsByType);
                            var nextStr = JSON.stringify(nextMap);
                            vetroInputsByType = nextMap;
                            vetroStatusText = "Connected (" + data.items.length + " inputs)";
                            if (prevStr !== nextStr) {
                                try { localStorage.setItem(VETRO_INPUTS_CACHE_KEY, nextStr); } catch (e) {}
                                renderAll();
                            }
                            return;
                        }
                    } catch (e) {}
                }
                if (xhr.status === 401 || xhr.status === 403) {
                    vetroStatusText = "HTTP " + xhr.status;
                }
                tryIdx(idx + 1);
            };
            xhr.onerror = function () { tryIdx(idx + 1); };
            xhr.ontimeout = function () { tryIdx(idx + 1); };
            try { xhr.send(); } catch (e) { tryIdx(idx + 1); }
        }
        tryIdx(0);
    }

    function showToast(msg) {
        if (!msg) return;
        toastEl.textContent = msg;
        toastEl.classList.remove("hidden");
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            toastEl.classList.add("hidden");
        }, 2000);
    }

    function hasTizen() {
        return typeof window.tizen !== "undefined" &&
               window.tizen.application &&
               typeof window.tizen.application.getAppsInfo === "function";
    }

    function registerRemoteKeys() {
        if (typeof window.tizen === "undefined" || !window.tizen.tvinputdevice) return;
        var keys = ["MediaPlayPause", "MediaPlay", "Info", "ColorF0Red", "ColorF1Green", "ColorF2Yellow", "ColorF3Blue"];
        for (var i = 0; i < keys.length; i++) {
            try { window.tizen.tvinputdevice.registerKey(keys[i]); } catch (e) {}
        }
    }

    function isRealApp(id, name) {
        if (!id || id === MY_APP_ID) return false;
        if (PRELOADED[id]) return true;
        if (/^vetrotvapp/i.test(id)) return true;
        if (SYSTEM_ID.test(id)) return false;
        if (TECH_NAME.test(String(name || ""))) return false;
        if (/^[A-Za-z0-9]{10}\.[A-Za-z0-9_-]+$/.test(id)) return true;
        if (/^\d{9,14}$/.test(id)) return true;
        return false;
    }

    function loadApps() {
        if (!hasTizen()) {
            buildAppList(DEMO_APPS);
            return;
        }
        var cachedRaw = null;
        try {
            cachedRaw = localStorage.getItem(APPS_CACHE_KEY);
            if (cachedRaw) {
                var parsed = JSON.parse(cachedRaw);
                if (Array.isArray(parsed) && parsed.length) {
                    buildAppList(parsed);
                }
            }
        } catch (e) {}

        try {
            window.tizen.application.getAppsInfo(function (list) {
                var apps = [];
                for (var i = 0; i < list.length; i++) {
                    var a = list[i];
                    if (!a.show) continue;
                    if (!isRealApp(a.id, a.name)) continue;
                    apps.push({
                        id: a.id,
                        name: a.name || a.id,
                        icon: a.iconPath || ""
                    });
                }
                apps.sort(function (x, y) {
                    return String(x.name).toLowerCase().localeCompare(String(y.name).toLowerCase());
                });
                var serialized = JSON.stringify(apps);
                if (serialized !== cachedRaw) {
                    try { localStorage.setItem(APPS_CACHE_KEY, serialized); } catch (e) {}
                    buildAppList(apps);
                }
            }, function () {
                if (!allApps.length) buildAppList([]);
            });
        } catch (e) {
            if (!allApps.length) buildAppList([]);
        }
    }

    function buildAppList(apps) {
        var map = {};
        var i;
        for (i = 0; i < apps.length; i++) {
            map[apps[i].id] = {
                id: apps[i].id,
                name: apps[i].name || apps[i].id,
                icon: apps[i].icon || "",
                type: "app"
            };
        }

        var ordered = [];
        var seen = {};
        for (i = 0; i < prefs.order.length; i++) {
            var oid = prefs.order[i];
            if (map[oid] && !seen[oid]) {
                ordered.push(map[oid]);
                seen[oid] = true;
            }
        }
        for (i = 0; i < apps.length; i++) {
            var id = apps[i].id;
            if (!seen[id]) {
                ordered.push(map[id]);
                seen[id] = true;
            }
        }

        allApps = ordered;
        refreshLayout();
    }

    function displayName(item) {
        if (prefs.labels[item.id]) return prefs.labels[item.id];
        if (item.type === "source") {
            var live = vetroInputsByType[String(item.sourceType)];
            if (live && live.name && live.name.toLowerCase() !== item.name.toLowerCase()) {
                return live.name;
            }
            if (item.defaultDevice) return item.defaultDevice;
            if (live && live.name) return live.name;
        }
        return item.name;
    }

    function appRowCount() {
        return bottomItems.length ? Math.max(1, prefs.rows - 1) : prefs.rows;
    }

    function getRowHeight() {
        // 1080 - 56 (#viewport vertical padding) = 1024px inner height
        var gap = 24;
        var innerH = 1080 - 56;
        if (bottomItems.length) {
            // app-area padding (18+12=30) + bottom-row padding (12+18=30) = 60px
            // inner gaps inside app-grid = max(0, prefs.rows - 2) * 24
            var avail = innerH - 60 - gap * Math.max(0, prefs.rows - 2);
            return Math.floor(avail / prefs.rows);
        }
        return Math.floor((innerH - 36 - gap * (prefs.rows - 1)) / prefs.rows);
    }

    function refreshLayout() {
        var i;
        visibleApps = [];
        for (i = 0; i < allApps.length; i++) {
            if (!prefs.hidden[allApps[i].id]) {
                visibleApps.push(allApps[i]);
            }
        }

        bottomItems = [];
        for (i = 0; i < SOURCE_ITEMS.length; i++) {
            if (!prefs.hidden[SOURCE_ITEMS[i].id]) {
                bottomItems.push(SOURCE_ITEMS[i]);
            }
        }
        if (prefs.showCustomizeTile) {
            bottomItems.push(GEAR_ITEM);
        }

        if (focusArea === "apps") {
            if (!visibleApps.length && bottomItems.length) {
                focusArea = "bottom";
                focusIdx = 0;
            } else if (focusIdx >= visibleApps.length) {
                focusIdx = Math.max(0, visibleApps.length - 1);
            }
        } else {
            if (!bottomItems.length && visibleApps.length) {
                focusArea = "apps";
                focusIdx = 0;
            } else if (focusIdx >= bottomItems.length) {
                focusIdx = Math.max(0, bottomItems.length - 1);
            }
        }

        renderAll();
    }

    function makeSvg(kind) {
        if (kind === "tv") {
            return '<svg class="tile-svg" viewBox="0 0 24 24">' +
                   '<rect x="2" y="5" width="20" height="13" rx="2"/>' +
                   '<line x1="8" y1="21" x2="16" y2="21"/>' +
                   '<line x1="12" y1="18" x2="12" y2="21"/>' +
                   '</svg>';
        }
        if (kind === "gear") {
            return '<svg class="tile-svg" viewBox="0 0 24 24">' +
                   '<circle cx="12" cy="12" r="3"/>' +
                   '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>' +
                   '</svg>';
        }
        // HDMI connector
        return '<svg class="tile-svg" viewBox="0 0 24 24">' +
               '<path d="M4 8h16l-1.5 7.5a2 2 0 0 1-2 1.5H7.5a2 2 0 0 1-2-1.5L4 8z"/>' +
               '<line x1="8" y1="12" x2="16" y2="12"/>' +
               '</svg>';
    }

    var LOCAL_TILES_BY_ID = {
        "org.tizen.netflix-app": "tiles/netflix-tile.png",
        "9Ur5IzDKqV.TizenYouTube": "tiles/youtube-tile.png",
        "com.samsung.tv.aria-video": "tiles/appletv-tile.png",
        "org.tizen.primevideo": "tiles/primevideo-tile.png",
        "rJeHak5zRg.Spotify": "tiles/spotify-tile.png",
        "MCmYXNxgcu.DisneyPlus": "tiles/disneyplus-tile.png",
        "5b8c3eb16b.BeamCTVDev": "tiles/hbomax-tile.png",
        "rJyOSqC6Up.PPlusIntl": "tiles/paramountplus-tile.png",
        "vYmY3ACVaa.emby": "tiles/emby-tile.png",
        "OGLLvqej7u.CrunchyrollWebApp": "tiles/crunchyroll-tile.png",
        "GHI3a0zMSx.XboxGamePass": "tiles/xbox-tile.png",
        "KaLitts8bq.tenplaySamsungTizen": "tiles/ten-tile.png",
        "OyE7OuxlUi.SBSOnDemand": "tiles/sbs-tile.png",
        "mWK87Xghap.ABCiview": "tiles/abciview-tile.png"
    };

    var LOCAL_TILES_BY_NAME = [
        [/^netflix$/i, "tiles/netflix-tile.png"],
        [/^youtube$/i, "tiles/youtube-tile.png"],
        [/^apple tv/i, "tiles/appletv-tile.png"],
        [/^prime video$/i, "tiles/primevideo-tile.png"],
        [/^spotify/i, "tiles/spotify-tile.png"],
        [/^disney\+?$/i, "tiles/disneyplus-tile.png"],
        [/^(hbo )?max$/i, "tiles/hbomax-tile.png"],
        [/^paramount/i, "tiles/paramountplus-tile.png"],
        [/^emby$/i, "tiles/emby-tile.png"],
        [/^crunchyroll$/i, "tiles/crunchyroll-tile.png"],
        [/^xbox$/i, "tiles/xbox-tile.png"],
        [/^10(\s*play)?$/i, "tiles/ten-tile.png"],
        [/^sbs\b/i, "tiles/sbs-tile.png"],
        [/^abc\s*iview$/i, "tiles/abciview-tile.png"]
    ];

    function findLocalTile(item) {
        if (LOCAL_TILES_BY_ID[item.id]) return LOCAL_TILES_BY_ID[item.id];
        var n = String(item.name || "").trim();
        for (var i = 0; i < LOCAL_TILES_BY_NAME.length; i++) {
            if (LOCAL_TILES_BY_NAME[i][0].test(n)) return LOCAL_TILES_BY_NAME[i][1];
        }
        return null;
    }

    function unifyTileIcon(tile, img) {
        var w = img.naturalWidth || 0;
        var h = img.naturalHeight || 0;
        if (!w || !h) return;

        // Wide banners fill the rounded tile edge-to-edge
        if (w / h >= 1.32) {
            img.className = "tile-icon is-cover";
            return;
        }

        // Sample corners & content bounding box so padded native icons fill the frame uniformly
        try {
            var c = document.createElement("canvas");
            var sw = 48, sh = 48;
            c.width = sw;
            c.height = sh;
            var ctx = c.getContext("2d");
            ctx.drawImage(img, 0, 0, sw, sh);
            var imgData = ctx.getImageData(0, 0, sw, sh).data;

            function px(x, y) {
                var idx = (y * sw + x) * 4;
                return [imgData[idx], imgData[idx + 1], imgData[idx + 2], imgData[idx + 3]];
            }

            var corners = [px(1, 1), px(sw - 2, 1), px(1, sh - 2), px(sw - 2, sh - 2)];
            var allOpaque = true;
            var allTransparent = true;
            var i;
            for (i = 0; i < corners.length; i++) {
                if (corners[i][3] < 210) allOpaque = false;
                if (corners[i][3] > 40) allTransparent = false;
            }

            var r0 = corners[0][0], g0 = corners[0][1], b0 = corners[0][2];
            var uniformBg = false;
            if (allOpaque) {
                uniformBg = true;
                for (i = 1; i < corners.length; i++) {
                    if (Math.abs(corners[i][0] - r0) > 28 ||
                        Math.abs(corners[i][1] - g0) > 28 ||
                        Math.abs(corners[i][2] - b0) > 28) {
                        uniformBg = false;
                        break;
                    }
                }
            }

            if (allOpaque && !uniformBg) {
                img.className = "tile-icon is-cover";
                return;
            }

            if (uniformBg) {
                tile.style.backgroundColor = "rgb(" + r0 + "," + g0 + "," + b0 + ")";
                img.className = "tile-icon is-matched";
            } else {
                img.className = "tile-icon";
            }

            // Compute non-background bounding box to zoom up over-padded native icons
            var minX = sw, maxX = 0, minY = sh, maxY = 0, found = false;
            var x, y, p, diff;
            for (y = 0; y < sh; y++) {
                for (x = 0; x < sw; x++) {
                    p = px(x, y);
                    if (allTransparent) {
                        diff = p[3] > 30;
                    } else {
                        diff = p[3] > 30 && (
                            Math.abs(p[0] - r0) > 24 ||
                            Math.abs(p[1] - g0) > 24 ||
                            Math.abs(p[2] - b0) > 24
                        );
                    }
                    if (diff) {
                        found = true;
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }
            if (found) {
                var fracH = (maxY - minY + 1) / sh;
                var fracW = (maxX - minX + 1) / sw;
                var frac = Math.max(fracH, fracW);
                if (frac > 0.15 && frac < 0.72) {
                    var boost = Math.min(1.8, 0.74 / frac);
                    img.style.transform = "scale(" + boost.toFixed(2) + ")";
                }
            }
        } catch (e) {
            // Tainted canvas fallback
        }
    }

    var DEVICE_TILES_BY_NAME = [
        [/switch|nintendo/i, "tiles/switch-tile.png"],
        [/ps5|playstation\s*5|playstation/i, "tiles/ps5-tile.png"],
        [/xbox/i, "tiles/xboxseries-tile.png"],
        [/apple\s*tv/i, "tiles/appletv-tile.png"],
        [/^pc$/i, "tiles/pc-tile.png"],
        [/^mac$/i, "tiles/mac-tile.png"]
    ];

    function findDeviceTile(label) {
        var n = String(label || "").trim();
        for (var i = 0; i < DEVICE_TILES_BY_NAME.length; i++) {
            if (DEVICE_TILES_BY_NAME[i][0].test(n)) return DEVICE_TILES_BY_NAME[i][1];
        }
        return null;
    }

    function createTileEl(item) {
        var tile = document.createElement("div");
        tile.className = "tile" + (item.type === "source" ? " source-tile" : item.type === "gear" ? " gear-tile" : "");

        var iconWrap = document.createElement("div");
        iconWrap.className = "tile-icon-wrap";

        if (item.type === "source") {
            var live = vetroInputsByType[String(item.sourceType)];
            var title = displayName(item);
            if (live && live.present === false && !live.connected && !item.defaultDevice) {
                tile.classList.add("is-empty");
            }
            var devTile = findDeviceTile(title);
            function renderFallbackSource() {
                iconWrap.innerHTML = "";
                var showPortSub = title.toLowerCase() !== item.name.toLowerCase();
                iconWrap.innerHTML = makeSvg(item.iconType) +
                    '<div class="source-badge"></div>' +
                    (showPortSub ? '<div class="source-sub"></div>' : '');
                iconWrap.querySelector(".source-badge").textContent = title;
                if (showPortSub) {
                    iconWrap.querySelector(".source-sub").textContent = item.name;
                }
            }
            if (devTile) {
                var devImg = document.createElement("img");
                devImg.className = "tile-icon is-cover";
                devImg.alt = title;
                var cap = document.createElement("div");
                cap.className = "source-caption";
                cap.textContent = title + " · " + item.name;
                devImg.onerror = function () {
                    if (cap.parentNode) cap.parentNode.removeChild(cap);
                    renderFallbackSource();
                };
                devImg.src = devTile;
                iconWrap.appendChild(devImg);
                tile.appendChild(iconWrap);
                tile.appendChild(cap);
                return tile;
            }
            renderFallbackSource();
            tile.appendChild(iconWrap);
            return tile;
        }

        if (item.type === "gear") {
            iconWrap.innerHTML = makeSvg("gear");
            tile.appendChild(iconWrap);
            return tile;
        }

        function attachNativeOrFallback(t, wrap, appItem) {
            wrap.innerHTML = "";
            if (appItem.icon) {
                var nImg = document.createElement("img");
                nImg.className = "tile-icon";
                nImg.alt = displayName(appItem);
                nImg.onload = function () { unifyTileIcon(t, nImg); };
                nImg.onerror = function () {
                    wrap.innerHTML = "";
                    var fb = document.createElement("div");
                    fb.className = "tile-fallback";
                    fb.textContent = displayName(appItem);
                    wrap.appendChild(fb);
                };
                nImg.src = appItem.icon;
                wrap.appendChild(nImg);
            } else {
                var fb2 = document.createElement("div");
                fb2.className = "tile-fallback";
                fb2.textContent = displayName(appItem);
                wrap.appendChild(fb2);
            }
        }

        var localTile = findLocalTile(item);

        if (localTile) {
            var localImg = document.createElement("img");
            localImg.className = "tile-icon is-cover";
            localImg.alt = displayName(item);
            (function (t, wrap, appItem) {
                localImg.onerror = function () { attachNativeOrFallback(t, wrap, appItem); };
            })(tile, iconWrap, item);
            localImg.src = localTile;
            iconWrap.appendChild(localImg);
        } else {
            attachNativeOrFallback(tile, iconWrap, item);
        }

        var lbl = document.createElement("div");
        lbl.className = "tile-label";
        lbl.textContent = displayName(item);

        tile.appendChild(iconWrap);
        tile.appendChild(lbl);
        return tile;
    }

    function renderAll() {
        document.body.classList.toggle("no-labels", !prefs.showLabels);

        var rowH = getRowHeight();
        appGridEl.style.gridTemplateColumns = "repeat(" + prefs.cols + ", minmax(0, 1fr))";
        appGridEl.style.gridAutoRows = rowH + "px";

        appGridEl.innerHTML = "";
        for (var i = 0; i < visibleApps.length; i++) {
            appGridEl.appendChild(createTileEl(visibleApps[i]));
        }

        if (bottomItems.length) {
            bottomRowEl.classList.remove("hidden");
            bottomRowEl.style.gridTemplateColumns = "repeat(" + bottomItems.length + ", minmax(0, 1fr))";
            bottomRowEl.style.gridAutoRows = rowH + "px";
            bottomRowEl.innerHTML = "";
            for (var j = 0; j < bottomItems.length; j++) {
                bottomRowEl.appendChild(createTileEl(bottomItems[j]));
            }
        } else {
            bottomRowEl.classList.add("hidden");
            bottomRowEl.innerHTML = "";
        }

        updateFocusVisuals();
    }

    function updateFocusVisuals() {
        var i;
        var appTiles = appGridEl.children;
        for (i = 0; i < appTiles.length; i++) {
            appTiles[i].classList.toggle("focused", focusArea === "apps" && i === focusIdx && movingAppIdx === -1);
            appTiles[i].classList.toggle("moving", focusArea === "apps" && i === focusIdx && movingAppIdx !== -1);
        }

        var botTiles = bottomRowEl.children;
        for (i = 0; i < botTiles.length; i++) {
            botTiles[i].classList.toggle("focused", focusArea === "bottom" && i === focusIdx);
        }

        var visibleRows = appRowCount();
        if (focusArea === "apps" && visibleApps.length) {
            var curRow = Math.floor(focusIdx / prefs.cols);
            if (curRow < scrollRow) {
                scrollRow = curRow;
            } else if (curRow >= scrollRow + visibleRows) {
                scrollRow = curRow - visibleRows + 1;
            }
        }
        var totalAppRows = Math.ceil(visibleApps.length / prefs.cols);
        var maxScroll = Math.max(0, totalAppRows - visibleRows);
        if (scrollRow > maxScroll) scrollRow = maxScroll;

        var step = getRowHeight() + 24;
        appGridEl.style.transform = "translate3d(0," + (-scrollRow * step) + "px,0)";
    }

    function switchToSource(item) {
        if (!hasTizen()) {
            showToast("Switch to " + displayName(item));
            return;
        }
        showToast("Switching to " + displayName(item) + "…");

        function fallbackTizen() {
            var tz = window.tizen;
            var n = String(item.sourceType);
            var icon = "/usr/apps/com.samsung.tv.theme-resource/shared/res/org.tizen.menu/Settings_Popup/device_icon/" +
                       (item.sourceType >= 13 && item.sourceType <= 16 ? "r_icon_device_s_hdmi" + (item.sourceType - 12) : "r_icon_device_s_tv") + ".webp";
            var extra = [
                ["change_source", n],
                ["sourceType", n],
                ["sourceName", displayName(item).replace(/[^A-Za-z0-9 +-]/g, "") || item.name],
                ["sourceIcon", icon],
                ["mbrIndex", "-2"]
            ];
            try {
                var data = extra.map(function (kv) {
                    return new tz.ApplicationControlData(kv[0], [kv[1]]);
                });
                var ctl = new tz.ApplicationControl("http://tizen.org/appcontrol/operation/default", null, null, null, data);
                tz.application.launchAppControl(ctl, "org.tizen.tv-viewer", function () {}, function () {
                    showToast("Unable to switch to " + displayName(item));
                });
            } catch (e) {
                showToast("Unable to switch input");
            }
        }

        // Try Vetro POST /inputs first, fall back to Tizen tv-viewer
        try {
            var xhr = new XMLHttpRequest();
            xhr.open("POST", vetroBase + "/inputs", true);
            xhr.setRequestHeader("Content-Type", "application/json");
            xhr.timeout = 2000;
            xhr.onreadystatechange = function () {
                if (xhr.readyState !== 4) return;
                if (xhr.status < 200 || xhr.status >= 300) {
                    fallbackTizen();
                }
            };
            xhr.onerror = fallbackTizen;
            xhr.ontimeout = fallbackTizen;
            xhr.send(JSON.stringify({ sourceType: item.sourceType }));
        } catch (e) {
            fallbackTizen();
        }
    }

    function launchCurrent() {
        var item = focusArea === "apps" ? visibleApps[focusIdx] : bottomItems[focusIdx];
        if (!item) return;
        if (item.type === "gear") {
            openMainMenu();
            return;
        }
        if (item.type === "source") {
            switchToSource(item);
            return;
        }
        if (!hasTizen()) {
            showToast("Launch: " + displayName(item));
            return;
        }
        try {
            window.tizen.application.launch(item.id, function () {}, function () {
                showToast("Failed to launch " + displayName(item));
            });
        } catch (e) {
            showToast("Failed to launch " + displayName(item));
        }
    }

    function openSmartHub() {
        if (!hasTizen()) {
            showToast("Open Samsung Smart Hub");
            return;
        }
        try {
            window.tizen.application.launch("com.samsung.tv.coba.newhome", function () {}, function () {
                try { window.tizen.application.getCurrentApplication().hide(); } catch (e) {}
            });
        } catch (e) {
            try { window.tizen.application.getCurrentApplication().hide(); } catch (e2) {}
        }
    }

    /* ---------- Move Mode (for apps) ---------- */
    function enterMoveMode() {
        if (focusArea !== "apps" || !visibleApps.length) return;
        movingAppIdx = focusIdx;
        movingBackupOrder = allApps.map(function (x) { return x.id; });
        moveBannerEl.classList.remove("hidden");
        updateFocusVisuals();
    }

    function commitMoveMode() {
        prefs.order = allApps.map(function (x) { return x.id; });
        savePrefs();
        movingAppIdx = -1;
        movingBackupOrder = null;
        moveBannerEl.classList.add("hidden");
        updateFocusVisuals();
    }

    function cancelMoveMode() {
        if (movingBackupOrder) {
            prefs.order = movingBackupOrder;
            var byId = {};
            for (var i = 0; i < allApps.length; i++) byId[allApps[i].id] = allApps[i];
            var restored = [];
            for (var j = 0; j < movingBackupOrder.length; j++) {
                if (byId[movingBackupOrder[j]]) restored.push(byId[movingBackupOrder[j]]);
            }
            allApps = restored;
        }
        movingAppIdx = -1;
        movingBackupOrder = null;
        moveBannerEl.classList.add("hidden");
        refreshLayout();
    }

    function swapVisibleApps(fromIdx, toIdx) {
        if (fromIdx === toIdx || toIdx < 0 || toIdx >= visibleApps.length) return;
        var aId = visibleApps[fromIdx].id;
        var bId = visibleApps[toIdx].id;
        var ai = -1, bi = -1;
        for (var i = 0; i < allApps.length; i++) {
            if (allApps[i].id === aId) ai = i;
            if (allApps[i].id === bId) bi = i;
        }
        if (ai === -1 || bi === -1) return;
        var moved = allApps.splice(ai, 1)[0];
        allApps.splice(bi, 0, moved);
        focusIdx = toIdx;
        movingAppIdx = toIdx;
        refreshLayout();
    }

    /* ---------- Modals ---------- */
    function openModal(title, items, onBack) {
        modalState = {
            title: title,
            items: items,
            index: 0,
            onBack: onBack || closeModal
        };
        modalTitleEl.textContent = title;
        renderModal();
        modalBackdropEl.classList.remove("hidden");
    }

    function closeModal() {
        modalState = null;
        modalBackdropEl.classList.add("hidden");
    }

    function renderModal() {
        if (!modalState) return;
        modalListEl.innerHTML = "";
        for (var i = 0; i < modalState.items.length; i++) {
            var it = modalState.items[i];
            var row = document.createElement("div");
            row.className = "modal-item" + (i === modalState.index ? " focused" : "");
            var spanL = document.createElement("span");
            spanL.textContent = it.label;
            row.appendChild(spanL);
            if (it.value !== undefined && it.value !== "") {
                var spanV = document.createElement("span");
                spanV.className = "modal-val" + (it.off ? " off" : "");
                spanV.textContent = it.value;
                row.appendChild(spanV);
            }
            modalListEl.appendChild(row);
        }
        var focusedEl = modalListEl.children[modalState.index];
        if (focusedEl && focusedEl.scrollIntoView) {
            focusedEl.scrollIntoView({ block: "nearest" });
        }
    }

    function openMainMenu() {
        var cur = focusArea === "apps" ? visibleApps[focusIdx] : bottomItems[focusIdx];
        var opts = [];

        if (cur && cur.type === "app") {
            opts.push({
                label: "Move “" + displayName(cur) + "”",
                run: function () { closeModal(); enterMoveMode(); }
            });
            opts.push({
                label: "Hide “" + displayName(cur) + "”",
                run: function () {
                    prefs.hidden[cur.id] = true;
                    savePrefs();
                    closeModal();
                    refreshLayout();
                    showToast("Hidden " + displayName(cur));
                }
            });
        } else if (cur && cur.type === "source") {
            opts.push({
                label: "Rename “" + displayName(cur) + "”",
                run: function () { openRenameModal(cur, openMainMenu); }
            });
        }

        opts.push({
            label: "Choose Apps",
            value: visibleApps.length + " / " + allApps.length + " shown",
            run: function () { openPickAppsModal(); }
        });
        opts.push({
            label: "HDMI & Bottom Row",
            run: function () { openSourcesModal(); }
        });
        opts.push({
            label: "Screensaver (Synology)",
            value: prefs.ssIdleMins ? prefs.ssIdleMins + " min" : "Off",
            off: !prefs.ssIdleMins,
            run: function () { openScreensaverModal(); }
        });
        opts.push({
            label: "Grid Size & Display",
            value: prefs.cols + " × " + prefs.rows,
            run: function () { openSettingsModal(); }
        });
        opts.push({
            label: "Open Samsung Smart Hub",
            run: function () { closeModal(); openSmartHub(); }
        });

        openModal("Customize Grid", opts, closeModal);
    }

    function openPickAppsModal() {
        function rebuild(keepIdx) {
            var opts = [];
            for (var i = 0; i < allApps.length; i++) {
                (function (app, idx) {
                    var isHidden = !!prefs.hidden[app.id];
                    opts.push({
                        label: displayName(app),
                        value: isHidden ? "Hidden" : "Shown",
                        off: isHidden,
                        run: function () {
                            if (prefs.hidden[app.id]) {
                                delete prefs.hidden[app.id];
                            } else {
                                prefs.hidden[app.id] = true;
                            }
                            savePrefs();
                            refreshLayout();
                            rebuild(idx);
                        }
                    });
                })(allApps[i], i);
            }
            openModal("Choose Apps (OK to toggle)", opts, openMainMenu);
            if (typeof keepIdx === "number" && keepIdx < modalState.items.length) {
                modalState.index = keepIdx;
                renderModal();
            }
        }
        rebuild(0);
    }

    function openSourcesModal() {
        function rebuild(keepIdx) {
            var opts = [];
            for (var i = 0; i < SOURCE_ITEMS.length; i++) {
                (function (src, idx) {
                    var isHidden = !!prefs.hidden[src.id];
                    opts.push({
                        label: src.name + (prefs.labels[src.id] && prefs.labels[src.id] !== src.name ? " (" + prefs.labels[src.id] + ")" : ""),
                        value: isHidden ? "Hidden" : "Shown",
                        off: isHidden,
                        onRight: function () { openRenameModal(src, function () { rebuild(idx); }); },
                        run: function () {
                            if (prefs.hidden[src.id]) {
                                delete prefs.hidden[src.id];
                            } else {
                                prefs.hidden[src.id] = true;
                            }
                            savePrefs();
                            refreshLayout();
                            rebuild(idx);
                        }
                    });
                })(SOURCE_ITEMS[i], i);
            }
            opts.push({
                label: "Rename an HDMI Input…",
                run: function () { openWhichRenameModal(); }
            });
            opts.push({
                label: "Customize Gear Tile (Bottom Row)",
                value: prefs.showCustomizeTile ? "Shown" : "Hidden",
                off: !prefs.showCustomizeTile,
                run: function () {
                    prefs.showCustomizeTile = !prefs.showCustomizeTile;
                    savePrefs();
                    refreshLayout();
                    rebuild(SOURCE_ITEMS.length + 1);
                }
            });
            opts.push({
                label: "Vetro Live Inputs",
                value: vetroStatusText,
                run: function () {
                    fetchVetroInputs();
                    showToast("Refreshing inputs from Vetro…");
                    setTimeout(function () { rebuild(SOURCE_ITEMS.length + 2); }, 900);
                }
            });
            openModal("HDMI & Bottom Row", opts, openMainMenu);
            if (typeof keepIdx === "number" && keepIdx < modalState.items.length) {
                modalState.index = keepIdx;
                renderModal();
            }
        }
        rebuild(0);
    }

    function openWhichRenameModal() {
        var opts = [];
        for (var i = 0; i < SOURCE_ITEMS.length; i++) {
            (function (src) {
                opts.push({
                    label: src.name,
                    value: displayName(src),
                    run: function () { openRenameModal(src, openWhichRenameModal); }
                });
            })(SOURCE_ITEMS[i]);
        }
        openModal("Rename Input", opts, openSourcesModal);
    }

    function openRenameModal(src, backFn) {
        var opts = [];
        for (var i = 0; i < HDMI_PRESETS.length; i++) {
            (function (label) {
                opts.push({
                    label: label,
                    value: displayName(src) === label ? "Current" : "",
                    run: function () {
                        prefs.labels[src.id] = label;
                        savePrefs();
                        renderAll();
                        showToast(src.name + " → " + label);
                        backFn();
                    }
                });
            })(HDMI_PRESETS[i]);
        }
        openModal("Rename " + src.name, opts, backFn);
    }

    /* ---------- Photo Screensaver (Synology NAS) ---------- */
    function setTvScreenSaver(enabled) {
        try {
            if (window.webapis && window.webapis.appcommon && window.webapis.appcommon.setScreenSaver) {
                var states = window.webapis.appcommon.AppCommonScreenSaverState || {};
                var st = enabled
                    ? (states.SCREEN_SAVER_ON != null ? states.SCREEN_SAVER_ON : 1)
                    : (states.SCREEN_SAVER_OFF != null ? states.SCREEN_SAVER_OFF : 0);
                window.webapis.appcommon.setScreenSaver(st, function () {}, function () {});
            }
        } catch (e) {}
        try {
            if (window.tizen && window.tizen.power) {
                if (enabled) window.tizen.power.release("SCREEN");
                else window.tizen.power.request("SCREEN", "SCREEN_NORMAL");
            }
        } catch (e) {}
        try {
            if (ssKeepAwake) {
                if (enabled) {
                    ssKeepAwake.pause();
                    ssKeepAwake.removeAttribute("src");
                    ssKeepAwake.load();
                } else {
                    ssKeepAwake.src = "keepawake.mp4";
                    ssKeepAwake.muted = true;
                    ssKeepAwake.loop = true;
                    var p = ssKeepAwake.play();
                    if (p && p.catch) p.catch(function () {});
                }
            }
        } catch (e) {}
    }

    function checkNasStatus(cb) {
        var base = prefs.ssServer.replace(/\/+$/, "");
        var xhr = new XMLHttpRequest();
        xhr.open("GET", base + "/status", true);
        xhr.timeout = 2500;
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4) return;
            if (xhr.status >= 200 && xhr.status < 300 && xhr.responseText) {
                try {
                    var d = JSON.parse(xhr.responseText);
                    if (d && d.ok) {
                        ssServerStatus = d.count + " photos" + (d.scanning ? " (scanning…)" : "");
                        if (cb) cb(true);
                        return;
                    }
                } catch (e) {}
            }
            ssServerStatus = "Offline (" + base + ")";
            if (cb) cb(false);
        };
        xhr.onerror = function () { ssServerStatus = "Offline (" + base + ")"; if (cb) cb(false); };
        xhr.ontimeout = function () { ssServerStatus = "Offline (" + base + ")"; if (cb) cb(false); };
        try { xhr.send(); } catch (e) { ssServerStatus = "Offline"; if (cb) cb(false); }
    }

    function fetchPhotoBatch(cb) {
        if (ssFetching) return;
        ssFetching = true;
        var base = prefs.ssServer.replace(/\/+$/, "");
        var xhr = new XMLHttpRequest();
        xhr.open("GET", base + "/random?count=40", true);
        xhr.timeout = 4000;
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4) return;
            ssFetching = false;
            if (xhr.status >= 200 && xhr.status < 300 && xhr.responseText) {
                try {
                    var d = JSON.parse(xhr.responseText);
                    if (d && Array.isArray(d.items) && d.items.length) {
                        for (var i = 0; i < d.items.length; i++) {
                            var u = d.items[i].url;
                            if (u) ssQueue.push(u.indexOf("http") === 0 ? u : base + u);
                        }
                        ssServerStatus = (d.total || d.items.length) + " photos";
                        if (cb) cb(true);
                        return;
                    }
                } catch (e) {}
            }
            ssServerStatus = "Offline (" + base + ")";
            if (cb) cb(false);
        };
        xhr.onerror = function () { ssFetching = false; if (cb) cb(false); };
        xhr.ontimeout = function () { ssFetching = false; if (cb) cb(false); };
        try { xhr.send(); } catch (e) { ssFetching = false; if (cb) cb(false); }
    }

    /* Parse JPEG EXIF Orientation (1-8) and raw SOF dimensions from ArrayBuffer */
    function parseJpegMeta(buf) {
        var meta = { orientation: 1, rawW: 0, rawH: 0 };
        try {
            var v = new DataView(buf);
            if (v.byteLength < 4 || v.getUint16(0, false) !== 0xFFD8) return meta;
            var off = 2, len = v.byteLength;
            while (off + 4 < len) {
                if (v.getUint8(off) !== 0xFF) break;
                var marker = v.getUint8(off + 1);
                if (marker === 0xDA || marker === 0xD9) break;
                var segLen = v.getUint16(off + 2, false);
                if (segLen < 2 || off + 2 + segLen > len) break;

                // EXIF APP1
                if (marker === 0xE1 && segLen >= 16 && v.getUint32(off + 4, false) === 0x45786966) {
                    var tiff = off + 10;
                    var little = v.getUint16(tiff, false) === 0x4949;
                    var ifd = tiff + v.getUint32(tiff + 4, little);
                    if (ifd + 2 <= len) {
                        var tags = v.getUint16(ifd, little);
                        for (var i = 0; i < tags; i++) {
                            var ent = ifd + 2 + i * 12;
                            if (ent + 12 > len) break;
                            if (v.getUint16(ent, little) === 0x0112) {
                                meta.orientation = v.getUint16(ent + 8, little) || 1;
                                break;
                            }
                        }
                    }
                }
                // SOF0 / SOF1 / SOF2 raw dimensions (before any browser EXIF rotation)
                if ((marker === 0xC0 || marker === 0xC1 || marker === 0xC2) && segLen >= 9) {
                    meta.rawH = v.getUint16(off + 5, false);
                    meta.rawW = v.getUint16(off + 7, false);
                }
                off += 2 + segLen;
            }
        } catch (e) {}
        return meta;
    }

    function roundedRectPath(ctx, x, y, w, h, r) {
        ctx.beginPath();
        if (!r || r <= 0) {
            ctx.rect(x, y, w, h);
            return;
        }
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    function drawPhotoInRect(ctx, img, meta, x, y, w, h, fill, radius) {
        var imgW = img.naturalWidth || img.width;
        var imgH = img.naturalHeight || img.height;
        if (!imgW || !imgH) return;

        var ori = (meta && meta.orientation) || 1;
        // Guard against double-rotation if an engine already applied EXIF orientation
        if (ori >= 5 && ori <= 8 && meta.rawW && meta.rawH && meta.rawW !== meta.rawH) {
            if ((meta.rawW > meta.rawH) !== (imgW > imgH)) {
                ori = 1;
            }
        }

        var swapped = ori >= 5 && ori <= 8;
        var dispW = swapped ? imgH : imgW;
        var dispH = swapped ? imgW : imgH;
        var scale = fill
            ? Math.max(w / dispW, h / dispH)
            : Math.min(w / dispW, h / dispH);
        var drawW = imgW * scale;
        var drawH = imgH * scale;

        ctx.save();
        roundedRectPath(ctx, x, y, w, h, radius);
        ctx.clip();
        ctx.translate(x + w / 2, y + h / 2);
        if (ori === 2) { ctx.scale(-1, 1); }
        else if (ori === 3) { ctx.rotate(Math.PI); }
        else if (ori === 4) { ctx.scale(1, -1); }
        else if (ori === 5) { ctx.rotate(Math.PI / 2); ctx.scale(1, -1); }
        else if (ori === 6) { ctx.rotate(Math.PI / 2); }
        else if (ori === 7) { ctx.rotate(-Math.PI / 2); ctx.scale(1, -1); }
        else if (ori === 8) { ctx.rotate(-Math.PI / 2); }
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
    }

    function loadOrientedPhoto(url, cb) {
        var xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.responseType = "arraybuffer";
        xhr.timeout = 8000;
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4) return;
            if (xhr.status >= 200 && xhr.status < 300 && xhr.response) {
                var buf = xhr.response;
                var meta = parseJpegMeta(buf);
                var ctype = xhr.getResponseHeader("Content-Type") || "image/jpeg";
                var blobUrl = URL.createObjectURL(new Blob([buf], { type: ctype }));
                var img = new Image();
                img.onload = function () {
                    URL.revokeObjectURL(blobUrl);
                    cb({ img: img, meta: meta });
                };
                img.onerror = function () {
                    URL.revokeObjectURL(blobUrl);
                    cb(null);
                };
                img.src = blobUrl;
            } else {
                cb(null);
            }
        };
        xhr.onerror = function () { cb(null); };
        xhr.ontimeout = function () { cb(null); };
        try { xhr.send(); } catch (e) { cb(null); }
    }

    var ssSlideCount = 0;

    function pickSlideSlots() {
        ssSlideCount++;
        // Mostly single full-screen photos, with varied multi-photo collages mixed in (~40%)
        if (!prefs.ssMulti || ssSlideCount === 1 || Math.random() < 0.56) {
            return { single: true, slots: [{ x: 0, y: 0, w: 1920, h: 1080 }] };
        }
        var m = 28, g = 22;
        var W = 1920 - 2 * m, H = 1080 - 2 * m;
        var r = Math.random();
        if (r < 0.34) {
            // 2-up diptych side by side
            var w2 = Math.floor((W - g) / 2);
            return { single: false, slots: [
                { x: m, y: m, w: w2, h: H },
                { x: m + w2 + g, y: m, w: W - w2 - g, h: H }
            ] };
        }
        if (r < 0.60) {
            // Hero left + 2 stacked right (or mirrored)
            var bigW = Math.floor((W - g) * 0.62);
            var smW = W - g - bigW;
            var smH = Math.floor((H - g) / 2);
            if (Math.random() < 0.5) {
                return { single: false, slots: [
                    { x: m, y: m, w: bigW, h: H },
                    { x: m + bigW + g, y: m, w: smW, h: smH },
                    { x: m + bigW + g, y: m + smH + g, w: smW, h: H - smH - g }
                ] };
            }
            return { single: false, slots: [
                { x: m, y: m, w: smW, h: smH },
                { x: m, y: m + smH + g, w: smW, h: H - smH - g },
                { x: m + smW + g, y: m, w: bigW, h: H }
            ] };
        }
        if (r < 0.82) {
            // 3-up vertical gallery triptych
            var w3 = Math.floor((W - 2 * g) / 3);
            return { single: false, slots: [
                { x: m, y: m, w: w3, h: H },
                { x: m + w3 + g, y: m, w: w3, h: H },
                { x: m + 2 * (w3 + g), y: m, w: W - 2 * (w3 + g), h: H }
            ] };
        }
        // 2x2 mosaic
        var cw = Math.floor((W - g) / 2);
        var ch = Math.floor((H - g) / 2);
        return { single: false, slots: [
            { x: m, y: m, w: cw, h: ch },
            { x: m + cw + g, y: m, w: W - cw - g, h: ch },
            { x: m, y: m + ch + g, w: cw, h: H - ch - g },
            { x: m + cw + g, y: m + ch + g, w: W - cw - g, h: H - ch - g }
        ] };
    }

    var ssSlideSeq = 0;

    function showNextPhoto() {
        if (!ssActive) return;
        if (ssSlideTimer) { clearTimeout(ssSlideTimer); ssSlideTimer = null; }
        if (ssQueue.length < 10) fetchPhotoBatch();
        if (!ssQueue.length) {
            fetchPhotoBatch(function (ok) {
                if (ok && ssActive) showNextPhoto();
                else if (ssActive) stopScreensaver();
            });
            return;
        }

        var layout = pickSlideSlots();
        var need = Math.min(layout.slots.length, ssQueue.length);
        if (need < layout.slots.length) {
            layout = { single: true, slots: [{ x: 0, y: 0, w: 1920, h: 1080 }] };
            need = 1;
        }

        var urls = [];
        for (var i = 0; i < need; i++) urls.push(ssQueue.shift());

        var seq = ++ssSlideSeq;
        var nextEl = ssLayer === 0 ? ssCanvasA : ssCanvasB;
        var prevEl = ssLayer === 0 ? ssCanvasB : ssCanvasA;
        var loaded = new Array(need);
        var doneCount = 0;

        for (var k = 0; k < need; k++) {
            (function (idx, u) {
                loadOrientedPhoto(u, function (res) {
                    if (!ssActive || seq !== ssSlideSeq) return;
                    loaded[idx] = res;
                    doneCount++;
                    if (doneCount < need) return;

                    var valid = [];
                    for (var j = 0; j < loaded.length; j++) {
                        if (loaded[j]) valid.push(loaded[j]);
                    }
                    if (!valid.length) {
                        ssSlideTimer = setTimeout(showNextPhoto, 600);
                        return;
                    }

                    var ctx = nextEl.getContext("2d");
                    ctx.fillStyle = "#000000";
                    ctx.fillRect(0, 0, 1920, 1080);

                    if (layout.single || valid.length < layout.slots.length) {
                        drawPhotoInRect(ctx, valid[0].img, valid[0].meta, 0, 0, 1920, 1080, !!prefs.ssFill, 0);
                    } else {
                        for (var s = 0; s < layout.slots.length; s++) {
                            var sl = layout.slots[s];
                            drawPhotoInRect(ctx, valid[s].img, valid[s].meta, sl.x, sl.y, sl.w, sl.h, true, 16);
                        }
                    }

                    nextEl.classList.add("active");
                    prevEl.classList.remove("active");
                    ssLayer = ssLayer === 0 ? 1 : 0;
                    ssSlideTimer = setTimeout(showNextPhoto, prefs.ssIntervalSecs * 1000);
                });
            })(k, urls[k]);
        }
    }

    function startScreensaver(manual) {
        if (ssActive) return;
        if (!manual && (modalState || movingAppIdx !== -1 || document.hidden)) return;
        fetchPhotoBatch(function (ok) {
            if (!ok || !ssQueue.length) {
                if (manual) showToast("NAS photo server offline (" + prefs.ssServer + ")");
                return;
            }
            if (modalState) closeModal();
            ssActive = true;
            ssSlideCount = 0;
            ssCanvasA.classList.remove("active");
            ssCanvasB.classList.remove("active");
            ssLayer = 0;
            screensaverEl.classList.remove("hidden");
            setTvScreenSaver(false);
            showNextPhoto();
        });
    }

    function stopScreensaver() {
        if (!ssActive) return;
        ssActive = false;
        if (ssSlideTimer) { clearTimeout(ssSlideTimer); ssSlideTimer = null; }
        screensaverEl.classList.add("hidden");
        ssCanvasA.classList.remove("active");
        ssCanvasB.classList.remove("active");
        setTvScreenSaver(true);
        resetIdleTimer();
    }

    function resetIdleTimer() {
        if (ssIdleTimer) { clearTimeout(ssIdleTimer); ssIdleTimer = null; }
        if (!prefs.ssIdleMins || prefs.ssIdleMins <= 0 || ssActive || document.hidden) return;
        ssIdleTimer = setTimeout(function () {
            startScreensaver(false);
        }, prefs.ssIdleMins * 60 * 1000);
    }

    function openScreensaverModal() {
        var IDLE_OPTS = [0, 1, 2, 3, 5, 10];
        var DUR_OPTS = [10, 15, 20, 30, 60];

        function cycle(arr, cur, dir) {
            var idx = arr.indexOf(cur);
            if (idx === -1) idx = 0;
            return arr[(idx + dir + arr.length) % arr.length];
        }

        function rebuild(keepIdx) {
            var opts = [
                {
                    label: "Start Screensaver Now",
                    run: function () { startScreensaver(true); }
                },
                {
                    label: "Idle Timeout",
                    value: (prefs.ssIdleMins ? prefs.ssIdleMins + " min" : "Off") + "  ◀ ▶",
                    off: !prefs.ssIdleMins,
                    onLeft: function () {
                        prefs.ssIdleMins = cycle(IDLE_OPTS, prefs.ssIdleMins, -1);
                        savePrefs(); resetIdleTimer(); rebuild(1);
                    },
                    onRight: function () {
                        prefs.ssIdleMins = cycle(IDLE_OPTS, prefs.ssIdleMins, 1);
                        savePrefs(); resetIdleTimer(); rebuild(1);
                    },
                    run: function () {
                        prefs.ssIdleMins = cycle(IDLE_OPTS, prefs.ssIdleMins, 1);
                        savePrefs(); resetIdleTimer(); rebuild(1);
                    }
                },
                {
                    label: "Photo Duration",
                    value: prefs.ssIntervalSecs + " s  ◀ ▶",
                    onLeft: function () {
                        prefs.ssIntervalSecs = cycle(DUR_OPTS, prefs.ssIntervalSecs, -1);
                        savePrefs(); rebuild(2);
                    },
                    onRight: function () {
                        prefs.ssIntervalSecs = cycle(DUR_OPTS, prefs.ssIntervalSecs, 1);
                        savePrefs(); rebuild(2);
                    },
                    run: function () {
                        prefs.ssIntervalSecs = cycle(DUR_OPTS, prefs.ssIntervalSecs, 1);
                        savePrefs(); rebuild(2);
                    }
                },
                {
                    label: "Layout Mode",
                    value: prefs.ssMulti ? "Single + Multi" : "Single Only",
                    run: function () {
                        prefs.ssMulti = !prefs.ssMulti;
                        savePrefs(); rebuild(3);
                    }
                },
                {
                    label: "Single Photo Fit",
                    value: prefs.ssFill ? "Fill Screen" : "Fit (No Crop)",
                    run: function () {
                        prefs.ssFill = !prefs.ssFill;
                        savePrefs(); rebuild(4);
                    }
                },
                {
                    label: "NAS Photo Server",
                    value: ssServerStatus,
                    run: function () {
                        ssServerStatus = "Checking…";
                        rebuild(5);
                        checkNasStatus(function () { rebuild(5); });
                    }
                }
            ];
            openModal("Screensaver (Synology)", opts, openMainMenu);
            if (typeof keepIdx === "number") {
                modalState.index = keepIdx;
                renderModal();
            }
        }
        checkNasStatus(function () {
            if (modalState && modalState.title === "Screensaver (Synology)") {
                rebuild(modalState.index);
            }
        });
        rebuild(0);
    }

    function openSettingsModal() {
        function rebuild(keepIdx) {
            var opts = [
                {
                    label: "Columns (Across)",
                    value: String(prefs.cols) + "  ◀ ▶",
                    onLeft: function () {
                        prefs.cols = prefs.cols <= 3 ? 7 : prefs.cols - 1;
                        savePrefs();
                        renderAll();
                        rebuild(0);
                    },
                    onRight: function () {
                        prefs.cols = prefs.cols >= 7 ? 3 : prefs.cols + 1;
                        savePrefs();
                        renderAll();
                        rebuild(0);
                    },
                    run: function () {
                        prefs.cols = prefs.cols >= 7 ? 3 : prefs.cols + 1;
                        savePrefs();
                        renderAll();
                        rebuild(0);
                    }
                },
                {
                    label: "Rows (Down, incl. HDMI row)",
                    value: String(prefs.rows) + "  ◀ ▶",
                    onLeft: function () {
                        prefs.rows = prefs.rows <= 2 ? 6 : prefs.rows - 1;
                        savePrefs();
                        renderAll();
                        rebuild(1);
                    },
                    onRight: function () {
                        prefs.rows = prefs.rows >= 6 ? 2 : prefs.rows + 1;
                        savePrefs();
                        renderAll();
                        rebuild(1);
                    },
                    run: function () {
                        prefs.rows = prefs.rows >= 6 ? 2 : prefs.rows + 1;
                        savePrefs();
                        renderAll();
                        rebuild(1);
                    }
                },
                {
                    label: "App Text Labels",
                    value: prefs.showLabels ? "On" : "Off",
                    off: !prefs.showLabels,
                    run: function () {
                        prefs.showLabels = !prefs.showLabels;
                        savePrefs();
                        renderAll();
                        rebuild(2);
                    }
                },
                {
                    label: "Reset All Customizations",
                    run: function () {
                        prefs = defaultPrefs();
                        savePrefs();
                        closeModal();
                        loadApps();
                        showToast("Reset to 5 × 4 default");
                    }
                }
            ];
            openModal("Grid Size & Display", opts, openMainMenu);
            if (typeof keepIdx === "number") {
                modalState.index = keepIdx;
                renderModal();
            }
        }
        rebuild(0);
    }

    /* ---------- Zero-Latency Navigation ---------- */
    function handleGridArrow(code) {
        if (movingAppIdx !== -1) {
            var target = focusIdx;
            if (code === KEY.LEFT && focusIdx > 0) target = focusIdx - 1;
            else if (code === KEY.RIGHT && focusIdx < visibleApps.length - 1) target = focusIdx + 1;
            else if (code === KEY.UP && focusIdx - prefs.cols >= 0) target = focusIdx - prefs.cols;
            else if (code === KEY.DOWN) {
                if (focusIdx + prefs.cols < visibleApps.length) target = focusIdx + prefs.cols;
                else if (Math.floor(focusIdx / prefs.cols) < Math.floor((visibleApps.length - 1) / prefs.cols)) target = visibleApps.length - 1;
            }
            swapVisibleApps(movingAppIdx, target);
            return;
        }

        if (focusArea === "apps") {
            if (!visibleApps.length) return;
            var col = focusIdx % prefs.cols;
            var row = Math.floor(focusIdx / prefs.cols);
            var lastAppRow = Math.floor((visibleApps.length - 1) / prefs.cols);

            if (code === KEY.LEFT) {
                if (focusIdx > 0) { focusIdx--; updateFocusVisuals(); }
            } else if (code === KEY.RIGHT) {
                if (focusIdx < visibleApps.length - 1) { focusIdx++; updateFocusVisuals(); }
            } else if (code === KEY.UP) {
                if (focusIdx - prefs.cols >= 0) { focusIdx -= prefs.cols; updateFocusVisuals(); }
            } else if (code === KEY.DOWN) {
                if (focusIdx + prefs.cols < visibleApps.length) {
                    focusIdx += prefs.cols;
                    updateFocusVisuals();
                } else if (row < lastAppRow) {
                    focusIdx = visibleApps.length - 1;
                    updateFocusVisuals();
                } else if (bottomItems.length) {
                    // Move smoothly into the horizontally matching bottom-row tile
                    focusArea = "bottom";
                    focusIdx = Math.min(bottomItems.length - 1, Math.round(col * (bottomItems.length - 1) / Math.max(1, prefs.cols - 1)));
                    updateFocusVisuals();
                }
            }
        } else {
            // In bottom HDMI row
            if (code === KEY.LEFT) {
                if (focusIdx > 0) { focusIdx--; updateFocusVisuals(); }
            } else if (code === KEY.RIGHT) {
                if (focusIdx < bottomItems.length - 1) { focusIdx++; updateFocusVisuals(); }
            } else if (code === KEY.UP && visibleApps.length) {
                // Jump back to last visible row of apps in the matching horizontal slot
                var ratio = bottomItems.length > 1 ? focusIdx / (bottomItems.length - 1) : 0;
                var targetCol = Math.round(ratio * Math.max(0, prefs.cols - 1));
                var lastRow = Math.min(
                    Math.floor((visibleApps.length - 1) / prefs.cols),
                    scrollRow + appRowCount() - 1
                );
                var idx = lastRow * prefs.cols + targetCol;
                if (idx >= visibleApps.length) idx = visibleApps.length - 1;
                focusArea = "apps";
                focusIdx = Math.max(0, idx);
                updateFocusVisuals();
            }
        }
    }

    document.addEventListener("keydown", function (e) {
        var code = e.keyCode;
        if (code === KEY.LEFT || code === KEY.RIGHT || code === KEY.UP || code === KEY.DOWN ||
            code === KEY.ENTER || code === KEY.RETURN || code === KEY.ESC || code === KEY.BACKSPACE ||
            code === KEY.PLAY_PAUSE || code === KEY.PLAY || code === KEY.INFO) {
            e.preventDefault();
        }

        if (ssActive) {
            if (code === KEY.RIGHT) {
                showNextPhoto();
            } else {
                stopScreensaver();
            }
            return;
        }
        resetIdleTimer();

        if (modalState) {
            var curItem = modalState.items[modalState.index];
            if (code === KEY.UP) {
                modalState.index = (modalState.index - 1 + modalState.items.length) % modalState.items.length;
                renderModal();
            } else if (code === KEY.DOWN) {
                modalState.index = (modalState.index + 1) % modalState.items.length;
                renderModal();
            } else if (code === KEY.LEFT && curItem && curItem.onLeft) {
                curItem.onLeft();
            } else if (code === KEY.RIGHT && curItem && curItem.onRight) {
                curItem.onRight();
            } else if (code === KEY.ENTER) {
                if (curItem && curItem.run) curItem.run();
            } else if (code === KEY.RETURN || code === KEY.ESC || code === KEY.BACKSPACE) {
                modalState.onBack();
            }
            return;
        }

        if (movingAppIdx !== -1) {
            if (code === KEY.LEFT || code === KEY.RIGHT || code === KEY.UP || code === KEY.DOWN) {
                handleGridArrow(code);
            } else if (code === KEY.ENTER) {
                commitMoveMode();
            } else if (code === KEY.RETURN || code === KEY.ESC || code === KEY.BACKSPACE) {
                cancelMoveMode();
            }
            return;
        }

        if (code === KEY.LEFT || code === KEY.RIGHT || code === KEY.UP || code === KEY.DOWN) {
            handleGridArrow(code);
            return;
        }

        if (code === KEY.PLAY_PAUSE || code === KEY.PLAY || code === KEY.INFO ||
            code === KEY.RED || code === KEY.BLUE || code === KEY.RETURN || code === KEY.ESC) {
            openMainMenu();
            return;
        }

        if (code === KEY.ENTER) {
            launchCurrent();
        }
    });

    document.addEventListener("visibilitychange", function () {
        if (document.hidden) {
            stopScreensaver();
            if (ssIdleTimer) { clearTimeout(ssIdleTimer); ssIdleTimer = null; }
        } else {
            if (hasTizen()) {
                loadApps();
                fetchVetroInputs();
            }
            resetIdleTimer();
        }
    });

    registerRemoteKeys();
    loadApps();
    fetchVetroInputs();
    resetIdleTimer();
})();

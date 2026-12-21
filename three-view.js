(function () {
    "use strict";

    let renderer = null;
    let scene = null;
    let camera = null;
    let controls = null;
    let container = null;
    let resizeObserver = null;
    let rafId = null;
    let needsRender = true;
    let active = false;
    let error = null;
    let onErrorCallback = null;
    let roomDims = null;
    let roomGroup = null;
    let furnitureGroup = null;
    const furnitureObjects = new Map();
    let THREE_NS = null;
    let modelSignature = null;
    let wallRefs = new Map();
    const wallVisibility = { front: true, back: true, left: true, right: true };
    let cameraPreset = null;

    const CUTAWAY_PRESETS = {
        all: { front: true, back: true, left: true, right: true },
        front: { front: false, back: true, left: true, right: true },
        frontLeft: { front: false, back: true, left: false, right: true },
        frontRight: { front: false, back: true, left: true, right: false },
        none: { front: false, back: false, left: false, right: false }
    };

    function fail(message) {
        error = message;
        if (onErrorCallback) onErrorCallback(message);
    }

    function clearLoading() {
        const node = container && container.querySelector(".view-loading");
        if (node) node.remove();
    }

    function applyWallVisibility() {
        wallRefs.forEach((wall, name) => {
            wall.visible = wallVisibility[name] !== false;
        });
    }

    function disposeObjectTree(root) {
        const geometries = new Set();
        const materials = new Set();
        root.traverse((obj) => {
            if (obj.geometry) geometries.add(obj.geometry);
            const list = obj.material
                ? (Array.isArray(obj.material) ? obj.material : [obj.material])
                : [];
            list.forEach((material) => {
                if (material.map) material.map.dispose();
                materials.add(material);
            });
        });
        geometries.forEach((geometry) => geometry.dispose());
        materials.forEach((material) => material.dispose());
        root.clear();
    }

    function normalizeHex(value) {
        let text = typeof value === "string" ? value.trim() : "";

        if (text.startsWith("#")) {
            text = text.slice(1);
        }

        if (text.length === 3) {
            text = text.split("").map((digit) => digit + digit).join("");
        }

        if (!/^[0-9a-fA-F]{6}$/.test(text)) {
            return "#8f7a92";
        }

        return "#" + text.toLowerCase();
    }

    function shadeHex(hex, percent) {
        const value = normalizeHex(hex).slice(1);
        const r = parseInt(value.slice(0, 2), 16);
        const g = parseInt(value.slice(2, 4), 16);
        const b = parseInt(value.slice(4, 6), 16);
        const t = Math.max(-1, Math.min(1, (Number(percent) || 0) / 100));

        const shade = (channel) => {
            const shaded = t < 0
                ? channel * (1 + t)
                : channel + (255 - channel) * t;
            return Math.round(Math.max(0, Math.min(255, shaded)));
        };

        const toHex = (channel) =>
            shade(channel).toString(16).padStart(2, "0");

        return "#" + toHex(r) + toHex(g) + toHex(b);
    }

    function createMaterial(THREE, color, options) {
        const settings = options || {};
        const material = new THREE.MeshStandardMaterial({
            color: new THREE.Color(normalizeHex(color)),
            roughness: Number.isFinite(settings.roughness) ? settings.roughness : 0.85,
            metalness: Number.isFinite(settings.metalness) ? settings.metalness : 0
        });

        if (settings.emissive) {
            material.emissive = new THREE.Color(normalizeHex(settings.emissive));
            material.emissiveIntensity = Number.isFinite(settings.emissiveIntensity)
                ? settings.emissiveIntensity
                : 0.35;
        }

        return material;
    }

    function addBox(parent, THREE, width, height, depth, color, x, y, z, options) {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(
                Math.max(0.001, width),
                Math.max(0.001, height),
                Math.max(0.001, depth)
            ),
            createMaterial(THREE, color, options)
        );
        mesh.position.set(x, y, z);
        parent.add(mesh);
        return mesh;
    }

    function addCylinder(parent, THREE, radiusTop, radiusBottom, height, color, x, y, z, options) {
        const mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(
                Math.max(0.001, radiusTop),
                Math.max(0.001, radiusBottom),
                Math.max(0.001, height),
                16
            ),
            createMaterial(THREE, color, options)
        );
        mesh.position.set(x, y, z);
        parent.add(mesh);
        return mesh;
    }

    function buildBed(THREE, item) {
        const width = Math.max(0.1, item.widthMeters);
        const length = Math.max(0.1, item.lengthMeters);
        const height = Math.max(0.1, item.heightMeters);
        const color = item.color;
        const frame = shadeHex(color, -30);
        const headboardColor = shadeHex(color, -15);
        const mattressColor = shadeHex(color, 20);
        const duvetColor = shadeHex(color, 35);
        const sheetColor = "#f7f9fb";
        const woodColor = shadeHex(color, -50);

        const group = new THREE.Group();
        const footH = Math.min(0.06, height * 0.12);
        const baseH = Math.min(0.12, Math.max(0.06, height * 0.24));
        const mattressT = Math.min(
            0.20,
            Math.max(0.10, (height - footH - baseH) * 0.55)
        );
        const mattressY = footH + baseH;
        const mattressTop = mattressY + mattressT;
        const duvetT = Math.min(
            0.08,
            Math.max(0.04, (height - mattressTop) * 0.35)
        );
        const duvetLength = length * 0.62;
        const duvetZ = -length / 2 + 0.05 + duvetLength / 2;

        const footSize = Math.min(0.08, Math.min(width, length) * 0.12);
        const footInset = Math.min(width, length) * 0.04;
        [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
            addBox(
                group,
                THREE,
                footSize,
                footH,
                footSize,
                woodColor,
                sx * (width / 2 - footInset - footSize / 2),
                footH / 2,
                sz * (length / 2 - footInset - footSize / 2)
            );
        });

        addBox(group, THREE, width, baseH, length, frame, 0, footH + baseH / 2, 0);
        addBox(
            group,
            THREE,
            width - 0.04,
            mattressT,
            length - 0.04,
            mattressColor,
            0,
            mattressY + mattressT / 2,
            0
        );

        const sheetZ = -length / 2 + 0.05 + (length * 0.42) / 2;
        addBox(
            group,
            THREE,
            width - 0.06,
            0.02,
            length * 0.42,
            sheetColor,
            0,
            mattressTop + 0.01,
            sheetZ
        );

        addBox(
            group,
            THREE,
            width - 0.08,
            duvetT,
            duvetLength,
            duvetColor,
            0,
            mattressTop + duvetT / 2,
            duvetZ
        );
        addBox(
            group,
            THREE,
            width - 0.10,
            0.012,
            0.05,
            shadeHex(duvetColor, -20),
            0,
            mattressTop + duvetT + 0.006,
            duvetZ + duvetLength / 2
        );

        for (let i = 1; i <= 2; i += 1) {
            addBox(
                group,
                THREE,
                width - 0.12,
                0.01,
                duvetLength * 0.025,
                shadeHex(duvetColor, -18),
                0,
                mattressTop + duvetT + 0.005,
                duvetZ - duvetLength * 0.18 + i * duvetLength * 0.18
            );
        }

        const headboardH = height - mattressY;
        addBox(
            group,
            THREE,
            width * 0.96,
            headboardH,
            0.08,
            headboardColor,
            0,
            (mattressY + height) / 2,
            -length / 2 + 0.04
        );
        addBox(
            group,
            THREE,
            width * 0.90,
            0.025,
            0.012,
            shadeHex(headboardColor, 25),
            0,
            mattressY + headboardH * 0.25,
            -length / 2 + 0.081
        );
        addBox(
            group,
            THREE,
            width * 0.90,
            0.025,
            0.012,
            shadeHex(headboardColor, 25),
            0,
            mattressY + headboardH * 0.65,
            -length / 2 + 0.081
        );

        const pillowW = Math.min(width * 0.24, 0.55);
        const pillowH = Math.min(0.12, height * 0.28);
        const pillowD = Math.min(length * 0.16, 0.5);
        const pillowY = mattressTop + pillowH / 2 + 0.01;
        const pillowZ = -length / 2 + 0.12 + pillowD / 2;
        addBox(group, THREE, pillowW, pillowH, pillowD, sheetColor, -pillowW * 0.55, pillowY, pillowZ);
        addBox(group, THREE, pillowW, pillowH, pillowD, sheetColor, pillowW * 0.55, pillowY, pillowZ);
        addBox(
            group,
            THREE,
            0.008,
            pillowH * 0.8,
            0.006,
            shadeHex(sheetColor, -20),
            -pillowW * 0.12,
            pillowY,
            pillowZ + pillowD / 2 + 0.003
        );

        return group;
    }

    function buildSofa(THREE, item) {
        const width = Math.max(0.1, item.widthMeters);
        const length = Math.max(0.1, item.lengthMeters);
        const height = Math.max(0.1, item.heightMeters);
        const color = item.color;
        const frameColor = shadeHex(color, -30);
        const armColor = shadeHex(color, -14);
        const backCushionColor = shadeHex(color, 6);
        const seatCushionColor = shadeHex(color, 20);
        const deckColor = shadeHex(color, -22);
        const seamColor = shadeHex(color, -38);

        const group = new THREE.Group();
        const footH = Math.min(0.06, height * 0.08);
        const baseH = Math.min(0.18, Math.max(0.10, height * 0.22));
        const seatH = Math.min(0.20, Math.max(0.12, height * 0.24));
        const baseTop = footH + baseH;
        const seatTop = baseTop + seatH;
        const armW = Math.min(0.16, Math.max(0.08, width * 0.10));
        const gap = Math.min(0.05, Math.max(0.02, width * 0.02));
        const cushionH = Math.min(0.18, Math.max(0.10, height * 0.22));
        const backCushionH = Math.min(0.24, Math.max(0.14, height * 0.28));
        const armTop = baseTop + (height - baseTop) * 0.62;

        const footSize = Math.min(0.07, Math.min(width, length) * 0.12);
        const footInset = Math.min(width, length) * 0.04;
        [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
            addBox(
                group,
                THREE,
                footSize,
                footH,
                footSize,
                frameColor,
                sx * (width / 2 - footInset - footSize / 2),
                footH / 2,
                sz * (length / 2 - footInset - footSize / 2)
            );
        });

        addBox(group, THREE, width, baseH, length, frameColor, 0, footH + baseH / 2, 0);
        addBox(
            group,
            THREE,
            width - 0.08,
            seatH,
            length - 0.12,
            deckColor,
            0,
            baseTop + seatH / 2,
            0
        );

        const innerWidth = width - 2 * armW - gap;
        const cushionWidth = (innerWidth - gap) / 2;
        const cushionDepth = Math.min(length * 0.52, length - 0.24);
        const backCushionDepth = Math.min(length * 0.22, length - 0.24);
        const backCushionZ = -length / 2 + 0.08 + backCushionDepth / 2;

        [[-1, 1], [1, 1]].forEach(([sx]) => {
            addBox(
                group,
                THREE,
                cushionWidth,
                cushionH,
                cushionDepth,
                seatCushionColor,
                sx * (cushionWidth / 2 + gap / 2),
                seatTop + cushionH / 2,
                0
            );
            addBox(
                group,
                THREE,
                cushionWidth,
                0.012,
                0.012,
                shadeHex(seatCushionColor, -25),
                sx * (cushionWidth / 2 + gap / 2),
                seatTop + cushionH - 0.006,
                cushionDepth / 2
            );
        });

        [[-1, 1], [1, 1]].forEach(([sx]) => {
            addBox(
                group,
                THREE,
                cushionWidth,
                backCushionH,
                backCushionDepth,
                backCushionColor,
                sx * (cushionWidth / 2 + gap / 2),
                seatTop + 0.02 + backCushionH / 2,
                backCushionZ
            );
            addBox(
                group,
                THREE,
                cushionWidth,
                0.012,
                0.012,
                shadeHex(backCushionColor, -25),
                sx * (cushionWidth / 2 + gap / 2),
                seatTop + 0.02 + backCushionH - 0.006,
                backCushionZ - backCushionDepth / 2
            );
        });

        addBox(
            group,
            THREE,
            width * 0.96,
            height - baseTop,
            0.08,
            frameColor,
            0,
            (baseTop + height) / 2,
            -length / 2 + 0.04
        );

        [[-1, 1], [1, 1]].forEach(([sx]) => {
            addBox(
                group,
                THREE,
                armW,
                armTop - baseTop,
                length * 0.92,
                armColor,
                sx * (width / 2 - armW / 2),
                (baseTop + armTop) / 2,
                0
            );
            addBox(
                group,
                THREE,
                armW,
                0.03,
                length * 0.92,
                shadeHex(armColor, 20),
                sx * (width / 2 - armW / 2),
                armTop,
                0
            );
            addBox(
                group,
                THREE,
                armW * 0.9,
                (armTop - baseTop) * 0.7,
                0.012,
                seamColor,
                sx * (width / 2 - armW / 2),
                baseTop + (armTop - baseTop) * 0.55,
                length / 2 - 0.007
            );
        });

        return group;
    }

    function buildChair(THREE, item) {
        const width = Math.max(0.1, item.widthMeters);
        const length = Math.max(0.1, item.lengthMeters);
        const height = Math.max(0.1, item.heightMeters);
        const color = item.color;
        const frameColor = shadeHex(color, -30);
        const seatColor = shadeHex(color, 20);
        const backColor = shadeHex(color, -15);

        const group = new THREE.Group();
        const legSize = Math.min(0.09, Math.min(width, length) * 0.22);
        const legH = Math.min(0.48, height * 0.58);
        const seatT = Math.min(0.12, Math.max(0.06, height * 0.14));
        const seatY = legH;
        const seatTop = seatY + seatT;
        const backH = Math.max(0.12, height - seatTop);
        const backD = Math.min(0.08, Math.min(width, length) * 0.18);
        const backZ = -length / 2 + 0.03 + backD / 2;
        const postSize = Math.min(0.06, Math.min(width, length) * 0.14);
        const postInset = Math.min(width, length) * 0.06;

        [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
            addBox(
                group,
                THREE,
                legSize,
                legH,
                legSize,
                frameColor,
                sx * (width / 2 - legSize / 2),
                legH / 2,
                sz * (length / 2 - legSize / 2)
            );
        });

        addBox(
            group,
            THREE,
            width * 0.84,
            seatT,
            length * 0.84,
            frameColor,
            0,
            seatY + seatT / 2,
            0
        );

        const cushionH = Math.min(0.10, seatT * 0.8);
        addBox(
            group,
            THREE,
            width * 0.78,
            cushionH,
            length * 0.78,
            seatColor,
            0,
            seatTop + cushionH / 2,
            0
        );

        [[-1, 1], [1, 1]].forEach(([sx]) => {
            addBox(
                group,
                THREE,
                postSize,
                height - seatTop,
                postSize,
                frameColor,
                sx * (width / 2 - postInset - postSize / 2),
                (seatTop + height) / 2,
                backZ
            );
        });

        addBox(
            group,
            THREE,
            width * 0.76,
            backH,
            backD,
            backColor,
            0,
            seatTop + backH / 2,
            backZ
        );

        return group;
    }

    function buildTable(THREE, item) {
        const width = Math.max(0.1, item.widthMeters);
        const length = Math.max(0.1, item.lengthMeters);
        const height = Math.max(0.1, item.heightMeters);
        const color = item.color;
        const frameColor = shadeHex(color, -30);
        const edgeColor = shadeHex(color, 25);

        const group = new THREE.Group();
        const topT = Math.min(0.08, Math.max(0.035, height * 0.09));
        const apronH = Math.min(0.10, Math.max(0.05, height * 0.13));
        const apronBottom = Math.max(0.05, height - topT - apronH);
        const legH = apronBottom;
        const legSize = Math.min(0.10, Math.min(width, length) * 0.16);
        const inset = Math.min(width, length) * 0.06;

        addBox(group, THREE, width, topT, length, color, 0, height - topT / 2, 0);
        addBox(
            group,
            THREE,
            width * 0.92,
            apronH,
            Math.min(0.04, length * 0.08),
            frameColor,
            0,
            apronBottom + apronH / 2,
            length / 2 - 0.02
        );
        addBox(
            group,
            THREE,
            width * 0.92,
            apronH,
            Math.min(0.04, length * 0.08),
            frameColor,
            0,
            apronBottom + apronH / 2,
            -(length / 2 - 0.02)
        );
        addBox(
            group,
            THREE,
            Math.min(0.04, width * 0.08),
            apronH,
            length * 0.84,
            frameColor,
            width / 2 - 0.02,
            apronBottom + apronH / 2,
            0
        );
        addBox(
            group,
            THREE,
            Math.min(0.04, width * 0.08),
            apronH,
            length * 0.84,
            frameColor,
            -(width / 2 - 0.02),
            apronBottom + apronH / 2,
            0
        );

        [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
            addBox(
                group,
                THREE,
                legSize,
                legH,
                legSize,
                frameColor,
                sx * (width / 2 - inset - legSize / 2),
                legH / 2,
                sz * (length / 2 - inset - legSize / 2)
            );
        });

        addBox(
            group,
            THREE,
            width,
            0.012,
            length,
            edgeColor,
            0,
            height - 0.006,
            0
        );

        return group;
    }

    function buildWardrobe(THREE, item) {
        const width = Math.max(0.1, item.widthMeters);
        const length = Math.max(0.1, item.lengthMeters);
        const height = Math.max(0.1, item.heightMeters);
        const color = item.color;
        const frameColor = shadeHex(color, -30);
        const darkColor = shadeHex(color, -45);
        const panelColor = shadeHex(color, 18);
        const metalColor = "#6b7280";

        const group = new THREE.Group();
        const plinthH = Math.min(0.10, Math.max(0.04, height * 0.04));
        const topH = Math.min(0.06, Math.max(0.03, height * 0.03));
        const bodyH = Math.max(0.2, height - plinthH - topH);
        const bodyBottom = plinthH;
        const bodyTop = bodyBottom + bodyH;

        const footSize = Math.min(0.08, Math.min(width, length) * 0.14);
        const footInset = Math.min(width, length) * 0.04;
        [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
            addBox(
                group,
                THREE,
                footSize,
                plinthH,
                footSize,
                darkColor,
                sx * (width / 2 - footInset - footSize / 2),
                plinthH / 2,
                sz * (length / 2 - footInset - footSize / 2)
            );
        });

        addBox(group, THREE, width, plinthH, length, frameColor, 0, plinthH / 2, 0);
        addBox(group, THREE, width, bodyH, length, color, 0, bodyBottom + bodyH / 2, 0);
        addBox(group, THREE, width, topH, length, frameColor, 0, bodyTop + topH / 2, 0);

        const doorT = Math.min(0.05, length * 0.12);
        const doorGap = Math.min(0.04, Math.max(0.015, width * 0.02));
        const doorInset = Math.min(0.04, Math.max(0.02, width * 0.03));
        const doorW = (width - doorInset * 2 - doorGap) / 2;
        const doorH = bodyH - doorInset * 2;
        const doorBottom = bodyBottom + doorInset;
        const doorTop = bodyTop - doorInset;
        const doorCenterY = (doorBottom + doorTop) / 2;
        const doorZ = length / 2 - doorT / 2;
        const leftX = -width / 2 + doorInset + doorW / 2;
        const rightX = width / 2 - doorInset - doorW / 2;

        addBox(group, THREE, doorW, doorH, doorT, color, leftX, doorCenterY, doorZ);
        addBox(group, THREE, doorW, doorH, doorT, color, rightX, doorCenterY, doorZ);

        const panelW = doorW * 0.88;
        const panelH = doorH * 0.84;
        const panelZ = doorZ - doorT / 2 - 0.006;
        addBox(group, THREE, panelW, panelH, 0.012, panelColor, leftX, doorCenterY, panelZ);
        addBox(group, THREE, panelW, panelH, 0.012, panelColor, rightX, doorCenterY, panelZ);

        addBox(
            group,
            THREE,
            doorGap * 0.8,
            bodyH - doorInset * 2,
            0.012,
            darkColor,
            0,
            doorCenterY,
            doorZ - 0.006
        );

        const handleY = doorBottom + doorH * 0.58;
        const handleLength = Math.min(0.22, Math.max(0.06, doorW - 0.04));
        const handleZ = doorZ + doorT / 2 - 0.015;
        addBox(
            group,
            THREE,
            handleLength,
            0.03,
            0.03,
            metalColor,
            leftX + doorW / 2 - handleLength / 2 + 0.01,
            handleY,
            handleZ
        );
        addBox(
            group,
            THREE,
            handleLength,
            0.03,
            0.03,
            metalColor,
            rightX - doorW / 2 + handleLength / 2 - 0.01,
            handleY,
            handleZ
        );

        return group;
    }

    function buildTVUnit(THREE, item) {
        const width = Math.max(0.1, item.widthMeters);
        const length = Math.max(0.1, item.lengthMeters);
        const height = Math.max(0.1, item.heightMeters);
        const color = item.color;
        const frameColor = shadeHex(color, -30);
        const darkColor = shadeHex(color, -45);
        const screenColor = "#11141a";
        const metalColor = "#6b7280";

        const group = new THREE.Group();
        const footH = Math.min(0.05, height * 0.10);
        const tvH = Math.min(0.14, Math.max(0.08, height * 0.30));
        const bodyH = Math.max(0.12, height - footH - tvH);
        const bodyBottom = footH;
        const bodyTop = bodyBottom + bodyH;
        const tvBottom = bodyTop;
        const tvCenterY = tvBottom + tvH / 2;
        const tvWidth = Math.min(width * 0.72, 0.80);
        const tvDepth = Math.min(0.04, length * 0.12);

        const footSize = Math.min(0.06, Math.min(width, length) * 0.12);
        const footInset = Math.min(width, length) * 0.04;
        [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
            addBox(
                group,
                THREE,
                footSize,
                footH,
                footSize,
                darkColor,
                sx * (width / 2 - footInset - footSize / 2),
                footH / 2,
                sz * (length / 2 - footInset - footSize / 2)
            );
        });

        addBox(group, THREE, width, bodyH, length, color, 0, bodyBottom + bodyH / 2, 0);
        addBox(
            group,
            THREE,
            width,
            0.015,
            length,
            frameColor,
            0,
            bodyTop - 0.0075,
            0
        );

        addBox(
            group,
            THREE,
            0.03,
            bodyH - 0.04,
            0.012,
            frameColor,
            0,
            bodyBottom + bodyH / 2,
            length / 2 - 0.012
        );
        addBox(
            group,
            THREE,
            width - 0.04,
            0.02,
            0.012,
            darkColor,
            0,
            bodyBottom + bodyH * 0.45,
            length / 2 - 0.012
        );
        addBox(
            group,
            THREE,
            width - 0.04,
            0.02,
            0.012,
            darkColor,
            0,
            bodyBottom + bodyH * 0.75,
            length / 2 - 0.012
        );

        addBox(
            group,
            THREE,
            tvWidth,
            tvH,
            tvDepth,
            "#2b2f36",
            0,
            tvCenterY,
            0
        );
        addBox(
            group,
            THREE,
            tvWidth - 0.03,
            tvH - 0.03,
            0.008,
            screenColor,
            0,
            tvCenterY,
            tvDepth / 2 + 0.004,
            { emissive: "#05070a", emissiveIntensity: 0.55 }
        );
        addBox(
            group,
            THREE,
            0.03,
            0.03,
            0.10,
            metalColor,
            tvWidth / 2 - 0.10,
            tvCenterY - tvH / 2 - 0.04,
            tvDepth / 2
        );

        return group;
    }

    const FURNITURE_BUILDERS = {
        bed: buildBed,
        sofa: buildSofa,
        chair: buildChair,
        table: buildTable,
        wardrobe: buildWardrobe,
        tv: buildTVUnit
    };

    function buildRoom(model, THREE) {
        const room = model.room;
        const width = Math.max(0.1, room.widthMeters);
        const length = Math.max(0.1, room.lengthMeters);
        const thickness = Math.max(0.05, room.wallThicknessMeters);
        const height = Math.max(0.5, room.wallHeightMeters);
        roomDims = { width, length, thickness, height };

        roomGroup = new THREE.Group();
        scene.add(roomGroup);

        const floorGeometry = new THREE.PlaneGeometry(width, length);
        const floorMaterial = new THREE.MeshStandardMaterial({
            color: 0xe8ebef,
            roughness: 0.95,
            metalness: 0
        });
        const floor = new THREE.Mesh(floorGeometry, floorMaterial);
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = 0;
        floor.userData.isFloor = true;
        roomGroup.add(floor);

        const wallMaterial = new THREE.MeshStandardMaterial({
            color: 0xcfd6dd,
            roughness: 0.95,
            metalness: 0
        });

        function addWall(geometry, x, z, name) {
            const wall = new THREE.Mesh(geometry, wallMaterial);
            wall.position.set(x, height / 2, z);
            wall.userData.isWall = true;
            wall.userData.wallName = name;
            wallRefs.set(name, wall);
            roomGroup.add(wall);
        }

        addWall(new THREE.BoxGeometry(width, height, thickness), 0, length / 2 + thickness / 2, "front");
        addWall(new THREE.BoxGeometry(width, height, thickness), 0, -length / 2 - thickness / 2, "back");
        addWall(new THREE.BoxGeometry(thickness, height, length), width / 2 + thickness / 2, 0, "right");
        addWall(new THREE.BoxGeometry(thickness, height, length), -width / 2 - thickness / 2, 0, "left");

        applyWallVisibility();

        roomGroup.add(new THREE.HemisphereLight(0xffffff, 0x8a94a3, 1.0));

        const keyLight = new THREE.DirectionalLight(0xffffff, 0.8);
        keyLight.position.set(width * 0.8, height * 2.2, length * 0.8);
        roomGroup.add(keyLight);

        const fillLight = new THREE.DirectionalLight(0xffffff, 0.25);
        fillLight.position.set(-width, height * 1.4, -length);
        roomGroup.add(fillLight);
    }

    function disposeRoom() {
        if (!roomGroup) return;
        if (scene && roomGroup.parent === scene) {
            scene.remove(roomGroup);
        }
        disposeObjectTree(roomGroup);
        roomGroup = null;
    }

    function buildFurniture(model, THREE) {
        if (!furnitureGroup) {
            furnitureGroup = new THREE.Group();
            scene.add(furnitureGroup);
        }

        const next = new Map();

        model.furniture.forEach((item) => {
            const builder = FURNITURE_BUILDERS[item.type];
            if (!builder) return;

            const existing = furnitureObjects.get(item.id);
            const visualSignature = JSON.stringify([
                normalizeHex(item.color),
                item.widthMeters,
                item.lengthMeters,
                item.heightMeters
            ]);

            if (existing && existing.visualSignature === visualSignature) {
                existing.object.position.set(
                    item.centerXMeters - model.room.widthMeters / 2,
                    0,
                    item.centerYMeters - model.room.lengthMeters / 2
                );
                existing.object.rotation.y = -(item.rotationDegrees || 0) * Math.PI / 180;
                next.set(item.id, existing);
                return;
            }

            if (existing) {
                furnitureGroup.remove(existing.object);
                disposeObjectTree(existing.object);
                furnitureObjects.delete(item.id);
            }

            const root = builder(THREE, item);
            root.userData.isFurniture = true;
            root.userData.id = item.id;
            root.userData.type = item.type;
            root.position.set(
                item.centerXMeters - model.room.widthMeters / 2,
                0,
                item.centerYMeters - model.room.lengthMeters / 2
            );
            root.rotation.y = -(item.rotationDegrees || 0) * Math.PI / 180;
            furnitureGroup.add(root);

            const entry = { object: root, visualSignature };
            furnitureObjects.set(item.id, entry);
            next.set(item.id, entry);
        });

        furnitureObjects.forEach((entry, id) => {
            if (!next.has(id)) {
                furnitureGroup.remove(entry.object);
                disposeObjectTree(entry.object);
                furnitureObjects.delete(id);
            }
        });
    }

    function frameCamera() {
        const fov = 74;
        const aspect = container.clientWidth / Math.max(1, container.clientHeight);
        camera.fov = fov;
        camera.aspect = aspect;
        camera.near = 0.1;
        camera.far = Math.max(200, Math.hypot(roomDims.width, roomDims.length) * 6);
        camera.updateProjectionMatrix();

        if (cameraPreset) {
            setCameraPreset(cameraPreset);
            return;
        }

        camera.position.set(
            roomDims.width * 0.41,
            Math.max(roomDims.height * 2.5, 4.5),
            roomDims.length * 0.41
        );
        controls.target.set(0, roomDims.height * 0.15, 0);

        const dx = camera.position.x - controls.target.x;
        const dy = camera.position.y - controls.target.y;
        const dz = camera.position.z - controls.target.z;
        const distance = Math.hypot(dx, dy, dz);

        controls.minDistance = Math.max(2, distance * 0.45);
        controls.maxDistance = distance * 3;
        controls.minPolarAngle = 0.2;
        controls.maxPolarAngle = Math.PI / 2 - 0.03;
        camera.lookAt(controls.target);
        controls.update();
    }

    function tick() {
        rafId = null;
        if (!active || !renderer || !controls || !scene || !camera) return;
        controls.update();
        if (needsRender) {
            renderer.render(scene, camera);
            needsRender = false;
        }
    }

    function requestRender() {
        needsRender = true;
        if (!rafId) rafId = requestAnimationFrame(tick);
    }

    function resize() {
        if (!renderer || !camera || !container) return;
        const width = Math.max(1, container.clientWidth);
        const height = Math.max(1, container.clientHeight);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        needsRender = true;
        if (!rafId) rafId = requestAnimationFrame(tick);
    }

    function getFurnitureState() {
        if (!active || !scene || !THREE_NS) return [];

        const box = new THREE_NS.Box3();
        const center = new THREE_NS.Vector3();
        const size = new THREE_NS.Vector3();
        const result = [];

        furnitureObjects.forEach((entry, id) => {
            const object = entry.object;
            object.updateWorldMatrix(true, true);
            box.makeEmpty();
            box.setFromObject(object);
            box.getSize(size);
            box.getCenter(center);

            const colors = new Set();
            let materialCount = 0;
            object.traverse((child) => {
                if (!child.isMesh) return;
                const list = child.material
                    ? (Array.isArray(child.material) ? child.material : [child.material])
                    : [];
                list.forEach((material) => {
                    materialCount += 1;
                    if (material.color) {
                        colors.add("#" + material.color.getHexString());
                    }
                });
            });

            result.push({
                id: id,
                type: object.userData.type,
                position: {
                    x: object.position.x,
                    y: object.position.y,
                    z: object.position.z
                },
                rotationY: object.rotation.y,
                boundingBox: {
                    min: { x: box.min.x, y: box.min.y, z: box.min.z },
                    max: { x: box.max.x, y: box.max.y, z: box.max.z },
                    size: { x: size.x, y: size.y, z: size.z }
                },
                materialCount: materialCount,
                materialColors: Array.from(colors)
            });
        });

        return result;
    }

    function getResourceStats() {
        if (!active || !scene) {
            return { geometries: 0, materials: 0, furnitureObjects: furnitureObjects.size };
        }

        let geometries = 0;
        let materials = 0;
        scene.traverse((obj) => {
            if (obj.geometry) geometries += 1;
            const list = obj.material
                ? (Array.isArray(obj.material) ? obj.material : [obj.material])
                : [];
            list.forEach((material) => {
                if (material) materials += 1;
            });
        });

        return {
            geometries: geometries,
            materials: materials,
            furnitureObjects: furnitureObjects.size
        };
    }

    function getWallVisibility() {
        return { front: wallVisibility.front, back: wallVisibility.back, left: wallVisibility.left, right: wallVisibility.right };
    }

    function setWallVisibility(name, visible) {
        if (!(name in wallVisibility)) return;
        wallVisibility[name] = !!visible;
        applyWallVisibility();
        requestRender();
    }

    function applyCutaway(preset) {
        const config = CUTAWAY_PRESETS[preset];
        if (!config) return;
        wallVisibility.front = config.front;
        wallVisibility.back = config.back;
        wallVisibility.left = config.left;
        wallVisibility.right = config.right;
        applyWallVisibility();
        requestRender();
    }

    function resetWalls() {
        wallVisibility.front = true;
        wallVisibility.back = true;
        wallVisibility.left = true;
        wallVisibility.right = true;
        applyWallVisibility();
        requestRender();
    }

    function cutawayPresetFromVisibility() {
        const w = wallVisibility;
        if (w.front && w.back && w.left && w.right) return "all";
        if (!w.front && w.back && w.left && w.right) return "front";
        if (!w.front && w.back && !w.left && w.right) return "frontLeft";
        if (!w.front && w.back && w.left && !w.right) return "frontRight";
        if (!w.front && !w.back && !w.left && !w.right) return "none";
        return "all";
    }

    function setCameraPreset(name) {
        if (!active || !camera || !controls || !roomDims || !THREE_NS) return;
        const { width, length, height, thickness } = roomDims;
        const centerY = height * 0.5;
        const target = new THREE_NS.Vector3(0, centerY, 0);
        const baseDist = Math.hypot(width, length);
        const maxDist = Math.max(200, baseDist * 3);

        if (!name || name === "default") {
            cameraPreset = null;
            frameCamera();
            return;
        }

        let position;
        let minPolar = 0.2;
        let maxPolar = Math.PI / 2 - 0.03;
        let minDist = 2;

        if (name === "top") {
            position = new THREE_NS.Vector3(0, Math.max(height * 2.2, 7), 0);
            minPolar = 0;
            maxPolar = 0.55;
            minDist = Math.max(1, height * 0.5);
        } else if (name === "front") {
            position = new THREE_NS.Vector3(
                0,
                centerY,
                length / 2 + thickness + Math.max(1, length * 0.35)
            );
            minDist = Math.max(1, (length / 2 + thickness + length * 0.35) * 0.55);
        } else if (name === "side") {
            position = new THREE_NS.Vector3(
                width / 2 + thickness + Math.max(1, width * 0.35),
                centerY,
                0
            );
            minDist = Math.max(1, (width / 2 + thickness + width * 0.35) * 0.55);
        } else if (name === "interior") {
            const px = Math.min(Math.max(width * 0.28, 0.5), width / 2 - 0.45);
            const pz = Math.min(Math.max(length * 0.28, 0.5), length / 2 - 0.45);
            const py = Math.min(Math.max(height * 0.62, 0.9), height - 0.5);
            position = new THREE_NS.Vector3(px, py, pz);
            minPolar = 0.7;
            maxPolar = 1.45;
            minDist = 0.5;
        } else {
            cameraPreset = null;
            frameCamera();
            return;
        }

        camera.position.copy(position);
        controls.target.copy(target);
        controls.minPolarAngle = minPolar;
        controls.maxPolarAngle = maxPolar;
        controls.minDistance = minDist;
        controls.maxDistance = maxDist;
        cameraPreset = name;
        camera.lookAt(controls.target);
        controls.update();
        requestRender();
    }

    function sync(model) {
        if (!active || !scene || !camera || !THREE_NS) return;
        if (!model || !model.room || !Array.isArray(model.furniture)) return;

        const signature = JSON.stringify(model);
        if (signature === modelSignature) return;

        modelSignature = signature;

        const previous = roomDims;
        const room = model.room;
        const width = Math.max(0.1, room.widthMeters);
        const length = Math.max(0.1, room.lengthMeters);
        const thickness = Math.max(0.05, room.wallThicknessMeters);
        const height = Math.max(0.5, room.wallHeightMeters);
        const roomChanged = !previous
            || previous.width !== width
            || previous.length !== length
            || previous.thickness !== thickness
            || previous.height !== height;

        if (roomChanged) {
            disposeRoom();
            buildRoom(model, THREE_NS);
            frameCamera();
        }

        buildFurniture(model, THREE_NS);
        needsRender = true;
        if (!rafId) rafId = requestAnimationFrame(tick);
    }

    function teardown() {
        if (resizeObserver) {
            resizeObserver.disconnect();
            resizeObserver = null;
        }
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        if (controls) {
            controls.dispose();
            controls = null;
        }
        if (renderer) {
            if (container && renderer.domElement.parentNode === container) {
                container.removeChild(renderer.domElement);
            }
            renderer.dispose();
            if (typeof renderer.forceContextLoss === "function") renderer.forceContextLoss();
            renderer = null;
        }
        if (scene) {
            disposeObjectTree(scene);
            scene = null;
        }
        furnitureObjects.clear();
        wallRefs.clear();
        cameraPreset = null;
        roomGroup = null;
        furnitureGroup = null;
        if (container) clearLoading();
        camera = null;
        roomDims = null;
        active = false;
        needsRender = true;
        container = null;
    }

    function dispose() {
        teardown();
        error = null;
    }

    async function init(containerEl, model, onError) {
        if (active) return true;
        container = containerEl;
        onErrorCallback = typeof onError === "function" ? onError : null;
        error = null;

        if (!model || !model.room || !Array.isArray(model.furniture)) {
            fail("3D view is unavailable — the room model could not be read. You can keep using the 2D view.");
            return false;
        }

        const loading = document.createElement("div");
        loading.className = "view-loading";
        loading.textContent = "Loading 3D view…";
        container.appendChild(loading);

        let THREE;
        let OrbitControlsClass;
        try {
            THREE = await import("three");
            const orbitModule = await import("three/addons/controls/OrbitControls.js");
            OrbitControlsClass = orbitModule.OrbitControls;
        } catch (err) {
            clearLoading();
            fail("3D view is unavailable — the Three.js library could not be loaded. Staying in 2D.");
            return false;
        }

        try {
            renderer = new THREE.WebGLRenderer({ antialias: true });
        } catch (err) {
            clearLoading();
            fail("3D view is unavailable — WebGL could not be started. Staying in 2D.");
            renderer = null;
            return false;
        }

        try {
            renderer.setPixelRatio(1);
            renderer.setClearColor(0x1b2430, 1);
            renderer.domElement.setAttribute("aria-label", "3D view of your room");
            renderer.domElement.style.display = "block";
            renderer.domElement.style.width = "100%";
            renderer.domElement.style.height = "100%";
            container.appendChild(renderer.domElement);

            scene = new THREE.Scene();
            scene.background = new THREE.Color(0x1b2430);

            camera = new THREE.PerspectiveCamera(74, 1, 0.1, 200);
            controls = new OrbitControlsClass(camera, renderer.domElement);
            controls.enableDamping = false;
            controls.enablePan = false;
            controls.rotateSpeed = 0.9;
            controls.zoomSpeed = 0.9;

            buildRoom(model, THREE);
            THREE_NS = THREE;
            buildFurniture(model, THREE_NS);
            resize();
            frameCamera();
            modelSignature = JSON.stringify(model);

            controls.addEventListener("start", () => {
                needsRender = true;
                if (!rafId) rafId = requestAnimationFrame(tick);
                cameraPreset = null;
            });
            controls.addEventListener("change", requestRender);
            controls.addEventListener("end", requestRender);

            resizeObserver = new ResizeObserver(() => resize());
            resizeObserver.observe(container);

            if (loading.parentNode) loading.remove();
            active = true;
            needsRender = true;
            if (!rafId) rafId = requestAnimationFrame(tick);
            return true;
        } catch (err) {
            teardown();
            fail("3D view is unavailable — the scene could not be created. Staying in 2D.");
            return false;
        }
    }

    window.RoomStudio3D = {
        init: init,
        dispose: dispose,
        resize: resize,
        sync: sync,
        isLoaded: function () {
            return active && !!renderer;
        },
        loadError: function () {
            return error;
        },
        getFurnitureState: getFurnitureState,
        getResourceStats: getResourceStats,
        getWallVisibility: getWallVisibility,
        setWallVisibility: setWallVisibility,
        applyCutaway: applyCutaway,
        resetWalls: resetWalls,
        setCameraPreset: setCameraPreset,
        getCameraPreset: function () {
            return cameraPreset;
        },
        getDebugState: function () {
            if (!active || !scene || !camera || !renderer) return null;
            let wallCount = 0;
            let visibleWallCount = 0;
            let floorWidth = 0;
            let floorLength = 0;
            scene.traverse((obj) => {
                if (!obj.isMesh) return;
                if (obj.userData.isWall) {
                    wallCount += 1;
                    if (obj.visible) visibleWallCount += 1;
                }
                if (obj.userData.isFloor) {
                    floorWidth = obj.geometry.parameters.width;
                    floorLength = obj.geometry.parameters.height;
                }
            });
            return {
                room: roomDims,
                wallCount: wallCount,
                visibleWallCount: visibleWallCount,
                floorWidthMeters: floorWidth,
                floorLengthMeters: floorLength,
                furnitureCount: furnitureObjects.size,
                cameraPosition: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
                cameraTarget: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
                camera: {
                    fov: camera.fov,
                    aspect: camera.aspect,
                    near: camera.near,
                    far: camera.far
                },
                viewport: {
                    width: container.clientWidth,
                    height: container.clientHeight,
                    drawingBufferWidth: renderer.domElement.width,
                    drawingBufferHeight: renderer.domElement.height
                },
                pixelRatio: renderer.getPixelRatio()
            };
        }
    };
})();
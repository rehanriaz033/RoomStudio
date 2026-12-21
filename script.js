
"use strict";

/* =====================================
   ROOM STUDIO — APPLICATION ELEMENTS
===================================== */

const canvas = document.getElementById("roomCanvas");
const ctx = canvas.getContext("2d");

const welcomeScreen = document.getElementById("welcomeScreen");
const editorApp = document.getElementById("editorApp");
const startDesignBtn = document.getElementById("startDesignBtn");

const widthInput = document.getElementById("roomWidth");
const lengthInput = document.getElementById("roomLength");
const unitSelect = document.getElementById("unitSelect");

const createRoomBtn = document.getElementById("createRoomBtn");
const saveBtn = document.getElementById("saveBtn");
const newRoomBtn = document.getElementById("newRoomBtn");
const view2dBtn = document.getElementById("view2dBtn");
const view3dBtn = document.getElementById("view3dBtn");
const canvasContainer = document.getElementById("canvasContainer");
const view3dContainer = document.getElementById("view3d");
const footerHint = document.getElementById("footerHint");

const roomInfo = document.getElementById("roomInfo");
const objectCount = document.getElementById("objectCount");
const selectionLabel = document.getElementById("selectionLabel");

const objectProperties = document.getElementById("objectProperties");
const deleteFurnitureBtn = document.getElementById("deleteFurnitureBtn");
const rotateFurnitureBtn = document.getElementById("rotateFurnitureBtn");

const toast = document.getElementById("toast");


/* =====================================
   MEASUREMENT SYSTEM
===================================== */

// All measurements are stored internally in meters.

const UNIT_TO_METERS = {
    m: 1,
    ft: 0.3048
};

let currentUnit = "ft";

let roomWidthMeters = 12 * 0.3048;
let roomLengthMeters = 16 * 0.3048;


/* =====================================
   FURNITURE CATALOGUE
===================================== */

// Furniture dimensions are examples in feet.
// We convert them to meters for storage.

function feet(value) {
    return value * 0.3048;
}

const furnitureCatalog = {
    bed: {
        name: "Bed",
        width: feet(3),
        length: feet(6.5),
        color: "#b8cce5"
    },

    sofa: {
        name: "Sofa",
        width: feet(6),
        length: feet(3),
        color: "#9fbea9"
    },

    chair: {
        name: "Chair",
        width: feet(1.5),
        length: feet(1.5),
        color: "#dfbd91"
    },

    table: {
        name: "Table",
        width: feet(4),
        length: feet(2.5),
        color: "#c99d70"
    },

    wardrobe: {
        name: "Wardrobe",
        width: feet(4),
        length: feet(2),
        color: "#bca8d8"
    },

    tv: {
        name: "TV Unit",
        width: feet(4),
        length: feet(1.5),
        color: "#aeb8c7"
    }
};

// Each placed item gets its own independent data.
let placedFurniture = [];

let selectedFurnitureId = null;

// Canvas drawing information.
let roomGeometry = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    scale: 0
};

// Mouse interaction state.
let isDragging = false;
let dragOffsetX = 0;
let dragOffsetY = 0;
let is3DViewActive = false;
let threeViewRequestId = 0;
let threeSyncInterval = null;


/* =====================================
   GENERAL HELPERS
===================================== */

function fromMeters(value, unit = currentUnit) {
    return value / UNIT_TO_METERS[unit];
}

function toMeters(value, unit = currentUnit) {
    return value * UNIT_TO_METERS[unit];
}

function formatNumber(value) {
    return Number(value.toFixed(2)).toString();
}

function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");

    setTimeout(() => {
        toast.classList.remove("show");
    }, 2200);
}

function updateDimensionInputs() {
    widthInput.value = formatNumber(
        fromMeters(roomWidthMeters)
    );

    lengthInput.value = formatNumber(
        fromMeters(roomLengthMeters)
    );
}

// Axis-aligned bounding-box half extents of an item rotated about its
// centre (same geometry as dragging). Missing rotation means 0 degrees.
function getRotatedHalfExtents(item) {
    const angleRad = (item.rotation || 0) * Math.PI / 180;
    const cosA = Math.abs(Math.cos(angleRad));
    const sinA = Math.abs(Math.sin(angleRad));

    return {
        halfWidth: (item.width * cosA + item.length * sinA) / 2,
        halfHeight: (item.width * sinA + item.length * cosA) / 2
    };
}

// Clamp an item's centre so its rotated bounding box stays in the room,
// then convert back to item.x/item.y (top-left of the unrotated item).
function clampItemToRoom(item) {
    const { halfWidth, halfHeight } = getRotatedHalfExtents(item);

    const centerX = item.x + item.width / 2;
    const centerY = item.y + item.length / 2;

    const clampedCenterX = Math.max(
        halfWidth,
        Math.min(centerX, roomWidthMeters - halfWidth)
    );
    const clampedCenterY = Math.max(
        halfHeight,
        Math.min(centerY, roomLengthMeters - halfHeight)
    );

    item.x = clampedCenterX - item.width / 2;
    item.y = clampedCenterY - item.length / 2;

    return item;
}


/* =====================================
   SHARED ROOM MODEL (read-only snapshot)
   =====================================
   Exposes the current room and furniture state as a clean,
   serializable snapshot for consumption by renderers (2D Canvas
   today, Three.js 3D in the future). It reads from the existing
   application state only — it does not duplicate, mutate, or
   replace any data, and it does not alter the save/load format.

   Coordinate conventions:
     - All distances are in metres.
     - Canvas 2D: origin top-left of floor interior, X right (+), Y down (+),
       rotation clockwise (+) about the item centre.
     - Three.js:  origin at room centre, X right (+), Y up (+), Z depth (+)
       with canvas Y down mapping to Z+. Floor lies on the XZ plane at Y=0.
       Furniture height extends along positive Y from the floor.
     - Conversion (room-relative metres to Three.js):
         positionX = centerXMeters - roomWidthMeters / 2
         positionZ = centerYMeters - roomLengthMeters / 2
         positionY = heightMeters / 2          (object sits on the floor)
         rotationY = -rotationDegrees * PI / 180  (canvas CW -> Three.js CCW +Y)
     - Canvas-to-metres:   metres = (pixel - roomGeometry.origin) / scale
     - Metres-to-canvas:   pixel = roomGeometry.origin + metres * scale

    Rotation verified (right-hand rule around +Y, looking from above):
      canvas 0°   -> three.js rotation.y = 0
      canvas 90° CW -> three.js rotation.y = -90°  (local X+ -> world Z+)
      canvas 180° -> three.js rotation.y = -180°
      canvas 270° CW -> three.js rotation.y = -270° (+90°)

    Furniture heights are not stored in the legacy save format, so a
    sensible per-type default is applied when item.height is missing.
*/

// Default furniture heights in metres for legacy items that lack one.
const DEFAULT_FURNITURE_HEIGHT_METERS = {
    bed: 0.50,
    sofa: 0.85,
    chair: 0.85,
    table: 0.75,
    wardrobe: 2.00,
    tv: 0.50
};

const DEFAULT_WALL_HEIGHT_METERS = 2.5;
const DEFAULT_WALL_THICKNESS_METERS = 0.2;

// Returns a read-only snapshot of the current room and furniture.
function getRoomModel() {
    const scale = roomGeometry.scale || 0;

    const furniture = placedFurniture.map((item) => {
        const widthMeters = Number.isFinite(item.width) ? item.width : 0;
        const lengthMeters = Number.isFinite(item.length) ? item.length : 0;
        const rotationDegrees = Number.isFinite(item.rotation) ? item.rotation : 0;

        return {
            id: item.id,
            type: item.type,
            name: item.name || item.type,
            widthMeters: widthMeters,
            lengthMeters: lengthMeters,
            heightMeters: Number.isFinite(item.height)
                ? item.height
                : DEFAULT_FURNITURE_HEIGHT_METERS[item.type] || 0.5,
            color: typeof item.color === "string" ? item.color : "#8f7a92",
            xMeters: Number.isFinite(item.x) ? item.x : 0,
            yMeters: Number.isFinite(item.y) ? item.y : 0,
            rotationDegrees: rotationDegrees,
            centerXMeters: Number.isFinite(item.x) && Number.isFinite(item.width)
                ? item.x + item.width / 2
                : 0,
            centerYMeters: Number.isFinite(item.y) && Number.isFinite(item.length)
                ? item.y + item.length / 2
                : 0
        };
    });

    return {
        room: {
            widthMeters: Number.isFinite(roomWidthMeters) ? roomWidthMeters : 0,
            lengthMeters: Number.isFinite(roomLengthMeters) ? roomLengthMeters : 0,
            wallThicknessMeters: DEFAULT_WALL_THICKNESS_METERS,
            wallHeightMeters: DEFAULT_WALL_HEIGHT_METERS,
            currentUnit: typeof currentUnit === "string" ? currentUnit : "ft",
            areaMeters: Number.isFinite(roomWidthMeters) &&
                        Number.isFinite(roomLengthMeters)
                ? roomWidthMeters * roomLengthMeters
                : 0
        },
        furniture: furniture,
        canvas: {
            widthPx: Number.isFinite(canvas.width) ? canvas.width : 0,
            heightPx: Number.isFinite(canvas.height) ? canvas.height : 0,
            scale: scale,
            originXPx: Number.isFinite(roomGeometry.x) ? roomGeometry.x : 0,
            originYPx: Number.isFinite(roomGeometry.y) ? roomGeometry.y : 0
        }
    };
}


function applyViewState() {
    view2dBtn.classList.toggle("active", !is3DViewActive);
    view3dBtn.classList.toggle("active", is3DViewActive);
    canvasContainer.style.display = is3DViewActive ? "none" : "";
    view3dContainer.classList.toggle("active", is3DViewActive);
    footerHint.textContent = is3DViewActive
        ? "Drag to orbit · Scroll to zoom"
        : "Click to select · Drag to move";
}

function show2DView() {
    is3DViewActive = false;
    threeViewRequestId += 1;
    applyViewState();
    stopThreeSync();

    const viewer = window.RoomStudio3D;
    if (viewer && viewer.isLoaded()) viewer.dispose();
}

function startThreeSync() {
    if (threeSyncInterval !== null) return;
    threeSyncInterval = setInterval(() => {
        const viewer = window.RoomStudio3D;
        if (is3DViewActive && viewer && viewer.isLoaded()) {
            viewer.sync(getRoomModel());
        }
    }, 500);
}

function stopThreeSync() {
    if (threeSyncInterval !== null) {
        clearInterval(threeSyncInterval);
        threeSyncInterval = null;
    }
}

async function show3DView() {
    if (is3DViewActive) return;

    const viewer = window.RoomStudio3D;
    if (!viewer) {
        showToast("3D view is unavailable in this browser. Staying in 2D.");
        return;
    }

    is3DViewActive = true;
    applyViewState();

    const requestId = threeViewRequestId + 1;
    threeViewRequestId = requestId;

    let ok = false;
    try {
        ok = await viewer.init(view3dContainer, getRoomModel(), (message) => {
            if (requestId === threeViewRequestId) {
                showToast(message);
                show2DView();
            }
        });
    } catch (err) {
        ok = false;
    }

    if (requestId !== threeViewRequestId) {
        if (viewer.isLoaded()) viewer.dispose();
        return;
    }
    if (!ok) {
        show2DView();
        return;
    }
    startThreeSync();
    sync3dControlsUI();
}


/* =====================================
   FURNITURE DRAWING FUNCTIONS
===================================== */

// Draw a bed with detailed frame, mattress, pillows, blanket, and headboard.
function drawBed(x, y, w, h, item) {
    // Derive complementary colors from item.color so user color changes still work.
    const base = item.color || "#b8cce5";
    const frameColor = shadeHex(base, -30);
    const headboardColor = shadeHex(base, -15);
    const mattressColor = shadeHex(base, 20);
    const blanketColor = shadeHex(base, 35);

    const frameThickness = Math.max(3, Math.min(w, h) * 0.05);

    // ---- Outer bed frame ----
    ctx.fillStyle = frameColor;
    ctx.fillRect(x, y, w, h);

    // ---- Mattress (inset from frame, rounded corners) ----
    const mx = x + frameThickness;
    const my = y + frameThickness;
    const mw = w - frameThickness * 2;
    const mh = h - frameThickness * 2;
    const mattressRadius = Math.min(mw, mh) * 0.07;

    ctx.fillStyle = mattressColor;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, mattressRadius);
    ctx.fill();

    // ---- Headboard ----
    const headboardHeight = h * 0.24;
    ctx.fillStyle = headboardColor;
    ctx.fillRect(x, y, w, headboardHeight);

    // Headboard horizontal panel details
    ctx.fillStyle = frameColor;
    for (let i = 1; i <= 3; i++) {
        const py = y + headboardHeight * i / 4;
        ctx.fillRect(x + frameThickness * 1.5, py - 1.5, w - frameThickness * 3, 3);
    }

    // ---- Pillows ----
    const pillowWidth = w * 0.32;
    const pillowHeight = h * 0.13;
    const pillowY = y + headboardHeight + frameThickness * 2;
    const pillowRadius = 7;

    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1.5;

    const pillowLeftX = x + frameThickness * 3;
    const pillowRightX = x + w - pillowWidth - frameThickness * 3;

    // Left pillow
    ctx.beginPath();
    ctx.roundRect(pillowLeftX, pillowY, pillowWidth, pillowHeight, pillowRadius);
    ctx.fill();
    ctx.stroke();

    // Right pillow
    ctx.beginPath();
    ctx.roundRect(pillowRightX, pillowY, pillowWidth, pillowHeight, pillowRadius);
    ctx.fill();
    ctx.stroke();

    // Pillow center indentation lines
    ctx.strokeStyle = shadeHex(frameColor, -20);
    ctx.lineWidth = 1;
    [pillowLeftX, pillowRightX].forEach((px) => {
        ctx.beginPath();
        ctx.moveTo(px + pillowWidth * 0.5, pillowY);
        ctx.lineTo(px + pillowWidth * 0.5, pillowY + pillowHeight);
        ctx.stroke();
    });

    // ---- Blanket / duvet ----
    const blanketTop = Math.min(
        y + headboardHeight + pillowHeight + frameThickness * 3,
        y + h - frameThickness
    );
    const blanketH = Math.max(h - (blanketTop - y) - frameThickness, 0);

    ctx.fillStyle = blanketColor;
    ctx.beginPath();
    ctx.roundRect(
        x + frameThickness,
        blanketTop,
        mw,
        blanketH,
        Math.min(mw, blanketH) * 0.05
    );
    ctx.fill();

    // Blanket fold lines
    ctx.strokeStyle = shadeHex(blanketColor, -30);
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 7]);
    for (let i = 1; i <= 3; i++) {
        const fy = blanketTop + blanketH * i / 4;
        ctx.beginPath();
        ctx.moveTo(x + frameThickness + mw * 0.12, fy);
        ctx.lineTo(x + frameThickness + mw * 0.88, fy);
        ctx.stroke();
    }
    ctx.setLineDash([]);

    // Blanket top edge highlight
    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + frameThickness, blanketTop);
    ctx.lineTo(x + frameThickness + mw, blanketTop);
    ctx.stroke();
}

// Lighten (positive %) or darken (negative %) a hex color.
// Always returns a valid #rrggbb string so calls can be chained.
function shadeHex(hex, percent) {
    let value = typeof hex === "string" ? hex.trim() : "";

    if (value.startsWith("#")) {
        value = value.slice(1);
    }

    if (value.length === 3) {
        value = value.split("").map((digit) => digit + digit).join("");
    }

    const r = parseInt(value.substring(0, 2), 16);
    const g = parseInt(value.substring(2, 4), 16);
    const b = parseInt(value.substring(4, 6), 16);

    if (![r, g, b].every(Number.isFinite)) {
        return "#000000";
    }

    const clampedPercent = Math.max(
        -100,
        Math.min(100, Number(percent) || 0)
    );
    const t = clampedPercent / 100;

    const shade = (channel) => {
        const shaded = t < 0
            ? channel * (1 + t)
            : channel + (255 - channel) * t;
        return Math.max(0, Math.min(255, Math.round(shaded)));
    };

    const toHex = (channel) =>
        shade(channel).toString(16).padStart(2, "0");

    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}


// Draw a sofa with frame, armrests, back cushions and seat cushions.
function drawSofa(x, y, w, h, item) {
    // Derive upholstery tones from item.color so colour changes work.
    const base = item.color || "#9fbea9";
    const frameColor = shadeHex(base, -30);
    const armColor = shadeHex(base, -14);
    const backCushionColor = shadeHex(base, 6);
    const seatCushionColor = shadeHex(base, 20);
    const deckColor = shadeHex(base, -22);
    const seamColor = shadeHex(base, -38);

    // Proportional dimensions (with small-size guards).
    const inset = Math.max(2, Math.min(w, h) * 0.05);
    const armW = Math.max(3, w * 0.12);
    const backH = Math.max(3, h * 0.24);
    const gap = Math.max(2, w * 0.025);
    const seamWidth = Math.max(1, Math.min(1.5, Math.min(w, h) * 0.012));

    const paint = (rx, ry, rw, rh, radius, fill, stroke) => {
        if (rw <= 0 || rh <= 0) {
            return;
        }
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, Math.max(0.5, radius));
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = seamWidth;
            ctx.stroke();
        }
    };

    // ---- Outer frame ----
    const outerRadius = Math.max(2, Math.min(12, Math.min(w, h) * 0.09));
    paint(x, y, w, h, outerRadius, frameColor, seamColor);

    // Interior deck visible in the gaps between cushions.
    const innerX = x + inset + armW + gap;
    const innerW = w - inset * 2 - armW * 2 - gap * 2;
    const innerTop = y + inset;
    const innerBottom = y + h - inset;
    paint(innerX, innerTop, innerW, innerBottom - innerTop,
        outerRadius * 0.6, deckColor, null);

    // ---- Armrests (raised padded bars along both sides) ----
    const armY = y + inset;
    const armH = h - inset * 2;
    const armRadius = armW * 0.4;
    [x + inset, x + w - inset - armW].forEach((armX) => {
        paint(armX, armY, armW, armH, armRadius, armColor, seamColor);
        // Soft top highlight on each armrest.
        paint(armX + armW * 0.22, armY + armH * 0.08,
            armW * 0.56, armH * 0.84, armRadius * 0.6,
            "rgba(255, 255, 255, 0.15)", null);
    });

    // ---- Back cushions (two, across the top) ----
    const cushionW = (innerW - gap) / 2;
    const cushionRadius = Math.max(
        1.5, Math.min(cushionW, backH) * 0.18
    );
    [innerX, innerX + cushionW + gap].forEach((cx) => {
        paint(cx, innerTop, cushionW, backH, cushionRadius,
            backCushionColor, seamColor);
    });

    // Soft shadow seam where back cushions meet the seats.
    const seatTop = innerTop + backH + gap;
    ctx.fillStyle = "rgba(0, 0, 0, 0.10)";
    ctx.fillRect(innerX, innerTop + backH, innerW, Math.max(1, gap * 0.6));

    // ---- Seat cushions (two, with puffy inner highlight) ----
    const seatH = innerBottom - seatTop;
    const seatRadius = Math.max(
        1.5, Math.min(cushionW, seatH) * 0.16
    );
    [innerX, innerX + cushionW + gap].forEach((cx) => {
        paint(cx, seatTop, cushionW, seatH, seatRadius,
            seatCushionColor, seamColor);
        // Inner highlight suggests the cushioned crown.
        paint(cx + cushionW * 0.14, seatTop + seatH * 0.14,
            cushionW * 0.72, seatH * 0.72, seatRadius * 0.7,
            "rgba(255, 255, 255, 0.13)", null);
    });
}


// Draw a chair with seat cushion, structured backrest and legs.
function drawChair(x, y, w, h, item) {
    // Derive tones from item.color so colour changes work.
    const base = item.color || "#dfbd91";
    const cushionColor = shadeHex(base, 18);
    const seatFrameColor = shadeHex(base, -16);
    const railColor = shadeHex(base, -12);
    const slatColor = shadeHex(base, -20);
    const postColor = shadeHex(base, -28);
    const recessColor = shadeHex(base, -34);
    const legColor = shadeHex(base, -42);
    const seamColor = shadeHex(base, -38);

    // Proportional dimensions (with small-size guards).
    const u = Math.min(w, h);
    const inset = Math.max(2, u * 0.07);
    const legS = Math.max(2.5, u * 0.14);
    const backH = Math.max(4, h * 0.28);
    const postW = Math.max(2.5, u * 0.11);
    const cushionInset = Math.max(1.5, u * 0.05);
    const seamWidth = Math.max(1, Math.min(1.5, u * 0.014));

    const paint = (rx, ry, rw, rh, radius, fill, stroke) => {
        if (rw <= 0 || rh <= 0) {
            return;
        }
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, Math.max(0.5, radius));
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = seamWidth;
            ctx.stroke();
        }
    };

    // ---- Legs (corner tips peeking out from under the seat) ----
    const legInset = inset * 0.35;
    const legRadius = legS * 0.3;
    const legPositions = [
        [x + legInset, y + legInset],
        [x + w - legInset - legS, y + legInset],
        [x + legInset, y + h - legInset - legS],
        [x + w - legInset - legS, y + h - legInset - legS]
    ];
    legPositions.forEach(([lx, ly]) => {
        paint(lx, ly, legS, legS, legRadius, legColor, null);
        paint(lx + legS * 0.25, ly + legS * 0.25,
            legS * 0.5, legS * 0.5, legRadius * 0.5,
            "rgba(255, 255, 255, 0.20)", null);
    });

    // ---- Seat frame ----
    const frameX = x + inset;
    const frameW = w - inset * 2;
    const frameTop = y + backH * 0.45;
    const frameBottom = y + h - inset;
    paint(frameX, frameTop, frameW, frameBottom - frameTop,
        Math.max(2, u * 0.08), seatFrameColor, seamColor);

    // Dark recess behind the backrest slats.
    const backTop = y + inset * 0.5;
    paint(frameX, backTop, frameW, frameTop + backH * 0.2 - backTop,
        Math.max(1.5, u * 0.05), recessColor, null);

    // ---- Seat cushion (with soft crown highlight) ----
    const cushionX = frameX + cushionInset;
    const cushionY = frameTop + cushionInset;
    const cushionW = frameW - cushionInset * 2;
    const cushionH = frameBottom - frameTop - cushionInset * 2;
    paint(cushionX, cushionY, cushionW, cushionH,
        Math.max(1.5, u * 0.09), cushionColor, seamColor);
    paint(cushionX + cushionW * 0.18, cushionY + cushionH * 0.18,
        cushionW * 0.64, cushionH * 0.64, Math.max(1, u * 0.05),
        "rgba(255, 255, 255, 0.13)", null);

    // ---- Back posts (side supports running into the rear legs) ----
    const postBottom = frameTop + backH * 0.35;
    [frameX, frameX + frameW - postW].forEach((postX) => {
        paint(postX, backTop, postW, postBottom - backTop,
            postW * 0.3, postColor, seamColor);
    });

    // ---- Top rail ----
    const railH = Math.max(3, backH * 0.4);
    paint(frameX, backTop, frameW, railH,
        Math.max(1.5, railH * 0.35), railColor, seamColor);

    // ---- Mid slat between the posts ----
    const slatH = Math.max(2, backH * 0.22);
    paint(frameX + postW, backTop + backH * 0.58, frameW - postW * 2, slatH,
        slatH * 0.35, slatColor, seamColor);
}


// Draw a table with tabletop, edge thickness, apron and four legs.
function drawTable(x, y, w, h, item) {
    // Derive wood/laminate tones from item.color so colour changes work.
    const base = item.color || "#c99d70";
    const topColor = base;
    const edgeColor = shadeHex(base, -28);
    const apronColor = shadeHex(base, -16);
    const legColor = shadeHex(base, -34);
    const seamColor = shadeHex(base, -38);
    const highlightColor = "rgba(255, 255, 255, 0.16)";

    // Proportional dimensions (with small-size guards).
    const u = Math.min(w, h);
    const edge = Math.max(1.5, u * 0.04);
    const apronW = Math.max(1.5, u * 0.045);
    const legS = Math.max(2, u * 0.11);
    const legInset = Math.max(1.5, edge * 0.9);
    const seamWidth = Math.max(1, Math.min(1.5, u * 0.014));

    const paint = (rx, ry, rw, rh, radius, fill, stroke) => {
        if (rw <= 0 || rh <= 0) {
            return;
        }
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, Math.max(0.5, radius));
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = seamWidth;
            ctx.stroke();
        }
    };

    // ---- Table edge thickness (outer frame) ----
    const outerRadius = Math.max(2, Math.min(10, u * 0.09));
    paint(x, y, w, h, outerRadius, edgeColor, seamColor);

    // ---- Apron band inside the tabletop edge ----
    const topX = x + edge;
    const topY = y + edge;
    const topW = w - edge * 2;
    const topH = h - edge * 2;
    paint(topX, topY, topW, topH, Math.max(1, outerRadius * 0.5), apronColor, null);

    // ---- Tabletop surface (center) ----
    const apronX = topX + apronW;
    const apronY = topY + apronW;
    const apronWidth = topW - apronW * 2;
    const apronHeight = topH - apronW * 2;
    paint(apronX, apronY, apronWidth, apronHeight,
        Math.max(1, outerRadius * 0.3), topColor, null);

    // ---- Four legs at the corners ----
    const legRadius = legS * 0.3;
    const legPositions = [
        [x + legInset, y + legInset],
        [x + w - legInset - legS, y + legInset],
        [x + legInset, y + h - legInset - legS],
        [x + w - legInset - legS, y + h - legInset - legS]
    ];
    legPositions.forEach(([lx, ly]) => {
        paint(lx, ly, legS, legS, legRadius, legColor, seamColor);
        // Soft corner highlight on each leg.
        paint(lx + legS * 0.28, ly + legS * 0.28,
            legS * 0.44, legS * 0.44, legRadius * 0.5,
            highlightColor, null);
    });

    // Subtle center seam line on the tabletop.
    if (topW > 12 && topH > 12) {
        ctx.strokeStyle = seamColor;
        ctx.lineWidth = Math.max(1, seamWidth * 0.7);
        ctx.beginPath();
        ctx.moveTo(topX + topW * 0.18, topY + topH / 2);
        ctx.lineTo(topX + topW * 0.82, topY + topH / 2);
        ctx.stroke();
    }
}


// Draw a wardrobe with two doors.
function drawWardrobe(x, y, w, h, item) {
    // Derive wood/laminate tones from item.color so colour changes work.
    const base = item.color || "#8f7a92";
    const bodyColor = base;
    const doorColor = shadeHex(base, 10);
    const frameColor = shadeHex(base, -22);
    const handleColor = shadeHex(base, -45);
    const highlightColor = "rgba(255, 255, 255, 0.14)";
    const shadowColor = "rgba(0, 0, 0, 0.10)";

    // Proportional dimensions (with small-size guards).
    const u = Math.min(w, h);
    const frameW = Math.max(1.5, u * 0.05);
    const doorGap = Math.max(2, u * 0.03);
    const handleW = Math.max(1.5, u * 0.07);
    const handleH = Math.max(1.0, u * 0.035);
    const cornerRadius = Math.max(2, u * 0.08);
    const seamWidth = Math.max(1, u * 0.014);

    const paint = (rx, ry, rw, rh, radius, fill, stroke) => {
        if (rw <= 0 || rh <= 0) {
            return;
        }
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, Math.max(0.5, radius));
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = seamWidth;
            ctx.stroke();
        }
    };

    // ---- Outer cabinet body ----
    paint(x, y, w, h, cornerRadius, bodyColor, frameColor);

    // ---- Two inset doors ----
    const doorX = x + frameW;
    const doorY = y + frameW;
    const doorW = w - frameW * 2;
    const doorH = h - frameW * 2;
    const midGap = doorGap / 2;
    const halfDoorW = doorW / 2 - midGap;

    paint(doorX, doorY, halfDoorW, doorH, cornerRadius * 0.5, doorColor, frameColor);
    paint(doorX + doorW / 2 + midGap, doorY, halfDoorW, doorH, cornerRadius * 0.5, doorColor, frameColor);

    // ---- Door separation line down the centre ----
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = seamWidth;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, doorY);
    ctx.lineTo(x + w / 2, doorY + doorH);
    ctx.stroke();

    // ---- Handles (small, on the inner edge of each door) ----
    if (doorH > 12 && halfDoorW > 6) {
        const hy = doorY + doorH / 2 - handleH / 2;
        const hxLeft = doorX + halfDoorW - handleW / 2;
        const hxRight = doorX + doorW / 2 + midGap + handleW / 2;
        paint(hxLeft, hy, handleW, handleH, handleW / 2, handleColor, null);
        paint(hxRight, hy, handleW, handleH, handleW / 2, handleColor, null);
    }

    // ---- Subtle top highlight and bottom shadow for depth ----
    ctx.fillStyle = highlightColor;
    ctx.beginPath();
    ctx.roundRect(doorX, doorY, doorW, Math.max(0.7, frameW * 0.6), cornerRadius * 0.5);
    ctx.fill();

    ctx.fillStyle = shadowColor;
    ctx.beginPath();
    ctx.roundRect(doorX, doorY + doorH - Math.max(0.7, frameW * 0.6), doorW, Math.max(0.7, frameW * 0.6), cornerRadius * 0.5);
    ctx.fill();
}


// Draw a TV unit.
function drawTV(x, y, w, h, item) {
    // Derive cabinet material tones from item.color so colour changes work.
    const base = item.color || "#5a6b7c";
    const bodyColor = base;
    const frameColor = shadeHex(base, -20);
    const bezelColor = shadeHex(base, -30);
    const screenColor = "#1a1e24";
    const screenHighlightColor = "rgba(255, 255, 255, 0.10)";
    const footColor = shadeHex(base, -40);
    const highlightColor = "rgba(255, 255, 255, 0.12)";
    const shadowColor = "rgba(0, 0, 0, 0.10)";

    // Proportional dimensions (with small-size guards).
    const u = Math.min(w, h);
    const frameW = Math.max(1.5, u * 0.05);
    const bezelW = Math.max(1.5, u * 0.04);
    const footH = Math.max(2, u * 0.10);
    const footW = Math.max(3, u * 0.14);
    const cornerRadius = Math.max(2, u * 0.08);
    const seamWidth = Math.max(1, u * 0.014);

    const paint = (rx, ry, rw, rh, radius, fill, stroke) => {
        if (rw <= 0 || rh <= 0) {
            return;
        }
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, Math.max(0.5, radius));
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = seamWidth;
            ctx.stroke();
        }
    };

    // ---- Outer cabinet body ----
    paint(x, y, w, h, cornerRadius, bodyColor, frameColor);

    // ---- Support feet at bottom corners ----
    const footX1 = x + frameW;
    const footX2 = x + w - frameW - footW;
    paint(footX1, y + h - footH, footW, footH, footH * 0.5, footColor, frameColor);
    paint(footX2, y + h - footH, footW, footH, footH * 0.5, footColor, frameColor);

    // ---- Screen bezel (inset frame around the screen) ----
    const bezelX = x + frameW;
    const bezelY = y + frameW;
    const bezelWd = w - frameW * 2;
    const bezelHt = h - frameW * 2;
    paint(bezelX, bezelY, bezelWd, bezelHt, cornerRadius * 0.3, bezelColor, frameColor);

    // ---- TV screen inside the bezel ----
    const screenInset = Math.max(0.7, bezelW * 0.6);
    const screenX = bezelX + screenInset;
    const screenY = bezelY + screenInset * 1.2;
    const screenW = bezelWd - screenInset * 2;
    const screenH = bezelHt - screenInset * 2.2;
    if (screenW > 2 && screenH > 2) {
        paint(screenX, screenY, screenW, screenH, 0.5, screenColor, null);
    }

    // ---- Glass-like highlight on screen (top-left strip) ----
    if (screenW > 4 && screenH > 4) {
        const hlW = Math.max(1, screenW * 0.25);
        const hlH = Math.max(0.7, screenH * 0.08);
        paint(screenX, screenY, hlW, hlH, 0.5, screenHighlightColor, null);
    }

    // ---- Subtle top highlight and bottom shadow for cabinet depth ----
    const dh = Math.max(0.7, frameW * 0.6);
    ctx.fillStyle = highlightColor;
    ctx.beginPath();
    ctx.roundRect(x + frameW, y + frameW, w - frameW * 2, dh, cornerRadius * 0.5);
    ctx.fill();

    ctx.fillStyle = shadowColor;
    ctx.beginPath();
    ctx.roundRect(x + frameW, y + h - frameW - dh, w - frameW * 2, dh, cornerRadius * 0.5);
    ctx.fill();
}


/* =====================================
   FURNITURE RENDERING
===================================== */

function drawFurniture() {
    placedFurniture.forEach((item) => {
        const x = roomGeometry.x + item.x * roomGeometry.scale;
        const y = roomGeometry.y + item.y * roomGeometry.scale;

        const width = item.width * roomGeometry.scale;
        const height = item.length * roomGeometry.scale;

        ctx.save();

        // Rotate around the furniture center.
        ctx.translate(x + width / 2, y + height / 2);
        ctx.rotate((item.rotation || 0) * Math.PI / 180);

        const drawX = -width / 2;
        const drawY = -height / 2;

        switch (item.type) {
            case "bed":
                drawBed(drawX, drawY, width, height, item);
                break;

            case "sofa":
                drawSofa(drawX, drawY, width, height, item);
                break;

            case "chair":
                drawChair(drawX, drawY, width, height, item);
                break;

            case "table":
                drawTable(drawX, drawY, width, height, item);
                break;

            case "wardrobe":
                drawWardrobe(drawX, drawY, width, height, item);
                break;

            case "tv":
                drawTV(drawX, drawY, width, height, item);
                break;
        }

        // Selection outline (drawn in the same rotated context).
        if (item.id === selectedFurnitureId) {
            ctx.strokeStyle = "#2678ee";
            ctx.lineWidth = 3;
            ctx.setLineDash([6, 4]);

            ctx.strokeRect(
                drawX - 4,
                drawY - 4,
                width + 8,
                height + 8
            );

            ctx.setLineDash([]);
        }

        ctx.restore();
    });
}


/* =====================================
   ROOM RENDERING
===================================== */

// Deterministic pseudo-random value in [0, 1) from two integer seeds.
// Used for stable wood variation: the same room always draws the
// same floor, on every redraw and every reload.
function floorHash(a, b) {
    let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function drawRoom() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Workspace background.
    ctx.fillStyle = "#f1f4f8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Room dimensions are the clear interior floor size. Walls are drawn
    // outside the floor, so scale fits floor + both wall thicknesses
    // inside the available canvas margins.
    const margin = 40;
    const wallThicknessMeters = 0.2;

    const totalWidthMeters = roomWidthMeters + wallThicknessMeters * 2;
    const totalLengthMeters = roomLengthMeters + wallThicknessMeters * 2;

    const scale = Math.min(
        (canvas.width - margin * 2) / totalWidthMeters,
        (canvas.height - margin * 2) / totalLengthMeters
    );

    const roomPixelWidth = roomWidthMeters * scale;
    const roomPixelLength = roomLengthMeters * scale;
    const wallThickness = wallThicknessMeters * scale;

    // roomX/roomY is the floor's top-left corner (interior origin).
    const roomX = (canvas.width - roomPixelWidth) / 2;
    const roomY = (canvas.height - roomPixelLength) / 2;

    const outerX = roomX - wallThickness;
    const outerY = roomY - wallThickness;
    const outerWidth = roomPixelWidth + wallThickness * 2;
    const outerLength = roomPixelLength + wallThickness * 2;

    roomGeometry = {
        x: roomX,
        y: roomY,
        width: roomPixelWidth,
        height: roomPixelLength,
        scale: scale
    };

    // Floor, planks and grid are clipped to the clear interior so
    // nothing draws over the wall ring.
    ctx.save();
    ctx.beginPath();
    ctx.rect(roomX, roomY, roomPixelWidth, roomPixelLength);
    ctx.clip();

    // Wooden floor: staggered oak planks, clipped to the interior.
    // Plank width and segment lengths are defined in metres so the
    // pattern stays consistent at any room size; per-plank tone,
    // joints and grain come from floorHash() (deterministic).
    ctx.fillStyle = "#b99063"; // base tone in any hairline gap
    ctx.fillRect(
        roomX,
        roomY,
        roomPixelWidth,
        roomPixelLength
    );

    const oakTones = [
        "#c39b6b", "#b98f5e", "#caa26f",
        "#b08254", "#c19464", "#a87c52"
    ];
    const plankWidth = Math.max(3, scale * 0.15);
    const plankRows = Math.ceil(roomPixelLength / plankWidth);

    ctx.lineWidth = 1;
    for (let row = 0; row < plankRows; row++) {
        const py = roomY + row * plankWidth;
        const ph = Math.min(plankWidth, roomY + roomPixelLength - py);

        // Per-row starting offset staggers the first joint in every row.
        let segXMeters = -floorHash(row, 7919) * 1.2;
        let segIndex = 0;

        while (segXMeters < roomWidthMeters) {
            // Segment length varies per plank, 0.9 to 2.4 metres.
            const segLenMeters = 0.9 + floorHash(row, segIndex) * 1.5;
            const segX = roomX + segXMeters * scale;
            const segW = segLenMeters * scale;
            const segRight = Math.min(segX + segW, roomX + roomPixelWidth);

            // Tone: mostly oak, occasional darker walnut-tinted plank.
            const walnut = floorHash(segIndex, row * 31 + 7) > 0.93;
            const toneIndex = Math.floor(
                floorHash(row * 17 + 3, segIndex) * oakTones.length
            ) % oakTones.length;
            ctx.fillStyle = walnut ? "#94714e" : oakTones[toneIndex];
            ctx.fillRect(segX, py, segRight - segX, ph);

            // Grain: two restrained streaks, only in readable planks.
            if (ph >= 7) {
                for (let gline = 0; gline < 2; gline++) {
                    const gy = py + ph * (
                        0.25 + floorHash(row, segIndex * 3 + gline) * 0.5
                    );
                    const gx = segX + segW *
                        floorHash(segIndex * 5 + gline, row) * 0.4;
                    const gEnd = Math.min(
                        gx + segW * (0.45 + floorHash(row * 7 + gline, segIndex) * 0.35),
                        segRight
                    );
                    if (gEnd > gx) {
                        ctx.strokeStyle = gline === 0
                            ? "rgba(96, 68, 38, 0.13)"
                            : "rgba(96, 68, 38, 0.09)";
                        ctx.beginPath();
                        ctx.moveTo(gx, gy);
                        ctx.lineTo(gEnd, gy);
                        ctx.stroke();
                    }
                }
            }

            // Plank end joint at the segment's right edge.
            if (segRight < roomX + roomPixelWidth) {
                ctx.strokeStyle = "rgba(74, 50, 26, 0.38)";
                ctx.beginPath();
                ctx.moveTo(segRight, py);
                ctx.lineTo(segRight, py + ph);
                ctx.stroke();
            }

            segXMeters += segLenMeters;
            segIndex++;
        }

        // Bevel-like row edges: soft highlight above, shade below.
        ctx.strokeStyle = "rgba(255, 240, 214, 0.20)";
        ctx.beginPath();
        ctx.moveTo(roomX, py);
        ctx.lineTo(roomX + roomPixelWidth, py);
        ctx.stroke();

        ctx.strokeStyle = "rgba(74, 50, 26, 0.26)";
        ctx.beginPath();
        ctx.moveTo(roomX, py + ph);
        ctx.lineTo(roomX + roomPixelWidth, py + ph);
        ctx.stroke();
    }

    // Grid: one meter per square, subtle over wood, stopping at the
    // inner wall boundary.
    const gridSpacing = scale;

    ctx.strokeStyle = "rgba(74, 50, 30, 0.16)";
    ctx.lineWidth = 1;

    for (let x = roomX; x <= roomX + roomPixelWidth; x += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(x, roomY);
        ctx.lineTo(x, roomY + roomPixelLength);
        ctx.stroke();
    }

    for (let y = roomY; y <= roomY + roomPixelLength; y += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(roomX, y);
        ctx.lineTo(roomX + roomPixelWidth, y);
        ctx.stroke();
    }

    ctx.restore();

    // Architectural wall ring outside the floor: one even-odd path
    // (outer rectangle minus floor rectangle) with clean corners.
    ctx.beginPath();
    ctx.rect(outerX, outerY, outerWidth, outerLength);
    ctx.rect(roomX, roomY, roomPixelWidth, roomPixelLength);
    ctx.fillStyle = "#a9b5c4";
    ctx.fill("evenodd");

    // Restrained outer and inner finish lines.
    ctx.strokeStyle = "#76838f";
    ctx.lineWidth = 1;
    ctx.strokeRect(outerX, outerY, outerWidth, outerLength);
    ctx.strokeRect(roomX, roomY, roomPixelWidth, roomPixelLength);

    // Skirting line just inside the inner wall face.
    const skirtingOffset = Math.max(1, scale * 0.03);
    ctx.strokeStyle = "#cbc2ae";
    ctx.strokeRect(
        roomX + skirtingOffset,
        roomY + skirtingOffset,
        roomPixelWidth - skirtingOffset * 2,
        roomPixelLength - skirtingOffset * 2
    );

    // Furniture.
    drawFurniture();

    // Dimension labels.
    const displayWidth = fromMeters(roomWidthMeters);
    const displayLength = fromMeters(roomLengthMeters);

    ctx.fillStyle = "#344256";
    ctx.font = "bold 15px Arial";
    ctx.textAlign = "center";

    ctx.fillText(
        `${formatNumber(displayWidth)} ${currentUnit}`,
        canvas.width / 2,
        outerY - 12
    );

    ctx.save();

    ctx.translate(outerX - 16, canvas.height / 2);
    ctx.rotate(-Math.PI / 2);

    ctx.fillText(
        `${formatNumber(displayLength)} ${currentUnit}`,
        0,
        0
    );

    ctx.restore();

    updateRoomInformation();
}


/* =====================================
   ROOM INFORMATION
===================================== */

function updateRoomInformation() {
    const displayWidth = fromMeters(roomWidthMeters);
    const displayLength = fromMeters(roomLengthMeters);

    const areaMeters = roomWidthMeters * roomLengthMeters;

    const area = currentUnit === "ft"
        ? areaMeters / (0.3048 * 0.3048)
        : areaMeters;

    roomInfo.textContent =
        `Room: ${formatNumber(displayWidth)} × ${formatNumber(displayLength)} ${currentUnit} | Area: ${formatNumber(area)} ${currentUnit}²`;

    objectCount.textContent =
        `Objects: ${placedFurniture.length}`;
}


/* =====================================
   ADD FURNITURE
===================================== */

function addFurniture(type) {
    const template = furnitureCatalog[type];

    if (!template) {
        return;
    }

    if (
        template.width > roomWidthMeters ||
        template.length > roomLengthMeters
    ) {
        showToast("This furniture is too large for the room.");
        return;
    }

    const offset = (placedFurniture.length % 4) * 0.15;

    const x = Math.max(
        0,
        (roomWidthMeters - template.width) / 2 + offset
    );

    const y = Math.max(
        0,
        (roomLengthMeters - template.length) / 2 + offset
    );

    const item = {
        id: Date.now() + Math.random(),
        type: type,
        name: template.name,
        width: template.width,
        length: template.length,
        color: template.color,
        x: Math.min(x, roomWidthMeters - template.width),
        y: Math.min(y, roomLengthMeters - template.length),
        rotation: 0
    };

    placedFurniture.push(item);
    selectFurniture(item.id);
    drawRoom();

    showToast(`${item.name} added to room.`);
}


/* =====================================
   SELECTION AND PROPERTIES
===================================== */

function getSelectedFurniture() {
    return placedFurniture.find(
        (item) => item.id === selectedFurnitureId
    ) || null;
}

function selectFurniture(id) {
    selectedFurnitureId = id;

    const item = getSelectedFurniture();

    deleteFurnitureBtn.disabled = !item;
    rotateFurnitureBtn.disabled = !item;

    selectionLabel.textContent = item
        ? `Selected: ${item.name}`
        : "No selection";

    if (!item) {
        objectProperties.innerHTML =
            '<p class="empty-message">Select furniture to view its properties.</p>';
        return;
    }

    renderObjectProperties();
}

function renderObjectProperties() {
    const item = getSelectedFurniture();

    if (!item) {
        return;
    }

    const width = formatNumber(fromMeters(item.width));
    const length = formatNumber(fromMeters(item.length));

    objectProperties.innerHTML = `
        <div class="field">
            <label>Furniture</label>
            <input type="text" value="${item.name}" disabled>
        </div>

        <div class="field">
            <label for="furnitureWidth">Width (${currentUnit})</label>
            <input
                type="number"
                id="furnitureWidth"
                min="0.1"
                step="0.1"
                value="${width}">
        </div>

        <div class="field">
            <label for="furnitureLength">Length (${currentUnit})</label>
            <input
                type="number"
                id="furnitureLength"
                min="0.1"
                step="0.1"
                value="${length}">
        </div>

        <div class="field">
            <label for="furnitureColor">Furniture Color</label>
            <input
                type="color"
                class="object-color"
                id="furnitureColor"
                value="${item.color}">
        </div>

        <p class="panel-description">
            Rotation: ${item.rotation}°
        </p>

        <button id="applyFurnitureBtn" class="primary-btn">
            Apply Changes
        </button>
    `;

    document.getElementById("applyFurnitureBtn")
        .addEventListener("click", applyFurnitureChanges);

    document.getElementById("furnitureColor")
        .addEventListener("input", (event) => {
            item.color = event.target.value;
            drawRoom();
        });
}

function applyFurnitureChanges() {
    const item = getSelectedFurniture();

    if (!item) {
        return;
    }

    const width = Number(
        document.getElementById("furnitureWidth").value
    );

    const length = Number(
        document.getElementById("furnitureLength").value
    );

    if (
        !Number.isFinite(width) ||
        !Number.isFinite(length) ||
        width <= 0 ||
        length <= 0
    ) {
        showToast("Enter valid furniture dimensions.");
        return;
    }

    const newWidth = toMeters(width);
    const newLength = toMeters(length);

    // Keep rotated items inside the room.
    const rotation = item.rotation || 0;
    const rotated = rotation % 180 !== 0;
    const effectiveWidth = rotated ? newLength : newWidth;
    const effectiveLength = rotated ? newWidth : newLength;

    if (
        effectiveWidth > roomWidthMeters ||
        effectiveLength > roomLengthMeters
    ) {
        showToast("Furniture dimensions exceed room size.");
        return;
    }

    item.width = newWidth;
    item.length = newLength;

    clampItemToRoom(item);

    drawRoom();
    renderObjectProperties();

    showToast("Furniture updated.");
}


/* =====================================
   ROTATE AND DELETE
===================================== */

function rotateFurniture() {
    const item = getSelectedFurniture();

    if (!item) {
        return;
    }

    const oldRotation = item.rotation || 0;
    const newRotation = (oldRotation + 90) % 360;

    const rotated = newRotation % 180 !== 0;
    const effectiveWidth = rotated ? item.length : item.width;
    const effectiveLength = rotated ? item.width : item.length;

    if (
        effectiveWidth > roomWidthMeters ||
        effectiveLength > roomLengthMeters
    ) {
        showToast("This rotation does not fit inside the room.");
        return;
    }

    item.rotation = newRotation;

    clampItemToRoom(item);

    drawRoom();
    renderObjectProperties();

    showToast("Furniture rotated.");
}

function deleteFurniture() {
    if (selectedFurnitureId === null) {
        return;
    }

    placedFurniture = placedFurniture.filter(
        (item) => item.id !== selectedFurnitureId
    );

    selectFurniture(null);
    drawRoom();

    showToast("Furniture removed.");
}


/* =====================================
   CANVAS MOUSE INTERACTION
===================================== */

function getCanvasPosition(event) {
    const rect = canvas.getBoundingClientRect();

    return {
        x: (event.clientX - rect.left) * canvas.width / rect.width,
        y: (event.clientY - rect.top) * canvas.height / rect.height
    };
}

function getFurnitureAtPosition(mouseX, mouseY) {
    // Check from last drawn item to first, so topmost items are selected first.
    for (let i = placedFurniture.length - 1; i >= 0; i--) {
        const item = placedFurniture[i];

        const width = item.width * roomGeometry.scale;
        const height = item.length * roomGeometry.scale;

        const centerX = roomGeometry.x + item.x * roomGeometry.scale + width / 2;
        const centerY = roomGeometry.y + item.y * roomGeometry.scale + height / 2;

        // Convert mouse position into the item's local rotated coordinates.
        const dx = mouseX - centerX;
        const dy = mouseY - centerY;

        const angle = -(item.rotation || 0) * Math.PI / 180;

        const localX = dx * Math.cos(angle) - dy * Math.sin(angle);
        const localY = dx * Math.sin(angle) + dy * Math.cos(angle);

        if (
            Math.abs(localX) <= width / 2 &&
            Math.abs(localY) <= height / 2
        ) {
            return item;
        }
    }

    return null;
}

canvas.addEventListener("pointerdown", (event) => {
    const position = getCanvasPosition(event);

    const item = getFurnitureAtPosition(position.x, position.y);

    if (!item) {
        selectFurniture(null);
        drawRoom();
        return;
    }

    selectFurniture(item.id);

    isDragging = true;
    canvas.classList.add("dragging");

    const width = item.width * roomGeometry.scale;
    const height = item.length * roomGeometry.scale;

    const centerX = roomGeometry.x + item.x * roomGeometry.scale + width / 2;
    const centerY = roomGeometry.y + item.y * roomGeometry.scale + height / 2;

    dragOffsetX = position.x - centerX;
    dragOffsetY = position.y - centerY;

    canvas.setPointerCapture(event.pointerId);

    drawRoom();
});

canvas.addEventListener("pointermove", (event) => {
    if (!isDragging) {
        return;
    }

    const item = getSelectedFurniture();

    if (!item) {
        return;
    }

    const position = getCanvasPosition(event);

    const width = item.width * roomGeometry.scale;
    const height = item.length * roomGeometry.scale;

    // Find the new center position (in canvas coordinates).
    const centerX = position.x - dragOffsetX;
    const centerY = position.y - dragOffsetY;

    // Convert center to room coordinates (meters).
    const centerRoomX = (centerX - roomGeometry.x) / roomGeometry.scale;
    const centerRoomY = (centerY - roomGeometry.y) / roomGeometry.scale;

    // Compute the axis-aligned bounding box (AABB) half-dimensions
    // of the rotated rectangle in room coordinates (meters).
    const angleRad = (item.rotation || 0) * Math.PI / 180;
    const cosA = Math.abs(Math.cos(angleRad));
    const sinA = Math.abs(Math.sin(angleRad));

    const halfAabbWidth = (item.width * cosA + item.length * sinA) / 2;
    const halfAabbHeight = (item.width * sinA + item.length * cosA) / 2;

    // Constrain the center so the rotated AABB stays inside the room.
    const minCenterX = halfAabbWidth;
    const maxCenterX = roomWidthMeters - halfAabbWidth;
    const minCenterY = halfAabbHeight;
    const maxCenterY = roomLengthMeters - halfAabbHeight;

    const clampedCenterX = Math.max(minCenterX, Math.min(centerRoomX, maxCenterX));
    const clampedCenterY = Math.max(minCenterY, Math.min(centerRoomY, maxCenterY));

    // Convert constrained center back to item.x, item.y (top-left of unrotated).
    item.x = clampedCenterX - item.width / 2;
    item.y = clampedCenterY - item.length / 2;

    drawRoom();
});

function stopDragging() {
    isDragging = false;
    canvas.classList.remove("dragging");
}

canvas.addEventListener("pointerup", stopDragging);
canvas.addEventListener("pointercancel", stopDragging);
canvas.addEventListener("lostpointercapture", stopDragging);


/* =====================================
   APPLY ROOM DIMENSIONS
===================================== */

createRoomBtn.addEventListener("click", () => {
    const width = Number(widthInput.value);
    const length = Number(lengthInput.value);

    if (
        !Number.isFinite(width) ||
        !Number.isFinite(length) ||
        width <= 0 ||
        length <= 0
    ) {
        showToast("Enter valid room dimensions.");
        return;
    }

    const newWidth = toMeters(width);
    const newLength = toMeters(length);

    const furnitureOutside = placedFurniture.some((item) => {
        const angleRad = (item.rotation || 0) * Math.PI / 180;
        const cosA = Math.abs(Math.cos(angleRad));
        const sinA = Math.abs(Math.sin(angleRad));

        const halfAabbWidth = (item.width * cosA + item.length * sinA) / 2;
        const halfAabbHeight = (item.width * sinA + item.length * cosA) / 2;

        const centerX = item.x + item.width / 2;
        const centerY = item.y + item.length / 2;

        return (
            centerX - halfAabbWidth < 0 ||
            centerX + halfAabbWidth > newWidth ||
            centerY - halfAabbHeight < 0 ||
            centerY + halfAabbHeight > newLength
        );
    });

    if (furnitureOutside) {
        showToast("The new room is too small for existing furniture.");
        return;
    }

    roomWidthMeters = newWidth;
    roomLengthMeters = newLength;

    drawRoom();

    showToast("Room dimensions updated.");
});


/* =====================================
   CHANGE MEASUREMENT UNITS
===================================== */

unitSelect.addEventListener("change", () => {
    currentUnit = unitSelect.value;

    updateDimensionInputs();

    if (getSelectedFurniture()) {
        renderObjectProperties();
    }

    drawRoom();
});


/* =====================================
   SAVE AND LOAD PROJECT
===================================== */

function saveProject() {
    const project = {
        roomWidthMeters,
        roomLengthMeters,
        currentUnit,
        placedFurniture,
        savedAt: new Date().toISOString()
    };

    try {
        localStorage.setItem(
            "roomStudioProject",
            JSON.stringify(project)
        );

        showToast("Project saved in this browser.");
    } catch (error) {
        showToast("Could not save the project.");
        console.error(error);
    }
}

function loadProject() {
    try {
        const saved = localStorage.getItem("roomStudioProject");

        if (!saved) {
            return false;
        }

        const project = JSON.parse(saved);

        if (
            !Number.isFinite(project.roomWidthMeters) ||
            !Number.isFinite(project.roomLengthMeters) ||
            !Array.isArray(project.placedFurniture) ||
            !["ft", "m"].includes(project.currentUnit)
        ) {
            return false;
        }

        const validItems = project.placedFurniture.every((item) => {
            return (
                furnitureCatalog[item.type] &&
                [item.x, item.y, item.width, item.length].every(Number.isFinite)
            );
        });

        if (!validItems) {
            return false;
        }

        roomWidthMeters = project.roomWidthMeters;
        roomLengthMeters = project.roomLengthMeters;
        currentUnit = project.currentUnit;
        unitSelect.value = currentUnit;

        placedFurniture = project.placedFurniture;
        selectedFurnitureId = null;

        updateDimensionInputs();
        selectFurniture(null);
        drawRoom();

        return true;
    } catch (error) {
        console.error("Could not load saved project:", error);
        return false;
    }
}


/* =====================================
   NEW ROOM
===================================== */

function createNewRoom() {
    const confirmed = confirm(
        "Start a new room? Unsaved changes will be lost."
    );

    if (!confirmed) {
        return;
    }

    roomWidthMeters = feet(12);
    roomLengthMeters = feet(16);

    currentUnit = "ft";
    unitSelect.value = "ft";

    placedFurniture = [];

    selectFurniture(null);
    updateDimensionInputs();
    drawRoom();

    showToast("New room created.");
}


/* =====================================
   WELCOME SCREEN
===================================== */

startDesignBtn.addEventListener("click", () => {
    welcomeScreen.hidden = true;
    editorApp.hidden = false;

    const loaded = loadProject();

    if (!loaded) {
        drawRoom();
    }
});


/* =====================================
   CONNECT APPLICATION BUTTONS
===================================== */

document.querySelectorAll("[data-furniture]").forEach((button) => {
    button.addEventListener("click", () => {
        addFurniture(button.dataset.furniture);
    });
});

deleteFurnitureBtn.addEventListener("click", deleteFurniture);
rotateFurnitureBtn.addEventListener("click", rotateFurniture);

saveBtn.addEventListener("click", saveProject);
newRoomBtn.addEventListener("click", createNewRoom);

view2dBtn.addEventListener("click", show2DView);
view3dBtn.addEventListener("click", show3DView);

function sync3dControlsUI() {
    const viewer = window.RoomStudio3D;
    if (!viewer || !viewer.isLoaded()) return;

    const wallVis = viewer.getWallVisibility();
    ["front", "back", "left", "right"].forEach((name) => {
        const el = document.querySelector(
            `#view3dControlsBody input[data-wall="${name}"]`
        );
        if (el) el.checked = wallVis[name];
    });

    const cutawaySelect = document.getElementById("view3dCutaway");
    if (cutawaySelect) cutawaySelect.value = cutawayPresetFromVisibility(wallVis);

    const cameraSelect = document.getElementById("view3dCamera");
    if (cameraSelect) {
        cameraSelect.value = viewer.getCameraPreset() || "default";
    }
}

function cutawayPresetFromVisibility(w) {
    if (w.front && w.back && w.left && w.right) return "all";
    if (!w.front && w.back && w.left && w.right) return "front";
    if (!w.front && w.back && !w.left && w.right) return "frontLeft";
    if (!w.front && w.back && w.left && !w.right) return "frontRight";
    if (!w.front && !w.back && !w.left && !w.right) return "none";
    return "all";
}

function init3dControls() {
    const viewer = window.RoomStudio3D;

    document
        .querySelectorAll("#view3dControlsBody input[data-wall]")
        .forEach((el) => {
            el.addEventListener("change", () => {
                if (!viewer || !viewer.isLoaded()) return;
                viewer.setWallVisibility(el.dataset.wall, el.checked);
                sync3dControlsUI();
            });
        });

    const cutawaySelect = document.getElementById("view3dCutaway");
    if (cutawaySelect) {
        cutawaySelect.addEventListener("change", () => {
            if (!viewer || !viewer.isLoaded()) return;
            viewer.applyCutaway(cutawaySelect.value);
            sync3dControlsUI();
        });
    }

    const resetWallsBtn = document.getElementById("view3dResetWalls");
    if (resetWallsBtn) {
        resetWallsBtn.addEventListener("click", () => {
            if (!viewer || !viewer.isLoaded()) return;
            viewer.resetWalls();
            const cutawaySelect = document.getElementById("view3dCutaway");
            if (cutawaySelect) cutawaySelect.value = "all";
            sync3dControlsUI();
        });
    }

    const cameraSelect = document.getElementById("view3dCamera");
    if (cameraSelect) {
        cameraSelect.addEventListener("change", () => {
            if (!viewer || !viewer.isLoaded()) return;
            viewer.setCameraPreset(
                cameraSelect.value === "default" ? null : cameraSelect.value
            );
            sync3dControlsUI();
        });
    }

    const toggle = document.getElementById("view3dControlsToggle");
    const body = document.getElementById("view3dControlsBody");
    if (toggle && body) {
        toggle.addEventListener("click", () => {
            const collapsed = body.classList.toggle("collapsed");
            toggle.setAttribute("aria-expanded", String(!collapsed));
            toggle.textContent = collapsed ? "▽ 3D View" : "▼ 3D View";
        });
    }
}

window.addEventListener("resize", () => {
    const viewer = window.RoomStudio3D;
    if (is3DViewActive && viewer && viewer.isLoaded()) viewer.resize();
});

window.addEventListener("beforeunload", () => {
    stopThreeSync();
    const viewer = window.RoomStudio3D;
    if (viewer && viewer.isLoaded()) viewer.dispose();
});


/* =====================================
   INITIAL APPLICATION STATE
===================================== */

unitSelect.value = currentUnit;
updateDimensionInputs();
drawRoom();
selectFurniture(null);
init3dControls();

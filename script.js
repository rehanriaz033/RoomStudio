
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


/* =====================================
   FURNITURE DRAWING FUNCTIONS
===================================== */

// Draw a bed with mattress and pillows.
function drawBed(x, y, w, h, item) {
    ctx.fillStyle = item.color;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = "#526477";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    // Headboard
    ctx.fillStyle = "#657b91";
    ctx.fillRect(x, y, w, h * 0.12);

    // Pillows
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#9aaabd";
    ctx.lineWidth = 1;

    const pillowWidth = w * 0.35;
    const pillowHeight = h * 0.13;

    ctx.beginPath();
    ctx.roundRect(
        x + w * 0.1,
        y + h * 0.17,
        pillowWidth,
        pillowHeight,
        5
    );
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.roundRect(
        x + w * 0.55,
        y + h * 0.17,
        pillowWidth,
        pillowHeight,
        5
    );
    ctx.fill();
    ctx.stroke();

    // Blanket
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(x + w * 0.08, y + h * 0.38, w * 0.84, h * 0.53);

    ctx.strokeStyle = "rgba(70,90,110,0.25)";
    ctx.strokeRect(x + w * 0.08, y + h * 0.38, w * 0.84, h * 0.53);
}


// Draw a sofa with backrest and cushions.
function drawSofa(x, y, w, h, item) {
    ctx.fillStyle = "#657e72";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 7);
    ctx.fill();

    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(
        x + w * 0.08,
        y + h * 0.12,
        w * 0.84,
        h * 0.76,
        5
    );
    ctx.fill();

    // Backrest
    ctx.fillStyle = "#718f7c";
    ctx.fillRect(x + w * 0.06, y + h * 0.08, w * 0.88, h * 0.2);

    // Cushions
    ctx.fillStyle = "#dce9df";

    const cushionGap = w * 0.035;
    const cushionWidth = (w * 0.76 - cushionGap) / 2;

    ctx.beginPath();
    ctx.roundRect(
        x + w * 0.12,
        y + h * 0.34,
        cushionWidth,
        h * 0.43,
        4
    );
    ctx.fill();

    ctx.beginPath();
    ctx.roundRect(
        x + w * 0.12 + cushionWidth + cushionGap,
        y + h * 0.34,
        cushionWidth,
        h * 0.43,
        4
    );
    ctx.fill();

    ctx.strokeStyle = "#536b5b";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
}


// Draw a chair with seat and backrest.
function drawChair(x, y, w, h, item) {
    ctx.fillStyle = "#886f50";
    ctx.beginPath();
    ctx.roundRect(x + w * 0.15, y, w * 0.7, h * 0.25, 4);
    ctx.fill();

    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(
        x + w * 0.1,
        y + h * 0.23,
        w * 0.8,
        h * 0.65,
        5
    );
    ctx.fill();

    ctx.strokeStyle = "#765c3d";
    ctx.lineWidth = 2;
    ctx.strokeRect(
        x + w * 0.1,
        y + h * 0.23,
        w * 0.8,
        h * 0.65
    );
}


// Draw a table with rounded corners.
function drawTable(x, y, w, h, item) {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 7);
    ctx.fill();

    ctx.strokeStyle = "#795b3f";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = "rgba(90,60,35,0.25)";
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.moveTo(x + w * 0.15, y + h * 0.25);
    ctx.lineTo(x + w * 0.85, y + h * 0.25);
    ctx.stroke();
}


// Draw a wardrobe with two doors.
function drawWardrobe(x, y, w, h, item) {
    ctx.fillStyle = item.color;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = "#66547f";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w / 2, y + h);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";

    ctx.beginPath();
    ctx.arc(x + w * 0.43, y + h / 2, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x + w * 0.57, y + h / 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
}


// Draw a TV unit.
function drawTV(x, y, w, h, item) {
    ctx.fillStyle = item.color;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = "#596779";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = "#29394d";
    ctx.fillRect(
        x + w * 0.12,
        y + h * 0.2,
        w * 0.76,
        h * 0.6
    );

    ctx.fillStyle = "#80b6e8";
    ctx.fillRect(
        x + w * 0.2,
        y + h * 0.27,
        w * 0.6,
        h * 0.46
    );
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

function drawRoom() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Workspace background.
    ctx.fillStyle = "#f1f4f8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const padding = 90;

    const scale = Math.min(
        (canvas.width - padding * 2) / roomWidthMeters,
        (canvas.height - padding * 2) / roomLengthMeters
    );

    const roomPixelWidth = roomWidthMeters * scale;
    const roomPixelLength = roomLengthMeters * scale;

    const roomX = (canvas.width - roomPixelWidth) / 2;
    const roomY = (canvas.height - roomPixelLength) / 2;

    roomGeometry = {
        x: roomX,
        y: roomY,
        width: roomPixelWidth,
        height: roomPixelLength,
        scale: scale
    };

    // Floor.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(
        roomX,
        roomY,
        roomPixelWidth,
        roomPixelLength
    );

    // Grid: one meter per square.
    const gridSpacing = scale;

    ctx.strokeStyle = "#e5ebf2";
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

    // Furniture.
    drawFurniture();

    // Walls.
    ctx.strokeStyle = "#344256";
    ctx.lineWidth = 5;

    ctx.strokeRect(
        roomX,
        roomY,
        roomPixelWidth,
        roomPixelLength
    );

    // Dimension labels.
    const displayWidth = fromMeters(roomWidthMeters);
    const displayLength = fromMeters(roomLengthMeters);

    ctx.fillStyle = "#344256";
    ctx.font = "bold 15px Arial";
    ctx.textAlign = "center";

    ctx.fillText(
        `${formatNumber(displayWidth)} ${currentUnit}`,
        canvas.width / 2,
        roomY - 23
    );

    ctx.save();

    ctx.translate(roomX - 32, canvas.height / 2);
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
    const rotated = item.rotation % 180 !== 0;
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

    item.x = Math.min(
        item.x,
        roomWidthMeters - effectiveWidth
    );

    item.y = Math.min(
        item.y,
        roomLengthMeters - effectiveLength
    );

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

    item.x = Math.min(
        item.x,
        roomWidthMeters - effectiveWidth
    );

    item.y = Math.min(
        item.y,
        roomLengthMeters - effectiveLength
    );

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


/* =====================================
   INITIAL APPLICATION STATE
===================================== */

unitSelect.value = currentUnit;
updateDimensionInputs();
drawRoom();
selectFurniture(null);

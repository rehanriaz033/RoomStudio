
const canvas = document.getElementById("roomCanvas");
const ctx = canvas.getContext("2d");

const widthInput = document.getElementById("roomWidth");
const lengthInput = document.getElementById("roomLength");
const unitSelect = document.getElementById("unitSelect");

const roomInfo = document.getElementById("roomInfo");
const objectCount = document.getElementById("objectCount");
const createRoomBtn = document.getElementById("createRoomBtn");

// Conversion factors to meters
const UNIT_TO_METERS = {
    m: 1,
    ft: 0.3048
};

// Internal room dimensions are ALWAYS stored in meters
let roomWidthMeters = 3.6576;  // 12 ft
let roomLengthMeters = 4.8768;  // 16 ft

let currentUnit = "ft";

// Canvas resolution
canvas.width = 720;
canvas.height = 560;

// Convert meters to selected unit
function fromMeters(value, unit) {
    return value / UNIT_TO_METERS[unit];
}

// Convert selected unit to meters
function toMeters(value, unit) {
    return value * UNIT_TO_METERS[unit];
}

// Format numbers neatly
function formatNumber(value) {
    return Number(value.toFixed(2)).toString();
}

// Update input fields when unit changes
function updateDimensionInputs() {
    widthInput.value = formatNumber(
        fromMeters(roomWidthMeters, currentUnit)
    );

    lengthInput.value = formatNumber(
        fromMeters(roomLengthMeters, currentUnit)
    );
}

// Draw room
function drawRoom() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Background
    ctx.fillStyle = "#f1f4f8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const padding = 80;

    // Fit room inside canvas
    const scale = Math.min(
        (canvas.width - padding * 2) / roomWidthMeters,
        (canvas.height - padding * 2) / roomLengthMeters
    );

    const roomPixelWidth = roomWidthMeters * scale;
    const roomPixelLength = roomLengthMeters * scale;

    // Center room
    const roomX = (canvas.width - roomPixelWidth) / 2;
    const roomY = (canvas.height - roomPixelLength) / 2;

    // Floor
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(
        roomX,
        roomY,
        roomPixelWidth,
        roomPixelLength
    );

    // Grid: 1 meter spacing
    const gridSpacing = scale;

    ctx.strokeStyle = "#e4eaf1";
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

    // Walls
    ctx.strokeStyle = "#344256";
    ctx.lineWidth = 5;
    ctx.strokeRect(
        roomX,
        roomY,
        roomPixelWidth,
        roomPixelLength
    );

    // Dimension labels
    ctx.fillStyle = "#344256";
    ctx.font = "14px Arial";
    ctx.textAlign = "center";

    const displayWidth = fromMeters(roomWidthMeters, currentUnit);
    const displayLength = fromMeters(roomLengthMeters, currentUnit);

    ctx.fillText(
        `${formatNumber(displayWidth)} ${currentUnit}`,
        canvas.width / 2,
        roomY - 20
    );

    ctx.save();
    ctx.translate(roomX - 28, canvas.height / 2);
    ctx.rotate(-Math.PI / 2);

    ctx.fillText(
        `${formatNumber(displayLength)} ${currentUnit}`,
        0,
        0
    );

    ctx.restore();

    // Room area
    const areaMeters = roomWidthMeters * roomLengthMeters;

    const area = currentUnit === "ft"
        ? areaMeters / (0.3048 * 0.3048)
        : areaMeters;

    roomInfo.textContent =
        `Room: ${formatNumber(displayWidth)} × ${formatNumber(displayLength)} ${currentUnit} | Area: ${formatNumber(area)} ${currentUnit}²`;

    objectCount.textContent = "Objects: 0";
}

// Apply new dimensions
createRoomBtn.addEventListener("click", () => {
    const width = Number(widthInput.value);
    const length = Number(lengthInput.value);

    if (
        !Number.isFinite(width) ||
        !Number.isFinite(length) ||
        width <= 0 ||
        length <= 0
    ) {
        alert("Please enter valid dimensions greater than zero.");
        return;
    }

    roomWidthMeters = toMeters(width, currentUnit);
    roomLengthMeters = toMeters(length, currentUnit);

    drawRoom();
});

// Switch measurement unit
unitSelect.addEventListener("change", () => {
    currentUnit = unitSelect.value;

    updateDimensionInputs();
    drawRoom();
});

// Initial render
unitSelect.value = currentUnit;
updateDimensionInputs();
drawRoom();

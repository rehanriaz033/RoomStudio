
const canvas = document.getElementById("roomCanvas");
const ctx = canvas.getContext("2d");

const widthInput = document.getElementById("roomWidth");
const lengthInput = document.getElementById("roomLength");
const unitSelect = document.getElementById("unitSelect");

const roomInfo = document.getElementById("roomInfo");
const objectCount = document.getElementById("objectCount");
const createRoomBtn = document.getElementById("createRoomBtn");

let roomWidth = 12;
let roomLength = 16;
let unit = "ft";

canvas.width = 720;
canvas.height = 560;

function drawRoom() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Workspace background
    ctx.fillStyle = "#f1f4f8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const padding = 70;

    // Find the scale that allows the room to fit
    const scale = Math.min(
        (canvas.width - padding * 2) / roomWidth,
        (canvas.height - padding * 2) / roomLength
    );

    const roomPixelWidth = roomWidth * scale;
    const roomPixelLength = roomLength * scale;

    // Center the room
    const roomX = (canvas.width - roomPixelWidth) / 2;
    const roomY = (canvas.height - roomPixelLength) / 2;

    // Draw room floor
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(
        roomX,
        roomY,
        roomPixelWidth,
        roomPixelLength
    );

    // Draw grid
    ctx.strokeStyle = "#e8edf3";
    ctx.lineWidth = 1;

    const gridSize = scale;

    for (let x = roomX; x <= roomX + roomPixelWidth; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, roomY);
        ctx.lineTo(x, roomY + roomPixelLength);
        ctx.stroke();
    }

    for (let y = roomY; y <= roomY + roomPixelLength; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(roomX, y);
        ctx.lineTo(roomX + roomPixelWidth, y);
        ctx.stroke();
    }

    // Draw room walls
    ctx.strokeStyle = "#344256";
    ctx.lineWidth = 5;
    ctx.strokeRect(
        roomX,
        roomY,
        roomPixelWidth,
        roomPixelLength
    );

    // Room dimensions
    ctx.fillStyle = "#344256";
    ctx.font = "14px Arial";
    ctx.textAlign = "center";

    ctx.fillText(
        `${roomWidth} ${unit}`,
        canvas.width / 2,
        roomY - 20
    );

    ctx.save();
    ctx.translate(roomX - 25, canvas.height / 2);
    ctx.rotate(-Math.PI / 2);

    ctx.fillText(
        `${roomLength} ${unit}`,
        0,
        0
    );

    ctx.restore();

    // Update room information
    const area = roomWidth * roomLength;

    roomInfo.textContent =
        `Room: ${roomWidth} × ${roomLength} ${unit} | Area: ${area.toFixed(2)} ${unit}²`;

    objectCount.textContent = "Objects: 0";
}

// Apply new room dimensions
createRoomBtn.addEventListener("click", () => {
    const newWidth = Number(widthInput.value);
    const newLength = Number(lengthInput.value);

    if (
        !Number.isFinite(newWidth) ||
        !Number.isFinite(newLength) ||
        newWidth <= 0 ||
        newLength <= 0
    ) {
        alert("Please enter valid room dimensions.");
        return;
    }

    roomWidth = newWidth;
    roomLength = newLength;
    unit = unitSelect.value;

    drawRoom();
});

// Draw the initial room
drawRoom();

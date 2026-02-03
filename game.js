const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// ===================
// ASSETS
// ===================
const images = {};
function loadImage(name, src) {
    const img = new Image();
    img.src = src;
    images[name] = img;
}
loadImage("background", "assets/background-forest.png");
loadImage("pipe", "assets/pipe.png");
loadImage("player", "assets/ladybug.png");
loadImage("you", "assets/partner.png");
loadImage("heart", "assets/heart.png");
loadImage("kiss", "assets/kiss.png");
loadImage("gift", "assets/gift.png");

const sounds = {};
let audioUnlocked = false;

// Background music
const bgm = new Audio("assets/sounds/lujon.mp3");
bgm.loop = true;
bgm.volume = 0.25;
bgm.preload = "auto";

function loadSound(name, src, volume = 0.5) {
    const a = new Audio(src);
    a.volume = volume;
    a.preload = "auto";
    sounds[name] = a;
}
loadSound("flap", "assets/sounds/flap.mp3", 0.1);
loadSound("kiss", "assets/sounds/kiss.mp3", 0.6);
loadSound("click", "assets/sounds/click.mp3", 0.5);

// ===================
// CONFIG
// ===================
const TOTAL_PIPES_TO_WIN = 10;
const pipeWidth = 140;
const pipeGap = 220;
const pipeSpeed = 5;
const pipeSpawnMs = 2000;
const KISS_MESSAGE_DELAY = 90; // frames (~1.5s at 60fps)

// ===================
// STATE
// ===================
let gameState = "playing"; // playing | ending | kiss | gameover
let hasStarted = false;
let pipesPassed = 0;
let pipes = [];
let hearts = [];
let pipeSpawner = null;
let playerWiggleT = 0;
let youWiggleT = 0;
let bgX = 0;
let replayBtn = null;
let kissTimer = 0;
const GIFT_LINK = "https://blondestore.com.au/products/brisbane-ring-making-classes";
let giftBtn = null; // will store button rect for hit-testing

// ===================
// PLAYER & YOU
// ===================
const player = {
    x: 0,
    y: 0,
    radius: 18,
    spriteSize: 90,
    velocity: 0,
    gravity: 0.55,
    jumpStrength: -11,
    tilt: 0,
};

const you = {
    x: () => canvas.width - 120,
    y: () => canvas.height * 0.75,
    spriteSize: 120,
};

// ===================
// CANVAS
// ===================
function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    player.x = canvas.width * 0.25;
    if (!hasStarted) player.y = canvas.height / 2;
}
window.addEventListener("resize", resize);
resize();

function responsiveFont(basePx) {
    const scale = canvas.height / 800;
    return Math.max(16, Math.floor(basePx * scale));
}

// ===================
// PIPES
// ===================
function createPipe() {
    const gapY = Math.random() * (canvas.height - pipeGap - 240) + 120;
    pipes.push({
        x: canvas.width,
        topHeight: gapY,
        bottomY: gapY + pipeGap,
        passed: false,
    });
}

function startPipeSpawner() {
    stopPipeSpawner();
    pipeSpawner = setInterval(() => {
        if (gameState === "playing" && hasStarted) createPipe();
    }, pipeSpawnMs);
}

function stopPipeSpawner() {
    if (pipeSpawner) {
        clearInterval(pipeSpawner);
        pipeSpawner = null;
    }
}

// ===================
// INPUT
// ===================
function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;

    // Start background music (allowed after user gesture)
    bgm.volume = 0;
    bgm.play().catch(() => {});
    let v = 0;
    const fade = setInterval(() => {
        v += 0.02;
        bgm.volume = Math.min(0.25, v);
        if (v >= 0.25) clearInterval(fade);
    }, 50);

    // Prime SFX
    Object.values(sounds).forEach((s) => {
        s.play().then(() => s.pause()).catch(() => {});
        s.currentTime = 0;
    });
}

function stopSound(sound) {
    if (!sound) return;
    sound.pause();
    sound.currentTime = 0;
}

function jump() {
    if (gameState === "playing") {
        if (!hasStarted) {
            hasStarted = true;
            player.velocity = player.jumpStrength;
            sounds.flap.currentTime = 0;
            sounds.flap.play();
            startPipeSpawner();
            return;
        }
        player.velocity = player.jumpStrength;
        sounds.flap.currentTime = 0;
        sounds.flap.play();
    }
}

function handlePointer(clientX, clientY) {
    unlockAudio();
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    // Replay button tap/click
    if (replayBtn && (gameState === "kiss" || gameState === "gameover")) {
        if (
            x >= replayBtn.x &&
            x <= replayBtn.x + replayBtn.w &&
            y >= replayBtn.y &&
            y <= replayBtn.y + replayBtn.h
        ) {
            if (sounds?.click) {
                sounds.click.currentTime = 0;
                sounds.click.play().catch(() => {});
            }
            resetGame();
            return;
        }
    }
    // Gift click (only during kiss)
    if (giftBtn && gameState === "kiss") {
        if (
            x >= giftBtn.x &&
            x <= giftBtn.x + giftBtn.w &&
            y >= giftBtn.y &&
            y <= giftBtn.y + giftBtn.h
        ) {
            // optional: play click sound
            if (sounds?.click) {
                sounds.click.currentTime = 0;
                sounds.click.play().catch(() => {});
            }
            // redirect
            window.location.href = GIFT_LINK;
            return;
        }
    }

    // Otherwise treat as jump
    jump();
}

window.addEventListener("mousedown", (e) => handlePointer(e.clientX, e.clientY));
window.addEventListener(
    "touchstart",
    (e) => {
        e.preventDefault();
        const t = e.changedTouches[0];
        handlePointer(t.clientX, t.clientY);
    },
    { passive: false }
);

// ===================
// UPDATE (PLAYING)
// ===================
function update() {
    if (gameState !== "playing") return;

    // Pre-start: gentle bob
    if (!hasStarted) {
        const bob = Math.sin(Date.now() / 250) * 0.6;
        player.y = canvas.height / 2 + bob;
        player.velocity = 0;
        player.tilt = 0;
        return;
    }

    // Physics
    player.velocity += player.gravity;
    player.y += player.velocity;

    // Tilt polish (clamp)
    const targetTilt = Math.max(-0.6, Math.min(0.9, player.velocity / 12));
    player.tilt += (targetTilt - player.tilt) * 0.2;

    // Move pipes + passed count
    for (let i = pipes.length - 1; i >= 0; i--) {
        const pipe = pipes[i];
        pipe.x -= pipeSpeed;

        if (!pipe.passed && pipe.x + pipeWidth < player.x) {
            pipe.passed = true;
            pipesPassed++;
        }
        if (pipe.x + pipeWidth < 0) pipes.splice(i, 1);
    }

    // Collisions
    for (const pipe of pipes) {
        const withinX =
            player.x + player.radius > pipe.x &&
            player.x - player.radius < pipe.x + pipeWidth;
        const hitsTop = player.y - player.radius < pipe.topHeight;
        const hitsBottom = player.y + player.radius > pipe.bottomY;
        if (withinX && (hitsTop || hitsBottom)) {
            endGame();
            return;
        }
    }

    // Bounds death
    if (player.y + player.radius > canvas.height) endGame();
    if (player.y - player.radius < 0) endGame();

    // Win condition
    if (pipesPassed >= TOTAL_PIPES_TO_WIN) winGame();
}

// ===================
// ENDING + KISS
// ===================
function updateEnding() {
    // glide player toward partner (no pipes)
    const targetX = you.x() - 45;
    const targetY = you.y();

    player.x += 2.2;
    player.y += (targetY - player.y) * 0.06;
    player.tilt += (0 - player.tilt) * 0.2;

    if (player.x >= targetX) {
        gameState = "kiss";
        kissTimer = 0;
        playerWiggleT = 0;
        sounds.kiss.currentTime = 0;
        sounds.kiss.play();
    }
}

function updateKiss() {
    kissTimer++;
    if (kissTimer % 6 === 0) spawnHeart();
    updateHearts();
}

// ===================
// HEARTS
// ===================
function spawnHeart() {
    hearts.push({
        x: you.x() - 20 + (Math.random() * 30 - 15),
        y: you.y() - 20 + (Math.random() * 30 - 15),
        alpha: 1,
        size: 18 + Math.random() * 10,
        vx: (Math.random() * 0.6 - 0.3),
        vy: -(0.8 + Math.random() * 1.2),
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() * 0.06 - 0.03),
    });
}

function updateHearts() {
    for (let i = hearts.length - 1; i >= 0; i--) {
        const h = hearts[i];
        h.x += h.vx;
        h.y += h.vy;
        h.rot += h.vr;
        h.alpha -= 0.012;
        if (h.alpha <= 0) hearts.splice(i, 1);
    }
}

// ===================
// DRAW HELPERS
// ===================
function drawBackground() {
    bgX -= (hasStarted ? 0.4 : 0.2);
    if (bgX <= -canvas.width) bgX = 0;

    const bg = images.background;
    if (bg && bg.complete) {
        ctx.drawImage(bg, bgX, 0, canvas.width, canvas.height);
        ctx.drawImage(bg, bgX + canvas.width, 0, canvas.width, canvas.height);
    } else {
        ctx.fillStyle = "#dff6ff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
}

function drawTopPipe(x, width, height, radius) {
    const r = Math.min(radius, width / 2, height);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + width, 0);
    ctx.lineTo(x + width, height - r);
    ctx.quadraticCurveTo(x + width, height, x + width - r, height);
    ctx.lineTo(x + r, height);
    ctx.quadraticCurveTo(x, height, x, height - r);
    ctx.lineTo(x, 0);
    ctx.closePath();
    ctx.fill();
}

function drawBottomPipe(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height);
    ctx.beginPath();
    ctx.moveTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height);
    ctx.lineTo(x, y + height);
    ctx.lineTo(x, y + r);
    ctx.closePath();
    ctx.fill();
}

function drawPipes() {
    const baseColor = "#ff8fb8";
    const highlightColor = "rgba(255, 255, 255, 0.35)";
    const radius = 26;
    const inset = 10;
    const highlightThickness = 18;

    for (const pipe of pipes) {
        ctx.fillStyle = baseColor;
        drawTopPipe(pipe.x, pipeWidth, pipe.topHeight, radius);
        drawBottomPipe(pipe.x, pipe.bottomY, pipeWidth, canvas.height - pipe.bottomY, radius);

        ctx.fillStyle = highlightColor;
        const topH = pipe.topHeight;
        if (topH > inset + 8) {
            const bandH = Math.min(highlightThickness, topH - inset);
            const bandY = topH - inset - bandH;
            ctx.save();
            ctx.beginPath();
            ctx.rect(pipe.x + inset, bandY, pipeWidth - inset * 2, bandH);
            ctx.clip();
            drawTopPipe(pipe.x + inset, pipeWidth - inset * 2, topH - inset, Math.max(8, radius - 10));
            ctx.restore();
        }
        const bottomY = pipe.bottomY;
        const bottomH = canvas.height - bottomY;
        if (bottomH > inset + 8) {
            const bandH = Math.min(highlightThickness, bottomH - inset);
            const bandY = bottomY + inset;
            ctx.save();
            ctx.beginPath();
            ctx.rect(pipe.x + inset, bandY, pipeWidth - inset * 2, bandH);
            ctx.clip();
            drawBottomPipe(pipe.x + inset, bottomY + inset, pipeWidth - inset * 2, bottomH - inset, Math.max(8, radius - 10));
            ctx.restore();
        }
    }
}

function drawRoundedRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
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
    ctx.fill();
}

function drawPlayer() {
    const img = images.player;
    const size = player.spriteSize;
    let rot = player.tilt;
    if (gameState === "kiss") {
        rot += Math.sin(playerWiggleT) * 0.18;
    }
    const bounce = (gameState === "kiss") ? Math.sin(playerWiggleT * 2) * 3 : 0;

    ctx.save();
    ctx.translate(player.x, player.y + bounce);
    ctx.rotate(rot);

    if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, -size / 2, -size / 2, size, size);
    } else {
        ctx.fillStyle = "#ff7eb6";
        ctx.beginPath();
        ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function drawYou() {
    const img = images.you;
    const size = Number(you.spriteSize) || 130;
    const wiggleOn = (gameState === "ending" || gameState === "kiss");
    const t = wiggleOn ? youWiggleT : 0;
    const rot = wiggleOn ? Math.sin(t) * 0.12 : 0;
    const squash = wiggleOn ? 1 + Math.sin(t * 2) * 0.04 : 1;
    const width = size * squash;
    const height = size / squash;

    if (!isFinite(width) || !isFinite(height)) {
        ctx.fillStyle = "#ff4f9a";
        ctx.beginPath();
        ctx.arc(you.x(), you.y(), 24, 0, Math.PI * 2);
        ctx.fill();
        return;
    }

    ctx.save();
    ctx.translate(you.x(), you.y());
    ctx.rotate(rot);

    if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, -width / 2, -height / 2, width, height);
    } else {
        ctx.fillStyle = "#ff4f9a";
        ctx.beginPath();
        ctx.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function drawOutlinedText(text, x, y, options = {}) {
    const {
        fill = "#ff4f9a",
        stroke = "#000",
        lineWidth = 6,
        font = "bold 28px sans-serif",
        align = "center"
    } = options;

    ctx.font = font;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
}

function drawHearts() {
    const img = images.heart;
    if (!img || !img.complete) {
        for (const h of hearts) {
            ctx.globalAlpha = h.alpha;
            ctx.fillStyle = "#ff69b4";
            ctx.beginPath();
            ctx.arc(h.x, h.y, h.size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        return;
    }
    for (const h of hearts) {
        ctx.save();
        ctx.globalAlpha = h.alpha;
        ctx.translate(h.x, h.y);
        ctx.rotate(h.rot);
        ctx.drawImage(img, -h.size, -h.size, h.size * 2, h.size * 2);
        ctx.restore();
    }
    ctx.globalAlpha = 1;
}

function drawKissPop() {
    const img = images.kiss;
    if (!img || !img.complete) return;
    const t = Math.min(kissTimer / 40, 1);
    const scale = 0.6 + 0.6 * (1 - Math.pow(1 - t, 3));
    const alpha = t < 0.85 ? 1 : (1 - (t - 0.85) / 0.15);
    const size = 140 * scale;
    const x = (player.x + you.x()) / 2;
    const y = you.y() - 70;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
    ctx.restore();
    ctx.globalAlpha = 1;
}

function drawCountdown() {
    const remaining = Math.max(TOTAL_PIPES_TO_WIN - pipesPassed, 0);
    drawOutlinedText(
        `Until us: ${remaining}`,
        canvas.width / 2,
        54,
        { font: "bold 28px sans-serif" }
    );
}

function drawTapToStart() {
    drawOutlinedText(
        "Tap to start 💕",
        canvas.width / 2,
        canvas.height * 0.45,
        { font: "bold 30px sans-serif" }
    );
}

function drawReplayButton() {
    const w = 180;
    const h = 54;
    const x = canvas.width / 2 - w / 2;
    const y = canvas.height * 0.62;
    const r = 16;

    replayBtn = { x, y, w, h };

    ctx.fillStyle = "#ff7eb6";
    drawRoundedButtonRect(x, y, w, h, r);

    ctx.strokeStyle = "#000";
    ctx.lineWidth = 4;
    ctx.stroke();

    drawOutlinedText(
        "Replay! 💕",
        canvas.width / 2,
        y + h / 2 + 1,
        {
            font: "bold 22px sans-serif",
            fill: "#fff",
            stroke: "#000",
            lineWidth: 4
        }
    );
}

function drawRoundedButtonRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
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
    ctx.fill();
}

function drawEndMessage() {
    ctx.globalAlpha = Math.min(1, kissTimer / 30);
    if (kissTimer > KISS_MESSAGE_DELAY) {
        const titleFont = responsiveFont(24);
        const subtitleFont = responsiveFont(20);
        const titleY = Math.min(canvas.height * 0.24, canvas.height - titleFont * 3);
        const subtitleY = titleY + titleFont + responsiveFont(8);

        drawOutlinedText(
            "Every path leads to us. 💖",
            canvas.width / 2,
            titleY,
            {
                font: `bold ${titleFont}px sans-serif`,
                fill: "#ff4f9a",
                stroke: "#000",
                lineWidth: Math.max(4, Math.floor(titleFont / 5))
            }
        );
        drawOutlinedText(
            "Happy Valentine’s, my Chloebug.",
            canvas.width / 2,
            subtitleY,
            {
                font: `bold ${subtitleFont}px sans-serif`,
                fill: "#ff4f9a",
                stroke: "#000",
                lineWidth: Math.max(3, Math.floor(subtitleFont / 5))
            }
        );
        const giftY = Math.min(canvas.height * 0.36, canvas.height - 240);
        drawGiftButton(canvas.width / 2, giftY);
        drawReplayButton();
        ctx.globalAlpha = 1;
    }
}

function drawGiftButton(xCenter, yTop) {
    const img = images.gift;

    // Use smaller screen dimension so desktop wide screens don't blow it up
    const base = Math.min(canvas.width, canvas.height);

    // Phone-first sizing:
    // - allow it to be big on small screens
    // - cap it smaller on large screens
    const w = clamp(base * 0.38, 120, canvas.width < 700 ? 260 : 180);
    const h = w * 0.75;

    const x = xCenter - w / 2;
    const y = yTop;

    giftBtn = { x, y, w, h };

    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    drawRoundedRectPath(x, y, w, h, 18);
    ctx.fill();

    if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, x, y, w, h);
    }

    ctx.lineWidth = 4;
    ctx.strokeStyle = "#000";
    ctx.stroke();

    drawOutlinedText("Open", xCenter, y + h - h * 0.12, {
        font: `bold ${Math.max(16, Math.floor(canvas.height / 32))}px sans-serif`,
        fill: "#fff",
        stroke: "#000",
        lineWidth: 5,
        align: "center",
    });

    ctx.restore();
}

function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

function drawRoundedRectPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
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

// ===================
// GAME STATE CHANGES
// ===================
function endGame() {
    gameState = "gameover";
    stopPipeSpawner();
    replayBtn = null;
}

function winGame() {
    gameState = "ending";
    stopPipeSpawner();
    replayBtn = null;
    pipes = [];
}

function resetGame() {
    gameState = "playing";
    hasStarted = false;
    playerWiggleT = 0;
    pipes = [];
    hearts = [];
    pipesPassed = 0;
    kissTimer = 0;
    bgX = 0;
    replayBtn = null;
    player.velocity = 0;
    player.tilt = 0;
    player.x = canvas.width * 0.25;
    player.y = canvas.height / 2;
    stopPipeSpawner();
}

// ===================
// LOOP
// ===================
function loop() {
    drawBackground();
    if (gameState !== "kiss") giftBtn = null;
    if (gameState === "ending" || gameState === "kiss") {
        youWiggleT += 0.12;
    } else {
        youWiggleT = 0;
    }

    if (gameState === "playing") {
        update();
        if (hasStarted) drawPipes();
        drawPlayer();
        if (!hasStarted) {
            drawTapToStart();
        } else {
            drawCountdown();
        }
    }

    if (gameState === "ending") {
        updateEnding();
        drawYou();
        drawPlayer();
    }

    if (gameState === "kiss") {
        updateKiss();
        playerWiggleT += 0.18;
        drawYou();
        drawPlayer();
        drawKissPop();
        drawHearts();
        drawEndMessage();
    }

    if (gameState === "gameover") {
        drawPipes();
        drawPlayer();
        drawOutlinedText(
            "You fell asleep 💤",
            canvas.width / 2,
            canvas.height / 2,
            { font: "bold 32px sans-serif" }
        );
        drawReplayButton();
    }

    requestAnimationFrame(loop);
}

loop();

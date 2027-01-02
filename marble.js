


(() => {
    "use strict";

    // =========================================
    // FAMES MARBLE RACE
    // Fixed tilted platforms / Bouncy flag marbles
    // =========================================

    const tg = window.Telegram?.WebApp;

    if (tg) {
        tg.ready();
        tg.expand();

        try {
            tg.setHeaderColor("#080A09");
            tg.setBackgroundColor("#080A09");
        } catch (e) {}
    }

    const $ = id => document.getElementById(id);

    const menuScreen = $("menuScreen");
    const raceScreen = $("raceScreen");
    const resultScreen = $("resultScreen");

    const canvas = $("raceCanvas");
    const ctx = canvas.getContext("2d");

    const countries = [
        ["🇷🇺", "Россия"],
        ["🇺🇸", "США"],
        ["🇧🇷", "Бразилия"],
        ["🇯🇵", "Япония"],
        ["🇩🇪", "Германия"],
        ["🇫🇷", "Франция"],
        ["🇬🇧", "Великобритания"],
        ["🇮🇹", "Италия"],
        ["🇪🇸", "Испания"],
        ["🇨🇦", "Канада"],
        ["🇦🇺", "Австралия"],
        ["🇰🇷", "Южная Корея"],
        ["🇲🇽", "Мексика"],
        ["🇹🇷", "Турция"],
        ["🇳🇱", "Нидерланды"],
        ["🇵🇱", "Польша"],
        ["🇦🇷", "Аргентина"],
        ["🇮🇳", "Индия"],
        ["🇸🇪", "Швеция"],
        ["🇺🇦", "Украина"]
    ];

    let engine = null;
    let balls = [];
    let platforms = [];
    let animationId = null;

    let raceRunning = false;
    let raceFinished = false;
    let winner = null;

    let lastFrame = 0;
    let raceStartTime = 0;

    let width = 0;
    let height = 0;
    let dpr = 1;

    let cameraY = 0;
    let cameraTargetY = 0;

    const TRACK_LENGTH = 12000;
    const TRACK_LEFT = 17;
    const TRACK_RIGHT = 17;

    const BALL_RADIUS = 13;

    const PLATFORM_SPACING = 310;
    const PLATFORM_THICKNESS = 15;
    const GAP_WIDTH = 70;

    // Fixed platform inclination.
    const PLATFORM_ANGLE = 20 * Math.PI / 180;

    // Bouncy marble physics.
    const GRAVITY = 1.15;
    const MAX_FALL_SPEED = 8.5;
    const MAX_SIDE_SPEED = 6.0;

    const BALL_RESTITUTION = 0.91;
    const BALL_AIR_FRICTION = 0.0018;

    // =========================================
    // LOAD MATTER.JS
    // =========================================

    function loadPhysics() {
        return new Promise((resolve, reject) => {
            if (window.Matter) {
                resolve();
                return;
            }

            const script = document.createElement("script");

            script.src =
                "https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.20.0/matter.min.js";

            script.onload = resolve;
            script.onerror = reject;

            document.head.appendChild(script);
        });
    }

    // =========================================
    // SCREENS
    // =========================================

    function showScreen(screen) {
        menuScreen.classList.add("hidden");
        raceScreen.classList.add("hidden");
        resultScreen.classList.add("hidden");

        screen.classList.remove("hidden");
    }

    function updateStatus(text) {
        $("raceStatus").textContent = text;
    }

    function updateRemaining() {
        const remaining = balls.filter(
            ball => !ball.finished && !ball.eliminated
        ).length;

        $("remainingCount").textContent =
            `${remaining} / 20`;
    }

    // =========================================
    // LEVEL SELECTION
    // =========================================

    document.querySelectorAll(".level").forEach(button => {
        button.addEventListener("click", () => {
            if (button.disabled) return;

            document.querySelectorAll(".level").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");
        });
    });

    // =========================================
    // CANVAS
    // =========================================

    function resizeCanvas() {
        const rect = canvas.getBoundingClientRect();

        width = rect.width;
        height = rect.height;

        dpr = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    window.addEventListener("resize", () => {
        if (raceRunning) resizeCanvas();
    });

    // =========================================
    // PLATFORM POSITIONS
    // =========================================

    // Holes are fixed and alternate between different
    // positions across the track.

    function getGapPosition(index) {
        const positions = [
            0.50,
            0.82,
            0.19,
            0.64,
            0.36,
            0.91,
            0.27,
            0.72,
            0.45,
            0.13,
            0.56,
            0.85,
            0.32,
            0.68,
            0.23,
            0.77
        ];

        const ratio = positions[index % positions.length];

        const minX = TRACK_LEFT + GAP_WIDTH / 2 + 5;
        const maxX = width - TRACK_RIGHT - GAP_WIDTH / 2 - 5;

        return minX + (maxX - minX) * ratio;
    }

    function getPlatformAngle(index) {
        // Alternating direction creates a zigzag track.
        return index % 2 === 0
            ? PLATFORM_ANGLE
            : -PLATFORM_ANGLE;
    }

    function platformYAt(platform, x) {
        return platform.y +
            Math.tan(platform.angle) * (x - width / 2);
    }

    // =========================================
    // CREATE FIXED PLATFORM
    // =========================================

    function createPlatformSide(platform, side) {
        const { Bodies } = Matter;

        const leftEdge = TRACK_LEFT;
        const rightEdge = width - TRACK_RIGHT;

        const gapLeft = platform.gapX - GAP_WIDTH / 2;
        const gapRight = platform.gapX + GAP_WIDTH / 2;

        const startX = side === "left"
            ? leftEdge
            : gapRight;

        const endX = side === "left"
            ? gapLeft
            : rightEdge;

        const horizontalWidth = endX - startX;

        if (horizontalWidth < 10) return null;

        // Rectangle length is adjusted for its 20-degree angle.
        const actualLength =
            horizontalWidth / Math.cos(platform.angle);

        const centerX = (startX + endX) / 2;
        const centerY = platformYAt(platform, centerX);

        const body = Bodies.rectangle(
            centerX,
            centerY,
            actualLength,
            PLATFORM_THICKNESS,
            {
                isStatic: true,
                label: "fixedPlatform",
                restitution: 0.88,
                friction: 0.018,
                frictionStatic: 0.025
            }
        );

        Matter.Body.setAngle(body, platform.angle);

        return body;
    }

    function createPlatform(platform) {
        platform.leftBody =
            createPlatformSide(platform, "left");

        platform.rightBody =
            createPlatformSide(platform, "right");

        const bodies = [];

        if (platform.leftBody) {
            bodies.push(platform.leftBody);
        }

        if (platform.rightBody) {
            bodies.push(platform.rightBody);
        }

        Matter.Composite.add(engine.world, bodies);
    }

    // =========================================
    // CREATE ENGINE
    // =========================================

    function createEngine() {
        const {
            Engine,
            Bodies,
            Composite
        } = Matter;

        engine = Engine.create();

        engine.gravity.x = 0;
        engine.gravity.y = GRAVITY;
        engine.gravity.scale = 0.001;

        engine.positionIterations = 12;
        engine.velocityIterations = 10;
        engine.enableSleeping = false;

        balls = [];
        platforms = [];

        cameraY = 0;
        cameraTargetY = 0;

        const centerX = width / 2;

        // Side walls.
        const wallThickness = 18;

        const leftWall = Bodies.rectangle(
            TRACK_LEFT,
            TRACK_LENGTH / 2,
            wallThickness,
            TRACK_LENGTH + 500,
            {
                isStatic: true,
                label: "wall",
                restitution: 0.65
            }
        );

        const rightWall = Bodies.rectangle(
            width - TRACK_RIGHT,
            TRACK_LENGTH / 2,
            wallThickness,
            TRACK_LENGTH + 500,
            {
                isStatic: true,
                label: "wall",
                restitution: 0.65
            }
        );

        Composite.add(engine.world, [
            leftWall,
            rightWall
        ]);

        // =====================================
        // FIXED TILTED PLATFORMS
        // =====================================

        const platformCount = Math.floor(
            (TRACK_LENGTH - 500) / PLATFORM_SPACING
        );

        for (let i = 0; i < platformCount; i++) {
            const platform = {
                y: 270 + i * PLATFORM_SPACING,
                gapX: getGapPosition(i),
                angle: getPlatformAngle(i),
                leftBody: null,
                rightBody: null
            };

            createPlatform(platform);
            platforms.push(platform);
        }

        // =====================================
        // 20 COUNTRY MARBLES
        // =====================================

        const columns = 5;
        const availableWidth = width - 70;
        const spacingX = availableWidth / columns;

        countries.forEach((country, index) => {
            const column = index % columns;
            const row = Math.floor(index / columns);

            const x = 35 + spacingX * (column + 0.5);
            const y = 48 + row * 29;

            const body = Bodies.circle(
                x,
                y,
                BALL_RADIUS,
                {
                    label: "marble",

                    // Strong bounce on platform contact.
                    restitution: BALL_RESTITUTION,

                    friction: 0.006,
                    frictionStatic: 0.01,
                    frictionAir: BALL_AIR_FRICTION,

                    density: 0.0022,
                    slop: 0.015
                }
            );

            balls.push({
                body,
                flag: country[0],
                name: country[1],

                finished: false,
                eliminated: false,
                finishTime: null,

                trail: [],

                drift: Math.random() * Math.PI * 2,
                wobble: Math.random() * Math.PI * 2
            });

            Composite.add(engine.world, body);
        });
    }

    // =========================================
    // BALL MOVEMENT
    // =========================================

    function updateBallMovement(timestamp) {
        const { Body } = Matter;

        const time = (timestamp - raceStartTime) / 1000;

        balls.forEach(ball => {
            if (ball.finished || ball.eliminated) return;

            const body = ball.body;

            // Gentle air movement.
            const breeze =
                Math.sin(time * 1.25 + ball.drift) * 0.000018;

            const wobble =
                Math.sin(time * 2.0 + ball.wobble) * 0.000009;

            Body.applyForce(
                body,
                body.position,
                {
                    x: breeze + wobble,
                    y: 0
                }
            );

            const vx = Math.max(
                -MAX_SIDE_SPEED,
                Math.min(MAX_SIDE_SPEED, body.velocity.x)
            );

            const vy = Math.max(
                -MAX_FALL_SPEED,
                Math.min(MAX_FALL_SPEED, body.velocity.y)
            );

            if (
                vx !== body.velocity.x ||
                vy !== body.velocity.y
            ) {
                Body.setVelocity(body, {
                    x: vx,
                    y: vy
                });
            }
        });
    }

    // =========================================
    // LEADER AND CAMERA
    // =========================================

    function getLeader() {
        let leader = null;

        balls.forEach(ball => {
            if (ball.eliminated || ball.finished) return;

            if (
                !leader ||
                ball.body.position.y > leader.body.position.y
            ) {
                leader = ball;
            }
        });

        return leader;
    }

    function updateCamera() {
        const leader = getLeader();

        if (!leader) return;

        cameraTargetY = Math.max(
            0,
            leader.body.position.y - height * 0.34
        );

        cameraY += (cameraTargetY - cameraY) * 0.075;
    }

    // =========================================
    // BALL STATUS
    // =========================================

    function checkBalls() {
        balls.forEach(ball => {
            if (ball.finished || ball.eliminated) return;

            const x = ball.body.position.x;
            const y = ball.body.position.y;

            // Only leaving the track sideways eliminates a marble.
            // Being outside the camera view does not.
            if (
                x < -55 ||
                x > width + 55
            ) {
                ball.eliminated = true;
                updateRemaining();
                return;
            }

            if (y >= TRACK_LENGTH - 100) {
                ball.finished = true;
                ball.finishTime = performance.now();

                if (!winner) {
                    winner = ball;
                    finishRace();
                }

                updateRemaining();
            }
        });
    }

    // =========================================
    // BACKGROUND
    // =========================================

    function drawBackground() {
        ctx.fillStyle = "#080D0A";
        ctx.fillRect(0, 0, width, height);

        ctx.strokeStyle = "rgba(0,200,120,0.045)";
        ctx.lineWidth = 1;

        const gridSize = 30;
        const offset = cameraY % gridSize;

        for (let x = 0; x < width; x += gridSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
        }

        for (let y = -offset; y < height; y += gridSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }
    }

    // =========================================
    // DRAW TRACK
    // =========================================

    function drawTrack() {
        drawBackground();

        const railGradient = ctx.createLinearGradient(
            0, 0, width, 0
        );

        railGradient.addColorStop(0, "#075B3A");
        railGradient.addColorStop(0.5, "#00C878");
        railGradient.addColorStop(1, "#075B3A");

        ctx.fillStyle = railGradient;

        ctx.fillRect(TRACK_LEFT, 0, 4, height);
        ctx.fillRect(
            width - TRACK_RIGHT - 4,
            0,
            4,
            height
        );

        platforms.forEach(platform => {
            const centerY = platform.y - cameraY;

            // Skip platforms far outside the visible screen.
            if (
                centerY < -height * 1.5 ||
                centerY > height * 2
            ) {
                return;
            }

            drawPlatformSide(platform, "left");
            drawPlatformSide(platform, "right");

            // Mark the hole edges.
            const gapLeft = platform.gapX - GAP_WIDTH / 2;
            const gapRight = platform.gapX + GAP_WIDTH / 2;

            const leftY = platformYAt(platform, gapLeft) - cameraY;
            const rightY = platformYAt(platform, gapRight) - cameraY;

            ctx.strokeStyle = "rgba(0,200,120,0.65)";
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 5]);

            ctx.beginPath();

            ctx.moveTo(gapLeft, leftY - 12);
            ctx.lineTo(gapLeft, leftY + 18);

            ctx.moveTo(gapRight, rightY - 12);
            ctx.lineTo(gapRight, rightY + 18);

            ctx.stroke();
            ctx.setLineDash([]);
        });

        const finishY = TRACK_LENGTH - 100 - cameraY;

        if (finishY > -30 && finishY < height + 30) {
            drawFinishLine(finishY);
        }
    }

    function drawPlatformSide(platform, side) {
        const startX = side === "left"
            ? TRACK_LEFT
            : platform.gapX + GAP_WIDTH / 2;

        const endX = side === "left"
            ? platform.gapX - GAP_WIDTH / 2
            : width - TRACK_RIGHT;

        if (endX <= startX) return;

        const angle = platform.angle;

        const startY =
            platformYAt(platform, startX) - cameraY;

        const endY =
            platformYAt(platform, endX) - cameraY;

        const thickness = PLATFORM_THICKNESS;

        // Normal vector gives the platform its real thickness.
        const nx = Math.sin(angle) * thickness;
        const ny = Math.cos(angle) * thickness;

        const gradient = ctx.createLinearGradient(
            0,
            Math.min(startY, endY) - 5,
            0,
            Math.max(startY, endY) + thickness + 8
        );

        gradient.addColorStop(0, "#D5E4DA");
        gradient.addColorStop(0.35, "#819789");
        gradient.addColorStop(1, "#26392D");

        ctx.beginPath();

        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.lineTo(endX + nx, endY + ny);
        ctx.lineTo(startX + nx, startY + ny);

        ctx.closePath();

        ctx.fillStyle = gradient;
        ctx.shadowColor = "rgba(0,200,120,0.25)";
        ctx.shadowBlur = 9;
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = "rgba(255,255,255,0.38)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Green edge highlight.
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);

        ctx.strokeStyle = "rgba(0,200,120,0.8)";
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    function drawFinishLine(y) {
        const square = 12;

        for (
            let x = TRACK_LEFT;
            x < width - TRACK_RIGHT;
            x += square
        ) {
            for (let row = 0; row < 2; row++) {
                ctx.fillStyle =
                    (Math.floor(x / square) + row) % 2 === 0
                        ? "#E8F0EB"
                        : "#17221B";

                ctx.fillRect(
                    x,
                    y - 12 + row * square,
                    square,
                    square
                );
            }
        }

        ctx.fillStyle = "#00C878";
        ctx.font = "bold 12px Arial";
        ctx.textAlign = "center";

        ctx.fillText("FINISH", width / 2, y - 19);
    }

    // =========================================
    // DRAW FLAG MARBLES
    // =========================================

    function drawBalls() {
        const leader = getLeader();

        balls.forEach(ball => {
            if (ball.eliminated) return;

            const x = ball.body.position.x;
            const y = ball.body.position.y - cameraY;

            if (
                y < -BALL_RADIUS * 3 ||
                y > height + BALL_RADIUS * 3
            ) {
                return;
            }

            // Motion trail.
            ball.trail.push({ x, y });

            if (ball.trail.length > 6) {
                ball.trail.shift();
            }

            ball.trail.forEach((point, index) => {
                ctx.beginPath();

                ctx.arc(
                    point.x,
                    point.y,
                    BALL_RADIUS * (index + 1) / 10,
                    0,
                    Math.PI * 2
                );

                ctx.fillStyle =
                    `rgba(0,200,120,${0.025 + index * 0.018})`;

                ctx.fill();
            });

            // Shadow.
            ctx.beginPath();

            ctx.ellipse(
                x + 2,
                y + 5,
                BALL_RADIUS * 0.9,
                BALL_RADIUS * 0.45,
                0,
                0,
                Math.PI * 2
            );

            ctx.fillStyle = "rgba(0,0,0,0.4)";
            ctx.fill();

            // Flag marble.
            ctx.save();

            ctx.beginPath();
            ctx.arc(
                x,
                y,
                BALL_RADIUS,
                0,
                Math.PI * 2
            );

            ctx.clip();

            ctx.fillStyle = "#FFFFFF";

            ctx.fillRect(
                x - BALL_RADIUS,
                y - BALL_RADIUS,
                BALL_RADIUS * 2,
                BALL_RADIUS * 2
            );

            ctx.font =
                `${BALL_RADIUS * 2.05}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;

            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            ctx.fillText(ball.flag, x, y + 1);

            // Glass shading.
            const shade = ctx.createRadialGradient(
                x - 5,
                y - 6,
                1,
                x,
                y,
                BALL_RADIUS + 2
            );

            shade.addColorStop(
                0,
                "rgba(255,255,255,0.30)"
            );

            shade.addColorStop(
                0.48,
                "rgba(255,255,255,0.02)"
            );

            shade.addColorStop(
                0.78,
                "rgba(0,0,0,0.08)"
            );

            shade.addColorStop(
                1,
                "rgba(0,0,0,0.55)"
            );

            ctx.fillStyle = shade;

            ctx.beginPath();
            ctx.arc(
                x,
                y,
                BALL_RADIUS,
                0,
                Math.PI * 2
            );

            ctx.fill();

            // Reflection.
            ctx.beginPath();

            ctx.ellipse(
                x - 4,
                y - 6,
                4,
                2,
                -0.5,
                0,
                Math.PI * 2
            );

            ctx.fillStyle = "rgba(255,255,255,0.75)";
            ctx.fill();

            ctx.restore();

            // Marble outline.
            ctx.beginPath();

            ctx.arc(
                x,
                y,
                BALL_RADIUS,
                0,
                Math.PI * 2
            );

            ctx.strokeStyle = "rgba(255,255,255,0.75)";
            ctx.lineWidth = 1;
            ctx.stroke();

            // Leader label.
            if (leader === ball) {
                ctx.fillStyle = "#00C878";
                ctx.font = "bold 9px Arial";
                ctx.textAlign = "center";

                ctx.fillText(
                    "LEADER",
                    x,
                    y - 20
                );
            }
        });
    }

    // =========================================
    // GAME LOOP
    // =========================================

    function render(timestamp) {
        if (!raceRunning) return;

        const delta = Math.min(
            timestamp - (lastFrame || timestamp),
            33
        );

        lastFrame = timestamp;

        // Platforms are static: no geometry updates.
        updateBallMovement(timestamp);

        Matter.Engine.update(
            engine,
            Math.max(8, delta)
        );

        updateCamera();
        checkBalls();

        drawTrack();
        drawBalls();

        if (raceRunning) {
            animationId = requestAnimationFrame(render);
        }
    }

    // =========================================
    // START RACE
    // =========================================

    async function startRace() {
        $("startButton").disabled = true;
        $("startButton").textContent = "ЗАГРУЗКА...";

        try {
            await loadPhysics();

            showScreen(raceScreen);

            requestAnimationFrame(() => {
                resizeCanvas();
                createEngine();

                raceRunning = true;
                raceFinished = false;
                winner = null;

                lastFrame = 0;
                raceStartTime = performance.now();

                updateRemaining();
                updateStatus("ГОНКА НАЧАЛАСЬ");

                if (animationId) {
                    cancelAnimationFrame(animationId);
                }

                animationId = requestAnimationFrame(render);
            });

        } catch (error) {
            console.error(error);

            alert(
                "Не удалось загрузить физический движок. Проверь интернет-соединение."
            );

            showScreen(menuScreen);
        } finally {
            $("startButton").disabled = false;
            $("startButton").textContent = "НАЧАТЬ ГОНКУ";
        }
    }

    // =========================================
    // FINISH
    // =========================================

    function finishRace() {
        if (raceFinished || !winner) return;

        raceFinished = true;
        raceRunning = false;

        if (animationId) {
            cancelAnimationFrame(animationId);
        }

        updateStatus("ГОНКА ЗАВЕРШЕНА");

        $("winnerFlag").textContent = winner.flag;
        $("winnerName").textContent = winner.name;

        setTimeout(() => {
            showScreen(resultScreen);
        }, 1200);
    }

    // =========================================
    // RESTART AND EXIT
    // =========================================

    function restartRace() {
        raceRunning = false;

        if (animationId) {
            cancelAnimationFrame(animationId);
        }

        showScreen(menuScreen);
    }

    function exitRace() {
        raceRunning = false;

        if (animationId) {
            cancelAnimationFrame(animationId);
        }

        showScreen(menuScreen);
    }

    $("startButton").addEventListener("click", startRace);
    $("restartButton").addEventListener("click", restartRace);
    $("exitRaceButton").addEventListener("click", exitRace);

    $("backButton").addEventListener("click", () => {
        if (!raceScreen.classList.contains("hidden")) {
            exitRace();
        } else if (!resultScreen.classList.contains("hidden")) {
            restartRace();
        } else if (tg) {
            tg.close();
        } else {
            history.back();
        }
    });

    // =========================================
    // VIDEO ACTIONS
    // =========================================

    $("downloadButton").addEventListener("click", () => {
        alert(
            "Запись гонки добавим отдельным этапом разработки."
        );
    });

    $("shareButton").addEventListener("click", async () => {
        const text = winner
            ? `🏁 FAMES MARBLE RACE\nПобедитель: ${winner.flag} ${winner.name}`
            : "FAMES MARBLE RACE";

        if (navigator.share) {
            try {
                await navigator.share({
                    title: "FAMES MARBLE RACE",
                    text
                });
            } catch (error) {
                if (error.name !== "AbortError") {
                    console.error(error);
                }
            }
        } else {
            try {
                await navigator.clipboard.writeText(text);
                alert("Результат скопирован!");
            } catch (error) {
                alert(text);
            }
        }
    });

    // =========================================
    // TELEGRAM BACK BUTTON
    // =========================================

    if (tg?.BackButton) {
        tg.BackButton.onClick(() => {
            if (!raceScreen.classList.contains("hidden")) {
                exitRace();
            } else if (!resultScreen.classList.contains("hidden")) {
                restartRace();
            } else {
                tg.close();
            }
        });
    }

})();





(() => {
    "use strict";

    // =========================================
    // FAMES MARBLE RACE
    // Curved platforms / Flag marbles / Scrolling camera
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
    const PLATFORM_THICKNESS = 13;
    const GAP_WIDTH = 66;
    const CURVE_DEPTH = 48;
    const SEGMENTS_PER_SIDE = 8;

    const GRAVITY = 1.15;
    const MAX_FALL_SPEED = 5.8;
    const MAX_SIDE_SPEED = 4.0;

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
    // GAP MOVEMENT
    // =========================================

    function gapPosition(platform, time) {
        const minX = TRACK_LEFT + GAP_WIDTH / 2 + 8;
        const maxX = width - TRACK_RIGHT - GAP_WIDTH / 2 - 8;

        const movement =
            Math.sin(time * platform.speed + platform.phase) *
            platform.amplitude;

        const secondary =
            Math.sin(
                time * platform.speed * 0.43 +
                platform.phase * 1.7
            ) * platform.amplitude * 0.22;

        return Math.max(
            minX,
            Math.min(maxX, platform.baseX + movement + secondary)
        );
    }

    // =========================================
    // CURVED PLATFORM GEOMETRY
    // =========================================

    function curveY(platform, x, side) {
        const gapEdge = side === "left"
            ? platform.gapX - GAP_WIDTH / 2
            : platform.gapX + GAP_WIDTH / 2;

        const outerEdge = side === "left"
            ? TRACK_LEFT
            : width - TRACK_RIGHT;

        const sideWidth = Math.max(
            1,
            Math.abs(gapEdge - outerEdge)
        );

        const distance = Math.abs(gapEdge - x);
        const ratio = Math.min(1, distance / sideWidth);

        // Outer edge is higher; the surface slopes down to the gap.
        return platform.y + CURVE_DEPTH * (1 - ratio * ratio);
    }

    function curveSlope(platform, x, side) {
        const gapEdge = side === "left"
            ? platform.gapX - GAP_WIDTH / 2
            : platform.gapX + GAP_WIDTH / 2;

        const outerEdge = side === "left"
            ? TRACK_LEFT
            : width - TRACK_RIGHT;

        const sideWidth = Math.max(
            1,
            Math.abs(gapEdge - outerEdge)
        );

        if (side === "left") {
            return (
                2 * CURVE_DEPTH * (gapEdge - x) /
                (sideWidth * sideWidth)
            );
        }

        return (
            -2 * CURVE_DEPTH * (x - gapEdge) /
            (sideWidth * sideWidth)
        );
    }

    function createPlatformSide(platform, side) {
        const { Bodies } = Matter;

        const outerEdge = side === "left"
            ? TRACK_LEFT
            : width - TRACK_RIGHT;

        const gapEdge = side === "left"
            ? platform.gapX - GAP_WIDTH / 2
            : platform.gapX + GAP_WIDTH / 2;

        const bodies = [];

        for (let i = 0; i < SEGMENTS_PER_SIDE; i++) {
            const body = Bodies.rectangle(
                outerEdge,
                platform.y,
                20,
                PLATFORM_THICKNESS,
                {
                    isStatic: true,
                    label: "curvedPlatform",
                    restitution: 0.28,
                    friction: 0.025,
                    frictionStatic: 0.035
                }
            );

            bodies.push({
                body,
                currentWidth: 20
            });
        }

        return bodies;
    }

    function updatePlatformSide(platform, side, segments) {
        const { Body } = Matter;

        const outerEdge = side === "left"
            ? TRACK_LEFT
            : width - TRACK_RIGHT;

        const gapEdge = side === "left"
            ? platform.gapX - GAP_WIDTH / 2
            : platform.gapX + GAP_WIDTH / 2;

        const totalWidth = Math.abs(gapEdge - outerEdge);
        const segmentWidth = totalWidth / SEGMENTS_PER_SIDE;

        segments.forEach((segment, index) => {
            const start = side === "left"
                ? outerEdge + index * segmentWidth
                : outerEdge - (index + 1) * segmentWidth;

            const centerX = start + segmentWidth / 2;

            const centerY = curveY(
                platform,
                centerX,
                side
            );

            const slope = curveSlope(
                platform,
                centerX,
                side
            );

            const angle = Math.atan(slope);

            const safeWidth = Math.max(2, segmentWidth + 2);

            if (segment.currentWidth > 0) {
                Body.scale(
                    segment.body,
                    safeWidth / segment.currentWidth,
                    1
                );
            }

            segment.currentWidth = safeWidth;

            Body.setPosition(segment.body, {
                x: centerX,
                y: centerY
            });

            Body.setAngle(segment.body, angle);
        });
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

        engine.positionIterations = 10;
        engine.velocityIterations = 8;
        engine.enableSleeping = false;

        balls = [];
        platforms = [];

        cameraY = 0;
        cameraTargetY = 0;

        const centerX = width / 2;

        // Side walls
        const wallThickness = 18;

        const leftWall = Bodies.rectangle(
            TRACK_LEFT,
            TRACK_LENGTH / 2,
            wallThickness,
            TRACK_LENGTH + 500,
            {
                isStatic: true,
                label: "wall",
                restitution: 0.32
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
                restitution: 0.32
            }
        );

        Composite.add(engine.world, [
            leftWall,
            rightWall
        ]);

        // =====================================
        // CURVED PLATFORMS WITH MOVING GAPS
        // =====================================

        const platformCount = Math.floor(
            (TRACK_LENGTH - 500) / PLATFORM_SPACING
        );

        for (let i = 0; i < platformCount; i++) {
            const y = 270 + i * PLATFORM_SPACING;

            let baseX;

            if (i === 0) {
                baseX = centerX;
            } else if (i === 1) {
                baseX = width - 65;
            } else if (i === 2) {
                baseX = 65;
            } else {
                const positions = [
                    0.30,
                    0.72,
                    0.48,
                    0.82,
                    0.22,
                    0.58,
                    0.38
                ];

                baseX =
                    TRACK_LEFT +
                    (width - TRACK_LEFT - TRACK_RIGHT) *
                    positions[(i - 3) % positions.length];
            }

            const platform = {
                y,
                baseX,
                speed: 0.00042 + (i % 4) * 0.0001,
                phase: i * 1.83,
                amplitude: Math.min(
                    75,
                    Math.max(22, width * 0.17)
                ),
                gapX: baseX,
                leftSegments: [],
                rightSegments: []
            };

            platform.gapX = gapPosition(platform, 0);

            platform.leftSegments =
                createPlatformSide(platform, "left");

            platform.rightSegments =
                createPlatformSide(platform, "right");

            updatePlatformSide(
                platform,
                "left",
                platform.leftSegments
            );

            updatePlatformSide(
                platform,
                "right",
                platform.rightSegments
            );

            platforms.push(platform);

            Composite.add(
                engine.world,
                [
                    ...platform.leftSegments.map(s => s.body),
                    ...platform.rightSegments.map(s => s.body)
                ]
            );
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
                    restitution: 0.48,
                    friction: 0.008,
                    frictionStatic: 0.012,
                    frictionAir: 0.0035,
                    density: 0.0026,
                    slop: 0.02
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
    // UPDATE PLATFORMS
    // =========================================

    function updatePlatforms(timestamp) {
        const time = timestamp - raceStartTime;

        platforms.forEach(platform => {
            platform.gapX = gapPosition(platform, time);

            updatePlatformSide(
                platform,
                "left",
                platform.leftSegments
            );

            updatePlatformSide(
                platform,
                "right",
                platform.rightSegments
            );
        });
    }

    // =========================================
    // AIR-LIKE BALL MOVEMENT
    // =========================================

    function updateBallMovement(timestamp) {
        const { Body } = Matter;

        const time = (timestamp - raceStartTime) / 1000;

        balls.forEach(ball => {
            if (ball.finished || ball.eliminated) return;

            const body = ball.body;

            const breeze =
                Math.sin(time * 1.25 + ball.drift) * 0.000025;

            const wobble =
                Math.sin(time * 2.0 + ball.wobble) * 0.000012;

            Body.applyForce(
                body,
                body.position,
                {
                    x: breeze + wobble,
                    y: 0
                }
            );

            // Keep the movement smooth and controlled.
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

            // Only a genuine exit from the track eliminates a ball.
            // Being above the camera never eliminates a participant.
            if (
                x < -55 ||
                x > width + 55
            ) {
                ball.eliminated = true;
                updateRemaining();
                return;
            }

            // Finish line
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
    // DRAW CURVED TRACK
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
        ctx.fillRect(width - TRACK_RIGHT - 4, 0, 4, height);

        platforms.forEach(platform => {
            const y = platform.y - cameraY;

            if (y < -100 || y > height + 100) return;

            drawCurvedSide(platform, "left");
            drawCurvedSide(platform, "right");

            const gapLeft = platform.gapX - GAP_WIDTH / 2;
            const gapRight = platform.gapX + GAP_WIDTH / 2;

            ctx.strokeStyle = "rgba(0,200,120,0.55)";
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 5]);

            ctx.beginPath();
            ctx.moveTo(gapLeft, y - 10);
            ctx.lineTo(gapLeft, y + CURVE_DEPTH + 10);

            ctx.moveTo(gapRight, y - 10);
            ctx.lineTo(gapRight, y + CURVE_DEPTH + 10);

            ctx.stroke();
            ctx.setLineDash([]);
        });

        const finishY = TRACK_LENGTH - 100 - cameraY;

        if (finishY > -30 && finishY < height + 30) {
            drawFinishLine(finishY);
        }
    }

    function drawCurvedSide(platform, side) {
        const y = platform.y - cameraY;

        const outerX = side === "left"
            ? TRACK_LEFT
            : width - TRACK_RIGHT;

        const gapX = side === "left"
            ? platform.gapX - GAP_WIDTH / 2
            : platform.gapX + GAP_WIDTH / 2;

        const outerY = y;
        const innerY = y + CURVE_DEPTH;

        const gradient = ctx.createLinearGradient(
            0,
            outerY - 5,
            0,
            innerY + 10
        );

        gradient.addColorStop(0, "#D5E4DA");
        gradient.addColorStop(0.4, "#748C7C");
        gradient.addColorStop(1, "#26392D");

        ctx.beginPath();

        ctx.moveTo(outerX, outerY);

        const controlX = (outerX + gapX) / 2;
        const controlY = y + CURVE_DEPTH * 1.5;

        ctx.quadraticCurveTo(
            controlX,
            controlY,
            gapX,
            innerY
        );

        ctx.lineTo(gapX, innerY + PLATFORM_THICKNESS);

        ctx.quadraticCurveTo(
            controlX,
            controlY + PLATFORM_THICKNESS,
            outerX,
            outerY + PLATFORM_THICKNESS
        );

        ctx.closePath();

        ctx.fillStyle = gradient;
        ctx.shadowColor = "rgba(0,200,120,0.3)";
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1;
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

            // Off-screen participants remain in the physics simulation.
            if (y < -BALL_RADIUS * 3 || y > height + BALL_RADIUS * 3) {
                return;
            }

            // Motion trail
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

            // Shadow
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

            // The flag covers the whole visible marble.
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

            ctx.font = `${BALL_RADIUS * 2.05}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            ctx.fillText(
                ball.flag,
                x,
                y + 1
            );

            // Curved glass shading
            const shade = ctx.createRadialGradient(
                x - 5,
                y - 6,
                1,
                x,
                y,
                BALL_RADIUS + 2
            );

            shade.addColorStop(0, "rgba(255,255,255,0.30)");
            shade.addColorStop(0.48, "rgba(255,255,255,0.02)");
            shade.addColorStop(0.78, "rgba(0,0,0,0.08)");
            shade.addColorStop(1, "rgba(0,0,0,0.55)");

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

            // Small glass reflection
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

            // Glass outline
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

            // Leader label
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

        updatePlatforms(timestamp);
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

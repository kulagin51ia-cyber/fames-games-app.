

(() => {
    "use strict";

    // =========================================
    // FAMES MARBLE RACE
    // Long scrolling track — moving gaps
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

    const $ = (id) => document.getElementById(id);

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

    let selectedLevel = 1;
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

    let stuckTimers = new Map();

    const TRACK_LENGTH = 12000;
    const TRACK_LEFT = 17;
    const TRACK_RIGHT = 17;

    const BALL_RADIUS = 12;
    const PLATFORM_SPACING = 340;
    const PLATFORM_THICKNESS = 13;
    const GAP_WIDTH = 72;

    const GRAVITY = 0.48;
    const MAX_FALL_SPEED = 6.2;
    const MAX_SIDE_SPEED = 4.5;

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
    // SCREEN MANAGEMENT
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

            selectedLevel = Number(button.dataset.level);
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
        if (!raceRunning) return;

        resizeCanvas();
    });

    // =========================================
    // PLATFORM HELPERS
    // =========================================

    function gapPosition(platform, time) {
        const minX = TRACK_LEFT + GAP_WIDTH / 2 + 5;
        const maxX = width - TRACK_RIGHT - GAP_WIDTH / 2 - 5;

        const range = maxX - minX;

        const movement =
            Math.sin(time * platform.speed + platform.phase) *
            platform.amplitude;

        const secondMovement =
            Math.sin(time * platform.speed * 0.43 + platform.phase * 1.7) *
            platform.amplitude * 0.28;

        return Math.max(
            minX,
            Math.min(
                maxX,
                platform.baseX + movement + secondMovement
            )
        );
    }

    function resizePlatformBody(body, oldWidth, newWidth, centerX, y) {
        const { Body } = Matter;

        if (oldWidth > 0 && newWidth > 0) {
            Body.scale(body, newWidth / oldWidth, 1);
        }

        Body.setPosition(body, {
            x: centerX,
            y
        });

        return newWidth;
    }

    // =========================================
    // CREATE ENGINE
    // =========================================

    function createEngine() {
        const {
            Engine,
            Bodies,
            Body,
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
        stuckTimers.clear();

        cameraY = 0;
        cameraTargetY = 0;

        const trackWidth = width - TRACK_LEFT - TRACK_RIGHT;
        const centerX = width / 2;

        // =====================================
        // LONG SIDE WALLS
        // =====================================

        const wallThickness = 18;

        const leftWall = Bodies.rectangle(
            TRACK_LEFT,
            TRACK_LENGTH / 2,
            wallThickness,
            TRACK_LENGTH + 500,
            {
                isStatic: true,
                label: "wall",
                restitution: 0.35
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
                restitution: 0.35
            }
        );

        Composite.add(engine.world, [
            leftWall,
            rightWall
        ]);

        // =====================================
        // LONG TRACK WITH MOVING GAPS
        // =====================================

        const platformCount =
            Math.floor((TRACK_LENGTH - 500) / PLATFORM_SPACING);

        for (let i = 0; i < platformCount; i++) {
            const y = 280 + i * PLATFORM_SPACING;

            // First gap: center
            // Second gap: near right edge
            // Next gaps alternate across the track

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
                    trackWidth * positions[(i - 3) % positions.length];
            }

            const platform = {
                y,
                baseX,
                speed: 0.00055 + (i % 4) * 0.00012,
                phase: i * 1.83,
                amplitude: Math.min(
                    85,
                    Math.max(28, trackWidth * 0.19)
                ),
                leftBody: null,
                rightBody: null,
                leftWidth: 0,
                rightWidth: 0,
                gapX: baseX
            };

            const initialGap = gapPosition(platform, 0);

            const leftWidth = Math.max(
                1,
                initialGap - GAP_WIDTH / 2 - TRACK_LEFT
            );

            const rightWidth = Math.max(
                1,
                width - TRACK_RIGHT -
                (initialGap + GAP_WIDTH / 2)
            );

            const leftBody = Bodies.rectangle(
                TRACK_LEFT + leftWidth / 2,
                y,
                leftWidth,
                PLATFORM_THICKNESS,
                {
                    isStatic: true,
                    label: "platform",
                    restitution: 0.48,
                    friction: 0.015
                }
            );

            const rightBody = Bodies.rectangle(
                initialGap + GAP_WIDTH / 2 + rightWidth / 2,
                y,
                rightWidth,
                PLATFORM_THICKNESS,
                {
                    isStatic: true,
                    label: "platform",
                    restitution: 0.48,
                    friction: 0.015
                }
            );

            platform.leftBody = leftBody;
            platform.rightBody = rightBody;

            platform.leftWidth = leftWidth;
            platform.rightWidth = rightWidth;

            platform.gapX = initialGap;

            platforms.push(platform);

            Composite.add(engine.world, [
                leftBody,
                rightBody
            ]);
        }

        // =====================================
        // CREATE 20 FLAG MARBLES
        // =====================================

        const columns = 5;
        const rows = 4;

        const availableWidth = width - 70;
        const spacingX = availableWidth / columns;

        countries.forEach((country, index) => {
            const column = index % columns;
            const row = Math.floor(index / columns);

            const x =
                35 + spacingX * (column + 0.5);

            const y =
                55 + row * 28;

            const body = Bodies.circle(
                x,
                y,
                BALL_RADIUS,
                {
                    label: "marble",
                    restitution: 0.56,
                    friction: 0.006,
                    frictionStatic: 0.01,
                    frictionAir: 0.0028,
                    density: 0.0028,
                    slop: 0.02
                }
            );

            const ball = {
                body,
                flag: country[0],
                name: country[1],

                finished: false,
                eliminated: false,
                finishTime: null,

                trail: [],
                drift: Math.random() * Math.PI * 2,
                wobble: Math.random() * Math.PI * 2
            };

            balls.push(ball);

            Composite.add(engine.world, body);
        });
    }

    // =========================================
    // UPDATE MOVING GAPS
    // =========================================

    function updatePlatforms(timestamp) {
        const { Body } = Matter;

        const time = timestamp - raceStartTime;

        platforms.forEach(platform => {
            const gapX = gapPosition(platform, time);

            platform.gapX = gapX;

            const leftWidth = Math.max(
                1,
                gapX - GAP_WIDTH / 2 - TRACK_LEFT
            );

            const rightWidth = Math.max(
                1,
                width - TRACK_RIGHT -
                (gapX + GAP_WIDTH / 2)
            );

            platform.leftWidth = resizePlatformBody(
                platform.leftBody,
                platform.leftWidth,
                leftWidth,
                TRACK_LEFT + leftWidth / 2,
                platform.y
            );

            platform.rightWidth = resizePlatformBody(
                platform.rightBody,
                platform.rightWidth,
                rightWidth,
                gapX + GAP_WIDTH / 2 + rightWidth / 2,
                platform.y
            );
        });
    }

    // =========================================
    // LIGHT FLOATING MOVEMENT
    // =========================================

    function updateBallMovement(timestamp) {
        const { Body } = Matter;

        const time = (timestamp - raceStartTime) / 1000;

        balls.forEach(ball => {
            if (ball.finished || ball.eliminated) return;

            const body = ball.body;

            const x = body.position.x;
            const y = body.position.y;

            // Gentle air movement
            const breeze =
                Math.sin(time * 1.4 + ball.drift) * 0.000018;

            const wobble =
                Math.sin(time * 2.1 + ball.wobble) * 0.000008;

            Body.applyForce(
                body,
                body.position,
                {
                    x: breeze + wobble,
                    y: 0
                }
            );

            // Prevent excessively fast falling
            if (body.velocity.y > MAX_FALL_SPEED) {
                Body.setVelocity(body, {
                    x: body.velocity.x,
                    y: MAX_FALL_SPEED
                });
            }

            if (body.velocity.y < -MAX_FALL_SPEED) {
                Body.setVelocity(body, {
                    x: body.velocity.x,
                    y: -MAX_FALL_SPEED
                });
            }

            if (body.velocity.x > MAX_SIDE_SPEED) {
                Body.setVelocity(body, {
                    x: MAX_SIDE_SPEED,
                    y: body.velocity.y
                });
            }

            if (body.velocity.x < -MAX_SIDE_SPEED) {
                Body.setVelocity(body, {
                    x: -MAX_SIDE_SPEED,
                    y: body.velocity.y
                });
            }
        });
    }

    // =========================================
    // CAMERA
    // =========================================

    function updateCamera() {
        const activeBalls = balls.filter(
            ball => !ball.eliminated && !ball.finished
        );

        if (activeBalls.length === 0) return;

        // Leader = participant furthest down the track
        let leader = activeBalls[0];

        activeBalls.forEach(ball => {
            if (ball.body.position.y > leader.body.position.y) {
                leader = ball;
            }
        });

        cameraTargetY = Math.max(
            0,
            leader.body.position.y - height * 0.34
        );

        // Smooth camera following
        cameraY += (cameraTargetY - cameraY) * 0.075;
    }

    // =========================================
    // BALL STATUS AND ELIMINATION
    // =========================================

    function checkBalls() {
        const now = performance.now();

        balls.forEach(ball => {
            if (ball.finished || ball.eliminated) return;

            const body = ball.body;

            const x = body.position.x;
            const y = body.position.y;

            // Left or right out of track
            if (
                x < -40 ||
                x > width + 40 ||
                y > TRACK_LENGTH + 100
            ) {
                eliminateBall(ball);
                return;
            }

            // Left far behind the leader
            if (y < cameraY - height * 0.55) {
                eliminateBall(ball);
                return;
            }

            // Stuck detection
            const speed = Math.hypot(
                body.velocity.x,
                body.velocity.y
            );

            if (speed < 0.13) {
                if (!stuckTimers.has(ball)) {
                    stuckTimers.set(ball, now);
                }

                if (now - stuckTimers.get(ball) > 10000) {
                    eliminateBall(ball);
                    return;
                }
            } else {
                stuckTimers.delete(ball);
            }

            // Finish line
            if (y >= TRACK_LENGTH - 100) {
                ball.finished = true;
                ball.finishTime = now;

                if (!winner) {
                    winner = ball;
                    finishRace();
                }

                updateRemaining();
            }
        });
    }

    function eliminateBall(ball) {
        if (ball.eliminated || ball.finished) return;

        ball.eliminated = true;

        stuckTimers.delete(ball);

        updateRemaining();
    }

    // =========================================
    // DRAW BACKGROUND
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

        for (
            let y = -offset;
            y < height;
            y += gridSize
        ) {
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

        const screenLeft = TRACK_LEFT;
        const screenRight = width - TRACK_RIGHT;

        // Track rails
        const railGradient = ctx.createLinearGradient(
            0, 0, width, 0
        );

        railGradient.addColorStop(0, "#075B3A");
        railGradient.addColorStop(0.5, "#00C878");
        railGradient.addColorStop(1, "#075B3A");

        ctx.fillStyle = railGradient;

        ctx.fillRect(screenLeft, 0, 4, height);
        ctx.fillRect(screenRight - 4, 0, 4, height);

        // Platforms
        platforms.forEach(platform => {
            const screenY = platform.y - cameraY;

            if (
                screenY < -30 ||
                screenY > height + 30
            ) return;

            const gapLeft = platform.gapX - GAP_WIDTH / 2;
            const gapRight = platform.gapX + GAP_WIDTH / 2;

            drawPlatformSegment(
                screenLeft,
                screenY,
                gapLeft - screenLeft
            );

            drawPlatformSegment(
                gapRight,
                screenY,
                screenRight - gapRight
            );

            // Moving gap indicator
            ctx.strokeStyle = "rgba(0,200,120,0.4)";
            ctx.lineWidth = 1;

            ctx.setLineDash([4, 5]);

            ctx.beginPath();
            ctx.moveTo(gapLeft, screenY - 17);
            ctx.lineTo(gapLeft, screenY + 17);

            ctx.moveTo(gapRight, screenY - 17);
            ctx.lineTo(gapRight, screenY + 17);

            ctx.stroke();

            ctx.setLineDash([]);
        });

        // Finish
        const finishScreenY = TRACK_LENGTH - 100 - cameraY;

        if (
            finishScreenY > -30 &&
            finishScreenY < height + 30
        ) {
            drawFinishLine(finishScreenY);
        }
    }

    function drawPlatformSegment(x, y, segmentWidth) {
        if (segmentWidth <= 0) return;

        const gradient = ctx.createLinearGradient(
            x, y - 7,
            x, y + 7
        );

        gradient.addColorStop(0, "#D5E4DA");
        gradient.addColorStop(0.35, "#748C7C");
        gradient.addColorStop(1, "#26392D");

        ctx.fillStyle = gradient;

        ctx.shadowColor = "rgba(0,200,120,0.25)";
        ctx.shadowBlur = 9;

        ctx.fillRect(
            x,
            y - PLATFORM_THICKNESS / 2,
            segmentWidth,
            PLATFORM_THICKNESS
        );

        ctx.shadowBlur = 0;

        ctx.fillStyle = "rgba(255,255,255,0.24)";

        ctx.fillRect(
            x,
            y - PLATFORM_THICKNESS / 2,
            segmentWidth,
            2
        );
    }

    function drawFinishLine(y) {
        const square = 12;

        for (
            let x = TRACK_LEFT;
            x < width - TRACK_RIGHT;
            x += square
        ) {
            for (
                let row = 0;
                row < 2;
                row++
            ) {
                if (
                    (Math.floor(x / square) + row) % 2 === 0
                ) {
                    ctx.fillStyle = "#E8F0EB";
                } else {
                    ctx.fillStyle = "#17221B";
                }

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

        ctx.fillText(
            "FINISH",
            width / 2,
            y - 19
        );
    }

    // =========================================
    // DRAW FLAG MARBLES
    // =========================================

    function drawBalls() {
        balls.forEach(ball => {
            if (ball.eliminated) return;

            const x = ball.body.position.x;
            const y = ball.body.position.y - cameraY;

            if (
                y < -40 ||
                y > height + 40
            ) return;

            // Motion trail
            ball.trail.push({ x, y });

            if (ball.trail.length > 7) {
                ball.trail.shift();
            }

            ball.trail.forEach((point, index) => {
                const alpha =
                    0.025 + index * 0.018;

                ctx.beginPath();

                ctx.arc(
                    point.x,
                    point.y,
                    BALL_RADIUS * (index + 1) / 10,
                    0,
                    Math.PI * 2
                );

                ctx.fillStyle =
                    `rgba(0,200,120,${alpha})`;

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

            ctx.fillStyle = "rgba(0,0,0,0.35)";
            ctx.fill();

            // Glass-like marble
            const gradient = ctx.createRadialGradient(
                x - 5,
                y - 6,
                1,
                x,
                y,
                BALL_RADIUS + 2
            );

            gradient.addColorStop(0, "#FFFFFF");
            gradient.addColorStop(0.25, "#D8E9DF");
            gradient.addColorStop(0.65, "#829B8A");
            gradient.addColorStop(1, "#24392C");

            ctx.beginPath();

            ctx.arc(
                x,
                y,
                BALL_RADIUS,
                0,
                Math.PI * 2
            );

            ctx.fillStyle = gradient;
            ctx.fill();

            ctx.strokeStyle = "rgba(255,255,255,0.7)";
            ctx.lineWidth = 1;

            ctx.stroke();

            // Country flag
            ctx.save();

            ctx.beginPath();
            ctx.arc(
                x,
                y,
                BALL_RADIUS - 1,
                0,
                Math.PI * 2
            );

            ctx.clip();

            ctx.font = "15px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            ctx.fillText(
                ball.flag,
                x,
                y + 0.5
            );

            ctx.restore();

            // Leader indicator
            if (
                !ball.eliminated &&
                !ball.finished &&
                Math.abs(ball.body.position.y - getLeaderY()) < 2
            ) {
                ctx.fillStyle = "#00C878";
                ctx.font = "bold 9px Arial";
                ctx.textAlign = "center";

                ctx.fillText(
                    "LEADER",
                    x,
                    y - 19
                );
            }
        });
    }

    function getLeaderY() {
        let leaderY = -Infinity;

        balls.forEach(ball => {
            if (ball.eliminated || ball.finished) return;

            leaderY = Math.max(
                leaderY,
                ball.body.position.y
            );
        });

        return leaderY;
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
    // RESTART
    // =========================================

    function restartRace() {
        raceRunning = false;

        if (animationId) {
            cancelAnimationFrame(animationId);
        }

        showScreen(menuScreen);
    }

    // =========================================
    // EXIT
    // =========================================

    function exitRace() {
        raceRunning = false;

        if (animationId) {
            cancelAnimationFrame(animationId);
        }

        showScreen(menuScreen);
    }

    $("startButton").addEventListener(
        "click",
        startRace
    );

    $("restartButton").addEventListener(
        "click",
        restartRace
    );

    $("exitRaceButton").addEventListener(
        "click",
        exitRace
    );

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
    // VIDEO ACTIONS — NEXT DEVELOPMENT STAGE
    // =========================================

    $("downloadButton").addEventListener("click", () => {
        alert(
            "Запись гонки добавим на следующем этапе разработки."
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

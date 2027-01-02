
(() => {
    "use strict";

    // =========================================
    // FAMES MARBLE RACE
    // Physics prototype — Level 1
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
    let obstacles = [];
    let paddles = [];
    let animationId = null;
    let raceRunning = false;
    let raceFinished = false;
    let winner = null;
    let lastFrame = 0;
    let raceStartTime = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let stuckTimers = new Map();

    const GRAVITY = 1.15;
    const BALL_RADIUS = 11;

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
        engine.positionIterations = 8;
        engine.velocityIterations = 8;
        engine.enableSleeping = false;

        balls = [];
        obstacles = [];
        paddles = [];
        stuckTimers.clear();

        const wallThickness = 24;

        // Side walls
        const leftWall = Bodies.rectangle(
            wallThickness / 2,
            height / 2,
            wallThickness,
            height * 2,
            { isStatic: true, label: "wall" }
        );

        const rightWall = Bodies.rectangle(
            width - wallThickness / 2,
            height / 2,
            wallThickness,
            height * 2,
            { isStatic: true, label: "wall" }
        );

        Composite.add(engine.world, [
            leftWall,
            rightWall
        ]);

        // =====================================
        // OBSTACLES
        // =====================================

        const center = width / 2;
        const usableWidth = width - 65;

        const rows = 9;
        const startY = 145;
        const spacingY = Math.max(
            48,
            Math.min(64, (height - 240) / rows)
        );

        for (let row = 0; row < rows; row++) {
            const count = row % 2 === 0 ? 5 : 4;

            for (let i = 0; i < count; i++) {
                const gap = usableWidth / (count + 1);

                const x = 32 + gap * (i + 1) +
                    (row % 2 ? gap / 2 : 0);

                const y = startY + row * spacingY;

                const peg = Bodies.circle(
                    Math.min(width - 30, x),
                    y,
                    8,
                    {
                        isStatic: true,
                        label: "obstacle",
                        restitution: 0.8,
                        friction: 0.02
                    }
                );

                obstacles.push(peg);
            }
        }

        // Rotating obstacle bars
        const paddleY1 = height * 0.57;
        const paddleY2 = height * 0.72;

        const paddle1 = Bodies.rectangle(
            center,
            paddleY1,
            width * 0.58,
            9,
            {
                isStatic: true,
                label: "paddle",
                restitution: 0.85
            }
        );

        const paddle2 = Bodies.rectangle(
            center,
            paddleY2,
            width * 0.48,
            9,
            {
                isStatic: true,
                label: "paddle",
                restitution: 0.85
            }
        );

        paddles = [
            { body: paddle1, speed: 0.018, angle: 0 },
            { body: paddle2, speed: -0.024, angle: 0 }
        ];

        // Finish area
        const finishY = height - 38;

        const finishLeft = Bodies.rectangle(
            0,
            finishY,
            30,
            10,
            { isStatic: true, label: "finishWall" }
        );

        const finishRight = Bodies.rectangle(
            width,
            finishY,
            30,
            10,
            { isStatic: true, label: "finishWall" }
        );

        Composite.add(engine.world, [
            ...obstacles,
            paddle1,
            paddle2,
            finishLeft,
            finishRight
        ]);

        // =====================================
        // CREATE 20 BALLS
        // =====================================

        const spacing = (width - 65) / 5;

        countries.forEach((country, index) => {
            const column = index % 5;
            const row = Math.floor(index / 5);

            const x =
                32 + spacing * (column + 0.5);

            const y = 42 + row * 25;

            const body = Bodies.circle(
                x,
                y,
                BALL_RADIUS,
                {
                    label: "marble",
                    restitution: 0.72,
                    friction: 0.015,
                    frictionAir: 0.001,
                    density: 0.004,
                    slop: 0.01
                }
            );

            const ball = {
                body,
                flag: country[0],
                name: country[1],
                finished: false,
                eliminated: false,
                finishTime: null,
                trail: []
            };

            balls.push(ball);
            Composite.add(engine.world, body);
        });
    }

    // =========================================
    // ROTATING OBSTACLES
    // =========================================

    function updatePaddles(delta) {
        const { Body } = Matter;

        paddles.forEach(paddle => {
            paddle.angle += paddle.speed * delta / 16.67;

            Body.setAngle(
                paddle.body,
                paddle.angle
            );
        });
    }

    // =========================================
    // BALL STATUS
    // =========================================

    function checkBalls() {
        const now = performance.now();

        balls.forEach(ball => {
            if (ball.finished || ball.eliminated) return;

            const body = ball.body;
            const x = body.position.x;
            const y = body.position.y;

            // Out of track
            if (
                x < -30 ||
                x > width + 30 ||
                y > height + 80 ||
                y < -100
            ) {
                ball.eliminated = true;
                updateRemaining();
                return;
            }

            // Stuck detection
            const speed = Math.hypot(
                body.velocity.x,
                body.velocity.y
            );

            if (speed < 0.12 && y < height - 80) {
                if (!stuckTimers.has(ball)) {
                    stuckTimers.set(ball, now);
                }

                const stuckFor =
                    now - stuckTimers.get(ball);

                if (stuckFor > 12000) {
                    ball.eliminated = true;
                    updateRemaining();
                    return;
                }
            } else {
                stuckTimers.delete(ball);
            }

            // Finish line
            if (y >= height - 55) {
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

    // =========================================
    // DRAW TRACK
    // =========================================

    function drawTrack() {
        ctx.fillStyle = "#0A100C";
        ctx.fillRect(0, 0, width, height);

        // Background grid
        ctx.strokeStyle = "rgba(0,200,120,0.055)";
        ctx.lineWidth = 1;

        for (let x = 20; x < width; x += 25) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
        }

        for (let y = 0; y < height; y += 25) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }

        // Track rails
        const gradient = ctx.createLinearGradient(
            0, 0, width, 0
        );

        gradient.addColorStop(0, "#087A4B");
        gradient.addColorStop(0.5, "#00C878");
        gradient.addColorStop(1, "#087A4B");

        ctx.fillStyle = gradient;

        ctx.fillRect(8, 0, 4, height);
        ctx.fillRect(width - 12, 0, 4, height);

        // Obstacles
        obstacles.forEach(obstacle => {
            const x = obstacle.position.x;
            const y = obstacle.position.y;

            ctx.beginPath();
            ctx.arc(x, y, 9, 0, Math.PI * 2);

            const shine = ctx.createRadialGradient(
                x - 3, y - 3, 1,
                x, y, 9
            );

            shine.addColorStop(0, "#D7E5DC");
            shine.addColorStop(0.35, "#718C7A");
            shine.addColorStop(1, "#26392D");

            ctx.fillStyle = shine;
            ctx.fill();

            ctx.strokeStyle = "#00C878";
            ctx.lineWidth = 1;
            ctx.stroke();
        });

        // Rotating bars
        paddles.forEach(paddle => {
            const body = paddle.body;

            ctx.save();
            ctx.translate(
                body.position.x,
                body.position.y
            );
            ctx.rotate(body.angle);

            ctx.fillStyle = "#A9B7AD";
            ctx.shadowColor = "#00C878";
            ctx.shadowBlur = 12;

            ctx.fillRect(
                -body.bounds.max.x / 2,
                -4,
                body.bounds.max.x,
                8
            );

            ctx.restore();
        });

        // Finish line
        const finishY = height - 38;

        ctx.fillStyle = "#E8F0EB";

        const square = 12;

        for (let x = 12; x < width - 12; x += square) {
            for (let y = finishY - 6; y < finishY + 6; y += square) {
                if (
                    (Math.floor(x / square) +
                     Math.floor(y / square)) % 2 === 0
                ) {
                    ctx.fillRect(x, y, square, square);
                }
            }
        }

        ctx.fillStyle = "#00C878";
        ctx.font = "bold 10px Arial";
        ctx.textAlign = "center";
        ctx.fillText(
            "FINISH",
            width / 2,
            finishY - 13
        );
    }

    // =========================================
    // DRAW BALLS
    // =========================================

    function drawBalls() {
        balls.forEach(ball => {
            if (ball.eliminated) return;

            const { x, y } = ball.body.position;

            // Motion trail
            ball.trail.push({ x, y });

            if (ball.trail.length > 5) {
                ball.trail.shift();
            }

            ball.trail.forEach((point, index) => {
                ctx.beginPath();

                ctx.arc(
                    point.x,
                    point.y,
                    BALL_RADIUS * (index + 1) / 9,
                    0,
                    Math.PI * 2
                );

                ctx.fillStyle =
                    `rgba(0,200,120,${0.05 + index * 0.025})`;

                ctx.fill();
            });

            // Ball shadow
            ctx.beginPath();
            ctx.arc(
                x + 2,
                y + 3,
                BALL_RADIUS,
                0,
                Math.PI * 2
            );

            ctx.fillStyle = "rgba(0,0,0,0.45)";
            ctx.fill();

            // Ball body
            const gradient = ctx.createRadialGradient(
                x - 4,
                y - 5,
                1,
                x,
                y,
                BALL_RADIUS + 1
            );

            gradient.addColorStop(0, "#FFFFFF");
            gradient.addColorStop(0.25, "#BFCFC4");
            gradient.addColorStop(0.65, "#71877A");
            gradient.addColorStop(1, "#263A2D");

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

            ctx.strokeStyle = "rgba(255,255,255,0.65)";
            ctx.lineWidth = 1;
            ctx.stroke();

            // Country flag
            ctx.font = "14px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(
                ball.flag,
                x,
                y + 0.5
            );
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

        updatePaddles(delta);

        Matter.Engine.update(
            engine,
            Math.max(8, delta)
        );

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

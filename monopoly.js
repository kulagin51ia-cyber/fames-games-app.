
/* =========================================
   FAMES EMPIRE
   Local prototype — 2 players
========================================= */

(() => {
    "use strict";

    const tg = window.Telegram?.WebApp;

    if (tg) {
        tg.ready();
        tg.expand();
        tg.setHeaderColor("#080A09");
        tg.setBackgroundColor("#080A09");
    }

    // =====================================
    // PLAYERS
    // =====================================

    const players = [
        {
            id: 0,
            name: "Игрок 1",
            money: 1500,
            position: 0,
            color: "#00C878",
            emoji: "👑",
            jailed: false,
            jailTurns: 0,
            chillVisits: 0,
            properties: []
        },
        {
            id: 1,
            name: "Игрок 2",
            money: 1500,
            position: 0,
            color: "#5B91FF",
            emoji: "🎩",
            jailed: false,
            jailTurns: 0,
            chillVisits: 0,
            properties: []
        }
    ];

    let currentPlayerIndex = 0;
    let hasRolled = false;
    let pendingPurchase = null;
    let gameStarted = true;
    let rolling = false;

    const propertyOwners = {};

    // =====================================
    // ELEMENTS
    // =====================================

    const elements = {
        board: document.getElementById("gameBoard"),
        playersList: document.getElementById("playersList"),
        boardTokens: document.getElementById("boardTokens"),

        gameStatus: document.getElementById("gameStatus"),
        roomCode: document.getElementById("roomCode"),
        playersCount: document.getElementById("playersCount"),

        currentPlayerName: document.getElementById("currentPlayerName"),
        currentPlayerMoney: document.getElementById("currentPlayerMoney"),

        diceOne: document.getElementById("diceOne"),
        diceTwo: document.getElementById("diceTwo"),
        diceTotal: document.getElementById("diceTotal"),

        rollButton: document.getElementById("rollDiceButton"),
        buyButton: document.getElementById("buyButton"),
        endTurnButton: document.getElementById("endTurnButton"),

        gameMessage: document.getElementById("gameMessage"),

        propertyPanel: document.getElementById("propertyPanel"),
        propertyName: document.getElementById("propertyName"),
        propertyPrice: document.getElementById("propertyPrice"),
        propertyOwner: document.getElementById("propertyOwner"),

        backButton: document.getElementById("backButton"),
        menuButton: document.getElementById("menuButton")
    };

    // =====================================
    // BOARD DATA
    // =====================================

    const cityData = {
        1: { name: "Cairo", price: 50, group: "brown" },
        3: { name: "New Delhi", price: 50, group: "brown" },

        6: { name: "Jakarta", price: 75, group: "light-blue" },
        8: { name: "Manila", price: 75, group: "light-blue" },
        9: { name: "Bangkok", price: 100, group: "light-blue" },

        11: { name: "Istanbul", price: 100, group: "pink" },
        13: { name: "Mexico City", price: 100, group: "pink" },
        14: { name: "Buenos Aires", price: 125, group: "pink" },

        16: { name: "Moscow", price: 125, group: "orange" },
        18: { name: "Saint Petersburg", price: 125, group: "orange" },
        19: { name: "Rome", price: 150, group: "orange" },

        21: { name: "Madrid", price: 175, group: "red" },
        23: { name: "Warsaw", price: 175, group: "red" },
        24: { name: "Beijing", price: 200, group: "red" },

        26: { name: "Seoul", price: 225, group: "yellow" },
        27: { name: "Tokyo", price: 225, group: "yellow" },
        29: { name: "Amsterdam", price: 250, group: "yellow" },

        31: { name: "Paris", price: 300, group: "green" },
        32: { name: "Dubai", price: 350, group: "green" },
        34: { name: "London", price: 400, group: "green" },

        37: { name: "New York", price: 500, group: "dark-blue" },
        39: { name: "Singapore", price: 600, group: "dark-blue" }
    };

    // =====================================
    // HELPERS
    // =====================================

    const currentPlayer = () => players[currentPlayerIndex];

    const formatMoney = amount => `${amount.toLocaleString("ru-RU")} £`;

    function setMessage(message) {
        elements.gameMessage.textContent = message;
    }

    function getTile(position) {
        return document.querySelector(`[data-space="${position}"]`);
    }

    function randomNumber(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function updateStatus() {
        elements.gameStatus.textContent = "ЛОКАЛЬНАЯ ИГРА";
        elements.roomCode.textContent = "LOCAL";
        elements.playersCount.textContent = `${players.length} / 4`;
    }

    // =====================================
    // PLAYERS UI
    // =====================================

    function renderPlayers() {
        elements.playersList.innerHTML = "";

        players.forEach((player, index) => {
            const card = document.createElement("div");

            card.className =
                "player-card" +
                (index === currentPlayerIndex ? " active-player" : "");

            const avatar = document.createElement("div");
            avatar.className = "player-avatar";
            avatar.textContent = player.emoji;

            const info = document.createElement("div");
            info.className = "player-info";

            const name = document.createElement("strong");
            name.className = "player-name";
            name.textContent = player.name;

            const money = document.createElement("span");
            money.className = "player-money";
            money.textContent = formatMoney(player.money);

            info.append(name, money);

            card.append(avatar, info);

            if (index === currentPlayerIndex) {
                const badge = document.createElement("span");
                badge.className = "player-turn";
                badge.textContent = "ХОД";
                card.appendChild(badge);
            }

            elements.playersList.appendChild(card);
        });

        elements.currentPlayerName.textContent = currentPlayer().name;
        elements.currentPlayerMoney.textContent =
            formatMoney(currentPlayer().money);
    }

    // =====================================
    // PLAYER TOKENS
    // =====================================

    function renderTokens() {
        document.querySelectorAll(".player-token").forEach(token => {
            token.remove();
        });

        players.forEach(player => {
            const tile = getTile(player.position);

            if (!tile) return;

            const token = document.createElement("span");

            token.className = "token player-token";
            token.style.background = player.color;
            token.style.position = "absolute";
            token.style.right = `${3 + player.id * 13}px`;
            token.style.bottom = "3px";
            token.style.zIndex = "5";
            token.title = player.name;

            tile.appendChild(token);
        });

        elements.boardTokens.innerHTML = "";

        players.forEach(player => {
            const token = document.createElement("span");
            token.className = "token";
            token.style.background = player.color;
            token.title = `${player.name}: ${player.position}`;

            elements.boardTokens.appendChild(token);
        });
    }

    // =====================================
    // PROPERTY PANEL
    // =====================================

    function showProperty(position) {
        const city = cityData[position];

        if (!city) {
            elements.propertyPanel.hidden = true;
            return;
        }

        elements.propertyPanel.hidden = false;
        elements.propertyName.textContent = city.name.toUpperCase();
        elements.propertyPrice.textContent = formatMoney(city.price);

        if (propertyOwners[position] !== undefined) {
            const owner = players[propertyOwners[position]];

            elements.propertyOwner.textContent =
                `Владелец: ${owner.name}`;
        } else {
            elements.propertyOwner.textContent = "Свободный город";
        }
    }

    function updateBoardProperties() {
        Object.keys(cityData).forEach(position => {
            const tile = getTile(Number(position));
            if (!tile) return;

            const owner = propertyOwners[position];

            tile.style.boxShadow = "none";

            if (owner !== undefined) {
                tile.style.boxShadow =
                    `inset 0 0 0 2px ${players[owner].color}`;
            }
        });
    }

    // =====================================
    // DICE
    // =====================================

    function rollDice() {
        return [randomNumber(1, 6), randomNumber(1, 6)];
    }

    async function animateDice(first, second) {
        rolling = true;
        elements.rollButton.disabled = true;

        for (let i = 0; i < 7; i++) {
            elements.diceOne.textContent = randomNumber(1, 6);
            elements.diceTwo.textContent = randomNumber(1, 6);

            await new Promise(resolve => setTimeout(resolve, 65));
        }

        elements.diceOne.textContent = first;
        elements.diceTwo.textContent = second;
        elements.diceTotal.textContent = `ИТОГО: ${first + second}`;

        rolling = false;
        elements.rollButton.disabled = false;
    }

    // =====================================
    // MOVEMENT
    // =====================================

    async function movePlayer(steps) {
        const player = currentPlayer();

        for (let i = 0; i < steps; i++) {
            player.position = (player.position + 1) % 40;

            if (player.position === 0) {
                player.money += 200;
                setMessage(`${player.name} прошёл GO и получил 200 £!`);
            }

            renderTokens();

            await new Promise(resolve => setTimeout(resolve, 180));
        }

        await resolveTile();
    }

    // =====================================
    // TILE EVENTS
    // =====================================

    async function resolveTile() {
        const player = currentPlayer();
        const position = player.position;

        pendingPurchase = null;
        elements.buyButton.disabled = true;

        showProperty(position);

        // GO
        if (position === 0) {
            setMessage(`${player.name} остановился на GO.`);
            finishRoll();
            return;
        }

        // FREE PARKING
        if (position === 20) {
            setMessage("FREE PARKING. Здесь можно спокойно отдохнуть.");
            finishRoll();
            return;
        }

        // JAIL
        if (position === 30) {
            sendToJail("Ты попал прямо в JAIL!");
            return;
        }

        // CHILL / JAIL
        if (position === 10) {
            player.chillVisits++;

            if (player.chillVisits % 2 === 0) {
                sendToJail("В этот раз CHILL отправляет тебя в JAIL!");
            } else {
                setMessage("CHILL! Первый визит — отдых.");
                finishRoll();
            }

            return;
        }

        // CITY
        if (cityData[position]) {
            await resolveCity(position);
            return;
        }

        // MONEY
        const tile = getTile(position);

        if (tile?.dataset.type === "money") {
            const reward = randomNumber(50, 500);

            player.money += reward;

            setMessage(
                `Денежная карта! Ты получил ${formatMoney(reward)}.`
            );

            finishRoll();
            return;
        }

        // QUESTION
        if (tile?.dataset.type === "question") {
            resolveQuestion();
            return;
        }

        finishRoll();
    }

    // =====================================
    // CITY
    // =====================================

    async function resolveCity(position) {
        const player = currentPlayer();
        const city = cityData[position];
        const ownerIndex = propertyOwners[position];

        if (ownerIndex === undefined) {
            pendingPurchase = position;

            elements.buyButton.disabled =
                player.money < city.price;

            setMessage(
                `${city.name}: свободный город. Цена — ${formatMoney(city.price)}.`
            );

            return;
        }

        if (ownerIndex === player.id) {
            setMessage(`Ты находишься в своём городе ${city.name}.`);
            finishRoll();
            return;
        }

        const owner = players[ownerIndex];
        const rent = Math.max(10, Math.round(city.price * 0.1));

        if (player.money >= rent) {
            player.money -= rent;
            owner.money += rent;

            setMessage(
                `${city.name} принадлежит ${owner.name}. ` +
                `Ты заплатил аренду ${formatMoney(rent)}.`
            );
        } else {
            setMessage(
                `Недостаточно денег для оплаты аренды ${formatMoney(rent)}.`
            );
        }

        renderPlayers();
        finishRoll();
    }

    // =====================================
    // BUY CITY
    // =====================================

    function buyCity() {
        if (pendingPurchase === null) return;

        const player = currentPlayer();
        const position = pendingPurchase;
        const city = cityData[position];

        if (!city || propertyOwners[position] !== undefined) return;

        if (player.money < city.price) {
            setMessage("Недостаточно денег для покупки.");
            return;
        }

        player.money -= city.price;
        player.properties.push(position);

        propertyOwners[position] = player.id;

        pendingPurchase = null;

        elements.buyButton.disabled = true;

        setMessage(
            `Поздравляем! ${city.name} теперь принадлежит ${player.name}.`
        );

        showProperty(position);
        updateBoardProperties();
        renderPlayers();

        finishRoll();
    }

    // =====================================
    // QUESTION CARDS
    // TEMPORARY TEST EVENTS
    // =====================================

    function resolveQuestion() {
        const player = currentPlayer();

        const events = [
            {
                text: "Неожиданная прибыль! +100 £",
                action: () => player.money += 100
            },
            {
                text: "Оплати обслуживание. -100 £",
                action: () => player.money -= 100
            },
            {
                text: "Бонус от партнёров! +150 £",
                action: () => player.money += 150
            },
            {
                text: "Штраф за нарушение правил. -50 £",
                action: () => player.money -= 50
            },
            {
                text: "Продвижение! Перемещение в Singapore.",
                action: async () => {
                    const destination = 39;

                    if (player.position > destination) {
                        player.money += 200;
                    }

                    player.position = destination;
                    renderTokens();

                    await resolveCity(destination);
                }
            }
        ];

        const event = events[randomNumber(0, events.length - 1)];

        const result = event.action();

        if (result instanceof Promise) {
            result.then(() => {
                renderPlayers();
                showProperty(player.position);
            });

            return;
        }

        renderPlayers();

        setMessage(`Карта события: ${event.text}`);

        finishRoll();
    }

    // =====================================
    // JAIL
    // =====================================

    function sendToJail(message) {
        const player = currentPlayer();

        player.jailed = true;
        player.jailTurns = 3;

        pendingPurchase = null;

        elements.buyButton.disabled = true;

        setMessage(
            `${message} Нужно заплатить 300 £ или пропустить 3 хода.`
        );

        finishRoll();
    }

    function tryPayJail() {
        const player = currentPlayer();

        if (!player.jailed) return false;

        if (player.money < 300) {
            setMessage("Недостаточно денег для выхода из JAIL.");
            return true;
        }

        player.money -= 300;
        player.jailed = false;
        player.jailTurns = 0;

        renderPlayers();

        setMessage("Ты заплатил 300 £ и вышел из JAIL.");

        return true;
    }

    function skipJailTurn() {
        const player = currentPlayer();

        player.jailTurns--;

        if (player.jailTurns <= 0) {
            player.jailed = false;
            player.jailTurns = 0;

            setMessage("Ты отбыл срок и вышел из JAIL.");
        } else {
            setMessage(
                `Ты пропускаешь ход. Осталось ходов в JAIL: ${player.jailTurns}.`
            );
        }

        renderPlayers();
        nextTurn();
    }

    // =====================================
    // TURN CONTROL
    // =====================================

    function finishRoll() {
        hasRolled = true;

        elements.rollButton.disabled = false;
        elements.endTurnButton.disabled = false;

        renderPlayers();
    }

    function nextTurn() {
        currentPlayerIndex =
            (currentPlayerIndex + 1) % players.length;

        hasRolled = false;
        pendingPurchase = null;

        elements.buyButton.disabled = true;
        elements.endTurnButton.disabled = true;

        elements.diceOne.textContent = "?";
        elements.diceTwo.textContent = "?";
        elements.diceTotal.textContent = "БРОСЬ КУБИКИ";

        elements.propertyPanel.hidden = true;

        const player = currentPlayer();

        if (player.jailed) {
            elements.rollButton.textContent = "💰 ВЫЙТИ ЗА 300 £";
            setMessage(
                `${player.name} находится в JAIL. Можно заплатить 300 £ или пропустить ход.`
            );
        } else {
            elements.rollButton.innerHTML =
                "<span>🎲</span> БРОСИТЬ КУБИКИ";

            setMessage(`Ход игрока: ${player.name}.`);
        }

        renderPlayers();
        renderTokens();
    }

    async function handleRoll() {
        if (!gameStarted || rolling || hasRolled) return;

        const player = currentPlayer();

        if (player.jailed) {
            tryPayJail();
            return;
        }

        const [first, second] = rollDice();

        await animateDice(first, second);

        if (rolling) return;

        const total = first + second;

        setMessage(`${player.name} выбросил ${total}.`);

        await movePlayer(total);
    }

    function handleEndTurn() {
        if (rolling) return;

        const player = currentPlayer();

        if (player.jailed && !hasRolled) {
            skipJailTurn();
            return;
        }

        if (!hasRolled) {
            setMessage("Сначала брось кубики.");
            return;
        }

        nextTurn();
    }

    // =====================================
    // BOARD INTERACTION
    // =====================================

    function setupBoardClicks() {
        elements.board.addEventListener("click", event => {
            const tile = event.target.closest(".tile");

            if (!tile) return;

            const position = Number(tile.dataset.space);

            if (cityData[position]) {
                showProperty(position);
            }
        });
    }

    // =====================================
    // BUTTONS
    // =====================================

    elements.rollButton.addEventListener("click", handleRoll);

    elements.buyButton.addEventListener("click", buyCity);

    elements.endTurnButton.addEventListener("click", handleEndTurn);

    elements.backButton.addEventListener("click", () => {
        if (window.history.length > 1) {
            window.history.back();
        } else if (tg) {
            tg.close();
        }
    });

    elements.menuButton.addEventListener("click", () => {
        setMessage(
            "Меню игры будет добавлено в следующей версии."
        );
    });

    // =====================================
    // INITIALIZATION
    // =====================================

    function initializeGame() {
        updateStatus();
        renderPlayers();
        renderTokens();
        updateBoardProperties();
        setupBoardClicks();

        elements.rollButton.disabled = false;
        elements.buyButton.disabled = true;
        elements.endTurnButton.disabled = true;

        elements.diceOne.textContent = "?";
        elements.diceTwo.textContent = "?";
        elements.diceTotal.textContent = "БРОСЬ КУБИКИ";

        setMessage("Игра готова! Ход игрока 1.");

        console.log("FAMES EMPIRE initialized.");
    }

    initializeGame();

})();

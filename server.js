const { Server } = require("ssh2");
const fs = require("fs");
const blessed = require("blessed");
const contrib = require("blessed-contrib");

let WIDTH = 60;
let HEIGHT = 25;

const COLORS = [
    "\x1b[31m",
    "\x1b[32m",
    "\x1b[33m",
    "\x1b[34m",
    "\x1b[35m",
    "\x1b[36m",
    "\x1b[91m", // Bright Red
    "\x1b[92m", // Bright Green
    "\x1b[93m", // Bright Yellow
    "\x1b[94m", // Bright Blue
    "\x1b[95m", // Bright Magenta
    "\x1b[96m"  // Bright Cyan
];

function getAvailableColor() {
    const usedColors = Object.values(players).map(p => p.color);
    const available = COLORS.filter(c => !usedColors.includes(c));
    if (available.length > 0) {
        return available[Math.floor(Math.random() * available.length)];
    }
    // Fallback if all colors are used
    return COLORS[Math.floor(Math.random() * COLORS.length)];
}

const players = {};
const foods = [];
const chat = [];

const MAX_CHAT = 8;

function createSnake() {
    return [
        { x: 10, y: 10 },
        { x: 9, y: 10 },
        { x: 8, y: 10 }
    ];
}

function spawnFood() {

    const target = Math.max(Object.keys(players).length - 1, 1);

    while (foods.length < target) {
        foods.push({
            x: Math.floor(Math.random() * WIDTH),
            y: Math.floor(Math.random() * HEIGHT)
        });
    }

    while (foods.length > target) {
        foods.pop();
    }

}

function addChat(username, msg) {

    chat.push(`${username}: ${msg}`);

    if (chat.length > MAX_CHAT)
        chat.shift();

}

function moveSnake(player) {

    const head = { ...player.snake[0] };

    if (player.direction === "up") head.y--;
    if (player.direction === "down") head.y++;
    if (player.direction === "left") head.x--;
    if (player.direction === "right") head.x++;

    if (head.x < 0) head.x = WIDTH - 1;
    if (head.x >= WIDTH) head.x = 0;
    if (head.y < 0) head.y = HEIGHT - 1;
    if (head.y >= HEIGHT) head.y = 0;

    player.snake.unshift(head);

    let ateFood = false;

    for (let i = 0; i < foods.length; i++) {

        if (foods[i].x === head.x && foods[i].y === head.y) {

            foods.splice(i, 1);
            player.score++;
            ateFood = true;
            break;

        }

    }

    if (!ateFood) player.snake.pop();

    for (let i = 1; i < player.snake.length; i++) {

        if (
            player.snake[i].x === head.x &&
            player.snake[i].y === head.y
        ) {

            player.snake = createSnake();
            player.score = 0;
            player.direction = "right";

        }

    }

}

function createUI(stream) {

    const screen = blessed.screen({
        input: stream,
        output: stream,
        terminal: "xterm",
        smartCSR: true,
        useBCE: true,
        fullUnicode: true
    });

    // enter alternate screen buffer
    screen.program.alternateBuffer();
    screen.program.hideCursor();

    const board = blessed.box({
        parent: screen,
        top: 0,
        left: 0,
        width: '70%',
        height: '80%',
        label: " Snake Arena ",
        border: "line",
        tags: true
    });

    const playersTable = contrib.table({
        parent: screen,
        top: 0,
        left: '70%',
        width: '30%',
        height: '50%',
        label: " Players ",
        columnSpacing: 2,
        columnWidth: [12, 6],
        border: "line"
    });

    const chatLog = contrib.log({
        parent: screen,
        top: '50%',
        left: '70%',
        width: '30%',
        height: '50%',
        label: " Chat ",
        border: "line"
    });

    const chatInput = blessed.textbox({
        parent: screen,
        top: '80%',
        left: 0,
        width: '70%',
        height: '20%',
        label: " Message (Press Ctrl+B) ",
        border: "line",
        inputOnFocus: true
    });

    screen.key(["C-c"], () => stream.end());

    screen.render();   // 🔴 IMPORTANT

    return {
        screen,
        board,
        playersTable,
        chatLog,
        chatInput
    };

}

function renderBoardUI(ui) {

    const grid = Array(HEIGHT).fill(null).map(() => Array(WIDTH).fill(" "));

    foods.forEach(f => {
        if (f.y >= 0 && f.y < HEIGHT && f.x >= 0 && f.x < WIDTH) {
            grid[f.y][f.x] = "*";
        }
    });

    Object.values(players).forEach(p => {
        p.snake.forEach((s, i) => {
            if (s.y >= 0 && s.y < HEIGHT && s.x >= 0 && s.x < WIDTH) {
                // Apply player's color and clear color afterwards to reset format
                grid[s.y][s.x] = p.color + (i === 0 ? "O" : "o") + "\x1b[0m";
            }
        });
    });

    const displayW = Math.max(1, ui.board.width - 2);
    const displayH = Math.max(1, ui.board.height - 2);

    const visibleGrid = grid.slice(0, displayH).map(row => {
        return row.slice(0, displayW).join("");
    });

    ui.board.setContent(visibleGrid.join("\n"));

}

function updatePlayersUI(ui) {

    const sorted = Object.values(players)
        .sort((a, b) => b.score - a.score);

    const rows = sorted.map(p => [
        p.color + p.username + "\x1b[0m",
        p.score.toString()
    ]);

    ui.playersTable.setData({
        headers: ["Name", "Score"],
        data: rows
    });

}

function updateChatUI(ui) {

    ui.chatLog.setContent(chat.join("\n"));

}

function gameTick() {

    const playerVals = Object.values(players);
    if (playerVals.length > 0) {
        let maxW = 20, maxH = 10;
        playerVals.forEach(p => {
            if (p.ui.board.width && p.ui.board.width - 2 > maxW) maxW = p.ui.board.width - 2;
            if (p.ui.board.height && p.ui.board.height - 2 > maxH) maxH = p.ui.board.height - 2;
        });
        WIDTH = maxW;
        HEIGHT = maxH;
    }

    spawnFood();

    Object.values(players).forEach(p => {
        moveSnake(p);
    });

    Object.values(players).forEach(p => {

        try {
            renderBoardUI(p.ui);
            updatePlayersUI(p.ui);
            updateChatUI(p.ui);

            p.ui.screen.render();
        } catch (e) {
            console.error("Render error for player:", e.message);
        }

    });

}

setInterval(gameTick, 120);

const server = new Server(
    { hostKeys: [fs.readFileSync("host.key")] },
    (client) => {

        let username = "";
        const id = Math.random().toString(36).slice(2);

        client.on("error", (err) => console.error("Client error:", err.message));
        client.on("authentication", ctx => ctx.accept());

        client.on("ready", () => {

            client.on("session", accept => {

                const session = accept();

                let cols = 80;
                let rows = 24;

                session.on("pty", (accept, reject, info) => {
                    cols = info.cols;
                    rows = info.rows;
                    accept();
                });

                let stream;
                session.on("window-change", (accept, reject, info) => {
                    cols = info.cols;
                    rows = info.rows;
                    if (stream) {
                        stream.columns = cols;
                        stream.rows = rows;
                        stream.emit("resize");
                    }
                    if (accept) accept();
                });

                session.on("shell", accept => {

                    stream = accept();
                    stream.on("error", (err) => console.error("Stream error:", err.message));
                    stream.columns = cols;
                    stream.rows = rows;
                    stream.isTTY = true;

                    stream.write("\r\nINSTRUCTIONS:\r\n");
                    stream.write("1. Use arrow keys to move\r\n");
                    stream.write("2. Eat food to grow\r\n");
                    stream.write("3. Don't hit yourself\r\n");
                    stream.write("4. Press Ctrl+B to chat\r\n");
                    stream.write("5. Press Ctrl+C to quit\r\n");
                    stream.write("Enter your username: ");

                    let stage = "username";
                    let buffer = "";

                    stream.on("data", (data) => {

                        const char = data.toString();

                        if (stage === "username") {
                            if (char === "\r" || char === "\n") {
                                stream.write("\r\n");
                                const input = buffer.trim();
                                buffer = "";

                                username = input || "Anonymous";

                                stream.write("\x1b[2J\x1b[0f");

                                const ui = createUI(stream);
                                ui.screen.render();

                                ui.screen.key(["C-b"], () => {
                                    ui.chatInput.focus();
                                });

                                ui.chatInput.on("submit", (text) => {

                                    addChat(username, text);

                                    ui.chatInput.clearValue();
                                    ui.screen.render();

                                });

                                ui.screen.key(['up', 'W', 'w'], () => {
                                    if (players[id] && players[id].direction !== 'down') players[id].direction = 'up';
                                });
                                ui.screen.key(['down', 'S', 's'], () => {
                                    if (players[id] && players[id].direction !== 'up') players[id].direction = 'down';
                                });
                                ui.screen.key(['left', 'A', 'a'], () => {
                                    if (players[id] && players[id].direction !== 'right') players[id].direction = 'left';
                                });
                                ui.screen.key(['right', 'D', 'd'], () => {
                                    if (players[id] && players[id].direction !== 'left') players[id].direction = 'right';
                                });

                                players[id] = {
                                    username,
                                    stream,
                                    ui,
                                    snake: createSnake(),
                                    direction: "right",
                                    score: 0,
                                    color: getAvailableColor()
                                };

                                stage = "game";
                            } else if (char === "\x7f" || char === "\b") {
                                if (buffer.length > 0) {
                                    buffer = buffer.slice(0, -1);
                                    stream.write("\b \b");
                                }
                            } else {
                                buffer += char;
                                stream.write(char);
                            }
                            return;
                        }

                    });

                    stream.on("close", () => {
                        if (players[id] && players[id].ui) {
                            try { players[id].ui.screen.destroy(); } catch (e) { }
                        }
                        delete players[id];

                    });

                });

            });

        });

    }
);

server.listen(2222, () => {
    console.log("Snake server running on port 2222");
});
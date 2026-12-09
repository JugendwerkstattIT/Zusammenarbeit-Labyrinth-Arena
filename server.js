const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// --- KONSTANTEN ---
const TILE_SIZE = 50;
const PLAYER_SIZE = 30;
const PLAYER_SPEED = 4;
const BULLET_SPEED = 8;

// 1 = Mauer, 0 = Weg (16x12 Felder = 800x600 Pixel)
const MAP = [
    "1111111111111111",
    "1000010000100001",
    "1011010110101101",
    "1010000000000101",
    "1000110110110001",
    "1110100000010111",
    "1000001111000001",
    "1011100000011101",
    "1000101101100001",
    "1010000000000101",
    "1011010110101101",
    "1111111111111111"
].map(row => row.split('').map(Number));


let players = {};
let bullets = [];
const shapes = ['circle', 'square', 'triangle'];
const colors = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22'];

function hitsWall(x, y, size) {
    const corners = [
        { x: x, y: y },
        { x: x + size, y: y },
        { x: x, y: y + size },
        { x: x + size, y: y + size }
    ];
    for (let c of corners) {
        const col = Math.floor(c.x / TILE_SIZE);
        const row = Math.floor(c.y / TILE_SIZE);
        if (MAP[row] && MAP[row][col] === 1) return true;
    }
    return false;
}

function getFreeSpawn() {
    while (true) {
        const col = Math.floor(Math.random() * 14) + 1;
        const row = Math.floor(Math.random() * 10) + 1;
        if (MAP[row][col] === 0) {
            return { x: col * TILE_SIZE + 10, y: row * TILE_SIZE + 10 };
        }
    }
}

io.on('connection', (socket) => {
    const spawn = getFreeSpawn();
    players[socket.id] = {
        x: spawn.x,
        y: spawn.y,
        dir: 'right',
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        color: colors[Math.floor(Math.random() * colors.length)],
        score: 0,
        inputs: { up: false, down: false, left: false, right: false },
        lastShot: 0
    };

    socket.emit('initMap', { map: MAP, tileSize: TILE_SIZE, playerSize: PLAYER_SIZE });

    socket.on('input', (data) => {
        if (players[socket.id]) players[socket.id].inputs = data;
    });

    socket.on('shoot', () => {
        const p = players[socket.id];
        const now = Date.now();
        if (p && now - p.lastShot > 400) {
            p.lastShot = now;
            let vx = 0, vy = 0;
            if (p.dir === 'up') vy = -BULLET_SPEED;
            if (p.dir === 'down') vy = BULLET_SPEED;
            if (p.dir === 'left') vx = -BULLET_SPEED;
            if (p.dir === 'right') vx = BULLET_SPEED;

            bullets.push({
                owner: socket.id,
                x: p.x + PLAYER_SIZE / 2 - 4,
                y: p.y + PLAYER_SIZE / 2 - 4,
                vx: vx,
                vy: vy
            });
        }
    });

    socket.on('disconnect', () => {
        delete players[socket.id];
    });
});

setInterval(() => {
    for (let id in players) {
        let p = players[id];
        let nextX = p.x;
        let nextY = p.y;

        if (p.inputs.up) { nextY -= PLAYER_SPEED; p.dir = 'up'; }
        if (p.inputs.down) { nextY += PLAYER_SPEED; p.dir = 'down'; }
        if (p.inputs.left) { nextX -= PLAYER_SPEED; p.dir = 'left'; }
        if (p.inputs.right) { nextX += PLAYER_SPEED; p.dir = 'right'; }

        if (!hitsWall(nextX, p.y, PLAYER_SIZE)) p.x = nextX;
        if (!hitsWall(p.x, nextY, PLAYER_SIZE)) p.y = nextY;
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
        let b = bullets[i];
        b.x += b.vx;
        b.y += b.vy;

        // Kugel wird bei Mauerkontakt zerstört (kein Durchschießen möglich)
        if (hitsWall(b.x, b.y, 8)) {
            bullets.splice(i, 1);
            continue;
        }

        for (let id in players) {
            if (id !== b.owner) {
                let p = players[id];
                if (b.x < p.x + PLAYER_SIZE && b.x + 8 > p.x &&
                    b.y < p.y + PLAYER_SIZE && b.y + 8 > p.y) {
                    
                    if (players[b.owner]) players[b.owner].score += 1;
                    const newSpawn = getFreeSpawn();
                    p.x = newSpawn.x;
                    p.y = newSpawn.y;
                    
                    bullets.splice(i, 1);
                    break;
                }
            }
        }
    }

    io.emit('state', { players, bullets });
}, 1000 / 60);

server.listen(3000, () => console.log('Server läuft auf Port 3000'));

import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import { getRandomPokemon } from "./services/pokeApiService.js";

const PORT = process.env.PORT || 3001;
const MIN_PLAYERS = 3;
const ROOM_CODE_LENGTH = 6;
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const app = express();
app.use(cors());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

const rooms = new Map();
const socketToRoom = new Map();

function generateRoomCode() {
  let code;
  do {
    code = Array.from({ length: ROOM_CODE_LENGTH }, () =>
      CHARS[Math.floor(Math.random() * CHARS.length)]
    ).join("");
  } while (rooms.has(code));
  return code;
}

function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function getRoomPlayers(room) {
  return room.players.map((p) => ({
    socketId: p.socketId,
    nickname: p.nickname,
  }));
}

function closeRoom(roomCode, reason) {
  const room = rooms.get(roomCode);
  if (!room) return;
  io.to(roomCode).emit("room-closed", { reason });
  for (const player of room.players) {
    socketToRoom.delete(player.socketId);
  }
  rooms.delete(roomCode);
}

async function startRound(room) {
  const pokemon = await getRandomPokemon();
  room.pokemon = pokemon;

  const impostorIndex = Math.floor(Math.random() * room.players.length);
  const turnOrder = shuffleArray(room.players.map((p) => p.socketId));

  room.turnOrder = turnOrder;
  room.readyForRematch = new Set();

  for (let i = 0; i < room.players.length; i++) {
    const player = room.players[i];
    const isImpostor = i === impostorIndex;
    player.role = isImpostor ? "impostor" : "normal";

    io.to(player.socketId).emit("game-started", {
      role: player.role,
      turnOrder: turnOrder.map((sid) => {
        const p = room.players.find((pl) => pl.socketId === sid);
        return { socketId: sid, nickname: p.nickname };
      }),
      pokemonName: isImpostor ? undefined : pokemon.name,
      sprite: pokemon.sprite,
      clues: isImpostor ? pokemon.clues : undefined,
    });
  }

  room.status = "playing";
}

io.on("connection", (socket) => {
  socket.on("create-room", ({ nickname }, callback) => {
    if (!nickname) return callback?.({ error: "Nickname is required" });

    const roomCode = generateRoomCode();
    const room = {
      code: roomCode,
      host: socket.id,
      players: [{ socketId: socket.id, nickname, role: null }],
      status: "lobby",
      pokemon: null,
      turnOrder: [],
      readyForRematch: new Set(),
    };

    rooms.set(roomCode, room);
    socketToRoom.set(socket.id, roomCode);
    socket.join(roomCode);

    callback?.({ roomCode, players: getRoomPlayers(room) });
  });

  socket.on("join-room", ({ roomCode, nickname }, callback) => {
    if (!nickname) return callback?.({ error: "Nickname is required" });

    const room = rooms.get(roomCode);
    if (!room) return callback?.({ error: "Room not found" });
    if (room.status !== "lobby")
      return callback?.({ error: "Game already started" });

    room.players.push({ socketId: socket.id, nickname, role: null });
    socketToRoom.set(socket.id, roomCode);
    socket.join(roomCode);

    callback?.({ roomCode, players: getRoomPlayers(room) });
    socket.to(roomCode).emit("player-joined", { nickname, socketId: socket.id });
  });

  socket.on("start-game", async (callback) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);

    if (!room) return callback?.({ error: "Room not found" });
    if (room.host !== socket.id)
      return callback?.({ error: "Only the host can start" });
    if (room.players.length < MIN_PLAYERS)
      return callback?.({ error: `Need at least ${MIN_PLAYERS} players` });

    try {
      await startRound(room);
      callback?.({ ok: true });
    } catch (err) {
      callback?.({ error: "Failed to fetch Pokémon data" });
    }
  });

  socket.on("rematch", (callback) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);

    if (!room) return callback?.({ error: "Room not found" });

    room.readyForRematch.add(socket.id);

    if (room.readyForRematch.size === room.players.length) {
      startRound(room)
        .then(() => callback?.({ ok: true }))
        .catch(() => callback?.({ error: "Failed to start new round" }));
    } else {
      io.to(roomCode).emit("waiting-rematch", {
        ready: room.readyForRematch.size,
        total: room.players.length,
      });
      callback?.({ ok: true, waiting: true });
    }
  });

  socket.on("exit-room", () => {
    const roomCode = socketToRoom.get(socket.id);
    if (!roomCode) return;

    const room = rooms.get(roomCode);
    if (!room) return;

    if (room.host === socket.id) {
      closeRoom(roomCode, "Host left");
    } else {
      room.players = room.players.filter((p) => p.socketId !== socket.id);
      socketToRoom.delete(socket.id);
      socket.leave(roomCode);
      io.to(roomCode).emit("player-left", {
        socketId: socket.id,
        players: getRoomPlayers(room),
      });
    }
  });

  socket.on("disconnect", () => {
    const roomCode = socketToRoom.get(socket.id);
    if (!roomCode) return;

    const room = rooms.get(roomCode);
    if (!room) return;

    if (room.host === socket.id) {
      closeRoom(roomCode, "Host disconnected");
    } else {
      room.players = room.players.filter((p) => p.socketId !== socket.id);
      socketToRoom.delete(socket.id);
      io.to(roomCode).emit("player-left", {
        socketId: socket.id,
        players: getRoomPlayers(room),
      });
    }
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", rooms: rooms.size });
});

httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

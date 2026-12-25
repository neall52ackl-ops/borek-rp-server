
const http = require("http");
const { WebSocketServer } = require("ws");

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("BOREK RP ONLINE SERVER OK");
});

const wss = new WebSocketServer({ server });
const rooms = new Map();
const clients = new Map();

function send(ws, data) {
  if (ws.readyState === 1) ws.send(JSON.stringify(data));
}

function broadcast(room, data) {
  for (const player of room.players.values()) {
    send(player.ws, data);
  }
}

function roomInfo(room) {
  return {
    code: room.code,
    players: [...room.players.values()].map(p => ({
      id: p.id,
      name: p.name
    }))
  };
}

function leaveRoom(ws) {
  const player = clients.get(ws);
  if (!player || !player.room) return;

  const room = rooms.get(player.room);
  if (room) {
    room.players.delete(player.id);
    broadcast(room, { type: "roomUpdate", room: roomInfo(room) });
    if (room.players.size === 0) rooms.delete(room.code);
  }

  player.room = null;
}

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = Array.from({ length: 6 }, () =>
      chars[Math.floor(Math.random() * chars.length)]
    ).join("");
  } while (rooms.has(code));
  return code;
}

wss.on("connection", ws => {
  const player = {
    id: Math.random().toString(36).slice(2, 11),
    name: "Oyuncu",
    room: null,
    ws
  };

  clients.set(ws, player);
  send(ws, { type: "connected", id: player.id });

  ws.on("message", raw => {
    if (raw.length > 4096) return;

    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return send(ws, { type: "error", message: "Geçersiz mesaj." });
    }

    if (msg.type === "setName") {
      player.name = String(msg.name || "Oyuncu")
        .trim().replace(/[<>]/g, "").slice(0, 18) || "Oyuncu";
      return send(ws, { type: "nameSet", name: player.name });
    }

    if (msg.type === "createRoom") {
      leaveRoom(ws);
      const code = makeCode();
      const room = { code, players: new Map() };
      rooms.set(code, room);
      player.room = code;
      room.players.set(player.id, player);
      send(ws, { type: "roomJoined", room: roomInfo(room) });
      return broadcast(room, { type: "roomUpdate", room: roomInfo(room) });
    }

    if (msg.type === "joinRoom") {
      const code = String(msg.code || "").trim().toUpperCase();
      const room = rooms.get(code);

      if (!room) {
        return send(ws, { type: "error", message: "Bu oda bulunamadı." });
      }
      if (room.players.size >= 4) {
        return send(ws, { type: "error", message: "Oda dolu." });
      }

      leaveRoom(ws);
      player.room = code;
      room.players.set(player.id, player);
      send(ws, { type: "roomJoined", room: roomInfo(room) });
      return broadcast(room, { type: "roomUpdate", room: roomInfo(room) });
    }

    if (msg.type === "listRooms") {
      return send(ws, {
        type: "roomList",
        rooms: [...rooms.values()].map(room => ({
          code: room.code,
          count: room.players.size
        }))
      });
    }

    if (msg.type === "chat") {
      const room = rooms.get(player.room);
      if (!room) return;
      const text = String(msg.text || "").trim().slice(0, 300);
      if (!text) return;
      return broadcast(room, {
        type: "chat",
        name: player.name,
        text
      });
    }

    if (msg.type === "leaveRoom") {
      leaveRoom(ws);
      send(ws, { type: "leftRoom" });
    }
  });

  ws.on("close", () => {
    leaveRoom(ws);
    clients.delete(ws);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log("BOREK RP server running on port " + PORT);
});

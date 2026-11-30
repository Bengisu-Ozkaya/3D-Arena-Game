import json
import uuid
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI()

# Aktif WebSocket bağlantılarını ve oyuncu verilerini tutan sözlükler (Dictionary)
connections: dict[str, WebSocket] = {}
players: dict[str, dict] = {}


async def broadcast(message: dict, exclude_id: str | None = None):
    """Odadaki tüm oyunculara (gönderen hariç) mesaj yayınlar."""
    data = json.dumps(message)
    for pid, ws in list(connections.items()):
        if pid != exclude_id:
            await ws.send_text(data)


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    # 1. Bağlantıyı kabul et ve oyuncuya rastgele kısa bir ID ver
    await websocket.accept()
    player_id = str(uuid.uuid4())[:8]

    connections[player_id] = websocket
    players[player_id] = {
        "id": player_id,
        "x": 0,
        "y": 0.9,
        "z": 25,
        "rotY": 0,
        "crouch": False,
        "hp": 100,
    }

    # 2. Yeni giren oyuncuya kendi ID'sini ve odadaki mevcut oyuncuları gönder
    await websocket.send_text(json.dumps({
        "type": "init",
        "id": player_id,
        "players": players,
    }))

    # 3. Odadaki diğer oyunculara "Yeni biri katıldı!" haberi gönder
    await broadcast({
        "type": "player_joined",
        "player": players[player_id],
    }, exclude_id=player_id)

    try:
        # 4. Oyuncudan gelen hareket ve atış mesajlarını sürekli dinle
        while True:
            raw_data = await websocket.receive_text()
            msg = json.loads(raw_data)

            if msg["type"] == "move":
                # Oyuncunun konumunu güncelle ve diğerlerine yayınla
                p = players[player_id]
                p["x"] = msg["x"]
                p["y"] = msg["y"]
                p["z"] = msg["z"]
                p["rotY"] = msg.get("rotY", 0)
                p["crouch"] = msg.get("crouch", False)

                await broadcast({
                    "type": "player_moved",
                    "player": p,
                }, exclude_id=player_id)

            elif msg["type"] == "shoot":
                # Bir oyuncu ateş ettiğinde lazerin başlangıç ve bitiş noktasını diğerlerine yayınla!
                await broadcast({
                    "type": "player_shot",
                    "id": player_id,
                    "start": msg["start"],
                    "end": msg["end"],
                    "normal": msg.get("normal"),
                }, exclude_id=player_id)
    

    except WebSocketDisconnect:
        # 5. Oyuncu çıkarsa listeden sil ve diğerlerine haber ver
        connections.pop(player_id, None)
        players.pop(player_id, None)
        await broadcast({
            "type": "player_left",
            "id": player_id,
        })
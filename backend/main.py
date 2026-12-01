import json
import uuid
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
import random
import asyncio

# Haritadaki güvenli doğma noktaları (Siperlerle çakışmaz)
SPAWN_POINTS = [
    (-22, 0.9, -22), (22, 0.9, -22),
    (-22, 0.9, 22),  (22, 0.9, 22),
    (0, 0.9, 25),    (0, 0.9, -25),
]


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


async def respawn_player(player_id: str):
    """3 saniye bekleyip oyuncuyu yeni bir köşede yeniden doğurur."""
    await asyncio.sleep(3)
    if player_id not in players:
        return  # Oyuncu 3 saniye içinde oyundan çıktıysa iptal et

    new_spawn = random.choice(SPAWN_POINTS)
    p = players[player_id]
    p["hp"] = 100
    p["x"], p["y"], p["z"] = new_spawn

    await broadcast({
        "type": "player_respawned",
        "id": player_id,
        "spawn": {"x": new_spawn[0], "y": new_spawn[1], "z": new_spawn[2]},
    })


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    # 1. Bağlantıyı kabul et ve oyuncuya rastgele kısa bir ID ver
    await websocket.accept()
    player_id = str(uuid.uuid4())[:8]

    connections[player_id] = websocket
    spawn = random.choice(SPAWN_POINTS)
    players[player_id] = {
        "id": player_id,
        "x": spawn[0],
        "y": spawn[1],
        "z": spawn[2],
        "rotY": 0,
        "crouch": False,
        "hp": 100,
         "kills": 0,
        "deaths": 0,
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
            
            elif msg["type"] == "hit":
                target_id = msg.get("targetId")
                target = players.get(target_id)
                if not target or target["hp"] <= 0:
                    continue

                # Her mermi 25 hasar vurur (4 mermide ölür)
                target["hp"] -= 25

                if target["hp"] <= 0:
                    target["hp"] = 0
                    players[player_id]["kills"] += 1
                    target["deaths"] += 1

                    await broadcast({
                        "type": "player_killed",
                        "killerId": player_id,
                        "victimId": target_id,
                        "players": players,
                    })

                    # Diğer oyuncuları dondurmadan arka planda 3 saniyelik respawn başlat!
                    asyncio.create_task(respawn_player(target_id))
                else:
                    # Sadece hasar aldı (henüz ölmedi)
                    await broadcast({
                        "type": "player_damaged",
                        "targetId": target_id,
                        "attackerId": player_id,
                        "hp": target["hp"],
                    })

   
    

    except WebSocketDisconnect:
        # 5. Oyuncu çıkarsa listeden sil ve diğerlerine haber ver
        connections.pop(player_id, None)
        players.pop(player_id, None)
        await broadcast({
            "type": "player_left",
            "id": player_id,
        })
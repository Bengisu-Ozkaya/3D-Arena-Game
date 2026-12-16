import asyncio
import json
import random
import time
import uuid
from pathlib import Path
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

# Haritadaki takım doğma noktaları (18m genişliğindeki yüksek turkuaz siperlerin arkasında)
TEAM_SPAWNS = {
    "red": [(-6, 0.9, -25), (0, 0.9, -25), (6, 0.9, -25), (-3, 0.9, -28), (3, 0.9, -28)],
    "blue": [(-6, 0.9, 25), (0, 0.9, 25), (6, 0.9, 25), (-3, 0.9, 28), (3, 0.9, 28)],
}

ROOM_ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
ALLOWED_TARGET_SCORES = (5, 50, 100, 150, 200, 250)

# Sunucu yetkili silah hasar ve maksimum saçma tablosu: (gövde_hasarı, kafa_hasarı, max_pellet)
WEAPON_STATS = {
    "rifle": (25, 50, 1),
    "shotgun": (12, 18, 7),
    "sniper": (50, 100, 1),
}

#Quick Chat
ALLOWED_QUICK_CHATS = (
    "Güzel Atış! 🔥",
    "Yardım Lazım! 🆘",
    "Ortaya Gel! 🎯",
    "İyi Oyun! 🤝",
    "Haydi Başlayalım! 🚀",
    "Hazırım! ✅",
    "Bekleyin! ⏳",
    "Takım Değişelim 🔄",
)

# Haritadaki simetrik toplanabilir Can (+30 HP) ve Cephane (+30 Mermi) kutuları
PICKUP_SPAWNS = (
    {"id": "health_center", "kind": "health", "x": 0.0, "y": 0.55, "z": 0.0, "amount": 30, "respawn": 15},
    {"id": "health_north", "kind": "health", "x": 0.0, "y": 0.55, "z": -11.0, "amount": 30, "respawn": 15},
    {"id": "health_south", "kind": "health", "x": 0.0, "y": 0.55, "z": 11.0, "amount": 30, "respawn": 15},
    {"id": "ammo_west", "kind": "ammo", "x": -16.0, "y": 0.55, "z": 0.0, "amount": 30, "respawn": 12},
    {"id": "ammo_east", "kind": "ammo", "x": 16.0, "y": 0.55, "z": 0.0, "amount": 30, "respawn": 12},
)


def create_room_pickups() -> dict[str, dict]:
    """Bir oda için başlangıçtaki tüm aktif can/cephane kutularını üretir."""
    return {item["id"]: {**item, "active": True} for item in PICKUP_SPAWNS}

app = FastAPI()

@app.get("/health")
async def health_check():
    """Bulut platformlarının (Cloud Run / Render) sunucu sağlık kontrolü."""
    return {"status": "ok", "rooms": len(rooms), "players": len(players)}

# Aktif WebSocket bağlantıları, oyuncular ve lobi odaları
connections: dict[str, WebSocket] = {}
players: dict[str, dict] = {}
rooms: dict[str, dict] = {}


def generate_room_id() -> str:
    """0/O ve 1/I karışıklığı olmayan benzersiz 5 karakterlik Oda ID üretir."""
    while True:
        room_id = "".join(random.choices(ROOM_ID_CHARS, k=5))
        if room_id not in rooms:
            return room_id


def get_room_payload(room_id: str) -> dict | None:
    """Belirli bir odanın meta bilgilerini ve o odadaki oyuncuları döndürür."""
    room = rooms.get(room_id)
    if not room:
        return None

    room_players = {pid: pl for pid, pl in players.items() if pl.get("room") == room_id}
    return {
        "roomId": room["id"],
        "roomName": room["name"],
        "hostId": room["hostId"],
        "started": room["started"],
        "targetScore": room["targetScore"],
        "winner": room["winner"],
        "scores": room["scores"],
        "players": room_players,
        "pickups": list(room.get("pickups", {}).values()),
    }


async def send_personal(websocket: WebSocket, message: dict):
    """Tek bir oyuncuya güvenli şekilde JSON mesajı gönderir."""
    try:
        await websocket.send_text(json.dumps(message))
    except Exception:
        pass


async def broadcast(message: dict, exclude_id: str | None = None, room: str | None = None):
    """Sadece aynı odadaki (room) oyunculara mesaj yayınlar."""
    data = json.dumps(message)
    for pid, ws in list(connections.items()):
        if pid == exclude_id:
            continue
        if room is not None and players.get(pid, {}).get("room") != room:
            continue
        try:
            await ws.send_text(data)
        except Exception:
            pass


async def remove_player_from_room(player_id: str):
    """Oyuncuyu bulunduğu odadan çıkarır, gerekirse kurucuyu devreder veya boş odayı siler."""
    p = players.get(player_id)
    old_room = p.get("room") if p else None
    if not old_room:
        return

    p["room"] = None

    # Odadaki diğer oyunculara ayrılma bildirimini gönder
    await broadcast({"type": "player_left", "id": player_id}, room=old_room)

    remaining = [pid for pid, pl in players.items() if pl.get("room") == old_room]
    if not remaining:
        # Odada kimse kalmadıysa bellekte çöp kalmaması için odayı temizle
        rooms.pop(old_room, None)
        return

    room = rooms.get(old_room)
    if not room:
        return

    # Oda kurucusu ayrıldıysa yetkiyi odadaki bir sonraki oyuncuya devret (Host Migration)
    if room["hostId"] == player_id:
        room["hostId"] = remaining[0]

    payload = get_room_payload(old_room)
    if payload:
        await broadcast({"type": "room_update", **payload}, room=old_room)


async def unlock_room_combat(room_id: str, expected_round: int, delay: int = 10):
    """Maç başlangıcındaki hazırlanma/silah seçimi süresinden sonra çatışmayı açar."""
    await asyncio.sleep(delay)
    room = rooms.get(room_id)
    if not room or not room["started"] or room.get("roundId") != expected_round:
        return
    room["combatReady"] = True


async def respawn_pickup(room_id: str, pickup_id: str, delay: float, expected_round: int):
    """Toplanan can/cephane kutusunu belirli süre sonra haritada yeniden aktifleştirir."""
    await asyncio.sleep(delay)
    room = rooms.get(room_id)
    if not room or not room["started"] or room.get("roundId") != expected_round:
        return
    pickup = room.get("pickups", {}).get(pickup_id)
    if not pickup or pickup["active"]:
        return
    pickup["active"] = True
    await broadcast({
        "type": "pickup_respawned",
        "pickupId": pickup_id,
    }, room=room_id)


async def respawn_player(player_id: str, expected_room: str):
    """3 saniye bekleyip oyuncuyu kendi takımının bölgesinde yeniden doğurur."""
    await asyncio.sleep(3)
    p = players.get(player_id)
    room = rooms.get(expected_room)
    if not p or not room or not room["started"] or p.get("room") != expected_room or p["hp"] > 0:
        return

    team = p.get("team", "red")
    new_spawn = random.choice(TEAM_SPAWNS.get(team, TEAM_SPAWNS["red"]))
    p["hp"] = 100
    p["invulnerableUntil"] = time.monotonic() + 3.0
    p["x"], p["y"], p["z"] = new_spawn
    p["rotY"] = 3.14159 if team == "red" else 0

    await broadcast({
        "type": "player_respawned",
        "id": player_id,
        "team": team,
        "spawn": {"x": new_spawn[0], "y": new_spawn[1], "z": new_spawn[2]},
        "spawnProtection": 3,
    }, room=expected_room)


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    # 1. Bağlantıyı kabul et ve oyuncuya rastgele kısa bir ID ver
    await websocket.accept()
    player_id = str(uuid.uuid4())[:8]

    connections[player_id] = websocket
    players[player_id] = {
        "id": player_id,
        "name": f"Oyuncu-{player_id[:4]}",
        "room": None,
        "team": "red",
        "x": 0,
        "y": 0.9,
        "z": 25,
        "rotY": 0,
        "crouch": False,
        "hp": 100,
        "invulnerableUntil": 0.0,
        "kills": 0,
        "deaths": 0,
        "weapon": "rifle",
    }

    # 2. Bağlanan oyuncuya kendi ID'sini gönder (henüz bir odada değil)
    await send_personal(websocket, {
        "type": "init",
        "id": player_id,
    })

    try:
        # 3. Oyuncudan gelen lobi, hareket ve çatışma mesajlarını dinle
        while True:
            raw_data = await websocket.receive_text()
            msg = json.loads(raw_data)
            msg_type = msg.get("type")

            if msg_type == "create_room":
                nickname = (msg.get("nickname") or "").strip()[:16]
                if not nickname:
                    await send_personal(websocket, {
                        "type": "room_error",
                        "message": "Lütfen bir Oyuncu Adı girin!",
                    })
                    continue

                room_name = (msg.get("roomName") or "").strip()[:24]
                if not room_name:
                    await send_personal(websocket, {
                        "type": "room_error",
                        "message": "Lütfen bir Oda Adı girin!",
                    })
                    continue

                await remove_player_from_room(player_id)

                try:
                    raw_target = int(msg.get("targetScore", 50))
                except (TypeError, ValueError):
                    raw_target = 50
                target_score = raw_target if raw_target in ALLOWED_TARGET_SCORES else 50

                p = players[player_id]
                room_id = generate_room_id()

                rooms[room_id] = {
                    "id": room_id,
                    "name": room_name,
                    "hostId": player_id,
                    "started": False,
                    "combatReady": False,
                    "roundId": 0,
                    "targetScore": target_score,
                    "winner": None,
                    "scores": {"red": 0, "blue": 0},
                    "pickups": create_room_pickups(),
                }

                spawn = random.choice(TEAM_SPAWNS["red"])
                p["name"] = nickname
                p["room"] = room_id
                p["team"] = "red"
                p["hp"] = 100
                p["kills"] = 0
                p["deaths"] = 0
                p["x"], p["y"], p["z"] = spawn
                p["rotY"] = 3.14159

                payload = get_room_payload(room_id)
                await send_personal(websocket, {
                    "type": "room_joined",
                    "id": player_id,
                    "player": p,
                    **payload,
                })

            elif msg_type == "join_room":
                nickname = (msg.get("nickname") or "").strip()[:16]
                if not nickname:
                    await send_personal(websocket, {
                        "type": "room_error",
                        "message": "Lütfen bir Oyuncu Adı girin!",
                    })
                    continue

                room_id = (msg.get("roomId") or "").strip().upper()
                if room_id not in rooms:
                    await send_personal(websocket, {
                        "type": "room_error",
                        "message": "Girdiğin Oda ID ile aktif bir oda bulunamadı!",
                    })
                    continue

                await remove_player_from_room(player_id)

                p = players[player_id]

                # Takım sayılarını dengede tutmak için az olan takıma ata
                room_members = [pl for pl in players.values() if pl.get("room") == room_id]
                red_count = sum(1 for pl in room_members if pl["team"] == "red")
                blue_count = sum(1 for pl in room_members if pl["team"] == "blue")
                assigned_team = "blue" if red_count > blue_count else "red"

                spawn = random.choice(TEAM_SPAWNS[assigned_team])
                p["name"] = nickname
                p["room"] = room_id
                p["team"] = assigned_team
                p["hp"] = 100
                p["kills"] = 0
                p["deaths"] = 0
                p["x"], p["y"], p["z"] = spawn
                p["rotY"] = 3.14159 if assigned_team == "red" else 0

                payload = get_room_payload(room_id)
                await send_personal(websocket, {
                    "type": "room_joined",
                    "id": player_id,
                    "player": p,
                    **payload,
                })

                # Odadaki diğer oyunculara hem 3B model hem lobi listesi güncellemesi gönder
                await broadcast({"type": "player_joined", "player": p}, exclude_id=player_id, room=room_id)
                await broadcast({"type": "room_update", **payload}, exclude_id=player_id, room=room_id)

            elif msg_type == "switch_team":
                p = players[player_id]
                room_id = p.get("room")
                room = rooms.get(room_id)
                new_team = msg.get("team")
                if not room or room["started"] or new_team not in ("red", "blue"):
                    continue
                if p["team"] == new_team:
                    continue

                spawn = random.choice(TEAM_SPAWNS[new_team])
                p["team"] = new_team
                p["hp"] = 100
                p["x"], p["y"], p["z"] = spawn
                p["rotY"] = 3.14159 if new_team == "red" else 0

                await broadcast({"type": "team_switched", "player": p}, room=room_id)
                payload = get_room_payload(room_id)
                if payload:
                    await broadcast({"type": "room_update", **payload}, room=room_id)

            elif msg_type == "update_target_score":
                p = players[player_id]
                room_id = p.get("room")
                room = rooms.get(room_id)
                if not room or room["hostId"] != player_id or room["started"]:
                    continue
                try:
                    new_target = int(msg.get("targetScore", 50))
                except (TypeError, ValueError):
                    continue
                if new_target not in ALLOWED_TARGET_SCORES or room["targetScore"] == new_target:
                    continue

                room["targetScore"] = new_target
                payload = get_room_payload(room_id)
                if payload:
                    await broadcast({"type": "room_update", **payload}, room=room_id)

            elif msg_type == "start_game":
                p = players[player_id]
                room_id = p.get("room")
                room = rooms.get(room_id)
                # Sadece oda kurucusu (hostId) maçı başlatabilir!
                if not room or room["hostId"] != player_id:
                    continue

                room["started"] = True
                room["combatReady"] = False
                room["roundId"] = room.get("roundId", 0) + 1
                room["winner"] = None
                room["scores"] = {"red": 0, "blue": 0}
                room["pickups"] = create_room_pickups()
                for pl in players.values():
                    if pl.get("room") == room_id:
                        pl["hp"] = 100
                        pl["kills"] = 0
                        pl["deaths"] = 0
                        spawn = random.choice(TEAM_SPAWNS[pl["team"]])
                        pl["x"], pl["y"], pl["z"] = spawn
                        pl["rotY"] = 3.14159 if pl["team"] == "red" else 0

                payload = get_room_payload(room_id)
                if payload:
                    await broadcast({"type": "game_started", "countdown": 5, **payload}, room=room_id)
                asyncio.create_task(unlock_room_combat(room_id, room["roundId"], 5))

            elif msg_type == "ping":
                await send_personal(websocket, {
                    "type": "pong",
                    "ts": msg.get("ts"),
                })

            elif msg_type == "leave_room":
                await remove_player_from_room(player_id)

            elif msg_type == "move":
                p = players[player_id]
                room_id = p.get("room")
                if not room_id:
                    continue

                p["x"] = msg["x"]
                p["y"] = msg["y"]
                p["z"] = msg["z"]
                p["rotY"] = msg.get("rotY", 0)
                p["crouch"] = msg.get("crouch", False)

                await broadcast({
                    "type": "player_moved",
                    "player": p,
                }, exclude_id=player_id, room=room_id)

            elif msg_type == "shoot":
                room_id = players[player_id].get("room")
                if not room_id:
                    continue

                await broadcast({
                    "type": "player_shot",
                    "id": player_id,
                    "weapon": players[player_id].get("weapon", "rifle"),
                    "start": msg["start"],
                    "end": msg["end"],
                    "normal": msg.get("normal"),
                }, exclude_id=player_id, room=room_id)
                
            elif msg_type == "quick_chat":
             p = players[player_id]
             room_id = p.get("room")
             text = msg.get("text")
             if not room_id or text not in ALLOWED_QUICK_CHATS:
                 continue
             await broadcast({
                 "type": "chat_message",
                 "senderId": player_id,
                 "senderName": p["name"],
                 "senderTeam": p["team"],
                 "text": text,
             }, room=room_id)

            elif msg_type == "select_weapon":
                p = players[player_id]
                weapon_id = msg.get("weapon")
                if weapon_id not in WEAPON_STATS:
                    continue
                room = rooms.get(p.get("room"))
                can_switch = (
                    not room
                    or not room["started"]
                    or not room.get("combatReady", False)
                    or p["hp"] <= 0
                    or time.monotonic() < p.get("invulnerableUntil", 0.0)
                )
                if not can_switch:
                    continue
                p["weapon"] = weapon_id

            elif msg_type == "collect_pickup":
                p = players[player_id]
                room_id = p.get("room")
                room = rooms.get(room_id)
                pickup_id = msg.get("pickupId")

                if not room or not room["started"] or not room.get("combatReady", False):
                    continue
                if p["hp"] <= 0:
                    continue

                pickup = room.get("pickups", {}).get(pickup_id)
                if not pickup or not pickup["active"]:
                    continue

                # Sunucu taraflı mesafe doğrulaması (hile / uzaktan toplama koruması)
                dx = p["x"] - pickup["x"]
                dz = p["z"] - pickup["z"]
                if (dx * dx + dz * dz) > 9.0:
                    continue

                if pickup["kind"] == "health":
                    if p["hp"] >= 100:
                        continue
                    p["hp"] = min(100, p["hp"] + pickup["amount"])

                pickup["active"] = False
                await broadcast({
                    "type": "pickup_collected",
                    "pickupId": pickup_id,
                    "playerId": player_id,
                    "kind": pickup["kind"],
                    "amount": pickup["amount"],
                    "hp": p["hp"],
                }, room=room_id)

                asyncio.create_task(
                    respawn_pickup(room_id, pickup_id, pickup["respawn"], room["roundId"])
                )

            elif msg_type == "hit":
                target_id = msg.get("targetId")
                target = players.get(target_id)
                attacker = players[player_id]
                room_id = attacker.get("room")
                room = rooms.get(room_id)

                if not room or not room["started"] or not room.get("combatReady", False):
                    continue
                if not target or target["hp"] <= 0:
                    continue
                if target.get("room") != room_id or target["team"] == attacker["team"]:
                    continue  # Aynı takımdaki arkadaşına (Friendly Fire) hasar verme!
                if time.monotonic() < target.get("invulnerableUntil", 0.0):
                    continue  # Doğduktan sonraki 3 saniye dokunulmazlık (Spawn Protection)!

                weapon_id = attacker.get("weapon", "rifle")
                body_dmg, head_dmg, max_pellets = WEAPON_STATS.get(weapon_id, (25, 50, 1))
                try:
                    raw_count = int(msg.get("count", 1))
                except (TypeError, ValueError):
                    raw_count = 1
                pellet_count = max(1, min(max_pellets, raw_count))

                is_head = bool(msg.get("isHead", False))
                damage = (head_dmg if is_head else body_dmg) * pellet_count
                target["hp"] -= damage

                if target["hp"] <= 0:
                    target["hp"] = 0
                    attacker["kills"] += 1
                    target["deaths"] += 1
                    attacker_team = attacker["team"]
                    room["scores"][attacker_team] += 1

                    room_players = {pid: pl for pid, pl in players.items() if pl.get("room") == room_id}

                    if room["scores"][attacker_team] >= room["targetScore"]:
                        room["started"] = False
                        room["combatReady"] = False
                        room["winner"] = attacker_team
                        await broadcast({
                            "type": "match_ended",
                            "winner": attacker_team,
                            "killerId": player_id,
                            "victimId": target_id,
                            "scores": room["scores"],
                            "targetScore": room["targetScore"],
                            "players": room_players,
                            "isHead": is_head,
                        }, room=room_id)
                    else:
                        await broadcast({
                            "type": "player_killed",
                            "killerId": player_id,
                            "victimId": target_id,
                            "scores": room["scores"],
                            "players": room_players,
                            "isHead": is_head,
                        }, room=room_id)

                        # Diğer oyuncuları dondurmadan arka planda 3 saniyelik respawn başlat!
                        asyncio.create_task(respawn_player(target_id, room_id))
                else:
                    # Sadece hasar aldı (henüz ölmedi)
                    await broadcast({
                        "type": "player_damaged",
                        "targetId": target_id,
                        "attackerId": player_id,
                        "attackerPos": {"x": attacker["x"], "z": attacker["z"]},
                        "hp": target["hp"],
                        "isHead": is_head,
                    }, room=room_id)

    except WebSocketDisconnect:
        connections.pop(player_id, None)
        await remove_player_from_room(player_id)
        players.pop(player_id, None)


# Web Production Build (dist/) klasörü mevcutsa FastAPI üzerinden doğrudan servis et:
DIST_DIR = Path(__file__).resolve().parent.parent / "dist"
if DIST_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="frontend")

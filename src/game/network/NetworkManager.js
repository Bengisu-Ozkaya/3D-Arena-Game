import * as THREE from 'three';
import { getTeamTheme } from '../constants/TeamThemes';

export class NetworkManager {
    constructor(scene, player, camera, playerController, weaponSystem, onStatsChange, onLobbyChange) {
        this.scene = scene;
        this.player = player;
        this.camera = camera;
        this.playerController = playerController;
        this.weaponSystem = weaponSystem;
        if (this.weaponSystem) this.weaponSystem.networkManager = this;
        this.soundManager = null;
        this.pickupManager = null;
        this.grenadeManager = null;
        this.onStatsChange = onStatsChange;
        this.onLobbyChange = onLobbyChange;

        this.myId = null;
        this.myTeam = 'red';
        this.teamColors = { red: 'crimson', blue: 'blue' };
        this.killStreak = 0; // Ölmeden art arda öldürme serisi
        this.remotePlayers = {}; // Diğer oyuncuların 3B modelleri: { id: mesh }
        this.pendingMessage = null; // WebSocket henüz açılmadan lobi komutu verilirse bekletmek için

        this.lastSendTime = 0;
        this.sendRate = 30; // 30ms (saniyede ~33 paket)
        this.lastSentState = null; // Duran oyuncunun boşuna paket atmaması için
        this.pingInterval = null; // 2 saniyede bir ping ölçümü için
        this.reconnectTimer = null;
        this.isDisposed = false;

        this.connect();
    }

    /** Kullanıcı girdisini geçerli WebSocket adresine çevirir (Örn: '192.168.1.35' -> 'ws://192.168.1.35:8000/ws') */
    normalizeServerUrl(raw) {
        const trimmed = (raw || '').trim();
        if (!trimmed) return '';
        if (/^wss?:\/\//i.test(trimmed)) {
            return trimmed.endsWith('/ws') ? trimmed : `${trimmed.replace(/\/+$/, '')}/ws`;
        }
        const cleaned = trimmed.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
        const hasPortOrPath = cleaned.includes(':') || cleaned.includes('/');
        if (cleaned.includes('/')) {
            return `ws://${cleaned}`;
        }
        return hasPortOrPath ? `ws://${cleaned}/ws` : `ws://${cleaned}:8000/ws`;
    }

    getWsUrl() {
        const envUrl = import.meta.env?.VITE_WS_URL;
        if (envUrl && envUrl.trim()) {
            return this.normalizeServerUrl(envUrl);
        }

        try {
            const saved = localStorage.getItem('arena_server_url');
            if (saved && saved.trim()) {
                return this.normalizeServerUrl(saved);
            }
        } catch { }

        const host = window.location.hostname || 'localhost';
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${protocol}//${host}:8000/ws`;
    }

    setServerUrl(rawInput) {
        const trimmed = (rawInput || '').trim();
        try {
            if (trimmed) {
                localStorage.setItem('arena_server_url', trimmed);
            } else {
                localStorage.removeItem('arena_server_url');
            }
        } catch { }

        clearTimeout(this.reconnectTimer);
        clearInterval(this.pingInterval);
        if (this.ws) {
            this.ws.onclose = null;
            this.ws.close();
            this.ws = null;
        }
        this.onLobbyChange?.({ connected: false });
        this.connect();
    }

    connect() {
        if (this.isDisposed) return;
        if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
            return;
        }
        clearTimeout(this.reconnectTimer);

        this.ws = new WebSocket(this.getWsUrl());

        this.ws.onclose = () => {
            clearInterval(this.pingInterval);
            this.onLobbyChange?.({ connected: false });
            if (!this.isDisposed) {
                this.reconnectTimer = setTimeout(() => this.connect(), 1200);
            }
        };

        this.ws.onopen = () => {
            console.log('🌐 Multiplayer sunucusuna bağlandı!');
            this.onLobbyChange?.({ connected: true });
            if (this.pendingMessage) {
                const payload = this.pendingMessage;
                this.pendingMessage = null;
                this.ws.send(JSON.stringify(payload));
            }
            this.ws.send(JSON.stringify({ type: 'ping', ts: performance.now() }));
            clearInterval(this.pingInterval);
            this.pingInterval = setInterval(() => {
                if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                    this.ws.send(JSON.stringify({ type: 'ping', ts: performance.now() }));
                }
            }, 2000);
        };

        // Sunucudan gelen mesajları dinle:
        this.ws.onmessage = (event) => {
            const msg = JSON.parse(event.data);

            if (msg.type === 'pong') {
                const ping = Math.max(1, Math.round(performance.now() - msg.ts));
                this.onStatsChange?.({ ping });
            } else if (msg.type === 'init') {
                this.myId = msg.id;
                this.onLobbyChange?.({ myId: msg.id, map: msg.map, });
            } else if (msg.type === 'room_error') {
                this.onLobbyChange?.({ error: msg.message, event: 'room_error', map: msg.map, });
            } else if (msg.type === 'room_joined') {
                if (msg.teamColors) this.teamColors = msg.teamColors;
                Object.keys(this.remotePlayers).forEach((id) => this.removeRemotePlayer(id));
                this.applyLocalSpawn(msg.player);
                this.syncRoomPlayers(msg.players);
                if (msg.pickups) this.pickupManager?.syncPickups(msg.pickups);
                if (this.weaponSystem) {
                    this.sendSelectWeapon(this.weaponSystem.currentWeaponId);
                }

                this.onStatsChange?.({
                    hp: msg.player.hp,
                    grenades: msg.player.grenades ?? 2,
                    kills: msg.player.kills,
                    deaths: msg.player.deaths,
                    isDead: false,
                    damaged: false
                });

                this.onLobbyChange?.({
                    myId: this.myId,
                    roomId: msg.roomId,
                    roomName: msg.roomName,
                    hostId: msg.hostId,
                    started: msg.started,
                    targetScore: msg.targetScore,
                    scores: msg.scores,
                    teamColors: msg.teamColors,
                    players: msg.players,
                    myTeam: msg.player.team,
                    error: null,
                    event: 'room_joined',
                    map: msg.map,
                });
            } else if (msg.type === 'room_update') {
                if (msg.teamColors) {
                    this.teamColors = msg.teamColors;
                    const myTheme = getTeamTheme(this.myTeam, this.teamColors);
                    if (this.weaponSystem) this.weaponSystem.teamColor = myTheme.tracer;
                    this.player.material.color.setHex(myTheme.hex);
                }
                this.syncRoomPlayers(msg.players);
                if (msg.pickups) this.pickupManager?.syncPickups(msg.pickups);
                this.onLobbyChange?.({
                    myId: this.myId,
                    roomId: msg.roomId,
                    roomName: msg.roomName,
                    hostId: msg.hostId,
                    started: msg.started,
                    targetScore: msg.targetScore,
                    scores: msg.scores,
                    teamColors: msg.teamColors,
                    players: msg.players,
                    myTeam: msg.players[this.myId]?.team,
                    error: null,
                    event: 'room_update',
                    map: msg.map,
                });
            } else if (msg.type === 'team_switched') {
                if (msg.player.id === this.myId) {
                    this.applyLocalSpawn(msg.player);
                } else {
                    const mesh = this.remotePlayers[msg.player.id];
                    if (mesh) {
                        const teamColor = msg.player.team === 'blue' ? 0x2468ac : 0xe63946;
                        mesh.userData.teamColor = teamColor;
                        mesh.material.color.setHex(teamColor);
                        mesh.userData.headMesh?.material.color.setHex(teamColor)
                        mesh.position.set(msg.player.x, msg.player.y, msg.player.z);
                        mesh.scale.y = 1.0;
                        mesh.userData.targetPos?.set(msg.player.x, msg.player.y, msg.player.z);
                        mesh.userData.targetRotY = msg.player.rotY || 0;
                        mesh.userData.targetScaleY = 1.0;
                        this.refreshNameSprite(mesh, msg.player.name, msg.player.team);
                        if (mesh.userData.nameSprite) mesh.userData.nameSprite.scale.y = 0.45;
                    }
                }
            } else if (msg.type === 'game_started') {
                this.killStreak = 0;
                if (msg.teamColors) this.teamColors = msg.teamColors;
                this.grenadeManager?.clear();
                this.syncRoomPlayers(msg.players);
                if (msg.pickups) this.pickupManager?.syncPickups(msg.pickups);

                // Tüm rakipleri başlangıç köşelerine ışınla ve görünür yap
                Object.values(msg.players).forEach((p) => {
                    if (p.id !== this.myId) {
                        const mesh = this.remotePlayers[p.id];
                        if (mesh) {
                            mesh.position.set(p.x, p.y, p.z);
                            mesh.scale.y = 1.0;
                            mesh.userData.targetPos?.set(p.x, p.y, p.z);
                            mesh.userData.targetRotY = p.rotY || 0;
                            mesh.userData.targetScaleY = 1.0;
                            mesh.visible = true;
                        }
                    }
                });

                const me = msg.players[this.myId];
                if (me) {
                    this.applyLocalSpawn(me);
                }

                if (this.weaponSystem) {
                    this.weaponSystem.resetAllWeapons(true);
                    this.sendSelectWeapon(this.weaponSystem.currentWeaponId);
                }

                this.onStatsChange?.({
                    hp: 100,
                    grenades: 2,
                    kills: 0,
                    deaths: 0,
                    isDead: false,
                    damaged: false
                });

                this.onLobbyChange?.({
                    myId: this.myId,
                    roomId: msg.roomId,
                    roomName: msg.roomName,
                    hostId: msg.hostId,
                    started: true,
                    countdown: msg.countdown ?? 3,
                    targetScore: msg.targetScore,
                    scores: msg.scores,
                    players: msg.players,
                    myTeam: me?.team,
                    error: null,
                    event: 'game_started',
                    map: msg.map,

                });
            } else if (msg.type === 'player_joined') {
                if (msg.player.id !== this.myId) {
                    this.addRemotePlayer(msg.player);
                }
            } else if (msg.type === 'player_moved') {
                this.updateRemotePlayer(msg.player);
            } else if (msg.type === 'player_left') {
                this.removeRemotePlayer(msg.id);
            } else if (msg.type === 'player_shot') {
                const shooter = this.remotePlayers[msg.id];
                if (shooter) shooter.userData.lastShotTime = performance.now();
                const shooterTeam = shooter?.userData.playerTeam || 'red';
                const shotColor = getTeamTheme(shooterTeam, this.teamColors).tracer;
                this.weaponSystem?.createRemoteShot(msg.start, msg.end, msg.normal, shotColor, msg.weapon || 'rifle');
            } else if (msg.type === 'player_damaged') {
                if (msg.targetId === this.myId) {
                    // Biz vurulduk! Canımızı güncelle, ekranı kırmızı parlat, vurulduğumuz yönü hesapla ve darbe sesi çal:
                    this.soundManager?.playDamage();
                    const attackerPos = msg.attackerPos || this.remotePlayers[msg.attackerId]?.position;
                    const damageAngle = this.computeDamageAngle(attackerPos);
                    this.onStatsChange?.({ hp: msg.hp, damaged: true, damageAngle });
                } else {
                    // Sunucu vuruşumuzu onayladıysa isabet (hitmarker) sesi ve × işareti tetikle:
                    if (msg.attackerId === this.myId) {
                        if (msg.isHead) {
                            this.soundManager?.playHeadshot();
                        } else {
                            this.soundManager?.playHitmarker();
                        }
                        this.onStatsChange?.({
                            hitmarker: msg.isHead ? 'headshot' : 'hit',
                            damageNumber: msg.damage ? {
                                id: `${Date.now()}-${Math.random()}`,
                                amount: msg.damage,
                                isHead: Boolean(msg.isHead),
                                isKill: false
                            } : undefined
                        });
                    }
                    // Rakip vuruldu! 3B gövdesini ve kafasını 120ms beyaza parlat (Vuruş hissi):
                    const mesh = this.remotePlayers[msg.targetId];
                    if (mesh) {
                        mesh.material.color.setHex(0xffffff);
                        mesh.userData.headMesh?.material.color.setHex(0xffffff);
                        setTimeout(() => {
                            const restoreColor = mesh.userData.teamColor || 0xe63946;
                            mesh.material.color.setHex(restoreColor);
                            mesh.userData.headMesh?.material.color.setHex(restoreColor);
                        }, 120);
                    }
                }
            } else if (msg.type === 'player_killed') {
                let streakBanner = null;
                if (msg.victimId === this.myId) {
                    // Biz öldük -> 3 saniye boyunca hareket, nişan ve ateşi kilitle!
                    this.killStreak = 0;
                    this.soundManager?.playDeath();
                    this.playerController.setEnabled(false);
                    this.weaponSystem?.stopFiring();
                    this.weaponSystem?.setAiming(false);
                } else {
                    if (msg.killerId === this.myId) {
                        this.killStreak += 1;
                        if (msg.isHead) this.soundManager?.playHeadshot();
                        this.soundManager?.playKill();
                        if (this.killStreak >= 2) {
                            this.soundManager?.playStreak(this.killStreak);
                            const label = this.killStreak === 2
                                ? '🔥 2x ÇİFTE ÖLDÜRME!'
                                : this.killStreak === 3
                                    ? '⚡ 3x ÜÇLÜ SERİ!'
                                    : this.killStreak === 4
                                        ? '💥 4x DÖRTLÜ KATLİAM!'
                                        : `👑 ${this.killStreak}x DURDURULAMAZ!`;
                            streakBanner = { id: Date.now(), count: this.killStreak, text: label };
                        }
                    }
                    // Rakip öldü -> 3 saniye boyunca 3B gövdesini gizle
                    const mesh = this.remotePlayers[msg.victimId];
                    if (mesh) mesh.visible = false;
                }

                const killer = msg.players?.[msg.killerId];
                const victim = msg.players?.[msg.victimId];
                const killEvent = killer && victim ? {
                    id: `${Date.now()}-${Math.random()}`,
                    killerName: killer.name,
                    killerTeam: killer.team,
                    victimName: victim.name,
                    victimTeam: victim.team,
                    isHead: Boolean(msg.isHead)
                } : null;

                const killedBy = (msg.victimId === this.myId && killer)
                    ? { name: killer.name, team: killer.team, isHead: Boolean(msg.isHead), isSelf: msg.killerId === this.myId }
                    : undefined;

                const me = msg.players[this.myId];
                if (me || killEvent) {
                    this.onStatsChange?.({
                        hp: me?.hp,
                        kills: me?.kills,
                        deaths: me?.deaths,
                        damaged: msg.victimId === this.myId,
                        isDead: msg.victimId === this.myId,
                        killedBy,
                        streakBanner,
                        hitmarker: msg.killerId === this.myId ? 'kill' : undefined,
                        damageNumber: (msg.killerId === this.myId && msg.damage) ? {
                            id: `${Date.now()}-${Math.random()}`,
                            amount: msg.damage,
                            isHead: Boolean(msg.isHead),
                            isKill: true
                        } : undefined,
                        killEvent
                    });
                }

                if (msg.scores || msg.players) {
                    this.onLobbyChange?.({
                        scores: msg.scores,
                        players: msg.players,
                        map: msg.map,

                    });
                }
            } else if (msg.type === 'match_ended') {
                this.playerController.setEnabled(false);
                this.weaponSystem?.stopFiring();
                this.weaponSystem?.setAiming(false);

                const killer = msg.players?.[msg.killerId];
                const victim = msg.players?.[msg.victimId];
                const killEvent = killer && victim ? {
                    id: `${Date.now()}-${Math.random()}`,
                    killerName: killer.name,
                    killerTeam: killer.team,
                    victimName: victim.name,
                    victimTeam: victim.team,
                    isHead: Boolean(msg.isHead)
                } : null;

                this.onStatsChange?.({
                    isDead: false,
                    damaged: false,
                    hitmarker: msg.killerId === this.myId ? 'kill' : undefined,
                    killEvent
                });

                const meEnd = msg.players?.[this.myId];
                if (meEnd) {
                    this.soundManager?.playMatchEnd(meEnd.team === msg.winner);
                }

                this.onLobbyChange?.({
                    started: false,
                    scores: msg.scores,
                    targetScore: msg.targetScore,
                    players: msg.players,
                    winner: msg.winner,
                    event: 'match_ended',
                    map: msg.map,

                });
            } else if (msg.type === 'player_respawned') {
                if (msg.id === this.myId) {
                    // 3 saniye doldu -> Yeni köşede doğ, kontrolleri ve cephaneyi yenile!
                    this.player.position.set(msg.spawn.x, msg.spawn.y, msg.spawn.z);
                    this.camera.position.set(msg.spawn.x, msg.spawn.y + 0.7, msg.spawn.z);
                    this.camera.rotation.set(0, msg.team === 'red' ? Math.PI : 0, 0);
                    this.playerController.velocityY = 0;
                    this.playerController.setEnabled(true);

                    if (this.weaponSystem) {
                        this.weaponSystem.resetAllWeapons(true);
                    }
                    this.onStatsChange?.({
                        hp: 100,
                        grenades: msg.grenades ?? 2,
                        isDead: false,
                        spawnProtection: msg.spawnProtection ?? 3
                    });
                } else {
                    // Rakip 3 saniye sonra yeni köşede tekrar belirsin (3sn dokunulmazlık şeffaflığıyla):
                    const mesh = this.remotePlayers[msg.id];
                    if (mesh) {
                        mesh.position.set(msg.spawn.x, msg.spawn.y, msg.spawn.z);
                        mesh.scale.y = 1.0;
                        mesh.userData.targetPos?.set(msg.spawn.x, msg.spawn.y, msg.spawn.z);
                        mesh.userData.targetScaleY = 1.0;
                        mesh.visible = true;

                        const protSec = msg.spawnProtection ?? 3;
                        mesh.userData.invulnerableUntil = performance.now() + protSec * 1000;
                        mesh.material.transparent = true;
                        mesh.material.depthWrite = false;
                        mesh.material.needsUpdate = true;
                        if (mesh.userData.headMesh) {
                            mesh.userData.headMesh.material.transparent = true;
                            mesh.userData.headMesh.material.depthWrite = false;
                            mesh.userData.headMesh.material.needsUpdate = true;
                        }
                    }
                }
            } else if (msg.type === 'pickup_collected') {
                this.pickupManager?.setPickupActive(msg.pickupId, false);
                if (msg.playerId === this.myId) {
                    this.soundManager?.playPickup(msg.kind);
                    if (msg.kind === 'health') {
                        this.onStatsChange?.({
                            hp: msg.hp,
                            pickupToast: { id: Date.now(), kind: 'health', text: `+${msg.amount} CAN` }
                        });
                    } else if (msg.kind === 'ammo') {
                        const gained = this.weaponSystem?.addAmmo() ?? msg.amount;
                        this.onStatsChange?.({
                            pickupToast: { id: Date.now(), kind: 'ammo', text: `+${gained || msg.amount} MERMİ` }
                        });
                    } else if (msg.kind === 'grenade') {
                        this.onStatsChange?.({
                            grenades: msg.grenades,
                            pickupToast: { id: Date.now(), kind: 'grenade', text: `+${msg.amount} BOMBA` }
                        });
                    }
                }
            } else if (msg.type === 'pickup_respawned') {
                this.pickupManager?.setPickupActive(msg.pickupId, true);
            } else if (msg.type === 'chat_message') {
                this.onStatsChange?.({
                    chatMessage: {
                        id: `${Date.now()}-${Math.random()}`,
                        senderName: msg.senderName,
                        senderTeam: msg.senderTeam,
                        text: msg.text
                    }
                });
            } else if (msg.type === 'grenade_thrown') {
                const theme = getTeamTheme(msg.team, this.teamColors);
                this.grenadeManager?.spawnGrenade(msg.id, msg.start, msg.velocity, theme.hex);
                if (msg.ownerId === this.myId) {
                    this.soundManager?.playGrenadeThrow();
                    this.onStatsChange?.({ grenades: msg.remaining });
                }
            } else if (msg.type === 'grenade_exploded') {
                this.grenadeManager?.spawnExplosion(msg.x, msg.y, msg.z);
            }
        }
    }

    // Yerel oyuncunun bakış yönüne göre saldırganın ekrandaki saat yönü açısını (0° = Ön, +90° = Sağ, 180° = Arka, -90° = Sol) hesaplar:
    computeDamageAngle(attackerPos) {
        if (!attackerPos) return null;
        const dx = attackerPos.x - this.player.position.x;
        const dz = attackerPos.z - this.player.position.z;
        if (dx * dx + dz * dz < 0.0001) return null;

        const forward = new THREE.Vector3();
        this.camera.getWorldDirection(forward);
        const fLen = Math.hypot(forward.x, forward.z);
        if (fLen < 0.0001) return null;

        const fx = forward.x / fLen;
        const fz = forward.z / fLen;

        // Kamera yerel eksenlerine izdüşüm: forward = (fx, fz), right = (-fz, fx)
        const localForward = dx * fx + dz * fz;
        const localRight = dx * (-fz) + dz * fx;

        return (Math.atan2(localRight, localForward) * 180) / Math.PI;
    }

    // Yerel oyuncuyu sunucudan gelen takım rengi ve başlangıç noktasına konumlandırır:
    applyLocalSpawn(p) {
        if (!p) return;
        this.myTeam = p.team || 'red';
        const theme = getTeamTheme(this.myTeam, this.teamColors);
        if (this.weaponSystem) {
            this.weaponSystem.teamColor = theme.tracer;
        }
        this.player.material.color.setHex(theme.hex);
        this.player.position.set(p.x, p.y, p.z);
        this.camera.position.set(p.x, p.y + 0.7, p.z);
        this.camera.rotation.set(0, p.team === 'red' ? Math.PI : 0, 0);
        this.playerController.velocityY = 0;
        this.lastSentState = null;
    }

    // Odadaki oyuncu listesiyle sahnedeki 3B modelleri senkronize tutar:
    syncRoomPlayers(playersMap = {}) {
        Object.keys(this.remotePlayers).forEach((id) => {
            if (!playersMap[id]) {
                this.removeRemotePlayer(id);
            }
        });

        Object.values(playersMap).forEach((p) => {
            if (p.id === this.myId) return;
            const existing = this.remotePlayers[p.id];
            if (!existing) {
                this.addRemotePlayer(p);
            } else {
                const teamColor = getTeamTheme(p.team, this.teamColors).hex;
                existing.userData.teamColor = teamColor;
                existing.material.color.setHex(teamColor);
                existing.userData.headMesh?.material.color.setHex(teamColor);
                existing.visible = p.hp > 0;
                this.refreshNameSprite(existing, p.name, p.team);
            }
        });
    }

    // Oyuncunun kafasının üstünde sürekli kameraya bakan (Billboard) 3B isim etiketi üretir:
    createNameSprite(name, team) {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');

        const borderColor = getTeamTheme(team, this.teamColors).text;
        ctx.fillStyle = 'rgba(12, 14, 22, 0.8)';
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 3;

        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(6, 8, 244, 48, 12);
        } else {
            ctx.rect(6, 8, 244, 48);
        }
        ctx.fill();
        ctx.stroke();

        ctx.font = 'bold 26px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((name || 'Oyuncu').slice(0, 16), 128, 33);

        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;

        // depthTest: true (varsayılan) kalsın ki duvar/siper arkasındaki rakibin ismi duvarı delmesin!
        const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
        const sprite = new THREE.Sprite(mat);
        sprite.position.set(0, 1.28, 0);
        sprite.scale.set(1.8, 0.45, 1);
        return sprite;
    }

    // Oyuncu ilk eklendiğinde veya takım değiştirdiğinde kafa üstü isim etiketini yeniler:
    refreshNameSprite(mesh, name, team) {
        const borderColor = getTeamTheme(team, this.teamColors).text;
        if (
            mesh.userData.playerName === name &&
            mesh.userData.playerTeam === team &&
            mesh.userData.playerBorderColor === borderColor
        ) return;

        if (mesh.userData.nameSprite) {
            mesh.remove(mesh.userData.nameSprite);
            mesh.userData.nameSprite.material.map?.dispose();
            mesh.userData.nameSprite.material.dispose();
        }

        const sprite = this.createNameSprite(name, team);
        mesh.add(sprite);
        mesh.userData.nameSprite = sprite;
        mesh.userData.playerName = name;
        mesh.userData.playerTeam = team;
        mesh.userData.playerBorderColor = borderColor;
    }

    // Odaya giren diğer oyuncuyu takım renginde 3B sahnede oluşturur:
    addRemotePlayer(p) {
        if (this.remotePlayers[p.id]) return;

        const initialScaleY = p.crouch ? 0.6 : 1.0;
        // BoxGeometry merkezden ölçeklendiği için çömelince ayaklar havada kalmasın diye Y merkezini aşağı çekiyoruz:
        const adjustedY = p.y - 0.9 * (1 - initialScaleY);

        const teamColor = getTeamTheme(p.team, this.teamColors).hex;
        const geo = new THREE.BoxGeometry(0.8, 1.35, 0.8);
        geo.translate(0, -0.225, 0);
        const mat = new THREE.MeshStandardMaterial({ color: teamColor });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(p.x, adjustedY, p.z);
        mesh.scale.y = initialScaleY;

        const headGeo = new THREE.BoxGeometry(0.46, 0.45, 0.46);
        const headMat = new THREE.MeshStandardMaterial({ color: teamColor });
        const headMesh = new THREE.Mesh(headGeo, headMat);
        headMesh.position.set(0, 0.675, 0);
        headMesh.scale.y = 1 / initialScaleY;
        headMesh.userData.playerId = p.id;
        headMesh.userData.isHead = true;

        // Rakibin baktığı yönü belli eden koyu vizör:
        const visorGeo = new THREE.BoxGeometry(0.36, 0.12, 0.06);
        const visorMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2, metalness: 0.5 });
        const visorMesh = new THREE.Mesh(visorGeo, visorMat);
        visorMesh.position.set(0, 0.04, -0.23);
        headMesh.add(visorMesh);

        mesh.add(headMesh);
        mesh.userData.headMesh = headMesh;

        mesh.userData.playerId = p.id;
        mesh.userData.teamColor = teamColor;
        this.refreshNameSprite(mesh, p.name, p.team);
        if (mesh.userData.nameSprite) {
            mesh.userData.nameSprite.scale.y = 0.45 / initialScaleY;
        }

        // Rakibin hangi yöne baktığını görmek için eline küçük bir silah kutusu ekleyelim:
        const gunGeo = new THREE.BoxGeometry(0.1, 0.12, 0.45);
        const gunMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
        const gunMesh = new THREE.Mesh(gunGeo, gunMat);
        gunMesh.position.set(0.35, 0.3, -0.35);
        mesh.add(gunMesh); // Silahı rakibin çocuğu yaptık, rakip döndükçe silahı da döner!

        mesh.userData.targetPos = new THREE.Vector3(p.x, adjustedY, p.z);
        mesh.userData.targetRotY = p.rotY || 0;
        mesh.userData.targetScaleY = initialScaleY;

        this.scene.add(mesh);
        this.remotePlayers[p.id] = mesh;
    }

    // Rakip hareket ettikçe konumunu, bakış yönünü ve çömelmesini günceller:
    updateRemotePlayer(p) {
        const mesh = this.remotePlayers[p.id];
        if (!mesh || !mesh.userData.targetPos) return;

        const targetScaleY = p.crouch ? 0.6 : 1.0;
        const adjustedY = p.y - 0.9 * (1 - targetScaleY);

        mesh.userData.targetPos.set(p.x, adjustedY, p.z);
        mesh.userData.targetRotY = p.rotY;
        mesh.userData.targetScaleY = targetScaleY;
    }

    // Rakip oyundan çıkarsa 3B modelini sahneden ve VRAM'den temizler:
    removeRemotePlayer(id) {
        const mesh = this.remotePlayers[id];
        if (!mesh) return;

        this.scene.remove(mesh);
        mesh.traverse((child) => {
            if (child.isMesh || child.isSprite) {
                child.geometry?.dispose();
                child.material?.map?.dispose();
                child.material?.dispose();
            }
        });
        delete this.remotePlayers[id];
    }

    sendSafe(payload) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            this.pendingMessage = payload;
            if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
                this.connect();
            }
            return;
        }
        this.ws.send(JSON.stringify(payload));
    }

    createRoom(roomName, nickname, targetScore = 50, map = 'classic') {
        this.sendSafe({ type: 'create_room', roomName, nickname, targetScore, map });
    }

    updateMap(map) {
        this.sendSafe({ type: 'update_map', map });
    }

    updateTeamColor(team, color) {
        this.sendSafe({ type: 'update_team_color', team, color });
    }

    throwGrenade() {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        const start = {
            x: Number((this.camera.position.x + dir.x * 0.7).toFixed(3)),
            y: Number((this.camera.position.y + dir.y * 0.4).toFixed(3)),
            z: Number((this.camera.position.z + dir.z * 0.7).toFixed(3))
        };
        const speed = 15.5;
        const velocity = {
            x: Number((dir.x * speed).toFixed(3)),
            y: Number((dir.y * speed + 4.8).toFixed(3)),
            z: Number((dir.z * speed).toFixed(3))
        };
        this.ws.send(JSON.stringify({ type: 'throw_grenade', start, velocity }));
    }

    joinRoom(roomId, nickname) {
        this.sendSafe({ type: 'join_room', roomId, nickname });
    }

    switchTeam(team) {
        this.sendSafe({ type: 'switch_team', team });
    }

    updateTargetScore(targetScore) {
        this.sendSafe({ type: 'update_target_score', targetScore });
    }

    startGame() {
        this.sendSafe({ type: 'start_game' });
    }

    leaveRoom() {
        this.killStreak = 0;
        Object.keys(this.remotePlayers).forEach((id) => this.removeRemotePlayer(id));
        this.pickupManager?.clear();
        this.lastSentState = null;
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'leave_room' }));
        }
    }

    sendShoot(start, end, normal) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        this.ws.send(JSON.stringify({
            type: 'shoot',
            start: { x: start.x, y: start.y, z: start.z },
            end: { x: end.x, y: end.y, z: end.z },
            normal: normal ? { x: normal.x, y: normal.y, z: normal.z } : null
        }));
    }

    sendHit(targetId, isHead = false, count = 1) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        this.ws.send(JSON.stringify({ type: 'hit', targetId, isHead, count }));
    }

    sendSelectWeapon(weapon) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        this.ws.send(JSON.stringify({ type: 'select_weapon', weapon }));
    }

    sendCollectPickup(pickupId) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        this.ws.send(JSON.stringify({ type: 'collect_pickup', pickupId }));
    }

    sendQuickChat(text) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        this.ws.send(JSON.stringify({ type: 'quick_chat', text }));
    }

    // Her 30ms'de bir kendi konumumuzu Python sunucusuna gönderir:
    update(delta = 0.016) {
        // 1. DİĞER OYUNCULARI HER KAREDE (60/120 FPS) HEDEF KONUMA YUMUŞAKÇA KAYDIR (Lerp):
        const lerpFactor = Math.min(1, 18 * delta);
        const nowAnim = performance.now();
        Object.values(this.remotePlayers).forEach((mesh) => {
            // 3sn Doğma Dokunulmazlığı: Saydam <-> Opak yanıp sönme (blink) efekti
            if (mesh.userData.invulnerableUntil) {
                if (nowAnim < mesh.userData.invulnerableUntil) {
                    const pulse = 0.15 + 0.8 * (0.5 + 0.5 * Math.sin(nowAnim * 0.022));
                    mesh.material.opacity = pulse;
                    if (mesh.userData.headMesh) {
                        mesh.userData.headMesh.material.opacity = pulse;
                    }
                } else {
                    mesh.userData.invulnerableUntil = 0;
                    mesh.material.transparent = false;
                    mesh.material.opacity = 1;
                    mesh.material.depthWrite = true;
                    mesh.material.needsUpdate = true;
                    if (mesh.userData.headMesh) {
                        mesh.userData.headMesh.material.transparent = false;
                        mesh.userData.headMesh.material.opacity = 1;
                        mesh.userData.headMesh.material.depthWrite = true;
                        mesh.userData.headMesh.material.needsUpdate = true;
                    }
                }
            }

            if (mesh.userData.targetPos) {
                const prevX = mesh.position.x;
                const prevZ = mesh.position.z;

                mesh.position.lerp(mesh.userData.targetPos, lerpFactor);
                mesh.rotation.y = mesh.userData.targetRotY;
                mesh.scale.y += (mesh.userData.targetScaleY - mesh.scale.y) * lerpFactor;
                if (mesh.userData.nameSprite) {
                    mesh.userData.nameSprite.scale.y = 0.45 / mesh.scale.y;
                }
                if (mesh.userData.headMesh) {
                    mesh.userData.headMesh.scale.y = 1 / mesh.scale.y;
                }

                // Yakındaki rakiplerin mesafeye göre sönümlenen adım sesleri (ekstra ağ paketi olmadan):
                if (mesh.visible && mesh.position.y <= 1.15) {
                    const movedDist = Math.hypot(mesh.position.x - prevX, mesh.position.z - prevZ);
                    if (movedDist > 0.002 && movedDist < 1.5) {
                        const isRemoteCrouch = mesh.userData.targetScaleY < 0.8;
                        const stride = isRemoteCrouch ? 2.1 : 2.6;
                        mesh.userData.stepDistance = (mesh.userData.stepDistance || 0) + movedDist;
                        if (mesh.userData.stepDistance >= stride) {
                            mesh.userData.stepDistance = 0;
                            const dist = this.player.position.distanceTo(mesh.position);
                            if (dist < 22) {
                                this.soundManager?.playFootstep({
                                    isCrouching: isRemoteCrouch,
                                    isRemote: true,
                                    distance: dist
                                });
                            }
                        }
                    }
                }
            }
        });

        // 2. KENDİ KONUMUMUZU GÖNDERME (Sadece her 30ms'de bir VE gerçekten hareket ettiysek!):
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

        const now = performance.now();
        if (now - this.lastSendTime < this.sendRate) return;

        const currentState = {
            type: 'move',
            x: Number(this.player.position.x.toFixed(3)),
            y: Number(this.player.position.y.toFixed(3)),
            z: Number(this.player.position.z.toFixed(3)),
            rotY: Number(this.camera.rotation.y.toFixed(3)),
            crouch: this.playerController.isCrouching
        };

        // Eğer bir önceki gönderdiğimiz konumla birebir aynıysa (duruyorsak) boşuna paket atma!
        const last = this.lastSentState;
        if (
            last &&
            last.x === currentState.x &&
            last.y === currentState.y &&
            last.z === currentState.z &&
            last.rotY === currentState.rotY &&
            last.crouch === currentState.crouch
        ) {
            return;
        }

        this.lastSendTime = now;
        this.lastSentState = currentState;
        this.ws.send(JSON.stringify(currentState));
    }

    dispose() {
        this.isDisposed = true;
        clearTimeout(this.reconnectTimer);
        clearInterval(this.pingInterval);
        if (this.ws) {
            this.ws.onclose = null;
            this.ws.close();
        }
        Object.keys(this.remotePlayers).forEach((id) => this.removeRemotePlayer(id));
    }
}

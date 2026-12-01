import * as THREE from 'three';
import { WeaponSystem } from '../combat/WeaponSystem';

export class NetworkManager {
    constructor(scene, player, camera, playerController, weaponSystem, onStatsChange) {
        this.scene = scene;
        this.player = player;
        this.camera = camera;
        this.playerController = playerController;
        this.weaponSystem = weaponSystem;
        if (this.weaponSystem) this.weaponSystem.networkManager = this;
        this.onStatsChange = onStatsChange;

        this.myId = null;
        this.remotePlayers = {}; // Diğer oyuncuların 3B modelleri: { id: mesh }

        this.lastSendTime = 0;
        this.sendRate = 30; // 30ms (saniyede ~33 paket)
        this.lastSentState = null; // Duran oyuncunun boşuna paket atmaması için

        this.connect();
    }

    connect() {
        // PC'de 'localhost', telefonda '192.168.1.110' otomatik algılanır!
        const host = window.location.hostname;
        this.ws = new WebSocket(`ws://${host}:8000/ws`);

        this.ws.onopen = () => {
            console.log('🌐 Multiplayer sunucusuna bağlandı!');
        };

        // Sunucudan gelen mesajları dinle:
        this.ws.onmessage = (event) => {
            const msg = JSON.parse(event.data);

            if (msg.type === 'init') {
                this.myId = msg.id;
                // Odada bizden önce var olan diğer oyuncuları sahneye ekle:
                Object.values(msg.players).forEach((p) => {
                    if (p.id !== this.myId) {
                        this.addRemotePlayer(p);
                    }
                });
            } else if (msg.type === 'player_joined') {
                this.addRemotePlayer(msg.player);
            } else if (msg.type === 'player_moved') {
                this.updateRemotePlayer(msg.player);
            } else if (msg.type === 'player_left') {
                this.removeRemotePlayer(msg.id);
            } else if (msg.type === 'player_shot') {
                this.weaponSystem?.createRemoteShot(msg.start, msg.end, msg.normal);
            } else if (msg.type === 'player_damaged') {
                if (msg.targetId === this.myId) {
                    // Biz vurulduk! Canımızı güncelle ve ekranı kırmızı parlat:
                    this.onStatsChange?.({ hp: msg.hp, damaged: true });
                } else {
                    // Rakip vuruldu! 3B gövdesini 120ms beyaza parlat (Vuruş hissi):
                    const mesh = this.remotePlayers[msg.targetId];
                    if (mesh) {
                        mesh.material.color.setHex(0xffffff);
                        setTimeout(() => mesh.material.color.setHex(0xe63946), 120);
                    }
                }
            } else if (msg.type === 'player_killed') {
                if (msg.victimId === this.myId) {
                    // Biz öldük -> 3 saniye boyunca hareket ve ateşi kilitle!
                    this.playerController.setEnabled(false);
                    this.weaponSystem?.stopFiring();
                } else {
                    // Rakip öldü -> 3 saniye boyunca 3B gövdesini gizle
                    const mesh = this.remotePlayers[msg.victimId];
                    if (mesh) mesh.visible = false;
                }

                const me = msg.players[this.myId];
                if (me) {
                    this.onStatsChange?.({
                        hp: me.hp,
                        kills: me.kills,
                        deaths: me.deaths,
                        damaged: msg.victimId === this.myId,
                        isDead: msg.victimId === this.myId
                    });
                }
            } else if (msg.type === 'player_respawned') {
                if (msg.id === this.myId) {
                    // 3 saniye doldu -> Yeni köşede doğ, kontrolleri ve cephaneyi yenile!
                    this.player.position.set(msg.spawn.x, msg.spawn.y, msg.spawn.z);
                    this.camera.position.set(msg.spawn.x, msg.spawn.y + 0.7, msg.spawn.z);
                    this.playerController.velocityY = 0;
                    this.playerController.setEnabled(true);

                    if (this.weaponSystem) {
                        this.weaponSystem.ammo = this.weaponSystem.maxAmmo;
                        this.weaponSystem.reserveAmmo = 90;
                        this.weaponSystem.isReloading = false;
                        this.weaponSystem.gun.rotation.x = 0;
                        this.weaponSystem.onAmmoChange?.(30, 90, false);
                    }
                    this.onStatsChange?.({ hp: 100, isDead: false });
                } else {
                    // Rakip 3 saniye sonra yeni köşede tekrar belirsin!
                    const mesh = this.remotePlayers[msg.id];
                    if (mesh) {
                        mesh.position.set(msg.spawn.x, msg.spawn.y, msg.spawn.z);
                        mesh.userData.targetPos?.set(msg.spawn.x, msg.spawn.y, msg.spawn.z);
                        mesh.visible = true;
                    }
                }
            }
        };
    }

    // Odaya giren rakip oyuncuyu 3B sahnede oluşturur:
    addRemotePlayer(p) {
        if (this.remotePlayers[p.id]) return;

        // Rakip gövdesi (Kırmızı-Pembe renk)
        const geo = new THREE.BoxGeometry(0.8, 1.8, 0.8);
        const mat = new THREE.MeshStandardMaterial({ color: 0xe63946 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(p.x, p.y, p.z);

        mesh.userData.playerId = p.id;

        // Rakibin hangi yöne baktığını görmek için eline küçük bir silah kutusu ekleyelim:
        const gunGeo = new THREE.BoxGeometry(0.1, 0.12, 0.45);
        const gunMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
        const gunMesh = new THREE.Mesh(gunGeo, gunMat);
        gunMesh.position.set(0.35, 0.3, -0.35);
        mesh.add(gunMesh); // Silahı rakibin çocuğu yaptık, rakip döndükçe silahı da döner!

        mesh.userData.targetPos = new THREE.Vector3(p.x, p.y, p.z);
        mesh.userData.targetRotY = p.rotY || 0;
        mesh.userData.targetScaleY = p.crouch ? 0.6 : 1.0;

        this.scene.add(mesh);
        this.remotePlayers[p.id] = mesh;
    }

    // Rakip hareket ettikçe konumunu, bakış yönünü ve çömelmesini günceller:
    updateRemotePlayer(p) {
        const mesh = this.remotePlayers[p.id];
        if (!mesh || !mesh.userData.targetPos) return;

        mesh.userData.targetPos.set(p.x, p.y, p.z);
        mesh.userData.targetRotY = p.rotY;
        mesh.userData.targetScaleY = p.crouch ? 0.6 : 1.0;
    }

    // Rakip oyundan çıkarsa 3B modelini sahneden ve VRAM'den temizler:
    removeRemotePlayer(id) {
        const mesh = this.remotePlayers[id];
        if (!mesh) return;

        this.scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
        delete this.remotePlayers[id];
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

    sendHit(targetId) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        this.ws.send(JSON.stringify({ type: 'hit', targetId }));
    }

    // Her 50ms'de bir kendi konumumuzu Python sunucusuna gönderir:
    update(delta = 0.016) {
        // 1. DİĞER OYUNCULARI HER KAREDE (60/120 FPS) HEDEF KONUMA YUMUŞAKÇA KAYDIR (Lerp):
        const lerpFactor = Math.min(1, 18 * delta);
        Object.values(this.remotePlayers).forEach((mesh) => {
            if (mesh.userData.targetPos) {
                mesh.position.lerp(mesh.userData.targetPos, lerpFactor);
                mesh.rotation.y = mesh.userData.targetRotY;
                mesh.scale.y += (mesh.userData.targetScaleY - mesh.scale.y) * lerpFactor;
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
        if (this.ws) {
            this.ws.close();
        }
        Object.keys(this.remotePlayers).forEach((id) => this.removeRemotePlayer(id));
    }
}
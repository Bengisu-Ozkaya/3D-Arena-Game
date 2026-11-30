import * as THREE from 'three';

export class NetworkManager {
    constructor(scene, player, camera, playerController) {
        this.scene = scene;
        this.player = player;
        this.camera = camera;
        this.playerController = playerController;

        this.myId = null;
        this.remotePlayers = {}; // Diğer oyuncuların 3B modelleri: { id: mesh }

        this.lastSendTime = 0;
        this.sendRate = 50; // Her 50ms'de bir (saniyede 20 kez) konum gönder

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

        // Rakibin hangi yöne baktığını görmek için eline küçük bir silah kutusu ekleyelim:
        const gunGeo = new THREE.BoxGeometry(0.1, 0.12, 0.45);
        const gunMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
        const gunMesh = new THREE.Mesh(gunGeo, gunMat);
        gunMesh.position.set(0.35, 0.3, -0.35);
        mesh.add(gunMesh); // Silahı rakibin çocuğu yaptık, rakip döndükçe silahı da döner!

        this.scene.add(mesh);
        this.remotePlayers[p.id] = mesh;
    }

    // Rakip hareket ettikçe konumunu, bakış yönünü ve çömelmesini günceller:
    updateRemotePlayer(p) {
        const mesh = this.remotePlayers[p.id];
        if (!mesh) return;

        mesh.position.set(p.x, p.y, p.z);
        mesh.rotation.y = p.rotY;
        mesh.scale.y = p.crouch ? 0.6 : 1.0;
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

    // Her 50ms'de bir kendi konumumuzu Python sunucusuna gönderir:
    update() {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

        const now = performance.now();
        if (now - this.lastSendTime < this.sendRate) return;
        this.lastSendTime = now;

        this.ws.send(JSON.stringify({
            type: 'move',
            x: this.player.position.x,
            y: this.player.position.y,
            z: this.player.position.z,
            rotY: this.camera.rotation.y,
            crouch: this.playerController.isCrouching
        }));
    }

    dispose() {
        if (this.ws) {
            this.ws.close();
        }
        Object.keys(this.remotePlayers).forEach((id) => this.removeRemotePlayer(id));
    }
}
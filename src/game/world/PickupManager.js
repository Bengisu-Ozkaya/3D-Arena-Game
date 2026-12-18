import * as THREE from 'three';

/**
 * PickupManager
 * Haritadaki toplanabilir Can (+30 HP) ve Cephane (+30 Mermi) kutularının
 * 3B görsellerini, süzülme/dönme animasyonlarını ve yakınlık kontrolünü yönetir.
 */
export class PickupManager {
    constructor(scene, onTryCollect) {
        this.scene = scene;
        this.onTryCollect = onTryCollect;

        this.group = new THREE.Group();
        this.scene.add(this.group);

        // { [pickupId]: { data, crateGroup, padMesh, baseY, phase, lastAttempt } }
        this.items = {};
        this.elapsed = 0;
        this.pickupRadiusSq = 1.65 * 1.65;
    }

    /** Sunucudan gelen pickup listesini 3B sahneyle senkronize eder */
    syncPickups(pickupsList = []) {
        const incomingIds = new Set(pickupsList.map((p) => p.id));

        // Artık listede olmayan kutuları temizle
        Object.keys(this.items).forEach((id) => {
            if (!incomingIds.has(id)) {
                this.removeItem(id);
            }
        });

        // Yeni kutuları oluştur veya aktiflik durumunu güncelle
        pickupsList.forEach((p, index) => {
            if (!this.items[p.id]) {
                this.createItem(p, index);
            } else {
                this.items[p.id].data = { ...p };
                this.applyActiveState(this.items[p.id], Boolean(p.active));
            }
        });
    }

    createItem(p, index) {
        const isHealth = p.kind === 'health';
        const isGrenade = p.kind === 'grenade';
        const accentColor = isHealth ? 0x00e676 : isGrenade ? 0xff5722 : 0xffb300;

        // 1. Zemin halkası (kutu toplanmış olsa bile yeniden doğacağı yeri belli eder)
        const padGeo = new THREE.RingGeometry(0.46, 0.64, 24);
        const padMat = new THREE.MeshBasicMaterial({
            color: accentColor,
            transparent: true,
            opacity: p.active ? 0.65 : 0.18,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const padMesh = new THREE.Mesh(padGeo, padMat);
        padMesh.rotation.x = -Math.PI / 2;
        padMesh.position.set(p.x, 0.02, p.z);
        this.group.add(padMesh);

        // 2. Dönen 3B Kutu Grubu
        const crateGroup = new THREE.Group();
        const baseY = p.y ?? 0.55;
        crateGroup.position.set(p.x, baseY, p.z);

        if (isHealth) {
            const boxMat = new THREE.MeshStandardMaterial({
                color: 0xf4fff8,
                roughness: 0.35,
                metalness: 0.1
            });
            const crossMat = new THREE.MeshStandardMaterial({
                color: 0x00e676,
                emissive: 0x00c853,
                emissiveIntensity: 0.45,
                roughness: 0.3
            });

            const body = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.66, 0.66), boxMat);
            crateGroup.add(body);

            // Dört yan yüzeyde parlayan yeşil '+' sağlık işareti
            const crossParts = [
                [0.16, 0.42, 0.70],
                [0.42, 0.16, 0.70],
                [0.70, 0.42, 0.16],
                [0.70, 0.16, 0.42]
            ];
            crossParts.forEach(([w, h, d]) => {
                crateGroup.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), crossMat));
            });
        } else if (isGrenade) {
            const boxMat = new THREE.MeshStandardMaterial({
                color: 0x262b36,
                roughness: 0.5,
                metalness: 0.45
            });
            const bombMat = new THREE.MeshStandardMaterial({
                color: 0xff5722,
                emissive: 0xe64a19,
                emissiveIntensity: 0.55,
                roughness: 0.3
            });

            const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.62), boxMat);
            base.position.y = -0.1;
            const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), bombMat);
            sphere.position.y = 0.22;
            crateGroup.add(base, sphere);
        } else {
            const boxMat = new THREE.MeshStandardMaterial({
                color: 0x2f3542,
                roughness: 0.55,
                metalness: 0.45
            });
            const stripeMat = new THREE.MeshStandardMaterial({
                color: 0xffb300,
                emissive: 0xff8f00,
                emissiveIntensity: 0.45,
                roughness: 0.3,
                metalness: 0.35
            });

            const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.48, 0.54), boxMat);
            crateGroup.add(body);

            const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.10, 0.58), stripeMat);
            stripe.position.y = 0.04;
            crateGroup.add(stripe);

            // Üstte 3 adet altın mermi kapsülü detayı
            [-0.18, 0, 0.18].forEach((offsetX) => {
                const shell = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.09), stripeMat);
                shell.position.set(offsetX, 0.30, 0);
                crateGroup.add(shell);
            });
        }

        this.group.add(crateGroup);

        const entry = {
            data: { ...p },
            crateGroup,
            padMesh,
            baseY,
            phase: index * 1.15,
            lastAttempt: 0
        };
        this.items[p.id] = entry;
        this.applyActiveState(entry, Boolean(p.active));
    }

    applyActiveState(entry, active) {
        entry.data.active = active;
        entry.crateGroup.visible = active;
        entry.padMesh.material.opacity = active ? 0.65 : 0.18;
    }

    setPickupActive(pickupId, active) {
        const entry = this.items[pickupId];
        if (!entry) return;
        this.applyActiveState(entry, Boolean(active));
    }

    /** Her karede kutuları döndürüp süzülmesini sağlar ve oyuncunun temasını kontrol eder */
    update(delta, playerPos, { canCollect = false, hp = 100, reserveAmmo = 90, maxReserveAmmo = 150, grenades = 2 } = {}) {
        this.elapsed += delta;
        const now = performance.now();

        Object.values(this.items).forEach((entry) => {
            if (!entry.data.active) return;

            entry.crateGroup.rotation.y += delta * 1.45;
            entry.crateGroup.position.y = entry.baseY + Math.sin(this.elapsed * 2.6 + entry.phase) * 0.12;

            if (!canCollect || !playerPos) return;

            const dx = playerPos.x - entry.data.x;
            const dz = playerPos.z - entry.data.z;
            if ((dx * dx + dz * dz) > this.pickupRadiusSq) return;

            // Canı, cephanesi veya bombası zaten tam doluysa kutuyu boşa harcama!
            if (entry.data.kind === 'health' && hp >= 100) return;
            if (entry.data.kind === 'ammo' && reserveAmmo >= maxReserveAmmo) return;
            if (entry.data.kind === 'grenade' && grenades >= 2) return;

            if (now - entry.lastAttempt < 350) return;
            entry.lastAttempt = now;
            this.onTryCollect?.(entry.data.id);
        });
    }

    removeItem(id) {
        const entry = this.items[id];
        if (!entry) return;

        const disposedMaterials = new Set();
        entry.crateGroup.traverse((child) => {
            if (child.isMesh) {
                child.geometry?.dispose();
                if (child.material && !disposedMaterials.has(child.material)) {
                    disposedMaterials.add(child.material);
                    child.material.dispose();
                }
            }
        });
        entry.padMesh.geometry?.dispose();
        entry.padMesh.material?.dispose();

        this.group.remove(entry.crateGroup);
        this.group.remove(entry.padMesh);
        delete this.items[id];
    }

    clear() {
        Object.keys(this.items).forEach((id) => this.removeItem(id));
    }

    dispose() {
        this.clear();
        this.scene.remove(this.group);
    }
}

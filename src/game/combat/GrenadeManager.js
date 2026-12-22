import * as THREE from 'three';

/**
 * GrenadeManager
 * Parabolik el bombası (G tuşu) 3B fiziğini, zemin sekmesini ve patlama efektlerini yönetir.
 */
export class GrenadeManager {
    constructor(scene, camera, soundManager, colliders = []) {
        this.scene = scene;
        this.camera = camera;
        this.soundManager = soundManager;
        this.colliders = colliders;
        this.grenades = [];   // { id, mesh, vx, vy, vz, life }
        this.explosions = []; // { mesh, age, maxAge }
    }

    spawnGrenade(id, start, velocity, colorHex = 0x2f3e46) {
        const group = new THREE.Group();
        const bodyGeo = new THREE.SphereGeometry(0.18, 10, 8);
        const bodyMat = new THREE.MeshLambertMaterial({ color: 0x2b303a });
        const body = new THREE.Mesh(bodyGeo, bodyMat);

        const ringGeo = new THREE.TorusGeometry(0.18, 0.03, 8, 16);
        const ringMat = new THREE.MeshBasicMaterial({ color: colorHex });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2;

        group.add(body, ring);
        group.position.set(start.x, start.y, start.z);
        this.scene.add(group);

        this.grenades.push({
            id,
            mesh: group,
            vx: velocity.x,
            vy: velocity.y,
            vz: velocity.z,
            life: 2.2
        });
    }

    spawnExplosion(x, y, z) {
        // Yakın bombaları temizle (sunucu patlama anını onayladı)
        for (let i = this.grenades.length - 1; i >= 0; i--) {
            const g = this.grenades[i];
            if (g.mesh.position.distanceTo(new THREE.Vector3(x, y, z)) < 4.0) {
                this.removeGrenadeAt(i);
            }
        }

        const geo = new THREE.SphereGeometry(0.6, 16, 12);
        const mat = new THREE.MeshBasicMaterial({
            color: 0xff7b00,
            transparent: true,
            opacity: 0.85,
            depthWrite: false
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, Math.max(0.4, y), z);
        this.scene.add(mesh);

        this.explosions.push({ mesh, age: 0, maxAge: 0.42 });

        const dist = this.camera.position.distanceTo(mesh.position);
        this.soundManager?.playExplosion(dist);
    }

    update(delta = 0.016) {
        const dt = Math.min(delta, 0.05);
        const gravity = 24.0;

        for (let i = this.grenades.length - 1; i >= 0; i--) {
            const g = this.grenades[i];
            g.life -= dt;
            if (g.life <= 0) {
                this.removeGrenadeAt(i);
                continue;
            }

            g.vy -= gravity * dt;
            const r = 0.22;
            const pos = g.mesh.position;

            // X ekseni hareketi + siper/duvar sekmesi
            const prevX = pos.x;
            pos.x += g.vx * dt;
            for (const box of this.colliders) {
                if (
                    pos.x + r > box.min.x && pos.x - r < box.max.x &&
                    pos.y + r > box.min.y && pos.y - r < box.max.y &&
                    pos.z + r > box.min.z && pos.z - r < box.max.z
                ) {
                    pos.x = prevX;
                    g.vx *= -0.5;
                    g.vz *= 0.8;
                    break;
                }
            }

            // Z ekseni hareketi + siper/duvar sekmesi
            const prevZ = pos.z;
            pos.z += g.vz * dt;
            for (const box of this.colliders) {
                if (
                    pos.x + r > box.min.x && pos.x - r < box.max.x &&
                    pos.y + r > box.min.y && pos.y - r < box.max.y &&
                    pos.z + r > box.min.z && pos.z - r < box.max.z
                ) {
                    pos.z = prevZ;
                    g.vz *= -0.5;
                    g.vx *= 0.8;
                    break;
                }
            }

            // Y ekseni hareketi + siper üstü/altı sekmesi
            const prevY = pos.y;
            pos.y += g.vy * dt;
            for (const box of this.colliders) {
                if (
                    pos.x + r > box.min.x && pos.x - r < box.max.x &&
                    pos.y + r > box.min.y && pos.y - r < box.max.y &&
                    pos.z + r > box.min.z && pos.z - r < box.max.z
                ) {
                    pos.y = prevY;
                    g.vy = -g.vy * 0.42;
                    g.vx *= 0.65;
                    g.vz *= 0.65;
                    break;
                }
            }

            g.mesh.rotation.x += 7 * dt;
            g.mesh.rotation.z += 5 * dt;

            // Zemin sekmesi
            if (pos.y < r) {
                pos.y = r;
                g.vy = Math.abs(g.vy) * 0.42;
                g.vx *= 0.65;
                g.vz *= 0.65;
            }

            // Arena duvar sınırları
            if (Math.abs(pos.x) > 29.2) {
                pos.x = Math.sign(pos.x) * 29.2;
                g.vx *= -0.5;
            }
            if (Math.abs(pos.z) > 29.2) {
                pos.z = Math.sign(pos.z) * 29.2;
                g.vz *= -0.5;
            }
        }

        for (let i = this.explosions.length - 1; i >= 0; i--) {
            const ex = this.explosions[i];
            ex.age += dt;
            const t = ex.age / ex.maxAge;
            if (t >= 1) {
                this.scene.remove(ex.mesh);
                ex.mesh.geometry.dispose();
                ex.mesh.material.dispose();
                this.explosions.splice(i, 1);
                continue;
            }
            const scale = 1 + t * 8.5;
            ex.mesh.scale.setScalar(scale);
            ex.mesh.material.opacity = 0.85 * (1 - t);
        }
    }

    removeGrenadeAt(index) {
        const g = this.grenades[index];
        if (!g) return;
        this.scene.remove(g.mesh);
        g.mesh.traverse((child) => {
            if (child.isMesh) {
                child.geometry?.dispose();
                child.material?.dispose();
            }
        });
        this.grenades.splice(index, 1);
    }

    clear() {
        for (let i = this.grenades.length - 1; i >= 0; i--) {
            this.removeGrenadeAt(i);
        }
        for (let i = this.explosions.length - 1; i >= 0; i--) {
            const ex = this.explosions[i];
            this.scene.remove(ex.mesh);
            ex.mesh.geometry.dispose();
            ex.mesh.material.dispose();
        }
        this.explosions = [];
    }

    dispose() {
        this.clear();
    }
}

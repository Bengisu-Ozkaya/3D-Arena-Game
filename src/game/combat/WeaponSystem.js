import * as THREE from 'three';
import { WEAPON_CONFIGS } from './WeaponConfigs';

export class WeaponSystem {
    constructor(scene, camera, arenaMap, onAmmoChange) {
        this.scene = scene;
        this.camera = camera;
        this.arenaMap = arenaMap;
        this.onAmmoChange = onAmmoChange;

        this.networkManager = null; // Çok oyunculu için mermi ateş edildi mi diye izlemek için
        this.soundManager = null;   // Web Audio API ses motoru bağlantısı

        this.raycaster = new THREE.Raycaster(); // lazer tabanca
        this.screenCenter = new THREE.Vector2(0, 0); // ekranın ortasındaki nişangah (0,0)

        this.isFiring = false;   // Tetiğe basılı tutuluyor mu?
        this.isAiming = false;   // Sağ tık ile nişan alma (ADS) aktif mi?
        this.onAimChange = null; // HUD ve PlayerController'a ADS durumu bildirimi
        this.onWeaponChange = null; // HUD'a aktif silah bildirimi
        this.onEmptyShot = null; // Mermi 0 iken ateş edilmeye çalışıldığında HUD uyarısı
        this.lastEmptyNotify = 0;
        this.hipFov = 55;
        this.recoilZ = 0;        // Geri tepme ofseti (hem normal hem ADS'te akıcı çalışır)
        this.lastShotTime = 0;   // Son merminin atıldığı zaman
        this.reloadTimeout = null;

        // Her silahın kendi şarjör ve yedek mermisi ayrı tutulur (silah değiştirip bedava reload hilesi önlenir)
        this.weaponStates = {};
        this.currentWeaponId = 'rifle';
        this.config = WEAPON_CONFIGS.rifle;
        this.resetAllWeapons(false);

        this.teamColor = 0xee4b2b; // Kendi takım rengimiz (varsayılan kırmızı)

        this.gun = null;
        this.muzzle = null;
        this.buildGunModel(this.currentWeaponId);

        this.bulletHoles = [];     // Duvardaki mermi deliklerini tutan liste
        this.maxBulletHoles = 30;  // Ekranda aynı anda en fazla 30 delik kalsın
    }

    /** Tüm silahların mermilerini başlangıç değerine doldurur (maç başı ve respawn) */
    resetAllWeapons(notify = true) {
        clearTimeout(this.reloadTimeout);
        this.isReloading = false;
        this.setAiming(false);

        Object.values(WEAPON_CONFIGS).forEach((cfg) => {
            this.weaponStates[cfg.id] = {
                ammo: cfg.maxAmmo,
                reserve: cfg.startReserve
            };
        });

        this.applyWeaponStats(this.currentWeaponId, notify);
        if (this.gun) this.gun.rotation.x = 0;
    }

    applyWeaponStats(weaponId, notify = true) {
        const cfg = WEAPON_CONFIGS[weaponId] || WEAPON_CONFIGS.rifle;
        const st = this.weaponStates[cfg.id];
        this.currentWeaponId = cfg.id;
        this.config = cfg;

        this.fireRate = cfg.fireRate;
        this.maxAmmo = cfg.maxAmmo;
        this.ammo = st.ammo;
        this.reserveAmmo = st.reserve;
        this.maxReserveAmmo = cfg.maxReserve;
        this.adsFov = cfg.adsFov;
        this.reloadTime = cfg.reloadTime;

        if (notify) {
            this.onAmmoChange?.(this.ammo, this.reserveAmmo, this.isReloading, false, this.reloadTime);
            this.onWeaponChange?.(this.currentWeaponId);
        }
    }

    /** Silah sınıfını değiştirir ('rifle' | 'shotgun' | 'sniper') */
    setWeapon(weaponId) {
        if (!WEAPON_CONFIGS[weaponId] || weaponId === this.currentWeaponId) return;

        // Mevcut silahın kalan mermisini kaydet ve devam eden reload/ADS'i iptal et
        this.weaponStates[this.currentWeaponId] = {
            ammo: this.ammo,
            reserve: this.reserveAmmo
        };
        clearTimeout(this.reloadTimeout);
        this.isReloading = false;
        this.isFiring = false;
        this.setAiming(false);
        this.recoilZ = 0;

        this.applyWeaponStats(weaponId, true);
        this.buildGunModel(weaponId);
        this.networkManager?.sendSelectWeapon(weaponId);
    }

    disposeGunModel() {
        if (!this.gun) return;
        this.camera.remove(this.gun);
        const disposedMats = new Set();
        this.gun.traverse((child) => {
            if (child.isMesh) {
                child.geometry?.dispose();
                if (child.material && !disposedMats.has(child.material)) {
                    disposedMats.add(child.material);
                    child.material.dispose();
                }
            }
        });
        this.gun = null;
        this.muzzle = null;
    }

    /** Seçili silaha özel 3B minimalist silah modeli oluşturur */
    buildGunModel(weaponId) {
        this.disposeGunModel();

        const group = new THREE.Group();
        const metalMat = new THREE.MeshStandardMaterial({
            color: 0x2b2d42,
            metalness: 0.7,
            roughness: 0.3
        });
        const darkMat = new THREE.MeshStandardMaterial({
            color: 0x161822,
            metalness: 0.6,
            roughness: 0.4
        });
        const accentMat = new THREE.MeshStandardMaterial({
            color: weaponId === 'shotgun' ? 0x8d5524 : 0x475569,
            metalness: 0.25,
            roughness: 0.55
        });

        // Namlu alevi: Ateş anında 45ms parlayıp söner
        let muzzleZ = -0.24;

        if (weaponId === 'shotgun') {
            // Pompalı: Daha geniş gövde + alt pompalama kundağı
            const body = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.11, 0.44), metalMat);
            const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.22), darkMat);
            barrel.position.set(0, 0.02, -0.28);
            const pump = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.06, 0.18), accentMat);
            pump.position.set(0, -0.045, -0.18);
            group.add(body, barrel, pump);
            muzzleZ = -0.40;
        } else if (weaponId === 'sniper') {
            // Keskin Nişancı: Uzun ince namlu + üst dürbün borusu
            const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.095, 0.48), metalMat);
            const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.34), darkMat);
            barrel.position.set(0, 0.015, -0.36);
            const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.22, 12), darkMat);
            scope.rotation.x = Math.PI / 2;
            scope.position.set(0, 0.08, -0.04);
            group.add(body, barrel, scope);
            muzzleZ = -0.54;
        } else {
            // Taramalı: Klasik dengeli gövde + şarjör
            const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.4), metalMat);
            const mag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.07), darkMat);
            mag.position.set(0, -0.09, -0.02);
            const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.12), darkMat);
            barrel.position.set(0, 0.015, -0.25);
            group.add(body, mag, barrel);
            muzzleZ = -0.32;
        }

        group.position.set(0.28, -0.22, -0.45);

        this.muzzle = new THREE.Object3D();
        this.muzzle.position.set(0, 0.015, muzzleZ);
        group.add(this.muzzle);

        // Namlu alevi (Muzzle Flash): Ateş anında 45ms parlayıp söner
        const flashGeo = new THREE.OctahedronGeometry(0.055, 0);
        const flashMat = new THREE.MeshBasicMaterial({
            color: 0xffd166,
            transparent: true,
            opacity: 0.92
        });
        this.muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
        this.muzzleFlash.visible = false;
        this.muzzle.add(this.muzzleFlash);

        this.gun = group;
        this.camera.add(this.gun);
        if (!this.camera.parent) {
            this.scene.add(this.camera);
        }
    }

    startFiring() {
        this.isFiring = this.config.auto;
        this.shoot(); // İlk tıklamada hiç beklemeden ateşle!
    }

    stopFiring() {
        this.isFiring = false;
    }

    setAiming(value) {
        const next = Boolean(value) && !this.isReloading;
        if (this.isAiming === next) return;
        this.isAiming = next;
        if (this.gun) {
            this.gun.visible = !(this.isAiming && this.config.useScope);
        }
        this.onAimChange?.(next);
    }

    toggleAiming() {
        this.setAiming(!this.isAiming);
    }

    update(delta = 0.016) {
        const dt = Math.min(delta, 0.05);

        if (this.isFiring && this.config.auto) {
            this.shoot();
        }

        // 1. Akıcı FOV yakınlaştırma (Silahın adsFov değerine göre: 34° / 44° / 18°)
        const targetFov = this.isAiming ? this.adsFov : this.hipFov;
        if (Math.abs(this.camera.fov - targetFov) > 0.05) {
            this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, 14 * dt);
            this.camera.updateProjectionMatrix();
        } else if (this.camera.fov !== targetFov) {
            this.camera.fov = targetFov;
            this.camera.updateProjectionMatrix();
        }

        // 2. Geri tepme sönümleme + 3B silah modelini ADS'te merkeze çekme
        this.recoilZ += (0 - this.recoilZ) * Math.min(1, 18 * dt);
        if (this.gun) {
            this.gun.visible = !(this.isAiming && this.config.useScope);
            const targetX = this.isAiming ? 0.0 : 0.28;
            const targetY = this.isAiming ? -0.145 : -0.22;
            const targetZ = (this.isAiming ? -0.35 : -0.45) + this.recoilZ;
            const lerpFactor = Math.min(1, 16 * dt);

            this.gun.position.x += (targetX - this.gun.position.x) * lerpFactor;
            this.gun.position.y += (targetY - this.gun.position.y) * lerpFactor;
            this.gun.position.z += (targetZ - this.gun.position.z) * lerpFactor;
        }
    }

    shoot() {
        if (this.isReloading) return;
        if (this.ammo <= 0) {
            this.soundManager?.playEmptyClick();
            const nowEmpty = performance.now();
            if (nowEmpty - this.lastEmptyNotify >= 300) {
                this.lastEmptyNotify = nowEmpty;
                this.onEmptyShot?.(this.reserveAmmo);
            }
            return;
        }

        const now = performance.now();
        if (now - this.lastShotTime < this.fireRate) return;
        this.lastShotTime = now;
        this.ammo -= 1;
        this.weaponStates[this.currentWeaponId].ammo = this.ammo;
        this.onAmmoChange?.(this.ammo, this.reserveAmmo, this.isReloading, true, this.reloadTime);
        this.soundManager?.playShoot(false, 0, this.currentWeaponId);

        // Geri tepme (Recoil) efekti
        this.recoilZ = this.isAiming ? this.config.recoilAds : this.config.recoilHip;

        if (this.muzzleFlash) {
            const flashScale = this.currentWeaponId === 'rifle' ? 1.0 : 1.45;
            this.muzzleFlash.visible = true;
            this.muzzleFlash.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
            this.muzzleFlash.scale.setScalar(flashScale * (0.85 + Math.random() * 0.35));
            clearTimeout(this.muzzleFlashTimer);
            this.muzzleFlashTimer = setTimeout(() => {
                if (this.muzzleFlash) this.muzzleFlash.visible = false;
            }, 45);
        }

        // Haritadaki duvar/hedefler + Odadaki diğer oyuncuların 3B gövdeleri ve kafaları:
        const remoteTargets = [];
        if (this.networkManager) {
            Object.values(this.networkManager.remotePlayers).forEach((m) => {
                if (!m.visible) return;
                remoteTargets.push(m);
                if (m.userData.headMesh) remoteTargets.push(m.userData.headMesh);
            });
        }
        const shootables = [...this.arenaMap.mapGroup.children, ...remoteTargets];

        const startPoint = new THREE.Vector3();
        this.muzzle.getWorldPosition(startPoint);

        const spread = this.isAiming ? this.config.adsSpread : this.config.hipSpread;
        const pellets = this.config.pellets || 1;
        // Pompalı için aynı oyuncuya değen saçmaları tek pakette toplamak üzere harita:
        const hitBatch = {}; // { `${playerId}:${isHead}`: { targetId, isHead, count } }

        for (let i = 0; i < pellets; i++) {
            const aimPoint = new THREE.Vector2(
                spread > 0 ? (Math.random() - 0.5) * 2 * spread : 0,
                spread > 0 ? (Math.random() - 0.5) * 2 * spread : 0
            );
            this.raycaster.setFromCamera(aimPoint, this.camera);

            const intersects = this.raycaster.intersectObjects(shootables, false);

            if (intersects.length === 0) {
                const skyPoint = this.raycaster.ray.at(60, new THREE.Vector3());
                this.createTracer(skyPoint, startPoint);
                if (i === 0) {
                    this.networkManager?.sendShoot(startPoint, skyPoint, null);
                }
                continue;
            }

            this.createTracer(intersects[0].point, startPoint);
            const hitObject = intersects[0].object;
            let worldNormal = null;

            if (hitObject.userData.playerId) {
                const targetId = hitObject.userData.playerId;
                const isHead = Boolean(hitObject.userData.isHead);
                const key = `${targetId}:${isHead ? 1 : 0}`;
                if (!hitBatch[key]) {
                    hitBatch[key] = { targetId, isHead, count: 0 };
                }
                hitBatch[key].count += 1;
            } else if (hitObject.userData.isTarget) {
                this.soundManager?.playHitmarker();
                hitObject.userData.hp -= 1;
                hitObject.material.color.setHex(0xff2222);
                setTimeout(() => {
                    hitObject.material.color.setHex(0xffaa00);
                }, 120);

                if (hitObject.userData.hp <= 0) {
                    const randomX = (Math.random() - 0.5) * 40;
                    const randomZ = (Math.random() - 0.5) * 40;
                    hitObject.position.set(randomX, 0.9, randomZ);
                    hitObject.userData.collider.setFromObject(hitObject);
                    hitObject.userData.hp = 3;
                }
            } else {
                this.createBulletHole(intersects[0]);
                worldNormal = intersects[0].face.normal
                    .clone()
                    .transformDirection(hitObject.matrixWorld);
            }

            // Çoklu saçmada ağ trafiğini yormamak için en fazla 3 tracer'ı karşıya yolla
            if (i < 3) {
                this.networkManager?.sendShoot(startPoint, intersects[0].point, worldNormal);
            }
        }

        // Toplanan vuruşları sunucuya gönder (pompalıda tek pakette birleştirilmiş)
        Object.values(hitBatch).forEach(({ targetId, isHead, count }) => {
            this.networkManager?.sendHit(targetId, isHead, count);
        });
    }

    reload() {
        if (this.isReloading || (this.ammo === this.maxAmmo) || this.reserveAmmo <= 0) {
            return;
        }
        this.setAiming(false);
        this.isReloading = true;
        this.onAmmoChange?.(this.ammo, this.reserveAmmo, this.isReloading, false, this.reloadTime);
        this.soundManager?.playReload();

        if (this.gun) this.gun.rotation.x = -0.4;

        const needed = this.maxAmmo - this.ammo;
        const duration = this.reloadTime || 1200;

        clearTimeout(this.reloadTimeout);
        this.reloadTimeout = setTimeout(() => {
            const toLoad = Math.min(needed, this.reserveAmmo);
            this.ammo += toLoad;
            this.reserveAmmo -= toLoad;
            this.weaponStates[this.currentWeaponId] = {
                ammo: this.ammo,
                reserve: this.reserveAmmo
            };

            this.isReloading = false;
            this.onAmmoChange?.(this.ammo, this.reserveAmmo, this.isReloading, false, this.reloadTime);

            if (this.gun) this.gun.rotation.x = 0;
        }, duration);
    }

    /** Aktif silahın şarjör boyutuna uygun mermi ekler (Taramalı +30, Pompalı +6, Sniper +5) */
    addAmmo(amount) {
        const toAdd = amount ?? this.config.pickupAmount ?? 30;
        const before = this.reserveAmmo;
        this.reserveAmmo = Math.min(this.maxReserveAmmo, this.reserveAmmo + toAdd);
        this.weaponStates[this.currentWeaponId].reserve = this.reserveAmmo;
        const gained = this.reserveAmmo - before;
        if (gained > 0) {
            this.onAmmoChange?.(this.ammo, this.reserveAmmo, this.isReloading, false, this.reloadTime);
        }
        return gained;
    }

    createTracer(endPoint, customStartPoint = null, color = this.teamColor) {
        const startPoint = new THREE.Vector3();
        if (customStartPoint) {
            startPoint.set(customStartPoint.x, customStartPoint.y, customStartPoint.z);
        } else {
            this.muzzle.getWorldPosition(startPoint);
        }

        const geometry = new THREE.BufferGeometry().setFromPoints([startPoint, endPoint]);
        const material = new THREE.LineBasicMaterial({ color });
        const tracerLine = new THREE.Line(geometry, material);

        this.scene.add(tracerLine);

        setTimeout(() => {
            this.scene.remove(tracerLine);
            geometry.dispose();
            material.dispose();
        }, 60);
    }

    createBulletHole(hit, color = this.teamColor) {
        const holeGeo = new THREE.CircleGeometry(0.11, 12);
        const holeMat = new THREE.MeshBasicMaterial({ color });
        const hole = new THREE.Mesh(holeGeo, holeMat);

        const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        hole.position.copy(hit.point).addScaledVector(normal, 0.005);
        hole.lookAt(hit.point.clone().add(normal));

        this.scene.add(hole);
        this.bulletHoles.push(hole);

        if (this.bulletHoles.length > this.maxBulletHoles) {
            const oldestHole = this.bulletHoles.shift();
            this.scene.remove(oldestHole);
            oldestHole.geometry.dispose();
            oldestHole.material.dispose();
        }
    }

    createRemoteShot(start, end, normal, color = 0xee4b2b, weaponId = 'rifle') {
        const endVec = new THREE.Vector3(end.x, end.y, end.z);
        this.createTracer(endVec, start, color);

        const dist = this.camera.position.distanceTo(new THREE.Vector3(start.x, start.y, start.z));
        this.soundManager?.playShoot(true, dist, weaponId);

        if (normal) {
            const normVec = new THREE.Vector3(normal.x, normal.y, normal.z);
            const holeGeo = new THREE.CircleGeometry(0.11, 12);
            const holeMat = new THREE.MeshBasicMaterial({ color });
            const hole = new THREE.Mesh(holeGeo, holeMat);

            hole.position.copy(endVec).addScaledVector(normVec, 0.005 + Math.random() * 0.004);
            hole.lookAt(endVec.clone().add(normVec));

            this.scene.add(hole);
            this.bulletHoles.push(hole);
            if (this.bulletHoles.length > this.maxBulletHoles) {
                const oldestHole = this.bulletHoles.shift();
                this.scene.remove(oldestHole);
                oldestHole.geometry.dispose();
                oldestHole.material.dispose();
            }
        }
    }

    dispose() {
        clearTimeout(this.reloadTimeout);
        this.disposeGunModel();
        this.bulletHoles.forEach((hole) => {
            this.scene.remove(hole);
            hole.geometry.dispose();
            hole.material.dispose();
        });
        this.bulletHoles = [];
    }
}

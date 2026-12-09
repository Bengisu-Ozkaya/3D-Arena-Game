import * as THREE from 'three';

export class WeaponSystem {
    constructor(scene, camera, arenaMap, onAmmoChange) {
        this.scene = scene
        this.camera = camera
        this.arenaMap = arenaMap
        this.onAmmoChange = onAmmoChange;

        this.networkManager = null; // Çok oyunculu için mermi ateş edildi mi diye izlemek için
        this.soundManager = null;   // Web Audio API ses motoru bağlantısı

        this.raycaster = new THREE.Raycaster(); // lazer tabanca

        this.screenCenter = new THREE.Vector2(0, 0); // ekranın oratsındaki nişangah (0,0)

        this.isFiring = false;   // Tetiğe basılı tutuluyor mu?
        this.isAiming = false;   // Sağ tık ile nişan alma (ADS) aktif mi?
        this.onAimChange = null; // HUD ve PlayerController'a ADS durumu bildirimi
        this.hipFov = 55;
        this.adsFov = 34;
        this.recoilZ = 0;        // Geri tepme ofseti (hem normal hem ADS'te akıcı çalışır)
        this.fireRate = 130;     // İki mermi arası bekleme süresi (ms)
        this.lastShotTime = 0;   // Son merminin atıldığı zaman

        this.maxAmmo = 30 // max cephane
        this.ammo = 30 // başlangıçtaki mermi sayısı
        this.isReloading = false
        this.reserveAmmo = 90; // Cebimizdeki yedek mermi sayısı
        this.maxReserveAmmo = 150; // Cephane kutularıyla taşınabilecek maksimum yedek mermi

        this.teamColor = 0xee4b2b; // Kendi takım rengimiz (varsayılan kırmızı)

        this.initGun()

        this.bulletHoles = [];     // Duvardaki mermi deliklerini tutan liste
        this.maxBulletHoles = 30;  // Ekranda aynı anda en fazla 30 delik kalsın
    }

    initGun() {
        // 1. Minimalist metalik silah gövdesi (En: 0.08, Boy: 0.1, Uzunluk: 0.4)
        const gunGeo = new THREE.BoxGeometry(0.08, 0.1, 0.4);
        const gunMat = new THREE.MeshStandardMaterial({
            color: 0x2b2d42, // Koyu metalik gri-lacivert
            metalness: 0.7,  // Metal parlaklığı
            roughness: 0.3   // Hafif pürüzsüz
        });
        this.gun = new THREE.Mesh(gunGeo, gunMat);

        // Kameraya göre konumu: Sağda (+0.28), Aşağıda (-0.22), İleride (-0.45)
        this.gun.position.set(0.28, -0.22, -0.45);

        // 2. Namlunun tam ucuna görünmez bir "Namlu Ucu Noktası" (Muzzle) koyuyoruz:
        this.muzzle = new THREE.Object3D();
        this.muzzle.position.set(0, 0, -0.21); // Silahın ön ucu
        this.gun.add(this.muzzle);

        // 3. Silahı kameraya, kamerayı da sahneye bağla!
        this.camera.add(this.gun);
        this.scene.add(this.camera);
    }

    startFiring() {
        this.isFiring = true;
        this.shoot(); // İlk tıklamada hiç beklemeden ilk mermiyi ateşle!
    }

    stopFiring() {
        this.isFiring = false;
    }

    setAiming(value) {
        const next = Boolean(value) && !this.isReloading;
        if (this.isAiming === next) return;
        this.isAiming = next;
        this.onAimChange?.(next);
    }

    toggleAiming() {
        this.setAiming(!this.isAiming);
    }

    update(delta = 0.016) {
        const dt = Math.min(delta, 0.05);

        if (this.isFiring) {
            this.shoot();
        }

        // 1. Akıcı FOV yakınlaştırma (55° -> 34°)
        const targetFov = this.isAiming ? this.adsFov : this.hipFov;
        if (Math.abs(this.camera.fov - targetFov) > 0.05) {
            this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, 14 * dt);
            this.camera.updateProjectionMatrix();
        } else if (this.camera.fov !== targetFov) {
            this.camera.fov = targetFov;
            this.camera.updateProjectionMatrix();
        }

        // 2. Geri tepme sönümleme + 3B silah modelini ADS'te merkeze çekme
        this.recoilZ += (0 - this.recoilZ) * Math.min(1, 20 * dt);
        if (this.gun) {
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
            return;
        }

        const now = performance.now(); // Şu anki milisaniye
        if (now - this.lastShotTime < this.fireRate) return; // 130ms dolmadıysa ateş etme!
        this.lastShotTime = now; // Son atış saatini güncelle
        this.ammo -= 1
        this.onAmmoChange?.(this.ammo, this.reserveAmmo, this.isReloading, true);
        this.soundManager?.playShoot(false);

        // Geri tepme (Recoil) efekti: ADS sırasında daha kontrollü geri tepme
        this.recoilZ = this.isAiming ? 0.035 : 0.07;

        this.raycaster.setFromCamera(this.screenCenter, this.camera)

        // Haritadaki duvar/hedefler + Odadaki diğer oyuncuların 3B gövdelerini tek listede tara:
        const remoteTargets = [];
        if (this.networkManager) {
            Object.values(this.networkManager.remotePlayers).forEach((m) => {
                if (!m.visible) return;
                remoteTargets.push(m);
                if (m.userData.headMesh) remoteTargets.push(m.userData.headMesh);
            });
        }
        const shootables = [...this.arenaMap.mapGroup.children, ...remoteTargets];

        // false = sadece ana gövdeleri tara (silah alt parçalarıyla karışmasın)
        const intersects = this.raycaster.intersectObjects(shootables, false);

        // 1. Işın hiçbir şeye çarpmadıysa (gökyüzüne sıkıldıysa):
        if (intersects.length === 0) {
            const skyPoint = this.raycaster.ray.at(60, new THREE.Vector3());
            this.createTracer(skyPoint);

            const startPoint = new THREE.Vector3();
            this.muzzle.getWorldPosition(startPoint);
            this.networkManager?.sendShoot(startPoint, skyPoint, null);
            return;
        }

        this.createTracer(intersects[0].point);
        const hitObject = intersects[0].object;
        let worldNormal = null;

        // 2. Çarptığımız şey GERÇEK BİR RAKİP OYUNCU MU?
        if (hitObject.userData.playerId) {
            this.networkManager?.sendHit(hitObject.userData.playerId, Boolean(hitObject.userData.isHead));

            // 3. Yoksa antrenman hedefi mi?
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

            // 4. Duvar, siper veya zeminse mermi deliği bırak!
        } else {
            this.createBulletHole(intersects[0]);
            worldNormal = intersects[0].face.normal
                .clone()
                .transformDirection(hitObject.matrixWorld);
        }

        // Her atışı (ister rakibe ister duvara) karşı ekrana lazer olarak gönder:
        const startPoint = new THREE.Vector3();
        this.muzzle.getWorldPosition(startPoint);
        this.networkManager?.sendShoot(startPoint, intersects[0].point, worldNormal);


    }

    reload() {
        if (this.isReloading || (this.ammo == this.maxAmmo) || this.reserveAmmo <= 0) {
            return
        } else {
            this.setAiming(false);
            this.isReloading = true
            this.onAmmoChange?.(this.ammo, this.reserveAmmo, this.isReloading);
            this.soundManager?.playReload();

            this.gun.rotation.x = -0.4

            const needed = this.maxAmmo - this.ammo;

            setTimeout(() => {
                //mermi doldurma
                const toLoad = Math.min(needed, this.reserveAmmo);
                this.ammo += toLoad;         // Şarjöre ekle (7 + 23 = 30 veya 7 + 10 = 17)
                this.reserveAmmo -= toLoad;  // Cepten düş (90 - 23 = 67 veya 10 - 10 = 0)

                this.isReloading = false
                this.onAmmoChange?.(this.ammo, this.reserveAmmo, this.isReloading);

                this.gun.rotation.x = 0
            }, 1200);

        }
    }

    addAmmo(amount = 30) {
        const before = this.reserveAmmo;
        this.reserveAmmo = Math.min(this.maxReserveAmmo, this.reserveAmmo + amount);
        const gained = this.reserveAmmo - before;
        if (gained > 0) {
            this.onAmmoChange?.(this.ammo, this.reserveAmmo, this.isReloading);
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

        // İki nokta arasına çizgi geometrisi oluştur
        const geometry = new THREE.BufferGeometry().setFromPoints([startPoint, endPoint]);
        const material = new THREE.LineBasicMaterial({ color });
        const tracerLine = new THREE.Line(geometry, material);

        this.scene.add(tracerLine);

        // 60 milisaniye sonra çizgiyi sahneden ve ekran kartı hafızasından (VRAM) sil!
        setTimeout(() => {
            this.scene.remove(tracerLine);
            geometry.dispose();
            material.dispose();
        }, 60);
    }

    createBulletHole(hit, color = this.teamColor) {
        // 6cm yarıçapında küçük koyu siyah mermi izi dairesi
        const holeGeo = new THREE.CircleGeometry(0.11, 12);
        const holeMat = new THREE.MeshBasicMaterial({ color });
        const hole = new THREE.Mesh(holeGeo, holeMat);

        // Çarptığımız yüzeyin dünya uzayındaki bakış yönünü (Normal) al:
        const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);

        // Z-Fighting (titreme) olmasın diye duvarın 5 milimetre (0.005m) önüne koy:
        hole.position.copy(hit.point).addScaledVector(normal, 0.005);

        // Dairenin yüzünü duvarın baktığı yöne çevir (duvara tam paralel yapışsın):
        hole.lookAt(hit.point.clone().add(normal));

        this.scene.add(hole);
        this.bulletHoles.push(hole);

        // Eğer 30 delik sınırını aştıysak EN ESKİ deliği sahneden ve VRAM'den sil!
        if (this.bulletHoles.length > this.maxBulletHoles) {
            const oldestHole = this.bulletHoles.shift(); // İlk gireni listeden çıkar
            this.scene.remove(oldestHole);
            oldestHole.geometry.dispose();
            oldestHole.material.dispose();
        }
    }

    createRemoteShot(start, end, normal, color = 0xee4b2b) {
        const endVec = new THREE.Vector3(end.x, end.y, end.z);
        this.createTracer(endVec, start, color);

        const dist = this.camera.position.distanceTo(new THREE.Vector3(start.x, start.y, start.z));
        this.soundManager?.playShoot(true, dist);

        // Eğer mermi bir duvara/zemine çarptıysa (normal varsa) karşı ekranda da mermi deliği aç!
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
        if (this.gun) {
            this.camera.remove(this.gun);
            this.gun.geometry.dispose();
            this.gun.material.dispose();
        }
        this.bulletHoles.forEach(hole => {
            this.scene.remove(hole);
            hole.geometry.dispose();
            hole.material.dispose();
        });
        this.bulletHoles = [];
    }
}
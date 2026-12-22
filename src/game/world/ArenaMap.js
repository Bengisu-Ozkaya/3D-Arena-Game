import * as THREE from 'three';
import { getTeamTheme } from '../constants/TeamThemes';

export class ArenaMap {
  constructor(scene) {
    this.scene = scene;

    // Haritadaki tüm görsel nesneleri tek bir grup altında topluyoruz.
    // Bu sayede haritayı tek seferde açıp kapatabilir veya silebiliriz.
    this.mapGroup = new THREE.Group();

    this.colliders = [] //çarpışmaları tutuyor
    this.perimeterColliders = [] //Haritanın sınır duvarlarının colliderı
    this.obstacles = [] //Saklanabilen engeller/siperler
    this.jumpPads = [] //zıplama pedlerinin konumu, yarıçapı ve fırlatma gücü
    this.currentMapId = null //aktif harita id'si
    //Takım renkleri
    this.teamColors = { red: 'crimson', blue: 'blue' }
    this.redTeamMat = null /*sadece hex kodu değiştirerek siperlerin renigin değiştirebiliriz */
    this.blueTeamMat = null

    /*Oluşturulan harştaı tek bir yerde tutmak için group oluşturuluyor */
    this.dynamicGroup = new THREE.Group()
    this.mapGroup.add(this.dynamicGroup)

    /*Işık, zemin, duvarlar ve haritayı kurar*/
    this.initLights();
    this.initFloor();
    this.initPerimeterWalls();
    this.setMap('classic');

    // Tüm harita grubunu ana Three.js sahnesine ekliyoruz
    this.scene.add(this.mapGroup);
  }

  setMap(mapId = 'classic') {
    const targetMap = mapId === 'towers' ? 'towers' : 'classic';
    if (this.currentMapId === targetMap) return;
    this.currentMapId = targetMap;

    // Eski siper ve jump pad'leri VRAM'den temizle
    const disposedMats = new Set();
    this.dynamicGroup.traverse((child) => {
      if (child.isMesh) {
        child.geometry?.dispose();
        if (child.material && !disposedMats.has(child.material)) {
          disposedMats.add(child.material);
          child.material.dispose();
        }
      }
    });
    this.dynamicGroup.clear();

    // Dizi referanslarını bozmadan sıfırla (PlayerController & Minimap aynı diziyi okur!)
    this.colliders.length = 0;
    this.colliders.push(...this.perimeterColliders);
    this.obstacles.length = 0;
    this.jumpPads.length = 0;

    this.initCovers(targetMap);
    this.initJumpPads(targetMap);
  }

  /**
   * 1. IŞIKLANDIRMA:
   * MeshStandardMaterial veya MeshLambertMaterial gibi gerçekçi materyallerin
   * görünebilmesi için ışık ZORUNLUDUR (MeshBasicMaterial ışıksız da görünür ama 3D derinlik vermez).
   */
  initLights() {
    // AmbientLight: Her yönden eşit gelen yumuşak ışık. Gölgelerin zifiri karanlık olmasını engeller.
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambientLight);

    // Yönlü Işık (DirectionalLight): Güneş gibi belirli bir açıdan vuran ışık. Nesnelerin kenarlarını belirginleştirir.
    const sunLight = new THREE.DirectionalLight(0xffffff, 0.8);
    sunLight.position.set(20, 40, 20); // Sağ-üst-çaprazdan sahneye vursun
    this.scene.add(sunLight);
  }

  /**
   * 2. ZEMİN (FLOOR):
   * 60x60 birimlik taktiksel ızgara, orta alan çemberi ve takım üs çizgileri içeren prosedürel zemin.
   */
  createFloorTexture() {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Koyu taktiksel antrasit zemin
    ctx.fillStyle = '#4c525e';
    ctx.fillRect(0, 0, size, size);

    const redCss = getTeamTheme('red', this.teamColors).css;
    const blueCss = getTeamTheme('blue', this.teamColors).css;

    // Kuzey (red slot) ve Güney (blue slot) üs bölgeleri için hafif renk vurgusu
    ctx.fillStyle = `${redCss}1a`;
    ctx.fillRect(0, 0, size, size * 0.25);
    ctx.fillStyle = `${blueCss}1a`;
    ctx.fillRect(0, size * 0.75, size, size * 0.25);

    // 5 metrelik ince taktiksel ızgara (60m / 12 = 5m)
    const step = size / 12;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    for (let i = 1; i < 12; i++) {
      const p = i * step;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Takım üs sınır çizgileri (z = -15 ve z = +15)
    ctx.lineWidth = 5;
    ctx.strokeStyle = `${redCss}73`;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.25);
    ctx.lineTo(size, size * 0.25);
    ctx.stroke();

    ctx.strokeStyle = `${blueCss}73`;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.75);
    ctx.lineTo(size, size * 0.75);
    ctx.stroke();

    // Orta saha çizgisi (z = 0)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    // Orta alan çemberi (6m yarıçap + iç halka)
    const center = size / 2;
    const outerR = (6 / 60) * size;
    const innerR = (2.2 / 60) * size;

    ctx.strokeStyle = 'rgba(0, 255, 136, 0.35)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(center, center, outerR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(center, center, innerR, 0, Math.PI * 2);
    ctx.stroke();

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }

  initFloor() {
    const floorGeo = new THREE.PlaneGeometry(60, 60);
    const floorTexture = this.createFloorTexture();
    const floorMat = new THREE.MeshLambertMaterial({
      map: floorTexture
    });
    this.floorMat = floorMat;

    const floor = new THREE.Mesh(floorGeo, floorMat);
    // PlaneGeometry varsayılan olarak dik durur; zemine yatırmak için X ekseninde -90 derece çeviriyoruz
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;

    this.mapGroup.add(floor);
  }

  /**
   * 3. ÇEVRE SINIR DUVARLARI:
   * Oyuncunun arenadan dışarı düşmesini engelleyen 4 adet dış duvar.
   */
  initPerimeterWalls() {
    const wallHeight = 5;
    const arenaSize = 60;
    const halfSize = arenaSize / 2;
    const wallThickness = 1;

    const wallMat = new THREE.MeshLambertMaterial({
      color: 0x3a3a42 // Koyu gri duvarlar
    });

    // 4 duvarın konum ve boyut tanımları: [genişlik, yükseklik, derinlik, x, y, z]
    const wallsConfig = [
      // Kuzey Duvarı (İleri)
      { size: [arenaSize, wallHeight, wallThickness], pos: [0, wallHeight / 2, -halfSize] },
      // Güney Duvarı (Geri)
      { size: [arenaSize, wallHeight, wallThickness], pos: [0, wallHeight / 2, halfSize] },
      // Batı Duvarı (Sol)
      { size: [wallThickness, wallHeight, arenaSize], pos: [-halfSize, wallHeight / 2, 0] },
      // Doğu Duvarı (Sağ)
      { size: [wallThickness, wallHeight, arenaSize], pos: [halfSize, wallHeight / 2, 0] },
    ];

    wallsConfig.forEach(config => {
      const geo = new THREE.BoxGeometry(...config.size);
      const wall = new THREE.Mesh(geo, wallMat);
      wall.position.set(...config.pos);

      //PerimeterWall Collider
      const box = new THREE.Box3().setFromObject(wall);
      this.perimeterColliders.push(box);

      this.mapGroup.add(wall);
    });
  }

  /**
   * 4. TAKTİKSEL SİPERLER VE ENGELLER (COVERS):
   * Klasik arena FPS'lerde oyuncuların arkasına saklanabileceği siper kutuları ve sütunlar.
   */
  setTeamColors(teamColors) {
    if (!teamColors) return;
    this.teamColors = { ...teamColors };
    const redHex = getTeamTheme('red', this.teamColors).hex;
    const blueHex = getTeamTheme('blue', this.teamColors).hex;
    if (this.redTeamMat) this.redTeamMat.color.setHex(redHex);
    if (this.blueTeamMat) this.blueTeamMat.color.setHex(blueHex);
    this.obstacles.forEach((o) => {
      if (o.team === 'red') o.color = `#${redHex.toString(16).padStart(6, '0')}`;
      if (o.team === 'blue') o.color = `#${blueHex.toString(16).padStart(6, '0')}`;
    });
    if (this.floorMat) {
      this.floorMat.map?.dispose();
      this.floorMat.map = this.createFloorTexture();
      this.floorMat.needsUpdate = true;
    }
  }

  initCovers(mapId) {
    const redTheme = getTeamTheme('red', this.teamColors);
    const blueTheme = getTeamTheme('blue', this.teamColors);

    const redTeamMat = new THREE.MeshLambertMaterial({
      color: redTheme.hex
    });

    const blueTeamMat = new THREE.MeshLambertMaterial({
      color: blueTheme.hex
    });

    this.redTeamMat = redTeamMat;
    this.blueTeamMat = blueTeamMat;



    // Çeşitli taktiksel engeller [genişlik, yükseklik, derinlik, x, y, z, materyal]
    const obstacles = mapId === 'towers' ? [
      // 4 Yüksek Merkez Kulesi (Yanlardakinden 2 birim daha yüksek: 6m — Jump Pad ile çıkılır)
      { size: [3, 6, 3], pos: [-8, 3, -8], mat: redTeamMat },
      { size: [3, 6, 3], pos: [8, 3, -8], mat: redTeamMat },
      { size: [3, 6, 3], pos: [-8, 3, 8], mat: blueTeamMat },
      { size: [3, 6, 3], pos: [8, 3, 8], mat: blueTeamMat },
      // Orta Yakın Mesafe Siperleri
      { size: [1.5, 2, 4], pos: [-5, 1, 0], mat: blueTeamMat },
      { size: [1.5, 2, 4], pos: [5, 1, 0], mat: redTeamMat },
      // Takım Üs Siperleri
      { size: [14, 3, 1.5], pos: [0, 1.5, -17], mat: redTeamMat },
      { size: [14, 3, 1.5], pos: [0, 1.5, 17], mat: blueTeamMat },
      // Yüksek Yan Kanat Platformları (4m — Jump Pad ile üstüne çıkılır)
      { size: [2.5, 4, 12], pos: [-22, 2, 0], mat: blueTeamMat },
      { size: [2.5, 4, 12], pos: [22, 2, 0], mat: redTeamMat },
    ] : [
      // Merkez Yapı (Orta alan çatışmaları için 4 adet siper)
      { size: [4, 2, 1], pos: [-5, 1, -5], mat: redTeamMat },
      { size: [4, 2, 1], pos: [5, 1, -5], mat: blueTeamMat },
      { size: [4, 2, 1], pos: [-5, 1, 5], mat: blueTeamMat },
      { size: [4, 2, 1], pos: [5, 1, 5], mat: redTeamMat },

      // Yüksek Siperler
      { size: [18, 4, 1], pos: [0, 2, 15], mat: blueTeamMat },
      { size: [18, 4, 1], pos: [0, 2, -15], mat: redTeamMat },

      // Köşe Yüksek Sütunlar (Keskin nişancı/saklanma noktaları)
      { size: [2, 6, 2], pos: [-15, 3, -15], mat: redTeamMat },
      { size: [2, 6, 2], pos: [15, 3, -15], mat: redTeamMat },
      { size: [2, 6, 2], pos: [-15, 3, 15], mat: blueTeamMat },
      { size: [2, 6, 2], pos: [15, 3, 15], mat: blueTeamMat },

      // Yan Kanat Siperleri
      { size: [1, 2, 8], pos: [-20, 1, 0], mat: blueTeamMat },
      { size: [1, 2, 8], pos: [20, 1, 0], mat: redTeamMat },
    ];

    obstacles.forEach(obs => {
      const geo = new THREE.BoxGeometry(...obs.size);
      const mesh = new THREE.Mesh(geo, obs.mat);
      mesh.position.set(...obs.pos);

      //Covers Collider
      const box = new THREE.Box3().setFromObject(mesh);
      this.colliders.push(box);

      this.obstacles.push({
        x: obs.pos[0],
        z: obs.pos[2],
        w: obs.size[0],
        d: obs.size[2],
        team: obs.mat === redTeamMat ? 'red' : 'blue',
        color: `#${obs.mat.color.getHexString()}`
      });

      this.dynamicGroup.add(mesh);
    });
  }

  /**
   * 5. ZIPLAMA PEDLERİ (JUMP PADS):
   * Üstüne basıldığında oyuncuyu havaya fırlatarak yüksek siper ve köşe sütunlarına çıkmasını sağlar.
   */
  initJumpPads(mapId) {
    const padPositions = mapId === 'towers' ? [
      [-8, -13], [8, -13], [-8, 13], [8, 13],
      [-19, 0], [19, 0]
    ] :
      [[-12, -11],
      [12, -11],
      [-12, 11],
      [12, 11],
      [18, 19],
      [-18, 19],
      [18, -19],
      [-18, -19],
      ];

    const baseMat = new THREE.MeshLambertMaterial({
      color: 0x1e2230
    });
    const glowMat = new THREE.MeshLambertMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 0.85
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    padPositions.forEach(([x, z]) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.3, 0.12, 16), baseMat);
      base.position.set(x, 0.06, z);

      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.14, 16), glowMat);
      core.position.set(x, 0.08, z);

      const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.82, 24), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.22, z);

      this.dynamicGroup.add(base, core, ring);
      this.jumpPads.push({ x, z, radius: 1.25, boost: 23.5 });
    });
  }

  /**
   * Haritayı sahneden tamamen temizlemek gerektiğinde (hafıza optimizasyonu)
   */
  dispose() {
    this.mapGroup.traverse(child => {
      if (child.isMesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach(m => {
            m.map?.dispose();
            m.dispose();
          });
        } else {
          child.material.map?.dispose();
          child.material.dispose();
        }
      }
    });
    this.scene.remove(this.mapGroup);
  }
}

# Çok Platformlu Minimalist Arena FPS - Mimari Dokümantasyonu (ARCHITECTURE.md)

Bu dokümantasyon, projenin modüler yapısını, veri akışını, fizik/çatışma algoritmalarını ve haftalık teslimat/test sonuçlarını kayıt altına almak amacıyla tutulmaktadır.

---

## 1. Teknoloji Yığını (Tech Stack)
* **Frontend / Oyun Motoru:** Three.js (r187) + React 19 + Vite
* **Hedef Platformlar:** Web, Masaüstü (Electron/Tauri), Mobil (Capacitor ile Android APK)
* **Backend (3. Hafta):** Python (FastAPI) + WebSockets
* **Dağıtım (5. Hafta):** Docker & Google Cloud Run

---

## 2. Proje Klasör Mimarisi ve Sorumluluk Dağılımı

Oyun motoru mantığı ile React UI bileşenlerini birbirinden izole etmek için **ayrık sorumluluk (Separation of Concerns)** prensibi uygulanmıştır:

```text
backend/
└── main.py                     # FastAPI WebSocket sunucusu: oda/lobi yönetimi, takım dengesi, hasar/skor ve 3sn respawn.
src/
├── game/
│   ├── world/
│   │   ├── ArenaMap.js         # Harita geometrileri (zemin, duvarlar, siperler, hedefler), ışıklar ve AABB collider havuzu.
│   │   └── PickupManager.js    # Haritadaki toplanabilir Can (+30 HP) ve Cephane (+30 Mermi) kutularının 3B görsel ve animasyon yöneticisi.
│   ├── controls/
│   │   ├── PlayerController.js # Hibrit Kontrol & Fizik Merkezi: WASD/Joystick, Yerçekimi, Zıplama, Çömelme ve Çarpışma.
│   │   └── VirtualJoystick.js  # Mobil ekran için saf JavaScript analog dokunmatik joystick modülü.
│   ├── combat/
│   │   ├── WeaponConfigs.js    # Taramalı, Pompalı ve Keskin Nişancı silah sınıflarının parametre tanımları.
│   │   └── WeaponSystem.js     # Raycasting/saçma ateş sistemi, 3B silah modelleri, ADS/dürbün, mermi izi ve silah bazlı cephane yönetimi.
│   ├── audio/
│   │   └── SoundManager.js     # Web Audio API ile sıfır dış dosya gerektiren gerçek zamanlı prosedürel ses sentezleyici.
│   └── network/
│       └── NetworkManager.js   # WebSocket istemcisi: Lobi/Takım komutları, Entity Interpolation (Lerp) ve Delta Filtering.
├── components/
│   ├── LobbyModal.jsx          # 4 aşamalı Lobi arayüzü (Ana Menü, Oda Kur, Odaya Katıl, Bekleme Odası).
│   ├── PauseScoreboard.jsx     # Maç içi duraklatma ve canlı takım/oyuncu istatistik ekranı (Total Skor, K/D).
│   ├── Minimap.jsx             # 2B Canvas tabanlı taktiksel mini harita (siperler, kutular, takım arkadaşları, ateş eden rakipler ve görüş konisi).
│   └── GameHUD.jsx             # Oyun içi HUD, Mobil Tuşlar, Respawn ve Maç Sonu (Zafer/Yenilgi) ekranı.
├── App.jsx                     # Three.js sahne döngüsü, modül orkestrasyonu ve bileşenlere prop aktarımı.
├── index.css                   # Tam ekran kilidi, dokunmatik zoom ve sayfa esnemesi (overscroll) engelleme kuralları.
ARCHITECTURE.md                 # Haftalık teknik dokümantasyon ve mimari analiz dosyası.
```

---

## 3. 1. Hafta Mimarisi: 3D Sahne, Harita ve Hibrit Kontroller

### 3.1. Rendering ve Oyun Döngüsü (Game Loop)
* **Three.js Scene:** Tüm 3D nesnelerin barındığı hiyerarşik ağaç yapısı.
* **PerspectiveCamera:** İnsan gözü perspektifine uygun (`FOV: 55°`, `Near: 0.1m`, `Far: 1000m`) 1. şahıs bakış kamerası.
* **WebGLRenderer:** Donanım ivmeli (GPU) çizim motoru (`antialias: true`, mobil ısınma önlemi için `devicePixelRatio` maksimum `2` ile sınırlandırılmıştır).
* **Game Loop (`requestAnimationFrame` + `THREE.Clock`):** Ekran yenileme hızında çalışan ve `deltaTime` ile 60Hz–144Hz tüm ekranlarda eşit fiziksel hız üreten ana döngü.

### 3.2. Harita ve Çevre Mimarisi (`ArenaMap.js`)
* **PBR Aydınlatma Sistemi:**
  * `AmbientLight (0xffffff, 0.6)`: Gölgelerin zifiri siyah kalmasını engelleyen ortam ışığı.
  * `DirectionalLight (0xffffff, 0.8)`: `(20, 40, 20)` koordinatından vuran yönlü güneş ışığı; yüzey ton farklarıyla 3B derinlik algısını oluşturur.
* **Geniş Arena, Taktiksel Siperler ve Hedefler:**
  * `60x60` metrelik zemin (`PlaneGeometry`, `-Math.PI / 2` radyan döndürülmüş), `5m` dış sınır duvarları, `2m` ve `3m` turkuaz siperler, `6m` köşe sütunları ve vurulabilir antrenman hedefleri (`targets`).

---

## 4. 2. Hafta Mimarisi: Fizik Motoru, Çarpışma ve Raycasting Silah Sistemi

### 4.1. Kare Hızından Bağımsız Fizik, Zıplama ve Çömelme (`PlayerController.js`)
* **Delta Time Eşitlemesi (`THREE.Clock`):** 60Hz masaüstü monitör ile 120Hz mobil ekran arasındaki hız farkını ortadan kaldırmak için tüm hız ve ivme değerleri saniye birimine (`speed = 9.0 m/sn`, `gravity = 42.0 m/sn²`, `jumpStrength = 14.8 m/sn`) çevrilmiş ve `dt = Math.min(delta, 0.05)` ile çarpılmıştır.
* **Yerçekimi ve Zıplama:** `isGrounded` bayrağı ile havada çift zıplama (Double Jump) engellenmiştir. Karakter hem ana zeminde (`y = 0.9`) hem de alçak siperlerin tavanında durabilir ve tekrar zıplayabilir.
* **Taktiksel Çömelme (Crouch & Lerp):** Masaüstünde `KeyC` / `ControlLeft` basılı tutularak, mobilde `▼` butonuyla (`toggleCrouch`) aktifleşir. Yürüme hızı `4.5 m/sn` değerine düşer, oyuncu gövdesi küçülür (`scale.y = 0.6`) ve kamera göz hizası `Lerp` formülü (`cameraOffsetY += (targetOffset - cameraOffsetY) * Math.min(1, 12 * dt)`) ile `+0.7m`'den `+0.15m`'ye pürüzsüzce iner.

### 4.2. Katı Engel Çarpışmaları (`AABB` & Wall Sliding)
* **Eksen Ayrık Çarpışma (Wall Sliding):** Karakter duvara çapraz açıyla koştuğunda takılıp kalmaması için `checkCollision(x, y, z)` testi **önce yalnızca X ekseninde**, **ardından yalnızca Z ekseninde** ayrı ayrı çalıştırılır. Engel olmayan eksende hareket devam eder.
* **Kutu Üstüne Çıkma ve Epsilon Payı (`+ 0.901`):** Dikey harekette `hitBox` tespit edildiğinde `velocityY <= 0` ise karakter kutunun tavanına (`hitBox.max.y + 0.901`) oturtulur (`0.001m` pay, kutu üstünde yürürken yatay sürtünme kilitlenmesini önler). `velocityY > 0` ise kafa çarpması olarak algılanıp hız sıfırlanır.
* **Dinamik Hedef Collider'ı:** Antrenman hedefleri 3 isabette rastgele konuma ışınlandığında eski yerinde görünmez duvar kalmaması için `hitObject.userData.collider.setFromObject(hitObject)` ile çarpışma kutusu da yeni konuma taşınır.

### 4.3. Raycasting Ateş, Mermi Deliği ve Cephane Sistemi (`WeaponSystem.js`)
* **3B Silah Modeli (Parent-Child) ve Recoil:** Silah mesh'i `camera.add(gun)` ile kameranın çocuğu yapılmış, namlu ucuna yerleştirilen `muzzle` (`Object3D`) üzerinden `getWorldPosition` ile mermi çıkış noktası hesaplanmıştır. Her atışta silah `70ms` süreli geri tepme (recoil) hareketi yapar.
* **Hitscan (`THREE.Raycaster`) ve Siper Koruması:** Ekranın tam merkezinden (`Vector2(0, 0)`) fırlatılan ışın `mapGroup.children` nesnelerini mesafeye göre sıralar (`intersects[0]`). Hedefin önünde siper varsa ilk çarpılan nesne siper olduğu için mermi arkadaki hedefe geçmez.
* **Mermi İzi (Tracer) ve Mermi Delikleri (Bullet Holes):**
  * Namlu ucundan vuruş noktasına `60ms` ömürlü kırmızı lazer çizgisi (`THREE.Line`) çizilir ve süre sonunda `geometry/material.dispose()` ile VRAM'den temizlenir.
  * Duvar ve siperlere isabet eden mermiler, yüzey normali (`hit.face.normal`) doğrultusunda çevrilip **Z-Fighting** (yüzey titremesi) olmaması için yüzeyin `0.005m` önüne yerleştirilir. Bellek sızıntısını önlemek adına **FIFO kuyruğu (`shift()`)** ile sahnede en fazla son `30` mermi deliği tutulur.
* **Otomatik Tarama ve `30 / 90` Cephane Matematiği:** `performance.now()` tabanlı `130ms` atış hızı sınırı (`fireRate`), `1200ms` süreli `R` şarjör değiştirme animasyonu ve `Math.min(needed, reserveAmmo)` yedek cephane aktarımı uygulanmıştır. Arayüz senkronizasyonu sadece mermi değiştiğinde çalışan `onAmmoChange` callback fonksiyonuyla sağlanır.

---

### 4.4. 2. Hafta Sistem Veri Akışı (Mermaid Şeması)

```mermaid
flowchart TD
    subgraph Girdiler ["Masaüstü & Mobil Girdiler"]
        A["WASD / Space / C + Joystick / Mobil Tuşlar"] --> B["PlayerController.update(delta)"]
        C["Sol Tık (mouse) / Mobil Ateş Butonu"] --> D["WeaponSystem.startFiring / shoot"]
        R["R Tuşu / HUD Cephane Kutusu"] --> E["WeaponSystem.reload (30 / 90)"]
    end

    subgraph Fizik_Motoru ["Fizik ve AABB Çarpışma Motoru"]
        B --> F["Vektör Normalizasyonu & DeltaTime (dt)"]
        F --> G["Ayrık X ve Z Çarpışma Testi (Wall Sliding)"]
        G --> H["Yerçekimi & Kutu Tavanı Kontrolü (hitBox.max.y)"]
        H --> I["Çömelme Lerp & Kamera Senkronizasyonu"]
    end

    subgraph Catisma_Motoru ["Raycasting Çatışma Motoru"]
        D --> J["FireRate (130ms) & Cephane Kontrolü"]
        J --> K["Raycaster.intersectObjects (Ekran Merkezi 0,0)"]
        K -->|"Hedef (isTarget)"| L["Hasar Ver, Parlat & Işınla + Collider Güncelle"]
        K -->|"Duvar / Siper"| M["Yüzey Normali ile Mermi Deliği (Max 30 FIFO)"]
        J --> N["Namlu Ucundan Kırmızı Tracer & Recoil + HUD Callback"]
    end
```

---

## 5. Mobil Uyumluluk ve Platform Çözümleri (Code Defense)

1. **`100vh` vs `innerHeight` Nişangah Kayması Çözümü:**
   * *Problem:* Mobil tarayıcılarda yatay ekranda `100vh` adres çubuğu arkasını da saydığı için HTML nişangah ile `<canvas>` merkezi birbirinden kayıyordu.
   * *Çözüm:* Kapsayıcı `position: fixed; inset: 0` ile gerçek görünür ekrana kilitlendi ve `ResizeObserver` ile `<canvas>` boyutu doğrudan `mountRef.current.clientWidth/Height` değerine eşitlendi.
2. **Cihaz Türü Ayrımı (`e.pointerType === 'mouse'`):**
   * *Problem:* Android Chrome'da ekrana dokunulduğunda `PointerLockControls` devreye girip sistem uyarısı çıkarıyor ve sahte `mousedown` sinyaliyle yürürken ateş ediyordu.
   * *Çözüm:* Fare kilitleme ve masaüstü sol tık ateşi `e.pointerType === 'mouse'` şartıyla yalnızca fiziksel fareye sınırlandırıldı.
3. **Çift Dokunma Zoom ve Sayfa Esnemesi Kilidi:**
   * `index.html` (`user-scalable=no, maximum-scale=1.0`) ve `index.css` (`touch-action: none`, `overscroll-behavior: none`) ile hızlı ardışık atışlarda ekran yakınlaşması tamamen engellendi.

---

## 6. Haftalık Test Sonuçları Raporu

| Test Senaryosu | Test Ortamı / Cihaz | Beklenen Sonuç | Alınan Sonuç | Durum |
| :--- | :--- | :--- | :--- | :---: |
| **1. Hafta: Hibrit Yürüme & Bakış** | Windows 11 & Android Wi-Fi | WASD + Pointer Lock ve Mobil Joystick + Sağ El Bakış | Her iki platformda akıcı kontrol sağlandı | **BAŞARILI** |
| **2. Hafta: 60Hz / 120Hz Hız Eşitleme** | PC (60Hz) & Mobil (120Hz) | `deltaTime` ile her iki cihazda birebir aynı yürüme/zıplama hızı | `9.0 m/sn` sabit hız doğrulandı | **BAŞARILI** |
| **2. Hafta: AABB Wall Sliding & Siper Üstü** | Masaüstü & Mobil | Duvarlardan geçmeme, çaprazda kayma ve `2m` siper üstüne çıkma | Takılmasız kayma ve siper üstü duruş çalıştı | **BAŞARILI** |
| **2. Hafta: Çömelme (Crouch Lerp)** | Klavye (`C`/`Ctrl`) & Mobil (`▼`) | Göz hizasının yumuşak alçalması ve hızın yarıya düşmesi | Siper arkası tam gizlenme sağlandı | **BAŞARILI** |
| **2. Hafta: Raycast, Siper Engeli & Delikler** | Masaüstü & Mobil | Hedef vurma/ışınlama, siperin mermiyi kesmesi ve duvarda iz | Kırmızı lazer, 30 limitli delik ve dinamik collider çalıştı | **BAŞARILI** |
| **2. Hafta: Taramalı Ateş & `30/90` Cephane** | Masaüstü (`R`) & Mobil HUD | Basılı tutarak tarama ve eksik mermi kadar yedekten doldurma | `30/90` -> `30/60` cephane matematiği doğrulandı | **BAŞARILI** |
| **2. Hafta: Mobil Yatay Nişangah & Zoom Kilidi** | Android Yatay Ekran | Merminin tam nişangaha gitmesi ve çift basmada zoom olmaması | Piksel hassasiyetinde nişan ve kilit doğrulandı | **BAŞARILI** |
| **3. Hafta: Lobi, Oda ID & Host Başlatma** | Çoklu Tarayıcı & Mobil | Oda kurup ID üretme, takıma katılma ve kurucu onayıyla eşzamanlı maç başlatma | Oda izolasyonu, takım listesi ve Host Yetkisi doğrulandı | **BAŞARILI** |
| **3. Hafta: Gerçek Zamanlı PvP, Takım & Respawn** | 2 PC + 1 Mobil (LAN) | Entity Interpolation, Friendly Fire engeli, Kill/Death sayacı ve 3sn respawn | Takım renkleri, akıcı hareket ve 3sn yeniden doğma doğrulandı | **BAŞARILI** |

---

## 7. 3. Hafta Mimarisi: Çok Oyunculu WebSocket Sunucusu, Lobi ve Takım Çatışması

### 7.1. Sunucu Yetkili Oda ve Lobi Sistemi (`backend/main.py`)
* **Oda Durumu (`rooms` Sözlüğü) ve Kurucu Yetkisi (`hostId`):**
  * `create_room`: Oyuncu adını, oda adını ve hedef öldürme sayısını (`5` hızlı test veya `50, 100, 150, 200, 250`) alır; karışıklığı önleyen (`0/O`, `1/I` hariç) 5 haneli benzersiz bir `roomId` üretir ve kuran kişiyi `hostId` atar.
  * `join_room`: Yalnızca geçerli bir `roomId` varsa odaya alır (aksi hâlde `room_error` döner) ve takım dengesini korumak için az sayıda oyuncusu olan takıma otomatik yerleştirir.
  * `switch_team` & `start_game`: Bekleme odasında takımlar arası geçiş yapılabilir (**maç başladıktan sonra `room["started"] == True` iken takım değiştirme sunucu tarafından kilitlenir**); maçı başlatma yetkisi sunucu tarafında (`room["hostId"] == player_id`) yalnızca kurucuya verilir. Kurucu bağlantıyı keserse yetki otomatik olarak odadaki sıradaki oyuncuya geçer (**Host Migration**), odada kimse kalmazsa oda silinir (**Garbage Collection**).
* **Sunucu Yetkili Çatışma, Hedef Skor ve Takım Koruması:**
  * `hit` paketinde hedef ve saldırgan aynı odada mı ve **farklı takımlarda mı** (`target["team"] != attacker["team"]`) kontrol edilir; takım arkadaşına hasar (**Friendly Fire**) sunucu tarafından engellenir.
  * Her öldürmede `room["scores"][attacker["team"]]` artırılır; takımlardan biri seçilen `targetScore` değerine ulaştığı anda sunucu maçı sonlandırıp `match_ended` paketiyle kazanan/kaybeden ekranını ve istatistik özetini tetikler. Aksi hâlde can `0`'a düştüğünde `asyncio.create_task(respawn_player(...))` ile sunucuyu dondurmadan arka planda `3` saniyelik geri sayım başlatılır ve süre sonunda oyuncu kendi takımının doğma bölgesinde (`TEAM_SPAWNS`) `100 HP` ile canlanır.

### 7.2. İstemci Ağ Katmanı ve Optimizasyonlar (`NetworkManager.js`)
* **Dinamik Yerel Ağ Keşfi:** Sabit `localhost` yerine `window.location.hostname` kullanılarak telefon ve diğer bilgisayarların aynı Wi-Fi üzerinden `8000` portundaki WebSocket sunucusuna otomatik bağlanması sağlandı.
* **Entity Interpolation (`Lerp`):** Sunucudan `30ms` aralıklarla gelen pozisyon güncellemeleri doğrudan ışınlama yerine her karede `mesh.position.lerp(targetPos, Math.min(1, 18 * delta))` ile yumuşatılarak `60/120 FPS` akıcılığı elde edildi.
* **Delta Filtering (`lastSentState`):** Karakter hareket etmediğinde ve dönmediğinde ağa boşuna `move` paketi gönderilmez; böylece bant genişliği ve sunucu yükü minimize edilir.
* **Takım Renkleri, Paintball İzi ve Vuruş Geri Bildirimi:** Kırmızı (`0xe63946` / `0xee4b2b`) ve Mavi (`0x2468ac` / `0x4dabf7`) takımların karakterleri, lazer ışınları ve duvardaki paintball boya izleri takım rengiyle eşleşir; vurulan rakip `120ms` beyaza parlar.
* **3B İsim Etiketleri (`THREE.Sprite` & `CanvasTexture` Billboard):** HTML5 2D `<canvas>` dokusu ile oluşturulan takım çerçeveli isim etiketleri her açıdan kameraya döner; `depthTest: true` sayesinde siper arkasında çömelince isim etiketi de duvar arkasında gizlenir ve çömelme (`scale.y = 0.6`) sırasında yazının basıklaşmaması için ters ölçekleme (`0.45 / mesh.scale.y`) uygulanır.
* **Canlı Telemetri, Kill Feed, Dinamik Crosshair & `TAB` Skor Tablosu (`GameHUD.jsx` & `PauseScoreboard.jsx`):**
  * WebSocket `ping/pong` paketleriyle `2sn`'de bir gecikme (`ms`) ve `requestAnimationFrame` döngüsüyle anlık `FPS` ölçülür.
  * Her atışta nişangah kolları geçici olarak dışa açılır (`crosshairBloom`), `R` şarjör doldurmada nişangah altında `1.2sn`'lik ilerleme çubuğu dolar ve sağ üstte `4sn` ömürlü **Kill Feed** (`🔴 Killer 🔫 🔵 Victim`) akar.
  * `TAB` tuşuna basılı tutulduğunda oyun durmadan `PauseScoreboard` yarı şeffaf önizleme modunda açılır; maç başlangıcında ise `combatReady` kilidiyle eşzamanlı `3.. 2.. 1.. BAŞLA!` geri sayımı çalışır.
* **Prosedürel Ses Motoru (`SoundManager.js` — Web Audio API):**
  * Hiçbir `.mp3`/`.wav` dosyası yüklemeden osilatör (`triangle`, `sine`, `sawtooth`) ve önbellekli beyaz gürültü tamponu (`AudioBuffer`) ile ateş, mesafeye göre kısılan rakip ateşi, boş şarjör, 2 aşamalı reload, hitmarker, kill, hasar, ölüm, geri sayım ve zafer/yenilgi sesleri anlık sentezlenir; HUD'dan `🔊 / 🔇` ile susturulabilir.

### 7.3. 4 Aşamalı Lobi Akışı (`App.jsx`)

```mermaid
flowchart LR
    A["1. Ana Menü (Nickname + Seçim)"] -->|"Oda Kur"| B["2. Oda Adı Belirle -> ID Üret"]
    A -->|"Odaya Katıl"| C["3. Oda ID Gir"]
    B --> D["4. Bekleme Odası (Sol: Kırmızı | Sağ: Mavi)"]
    C -->|"Geçerli Oda ID"| D
    D -->|"Takım Değiştir (switch_team)"| D
    D -->|"Kurucu: Oyunu Başlat (game_started)"| E["3B Arena Maçı (Eşzamanlı Başlangıç)"]
```

import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { ArenaMap } from "./game/world/ArenaMap"
import { PlayerController } from "./game/controls/PlayerController"
import { WeaponSystem } from "./game/combat/WeaponSystem"
import { NetworkManager } from "./game/network/NetworkManager"

function App() {
  const mountRef = useRef(null) // HTML'de canvas'ın içine konacağı <div>

  //Oyunu durdurup/başlatma
  const [isRunning, SetIsRunning] = useState(false)
  const isRunningAnimRef = useRef(false);

  //mobilde zıplama butonu için
  const playerControllerRef = useRef(null)

  //dış dünya ile silahın durumunu haberleştirmek için
  const weaponSystemRef = useRef(null)

  //Mermi sayısı
  const [ammoInfo, setAmmoInfo] = useState({ ammo: 30, max: 90, isReloading: false })

  //Hasar Alma, Respawn
  const [playerStats, setPlayerStats] = useState({ hp: 100, kills: 0, deaths: 0 })
  const [damageFlash, setDamageFlash] = useState(false)
  const [respawnTimer, setRespawnTimer] = useState(0) // 0 = hayatta, 3/2/1 = ölü geri sayım

  //Oyuna girilen cihazın pc/telefon olduğunu söyler
  const checkIsMobile = () =>
    window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

  const [isMobile, setIsMobile] = useState(checkIsMobile)

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => { })
    } else {
      document.exitFullscreen?.().catch(() => { })
    }
  }

  const toggleRunning = () => {
    const nextState = !isRunning
    SetIsRunning(nextState)
    isRunningAnimRef.current = nextState
    playerControllerRef.current?.setEnabled(nextState)

    // Mobilde "Oyuna Başla" denildiğinde otomatik tam ekrana (Fullscreen) geç!
    if (nextState && checkIsMobile() && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => { })
    }

    if (!nextState) {
      weaponSystemRef.current?.stopFiring()
    }
  }

  useEffect(() => {
    if (!mountRef.current) return

    // 1. Sahne oluşturma
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#1a1a1a') // Koyu gri arka plan

    // 2. Arenayı yükleme
    const arenaMap = new ArenaMap(scene)

    // 3. Renderer oluşturma
    const width = mountRef.current.clientWidth
    const height = mountRef.current.clientHeight

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)) // yüksek çözünürlüklü ekranlar için optimizasyon

    // Canvas elementini div'in içine ekliyoruz
    mountRef.current.innerHTML = ''
    mountRef.current.appendChild(renderer.domElement)

    // 4. Camera Oluşturma
    const camera = new THREE.PerspectiveCamera(55, (width / height), 0.1, 1000)

    // 5. Player oluşturma
    const playerGeo = new THREE.BoxGeometry(0.8, 1.8, 0.8)
    const playerMat = new THREE.MeshStandardMaterial({ color: 0x2468ac })
    const player = new THREE.Mesh(playerGeo, playerMat)
    player.position.set(0, 0.9, 25)
    scene.add(player)

    // 6. Player hareket fonksiyonu bağlama
    const playerController = new PlayerController(player, camera, renderer.domElement, arenaMap.colliders)
    playerControllerRef.current = playerController

    // 7.Silah Sistemi oluşturma
    const weaponSystem = new WeaponSystem(scene, camera, arenaMap, (ammo, max, isReloading) => {
      setAmmoInfo({ ammo, max, isReloading })
    })
    weaponSystemRef.current = weaponSystem

    // 8. Çok Oyunculu Sistem
    const networkManager = new NetworkManager(
      scene, player, camera, playerController, weaponSystem,
      (stats) => {
        setPlayerStats((prev) => ({
          hp: stats.hp ?? prev.hp,
          kills: stats.kills ?? prev.kills,
          deaths: stats.deaths ?? prev.deaths,
        }))
        if (stats.damaged) {
          setDamageFlash(true)
          setTimeout(() => setDamageFlash(false), 180)
        }
        if (stats.isDead === true) {
          setRespawnTimer(3)
          setTimeout(() => setRespawnTimer(2), 1000)
          setTimeout(() => setRespawnTimer(1), 2000)
        } else if (stats.isDead === false) {
          setRespawnTimer(0)
        }
      }
    )

  const handlePointerDown = (e) => {
    // Sadece bilgisayar faresi (mouse) Sol Tık (button === 0) yaptığında ateş et!
    if (e.pointerType === 'mouse' && e.button === 0 && isRunningAnimRef.current && playerController.controls.isLocked) {
      weaponSystem.startFiring()
    }
  }

  const handlePointerUp = (e) => {
    if (e.pointerType === 'mouse' && e.button === 0) {
      weaponSystem.stopFiring()
    }
  }

  window.addEventListener('pointerdown', handlePointerDown)
  window.addEventListener('pointerup', handlePointerUp)

  // Reload işlemi
  const handleReloadKey = (e) => {
    if (e.code === 'KeyR' && isRunningAnimRef.current) weaponSystem.reload()
  }
  window.addEventListener('keydown', handleReloadKey)




  // Pencere veya telefon boyutu değiştiğinde otomatik uyum sağla:
  const handleResize = () => {
    if (!mountRef.current) return
    const w = mountRef.current.clientWidth
    const h = mountRef.current.clientHeight
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
    setIsMobile(checkIsMobile())
  }
  const resizeObserver = new ResizeObserver(handleResize)
  resizeObserver.observe(mountRef.current)

  let animationFrameId
  const clock = new THREE.Clock() //ekran hızları değişse de aynı hızda hareket için

  const animate = () => {
    animationFrameId = requestAnimationFrame(animate)
    const delta = clock.getDelta() // İki kare arasında geçen saniye (Örn: 60Hz'de 0.016sn, 120Hz'de 0.008sn)


    if (isRunningAnimRef.current) {
      playerController.update(delta)
      weaponSystem.update()
    }
    networkManager.update(delta)

    renderer.render(scene, camera)
  }

  animate() // Döngüyü dışarıda 1 kez başlatıyoruz

  // useEffect'in temizleme fonksiyonu:
  return () => {
    cancelAnimationFrame(animationFrameId)
    window.removeEventListener('pointerdown', handlePointerDown)
    window.removeEventListener('pointerup', handlePointerUp)
    window.removeEventListener('keydown', handleReloadKey)
    resizeObserver.disconnect()
    weaponSystem.dispose()
    arenaMap.dispose()
    renderer.dispose()
    playerController.dispose()
    networkManager.dispose()
    if (mountRef.current) {
      mountRef.current.innerHTML = ''
    }
  }
}, [])

return (
  <div
    onContextMenu={(e) => e.preventDefault()} // Uzun basınca / sağ tıklayınca açılan menüyü iptal eder
    style={{
      position: 'fixed',
      inset: 0,
      width: '100%',
      height: '100%',
      margin: 0,
      padding: 0,
      overflow: 'hidden',
      backgroundColor: '#000'
    }}
  >
    {/* Three.js 3D Tuvali */}
    <div
      ref={mountRef}
      style={{ width: '100%', height: '100%' }}
    />

    {/* Başlat Butonu */}
    {!isRunning && (
      <button
        onClick={toggleRunning}
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          zIndex: 10,
          padding: '12px 28px',
          fontSize: '18px',
          fontWeight: 'bold',
          border: 'none',
          borderRadius: '6px',
          cursor: 'pointer',
        }}
      >
        Oyuna Başla
      </button>
    )}

    {/* Durdur Butonu */}
    {isRunning && (
      <button
        onClick={toggleRunning}
        style={{
          position: 'absolute',
          top: '20px',
          left: '20px',
          zIndex: 10,
          padding: '8px 16px',
          borderRadius: '4px',
          cursor: 'pointer',
        }}
      >
        Oyunu Durdur
      </button>
    )}

    {/* Tam Ekran Butonu */}
    {isRunning && (
      <button
        onPointerDown={(e) => {
          e.stopPropagation();
          toggleFullscreen();
        }}
        style={{
          position: 'absolute',
          top: '20px',
          left: '145px',
          zIndex: 30,
          padding: '8px 14px',
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          color: '#fff',
          border: '1px solid rgba(255, 255, 255, 0.3)',
          borderRadius: '4px',
          cursor: 'pointer',
        }}
      >
        ⛶ Tam Ekran
      </button>
    )}

    {/* Crosshair (Nişangah) */}
    {isRunning && (
      <div
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: '16px',
          height: '16px',
          pointerEvents: 'none',
          zIndex: 20
        }}
      >
        <div style={{ position: 'absolute', left: '7px', top: '0', width: '2px', height: '16px', backgroundColor: '#00ff88', boxShadow: '0 0 2px black' }} />
        <div style={{ position: 'absolute', left: '0', top: '7px', width: '16px', height: '2px', backgroundColor: '#00ff88', boxShadow: '0 0 2px black' }} />
      </div>
    )}

    {/* Zıplama Butonu */}
    {isRunning && isMobile && (
      <button
        onPointerDown={(e) => {
          e.stopPropagation();
          playerControllerRef.current?.jump();
        }}
        style={{
          position: 'absolute',
          bottom: '98px',
          right: '24px',
          width: '50px',
          height: '50px',
          borderRadius: '50%',
          backgroundColor: 'rgba(255, 255, 255, 0.15)',
          border: '2px solid rgba(255, 255, 255, 0.4)',
          color: '#ffffff',
          fontSize: '16px',
          fontWeight: 'bold',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          userSelect: 'none',
          touchAction: 'none',
          zIndex: 30,
          backdropFilter: 'blur(6px)',
          boxShadow: '0 4px 10px rgba(0, 0, 0, 0.3)'
        }}
      >
        ▲
      </button>
    )}

    {/* Eğilme Butonu */}
    {isRunning && isMobile && (
      <button
        onPointerDown={(e) => {
          e.stopPropagation();
          playerControllerRef.current?.toggleCrouch();
        }}
        style={{
          position: 'absolute',
          bottom: '20px',
          right: '98px',
          width: '50px',
          height: '50px',
          borderRadius: '50%',
          backgroundColor: 'rgba(255, 255, 255, 0.15)',
          border: '2px solid rgba(255, 255, 255, 0.4)',
          color: '#ffffff',
          fontSize: '16px',
          fontWeight: 'bold',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          userSelect: 'none',
          touchAction: 'none',
          zIndex: 30,
          backdropFilter: 'blur(6px)',
          boxShadow: '0 4px 10px rgba(0, 0, 0, 0.3)'
        }}
      >
        ▼
      </button>
    )}

    {/* Ateş Etme Butonu */}
    {isRunning && isMobile && (
      <button
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          weaponSystemRef.current?.startFiring();
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          weaponSystemRef.current?.stopFiring();
        }}
        onPointerCancel={() => {
          weaponSystemRef.current?.stopFiring();
        }}
        style={{
          position: 'absolute',
          bottom: '22px',
          right: '26px',
          width: '64px',
          height: '64px',
          borderRadius: '50%',
          backgroundColor: 'rgba(255, 255, 255, 0.15)',
          border: '2px solid rgba(255, 255, 255, 0.4)',
          color: '#ffffff',
          fontSize: '20px',
          fontWeight: 'bold',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          userSelect: 'none',
          touchAction: 'none',
          zIndex: 30,
          backdropFilter: 'blur(6px)',
          boxShadow: '0 4px 10px rgba(0, 0, 0, 0.3)'
        }}
      >
        🔫
      </button>
    )}

    {/* Cephane Sayısı */}
    {isRunning && (
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          weaponSystemRef.current?.reload();
        }}
        style={{
          position: 'absolute', top: '20px', right: '25px',
          padding: '10px 18px', backgroundColor: 'rgba(0,0,0,0.6)',
          border: '1px solid rgba(255,255,255,0.3)', borderRadius: '8px',
          color: ammoInfo.ammo <= 5 ? '#ff4444' : '#ffffff',
          fontFamily: 'monospace', fontSize: '20px', fontWeight: 'bold',
          cursor: 'pointer', zIndex: 30
        }}
      >
        {ammoInfo.isReloading ? 'DOLDURULUYOR...' : `🔫 ${ammoInfo.ammo} / ${ammoInfo.max}`}
      </div>
    )}

    {/* Vurulunca Ekran Kenarlarında Kırmızı Parlama */}
    {damageFlash && (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          boxShadow: 'inset 0 0 90px rgba(255, 0, 0, 0.75)',
          zIndex: 25
        }}
      />
    )}

    {/* Üst Orta: Skor (Kill / Ölüm) */}
    {isRunning && (
      <div
        style={{
          position: 'absolute',
          top: '16px',
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '6px 16px',
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          border: '1px solid rgba(255, 255, 255, 0.25)',
          borderRadius: '8px',
          color: '#fff',
          fontFamily: 'monospace',
          fontSize: '16px',
          fontWeight: 'bold',
          pointerEvents: 'none',
          zIndex: 20
        }}
      >
        🏆 {playerStats.kills} &nbsp;|&nbsp; 💀 {playerStats.deaths}
      </div>
    )}

    {/* Alt Orta: Can Barı (100 HP) */}
    {isRunning && (
      <div
        style={{
          position: 'absolute',
          bottom: '20px',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '180px',
          padding: '6px 10px',
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          border: '1px solid rgba(255, 255, 255, 0.25)',
          borderRadius: '8px',
          pointerEvents: 'none',
          zIndex: 20
        }}
      >
        <div style={{ color: '#fff', fontFamily: 'monospace', fontSize: '14px', fontWeight: 'bold', marginBottom: '4px', textAlign: 'center' }}>
          ❤️ {playerStats.hp} HP
        </div>
        <div style={{ width: '100%', height: '8px', backgroundColor: '#333', borderRadius: '4px', overflow: 'hidden' }}>
          <div
            style={{
              width: `${playerStats.hp}%`,
              height: '100%',
              backgroundColor: playerStats.hp <= 30 ? '#ff3333' : '#00e676',
              transition: 'width 0.15s ease'
            }}
          />
        </div>
      </div>
    )}

    {/* Ölüm ve 3 Saniye Respawn Geri Sayım Ekranı */}
    {respawnTimer > 0 && (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: 'rgba(120, 0, 0, 0.55)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          fontFamily: 'monospace',
          zIndex: 40
        }}
      >
        <div style={{ fontSize: '42px', fontWeight: 'bold', marginBottom: '10px' }}>💀 ÖLDÜN!</div>
        <div style={{ fontSize: '22px' }}>Yeniden doğuluyor: {respawnTimer}...</div>
      </div>
    )}
  </div>
)
}

export default App

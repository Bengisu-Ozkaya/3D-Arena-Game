import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { ArenaMap } from "./game/world/ArenaMap"
import { PlayerController } from "./game/controls/PlayerController"
import { WeaponSystem } from "./game/combat/WeaponSystem"
import { NetworkManager } from "./game/network/NetworkManager"

const inputStyle = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '8px',
  border: '1px solid rgba(255,255,255,0.25)',
  backgroundColor: 'rgba(255,255,255,0.08)',
  color: '#fff',
  fontSize: '15px',
  outline: 'none',
  userSelect: 'text',
  WebkitUserSelect: 'text',
  touchAction: 'manipulation'
}

function App() {
  const mountRef = useRef(null) // HTML'de canvas'ın içine konacağı <div>

  // Oyunu durdurup/başlatma
  const [isRunning, SetIsRunning] = useState(false)
  const isRunningAnimRef = useRef(false)

  // Controller, Silah ve Ağ yöneticisi ref'leri
  const playerControllerRef = useRef(null)
  const weaponSystemRef = useRef(null)
  const networkManagerRef = useRef(null)

  // Mermi sayısı
  const [ammoInfo, setAmmoInfo] = useState({ ammo: 30, max: 90, isReloading: false })

  // Hasar Alma, Respawn
  const [playerStats, setPlayerStats] = useState({ hp: 100, kills: 0, deaths: 0 })
  const [damageFlash, setDamageFlash] = useState(false)
  const [respawnTimer, setRespawnTimer] = useState(0) // 0 = hayatta, 3/2/1 = ölü geri sayım

  // Lobi ekranı akışı ('menu' | 'create' | 'join' | 'lobby')
  const [lobbyStep, setLobbyStep] = useState('menu')
  const [nickname, setNickname] = useState('')
  const [roomNameInput, setRoomNameInput] = useState('')
  const [roomIdInput, setRoomIdInput] = useState('')
  const [lobbyError, setLobbyError] = useState('')
  const [copiedId, setCopiedId] = useState(false)
  const [roomInfo, setRoomInfo] = useState({
    myId: null,
    roomId: '',
    roomName: '',
    hostId: '',
    started: false,
    myTeam: 'red',
    players: {}
  })

  // Oyuna girilen cihazın pc/telefon olduğunu söyler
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

  const startMatchLocally = () => {
    SetIsRunning(true)
    isRunningAnimRef.current = true
    playerControllerRef.current?.setEnabled(true)

    // Mobilde maç başladığında otomatik tam ekrana (Fullscreen) geç!
    if (checkIsMobile() && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => { })
    }
  }

  const pauseMatch = () => {
    SetIsRunning(false)
    isRunningAnimRef.current = false
    playerControllerRef.current?.setEnabled(false)
    weaponSystemRef.current?.stopFiring()
  }

  const handleCreateRoom = () => {
    setLobbyError('')
    networkManagerRef.current?.createRoom(roomNameInput, nickname)
  }

  const handleJoinRoom = () => {
    const cleanId = roomIdInput.trim().toUpperCase()
    if (!cleanId) {
      setLobbyError('Lütfen katılmak için Oda ID girin!')
      return
    }
    setLobbyError('')
    networkManagerRef.current?.joinRoom(cleanId, nickname)
  }

  const handleLeaveRoom = () => {
    pauseMatch()
    networkManagerRef.current?.leaveRoom()
    setRoomInfo((prev) => ({
      ...prev,
      roomId: '',
      roomName: '',
      hostId: '',
      started: false,
      myTeam: 'red',
      players: {}
    }))
    setLobbyError('')
    setLobbyStep('menu')
  }

  const handleCopyRoomId = () => {
    if (!roomInfo.roomId) return
    navigator.clipboard?.writeText(roomInfo.roomId).catch(() => { })
    setCopiedId(true)
    setTimeout(() => setCopiedId(false), 1500)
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

    // 7. Silah Sistemi oluşturma
    const weaponSystem = new WeaponSystem(scene, camera, arenaMap, (ammo, max, isReloading) => {
      setAmmoInfo({ ammo, max, isReloading })
    })
    weaponSystemRef.current = weaponSystem

    // 8. Çok Oyunculu Sistem
    const networkManager = new NetworkManager(
      scene,
      player,
      camera,
      playerController,
      weaponSystem,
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
      },
      (info) => {
        if (info.error) {
          setLobbyError(info.error)
          return
        }

        setRoomInfo((prev) => ({
          myId: info.myId ?? prev.myId,
          roomId: info.roomId ?? prev.roomId,
          roomName: info.roomName ?? prev.roomName,
          hostId: info.hostId ?? prev.hostId,
          started: info.started ?? prev.started,
          myTeam: info.myTeam ?? prev.myTeam,
          players: info.players ?? prev.players,
        }))

        if (info.event === 'room_joined') {
          setLobbyError('')
          setLobbyStep('lobby')
        } else if (info.event === 'game_started') {
          setLobbyError('')
          setLobbyStep('lobby')
          startMatchLocally()
        }
      }
    )

    networkManagerRef.current = networkManager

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

    // Tam ekranda tarayıcının Ctrl+W (sekme kapatma) kısayolunu bile oyuna yönlendirir (Keyboard Lock API):
    const handleFullscreenChange = () => {
      if (document.fullscreenElement) {
        navigator.keyboard?.lock?.([
          'KeyW', 'KeyA', 'KeyS', 'KeyD',
          'Space', 'KeyC', 'KeyR', 'ControlLeft', 'ControlRight'
        ]).catch(() => { })
      } else {
        navigator.keyboard?.unlock?.()
      }
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)

    // Pencere modunda yanlışlıkla Ctrl+W basılırsa aktif maçın aniden kapanmasını önler:
    const handleBeforeUnload = (e) => {
      if (isRunningAnimRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)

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
    const clock = new THREE.Clock() // ekran hızları değişse de aynı hızda hareket için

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
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      window.removeEventListener('beforeunload', handleBeforeUnload)
      navigator.keyboard?.unlock?.()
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

  const roomPlayersList = Object.values(roomInfo.players || {})
  const redPlayers = roomPlayersList.filter((p) => p.team === 'red')
  const bluePlayers = roomPlayersList.filter((p) => p.team === 'blue')
  const isHost = Boolean(roomInfo.myId && roomInfo.hostId === roomInfo.myId)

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

      {/* Lobi ve Takım Seçim Akışı */}
      {!isRunning && (
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 35,
            width: '92%',
            maxWidth: lobbyStep === 'lobby' ? '500px' : '350px',
            maxHeight: '92vh',
            overflowY: 'auto',
            touchAction: 'pan-y',
            padding: '18px 20px',
            backgroundColor: 'rgba(16, 18, 26, 0.93)',
            border: '1px solid rgba(255, 255, 255, 0.18)',
            borderRadius: '14px',
            backdropFilter: 'blur(10px)',
            color: '#fff',
            fontFamily: 'sans-serif',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.65)'
          }}
        >
          {/* 1. ADIM: ANA MENÜ (Oyuncu Adı + Oda Kur / Odaya Katıl) */}
          {lobbyStep === 'menu' && (
            <div>
              <div style={{ fontSize: '20px', fontWeight: 'bold', textAlign: 'center', marginBottom: '14px' }}>
                ⚔️ ARENA FPS
              </div>

              <label style={{ display: 'block', fontSize: '12px', opacity: 0.75, marginBottom: '6px' }}>
                OYUNCU ADI (NICKNAME)
              </label>
              <input
                type="text"
                value={nickname}
                maxLength={16}
                placeholder="Örn: Berkay"
                onChange={(e) => setNickname(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                style={{ ...inputStyle, marginBottom: '14px' }}
              />

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  onClick={() => {
                    setLobbyError('')
                    setLobbyStep('create')
                  }}
                  style={{
                    flex: 1,
                    padding: '12px 10px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: '#00e676',
                    color: '#111',
                    fontSize: '15px',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  🏠 Oda Kur
                </button>
                <button
                  onClick={() => {
                    setLobbyError('')
                    setLobbyStep('join')
                  }}
                  style={{
                    flex: 1,
                    padding: '12px 10px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.28)',
                    backgroundColor: '#2468ac',
                    color: '#fff',
                    fontSize: '15px',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  🔑 Odaya Katıl
                </button>
              </div>
            </div>
          )}

          {/* 2. ADIM: ODA KURMA EKRANI */}
          {lobbyStep === 'create' && (
            <div>
              <div style={{ fontSize: '18px', fontWeight: 'bold', textAlign: 'center', marginBottom: '14px' }}>
                🏠 ODA KUR
              </div>

              <label style={{ display: 'block', fontSize: '12px', opacity: 0.75, marginBottom: '6px' }}>
                ODA ADI
              </label>
              <input
                type="text"
                value={roomNameInput}
                maxLength={24}
                placeholder="Örn: Cuma Kapışması"
                onChange={(e) => setRoomNameInput(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter') handleCreateRoom()
                }}
                style={{ ...inputStyle, marginBottom: '12px' }}
              />

              {lobbyError && (
                <div style={{ color: '#ff6b6b', fontSize: '13px', marginBottom: '10px', textAlign: 'center' }}>
                  {lobbyError}
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => {
                    setLobbyError('')
                    setLobbyStep('menu')
                  }}
                  style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.25)',
                    backgroundColor: 'rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  ⬅ Geri
                </button>
                <button
                  onClick={handleCreateRoom}
                  style={{
                    flex: 1,
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: '#00e676',
                    color: '#111',
                    fontSize: '15px',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  ✨ Oda Kur
                </button>
              </div>
            </div>
          )}

          {/* 3. ADIM: ODAYA KATILMA EKRANI */}
          {lobbyStep === 'join' && (
            <div>
              <div style={{ fontSize: '18px', fontWeight: 'bold', textAlign: 'center', marginBottom: '14px' }}>
                🔑 ODAYA KATIL
              </div>

              <label style={{ display: 'block', fontSize: '12px', opacity: 0.75, marginBottom: '6px' }}>
                ODA ID
              </label>
              <input
                type="text"
                value={roomIdInput}
                maxLength={8}
                placeholder="Örn: K7P2M"
                onChange={(e) => setRoomIdInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter') handleJoinRoom()
                }}
                style={{ ...inputStyle, fontFamily: 'monospace', letterSpacing: '2px', fontWeight: 'bold', marginBottom: '12px' }}
              />

              {lobbyError && (
                <div style={{ color: '#ff6b6b', fontSize: '13px', marginBottom: '10px', textAlign: 'center' }}>
                  {lobbyError}
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => {
                    setLobbyError('')
                    setLobbyStep('menu')
                  }}
                  style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.25)',
                    backgroundColor: 'rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  ⬅ Geri
                </button>
                <button
                  onClick={handleJoinRoom}
                  style={{
                    flex: 1,
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: '#2468ac',
                    color: '#fff',
                    fontSize: '15px',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  🚪 Odaya Katıl
                </button>
              </div>
            </div>
          )}

          {/* 4. ADIM: BEKLEME ODASI (Sol: Kırmızı Takım | Sağ: Mavi Takım) */}
          {lobbyStep === 'lobby' && (
            <div>
              {/* Oda Başlığı ve Paylaşılabilir Oda ID */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
                <div style={{ fontSize: '16px', fontWeight: 'bold' }}>
                  🏠 {roomInfo.roomName}
                </div>
                <button
                  onClick={handleCopyRoomId}
                  title="Oda ID'sini Kopyala"
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    border: '1px solid rgba(255,255,255,0.28)',
                    backgroundColor: 'rgba(255,255,255,0.1)',
                    color: '#00ff88',
                    fontFamily: 'monospace',
                    fontSize: '14px',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  ODA ID: {roomInfo.roomId} {copiedId ? '✓' : '📋'}
                </button>
              </div>

              {/* İki Sütunlu Takım Listesi: Sol = Kırmızı, Sağ = Mavi */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
                {/* SOL SÜTUN: KIRMIZI TAKIM */}
                <div
                  style={{
                    padding: '10px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(230, 57, 70, 0.14)',
                    border: roomInfo.myTeam === 'red' ? '2px solid #ff6b6b' : '1px solid rgba(230, 57, 70, 0.45)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: '130px'
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#ff8787', marginBottom: '8px', textAlign: 'center' }}>
                      🔴 KIRMIZI TAKIM ({redPlayers.length})
                    </div>
                    {redPlayers.length === 0 ? (
                      <div style={{ fontSize: '12px', opacity: 0.5, textAlign: 'center', padding: '10px 0' }}>
                        Oyuncu yok
                      </div>
                    ) : (
                      redPlayers.map((p) => (
                        <div
                          key={p.id}
                          style={{
                            padding: '5px 7px',
                            marginBottom: '4px',
                            borderRadius: '5px',
                            backgroundColor: p.id === roomInfo.myId ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.28)',
                            fontSize: '13px',
                            fontWeight: p.id === roomInfo.myId ? 'bold' : 'normal',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {p.id === roomInfo.hostId ? '👑 ' : ''}
                          {p.name}
                          {p.id === roomInfo.myId ? ' (Sen)' : ''}
                        </div>
                      ))
                    )}
                  </div>

                  <button
                    onClick={() => networkManagerRef.current?.switchTeam('red')}
                    disabled={roomInfo.myTeam === 'red'}
                    style={{
                      marginTop: '8px',
                      width: '100%',
                      padding: '7px',
                      borderRadius: '6px',
                      border: 'none',
                      backgroundColor: roomInfo.myTeam === 'red' ? 'rgba(230, 57, 70, 0.4)' : '#e63946',
                      color: '#fff',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      cursor: roomInfo.myTeam === 'red' ? 'default' : 'pointer'
                    }}
                  >
                    {roomInfo.myTeam === 'red' ? '✓ Kırmızıdasın' : 'Kırmızıya Geç'}
                  </button>
                </div>

                {/* SAĞ SÜTUN: MAVİ TAKIM */}
                <div
                  style={{
                    padding: '10px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(36, 104, 172, 0.18)',
                    border: roomInfo.myTeam === 'blue' ? '2px solid #74c0fc' : '1px solid rgba(36, 104, 172, 0.5)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: '130px'
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#74c0fc', marginBottom: '8px', textAlign: 'center' }}>
                      🔵 MAVİ TAKIM ({bluePlayers.length})
                    </div>
                    {bluePlayers.length === 0 ? (
                      <div style={{ fontSize: '12px', opacity: 0.5, textAlign: 'center', padding: '10px 0' }}>
                        Oyuncu yok
                      </div>
                    ) : (
                      bluePlayers.map((p) => (
                        <div
                          key={p.id}
                          style={{
                            padding: '5px 7px',
                            marginBottom: '4px',
                            borderRadius: '5px',
                            backgroundColor: p.id === roomInfo.myId ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.28)',
                            fontSize: '13px',
                            fontWeight: p.id === roomInfo.myId ? 'bold' : 'normal',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {p.id === roomInfo.hostId ? '👑 ' : ''}
                          {p.name}
                          {p.id === roomInfo.myId ? ' (Sen)' : ''}
                        </div>
                      ))
                    )}
                  </div>

                  <button
                    onClick={() => networkManagerRef.current?.switchTeam('blue')}
                    disabled={roomInfo.myTeam === 'blue'}
                    style={{
                      marginTop: '8px',
                      width: '100%',
                      padding: '7px',
                      borderRadius: '6px',
                      border: 'none',
                      backgroundColor: roomInfo.myTeam === 'blue' ? 'rgba(36, 104, 172, 0.4)' : '#2468ac',
                      color: '#fff',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      cursor: roomInfo.myTeam === 'blue' ? 'default' : 'pointer'
                    }}
                  >
                    {roomInfo.myTeam === 'blue' ? '✓ Mavidesin' : 'Maviye Geç'}
                  </button>
                </div>
              </div>

              {/* Alt Aksiyon Satırı: Odadan Ayrıl + Kurucuya Özel Başlat */}
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  onClick={handleLeaveRoom}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.25)',
                    backgroundColor: 'rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: '13px',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  🚪 Ayrıl
                </button>

                {roomInfo.started ? (
                  <button
                    onClick={() => {
                      startMatchLocally()
                      try {
                        if (!checkIsMobile()) playerControllerRef.current?.controls?.lock()
                      } catch { }
                    }}
                    style={{
                      flex: 1,
                      padding: '11px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#00e676',
                      color: '#111',
                      fontSize: '15px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    ▶️ Savaşa Dön / Katıl
                  </button>
                ) : isHost ? (
                  <button
                    onClick={() => {
                      networkManagerRef.current?.startGame()
                      try {
                        if (!checkIsMobile()) playerControllerRef.current?.controls?.lock()
                      } catch { }
                    }}
                    style={{
                      flex: 1,
                      padding: '11px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#00e676',
                      color: '#111',
                      fontSize: '15px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    🚀 Oyunu Başlat
                  </button>
                ) : (
                  <div
                    style={{
                      flex: 1,
                      padding: '11px',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(255,255,255,0.08)',
                      border: '1px dashed rgba(255,255,255,0.25)',
                      textAlign: 'center',
                      fontSize: '13px',
                      opacity: 0.85
                    }}
                  >
                    ⏳ Kurucunun başlatması bekleniyor...
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Lobiye Dön / Durdur Butonu */}
      {isRunning && (
        <button
          onClick={pauseMatch}
          style={{
            position: 'absolute',
            top: '20px',
            left: '20px',
            zIndex: 10,
            padding: '8px 14px',
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            color: '#fff',
            border: '1px solid rgba(255, 255, 255, 0.3)',
            borderRadius: '4px',
            cursor: 'pointer',
          }}
        >
          ⏸ Lobi
        </button>
      )}

      {/* Tam Ekran Butonu */}
      {isRunning && (
        <button
          onPointerDown={(e) => {
            e.stopPropagation()
            toggleFullscreen()
          }}
          style={{
            position: 'absolute',
            top: '20px',
            left: '105px',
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
            e.stopPropagation()
            playerControllerRef.current?.jump()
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
            e.stopPropagation()
            playerControllerRef.current?.toggleCrouch()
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
            e.stopPropagation()
            e.currentTarget.setPointerCapture(e.pointerId)
            weaponSystemRef.current?.startFiring()
          }}
          onPointerUp={(e) => {
            e.stopPropagation()
            weaponSystemRef.current?.stopFiring()
          }}
          onPointerCancel={() => {
            weaponSystemRef.current?.stopFiring()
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
            e.stopPropagation()
            weaponSystemRef.current?.reload()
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

      {/* Üst Orta: Oda, Takım ve Skor (Kill / Ölüm) */}
      {isRunning && (
        <div
          style={{
            position: 'absolute',
            top: '14px',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '6px 16px',
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            border: '1px solid rgba(255, 255, 255, 0.25)',
            borderRadius: '8px',
            color: '#fff',
            fontFamily: 'monospace',
            fontSize: '15px',
            fontWeight: 'bold',
            pointerEvents: 'none',
            zIndex: 20
          }}
        >
          <div style={{ fontSize: '11px', opacity: 0.85, textAlign: 'center', marginBottom: '2px' }}>
            {roomInfo.myTeam === 'blue' ? '🔵 MAVİ' : '🔴 KIRMIZI'} • {roomInfo.roomName} ({roomInfo.roomId})
          </div>
          <div style={{ textAlign: 'center' }}>
            🏆 {playerStats.kills} &nbsp;|&nbsp; 💀 {playerStats.deaths}
          </div>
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

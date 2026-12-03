import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { ArenaMap } from "./game/world/ArenaMap"
import { PlayerController } from "./game/controls/PlayerController"
import { WeaponSystem } from "./game/combat/WeaponSystem"
import { NetworkManager } from "./game/network/NetworkManager"
import { LobbyModal } from "./components/LobbyModal"
import { GameHUD } from "./components/GameHUD"
import { PauseScoreboard } from "./components/PauseScoreboard"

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
  const respawnTimersRef = useRef([])

  // Lobi ekranı akışı ('menu' | 'create' | 'join' | 'lobby')
  const [lobbyStep, setLobbyStep] = useState('menu')
  const [nickname, setNickname] = useState('')
  const [roomNameInput, setRoomNameInput] = useState('')
  const [targetScoreInput, setTargetScoreInput] = useState(50)
  const [roomIdInput, setRoomIdInput] = useState('')
  const [lobbyError, setLobbyError] = useState('')
  const [copiedId, setCopiedId] = useState(false)
  const [matchResult, setMatchResult] = useState(null)
  const [roomInfo, setRoomInfo] = useState({
    myId: null,
    roomId: '',
    roomName: '',
    hostId: '',
    started: false,
    myTeam: 'red',
    targetScore: 50,
    scores: { red: 0, blue: 0 },
    players: {}
  })

  const clearRespawnCountdown = () => {
    respawnTimersRef.current.forEach((id) => clearTimeout(id))
    respawnTimersRef.current = []
    setRespawnTimer(0)
  }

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
    const cleanRoomName = roomNameInput.trim()
    if (!cleanRoomName) {
      setLobbyError('Lütfen bir Oda Adı girin!')
      return
    }
    setLobbyError('')
    networkManagerRef.current?.createRoom(cleanRoomName, nickname, targetScoreInput)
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
    clearRespawnCountdown()
    setMatchResult(null)
    networkManagerRef.current?.leaveRoom()
    setRoomInfo((prev) => ({
      ...prev,
      roomId: '',
      roomName: '',
      hostId: '',
      started: false,
      myTeam: 'red',
      targetScore: 50,
      scores: { red: 0, blue: 0 },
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
          clearRespawnCountdown()
          setRespawnTimer(3)
          respawnTimersRef.current = [
            setTimeout(() => setRespawnTimer(2), 1000),
            setTimeout(() => setRespawnTimer(1), 2000)
          ]
        } else if (stats.isDead === false) {
          clearRespawnCountdown()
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
          targetScore: info.targetScore ?? prev.targetScore,
          scores: info.scores ?? prev.scores,
          players: info.players ?? prev.players,
        }))

        if (info.event === 'room_joined') {
          setLobbyError('')
          setMatchResult(null)
          setLobbyStep('lobby')
        } else if (info.event === 'game_started') {
          setLobbyError('')
          clearRespawnCountdown()
          setMatchResult(null)
          setLobbyStep('lobby')
          startMatchLocally()
        } else if (info.event === 'match_ended') {
          pauseMatch()
          clearRespawnCountdown()
          setMatchResult({
            winner: info.winner,
            scores: info.scores,
            targetScore: info.targetScore,
            players: info.players
          })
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

  const lockDesktopPointer = () => {
    try {
      if (!checkIsMobile()) playerControllerRef.current?.controls?.lock()
    } catch { }
  }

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

      {/* Maç Başladıysa Duraklatma Skor Tablosu, Başlamadıysa Lobi Ekranı */}
      {!isRunning && !matchResult && (
        lobbyStep === 'lobby' && roomInfo.started ? (
          <PauseScoreboard
            roomInfo={roomInfo}
            copiedId={copiedId}
            onCopyRoomId={handleCopyRoomId}
            onResumeMatch={() => {
              startMatchLocally()
              lockDesktopPointer()
            }}
            onLeaveRoom={handleLeaveRoom}
          />
        ) : (
          <LobbyModal
            lobbyStep={lobbyStep}
            setLobbyStep={setLobbyStep}
            nickname={nickname}
            setNickname={setNickname}
            roomNameInput={roomNameInput}
            setRoomNameInput={setRoomNameInput}
            targetScoreInput={targetScoreInput}
            setTargetScoreInput={setTargetScoreInput}
            roomIdInput={roomIdInput}
            setRoomIdInput={setRoomIdInput}
            lobbyError={lobbyError}
            setLobbyError={setLobbyError}
            copiedId={copiedId}
            roomInfo={roomInfo}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onLeaveRoom={handleLeaveRoom}
            onCopyRoomId={handleCopyRoomId}
            onSwitchTeam={(t) => networkManagerRef.current?.switchTeam(t)}
            onStartGame={() => {
              networkManagerRef.current?.startGame()
              lockDesktopPointer()
            }}
          />
        )
      )}

      {/* Oyun İçi HUD, Mobil Kontroller ve Maç Sonu Ekranı */}
      <GameHUD
        isRunning={isRunning}
        isMobile={isMobile}
        ammoInfo={ammoInfo}
        playerStats={playerStats}
        roomInfo={roomInfo}
        damageFlash={damageFlash}
        respawnTimer={respawnTimer}
        matchResult={matchResult}
        isHost={Boolean(roomInfo.myId && roomInfo.hostId === roomInfo.myId)}
        onPause={pauseMatch}
        onToggleFullscreen={toggleFullscreen}
        onJump={() => playerControllerRef.current?.jump()}
        onToggleCrouch={() => playerControllerRef.current?.toggleCrouch()}
        onStartFiring={() => weaponSystemRef.current?.startFiring()}
        onStopFiring={() => weaponSystemRef.current?.stopFiring()}
        onReload={() => weaponSystemRef.current?.reload()}
        onPlayAgain={() => {
          networkManagerRef.current?.startGame()
          lockDesktopPointer()
        }}
        onReturnToLobby={() => {
          setMatchResult(null)
          setLobbyStep('lobby')
        }}
      />
    </div>
  )
}

export default App

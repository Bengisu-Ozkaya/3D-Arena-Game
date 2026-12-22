import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { ArenaMap } from "./game/world/ArenaMap"
import { PickupManager } from "./game/world/PickupManager"
import { PlayerController } from "./game/controls/PlayerController"
import { WeaponSystem } from "./game/combat/WeaponSystem"
import { GrenadeManager } from "./game/combat/GrenadeManager"
import { NetworkManager } from "./game/network/NetworkManager"
import { SoundManager } from "./game/audio/SoundManager"
import { LobbyModal } from "./components/LobbyModal"
import { GameHUD } from "./components/GameHUD"
import { PauseScoreboard } from "./components/PauseScoreboard"
import { HowToPlayModal } from "./components/HowToPlayModal"
import { drawMinimap } from "./components/Minimap"

function App() {
  const mountRef = useRef(null) // HTML'de canvas'ın içine konacağı <div>

  // Oyunu durdurup/başlatma
  const [isRunning, SetIsRunning] = useState(false)
  const isRunningAnimRef = useRef(false)

  // Controller, Silah ve Ağ yöneticisi ref'leri
  const playerControllerRef = useRef(null)
  const weaponSystemRef = useRef(null)
  const networkManagerRef = useRef(null)
  const soundManagerRef = useRef(null)
  const minimapCanvasRef = useRef(null)

  // Mermi sayısı ve aktif silah
  const [ammoInfo, setAmmoInfo] = useState({ ammo: 30, max: 90, isReloading: false, reloadTime: 1200 })
  const [currentWeapon, setCurrentWeapon] = useState('rifle')

  // Hasar Alma, Respawn ve Geri Sayım
  const [playerStats, setPlayerStats] = useState({ hp: 100, kills: 0, deaths: 0, grenades: 2 })
  const [damageFlash, setDamageFlash] = useState(false)
  const [damageIndicators, setDamageIndicators] = useState([]) // [{ id, angle }]
  const [damageNumbers, setDamageNumbers] = useState([]) // [{ id, amount, isHead, isKill, offsetX }]
  const [respawnTimer, setRespawnTimer] = useState(0) // 0 = hayatta, 3/2/1 = ölü geri sayım
  const [spawnProtection, setSpawnProtection] = useState(0) // Doğduktan sonraki 3sn dokunulmazlık
  const respawnTimersRef = useRef([])
  const spawnProtTimersRef = useRef([])
  const isSpawnProtectedRef = useRef(false)
  const isDeadRef = useRef(false)

  // FPS, Ping, Kill Feed, Dinamik Crosshair & Şarjör Barı, TAB Skor, Maç Başlangıç Sayacı
  const [fps, setFps] = useState(60)
  const [ping, setPing] = useState(null)
  const [killFeed, setKillFeed] = useState([])
  const [chatFeed, setChatFeed] = useState([])
  const [isChatOpen, setIsChatOpen] = useState(false)
  const isChatOpenRef = useRef(false)
  const [crosshairBloom, setCrosshairBloom] = useState(false)
  const [isAiming, setIsAiming] = useState(false)
  const [reloadSeq, setReloadSeq] = useState(0)
  const [isTabScoreboardOpen, setIsTabScoreboardOpen] = useState(false)
  const [isWeaponMenuOpen, setIsWeaponMenuOpen] = useState(false)
  const isWeaponMenuOpenRef = useRef(false)
  const [isMuted, setIsMuted] = useState(() => {
    try { return localStorage.getItem('arena_muted') === '1' } catch { return false }
  })
  const [volume, setVolume] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('arena_volume'))
      return Number.isFinite(saved) && saved >= 0 && saved <= 100 && localStorage.getItem('arena_volume') !== null
        ? Math.round(saved)
        : 50
    } catch {
      return 50
    }
  })
  const [hitmarker, setHitmarker] = useState(null) // 'hit' | 'kill' | null
  const [emptyAmmoAlert, setEmptyAmmoAlert] = useState(null) // 'reload' | 'no_ammo' | null
  const [streakBanner, setStreakBanner] = useState(null) // { id, count, text } | null
  const [killedBy, setKilledBy] = useState(null) // { name, team, isHead } | null
  const [showHowToPlay, setShowHowToPlay] = useState(false)
  const [pickupToast, setPickupToast] = useState(null) // { id, kind, text } | null
  const [matchCountdown, setMatchCountdown] = useState(null) // 3, 2, 1, 'BAŞLA!', null
  const [matchSeconds, setMatchSeconds] = useState(0) // Aktif maç kronometresi (saniye)
  const isCountdownActiveRef = useRef(false)
  const matchSecondsRef = useRef(0)
  const matchTimerRef = useRef(null)
  const playerHpRef = useRef(100)
  const playerGrenadesRef = useRef(2)
  const countdownTimersRef = useRef([])
  const bloomTimerRef = useRef(null)
  const hitmarkerTimerRef = useRef(null)
  const emptyAmmoTimerRef = useRef(null)
  const streakTimerRef = useRef(null)
  const pickupToastTimerRef = useRef(null)
  const prevReloadingRef = useRef(false)

  // Lobi ekranı akışı ('menu' | 'create' | 'join' | 'lobby')
  const [lobbyStep, setLobbyStep] = useState('menu')
  const [nickname, setNickname] = useState('')
  const [roomNameInput, setRoomNameInput] = useState('')
  const [targetScoreInput, setTargetScoreInput] = useState(50)
  const [roomIdInput, setRoomIdInput] = useState('')
  const [lobbyError, setLobbyError] = useState('')
  const [copiedId, setCopiedId] = useState(false)
  const [serverUrlInput, setServerUrlInput] = useState(() => {
    try { return localStorage.getItem('arena_server_url') || '' } catch { return '' }
  })
  const [serverConnected, setServerConnected] = useState(false)
  const [matchResult, setMatchResult] = useState(null)
  const [roomInfo, setRoomInfo] = useState({
    map: 'classic',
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
  const [mapInput, setMapInput] = useState('classic')

  const clearRespawnCountdown = () => {
    respawnTimersRef.current.forEach((id) => clearTimeout(id))
    respawnTimersRef.current = []
    isDeadRef.current = false
    setRespawnTimer(0)
  }

  const clearSpawnProtection = () => {
    spawnProtTimersRef.current.forEach((id) => clearTimeout(id))
    spawnProtTimersRef.current = []
    isSpawnProtectedRef.current = false
    setSpawnProtection(0)
  }

  const startSpawnProtection = (seconds = 3) => {
    clearSpawnProtection()
    isSpawnProtectedRef.current = true
    setSpawnProtection(seconds)
    const timers = []
    for (let s = seconds - 1; s >= 1; s--) {
      timers.push(setTimeout(() => setSpawnProtection(s), (seconds - s) * 1000))
    }
    timers.push(setTimeout(() => {
      isSpawnProtectedRef.current = false
      setSpawnProtection(0)
      if (isWeaponMenuOpenRef.current) {
        setWeaponMenu(false, true)
      }
    }, seconds * 1000))
    spawnProtTimersRef.current = timers
  }

  const stopMatchTimer = () => {
    clearInterval(matchTimerRef.current)
    matchTimerRef.current = null
  }

  const startMatchTimer = () => {
    stopMatchTimer()
    matchSecondsRef.current = 0
    setMatchSeconds(0)
    matchTimerRef.current = setInterval(() => {
      matchSecondsRef.current += 1
      setMatchSeconds(matchSecondsRef.current)
    }, 1000)
  }

  const clearMatchCountdown = () => {
    countdownTimersRef.current.forEach((id) => clearTimeout(id))
    countdownTimersRef.current = []
    isCountdownActiveRef.current = false
    setMatchCountdown(null)
  }

  const setWeaponMenu = (open, relock = true) => {
    const next = Boolean(open)
    isWeaponMenuOpenRef.current = next
    setIsWeaponMenuOpen(next)
    if (next) {
      weaponSystemRef.current?.stopFiring()
      weaponSystemRef.current?.setAiming(false)
      playerControllerRef.current?.controls?.unlock()
    } else if (relock && isRunningAnimRef.current) {
      lockDesktopPointer()
    }
  }

  const startMatchCountdown = (seconds = 10) => {
    clearMatchCountdown()
    isCountdownActiveRef.current = true
    setMatchCountdown(seconds)
    if (seconds <= 3) soundManagerRef.current?.playCountdown(false)
    startMatchLocally()

    const timers = []
    for (let s = seconds - 1; s >= 1; s--) {
      const delayMs = (seconds - s) * 1000
      timers.push(setTimeout(() => {
        setMatchCountdown(s)
        if (s <= 3) soundManagerRef.current?.playCountdown(false)
      }, delayMs))
    }

    timers.push(setTimeout(() => {
      isCountdownActiveRef.current = false
      if (isWeaponMenuOpenRef.current) {
        setWeaponMenu(false, true)
      }
      startMatchTimer()
      setMatchCountdown('BAŞLA!')
      soundManagerRef.current?.playCountdown(true)
    }, seconds * 1000))

    timers.push(setTimeout(() => setMatchCountdown(null), seconds * 1000 + 700))
    countdownTimersRef.current = timers
  }

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev
      soundManagerRef.current?.setMuted(next)
      try { localStorage.setItem('arena_muted', next ? '1' : '0') } catch { }
      return next
    })
  }

  const handleVolumeChange = (nextPercent) => {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(nextPercent) || 0)))
    setVolume(clamped)
    try { localStorage.setItem('arena_volume', String(clamped)) } catch { }
    soundManagerRef.current?.setVolume(clamped / 100)
    if (clamped > 0 && isMuted) {
      setIsMuted(false)
      soundManagerRef.current?.setMuted(false)
      try { localStorage.setItem('arena_muted', '0') } catch { }
    }
  }

  // Oyuna girilen cihazın pc/telefon olduğunu söyler
  const checkIsMobile = () =>
    window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

  const [isMobile, setIsMobile] = useState(checkIsMobile)
  const isNativeApp = Boolean(window.Capacitor?.isNativePlatform?.())
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement))

  const handleSelectWeapon = (weaponId, closeBuyMenu = false) => {
    weaponSystemRef.current?.setWeapon(weaponId)
    if (closeBuyMenu) {
      setWeaponMenu(false, true)
    }
  }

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
    setIsTabScoreboardOpen(false)
    setWeaponMenu(false, false)
    playerControllerRef.current?.setEnabled(false)
    weaponSystemRef.current?.stopFiring()
    weaponSystemRef.current?.setAiming(false)
  }

  const handleCreateRoom = () => {
    const cleanNickname = nickname.trim()
    if (!cleanNickname) {
      setLobbyError('Lütfen bir Oyuncu Adı girin!')
      return
    }
    const cleanRoomName = roomNameInput.trim()
    if (!cleanRoomName) {
      setLobbyError('Lütfen bir Oda Adı girin!')
      return
    }

    setLobbyError('')
    networkManagerRef.current?.createRoom(cleanRoomName, cleanNickname, targetScoreInput, mapInput)
  }

  const handleJoinRoom = () => {
    const cleanNickname = nickname.trim()
    if (!cleanNickname) {
      setLobbyError('Lütfen bir Oyuncu Adı girin!')
      return
    }
    const cleanId = roomIdInput.trim().toUpperCase()
    if (!cleanId) {
      setLobbyError('Lütfen katılmak için Oda ID girin!')
      return
    }
    setLobbyError('')
    networkManagerRef.current?.joinRoom(cleanId, cleanNickname)
  }

  const handleLeaveRoom = () => {
    pauseMatch()
    clearRespawnCountdown()
    clearSpawnProtection()
    clearMatchCountdown()
    stopMatchTimer()
    matchSecondsRef.current = 0
    setMatchSeconds(0)
    setKillFeed([])
    setDamageIndicators([])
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

  const handleApplyServerUrl = (nextUrl) => {
    setServerUrlInput(nextUrl)
    networkManagerRef.current?.setServerUrl(nextUrl)
  }

  const handleCopyRoomId = () => {
    if (!roomInfo.roomId) return
    navigator.clipboard?.writeText(roomInfo.roomId).catch(() => { })
    setCopiedId(true)
    setTimeout(() => setCopiedId(false), 1500)
  }

  useEffect(() => {
    if (!mountRef.current) return

    // 1. Sahne oluşturma ve atmosferik derinlik sisi (Fog)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#1a1e28')
    scene.fog = new THREE.Fog('#1a1e28', 28, 84)

    // 2. Arenayı yükleme
    const arenaMap = new ArenaMap(scene)

    // 3. Renderer oluşturma
    const width = mountRef.current.clientWidth
    const height = mountRef.current.clientHeight

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance'
    })
    renderer.setSize(width, height)
    renderer.setPixelRatio(1) // yüksek FPS için 1x piksel oranı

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
    playerController.jumpPads = arenaMap.jumpPads
    playerControllerRef.current = playerController

    // 7. Silah Sistemi oluşturma
    const weaponSystem = new WeaponSystem(scene, camera, arenaMap, (ammo, max, isReloading, didShoot, reloadTime = 1200) => {
      setAmmoInfo({ ammo, max, isReloading, reloadTime })

      if (didShoot) {
        setCrosshairBloom(true)
        clearTimeout(bloomTimerRef.current)
        bloomTimerRef.current = setTimeout(() => setCrosshairBloom(false), 95)
      }

      if (isReloading && !prevReloadingRef.current) {
        setReloadSeq((n) => n + 1)
      }
      prevReloadingRef.current = isReloading
    })
    weaponSystemRef.current = weaponSystem
    weaponSystem.onWeaponChange = (weaponId) => {
      setCurrentWeapon(weaponId)
    }
    weaponSystem.onEmptyShot = (reserve) => {
      setEmptyAmmoAlert(reserve > 0 ? 'reload' : 'no_ammo')
      clearTimeout(emptyAmmoTimerRef.current)
      emptyAmmoTimerRef.current = setTimeout(() => setEmptyAmmoAlert(null), 1000)
    }
    weaponSystem.onAimChange = (aiming) => {
      setIsAiming(aiming)
      playerController.setAiming(aiming)
    }

    // 8. Çok Oyunculu Sistem
    const networkManager = new NetworkManager(
      scene,
      player,
      camera,
      playerController,
      weaponSystem,
      (stats) => {
        if (stats.ping !== undefined) {
          setPing(stats.ping)
        }
        if (stats.hitmarker) {
          setHitmarker(stats.hitmarker)
          clearTimeout(hitmarkerTimerRef.current)
          hitmarkerTimerRef.current = setTimeout(
            () => setHitmarker(null),
            stats.hitmarker === 'kill' ? 220 : 120
          )
        }
        if (stats.damageNumber) {
          const num = {
            ...stats.damageNumber,
            offsetX: Math.round((Math.random() - 0.5) * 28)
          }
          setDamageNumbers((prev) => [...prev.slice(-5), num])
          setTimeout(() => {
            setDamageNumbers((prev) => prev.filter((item) => item.id !== num.id))
          }, 750)
        }
        if (stats.killEvent) {
          setKillFeed((prev) => [stats.killEvent, ...prev].slice(0, 5))
          setTimeout(() => {
            setKillFeed((prev) => prev.filter((item) => item.id !== stats.killEvent.id))
          }, 4000)
        }
        if (stats.chatMessage) {
          setChatFeed((prev) => [...prev, stats.chatMessage].slice(-4))
          setTimeout(() => {
            setChatFeed((prev) => prev.filter((item) => item.id !== stats.chatMessage.id))
          }, 4000)
        }
        if (stats.hp !== undefined) {
          playerHpRef.current = stats.hp
        }
        if (stats.grenades !== undefined) {
          playerGrenadesRef.current = stats.grenades
        }
        if (stats.streakBanner) {
          setStreakBanner(stats.streakBanner)
          clearTimeout(streakTimerRef.current)
          streakTimerRef.current = setTimeout(() => setStreakBanner(null), 2200)
        }
        if (stats.killedBy !== undefined) {
          setKilledBy(stats.killedBy)
        }
        if (stats.pickupToast) {
          setPickupToast(stats.pickupToast)
          clearTimeout(pickupToastTimerRef.current)
          pickupToastTimerRef.current = setTimeout(() => setPickupToast(null), 1400)
        }
        setPlayerStats((prev) => ({
          hp: stats.hp ?? prev.hp,
          kills: stats.kills ?? prev.kills,
          deaths: stats.deaths ?? prev.deaths,
          grenades: stats.grenades ?? prev.grenades,
        }))
        if (stats.damaged) {
          setDamageFlash(true)
          setTimeout(() => setDamageFlash(false), 180)
        }
        if (typeof stats.damageAngle === 'number') {
          const indicator = { id: `${Date.now()}-${Math.random()}`, angle: stats.damageAngle }
          setDamageIndicators((prev) => [...prev.slice(-3), indicator])
          setTimeout(() => {
            setDamageIndicators((prev) => prev.filter((item) => item.id !== indicator.id))
          }, 850)
        }
        if (stats.isDead === true) {
          setWeaponMenu(false, false)
          clearSpawnProtection()
          clearRespawnCountdown()
          isDeadRef.current = true
          setRespawnTimer(3)
          respawnTimersRef.current = [
            setTimeout(() => setRespawnTimer(2), 1000),
            setTimeout(() => setRespawnTimer(1), 2000)
          ]
        } else if (stats.isDead === false) {
          setKilledBy(null)
          clearRespawnCountdown()
          if (stats.spawnProtection) {
            startSpawnProtection(stats.spawnProtection)
          }
        }
      },
      (info) => {
        if (info.connected !== undefined) {
          setServerConnected(Boolean(info.connected))
        }
        if (info.error) {
          setLobbyError(info.error)
          return
        }

        if (info.map) { arenaMap.setMap(info.map) }
        if (info.teamColors) { arenaMap.setTeamColors(info.teamColors) }

        setRoomInfo((prev) => ({
          myId: info.myId ?? prev.myId,
          roomId: info.roomId ?? prev.roomId,
          roomName: info.roomName ?? prev.roomName,
          hostId: info.hostId ?? prev.hostId,
          started: info.started ?? prev.started,
          myTeam: info.myTeam ?? prev.myTeam,
          targetScore: info.targetScore ?? prev.targetScore,
          scores: info.scores ?? prev.scores,
          teamColors: info.teamColors ?? prev.teamColors,
          players: info.players ?? prev.players,
          map: info.map ?? prev.map,
        }))

        if (info.event === 'room_joined') {
          setLobbyError('')
          setMatchResult(null)
          setLobbyStep('lobby')
        } else if (info.event === 'game_started') {
          setLobbyError('')
          clearRespawnCountdown()
          clearSpawnProtection()
          stopMatchTimer()
          matchSecondsRef.current = 0
          setMatchSeconds(0)
          setKillFeed([])
          setMatchResult(null)
          setLobbyStep('lobby')
          startMatchCountdown(info.countdown ?? 10)
        } else if (info.event === 'match_ended') {
          clearMatchCountdown()
          clearSpawnProtection()
          stopMatchTimer()
          pauseMatch()
          clearRespawnCountdown()
          setMatchResult({
            winner: info.winner,
            scores: info.scores,
            targetScore: info.targetScore,
            players: info.players,
            durationSeconds: matchSecondsRef.current
          })
        }
      }
    )

    networkManagerRef.current = networkManager

    // 9. Prosedürel Ses Motoru (Web Audio API) ve Toplanabilir Kutular (Pickups)
    const soundManager = new SoundManager()
    soundManager.setVolume(volume / 100)
    soundManager.setMuted(isMuted)
    soundManagerRef.current = soundManager
    playerController.soundManager = soundManager
    weaponSystem.soundManager = soundManager
    networkManager.soundManager = soundManager

    const pickupManager = new PickupManager(scene, (pickupId) => {
      networkManager.sendCollectPickup(pickupId)
    })
    networkManager.pickupManager = pickupManager

    const grenadeManager = new GrenadeManager(scene, camera, soundManager, arenaMap.colliders)
    networkManager.grenadeManager = grenadeManager

    // İlk kullanıcı dokunuşunda (lobi tıklaması / tuş basımı) ses motorunu önceden uyandır (ilk atış gecikmesini önler)
    const handleAudioUnlock = () => {
      soundManager.unlock()
    }
    const handleVisibilityChange = () => {
      soundManager.setTabHidden(document.hidden)
    }
    window.addEventListener('pointerdown', handleAudioUnlock, { capture: true })
    window.addEventListener('keydown', handleAudioUnlock, { capture: true })
    document.addEventListener('visibilitychange', handleVisibilityChange)

    // W3C Pointer Events standardında bir fare tuşu basılıyken ikinci tuş için pointerdown tetiklenmez;
    // Sağ Tık (ADS) basılıyken Sol Tık ile ateş edebilmek için mousedown / mouseup kullanıyoruz!
    const handleMouseDown = (e) => {
      if (
        isRunningAnimRef.current &&
        !isCountdownActiveRef.current &&
        !isWeaponMenuOpenRef.current &&
        playerController.controls.isLocked
      ) {
        if (e.button === 0) {
          weaponSystem.startFiring()
        } else if (e.button === 2) {
          weaponSystem.toggleAiming()
        }
      }
    }

    const handleMouseUp = (e) => {
      if (e.button === 0) {
        weaponSystem.stopFiring()
      }
    }

    window.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('mouseup', handleMouseUp)

    // Silah Menüsü (B — sadece hazırlanma, ölüm veya 3sn dokunulmazlık sırasında), Reload (R) ve TAB
    const handleReloadKey = (e) => {
      if (!isRunningAnimRef.current) return

      const quickChats = ['Güzel Atış! 🔥', 'Yardım Lazım! 🆘', 'Ortaya Gel! 🎯', 'İyi Oyun! 🤝']
      if (e.code === 'KeyT' && !isWeaponMenuOpenRef.current) {
        e.preventDefault()
        const next = !isChatOpenRef.current
        isChatOpenRef.current = next
        setIsChatOpen(next)
        return
      }
      if (isChatOpenRef.current) {
        const chatIdx = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code)
        if (chatIdx !== -1) {
          networkManager.sendQuickChat(quickChats[chatIdx])
          isChatOpenRef.current = false
          setIsChatOpen(false)
          return
        }
        if (e.code === 'Escape') {
          isChatOpenRef.current = false
          setIsChatOpen(false)
          return
        }
      }

      const canSwitchNow = isCountdownActiveRef.current || isDeadRef.current || isSpawnProtectedRef.current

      if (e.code === 'KeyB' && canSwitchNow && !isDeadRef.current) {
        e.preventDefault()
        setWeaponMenu(!isWeaponMenuOpenRef.current, true)
        return
      }

      if (isWeaponMenuOpenRef.current || isDeadRef.current) {
        if (e.code === 'Digit1') {
          weaponSystem.setWeapon('rifle')
          if (isWeaponMenuOpenRef.current) setWeaponMenu(false, true)
        } else if (e.code === 'Digit2') {
          weaponSystem.setWeapon('shotgun')
          if (isWeaponMenuOpenRef.current) setWeaponMenu(false, true)
        } else if (e.code === 'Digit3') {
          weaponSystem.setWeapon('sniper')
          if (isWeaponMenuOpenRef.current) setWeaponMenu(false, true)
        } else if (e.code === 'Escape' && isWeaponMenuOpenRef.current) {
          setWeaponMenu(false, true)
        }
        return
      }

      if (!isCountdownActiveRef.current && e.code === 'KeyR') {
        weaponSystem.reload()
      } else if (!isCountdownActiveRef.current && e.code === 'KeyG' && playerHpRef.current > 0) {
        networkManager.throwGrenade()
      }
    }
    const handleTabDown = (e) => {
      if (e.code === 'Tab' && isRunningAnimRef.current) {
        e.preventDefault()
        setIsTabScoreboardOpen(true)
      }
    }
    const handleTabUp = (e) => {
      if (e.code === 'Tab') {
        setIsTabScoreboardOpen(false)
      }
    }
    const handleWindowBlur = () => {
      setIsTabScoreboardOpen(false)
      weaponSystem.stopFiring()
      weaponSystem.setAiming(false)
    }

    // Masaüstünde (Web ve .exe) ESC'ye basılıp fare kilidi çıkınca Menü (PauseScoreboard) otomatik açılsın:
    const handlePointerUnlock = () => {
      if (
        isRunningAnimRef.current &&
        !isWeaponMenuOpenRef.current &&
        !isDeadRef.current &&
        !isCountdownActiveRef.current
      ) {
        pauseMatch()
      }
    }
    playerController.controls.addEventListener('unlock', handlePointerUnlock)

    window.addEventListener('keydown', handleReloadKey)
    window.addEventListener('keydown', handleTabDown, { capture: true })
    window.addEventListener('keyup', handleTabUp)
    window.addEventListener('blur', handleWindowBlur)

    // Tam ekranda tarayıcının Ctrl+W (sekme kapatma) kısayolunu bile oyuna yönlendirir (Keyboard Lock API):
    const handleFullscreenChange = () => {
      const full = Boolean(document.fullscreenElement)
      setIsFullscreen(full)
      if (full) {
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
    const minimapForward = new THREE.Vector3()
    let frameCount = 0
    let lastFpsTime = performance.now()

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate)
      const delta = clock.getDelta() // İki kare arasında geçen saniye (Örn: 60Hz'de 0.016sn, 120Hz'de 0.008sn)

      frameCount += 1
      const nowPerf = performance.now()
      if (nowPerf - lastFpsTime >= 500) {
        setFps(Math.round((frameCount * 1000) / (nowPerf - lastFpsTime)))
        frameCount = 0
        lastFpsTime = nowPerf
      }

      if (isRunningAnimRef.current && !isCountdownActiveRef.current) {
        playerController.update(delta)
        weaponSystem.update(delta)
      }
      pickupManager.update(delta, player.position, {
        canCollect: isRunningAnimRef.current && !isCountdownActiveRef.current && playerHpRef.current > 0,
        hp: playerHpRef.current,
        reserveAmmo: weaponSystem.reserveAmmo,
        maxReserveAmmo: weaponSystem.maxReserveAmmo,
        grenades: playerGrenadesRef.current
      })
      grenadeManager.update(delta)
      networkManager.update(delta)

      if (isRunningAnimRef.current && minimapCanvasRef.current) {
        camera.getWorldDirection(minimapForward)
        drawMinimap(minimapCanvasRef.current, {
          playerPos: player.position,
          forwardX: minimapForward.x,
          forwardZ: minimapForward.z,
          myTeam: networkManager.myTeam,
          obstacles: arenaMap.obstacles,
          jumpPads: arenaMap.jumpPads,
          remotePlayers: networkManager.remotePlayers,
          pickups: pickupManager.items
        })
      }

      renderer.render(scene, camera)
    }

    animate() // Döngüyü dışarıda 1 kez başlatıyoruz

    // useEffect'in temizleme fonksiyonu:
    return () => {
      cancelAnimationFrame(animationFrameId)
      clearRespawnCountdown()
      clearSpawnProtection()
      clearMatchCountdown()
      stopMatchTimer()
      clearTimeout(bloomTimerRef.current)
      clearTimeout(hitmarkerTimerRef.current)
      clearTimeout(emptyAmmoTimerRef.current)
      clearTimeout(streakTimerRef.current)
      clearTimeout(pickupToastTimerRef.current)
      window.removeEventListener('pointerdown', handleAudioUnlock, { capture: true })
      window.removeEventListener('keydown', handleAudioUnlock, { capture: true })
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('mouseup', handleMouseUp)
      window.removeEventListener('keydown', handleReloadKey)
      window.removeEventListener('keydown', handleTabDown, { capture: true })
      window.removeEventListener('keyup', handleTabUp)
      window.removeEventListener('blur', handleWindowBlur)
      playerController.controls.removeEventListener('unlock', handlePointerUnlock)
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      window.removeEventListener('beforeunload', handleBeforeUnload)
      navigator.keyboard?.unlock?.()
      resizeObserver.disconnect()
      weaponSystem.dispose()
      pickupManager.dispose()
      grenadeManager.dispose()
      arenaMap.dispose()
      renderer.dispose()
      playerController.dispose()
      networkManager.dispose()
      soundManager.dispose()
      if (mountRef.current) {
        mountRef.current.innerHTML = ''
      }
    }
  }, [])

  const lockDesktopPointer = () => {
    if (!checkIsMobile()) playerControllerRef.current?.safeLockPointer()
  }

  // Silah seçimi yalnızca maç öncesi geri sayımda, ölünce veya doğduktan sonraki 3sn dokunulmazlıkta açıktır
  const canSwitchWeapon = Boolean(
    !roomInfo.started ||
    (matchCountdown !== null && matchCountdown !== 'BAŞLA!') ||
    respawnTimer > 0 ||
    spawnProtection > 0
  )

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
            volume={volume}
            isMuted={isMuted}
            isFullscreen={isFullscreen}
            showFullscreenToggle={!isNativeApp}
            currentWeapon={currentWeapon}
            canSwitchWeapon={canSwitchWeapon}
            onSelectWeapon={handleSelectWeapon}
            onVolumeChange={handleVolumeChange}
            onToggleMute={toggleMute}
            onToggleFullscreen={toggleFullscreen}
            onOpenHowToPlay={() => setShowHowToPlay(true)}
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
            mapInput={mapInput}
            setMapInput={setMapInput}
            onUpdateMap={(m) => networkManagerRef.current?.updateMap(m)}
            onUpdateTeamColor={(team, color) => networkManagerRef.current?.updateTeamColor(team, color)}
            roomIdInput={roomIdInput}
            setRoomIdInput={setRoomIdInput}
            lobbyError={lobbyError}
            setLobbyError={setLobbyError}
            copiedId={copiedId}
            roomInfo={roomInfo}
            serverUrlInput={serverUrlInput}
            serverConnected={serverConnected}
            onApplyServerUrl={handleApplyServerUrl}
            onOpenHowToPlay={() => setShowHowToPlay(true)}
            chatFeed={chatFeed}
            onSendQuickChat={(text) => networkManagerRef.current?.sendQuickChat(text)}
            currentWeapon={currentWeapon}
            canSwitchWeapon={canSwitchWeapon}
            onSelectWeapon={handleSelectWeapon}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onLeaveRoom={handleLeaveRoom}
            onCopyRoomId={handleCopyRoomId}
            onSwitchTeam={(t) => networkManagerRef.current?.switchTeam(t)}
            onUpdateTargetScore={(score) => networkManagerRef.current?.updateTargetScore(score)}
            onStartGame={() => {
              networkManagerRef.current?.startGame()
              lockDesktopPointer()
            }}
          />
        )
      )}

      {/* Maç Sırasında TAB'a Basılı Tutunca Açılan Yarı Şeffaf Skor Tablosu */}
      {isRunning && isTabScoreboardOpen && !matchResult && (
        <PauseScoreboard
          roomInfo={roomInfo}
          isTabPreview={true}
        />
      )}

      {/* Oyun İçi HUD, Mobil Kontroller ve Maç Sonu Ekranı */}
      <GameHUD
        isRunning={isRunning}
        isMobile={isMobile}
        ammoInfo={ammoInfo}
        playerStats={playerStats}
        roomInfo={roomInfo}
        damageFlash={damageFlash}
        damageIndicators={damageIndicators}
        damageNumbers={damageNumbers}
        respawnTimer={respawnTimer}
        spawnProtection={spawnProtection}
        canSwitchWeapon={canSwitchWeapon}
        matchResult={matchResult}
        isHost={Boolean(roomInfo.myId && roomInfo.hostId === roomInfo.myId)}
        fps={fps}
        ping={ping}
        killFeed={killFeed}
        chatFeed={chatFeed}
        isChatOpen={isChatOpen}
        onToggleChat={() => {
          const next = !isChatOpenRef.current
          isChatOpenRef.current = next
          setIsChatOpen(next)
        }}
        onSendQuickChat={(text) => {
          networkManagerRef.current?.sendQuickChat(text)
          isChatOpenRef.current = false
          setIsChatOpen(false)
        }}
        crosshairBloom={crosshairBloom}
        isAiming={isAiming}
        currentWeapon={currentWeapon}
        isWeaponMenuOpen={isWeaponMenuOpen}
        onToggleWeaponMenu={() => setWeaponMenu(!isWeaponMenuOpenRef.current, true)}
        onSelectWeapon={(w) => handleSelectWeapon(w, true)}
        hitmarker={hitmarker}
        emptyAmmoAlert={emptyAmmoAlert}
        streakBanner={streakBanner}
        killedBy={killedBy}
        pickupToast={pickupToast}
        reloadSeq={reloadSeq}
        matchCountdown={matchCountdown}
        matchSeconds={matchSeconds}
        minimapCanvasRef={minimapCanvasRef}
        onPause={pauseMatch}
        onJump={() => { if (!isCountdownActiveRef.current) playerControllerRef.current?.jump() }}
        onToggleCrouch={() => { if (!isCountdownActiveRef.current) playerControllerRef.current?.toggleCrouch() }}
        onStartFiring={() => { if (!isCountdownActiveRef.current) weaponSystemRef.current?.startFiring() }}
        onStopFiring={() => weaponSystemRef.current?.stopFiring()}
        onToggleAim={() => { if (!isCountdownActiveRef.current) weaponSystemRef.current?.toggleAiming() }}
        onThrowGrenade={() => { if (!isCountdownActiveRef.current) networkManagerRef.current?.throwGrenade() }}
        onReload={() => { if (!isCountdownActiveRef.current) weaponSystemRef.current?.reload() }}
        onPlayAgain={() => {
          networkManagerRef.current?.startGame()
          lockDesktopPointer()
        }}
        onReturnToLobby={() => {
          setMatchResult(null)
          setLobbyStep('lobby')
        }}
      />

      {/* Nasıl Oynanır? Bilgi Paneli */}
      {showHowToPlay && <HowToPlayModal onClose={() => setShowHowToPlay(false)} />}
    </div>
  )
}

export default App

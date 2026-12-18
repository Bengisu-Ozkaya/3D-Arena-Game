const ARENA_SIZE = 60
const HALF_ARENA = ARENA_SIZE / 2
const INTERNAL_RES = 240

/**
 * 2B Taktiksel Mini Harita (Radar) çizim fonksiyonu.
 * React state'i tetiklemeden doğrudan Three.js animasyon döngüsünden (60/120 FPS) çağrılır.
 */
export function drawMinimap(canvas, state) {
  if (!canvas || !state) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const size = INTERNAL_RES
  const scale = size / ARENA_SIZE
  const toMap = (v) => (v + HALF_ARENA) * scale
  const now = performance.now()

  // 1. Koyu taktiksel radar zemini
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = 'rgba(10, 14, 22, 0.88)'
  ctx.fillRect(0, 0, size, size)

  // Takım üs bölgeleri için hafif renk vurgusu (Kuzey: Kırmızı, Güney: Mavi)
  ctx.fillStyle = 'rgba(230, 57, 70, 0.08)'
  ctx.fillRect(0, 0, size, size * 0.25)
  ctx.fillStyle = 'rgba(77, 171, 247, 0.08)'
  ctx.fillRect(0, size * 0.75, size, size * 0.25)

  // 2. 10 metrelik taktiksel ızgara çizgileri
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)'
  ctx.lineWidth = 1
  for (let m = -20; m <= 20; m += 10) {
    const pos = toMap(m)
    ctx.beginPath()
    ctx.moveTo(pos, 0)
    ctx.lineTo(pos, size)
    ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(0, pos)
    ctx.lineTo(size, pos)
    ctx.stroke()
  }

  // 3. Harita siperleri ve sütunları (ArenaMap'ten gelen gerçek koordinatlar)
  const obstacles = state.obstacles || []
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i]
    const w = Math.max(3, obs.w * scale)
    const d = Math.max(3, obs.d * scale)
    const cx = toMap(obs.x)
    const cy = toMap(obs.z)

    ctx.fillStyle = obs.color || '#64748b'
    ctx.globalAlpha = 0.75
    ctx.fillRect(cx - w / 2, cy - d / 2, w, d)
  }
  ctx.globalAlpha = 1

  // 3.5. Zıplama Pedleri (Jump Pads — mor parlayan halkalar)
  const jumpPads = state.jumpPads || []
  for (let i = 0; i < jumpPads.length; i++) {
    const pad = jumpPads[i]
    const jx = toMap(pad.x)
    const jy = toMap(pad.z)
    ctx.strokeStyle = '#c084fc'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(jx, jy, 4.5, 0, Math.PI * 2)
    ctx.stroke()
  }

  // 4. Toplanabilir Can (+) ve Cephane (■) kutuları
  const pickups = state.pickups || {}
  Object.values(pickups).forEach((entry) => {
    const p = entry.data
    if (!p) return
    const px = toMap(p.x)
    const py = toMap(p.z)

    if (!p.active) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(px, py, 4, 0, Math.PI * 2)
      ctx.stroke()
      return
    }

    if (p.kind === 'health') {
      ctx.strokeStyle = '#00e676'
      ctx.lineWidth = 2.6
      ctx.beginPath()
      ctx.moveTo(px - 4.5, py)
      ctx.lineTo(px + 4.5, py)
      ctx.moveTo(px, py - 4.5)
      ctx.lineTo(px, py + 4.5)
      ctx.stroke()
    } else if (p.kind === 'grenade') {
      ctx.fillStyle = '#ff7043'
      ctx.beginPath()
      ctx.arc(px, py, 4, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.fillStyle = '#ffb300'
      ctx.fillRect(px - 3.5, py - 3.5, 7, 7)
    }
  })

  // 5. Diğer Oyuncular (Takım arkadaşları her zaman görünür; rakipler ateş edince 3sn veya 12m içindeyken görünür)
  const { playerPos, myTeam, remotePlayers } = state
  if (remotePlayers) {
    Object.values(remotePlayers).forEach((mesh) => {
      if (!mesh.visible) return
      const rx = toMap(mesh.position.x)
      const ry = toMap(mesh.position.z)
      const isTeammate = mesh.userData.playerTeam === myTeam

      if (isTeammate) {
        // Hangi takımda olursak olalım takım arkadaşları her zaman YEŞİL (dost) görünür
        ctx.fillStyle = '#22c55e'
        ctx.beginPath()
        ctx.arc(rx, ry, 5, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 1.5
        ctx.stroke()
      } else {
        const timeSinceShot = now - (mesh.userData.lastShotTime || 0)
        const isShotPing = timeSinceShot >= 0 && timeSinceShot < 3000
        const dist = playerPos
          ? Math.hypot(mesh.position.x - playerPos.x, mesh.position.z - playerPos.z)
          : 999

        if (!isShotPing && dist > 12) return

        const alpha = isShotPing
          ? Math.max(0.25, 1 - timeSinceShot / 3000)
          : Math.max(0.25, 0.8 * (1 - dist / 14))

        // Ateş edildiğinde genişleyen radar halkası
        if (isShotPing && timeSinceShot < 900) {
          const progress = timeSinceShot / 900
          ctx.strokeStyle = `rgba(255, 68, 68, ${0.85 * (1 - progress)})`
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(rx, ry, 5 + progress * 14, 0, Math.PI * 2)
          ctx.stroke()
        }

        ctx.fillStyle = `rgba(255, 59, 48, ${alpha})`
        ctx.beginPath()
        ctx.arc(rx, ry, 5, 0, Math.PI * 2)
        ctx.fill()
      }
    })
  }

  // 6. Yerel Oyuncu ve 55° Bakış Konisi
  if (playerPos) {
    const px = toMap(playerPos.x)
    const py = toMap(playerPos.z)
    const yaw = Math.atan2(state.forwardZ ?? -1, state.forwardX ?? 0)
    const halfFov = (55 * Math.PI) / 360

    // Görüş konisi (camgöbeği — yeşil takım arkadaşları ve kırmızı düşmanlardan net ayrılır)
    const coneGrad = ctx.createRadialGradient(px, py, 2, px, py, 40)
    coneGrad.addColorStop(0, 'rgba(56, 189, 248, 0.36)')
    coneGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)')
    ctx.fillStyle = coneGrad
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.arc(px, py, 40, yaw - halfFov, yaw + halfFov)
    ctx.closePath()
    ctx.fill()

    // Yön oku (yerel oyuncu — parlak beyaz)
    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(yaw)
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#0ea5e9'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(8, 0)
    ctx.lineTo(-5.5, -5)
    ctx.lineTo(-3, 0)
    ctx.lineTo(-5.5, 5)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  // 7. Arena dış çerçevesi
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'
  ctx.lineWidth = 2
  ctx.strokeRect(1, 1, size - 2, size - 2)
}

export function Minimap({ canvasRef, isMobile }) {
  const displaySize = isMobile ? 104 : 148

  return (
    <div
      style={{
        position: 'absolute',
        top: isMobile ? '58px' : '64px',
        left: isMobile ? '14px' : '20px',
        width: `${displaySize}px`,
        height: `${displaySize}px`,
        borderRadius: '10px',
        overflow: 'hidden',
        border: '1.5px solid rgba(255, 255, 255, 0.28)',
        boxShadow: '0 6px 20px rgba(0, 0, 0, 0.5)',
        pointerEvents: 'none',
        zIndex: 20
      }}
    >
      <canvas
        ref={canvasRef}
        width={INTERNAL_RES}
        height={INTERNAL_RES}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
      <div
        style={{
          position: 'absolute',
          top: '3px',
          left: '50%',
          transform: 'translateX(-50%)',
          fontSize: '9px',
          fontFamily: 'monospace',
          fontWeight: 'bold',
          color: 'rgba(255, 255, 255, 0.55)',
          textShadow: '0 1px 2px #000'
        }}
      >
        K
      </div>
    </div>
  )
}

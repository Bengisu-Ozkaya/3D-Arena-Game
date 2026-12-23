import { Minimap } from './Minimap'
import { WEAPON_CONFIGS, WEAPON_LIST } from '../game/combat/WeaponConfigs'
import { getTeamTheme } from '../game/constants/TeamThemes'

const mobileButtonStyle = {
  position: 'absolute',
  borderRadius: '50%',
  backgroundColor: 'rgba(255, 255, 255, 0.15)',
  border: '2px solid rgba(255, 255, 255, 0.4)',
  color: '#ffffff',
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
}

export function GameHUD({
  isRunning,
  isMobile,
  ammoInfo,
  playerStats,
  roomInfo,
  damageFlash,
  damageIndicators = [],
  damageNumbers = [],
  respawnTimer,
  spawnProtection = 0,
  canSwitchWeapon = false,
  matchResult,
  isHost,
  fps,
  ping,
  killFeed = [],
  chatFeed = [],
  isChatOpen = false,
  onToggleChat,
  onSendQuickChat,
  crosshairBloom,
  isAiming = false,
  currentWeapon = 'rifle',
  isWeaponMenuOpen = false,
  onToggleWeaponMenu,
  onSelectWeapon,
  hitmarker,
  emptyAmmoAlert = null,
  streakBanner = null,
  killedBy = null,
  pickupToast,
  reloadSeq,
  matchCountdown,
  matchSeconds = 0,
  minimapCanvasRef,
  onPause,
  onJump,
  onToggleCrouch,
  onStartFiring,
  onStopFiring,
  onToggleAim,
  onThrowGrenade,
  onReload,
  onPlayAgain,
  onReturnToLobby
}) {
  const redScore = roomInfo.scores?.red ?? 0
  const blueScore = roomInfo.scores?.blue ?? 0
  const redTheme = getTeamTheme('red', roomInfo.teamColors)
  const blueTheme = getTeamTheme('blue', roomInfo.teamColors)
  const didWin = Boolean(matchResult && matchResult.winner === roomInfo.myTeam)
  const matchPlayers = matchResult
    ? Object.values(matchResult.players || {}).sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0))
    : []

  const redTop = matchPlayers.find((p) => p.team === 'red' && (p.kills ?? 0) > 0)
  const blueTop = matchPlayers.find((p) => p.team === 'blue' && (p.kills ?? 0) > 0)
  const mvpIds = new Set([redTop?.id, blueTop?.id].filter(Boolean))

  const formatDuration = (sec = 0) => {
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }

  const activeWeaponCfg = WEAPON_CONFIGS[currentWeapon] || WEAPON_CONFIGS.rifle
  const isSniperScoped = isRunning && isAiming && activeWeaponCfg.useScope

  const gap = isAiming
    ? (crosshairBloom ? 4 : 1)
    : (crosshairBloom ? 9 : 3)
  const armLen = isAiming ? 6 : 8
  const armBase = {
    position: 'absolute',
    backgroundColor: isAiming ? '#74ffbe' : '#00ff88',
    boxShadow: '0 0 2px #000',
    transition: 'all 0.08s ease-out'
  }
  const pingColor = ping === null ? '#aaa' : ping < 60 ? '#00e676' : ping < 120 ? '#ffd43b' : '#ff6b6b'

  return (
    <>
      {/* Sol Üst Çubuk: Menü + FPS/Ping (+ Mobilde Silah Menüsü) */}
      {isRunning && (
        <div
          style={{
            position: 'absolute',
            top: isMobile ? '14px' : '20px',
            left: isMobile ? '14px' : '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            zIndex: 30
          }}
        >
          <button
            onClick={onPause}
            style={{
              padding: '7px 12px',
              backgroundColor: 'rgba(0, 0, 0, 0.6)',
              color: '#fff',
              border: '1px solid rgba(255, 255, 255, 0.3)',
              borderRadius: '6px',
              cursor: 'pointer'
            }}
          >
            ⏸ Menü
          </button>

          <div
            style={{
              padding: '6px 10px',
              backgroundColor: 'rgba(0, 0, 0, 0.58)',
              border: '1px solid rgba(255, 255, 255, 0.22)',
              borderRadius: '6px',
              fontFamily: 'monospace',
              fontSize: '12px',
              fontWeight: 'bold',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              pointerEvents: 'none'
            }}
          >
            <span style={{ color: fps >= 50 ? '#00ff88' : '#ffd43b' }}>{fps} FPS</span>
            <span style={{ opacity: 0.35 }}>|</span>
            <span style={{ color: pingColor }}>{ping !== null ? `${ping} ms` : '-- ms'}</span>
          </div>

          {isRunning && <button
            onPointerDown={(e) => {
              e.stopPropagation()
              onToggleChat?.()
            }}
            title="Hızlı Mesaj [T]"
            style={{
              padding: '7px 10px',
              backgroundColor: isChatOpen ? 'rgba(0, 230, 118, 0.28)' : 'rgba(0, 0, 0, 0.6)',
              color: isChatOpen ? '#69f0ae' : '#fff',
              border: isChatOpen ? '1px solid #00ff88' : '1px solid rgba(255, 255, 255, 0.3)',
              borderRadius: '6px',
              fontWeight: 'bold',
              cursor: 'pointer'
            }}
          >
            💬 {!isMobile && '[T]'}
          </button>}

          {isMobile && canSwitchWeapon && (
            <button
              onPointerDown={(e) => {
                e.stopPropagation()
                onToggleWeaponMenu?.()
              }}
              style={{
                padding: '7px 10px',
                backgroundColor: isWeaponMenuOpen ? 'rgba(0, 230, 118, 0.3)' : 'rgba(0, 0, 0, 0.6)',
                color: isWeaponMenuOpen ? '#69f0ae' : '#fff',
                border: isWeaponMenuOpen ? '1px solid #00ff88' : '1px solid rgba(255, 255, 255, 0.3)',
                borderRadius: '6px',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              {activeWeaponCfg.icon} Silah
            </button>
          )}
        </div>
      )}

      {/* 2B Taktiksel Mini Harita / Radar */}
      {isRunning && <Minimap canvasRef={minimapCanvasRef} isMobile={isMobile} />}

      {/* Hızlı Mesaj Seçici (T veya 💬) */}
      {isRunning && isChatOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: isMobile ? '170px' : '222px',
            left: isMobile ? '14px' : '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            padding: '8px',
            borderRadius: '10px',
            backgroundColor: 'rgba(14, 17, 26, 0.92)',
            border: '1px solid rgba(0, 255, 136, 0.4)',
            zIndex: 35
          }}
        >
          {['Güzel Atış! 🔥', 'Yardım Lazım! 🆘', 'Ortaya Gel! 🎯', 'İyi Oyun! 🤝'].map((msg, idx) => (
            <button
              key={msg}
              onClick={() => onSendQuickChat?.(msg)}
              style={{
                padding: '5px 10px',
                borderRadius: '6px',
                border: '1px solid rgba(255,255,255,0.18)',
                backgroundColor: 'rgba(255,255,255,0.08)',
                color: '#fff',
                fontSize: '12px',
                fontWeight: 'bold',
                textAlign: 'left',
                cursor: 'pointer'
              }}
            >
              [{idx + 1}] {msg}
            </button>
          ))}
        </div>
      )}

      {/* Gelen Hızlı Mesaj Balonları (4sn sonra kaybolur) */}
      {isRunning && chatFeed.length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: isMobile ? '170px' : '222px',
            left: isMobile ? '14px' : '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
            pointerEvents: 'none',
            zIndex: 25
          }}
        >
          {chatFeed.map((item) => {
            const senderTheme = item.senderTeam === 'blue' ? blueTheme : redTheme
            return (
              <div
                key={item.id}
                style={{
                  padding: '4px 10px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(10, 14, 22, 0.78)',
                  border: `1px solid ${senderTheme.css}66`,
                  fontSize: '12px',
                  fontFamily: 'sans-serif',
                  color: '#fff',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.4)'
                }}
              >
                <span style={{ fontWeight: 'bold', color: senderTheme.text }}>
                  {senderTheme.emoji} {item.senderName}:
                </span>{' '}
                {item.text}
              </div>
            )
          })}
        </div>
      )}

      {/* Dinamik Crosshair (Ateş edince açılır; Keskin Nişancı dürbünü açıkken gizlenir) */}
      {isRunning && !isSniperScoped && (
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: '36px',
            height: '36px',
            pointerEvents: 'none',
            zIndex: 20
          }}
        >
          <div style={{ ...armBase, left: '17px', top: '17px', width: '2px', height: '2px' }} />
          <div style={{ ...armBase, left: '17px', top: `${18 - gap - armLen}px`, width: '2px', height: `${armLen}px` }} />
          <div style={{ ...armBase, left: '17px', top: `${18 + gap}px`, width: '2px', height: `${armLen}px` }} />
          <div style={{ ...armBase, top: '17px', left: `${18 - gap - armLen}px`, width: `${armLen}px`, height: '2px' }} />
          <div style={{ ...armBase, top: '17px', left: `${18 + gap}px`, width: `${armLen}px`, height: '2px' }} />
        </div>
      )}

      {/* Keskin Nişancı Tam Ekran Dürbün (Scope) Arayüzü */}
      {isSniperScoped && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: 'radial-gradient(circle, rgba(0,0,0,0) 31%, rgba(0,0,0,0.92) 34%, #000 55%)',
            zIndex: 19
          }}
        >
          <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: '1.5px', backgroundColor: 'rgba(0,0,0,0.85)', transform: 'translateY(-50%)' }} />
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: '1.5px', backgroundColor: 'rgba(0,0,0,0.85)', transform: 'translateX(-50%)' }} />
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              width: '5px',
              height: '5px',
              borderRadius: '50%',
              backgroundColor: '#ff2a2a',
              boxShadow: '0 0 6px #ff2a2a',
              transform: 'translate(-50%, -50%)'
            }}
          />
        </div>
      )}

      {/* Sağ Tık Nişan Alma (ADS) Kenar Odak Vinyeti (Taramalı / Pompalı) */}
      {isRunning && isAiming && !isSniperScoped && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: 'radial-gradient(circle, rgba(0,0,0,0) 54%, rgba(0,0,0,0.48) 100%)',
            zIndex: 18
          }}
        />
      )}

      {/* Hasar Yönü Göstergesi (Vurulduğun yönü nişangah etrafında kırmızı yayla gösterir) */}
      {isRunning && damageIndicators.map((ind) => (
        <div
          key={ind.id}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: '190px',
            height: '190px',
            pointerEvents: 'none',
            zIndex: 22,
            animation: 'damageArcFade 0.85s ease-out forwards'
          }}
        >
          <svg
            viewBox="0 0 190 190"
            width="190"
            height="190"
            style={{
              display: 'block',
              transform: `rotate(${ind.angle}deg)`,
              filter: 'drop-shadow(0 0 6px rgba(255, 30, 30, 0.9))'
            }}
          >
            <path
              d="M 55.6 20.8 A 84 84 0 0 1 134.4 20.8"
              fill="none"
              stroke="#ff2a2a"
              strokeWidth="7"
              strokeLinecap="round"
            />
          </svg>
        </div>
      ))}

      {/* Uçan Hasar Sayıları (-25 / -50 / -100!) */}
      {isRunning && damageNumbers.map((d) => (
        <div
          key={d.id}
          style={{
            position: 'absolute',
            top: 'calc(50% - 26px)',
            left: `calc(50% + ${d.offsetX}px)`,
            fontFamily: 'monospace',
            fontSize: d.isHead || d.isKill ? '18px' : '15px',
            fontWeight: 'bold',
            color: d.isKill ? '#ff4d4d' : d.isHead ? '#ffd43b' : '#ffffff',
            textShadow: '0 2px 6px rgba(0,0,0,0.9)',
            pointerEvents: 'none',
            zIndex: 26,
            animation: 'floatDamage 0.75s ease-out forwards'
          }}
        >
          -{d.amount}{d.isHead ? '!' : ''}
        </div>
      ))}

      {/* Hitmarker (Vuruş: Beyaz 120ms | Öldürme: Kırmızı 220ms ×) */}
      {isRunning && hitmarker && (
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: '28px',
            height: '28px',
            pointerEvents: 'none',
            zIndex: 21
          }}
        >
          {[
            { top: '3px', left: '3px', rot: '45deg' },
            { top: '3px', right: '3px', rot: '-45deg' },
            { bottom: '3px', left: '3px', rot: '-45deg' },
            { bottom: '3px', right: '3px', rot: '45deg' }
          ].map((tick, idx) => (
            <div
              key={idx}
              style={{
                position: 'absolute',
                top: tick.top,
                bottom: tick.bottom,
                left: tick.left,
                right: tick.right,
                width: '2px',
                borderRadius: '1px',
                height: hitmarker === 'hit' ? '7px' : '9px',
                backgroundColor: hitmarker === 'kill' ? '#ff3b3b' : hitmarker === 'headshot' ? '#ffd43b' : '#ffffff',
                boxShadow: hitmarker === 'kill'
                  ? '0 0 6px rgba(255, 59, 59, 0.9)'
                  : hitmarker === 'headshot'
                    ? '0 0 7px rgba(255, 212, 59, 0.95)'
                    : '0 0 3px #000',
                transform: `rotate(${tick.rot})`
              }}
            />
          ))}
        </div>
      )}

      {/* Boş Şarjör Görsel Uyarısı (Ses kapalıyken bile mermi bittiği anında anlaşılır) */}
      {isRunning && emptyAmmoAlert && !ammoInfo.isReloading && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(50% + 28px)',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '5px 12px',
            borderRadius: '8px',
            backgroundColor: 'rgba(120, 12, 12, 0.88)',
            border: '1.5px solid #ff5252',
            color: '#fff',
            fontFamily: 'monospace',
            fontSize: '12px',
            fontWeight: 'bold',
            whiteSpace: 'nowrap',
            boxShadow: '0 0 14px rgba(255, 59, 59, 0.55)',
            pointerEvents: 'none',
            zIndex: 23
          }}
        >
          {emptyAmmoAlert === 'reload'
            ? (isMobile ? '⚠️ MERMİ BİTTİ! Cephaneye Dokun' : '⚠️ MERMİ BİTTİ! [R] Şarjör Değiştir')
            : '🚫 CEPHANE TÜKENDİ! Cephane Kutusu Bul'}
        </div>
      )}

      {/* Şarjör Dolum İlerleme Çubuğu (1.2sn) */}
      {isRunning && ammoInfo.isReloading && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(50% + 28px)',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '96px',
            pointerEvents: 'none',
            zIndex: 22
          }}
        >
          <div style={{ fontSize: '10px', color: '#ffd43b', fontFamily: 'monospace', fontWeight: 'bold', textAlign: 'center', marginBottom: '3px', textShadow: '0 1px 2px #000' }}>
            DOLDURULUYOR...
          </div>
          <div style={{ width: '100%', height: '6px', backgroundColor: 'rgba(0,0,0,0.65)', border: '1px solid rgba(255,255,255,0.35)', borderRadius: '4px', overflow: 'hidden' }}>
            <div
              key={reloadSeq}
              style={{
                height: '100%',
                backgroundColor: '#00ff88',
                animation: `reloadFill ${(ammoInfo.reloadTime || 1200) / 1000}s linear forwards`
              }}
            />
          </div>
        </div>
      )}

      {/* Maç Başlangıcı 3.. 2.. 1.. BAŞLA! Geri Sayımı */}
      {isRunning && matchCountdown !== null && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            zIndex: 32
          }}
        >
          <div
            style={{
              fontSize: matchCountdown === 'BAŞLA!' ? '64px' : '82px',
              fontWeight: 'bold',
              fontFamily: 'monospace',
              color: matchCountdown === 'BAŞLA!' ? '#00ff88' : '#ffd43b',
              textShadow: '0 4px 18px rgba(0, 0, 0, 0.85)'
            }}
          >
            {matchCountdown}
          </div>
          {matchCountdown !== 'BAŞLA!' && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation()
                onToggleWeaponMenu?.()
              }}
              style={{
                marginTop: '8px',
                padding: '8px 16px',
                borderRadius: '10px',
                border: '1.5px solid rgba(0, 255, 136, 0.7)',
                backgroundColor: 'rgba(14, 17, 26, 0.78)',
                fontSize: '15px',
                fontFamily: 'monospace',
                fontWeight: 'bold',
                color: '#69f0ae',
                textShadow: '0 2px 6px #000',
                cursor: 'pointer',
                pointerEvents: 'auto'
              }}
            >
              {isMobile ? '🔫 Silah Seç' : 'HAZIRLAN! • [B] Silah Seç'}
            </button>
          )}
        </div>
      )}

      {/* B Tuşu / Mobil Silah Seçim Menüsü (Buy Menu) */}
      {isRunning && isWeaponMenuOpen && (
        <div
          className="scrollable-modal"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 36,
            width: '92%',
            maxWidth: '460px',
            maxHeight: '88dvh',
            overflowY: 'auto',
            padding: '14px 16px',
            borderRadius: '14px',
            backgroundColor: 'rgba(14, 17, 26, 0.94)',
            border: '1.5px solid rgba(0, 255, 136, 0.4)',
            backdropFilter: 'blur(10px)',
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.75)',
            color: '#fff',
            fontFamily: 'sans-serif'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#00ff88' }}>
              🔫 SİLAH SEÇİMİ
            </div>
            <button
              onClick={onToggleWeaponMenu}
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid rgba(255,255,255,0.25)',
                backgroundColor: 'rgba(255,255,255,0.08)',
                color: '#fff',
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              [B] Kapat
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {WEAPON_LIST.map((w, idx) => {
              const active = w.id === currentWeapon
              return (
                <button
                  key={w.id}
                  onClick={() => onSelectWeapon?.(w.id)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: active ? '1.5px solid #00ff88' : '1px solid rgba(255,255,255,0.2)',
                    backgroundColor: active ? 'rgba(0, 230, 118, 0.2)' : 'rgba(255,255,255,0.06)',
                    color: '#fff',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <div>
                    <div style={{ fontSize: '15px', fontWeight: 'bold', color: active ? '#69f0ae' : '#fff' }}>
                      [{idx + 1}] {w.icon} {w.name} {active ? '✓' : ''}
                    </div>
                    <div style={{ fontSize: '12px', opacity: 0.75, marginTop: '2px' }}>
                      {w.desc}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '11px', opacity: 0.85, whiteSpace: 'nowrap' }}>
                    <div>Hasar: {w.pellets > 1 ? `${w.bodyDamage}×${w.pellets}` : `${w.bodyDamage} / ${w.headDamage}`}</div>
                    <div>Şarjör: {w.maxAmmo} / {w.startReserve}</div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Zıplama Butonu (Mobil) */}
      {isRunning && isMobile && (
        <button
          onPointerDown={(e) => {
            e.stopPropagation()
            onJump()
          }}
          style={{
            ...mobileButtonStyle,
            bottom: '98px',
            right: '24px',
            width: '50px',
            height: '50px',
            fontSize: '16px'
          }}
        >
          ▲
        </button>
      )}

      {/* Eğilme Butonu (Mobil) */}
      {isRunning && isMobile && (
        <button
          onPointerDown={(e) => {
            e.stopPropagation()
            onToggleCrouch()
          }}
          style={{
            ...mobileButtonStyle,
            bottom: '20px',
            right: '98px',
            width: '50px',
            height: '50px',
            fontSize: '16px'
          }}
        >
          ▼
        </button>
      )}

      {/* El Bombası Butonu (Mobil) */}
      {isRunning && isMobile && (
        <button
          onPointerDown={(e) => {
            e.stopPropagation()
            onThrowGrenade?.()
          }}
          style={{
            ...mobileButtonStyle,
            bottom: '148px',
            right: '98px',
            width: '46px',
            height: '46px',
            fontSize: '15px',
            opacity: (playerStats.grenades ?? 0) > 0 ? 1 : 0.4
          }}
        >
          💣{playerStats.grenades ?? 0}
        </button>
      )}

      {/* Nişan Alma / ADS Butonu (Mobil) */}
      {isRunning && isMobile && (
        <button
          onPointerDown={(e) => {
            e.stopPropagation()
            onToggleAim?.()
          }}
          style={{
            ...mobileButtonStyle,
            bottom: '92px',
            right: '98px',
            width: '48px',
            height: '48px',
            fontSize: '18px',
            backgroundColor: isAiming ? 'rgba(0, 255, 136, 0.35)' : mobileButtonStyle.backgroundColor,
            borderColor: isAiming ? '#00ff88' : 'rgba(255, 255, 255, 0.4)'
          }}
        >
          🎯
        </button>
      )}

      {/* Ateş Etme Butonu (Mobil) */}
      {isRunning && isMobile && (
        <button
          onPointerDown={(e) => {
            e.stopPropagation()
            e.currentTarget.setPointerCapture(e.pointerId)
            onStartFiring()
          }}
          onPointerUp={(e) => {
            e.stopPropagation()
            onStopFiring()
          }}
          onPointerCancel={onStopFiring}
          style={{
            ...mobileButtonStyle,
            bottom: '22px',
            right: '26px',
            width: '64px',
            height: '64px',
            fontSize: '20px'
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
            onReload()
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
          {ammoInfo.isReloading ? 'DOLDURULUYOR...' : `${activeWeaponCfg.icon} ${ammoInfo.ammo} / ${ammoInfo.max}`}
          <span style={{ marginLeft: '10px', fontSize: '15px', color: (playerStats.grenades ?? 0) > 0 ? '#ffd43b' : '#777' }}>
            💣 {playerStats.grenades ?? 0}{!isMobile ? ' [G]' : ''}
          </span>
        </div>
      )}

      {/* Sağ Alt: Aktif Silah ve [B] Silah Menüsü Kısayolu (Sadece silah seçimi açıkken) */}
      {isRunning && !isMobile && canSwitchWeapon && (
        <button
          onPointerDown={(e) => {
            e.stopPropagation()
            onToggleWeaponMenu?.()
          }}
          style={{
            position: 'absolute',
            bottom: '20px',
            right: '20px',
            padding: '7px 12px',
            borderRadius: '8px',
            border: '1px solid rgba(255,255,255,0.26)',
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            color: '#fff',
            fontFamily: 'monospace',
            fontSize: '12px',
            fontWeight: 'bold',
            cursor: 'pointer',
            zIndex: 20
          }}
        >
          {activeWeaponCfg.icon} {activeWeaponCfg.name} <span style={{ color: '#00ff88', marginLeft: '4px' }}>[B]</span>
        </button>
      )}

      {/* Canlı Kill Feed (Öldürme Akışı - 4sn sonra otomatik kaybolur) */}
      {isRunning && killFeed.length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: '76px',
            right: '25px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '6px',
            pointerEvents: 'none',
            zIndex: 25
          }}
        >
          {killFeed.map((item) => {
            const killerTheme = item.killerTeam === 'blue' ? blueTheme : redTheme
            const victimTheme = item.victimTeam === 'blue' ? blueTheme : redTheme
            return (
              <div
                key={item.id}
                style={{
                  padding: '5px 10px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(0, 0, 0, 0.65)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  fontFamily: 'sans-serif',
                  fontSize: '13px',
                  fontWeight: 'bold',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.4)'
                }}
              >
                <span style={{ color: killerTheme.text }}>
                  {killerTheme.emoji} {item.killerName}
                </span>
                <span style={{ opacity: 0.9 }}>{item.isHead ? '🎯' : '🔫'}</span>
                <span style={{ color: victimTheme.text }}>
                  {victimTheme.emoji} {item.victimName}
                </span>
              </div>
            )
          })}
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

      {/* Düşük Can (<= 25 HP) Sürekli Kırmızı Nabız Uyarısı */}
      {isRunning && playerStats.hp > 0 && playerStats.hp <= 25 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            boxShadow: 'inset 0 0 80px rgba(220, 20, 20, 0.72)',
            animation: 'lowHpPulse 1.1s ease-in-out infinite',
            zIndex: 24
          }}
        />
      )}

      {/* Seri Öldürme (Kill Streak) Duyuru Bandı */}
      {isRunning && streakBanner && (
        <div
          key={streakBanner.id}
          style={{
            position: 'absolute',
            top: '92px',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '7px 18px',
            borderRadius: '999px',
            backgroundColor: 'rgba(18, 12, 6, 0.88)',
            border: '1.5px solid #ffd43b',
            color: '#ffd43b',
            fontFamily: 'monospace',
            fontSize: '15px',
            fontWeight: 'bold',
            letterSpacing: '0.8px',
            whiteSpace: 'nowrap',
            boxShadow: '0 0 18px rgba(255, 212, 59, 0.5)',
            pointerEvents: 'none',
            zIndex: 28
          }}
        >
          {streakBanner.text}
        </div>
      )}

      {/* Üst Orta: Oda, Takım ve Takım Skoru (Kırmızı | Mavi) */}
      {isRunning && (
        <div
          style={{
            position: 'absolute',
            top: '14px',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '6px 18px',
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            border: '1px solid rgba(255, 255, 255, 0.25)',
            borderRadius: '10px',
            color: '#fff',
            fontFamily: 'monospace',
            fontWeight: 'bold',
            pointerEvents: 'none',
            zIndex: 20
          }}
        >
          <div style={{ fontSize: '10px', opacity: 0.8, textAlign: 'center', marginBottom: '2px' }}>
            🎯 Hedef: {roomInfo.targetScore} • ⏱️ {formatDuration(matchSeconds)}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              alignItems: 'center',
              columnGap: '12px',
              rowGap: '2px',
              textAlign: 'center',
              fontSize: '15px'
            }}
          >
            <span>{redTheme.emoji}</span>
            <span style={{ opacity: 0.4 }}>|</span>
            <span>{blueTheme.emoji}</span>
            <span style={{ fontSize: '18px', color: redTheme.text, minWidth: '28px' }}>{redScore}</span>
            <span style={{ opacity: 0.4 }}>|</span>
            <span style={{ fontSize: '18px', color: blueTheme.text, minWidth: '28px' }}>{blueScore}</span>
          </div>
        </div>
      )}

      {/* Kutu Toplama Bildirimi (+30 CAN / +30 MERMİ) */}
      {isRunning && pickupToast && (
        <div
          style={{
            position: 'absolute',
            bottom: '92px',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '6px 14px',
            backgroundColor: 'rgba(10, 14, 22, 0.82)',
            border: `1.5px solid ${pickupToast.kind === 'health' ? '#00e676' : pickupToast.kind === 'grenade' ? '#ff7043' : '#ffb300'}`,
            borderRadius: '999px',
            color: pickupToast.kind === 'health' ? '#69f0ae' : pickupToast.kind === 'grenade' ? '#ffab91' : '#ffd54f',
            fontFamily: 'monospace',
            fontSize: '14px',
            fontWeight: 'bold',
            letterSpacing: '0.5px',
            boxShadow: `0 0 14px ${pickupToast.kind === 'health' ? 'rgba(0, 230, 118, 0.35)' : pickupToast.kind === 'grenade' ? 'rgba(255, 112, 67, 0.45)' : 'rgba(255, 179, 0, 0.35)'}`,
            pointerEvents: 'none',
            zIndex: 24
          }}
        >
          {pickupToast.kind === 'health' ? '💚' : pickupToast.kind === 'grenade' ? '💣' : '📦'} {pickupToast.text}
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

      {/* Ölüm ve 3 Saniye Respawn Geri Sayım Ekranı (+ Yeni Silah Seçimi) */}
      {respawnTimer > 0 && (
        <div
          className="scrollable-modal"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(120, 0, 0, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            color: '#fff',
            fontFamily: 'monospace',
            zIndex: 40
          }}
        >
          <div style={{ fontSize: '38px', fontWeight: 'bold', marginBottom: '6px' }}>💀 ÖLDÜN!</div>
          {killedBy && (() => {
            const killerTheme = killedBy.team === 'blue' ? blueTheme : redTheme
            return (
              <div
                style={{
                  marginBottom: '8px',
                  padding: '5px 14px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(0, 0, 0, 0.55)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  fontSize: '14px',
                  fontFamily: 'sans-serif',
                  fontWeight: 'bold'
                }}
              >
                Seni vuran:{' '}
                <span style={{ color: killerTheme.text }}>
                  {killerTheme.emoji} {killedBy.isSelf ? 'Kendin (💣)' : killedBy.name}
                </span>
                {killedBy.isHead && (
                  <span style={{ color: '#ffd43b', marginLeft: '6px' }}>🎯 Kafadan!</span>
                )}
              </div>
            )
          })()}
          <div style={{ fontSize: '20px', marginBottom: '16px' }}>Yeniden doğuluyor: {respawnTimer}...</div>

          <div
            style={{
              backgroundColor: 'rgba(14, 17, 26, 0.88)',
              border: '1px solid rgba(255,255,255,0.22)',
              borderRadius: '12px',
              padding: '12px 14px',
              width: '100%',
              maxWidth: '420px'
            }}
          >
            <div style={{ fontSize: '12px', opacity: 0.85, textAlign: 'center', marginBottom: '8px', fontWeight: 'bold' }}>
              🔫 SONRAKİ SİLAHINI SEÇ (1 / 2 / 3)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
              {WEAPON_LIST.map((w, idx) => {
                const active = w.id === currentWeapon
                return (
                  <button
                    key={w.id}
                    onClick={() => onSelectWeapon?.(w.id)}
                    style={{
                      padding: '8px 6px',
                      borderRadius: '8px',
                      border: active ? '1.5px solid #00ff88' : '1px solid rgba(255,255,255,0.22)',
                      backgroundColor: active ? 'rgba(0, 230, 118, 0.24)' : 'rgba(255,255,255,0.08)',
                      color: active ? '#69f0ae' : '#fff',
                      fontFamily: 'sans-serif',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    <div>[{idx + 1}] {w.icon}</div>
                    <div style={{ marginTop: '2px' }}>{w.name}</div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Maç Sonu (Zafer / Yenilgi) Ekranı */}
      {matchResult && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(8, 10, 18, 0.84)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 45
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '420px',
              maxHeight: '92vh',
              overflowY: 'auto',
              touchAction: 'pan-y',
              padding: '20px',
              borderRadius: '14px',
              backgroundColor: 'rgba(18, 22, 34, 0.96)',
              border: `2px solid ${didWin ? '#00e676' : '#ff5252'}`,
              color: '#fff',
              fontFamily: 'sans-serif',
              boxShadow: '0 14px 40px rgba(0,0,0,0.75)'
            }}
          >
            <div
              style={{
                fontSize: '30px',
                fontWeight: 'bold',
                textAlign: 'center',
                color: didWin ? '#00ff88' : '#ff6b6b',
                marginBottom: '4px'
              }}
            >
              {didWin ? '🏆 KAZANDINIZ!' : '💀 KAYBETTİNİZ!'}
            </div>

            <div style={{ fontSize: '14px', textAlign: 'center', opacity: 0.85, marginBottom: '14px' }}>
              {matchResult.winner === 'red'
                ? `${redTheme.emoji} ${redTheme.label.toUpperCase()} TAKIM KAZANDI!`
                : `${blueTheme.emoji} ${blueTheme.label.toUpperCase()} TAKIM KAZANDI!`} • 🎯 Hedef: {matchResult.targetScore} • ⏱️ {formatDuration(matchResult.durationSeconds ?? matchSeconds)}
            </div>

            {/* Final Takım Skoru */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr auto 1fr',
                alignItems: 'center',
                textAlign: 'center',
                padding: '10px 14px',
                borderRadius: '10px',
                backgroundColor: 'rgba(0,0,0,0.35)',
                border: '1px solid rgba(255,255,255,0.15)',
                fontFamily: 'monospace',
                marginBottom: '14px'
              }}
            >
              <div>
                <div style={{ fontSize: '12px', color: redTheme.text }}>{redTheme.emoji} {redTheme.label.toUpperCase()}</div>
                <div style={{ fontSize: '26px', fontWeight: 'bold', color: redTheme.text }}>{matchResult.scores?.red ?? 0}</div>
              </div>
              <div style={{ fontSize: '20px', opacity: 0.4 }}>|</div>
              <div>
                <div style={{ fontSize: '12px', color: blueTheme.text }}>{blueTheme.emoji} {blueTheme.label.toUpperCase()}</div>
                <div style={{ fontSize: '26px', fontWeight: 'bold', color: blueTheme.text }}>{matchResult.scores?.blue ?? 0}</div>
              </div>
            </div>

            {/* Oyuncu İstatistik Özeti */}
            <div style={{ marginBottom: '14px' }}>
              <div style={{ fontSize: '12px', opacity: 0.7, marginBottom: '6px' }}>MAÇ İSTATİSTİKLERİ</div>
              {matchPlayers.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 10px',
                    marginBottom: '4px',
                    border: mvpIds.has(p.id) ? '1px solid rgba(255, 212, 59, 0.6)' : '1px solid transparent',
                    borderRadius: '6px',
                    backgroundColor: p.id === roomInfo.myId ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)',
                    fontSize: '13px'
                  }}
                >
                  <span>
                    {p.team === 'blue' ? `${blueTheme.emoji} ` : `${redTheme.emoji} `}
                    {p.name}
                    {p.id === roomInfo.myId ? ' (Sen)' : ''}
                  </span>
                  {mvpIds.has(p.id) && (
                    <span
                      style={{
                        marginLeft: '6px',
                        padding: '1px 6px',
                        borderRadius: '999px',
                        backgroundColor: 'rgba(255, 212, 59, 0.2)',
                        border: '1px solid #ffd43b',
                        color: '#ffd43b',
                        fontSize: '11px',
                        fontWeight: 'bold'
                      }}
                    >
                      🏆 MVP
                    </span>
                  )}
                  <span style={{ fontFamily: 'monospace', opacity: 0.9 }}>
                    {p.kills ?? 0} Öldürme / {p.deaths ?? 0} Ölüm
                  </span>
                </div>
              ))}
            </div>

            {/* Aksiyon Butonları */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                onClick={onReturnToLobby}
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
                🏠 Lobiye Dön
              </button>

              {isHost ? (
                <button
                  onClick={onPlayAgain}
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
                  🔄 Tekrar Oyna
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
                    fontSize: '12px',
                    opacity: 0.85
                  }}
                >
                  ⏳ Kurucunun yeni maçı başlatması bekleniyor...
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

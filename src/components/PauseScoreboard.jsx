import { WEAPON_LIST } from '../game/combat/WeaponConfigs'
import { getTeamTheme } from '../game/constants/TeamThemes'

function TeamStatsTable({ title, players, myId, hostId, theme }) {
  const sortedPlayers = [...players].sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0))

  return (
    <div
      style={{
        padding: '10px',
        borderRadius: '10px',
        backgroundColor: theme.bg,
        border: `1px solid ${theme.border}`,
        minHeight: '72px'
      }}
    >
      <div style={{ fontSize: '13px', fontWeight: 'bold', color: theme.titleColor, marginBottom: '8px', textAlign: 'center' }}>
        {title} ({sortedPlayers.length})
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '11px',
          opacity: 0.65,
          padding: '0 6px 4px',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
          marginBottom: '6px'
        }}
      >
        <span>Oyuncu</span>
        <span>Öldürme / Ölüm</span>
      </div>

      {sortedPlayers.length === 0 ? (
        <div style={{ fontSize: '12px', opacity: 0.5, textAlign: 'center', padding: '12px 0' }}>
          Oyuncu yok
        </div>
      ) : (
        sortedPlayers.map((p) => (
          <div
            key={p.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 7px',
              marginBottom: '4px',
              borderRadius: '5px',
              backgroundColor: p.id === myId ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.28)',
              fontSize: '13px',
              fontWeight: p.id === myId ? 'bold' : 'normal'
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {p.id === hostId ? '👑 ' : ''}
              {p.name}
              {p.id === myId ? ' (Sen)' : ''}
            </span>
            <span style={{ fontFamily: 'monospace', fontSize: '12px', whiteSpace: 'nowrap', opacity: 0.9 }}>
              {p.kills ?? 0} / {p.deaths ?? 0}
            </span>
          </div>
        ))
      )}
    </div>
  )
}

export function PauseScoreboard({
  roomInfo,
  copiedId,
  onCopyRoomId,
  volume = 50,
  isMuted = false,
  isFullscreen = false,
  showFullscreenToggle = true,
  currentWeapon = 'rifle',
  canSwitchWeapon = false,
  onSelectWeapon,
  onVolumeChange,
  onToggleMute,
  onToggleFullscreen,
  onOpenHowToPlay,
  onResumeMatch,
  onLeaveRoom,
  isTabPreview = false
}) {
  const roomPlayersList = Object.values(roomInfo.players || {})
  const redPlayers = roomPlayersList.filter((p) => p.team === 'red')
  const bluePlayers = roomPlayersList.filter((p) => p.team === 'blue')
  const redScore = roomInfo.scores?.red ?? 0
  const blueScore = roomInfo.scores?.blue ?? 0
  const redTheme = getTeamTheme('red', roomInfo.teamColors)
  const blueTheme = getTeamTheme('blue', roomInfo.teamColors)

  return (
    <div
      className="scrollable-modal"
      style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: isTabPreview ? 34 : 35,
        width: '92%',
        maxWidth: '540px',
        maxHeight: '88dvh',
        overflowY: 'auto',
        pointerEvents: isTabPreview ? 'none' : 'auto',
        padding: '14px 16px',
        backgroundColor: isTabPreview ? 'rgba(16, 18, 26, 0.72)' : 'rgba(16, 18, 26, 0.94)',
        border: '1px solid rgba(255, 255, 255, 0.2)',
        borderRadius: '14px',
        backdropFilter: 'blur(10px)',
        color: '#fff',
        fontFamily: 'sans-serif',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.7)'
      }}
    >
      {/* Üst Başlık, Oda Bilgisi ve Kopyalanabilir Oda ID */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: '17px', fontWeight: 'bold' }}>
            📊{roomInfo.roomName.toUpperCase()} ODASI SKOR TABLOSU
          </div>
          <div style={{ fontSize: '14px', opacity: 0.8, marginTop: '2px' }}>
            🎯 Hedef: {roomInfo.targetScore}
          </div>
        </div>
        {isTabPreview ? (
          <div
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid rgba(255,255,255,0.2)',
              backgroundColor: 'rgba(255,255,255,0.08)',
              color: '#00ff88',
              fontFamily: 'monospace',
              fontSize: '13px',
              fontWeight: 'bold'
            }}
          >
            ODA ID: {roomInfo.roomId}
          </div>
        ) : (
          <button
            onClick={onCopyRoomId}
            title="Oda ID'sini Kopyala"
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid rgba(255,255,255,0.28)',
              backgroundColor: 'rgba(255,255,255,0.1)',
              color: '#00ff88',
              fontFamily: 'monospace',
              fontSize: '13px',
              fontWeight: 'bold',
              cursor: 'pointer'
            }}
          >
            ODA ID: {roomInfo.roomId} {copiedId ? '✓' : '📋'}
          </button>
        )}
      </div>

      {/* Total Takım Skoru */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          textAlign: 'center',
          padding: '10px 14px',
          borderRadius: '10px',
          backgroundColor: 'rgba(0,0,0,0.38)',
          border: '1px solid rgba(255,255,255,0.16)',
          fontFamily: 'monospace',
          marginBottom: '12px'
        }}
      >
        <div>
          <div style={{ fontSize: '11px', color: redTheme.text }}>{redTheme.emoji} {redTheme.label.toUpperCase()}</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: redTheme.text }}>{redScore}</div>
        </div>
        <div style={{ fontSize: '20px', opacity: 0.4 }}>|</div>
        <div>
          <div style={{ fontSize: '11px', color: blueTheme.text }}>{blueTheme.emoji} {blueTheme.label.toUpperCase()}</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: blueTheme.text }}>{blueScore}</div>
        </div>
      </div>

      {/* Takım İstatistik Tabloları (Maç sırasında takım değiştirilemez) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
        <TeamStatsTable
          title={`${redTheme.emoji} ${redTheme.label.toUpperCase()} TAKIM`}
          players={redPlayers}
          myId={roomInfo.myId}
          hostId={roomInfo.hostId}
          theme={{
            bg: `${redTheme.css}26`,
            border: `${redTheme.css}73`,
            titleColor: redTheme.text
          }}
        />

        <TeamStatsTable
          title={`${blueTheme.emoji} ${blueTheme.label.toUpperCase()} TAKIM`}
          players={bluePlayers}
          myId={roomInfo.myId}
          hostId={roomInfo.hostId}
          theme={{
            bg: `${blueTheme.css}2e`,
            border: `${blueTheme.css}80`,
            titleColor: blueTheme.text
          }}
        />
      </div>

      {/* Menü Ayarları: Ses Düzeyi + Tam Ekran (TAB önizlemesinde gizli kalır) */}
      {!isTabPreview && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            padding: '10px 12px',
            marginBottom: '12px',
            borderRadius: '10px',
            backgroundColor: 'rgba(255, 255, 255, 0.06)',
            border: '1px solid rgba(255, 255, 255, 0.14)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              onClick={onToggleMute}
              title={isMuted ? 'Sesi Aç' : 'Sesi Kapat'}
              style={{
                padding: '5px 9px',
                borderRadius: '6px',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                backgroundColor: isMuted ? 'rgba(255, 82, 82, 0.2)' : 'rgba(0, 0, 0, 0.35)',
                color: isMuted ? '#ff6b6b' : '#fff',
                fontSize: '15px',
                cursor: 'pointer'
              }}
            >
              {isMuted || volume === 0 ? '🔇' : '🔊'}
            </button>

            <span style={{ fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap', opacity: 0.9 }}>
              Ses Düzeyi
            </span>

            <input
              type="range"
              min={0}
              max={100}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange?.(Number(e.target.value))}
              style={{
                flex: 1,
                accentColor: '#00e676',
                cursor: 'pointer'
              }}
            />

            <span
              style={{
                minWidth: '38px',
                textAlign: 'right',
                fontFamily: 'monospace',
                fontSize: '13px',
                fontWeight: 'bold',
                color: isMuted || volume === 0 ? '#ff6b6b' : '#00ff88'
              }}
            >
              {isMuted ? 0 : volume}%
            </span>
          </div>

          {showFullscreenToggle && (
            <button
              onClick={onToggleFullscreen}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '7px',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                backgroundColor: isFullscreen ? 'rgba(0, 230, 118, 0.16)' : 'rgba(0, 0, 0, 0.35)',
                color: isFullscreen ? '#69f0ae' : '#fff',
                fontSize: '13px',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              {isFullscreen ? '⛶ Tam Ekrandan Çık' : '⛶ Tam Ekran'}
            </button>
          )}

          <button
            onClick={onOpenHowToPlay}
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: '7px',
              border: '1px solid rgba(0, 255, 136, 0.3)',
              backgroundColor: 'rgba(0, 230, 118, 0.12)',
              color: '#69f0ae',
              fontSize: '13px',
              fontWeight: 'bold',
              cursor: 'pointer'
            }}
          >
            📖 Nasıl Oynanır?
          </button>

          {canSwitchWeapon && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
              {WEAPON_LIST.map((w) => {
                const active = w.id === currentWeapon
                return (
                  <button
                    key={w.id}
                    onClick={() => onSelectWeapon?.(w.id)}
                    style={{
                      padding: '7px 6px',
                      borderRadius: '7px',
                      border: active ? '1.5px solid #00ff88' : '1px solid rgba(255,255,255,0.2)',
                      backgroundColor: active ? 'rgba(0, 230, 118, 0.2)' : 'rgba(0, 0, 0, 0.35)',
                      color: active ? '#69f0ae' : '#fff',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    {w.icon} {w.name}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Alt Aksiyon Butonları (TAB önizlemesinde gizle, sadece ipucu göster) */}
      {isTabPreview ? (
        <div style={{ textAlign: 'center', fontSize: '0px', opacity: 0.75, fontFamily: 'monospace' }}>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button
            onClick={onLeaveRoom}
            style={{
              padding: '10px 14px',
              borderRadius: '8px',
              border: '1px solid rgba(255,82,82,0.45)',
              backgroundColor: 'rgba(230, 57, 70, 0.22)',
              color: '#fff',
              fontSize: '14px',
              fontWeight: 'bold',
              cursor: 'pointer'
            }}
          >
            🚪 Oyundan Ayrıl
          </button>

          <button
            onClick={onResumeMatch}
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
            ▶️ Oyuna Dön
          </button>
        </div>
      )}
    </div>
  )
}

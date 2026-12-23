import { useState } from 'react'
import { WEAPON_LIST } from '../game/combat/WeaponConfigs'
import { TEAM_COLOR_CHOICES, TEAM_COLOR_PALETTE, getTeamTheme } from '../game/constants/TeamThemes'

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

const backButtonStyle = {
  padding: '10px 14px',
  borderRadius: '8px',
  border: '1px solid rgba(255,255,255,0.25)',
  backgroundColor: 'rgba(255,255,255,0.1)',
  color: '#fff',
  fontWeight: 'bold',
  cursor: 'pointer'
}

function TeamColumn({ title, players, isActiveTeam, switchDisabled = false, theme, myId, hostId, activeLabel, switchLabel, onSwitch, colorPicker }) {
  return (
    <div
      style={{
        padding: '10px',
        borderRadius: '10px',
        backgroundColor: theme.bg,
        border: isActiveTeam ? `2px solid ${theme.activeBorder}` : `1px solid ${theme.idleBorder}`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        minHeight: '130px'
      }}
    >
      <div>
        {colorPicker && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '5px', marginBottom: '8px', flexWrap: 'wrap' }}>
            {colorPicker}
          </div>
        )}
        <div style={{ fontSize: '13px', fontWeight: 'bold', color: theme.titleColor, marginBottom: '8px', textAlign: 'center' }}>
          {title} ({players.length})
        </div>
        {players.length === 0 ? (
          <div style={{ fontSize: '12px', opacity: 0.5, textAlign: 'center', padding: '10px 0' }}>
            Oyuncu yok
          </div>
        ) : (
          players.map((p) => (
            <div
              key={p.id}
              style={{
                padding: '5px 7px',
                marginBottom: '4px',
                borderRadius: '5px',
                backgroundColor: p.id === myId ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.28)',
                fontSize: '13px',
                fontWeight: p.id === myId ? 'bold' : 'normal',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {p.id === hostId ? '👑 ' : ''}
              {p.name}
              {p.id === myId ? ' (Sen)' : ''}
            </div>
          ))
        )}
      </div>

      <button
        onClick={onSwitch}
        disabled={isActiveTeam || switchDisabled}
        title={switchDisabled ? 'Takımında tek oyuncusun, takımını boş bırakamazsın' : undefined}
        style={{
          marginTop: '8px',
          width: '100%',
          padding: '7px',
          borderRadius: '6px',
          border: 'none',
          backgroundColor: (isActiveTeam || switchDisabled) ? theme.disabledBtn : theme.btnColor,
          color: '#fff',
          fontSize: '12px',
          fontWeight: 'bold',
          opacity: switchDisabled ? 0.5 : 1,
          cursor: isActiveTeam ? 'default' : switchDisabled ? 'not-allowed' : 'pointer'
        }}
      >
        {isActiveTeam ? activeLabel : switchLabel}
      </button>
    </div>
  )
}

const MAP_OPTIONS = [
  { id: 'classic', label: '🏟️ Klasik Arena' },
  { id: 'towers', label: '🗼 Kuleler' }
]

const TARGET_SCORE_OPTIONS = [
  { value: 5, label: '⚡ 5 (Test)' },
  { value: 50, label: '50' },
  { value: 100, label: '100' },
  { value: 150, label: '150' },
  { value: 200, label: '200' },
  { value: 250, label: '250' }
]

export function LobbyModal({
  lobbyStep,
  setLobbyStep,
  nickname,
  setNickname,
  roomNameInput,
  setRoomNameInput,
  targetScoreInput,
  setTargetScoreInput,
  mapInput = 'classic',
  setMapInput,
  onUpdateMap,
  onUpdateTeamColor,
  roomIdInput,
  setRoomIdInput,
  lobbyError,
  setLobbyError,
  copiedId,
  roomInfo,
  serverUrlInput = '',
  serverConnected = false,
  onApplyServerUrl,
  onOpenHowToPlay,
  chatFeed = [],
  onSendQuickChat,
  currentWeapon = 'rifle',
  onSelectWeapon,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onCopyRoomId,
  onSwitchTeam,
  onUpdateTargetScore,
  onStartGame
}) {
  const roomPlayersList = Object.values(roomInfo.players || {})
  const [showServerBox, setShowServerBox] = useState(false)
  const [showLobbyChat, setShowLobbyChat] = useState(false)
  const [draftServerUrl, setDraftServerUrl] = useState(serverUrlInput)
  const redPlayers = roomPlayersList.filter((p) => p.team === 'red')
  const bluePlayers = roomPlayersList.filter((p) => p.team === 'blue')
  const redTheme = getTeamTheme('red', roomInfo.teamColors)
  const blueTheme = getTeamTheme('blue', roomInfo.teamColors)
  const isHost = Boolean(roomInfo.myId && roomInfo.hostId === roomInfo.myId)

  const goMenu = () => {
    setLobbyError('')
    setLobbyStep('menu')
  }

  const goWithNickname = (step) => {
    if (!nickname.trim()) {
      setLobbyError('Lütfen devam etmek için bir Oyuncu Adı girin!')
      return
    }
    setLobbyError('')
    setLobbyStep(step)
  }

  return (
    <div
      className="scrollable-modal"
      style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 35,
        width: '92%',
        maxWidth: lobbyStep === 'lobby' ? '500px' : '350px',
        maxHeight: '88dvh',
        overflowY: 'auto',
        padding: '14px 16px',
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
            ⚔️ SAVAŞ ALANI ⚔️
          </div>

          <label style={{ display: 'block', fontSize: '12px', opacity: 0.75, marginBottom: '6px' }}>

          </label>

          <label style={{ display: 'block', fontSize: '12px', opacity: 0.75, marginBottom: '6px' }}>
            Oynamaya Başlamadan Önce:
          </label>
          <input
            type="text"
            value={nickname}
            maxLength={16}
            placeholder="Adınızı Giriniz"
            onChange={(e) => {
              setNickname(e.target.value)
              if (lobbyError) setLobbyError('')
            }}
            onKeyDown={(e) => e.stopPropagation()}
            style={{ ...inputStyle, marginBottom: '12px' }}
          />

          {lobbyError && (
            <div style={{ color: '#ff6b6b', fontSize: '13px', marginBottom: '10px', textAlign: 'center' }}>
              {lobbyError}
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={() => goWithNickname('create')}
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
              onClick={() => goWithNickname('join')}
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

          {/* Nasıl Oynanır Butonu */}
          <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <button
                onClick={onOpenHowToPlay}
                style={{
                  padding: '6px 14px',
                  borderRadius: '7px',
                  border: '1px solid rgba(0, 255, 136, 0.35)',
                  backgroundColor: 'rgba(0, 230, 118, 0.14)',
                  color: '#69f0ae',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                📖 Nasıl Oynanır?
              </button>
            </div>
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
            placeholder="Örn: MEYDAN SAVAŞI"
            onChange={(e) => setRoomNameInput(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') onCreateRoom()
            }}
            style={{ ...inputStyle, marginBottom: '12px' }}
          />

          <label style={{ display: 'block', fontSize: '12px', opacity: 0.75, marginBottom: '6px' }}>
            🎯 HEDEF ÖLDÜRME SAYISI
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '12px' }}>
            {TARGET_SCORE_OPTIONS.map((opt) => {
              const selected = targetScoreInput === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTargetScoreInput(opt.value)}
                  style={{
                    padding: '8px 6px',
                    borderRadius: '7px',
                    border: selected ? '2px solid #00e676' : '1px solid rgba(255,255,255,0.2)',
                    backgroundColor: selected ? 'rgba(0, 230, 118, 0.2)' : 'rgba(255,255,255,0.06)',
                    color: selected ? '#00ff88' : '#fff',
                    fontSize: '13px',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          <label style={{ display: 'block', fontSize: '12px', opacity: 0.75, marginBottom: '6px' }}>
            HARİTA SEÇİMİ
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
            {MAP_OPTIONS.map((m) => {
              const selected = mapInput === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMapInput?.(m.id)}
                  style={{
                    padding: '9px 6px',
                    borderRadius: '8px',
                    border: selected ? '1.5px solid #00ff88' : '1px solid rgba(255,255,255,0.2)',
                    backgroundColor: selected ? 'rgba(0, 230, 118, 0.2)' : 'rgba(255,255,255,0.06)',
                    color: selected ? '#00ff88' : '#fff',
                    fontSize: '13px',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  {m.label}
                </button>
              )
            })}
          </div>

          {lobbyError && (
            <div style={{ color: '#ff6b6b', fontSize: '13px', marginBottom: '10px', textAlign: 'center' }}>
              {lobbyError}
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={goMenu} style={backButtonStyle}>
              ⬅ Geri
            </button>
            <button
              onClick={onCreateRoom}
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
              if (e.key === 'Enter') onJoinRoom()
            }}
            style={{ ...inputStyle, fontFamily: 'monospace', letterSpacing: '2px', fontWeight: 'bold', marginBottom: '12px' }}
          />

          {lobbyError && (
            <div style={{ color: '#ff6b6b', fontSize: '13px', marginBottom: '10px', textAlign: 'center' }}>
              {lobbyError}
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={goMenu} style={backButtonStyle}>
              ⬅ Geri
            </button>
            <button
              onClick={onJoinRoom}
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
          {/* Oda Başlığı, Hedef Skor ve Paylaşılabilir Oda ID */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '16px', fontWeight: 'bold' }}>
                🏠 {roomInfo.roomName}
              </div>
              <div style={{ fontSize: '12px', color: '#ffd43b', fontWeight: 'bold', marginTop: '2px' }}>
                🎯 Hedef Skor: {roomInfo.targetScore}
              </div>
            </div>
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
                fontSize: '14px',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              ODA ID: {roomInfo.roomId} {copiedId ? '✓' : '📋'}
            </button>
          </div>

          {/* Sadece Oda Kurucusu (Admin) Lobiye Dönünce Hedef Skoru ve Haritayı Değiştirebilir */}
          {isHost && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', opacity: 0.75, marginRight: '2px' }}>🎯 Hedef Değiştir:</span>
                {TARGET_SCORE_OPTIONS.map((opt) => {
                  const active = roomInfo.targetScore === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateTargetScore(opt.value)}
                      style={{
                        padding: '4px 8px',
                        borderRadius: '6px',
                        border: active ? '1.5px solid #ffd43b' : '1px solid rgba(255,255,255,0.2)',
                        backgroundColor: active ? 'rgba(255, 212, 59, 0.22)' : 'rgba(255,255,255,0.06)',
                        color: active ? '#ffd43b' : '#ddd',
                        fontSize: '11px',
                        fontWeight: 'bold',
                        cursor: active ? 'default' : 'pointer'
                      }}
                    >
                      {opt.value === 5 ? '⚡5' : opt.value}
                    </button>
                  )
                })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', opacity: 0.75, marginRight: '2px' }}>🗺️ Harita:</span>
                {MAP_OPTIONS.map((m) => {
                  const active = (roomInfo.map || 'classic') === m.id
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onUpdateMap?.(m.id)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        border: active ? '1.5px solid #00ff88' : '1px solid rgba(255,255,255,0.2)',
                        backgroundColor: active ? 'rgba(0, 230, 118, 0.2)' : 'rgba(255,255,255,0.06)',
                        color: active ? '#69f0ae' : '#ddd',
                        fontSize: '11px',
                        fontWeight: 'bold',
                        cursor: active ? 'default' : 'pointer'
                      }}
                    >
                      {m.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* İki Sütunlu Takım Listesi: Sol = Kırmızı, Sağ = Mavi */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
            <TeamColumn
              title={`${redTheme.emoji} ${redTheme.label.toUpperCase()} TAKIM`}
              players={redPlayers}
              isActiveTeam={roomInfo.myTeam === 'red'}
              myId={roomInfo.myId}
              hostId={roomInfo.hostId}
              activeLabel={`✓ ${redTheme.label} Takımındasın`}
              switchLabel={`${redTheme.label} Takıma Geç`}
              onSwitch={() => onSwitchTeam('red')}
              colorPicker={isHost && TEAM_COLOR_CHOICES.red.map((cid) => {
                const c = TEAM_COLOR_PALETTE[cid]
                const selected = redTheme.id === cid
                const takenByOther = blueTheme.id === cid
                return (
                  <button
                    key={cid}
                    type="button"
                    disabled={takenByOther}
                    title={takenByOther ? `${c.label} (Diğer takımda)` : c.label}
                    onClick={() => onUpdateTeamColor?.('red', cid)}
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '50%',
                      border: selected ? '2px solid #fff' : '1px solid rgba(255,255,255,0.3)',
                      backgroundColor: c.css,
                      opacity: takenByOther ? 0.22 : 1,
                      cursor: takenByOther ? 'not-allowed' : 'pointer',
                      padding: 0,
                      transform: selected ? 'scale(1.15)' : 'scale(1)'
                    }}
                  />
                )
              })}
              theme={{
                bg: `${redTheme.css}26`,
                activeBorder: redTheme.text,
                idleBorder: `${redTheme.css}73`,
                titleColor: redTheme.text,
                btnColor: redTheme.css,
                disabledBtn: `${redTheme.css}66`
              }}
            />

            <TeamColumn
              title={`${blueTheme.emoji} ${blueTheme.label.toUpperCase()} TAKIM`}
              players={bluePlayers}
              isActiveTeam={roomInfo.myTeam === 'blue'}
              myId={roomInfo.myId}
              hostId={roomInfo.hostId}
              activeLabel={`✓ ${blueTheme.label} Takımındasın`}
              switchLabel={`${blueTheme.label} Takıma Geç`}
              onSwitch={() => onSwitchTeam('blue')}
              colorPicker={isHost && TEAM_COLOR_CHOICES.blue.map((cid) => {
                const c = TEAM_COLOR_PALETTE[cid]
                const selected = blueTheme.id === cid
                const takenByOther = redTheme.id === cid
                return (
                  <button
                    key={cid}
                    type="button"
                    disabled={takenByOther}
                    title={takenByOther ? `${c.label} (Diğer takımda)` : c.label}
                    onClick={() => onUpdateTeamColor?.('blue', cid)}
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '50%',
                      border: selected ? '2px solid #fff' : '1px solid rgba(255,255,255,0.3)',
                      backgroundColor: c.css,
                      opacity: takenByOther ? 0.22 : 1,
                      cursor: takenByOther ? 'not-allowed' : 'pointer',
                      padding: 0,
                      transform: selected ? 'scale(1.15)' : 'scale(1)'
                    }}
                  />
                )
              })}
              theme={{
                bg: `${blueTheme.css}2e`,
                activeBorder: blueTheme.text,
                idleBorder: `${blueTheme.css}80`,
                titleColor: blueTheme.text,
                btnColor: blueTheme.css,
                disabledBtn: `${blueTheme.css}66`
              }}
            />
          </div>

          {/* Silah Sınıfı Seçimi (Taramalı / Pompalı / Keskin Nişancı) */}
          <div style={{ marginBottom: '12px' }}>
            <div style={{ fontSize: '11px', opacity: 0.75, marginBottom: '6px', textAlign: 'center', fontWeight: 'bold' }}>
              SİLAH SEÇİMİ (Maç içi: B)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
              {WEAPON_LIST.map((w) => {
                const active = w.id === currentWeapon
                return (
                  <button
                    key={w.id}
                    onClick={() => onSelectWeapon?.(w.id)}
                    style={{
                      padding: '8px 6px',
                      borderRadius: '8px',
                      border: active ? '1.5px solid #00ff88' : '1px solid rgba(255,255,255,0.2)',
                      backgroundColor: active ? 'rgba(0, 230, 118, 0.2)' : 'rgba(255,255,255,0.06)',
                      color: active ? '#69f0ae' : '#fff',
                      cursor: 'pointer',
                      textAlign: 'center'
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 'bold' }}>{w.icon} {w.name}</div>
                    <div style={{ fontSize: '10px', opacity: 0.75, marginTop: '2px' }}>{w.desc}</div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Lobi Hızlı Mesaj (Quick Chat — Sohbet Et butonuyla açılıp kapanır) */}
          <div style={{ marginBottom: '12px' }}>
            {chatFeed.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  marginBottom: '6px',
                  padding: '7px 10px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(0, 0, 0, 0.35)',
                  border: '1px solid rgba(255, 255, 255, 0.14)'
                }}
              >
                {chatFeed.slice(-3).map((item) => {
                  const senderTheme = item.senderTeam === 'blue' ? blueTheme : redTheme
                  return (
                    <div key={item.id} style={{ fontSize: '12px', lineHeight: 1.35 }}>
                      <span style={{ fontWeight: 'bold', color: senderTheme.text }}>
                        {senderTheme.emoji} {item.senderName}:
                      </span>{' '}
                      <span>{item.text}</span>
                    </div>
                  )
                })}
              </div>
            )}

            <button
              onClick={() => setShowLobbyChat((v) => !v)}
              style={{
                width: '100%',
                padding: '7px 10px',
                borderRadius: '8px',
                border: showLobbyChat ? '1px solid #00ff88' : '1px solid rgba(255, 255, 255, 0.22)',
                backgroundColor: showLobbyChat ? 'rgba(0, 230, 118, 0.16)' : 'rgba(255, 255, 255, 0.07)',
                color: showLobbyChat ? '#69f0ae' : '#fff',
                fontSize: '12px',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              💬 {showLobbyChat ? 'Sohbeti Kapat' : 'Sohbet Et'}
            </button>

            {showLobbyChat && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '6px' }}>
                {['Haydi Başlayalım! 🚀', 'Hazırım! ✅', 'Bekleyin! ⏳', 'Takım Değişelim 🔄'].map((msg) => (
                  <button
                    key={msg}
                    onClick={() => {
                      onSendQuickChat?.(msg)
                      setShowLobbyChat(false)
                    }}
                    style={{
                      flex: '1 1 46%',
                      padding: '6px 8px',
                      borderRadius: '6px',
                      border: '1px solid rgba(255,255,255,0.2)',
                      backgroundColor: 'rgba(255,255,255,0.08)',
                      color: '#fff',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    {msg}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Alt Aksiyon Satırı: Odadan Ayrıl + Kurucuya Özel Başlat */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              onClick={onLeaveRoom}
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
              [← Ayrıl
            </button>

            {isHost ? (() => {
              const teamsUnbalanced = (redPlayers.length + bluePlayers.length) >= 2 && (redPlayers.length === 0 || bluePlayers.length === 0)
              return (
                <button
                  onClick={onStartGame}
                  disabled={teamsUnbalanced}
                  title={teamsUnbalanced ? 'Her iki takımda en az 1 oyuncu olmalıdır' : undefined}
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: teamsUnbalanced ? 'rgba(255, 255, 255, 0.14)' : '#00e676',
                    color: teamsUnbalanced ? 'rgba(255, 255, 255, 0.55)' : '#111',
                    fontSize: teamsUnbalanced ? '13px' : '15px',
                    fontWeight: 'bold',
                    cursor: teamsUnbalanced ? 'not-allowed' : 'pointer'
                  }}
                >
                  {teamsUnbalanced ? '⚠️ Her iki takımda oyuncu olmalı' : '🚀 Oyunu Başlat'}
                </button>
              )
            })() : (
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
  )
}

export function HowToPlayModal({ onClose }) {
  const sectionStyle = {
    padding: '10px 12px',
    borderRadius: '10px',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    marginBottom: '10px'
  }

  const titleStyle = {
    fontSize: '13px',
    fontWeight: 'bold',
    color: '#00ff88',
    marginBottom: '6px'
  }

  const listStyle = {
    margin: 0,
    paddingLeft: '16px',
    fontSize: '12px',
    lineHeight: '1.55',
    opacity: 0.92
  }

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: 'rgba(6, 9, 16, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px',
        zIndex: 60
      }}
    >
      <div
        className="scrollable-modal"
        style={{
          width: '100%',
          maxWidth: '500px',
          maxHeight: '88dvh',
          overflowY: 'auto',
          padding: '16px 18px',
          borderRadius: '14px',
          backgroundColor: 'rgba(16, 18, 26, 0.96)',
          border: '1.5px solid rgba(0, 255, 136, 0.35)',
          color: '#fff',
          fontFamily: 'sans-serif',
          boxShadow: '0 16px 40px rgba(0, 0, 0, 0.75)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div style={{ fontSize: '17px', fontWeight: 'bold' }}>📖 NASIL OYNANIR?</div>
          <button
            onClick={onClose}
            style={{
              padding: '5px 11px',
              borderRadius: '7px',
              border: '1px solid rgba(255,255,255,0.25)',
              backgroundColor: 'rgba(255,255,255,0.1)',
              color: '#fff',
              fontSize: '12px',
              fontWeight: 'bold',
              cursor: 'pointer'
            }}
          >
            ✕ Kapat
          </button>
        </div>

        <div style={sectionStyle}>
          <div style={titleStyle}>🏠 1. Başlangıç ve Oda Sistemi</div>
          <ul style={listStyle}>
            <li>Ana menüde önce <b>Oyuncu Adını</b> gir.</li>
            <li><b>Oda Kur:</b> Oda adını ve hedef skoru seç, oluşan <b>5 haneli Oda ID</b>&apos;yi kopyalayıp arkadaşlarına gönder.</li>
            <li><b>Odaya Katıl:</b> Arkadaşının paylaştığı Oda ID&apos;yi girerek doğrudan odaya bağlan.</li>
            <li>Bekleme odasında <b>Kırmızı / Mavi</b> takımını ve başlangıç silahını seçebilirsin; kurucu <b>Oyunu Başlat</b> dediğinde maç başlar.</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <div style={titleStyle}>🖥️ 2. Bilgisayar (PC) Kontrolleri</div>
          <ul style={listStyle}>
            <li><b>W A S D:</b> Hareket &nbsp;|&nbsp; <b>Space:</b> Zıpla &nbsp;|&nbsp; <b>C / Ctrl:</b> Çömel</li>
            <li><b>Sol Tık:</b> Ateş Et &nbsp;|&nbsp; <b>Sağ Tık:</b> Nişan Al / Dürbün</li>
            <li><b>R:</b> Şarjör Değiştir &nbsp;|&nbsp; <b>G:</b> El Bombası Fırlat &nbsp;|&nbsp; <b>B:</b> Silah Seç &nbsp;|&nbsp; <b>T:</b> Hızlı Sohbet (<b>1–4</b>)</li>
            <li><b>TAB (basılı tut):</b> Canlı Skor Tablosu &nbsp;|&nbsp; <b>ESC:</b> Menü&nbsp;|&nbsp; <b>F11:</b> Tam Ekran</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <div style={titleStyle}>📱 3. Mobil Kontroller</div>
          <ul style={listStyle}>
            <li><b>Sol Joystick:</b> Hareket &nbsp;|&nbsp; <b>Sağ Ekran Sürükle:</b> Etrafa Bak</li>
            <li><b>🔫:</b> Ateş Et &nbsp;|&nbsp; <b>🎯:</b> Nişan Al &nbsp;|&nbsp; <b>💣:</b> El Bombası &nbsp;|&nbsp; <b>▲ / ▼:</b> Zıpla / Çömel</li>
            <li>Sağ üstteki <b>Cephane Kutusuna</b> dokunarak şarjör değiştirebilir, sol üstteki <b>💬</b> butonuyla hızlı sohbet edebilir ve <b>Silah</b> butonuyla uygun anlarda silah seçebilirsin.</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <div style={titleStyle}>⚔️ 4. Silahlar ve Arena Kuralları</div>
          <ul style={listStyle}>
            <li><b>🔫 Taramalı:</b> 30 şarjör / 90 yedek • Gövde 25 / Kafa 50 hasar.</li>
            <li><b>💥 Pompalı:</b> 6 şarjör / 24 yedek • 7 saçma (saçma başı Gövde 12 / Kafa 18).</li>
            <li><b>🎯 Keskin Nişancı:</b> 8 şarjör / 32 yedek • Tam dürbün, Gövde 50 / Kafa <b>100 (tek atış!)</b>.</li>
            <li><b>💣 El Bombası:</b> 2 bomba ile başlarsın; <b>1.8 sn</b> sonra patlar ve yakınındaki <b>herkese</b> (kendin ve takım arkadaşların dahil) hasar verir!</li>
            <li><b>Kutular:</b> Yeşil <b>+</b> kutular +30 Can, sarı/siyah kutular cephane, turuncu küreli kutular <b>+1 Bomba</b> (75 sn yenilenme) verir.</li>
            <li><b>Harita &amp; Renkler:</b> Kurucu lobide <b>Klasik Arena / Kuleler</b> haritasını ve 6 farklı takım rengini seçebilir.</li>
            <li><b>Zıplama Pedleri (Jump Pad):</b> Parlayan mor pedlere bastığında havaya fırlarsın; yüksek siper ve köşe sütunlarına çıkabilirsin.</li>
            <li><b>Doğma Koruması &amp; Seri Öldürme:</b> Öldükten sonra yeni silahını seçebilirsin; doğduktan sonra <b>3 sn dokunulmaz</b> olursun. Ölmeden art arda öldürmelerde özel seri duyuruları çıkar.</li>
            <li><b>Mini Harita:</b> Beyaz ok sensin, <b>Yeşil</b> takım arkadaşların, <b>Kırmızı</b> ateş eden veya yaklaşan rakipler, <b>Mor halka</b> zıplama pedleridir.</li>
          </ul>
        </div>

        <button
          onClick={onClose}
          style={{
            width: '100%',
            padding: '10px',
            borderRadius: '8px',
            border: 'none',
            backgroundColor: '#00e676',
            color: '#111',
            fontSize: '14px',
            fontWeight: 'bold',
            cursor: 'pointer'
          }}
        >
          ✓ Anladım
        </button>
      </div>
    </div>
  )
}

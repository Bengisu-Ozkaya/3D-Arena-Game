/**
 * SoundManager
 * Harici ses dosyası (.mp3/.wav) gerektirmeden Web Audio API ile
 * gerçek zamanlı ses sentezleyen modüler ses motoru.
 */
export class SoundManager {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.noiseBuffer = null;
        this.muted = false;
        this.defaultVolume = 0.45;
        this.lastEmptyClickTime = 0;
        this.footstepToggle = false;
        this.reloadTimer = null;
        this.keepAliveOsc = null;
        this.keepAliveGain = null;
        this.keepAliveVolume = 0.00006; // -84 dB @ 18 Hz: kulak duymaz ama Windows/Bluetooth ses kartını uyanık tutar
        this.tabHidden = false;
    }

    /**
     * Tarayıcıların Autoplay (otomatik ses çalma) engelini aşmak için
     * AudioContext'i düşük gecikmeyle (interactive) oluşturur ve uyandırır.
     */
    ensureContext() {
        if (this.muted) return null;

        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;

            try {
                this.ctx = new AudioCtx({ latencyHint: 'interactive' });
            } catch {
                this.ctx = new AudioCtx();
            }

            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = this.defaultVolume;
            this.masterGain.connect(this.ctx.destination);
            this.noiseBuffer = this.createNoiseBuffer(0.25);
            this.startKeepAlive();
        }

        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => { });
        }

        return this.ctx;
    }

    /** Ses donanımının uyku moduna geçip ilk atışı yutmasını önleyen duyulmaz sinyal */
    startKeepAlive() {
        if (!this.ctx || this.keepAliveOsc) return;

        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'sine';
            osc.frequency.value = 18;
            gain.gain.value = (this.muted || this.tabHidden) ? 0 : this.keepAliveVolume;

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();

            this.keepAliveOsc = osc;
            this.keepAliveGain = gain;
        } catch {
            this.keepAliveOsc = null;
            this.keepAliveGain = null;
        }
    }

    updateKeepAliveGain() {
        if (this.keepAliveGain && this.ctx) {
            const target = (this.muted || this.tabHidden) ? 0 : this.keepAliveVolume;
            this.keepAliveGain.gain.setValueAtTime(target, this.ctx.currentTime);
        }
    }

    /** İlk kullanıcı etkileşiminde (lobi tıklaması/tuş) ses motorunu önceden uyandırır */
    unlock() {
        if (this.muted) return;
        if (this.ctx && this.ctx.state === 'running') return;
        this.ensureContext();
    }

    /** Sekme arka plana atıldığında canlı tutma sinyalini susturur, dönünce uyandırır */
    setTabHidden(hidden) {
        this.tabHidden = Boolean(hidden);
        if (!this.tabHidden && !this.muted && this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => { });
        }
        this.updateKeepAliveGain();
    }

    /**
     * Her atışta yeniden bellek ayırmamak için 0.25sn'lik beyaz gürültü (White Noise)
     * tamponunu bir kez üretip önbellekte (cache) saklar.
     */
    createNoiseBuffer(durationSec) {
        const sampleRate = this.ctx.sampleRate;
        const length = Math.floor(sampleRate * durationSec);
        const buffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        return buffer;
    }

    setMuted(muted) {
        this.muted = Boolean(muted);
        if (!this.muted) {
            this.ensureContext();
        }
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.defaultVolume, this.ctx.currentTime);
        }
        this.updateKeepAliveGain();
    }

    /** Ana ses seviyesini 0.0 - 1.0 aralığında ayarlar (0.5 ≈ varsayılan 0.45 kazanç) */
    setVolume(level01) {
        const clamped = Math.max(0, Math.min(1, Number(level01) || 0));
        this.defaultVolume = clamped * 0.9;
        if (this.masterGain && this.ctx && !this.muted) {
            this.masterGain.gain.setValueAtTime(this.defaultVolume, this.ctx.currentTime);
        }
    }

    /** Ortak osilatör (ton) sentezleyici yardımcısı */
    playTone(startFreq, endFreq, duration, type = 'sine', volume = 0.3, delay = 0) {
        const ctx = this.ensureContext();
        if (!ctx) return;

        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

        gain.gain.setValueAtTime(Math.max(0.001, volume), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + duration + 0.01);
    }

    /** Ortak filtrelenmiş gürültü patlaması (silah/darbe hava sesi) yardımcısı */
    playNoise(duration, filterFreq, filterType = 'bandpass', volume = 0.25, delay = 0, q = 1) {
        const ctx = this.ensureContext();
        if (!ctx || !this.noiseBuffer) return;

        const now = ctx.currentTime + delay;
        const source = ctx.createBufferSource();
        source.buffer = this.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.setValueAtTime(filterFreq, now);
        filter.Q.setValueAtTime(q, now);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(Math.max(0.001, volume), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

        source.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        source.start(now);
        source.stop(now + duration + 0.01);
    }

    /** 1. Silah Atış Sesi (Taramalı / Pompalı / Keskin Nişancı — uzak rakiplerde mesafeye göre kısılır) */
    playShoot(isRemote = false, distance = 0, weaponId = 'rifle') {
        const vol = isRemote
            ? Math.max(0.08, Math.min(0.42, 1 - distance / 45))
            : 0.7;

        if (weaponId === 'shotgun') {
            this.playTone(135, 32, 0.2, 'triangle', 0.8 * vol);
            this.playNoise(0.18, 680, 'lowpass', 0.65 * vol, 0, 1.1);
            this.playNoise(0.07, 1650, 'bandpass', 0.35 * vol, 0.01, 1.8);
        } else if (weaponId === 'sniper') {
            this.playTone(240, 38, 0.24, 'sawtooth', 0.6 * vol);
            this.playNoise(0.06, 2600, 'highpass', 0.5 * vol, 0, 1.2);
            this.playNoise(0.24, 900, 'lowpass', 0.55 * vol, 0.02, 0.9);
        } else {
            this.playTone(170, 40, 0.13, 'sine', 0.65 * vol);
            this.playNoise(0.09, 850, 'lowpass', 0.45 * vol);
        }
    }

    /** 2. Boş Şarjör Tıkırtısı (250ms throttle ile spam önler) */
    playEmptyClick() {
        const nowMs = performance.now();
        if (nowMs - this.lastEmptyClickTime < 250) return;
        this.lastEmptyClickTime = nowMs;

        this.playTone(260, 110, 0.045, 'triangle', 0.28);
        this.playNoise(0.025, 420, 'lowpass', 0.18);
    }

    /** 3. Şarjör Değiştirme Sesi (1200ms animasyonla senkronize: çıkarma + takma) */
    playReload() {
        clearTimeout(this.reloadTimer);
        this.playTone(320, 180, 0.09, 'sawtooth', 0.18, 0);
        this.playNoise(0.06, 900, 'bandpass', 0.12, 0.02);

        this.reloadTimer = setTimeout(() => {
            this.playTone(520, 880, 0.08, 'triangle', 0.24, 0);
            this.playTone(960, 1280, 0.05, 'sine', 0.16, 0.06);
        }, 950);
    }

    /** 4. İsabet (Hitmarker) Sesi: Rakibe/hedefe değdiğinde net zırh "tuk!" tıkırtısı */
    playHitmarker() {
        this.playNoise(0.028, 1350, 'bandpass', 0.65, 0, 3.5);
        this.playTone(780, 420, 0.025, 'triangle', 0.25, 0);
    }

    /** 4.5. Kafadan Vuruş (Headshot) Metalik "Dink!" Sesi */
    playHeadshot() {
        this.playNoise(0.025, 2200, 'bandpass', 0.55, 0, 4.0);
        this.playTone(1760, 1320, 0.09, 'triangle', 0.38, 0);
        this.playTone(2640, 2200, 0.07, 'sine', 0.24, 0.015);
    }

    /** 5. Öldürme Onay Sesi: İki notalı yükselen tını */
    playKill() {
        this.playTone(660, 660, 0.08, 'triangle', 0.3, 0);
        this.playTone(990, 990, 0.12, 'triangle', 0.34, 0.075);
    }

    /** 5.5. Seri Öldürme (Kill Streak) Coşkulu Yükselen Akor */
    playStreak(streak = 2) {
        const base = streak >= 5 ? 660 : streak === 4 ? 620 : streak === 3 ? 587 : 523;
        this.playTone(base, base, 0.09, 'triangle', 0.28, 0);
        this.playTone(base * 1.25, base * 1.25, 0.1, 'triangle', 0.3, 0.08);
        this.playTone(base * 1.5, base * 1.5, 0.18, 'triangle', 0.34, 0.16);
    }

    /** 6. Hasar Alma Tok Darbe Sesi: Göğüs/yelek çarpması ("küt!") */
    playDamage() {
        this.playTone(210, 65, 0.095, 'triangle', 0.55, 0);
        this.playNoise(0.085, 520, 'bandpass', 0.5, 0, 1.1);
        this.playTone(115, 48, 0.13, 'sine', 0.38, 0.025);
    }

    /** 7. Ölüm Sesi */
    playDeath() {
        this.playTone(320, 75, 0.38, 'sawtooth', 0.35);
    }

    /** 8. Maç Başlangıç Geri Sayımı (3..2..1 ve BAŞLA!) */
    playCountdown(isGo = false) {
        if (isGo) {
            this.playTone(880, 1046, 0.26, 'triangle', 0.38);
        } else {
            this.playTone(520, 520, 0.11, 'sine', 0.28);
        }
    }

    /** 9. Maç Sonu Zafer / Yenilgi Melodisi */
    playMatchEnd(didWin) {
        const notes = didWin ? [523, 659, 784, 1046] : [392, 349, 293];
        const step = didWin ? 0.11 : 0.16;
        const type = didWin ? 'triangle' : 'sawtooth';
        const vol = didWin ? 0.28 : 0.2;

        notes.forEach((freq, idx) => {
            this.playTone(freq, freq, 0.22, type, vol, idx * step);
        });
    }

    /** 10. Can / Cephane Kutusu Toplama Sesi */
    playPickup(kind = 'health') {
        if (kind === 'health') {
            this.playTone(523, 523, 0.08, 'sine', 0.24, 0);
            this.playTone(659, 659, 0.09, 'sine', 0.26, 0.065);
            this.playTone(784, 988, 0.14, 'triangle', 0.28, 0.13);
        } else {
            this.playTone(300, 480, 0.06, 'triangle', 0.26, 0);
            this.playNoise(0.04, 1200, 'bandpass', 0.24, 0.02, 2.2);
            this.playTone(620, 820, 0.07, 'triangle', 0.24, 0.075);
        }
    }

    /** 11. Adım Sesi (Sağ/sol hafif ton farkı + çömelmede sessiz + uzak rakiplerde mesafe sönümü) */
    playFootstep({ isCrouching = false, isRemote = false, distance = 0 } = {}) {
        let vol;
        if (isRemote) {
            if (distance >= 22) return;
            vol = Math.max(0, 1 - distance / 22) * (isCrouching ? 0.12 : 0.45);
        } else {
            vol = isCrouching ? 0.16 : 0.4;
        }
        if (vol < 0.02) return;

        this.footstepToggle = !this.footstepToggle;
        const pitchJitter = (this.footstepToggle ? 1.05 : 0.95) * (0.96 + Math.random() * 0.08);

        // Topuk teması (tok alt vuruş) + beton sürtünmesi (kısa filtrelenmiş gürültü)
        this.playTone(125 * pitchJitter, 48, 0.055, 'sine', 0.36 * vol, 0);
        this.playNoise(0.045, 480 * pitchJitter, 'bandpass', 0.52 * vol, 0, 1.6);
    }

    /** 12. Zıplamadan Yere İniş Sesi */
    playLand(impactSpeed = 10) {
        const strength = Math.max(0.3, Math.min(1, impactSpeed / 18));
        this.playTone(120, 42, 0.095, 'triangle', 0.42 * strength, 0);
        this.playNoise(0.07, 360, 'lowpass', 0.36 * strength, 0, 1);
    }

    /** 13. Jump Pad (Zıplama Pedi) Fırlatma Sesi */
    playJumpPad() {
        this.playTone(180, 740, 0.22, 'triangle', 0.38, 0);
        this.playTone(360, 1180, 0.18, 'sine', 0.22, 0.03);
        this.playNoise(0.16, 1100, 'bandpass', 0.26, 0, 1.4);
    }

    /** 14. El Bombası Fırlatma Sesi */
    playGrenadeThrow() {
        this.playNoise(0.11, 900, 'bandpass', 0.3, 0, 1.2);
        this.playTone(320, 160, 0.09, 'sine', 0.22, 0);
    }

    /** 15. El Bombası Patlama Sesi (Mesafeye göre sönümlenir) */
    playExplosion(distance = 0) {
        if (distance >= 55) return;
        const vol = Math.max(0.12, 1 - distance / 55);
        this.playTone(110, 26, 0.45, 'sawtooth', 0.75 * vol, 0);
        this.playNoise(0.42, 420, 'lowpass', 0.85 * vol, 0, 0.9);
        this.playNoise(0.16, 1400, 'bandpass', 0.45 * vol, 0.01, 1.4);
    }

    dispose() {
        clearTimeout(this.reloadTimer);
        try {
            this.keepAliveOsc?.stop();
            this.keepAliveOsc?.disconnect();
            this.keepAliveGain?.disconnect();
        } catch { }
        this.keepAliveOsc = null;
        this.keepAliveGain = null;
        if (this.ctx && this.ctx.state !== 'closed') {
            this.ctx.close().catch(() => { });
        }
        this.ctx = null;
        this.masterGain = null;
        this.noiseBuffer = null;
    }
}

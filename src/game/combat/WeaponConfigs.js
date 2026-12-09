/**
 * WeaponConfigs
 * Taramalı (rifle), Pompalı (shotgun) ve Keskin Nişancı (sniper) silah tanımları.
 * Hasar değerleri sunucu (backend/main.py) tarafından yetkili olarak uygulanır.
 */
export const WEAPON_CONFIGS = {
    rifle: {
        id: 'rifle',
        name: 'Taramalı',
        icon: '🔫',
        auto: true,
        pellets: 1,
        fireRate: 130,
        maxAmmo: 30,
        startReserve: 90,
        maxReserve: 150,
        pickupAmount: 30,
        reloadTime: 1200,
        adsFov: 34,
        hipSpread: 0.004,
        adsSpread: 0.001,
        recoilHip: 0.07,
        recoilAds: 0.035,
        bodyDamage: 25,
        headDamage: 50,
        useScope: false,
        desc: 'Dengeli otomatik tüfek'
    },
    shotgun: {
        id: 'shotgun',
        name: 'Pompalı',
        icon: '💥',
        auto: false,
        pellets: 7,
        fireRate: 780,
        maxAmmo: 6,
        startReserve: 24,
        maxReserve: 42,
        pickupAmount: 6,
        reloadTime: 1550,
        adsFov: 44,
        hipSpread: 0.055,
        adsSpread: 0.038,
        recoilHip: 0.12,
        recoilAds: 0.08,
        bodyDamage: 12,
        headDamage: 18,
        useScope: false,
        desc: 'Yakın mesafe 7 saçma'
    },
    sniper: {
        id: 'sniper',
        name: 'Keskin Nişancı',
        icon: '🎯',
        auto: false,
        pellets: 1,
        fireRate: 1150,
        maxAmmo: 5,
        startReserve: 20,
        maxReserve: 35,
        pickupAmount: 5,
        reloadTime: 1800,
        adsFov: 18,
        hipSpread: 0.032,
        adsSpread: 0.0,
        recoilHip: 0.13,
        recoilAds: 0.07,
        bodyDamage: 50,
        headDamage: 100,
        useScope: true,
        desc: 'Tam dürbün, tek atış HS'
    }
};

export const WEAPON_LIST = [
    WEAPON_CONFIGS.rifle,
    WEAPON_CONFIGS.shotgun,
    WEAPON_CONFIGS.sniper
];

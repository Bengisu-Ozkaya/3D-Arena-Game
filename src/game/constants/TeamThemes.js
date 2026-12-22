/**
 * TeamThemes
 * Lobide kurucunun her iki takım için seçebileceği renk temaları.
 * Arka planda takım anahtarları ('red' | 'blue') sabit kalır; görsel renkler buradan okunur.
 */

//Seçilebilir renk temaları
/**
 * id:
 * emoji & label: 
 * hex:
 * css:
 * text:
 * tracer:
 */
export const TEAM_COLOR_PALETTE = { 
  crimson: { id: 'crimson', emoji: '🔴', label: 'Kırmızı', hex: 0xe63946, css: '#e63946', text: '#ff8787', tracer: 0xee4b2b },
  orange:  { id: 'orange',  emoji: '🟠', label: 'Turuncu', hex: 0xf97316, css: '#f97316', text: '#fdba74', tracer: 0xfb923c },
  purple:  { id: 'purple',  emoji: '🟣', label: 'Mor',     hex: 0xa855f7, css: '#a855f7', text: '#d8b4fe', tracer: 0xc084fc },
  blue:    { id: 'blue',    emoji: '🔵', label: 'Mavi',    hex: 0x2468ac, css: '#2468ac', text: '#74c0fc', tracer: 0x4dabf7 },
  green:   { id: 'green',   emoji: '🟢', label: 'Yeşil',   hex: 0x16a34a, css: '#16a34a', text: '#86efac', tracer: 0x4ade80 },
  gold:    { id: 'gold',    emoji: '🟡', label: 'Sarı',    hex: 0xeab308, css: '#eab308', text: '#fde047', tracer: 0xfacc15 }
}

export const ALL_TEAM_COLORS = ['crimson', 'orange', 'purple', 'blue', 'green', 'gold']

export const TEAM_COLOR_CHOICES = {
  red: ALL_TEAM_COLORS,
  blue: ALL_TEAM_COLORS
}

export function getTeamTheme(teamKey, teamColors) {
  const defaultId = teamKey === 'blue' ? 'blue' : 'crimson'
  const chosenId = teamColors?.[teamKey] || defaultId
  return TEAM_COLOR_PALETTE[chosenId] || TEAM_COLOR_PALETTE[defaultId]
}

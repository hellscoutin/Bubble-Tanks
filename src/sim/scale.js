// Enemy scaling by wave: HP grows per wave and per sector, speed and damage per wave.
export function sectorOf(w) { return Math.floor((w - 1) / 5) + 1; }
export function waveScale(w) {
  const sector = sectorOf(w);
  return {
    hp: (1 + 0.14 * (w - 1)) * (1 + 0.24 * (sector - 1)),
    spd: 1 + Math.min(0.45, 0.018 * (w - 1)),
    dmg: (1 + 0.06 * (w - 1)) * (w < 3 ? 0.8 : 1)
  };
}

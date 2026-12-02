// Unit checks for the settings module (core/settings.js): defaults (including device-dependent ones), saving
// and reloading, validation and clamping, migration from the older one-key-per-option storage, reset of
// everything or one section, corrupt storage, and change events.
const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k),
  key: i => [...mem.keys()][i] ?? null, get length() { return mem.size; }, clear: () => mem.clear()
};
const S = await import('../src/core/settings.js');
const { on, clearAll } = await import('../src/core/events.js');
const { keys, remove } = await import('../src/core/storage.js');

let fails = 0, count = 0;
function check(name, fn) {
  count++;
  let ok, detail;
  try { mem.clear(); clearAll(); [ok, detail] = fn(); } catch (e) { ok = false; detail = e.stack.split('\n').slice(0, 2).join(' | '); }
  if (!ok) fails++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  (' + detail + ')' : ''));
}

check('fresh profile: every setting gets its default', () => {
  const v = S.initSettings({});
  const want = { levelUp: 'quick', autoFire: 'auto', modsOn: true, touch: 'auto', deadzone: 0.12, tapDash: true, mute: false, volume: 1,
    heartbeat: true, shake: 1, flash: 1, vibrate: true, unlockAll: false };
  const bad = Object.keys(want).filter(k => v[k] !== want[k]);
  return [!bad.length && !('fullscreen' in v), bad.join(',')];
});
check('reduced motion lowers the shake and flash defaults', () => {
  S.initSettings({ reducedMotion: true });
  return [S.getSetting('shake') === 0.4 && S.getSetting('flash') === 0.5, `${S.getSetting('shake')} / ${S.getSetting('flash')}`];
});
check('changes are saved as one record and survive a reload', () => {
  S.initSettings({});
  S.setSetting('levelUp', 'full'); S.setSetting('volume', 0.35); S.setSetting('vibrate', false);
  const rec = JSON.parse(mem.get(S.SETTINGS_KEY));
  S.initSettings({});
  return [S.getSetting('levelUp') === 'full' && S.getSetting('volume') === 0.35 && S.getSetting('vibrate') === false && rec.levelUp === 'full', JSON.stringify(rec)];
});
check('invalid values are refused; sliders clamp and snap to their step', () => {
  S.initSettings({});
  const r = [S.setSetting('levelUp', 'sometimes'), S.setSetting('vibrate', 'yes'), S.setSetting('nope', 1), S.setSetting('fullscreen', true)];
  S.setSetting('deadzone', 0.9); const hi = S.getSetting('deadzone');
  S.setSetting('deadzone', -1); const lo = S.getSetting('deadzone');
  S.setSetting('deadzone', 0.131); const snap = S.getSetting('deadzone');
  S.setSetting('volume', '0.5'); const str = S.getSetting('volume');
  return [r.every(x => x === false) && hi === 0.3 && lo === 0 && snap === 0.14 && str === 0.5 && S.getSetting('levelUp') === 'quick', `${hi} ${lo} ${snap} ${str}`];
});
check('migrates the old per-option keys once, then removes them', () => {
  const old = { ff_levelup: 'full', ff_auto: '0', ff_touch: '1', ff_mute: '1', ff_shake: '0.4', ff_vibrate: '0', ff_unlockall: '1', ff_best: '900' };
  for (const k in old) mem.set(k, old[k]);
  const v = S.initSettings({});
  const left = S.LEGACY_KEYS.filter(k => mem.has(k));
  return [v.levelUp === 'full' && v.autoFire === 'off' && v.touch === 'on' && v.mute === true && v.shake === 0.4 && v.vibrate === false && v.unlockAll === true
    && !left.length && mem.get('ff_best') === '900' && mem.has(S.SETTINGS_KEY), `left behind: ${left.join(',') || 'none'}`];
});
check('the old "upgrades on level-up: off" choice migrates to level-up picks off', () => {
  mem.set('ff_autoup', '0');
  return [S.initSettings({}).levelUp === 'off', S.getSetting('levelUp')];
});
check('a bad old value falls back to the default instead of being kept', () => {
  mem.set('ff_shake', '7'); mem.set('ff_levelup', 'weird');
  const v = S.initSettings({});
  return [v.shake === 1 && v.levelUp === 'quick', `${v.shake} ${v.levelUp}`];
});
check('once migrated, old keys are not read again', () => {
  S.initSettings({}); mem.set('ff_mute', '1');
  return [S.initSettings({}).mute === false, ''];
});
check('corrupt saved settings fall back to defaults', () => {
  mem.set(S.SETTINGS_KEY, '{not json');
  const v = S.initSettings({});
  return [v.levelUp === 'quick' && JSON.parse(mem.get(S.SETTINGS_KEY)).levelUp === 'quick', ''];
});
check('a saved record with unknown keys or bad values keeps only what is valid', () => {
  mem.set(S.SETTINGS_KEY, JSON.stringify({ levelUp: 'full', volume: 'loud', ghost: 1 }));
  const v = S.initSettings({});
  return [v.levelUp === 'full' && v.volume === 1 && !('ghost' in v), JSON.stringify(v).slice(0, 60)];
});
check('reset one section leaves the others alone', () => {
  S.initSettings({});
  S.setSetting('mute', true); S.setSetting('volume', 0.2); S.setSetting('levelUp', 'off');
  S.resetSettings('Audio');
  return [S.getSetting('mute') === false && S.getSetting('volume') === 1 && S.getSetting('levelUp') === 'off', ''];
});
check('reset all restores every default (device defaults included) and saves', () => {
  S.initSettings({ reducedMotion: true });
  S.setSetting('shake', 0); S.setSetting('touch', 'off'); S.setSetting('unlockAll', true);
  S.resetSettings();
  const rec = JSON.parse(mem.get(S.SETTINGS_KEY));
  return [S.getSetting('shake') === 0.4 && S.getSetting('touch') === 'auto' && rec.unlockAll === false && S.SETTINGS.every(s => s.type === 'action' || S.isDefault(s.id)), ''];
});
check('changing a setting announces it once; setting the same value again is quiet', () => {
  S.initSettings({});
  const seen = []; on('settingChanged', (id, v) => seen.push(id + '=' + v));
  S.setSetting('heartbeat', false); S.setSetting('heartbeat', false); S.resetSettings('Audio');
  return [seen.join() === 'heartbeat=false,heartbeat=true', seen.join()];
});
check('every setting is in a known section, and choices have unique values', () => {
  const bad = S.SETTINGS.filter(s => S.SECTIONS.indexOf(s.section) < 0 || (s.type === 'choice' && new Set(s.values.map(v => v[0])).size !== s.values.length));
  return [!bad.length && S.SECTIONS.every(sec => S.SETTINGS.some(s => s.section === sec)), bad.map(s => s.id).join(',')];
});
check('storage helpers list and remove keys by prefix', () => {
  mem.set('ff_daily_2026-12-01', '10'); mem.set('ff_daily_2026-12-02', '20'); mem.set('ff_best', '5');
  for (const k of keys('ff_daily_')) remove(k);
  return [!keys('ff_daily_').length && mem.get('ff_best') === '5', ''];
});

console.log(`\nsettings: ${fails ? 'FAIL' : 'OK'} (${count - fails}/${count})`);
process.exit(fails ? 1 : 0);

// Daily Run: everyone gets the same run on the same UTC day: the seed and the chassis come from the date.
import { CHASSIS } from '../data/chassis.js';

export function utcDate(now) {
  const d = now || new Date();
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}
// FNV-1a over the date string, mixed so neighbouring days differ in every bit.
export function dailySeed(date) {
  let h = 0x811c9dc5;
  const s = 'fizz-daily-' + date;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13;
  return (h >>> 0) || 1;
}
export function dailyChassis(date) { return CHASSIS[dailySeed(date) % CHASSIS.length].id; }
export function dailyKey(date) { return 'ff_daily_' + date; }

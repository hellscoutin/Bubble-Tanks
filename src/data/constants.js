export const ARENA_R = 1050;
export const CAP_REQ = 6;               // path points needed before an evolution can be chosen
export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
export const BARREL_F = [1, 0.8, 0.68, 0.6, 0.54, 0.5, 0.46]; // per-shot damage factor by barrel count

export const STEP = 1 / 120;            // fixed simulation step, seconds
export const MAX_STEPS = 6;             // per frame, so a hitch can't spiral

// Entity caps. Primary shots (main gun, seekers, drones) get a higher cap than secondary shards so a heavy
// on-kill build can never starve the main gun.
export const SHOT_CAP_PRIMARY = 640, SHOT_CAP_SECONDARY = 460;
export const EBULLET_CAP = 260;
export const PART_SOFT = 440, PART_HARD = 600;
export const TEXT_CAP = 70;
export const PICKUP_FOLD = 260;
export const HAZARD_CAP = 90;
export const MERCY = 0.15;              // grace after taking damage, s

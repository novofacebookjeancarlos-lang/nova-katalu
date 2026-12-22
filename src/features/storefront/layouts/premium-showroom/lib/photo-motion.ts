/** Presentation-only tuning for racks of photographed football jerseys. */
export const PHOTO_CAMERA = { duration: 0.64, ease: [0.22, 0.72, 0.26, 1] as const };
export const PHOTO_RETURN = { duration: 0.58, ease: [0.22, 0.72, 0.26, 1] as const };
export const PHOTO_REVEAL = 0.39;
export const PHOTO_SNAP = { type: "spring", stiffness: 150, damping: 23, mass: 0.85 } as const;
export const PHOTO_TURN = { type: "spring", stiffness: 116, damping: 18, mass: 0.82 } as const;

export const photoStart = (count: number) => Math.min(2, Math.max(0, count - 1));

/** Keep enough neighbors offscreen for fast drags, without animating an entire 50-product catalog. */
export function photoWindow(width: number, spacing: number) {
  return Math.max(3, Math.ceil(width / Math.max(1, spacing) / 2) + 2);
}

/** A fast swipe has momentum, but never throws the virtual rack across dozens of pieces. */
export function photoSnapIndex(position: number, velocity: number, spacing: number, count: number) {
  const lead = Math.max(-spacing * 2, Math.min(spacing * 2, velocity * 0.17));
  return Math.max(0, Math.min(count - 1, Math.round(-(position + lead) / spacing)));
}

/** Only a front and rear photograph exist: a brief optical turn, never a fabricated side. */
export function photoTurn(angle: number) {
  const radians = angle * Math.PI / 180;
  const edge = Math.abs(Math.sin(radians));
  const back = Math.max(0, Math.min(1, (angle - 72) / 36));
  return { scale: 1 - edge * 0.56, back, light: 1 - edge * 0.13 };
}

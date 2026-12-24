// How the toy car on the 3D road moves: it pulls away gently, keeps to a top speed and brakes to a stop at its goal.
// Distances in scene units, speeds in units a second. Plain maths, no 3D library, so it is easy to test.
export const TOP_SPEED = 24, PULL = 14; // PULL: speeding up and slowing down, units/s²

// One frame of the drive. v is signed: negative drives back (the Back button).
export function drive(at: number, v: number, goal: number, dt: number): { at: number; v: number } {
  const left = goal - at;
  if (Math.abs(left) < 0.05 && Math.abs(v) < 1) return { at: goal, v: 0 };
  // The fastest it may go and still stop in the distance left. PULL * 0.8: brakes a little early, so it never overshoots.
  const want = Math.sign(left) * Math.min(TOP_SPEED, Math.sqrt(2 * PULL * 0.8 * Math.abs(left)));
  const next = v + Math.max(-PULL * dt, Math.min(PULL * dt, want - v));
  const step = next * dt;
  return Math.abs(step) >= Math.abs(left) && step * left > 0 ? { at: goal, v: 0 } : { at: at + step, v: next };
}

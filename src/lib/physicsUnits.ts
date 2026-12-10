/** Geometric (G = c = 1, lengths/times in units of the total mass M) <-> SI. */
export const T_SUN = 4.925490947e-6; // G·M☉/c³ in seconds
export const L_SUN_KM = 1.476625038; // G·M☉/c² in km

export const secondsFromM = (tM: number, massSolar: number) => tM * T_SUN * massSolar;
export const kmFromM = (lM: number, massSolar: number) => lM * L_SUN_KM * massSolar;
/** Angular frequency in rad/M -> ordinary frequency in Hz. */
export const hzFromOmega = (omega: number, massSolar: number) => omega / (2 * Math.PI) / (T_SUN * massSolar);
/** Simulation speed (M per wall-clock second) at which playback runs in real time. */
export const realTimeSpeed = (massSolar: number) => 1 / (T_SUN * massSolar);

export function formatSeconds(s: number): string {
  const a = Math.abs(s);
  if (a < 1e-3) return `${(s * 1e6).toFixed(0)} µs`;
  if (a < 1) return `${(s * 1e3).toFixed(1)} ms`;
  return `${s.toFixed(2)} s`;
}
export function formatKm(km: number): string {
  const a = Math.abs(km);
  return a >= 1e4 ? `${(km / 1e3).toFixed(1)}k km` : `${km.toFixed(0)} km`;
}

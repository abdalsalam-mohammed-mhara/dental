// Palmer tooth notation, as the clinic writes it: quadrant + position from the midline.
//   UR / UL / LR / LL = upper right / upper left / lower right / lower left (the PATIENT's sides).
//   Permanent teeth: 1 (central incisor) … 8 (wisdom tooth)  → UR6 = upper right first molar.
//   Primary (milk) teeth: A (central incisor) … E (second molar) → LLD = lower left first milk molar.
// The server validates the same codes (App\Support\Dental\Teeth::palmer()).

export const QUADRANTS = ['UR', 'UL', 'LR', 'LL'];
const PERM = ['1', '2', '3', '4', '5', '6', '7', '8'];
const PRIM = ['A', 'B', 'C', 'D', 'E'];

/** Positions of one quadrant in the order they are drawn (dentist's view: patient's right on the left). */
export function quadrantRow(q, dentition = 'permanent') {
  const list = dentition === 'primary' ? PRIM : PERM;
  return q === 'UR' || q === 'LR' ? [...list].reverse() : list;
}

export const isPrimary = (code) => /[A-E]$/.test(code || '');

/** FDI (11…48, 51…85) → Palmer (UR1…LL8, URA…LRE). Anything else is returned as it is. */
export function fdiToPalmer(fdi) {
  const s = String(fdi || '');
  if (!/^[1-8][1-8]$/.test(s)) return s;
  const q = Number(s[0]);
  const n = Number(s[1]);
  const quad = { 1: 'UR', 2: 'UL', 3: 'LL', 4: 'LR', 5: 'UR', 6: 'UL', 7: 'LL', 8: 'LR' }[q];
  if (q >= 5) return n <= 5 ? quad + PRIM[n - 1] : s;
  return quad + n;
}

/** Sorts codes by quadrant (UR, UL, LR, LL) then from the midline. */
export function sortTeeth(codes) {
  const rank = (c) => QUADRANTS.indexOf(c.slice(0, 2)) * 100 + (isPrimary(c) ? 50 + PRIM.indexOf(c.slice(2)) : Number(c.slice(2)));
  return [...codes].sort((a, b) => rank(a) - rank(b));
}

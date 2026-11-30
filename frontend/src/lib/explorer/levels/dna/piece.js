// The stretch of DNA the DNA level draws: how many base pairs, which one sits at the origin, and its sequence. Pure, shared by the DNA level and by
// the nucleosome level (whose entry linker contains exactly this stretch, so that the DNA level's helix is that linker's piece of DNA).
import { randomSequence } from '../../kit/dna.js';

export const N_PAIRS = 44;                  // base pairs built: 14.9 nm, about 4.2 turns
export const CENTRE_PAIR = 22;              // the pair at the origin
export const DODECAMER = 'CGCGAATTCGCG';    // Drew et al. 1981: the first B-DNA crystal structure, the middle of the sequence

// the sequence: seeded, with the first crystal structure's 12 base pairs in the middle
export function sequence() {
  const s = randomSequence(N_PAIRS, 'level-dna');
  const a = CENTRE_PAIR - DODECAMER.length / 2;
  return s.slice(0, a) + DODECAMER + s.slice(a + DODECAMER.length);
}

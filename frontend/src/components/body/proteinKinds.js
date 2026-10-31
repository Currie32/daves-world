// Colours for the thin filament proteins (checked for colour-blind separation
// on the dark 3D background; actin is the neutral backdrop). Roles: Yamada
// et al. 2020 (troponin subunits) and OpenStax A&P 2e §10.3 (actin, tropomyosin).
export const PROTEIN_KINDS = {
  actin: { label: 'Actin', color: '#8d99a6', role: 'the filament; myosin heads bind to its active sites' },
  tropomyosin: { label: 'Tropomyosin', color: '#d0782a', role: 'winds along actin and covers the myosin-binding sites' },
  'troponin-t': { label: 'Troponin T', color: '#3f8fd6', role: 'the tropomyosin-binding subunit' },
  'troponin-i': { label: 'Troponin I', color: '#9c9020', role: 'the inhibitory subunit: it inhibits the actin–myosin ATPase' },
  'troponin-c': { label: 'Troponin C', color: '#c062b0', role: 'the calcium-binding regulatory subunit' },
};

// The scale ladder: every tour step sits at one level of detail, from the
// whole body down to genes. The 3D viewer shows the ladder and a condition
// can explain how each level leads to the next (`links` in conditions.js).

export const LEVELS = [
  { id: 'body', label: 'Body' },
  { id: 'system', label: 'Organ system' },
  { id: 'organ', label: 'Organ' },
  { id: 'tissue', label: 'Tissue' },
  { id: 'cell', label: 'Cell' },
  { id: 'organelle', label: 'Inside the cell' },
  { id: 'molecule', label: 'Molecule' },
  { id: 'gene', label: 'Gene' },
];

export const VIEW_LEVEL = {
  body: 'body',
  'organs-at-risk': 'body',
  chest: 'organ',
  heart: 'organ',
  'heart-compare': 'organ',
  'heart-short': 'organ',
  'heart-short-compare': 'organ',
  'valve-aortic': 'organ',
  'valve-mitral': 'organ',
  artery: 'tissue',
  'lung-artery': 'tissue',
  tissue: 'tissue',
  'arteriole-wall': 'tissue',
  'smooth-muscle': 'cell',
  sarcomere: 'organelle',
  proteins: 'molecule',
  'molecule-at1r': 'molecule',
  'molecule-ace': 'molecule',
  'molecule-cav': 'molecule',
  gene: 'gene',
  treatment: 'molecule', // fallback; the page uses the chosen medicine's first level
};

export const stepLevel = step => step.level ?? VIEW_LEVEL[step.view];

/** The ladder for one condition: each level with the tour steps (indices) at it and its link text. */
export function ladderFor(condition) {
  return LEVELS.map(level => ({
    ...level,
    steps: condition.tour.map((s, i) => (stepLevel(s) === level.id ? i : -1)).filter(i => i >= 0),
    link: condition.links?.[level.id] ?? null,
  }));
}

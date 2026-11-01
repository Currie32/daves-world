// Heart wall tissue: stress on the wall from the model's beat, and the
// remodelled tissue measured in patient studies (not computed by the model).
import { SARCOMERE } from './sarcomere';

export const MMHG_TO_KPA = 0.133322;

/**
 * Fibre stress (mmHg) from cavity pressure and volume, one-fibre model of the
 * wall (Arts et al. 1991, source `arts1991`): σ = p (1 + 3V/Vw).
 */
export const fibreStress = (pMmHg, vMl, wallMl = SARCOMERE.WALL_ML) => pMmHg * (1 + (3 * vMl) / wallMl);

/** Peak (systolic) and end-of-filling (diastolic) fibre stress over one beat, in kPa. */
export function wallStress(beat) {
  let systolic = 0;
  let fullest = beat[0];
  for (const s of beat) {
    systolic = Math.max(systolic, fibreStress(s.p_lv, s.v_lv));
    if (s.v_lv > fullest.v_lv) fullest = s;
  }
  return { systolic: systolic * MMHG_TO_KPA, diastolic: fibreStress(fullest.p_lv, fullest.v_lv) * MMHG_TO_KPA };
}

const HEALTHY_LENGTH = 141; // µm, Gerdes 1992
const HEALTHY_WIDTH = HEALTHY_LENGTH / 7.5; // µm (length/width 7.5)

const HEALTHY_FACT = { text: 'Cells are about 141 µm long, about 7.5× longer than wide.', source: 'gerdes1992', measured: true };

// Pressure overload, years later (hypertension and aortic stenosis alike)
const PRESSURE = {
  label: 'Pressure overload, years later: concentric hypertrophy',
  cellLengthUm: HEALTHY_LENGTH,
  cellWidthUm: HEALTHY_WIDTH * 1.35,
  fibrosis: 2.3,
  facts: [
    { text: 'The wall is about 1.9× thicker (1.5 vs 0.8 cm), which returns wall stress to normal.', source: 'grossman1975', measured: true },
    { text: 'Fibrosis is 2.3× that of controls in aortic stenosis.', source: 'hein2003', measured: true },
    { text: 'Cells are drawn 1.35× wider.', measured: false },
  ],
};

/** Remodelling profiles by condition id; values are from the cited studies unless a fact says it is drawn. */
export const TISSUE = {
  healthy: {
    label: 'Healthy',
    cellLengthUm: HEALTHY_LENGTH,
    cellWidthUm: HEALTHY_WIDTH,
    fibrosis: 1,
    facts: [HEALTHY_FACT],
  },
  hypertension: PRESSURE,
  'aortic-stenosis': PRESSURE,
  hfref: {
    label: 'Dilated failing heart, years later: cells lengthen',
    cellLengthUm: 197,
    cellWidthUm: HEALTHY_WIDTH,
    fibrosis: 2.3,
    facts: [
      { text: 'Cells are 40% longer (197 vs 141 µm) with unchanged width, in ischaemic cardiomyopathy.', source: 'gerdes1992', measured: true },
      { text: 'Collagen is raised and myofibril density is lower than in preserved-EF failure (36% vs 46%).', source: 'vanheerebeek2006', measured: true },
      { text: 'Fibrosis is drawn 2.3× (illustrative).', measured: false },
    ],
  },
  hfpef: {
    label: 'Preserved-EF failure, years later: thick, stiff tissue',
    cellLengthUm: HEALTHY_LENGTH,
    cellWidthUm: HEALTHY_WIDTH * 1.3,
    fibrosis: 2.3,
    facts: [
      { text: 'Cells are thicker than in reduced-EF failure (20.3 vs 15.1 µm), collagen is equally raised, and the cells are stiffer.', source: 'vanheerebeek2006', measured: true },
      { text: 'Drawn at 1.3× healthy width and 2.3× fibrosis (illustrative).', measured: false },
    ],
  },
  'mitral-stenosis': {
    label: 'Left-ventricle muscle stays normal',
    cellLengthUm: HEALTHY_LENGTH,
    cellWidthUm: HEALTHY_WIDTH,
    fibrosis: 1,
    facts: [
      { text: 'Patients with mitral stenosis and a normal left ventricle served as normal controls in a biopsy study.', source: 'hein2003', measured: true },
    ],
  },
};

export const tissueFor = id => TISSUE[id] || TISSUE.healthy;

/** "Gerdes 1992" from a source's citation. */
export const shortName = s => `${s.cite.split(/[ ,]/)[0]} ${s.cite.match(/\b(?:19|20)\d{2}\b/)[0]}`;

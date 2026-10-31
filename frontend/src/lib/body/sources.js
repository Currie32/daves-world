// Sources cited by the Human Body Model lessons. DOIs checked against
// Crossref; quoted criteria checked against the open-access text (see the
// `verified` notes).

const SOURCES = {
  openstaxCycle: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §19.3 Cardiac Cycle. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/19-3-cardiac-cycle',
  },
  openstaxPhysiology: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §19.4 Cardiac Physiology. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/19-4-cardiac-physiology',
  },
  openstaxRegulation: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §20.4 Homeostatic Regulation of the Vascular System. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/20-4-homeostatic-regulation-of-the-vascular-system',
  },
  esc2024htn: {
    cite: 'McEvoy JW et al. 2024 ESC Guidelines for the management of elevated blood pressure and hypertension. Eur Heart J 2024;45:3912–4018 (Table 5).',
    doi: '10.1093/eurheartj/ehae178',
  },
  us2025htn: {
    cite: 'Jones DW et al. 2025 AHA/ACC/AANP/AAPA/ABC/ACCP/ACPM/AGS/AMA/ASPC/NMA/PCNA/SGIM Guideline for the Prevention, Detection, Evaluation and Management of High Blood Pressure in Adults. Hypertension 2025.',
    doi: '10.1161/HYP.0000000000000249',
    verified: 'Treatment goal (<130/80 mmHg for all adults) quoted from the ACC summary, acc.org, 1 Oct 2025; the journal text blocks automated access.',
  },
  esc2021hf: {
    cite: 'McDonagh TA et al. 2021 ESC Guidelines for the diagnosis and treatment of acute and chronic heart failure. Eur Heart J 2021;42:3599–3726 (Table 3).',
    doi: '10.1093/eurheartj/ehab368',
  },
  baumgartner2017: {
    cite: 'Baumgartner H et al. Recommendations on the echocardiographic assessment of aortic valve stenosis (EACVI/ASE). Eur Heart J Cardiovasc Imaging 2017;18:254–275 (Table 3).',
    doi: '10.1093/ehjci/jew335',
  },
  esc2025vhd: {
    cite: 'Praz F et al. 2025 ESC/EACTS Guidelines for the management of valvular heart disease. Eur Heart J 2025.',
    doi: '10.1093/eurheartj/ehaf194',
  },
  esc2022ph: {
    cite: 'Humbert M et al. 2022 ESC/ERS Guidelines for the diagnosis and treatment of pulmonary hypertension. Eur Heart J 2022;43:3618–3731 (Table 5).',
    doi: '10.1093/eurheartj/ehac237',
  },
  mceniery2014: {
    cite: 'McEniery CM et al. Central blood pressure: current evidence and clinical importance. Eur Heart J 2014;35:1719–1725.',
    doi: '10.1093/eurheartj/eht565',
  },
  smith2004: {
    cite: 'Smith BW et al. Minimal haemodynamic system model including ventricular interaction and valve dynamics. Med Eng Phys 2004;26:131–139.',
    doi: '10.1016/j.medengphy.2003.10.001',
  },
  lang2015: {
    cite: 'Lang RM et al. Recommendations for cardiac chamber quantification by echocardiography in adults. Eur Heart J Cardiovasc Imaging 2015;16:233–271 (Table 2).',
    doi: '10.1093/ehjci/jev014',
  },
};

export default SOURCES;

export const sourceHref = s => (s.doi ? `https://doi.org/${s.doi}` : s.url);

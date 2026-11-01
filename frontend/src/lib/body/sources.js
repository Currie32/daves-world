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
  yamada2020: {
    cite: 'Yamada Y, Namba K, Fujii T. Cardiac muscle thin filament structures reveal calcium regulatory mechanism. Nat Commun 2020;11:153 (PDB 6KN7, 6KN8).',
    doi: '10.1038/s41467-019-14008-1',
    verified: 'Tropomyosin "shifted azimuthally along the surface of actin filament by about 10 Å"; troponin core rotates "about 30°"; actin from rabbit skeletal muscle (Methods). Quoted from the PMC full text (PMC6952405).',
  },
  openstaxMuscle: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §10.3 Muscle Fiber Contraction and Relaxation. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/10-3-muscle-fiber-contraction-and-relaxation',
  },
  openstaxCardiacMuscle: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §19.2 Cardiac Muscle and Electrical Activity. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/19-2-cardiac-muscle-and-electrical-activity',
  },
  openstaxFlow: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §20.2 Blood Flow, Blood Pressure, and Resistance. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/20-2-blood-flow-blood-pressure-and-resistance',
  },
  openstaxVessels: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §20.1 Structure and Function of Blood Vessels. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/20-1-structure-and-function-of-blood-vessels',
  },
  openstaxRbc: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §18.3 Erythrocytes. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/18-3-erythrocytes',
  },
  evansFung1972: {
    cite: 'Evans E, Fung YC. Improved measurements of the erythrocyte geometry. Microvasc Res 1972;4:335–347.',
    doi: '10.1016/0026-2862(72)90069-6',
  },
  arts1991: {
    cite: 'Arts T, Bovendeerd PHM, Prinzen FW, Reneman RS. Relation between left ventricular cavity pressure and volume and systolic fiber stress and strain in the wall. Biophys J 1991;59:93–102.',
    doi: '10.1016/S0006-3495(91)82201-9',
  },
  gordon1966: {
    cite: 'Gordon AM, Huxley AF, Julian FJ. The variation in isometric tension with sarcomere length in vertebrate muscle fibres. J Physiol 1966;184:170–192.',
    doi: '10.1113/jphysiol.1966.sp007909',
  },
  gerdes1992: {
    cite: 'Gerdes AM et al. Structural remodeling of cardiac myocytes in patients with ischemic cardiomyopathy. Circulation 1992;86:426–430.',
    doi: '10.1161/01.cir.86.2.426',
  },
  vanheerebeek2006: {
    cite: 'van Heerebeek L et al. Myocardial structure and function differ in systolic and diastolic heart failure. Circulation 2006;113:1966–1973.',
    doi: '10.1161/circulationaha.105.587519',
  },
  hein2003: {
    cite: 'Hein S et al. Progression from compensated hypertrophy to failure in the pressure-overloaded human heart: structural deterioration and compensatory mechanisms. Circulation 2003;107:984–991.',
    doi: '10.1161/01.cir.0000051865.66123.b7',
  },
  grossman1975: {
    cite: 'Grossman W, Jones D, McLaurin LP. Wall stress and patterns of hypertrophy in the human left ventricle. J Clin Invest 1975;56:56–64.',
    doi: '10.1172/JCI108079',
  },
  openstaxMuscleTension: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §10.4 Nervous System Control of Muscle Tension. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/10-4-nervous-system-control-of-muscle-tension',
  },
  openstaxSmoothMuscle: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §10.8 Smooth Muscle. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/10-8-smooth-muscle',
  },
  rizzoni2003: {
    cite: 'Rizzoni D et al. Prognostic significance of small-artery structure in hypertension. Circulation 2003;108:2230–2235.',
    doi: '10.1161/01.cir.0000095031.51492.c5',
  },
  evangelou2018: {
    cite: 'Evangelou E et al. Genetic analysis of over 1 million people identifies 535 new loci associated with blood pressure traits. Nat Genet 2018;50:1412–1425.',
    doi: '10.1038/s41588-018-0205-x',
  },
  pdb4zud: {
    cite: 'Zhang H et al. Structural basis for ligand recognition and functional selectivity at angiotensin receptor. J Biol Chem 2015;290:29127–29139 (PDB 4ZUD).',
    doi: '10.1074/jbc.M115.689000',
  },
  pdb1o86: {
    cite: 'Natesh R et al. Crystal structure of the human angiotensin-converting enzyme–lisinopril complex. Nature 2003;421:551 (PDB 1O86).',
    doi: '10.1038/nature01370',
  },
  pdb8we8: {
    cite: 'Gao S, Yao X, Chen J et al. Structural basis for human Cav1.2 inhibition by multiple drugs and the neurotoxin calciseptine. Cell 2023;186:5363–5374 (PDB 8WE8).',
    doi: '10.1016/j.cell.2023.10.007',
  },
  law2003: {
    cite: 'Law MR, Wald NJ, Morris JK, Jordan RE. Value of low dose combination treatment with blood pressure lowering drugs: analysis of 354 randomised trials. BMJ 2003;326:1427.',
    doi: '10.1136/bmj.326.7404.1427',
    verified: 'Placebo-adjusted average reduction 9.1/5.5 mmHg at standard dose, similar for thiazides, beta blockers, ACE inhibitors, angiotensin II receptor antagonists and calcium channel blockers; effects of different categories additive (abstract).',
  },
  openstaxKidneyHormones: {
    cite: 'Betts JG et al. Anatomy and Physiology 2e, §25.8 Endocrine Regulation of Kidney Function. OpenStax (CC BY-NC-SA).',
    url: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/25-8-endocrine-regulation-of-kidney-function',
  },
};

export default SOURCES;

export const sourceHref = s => (s.doi ? `https://doi.org/${s.doi}` : s.url);

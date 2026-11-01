// Organs damaged by untreated hypertension, as listed in OpenStax A&P 2e
// §20.4 (sources.js: openstaxRegulation): "The result is often a heart attack
// or stroke. Hypertension may also lead to an aneurysm…, peripheral arterial
// disease…, chronic kidney disease, or heart failure." `key` matches the
// highlight keys of the body view (Body3D.jsx).

export const AT_RISK = [
  { key: 'heart', name: 'Heart', outcomes: ['heart attack', 'heart failure'] },
  { key: 'brain', name: 'Brain', outcomes: ['stroke'] },
  { key: 'kidneys', name: 'Kidneys', outcomes: ['chronic kidney disease'] },
  { key: 'arteries', name: 'Arteries', outcomes: ['aneurysm', 'peripheral arterial disease'] },
];

export const AT_RISK_KEYS = AT_RISK.map(o => o.key);

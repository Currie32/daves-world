// Shapes for the stylised side view of the brain in Brain.jsx (viewBox ~400×280,
// front to the left).

export const OUTLINE =
  'M 50 150 C 25 110 35 55 95 35 C 150 15 240 15 300 40 C 350 60 378 110 362 160 ' +
  'C 354 185 330 196 300 192 C 280 204 250 208 228 202 C 200 214 160 220 135 205 ' +
  'C 110 196 95 182 75 176 C 62 172 55 162 50 150 Z';

export const REGIONS = {
  frontal: { label: 'Frontal lobe', points: '0,0 190,0 162,132 120,150 0,165' },
  motor: { label: 'Primary motor cortex', points: '190,0 212,0 178,128 162,132' },
  sensory: { label: 'Primary sensory cortex', points: '212,0 234,0 198,127 178,128' },
  parietal: { label: 'Parietal lobe', points: '234,0 305,0 318,120 250,125 198,127' },
  occipital: { label: 'Occipital lobe', points: '305,0 345,0 345,180 315,200 318,120' },
  visual: { label: 'Primary visual cortex', points: '345,0 400,0 400,280 345,180' },
  temporal: { label: 'Lateral temporal lobe', points: '0,165 120,150 178,128 250,125 318,120 315,170 220,175 130,185' },
  temporalInf: { label: 'Inferior temporal cortex', points: '0,280 0,165 130,185 220,175 315,170 315,200 300,280' },
};

// Shapes drawn on top of the cerebrum, dashed.

export const MEDIAL = {
  entorhinal: { label: 'Entorhinal cortex', d: 'M 150 186 C 150 176 168 172 180 176 C 190 180 188 192 176 194 C 162 196 150 194 150 186 Z' },
  hippocampus: {
    label: 'Hippocampus',
    d: 'M 178 170 C 195 158 225 152 252 156 C 268 158 276 168 270 176 C 262 172 248 168 232 170 C 214 172 198 178 186 184 C 178 182 174 176 178 170 Z',
  },
  deep: { label: 'Basal ganglia & thalamus', d: 'M 200 95 C 215 80 260 82 270 100 C 278 118 255 132 228 130 C 205 128 190 112 200 95 Z' },
};

export const EXTRA = {
  cerebellum: { label: 'Cerebellum', d: 'M 262 200 C 276 182 338 178 354 198 C 366 222 336 250 300 248 C 274 246 256 228 262 200 Z' },
  brainstem: { label: 'Brainstem', d: 'M 226 196 L 262 196 L 270 272 L 244 272 Z' },
};

// Decorative sulci (drawn thin and white over the lobes) and cerebellar folia.
export const SULCI = [
  'M 64 82 C 92 70 118 92 150 74',
  'M 58 118 C 86 106 112 128 146 112',
  'M 104 44 C 112 66 98 88 122 108',
  'M 140 40 C 146 60 136 84 156 100',
  'M 250 38 C 262 60 244 82 268 104',
  'M 284 48 C 292 72 302 90 296 112',
  'M 112 172 C 150 162 196 166 246 150',
  'M 148 196 C 190 188 238 188 292 178',
  'M 330 64 C 342 88 334 110 346 132',
  'M 318 140 C 330 152 324 168 336 176',
];
export const SYLVIAN = 'M 112 152 C 140 146 160 136 178 128 C 205 126 232 126 256 124';
export const FOLIA = [
  'M 272 206 C 300 196 330 196 350 206',
  'M 268 218 C 300 208 334 208 356 220',
  'M 270 230 C 300 222 330 222 352 232',
  'M 280 241 C 302 236 324 236 342 242',
];

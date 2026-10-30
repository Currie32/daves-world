// Zoom levels of the 3D explorer, from the whole body down to DNA.
//
// Each level is one 3D scene. `hotspots` are the clickable markers in that
// scene: `to` dives into another level, `concept` opens a topic page. The scene
// component decides where each hotspot sits (by its id). Text uses the same
// markup as concepts.js ([[concept]], [@cite], **bold**).

const levels = {
  body: {
    title: 'Body',
    scale: '≈ 1.7 m',
    blurb:
      'The adult brain weighs roughly 1.2–1.5 kg and holds about 86 billion neurons and a similar number of glial cells [@azevedo2009]. Click the brain to dive in.',
    hotspots: [
      { id: 'brain', label: 'Brain', to: 'brain' },
    ],
    topics: ['dementia', 'immune-system'],
    credit: '[@bodyparts3d]',
  },
  brain: {
    title: 'Brain',
    scale: '≈ 15 cm',
    parent: 'body',
    blurb:
      'Two cerebral hemispheres sit over the brainstem and cerebellum. Turn on the Alzheimer\'s overlay to watch tau tangles spread through the brain in Braak\'s order [@braak1991]: from the medial temporal lobe outward, sparing primary motor and visual areas until last.',
    hotspots: [
      { id: 'hippocampus', label: 'Hippocampus', to: 'hippocampus' },
      { id: 'cerebellum', label: 'Cerebellum', note: 'Coordinates movement. Largely spared by Alzheimer\'s tangles.' },
    ],
    topics: ['alzheimers', 'dementia'],
    braak: true,
    credit: '[@bodyparts3d]',
  },
  hippocampus: {
    title: 'Hippocampus',
    scale: '≈ 4 cm',
    parent: 'brain',
    blurb:
      'A curled strip of cortex on the inner side of each temporal lobe, essential for forming new memories [@scoville1957]. Beneath it lies the parahippocampal gyrus, whose front part is the entorhinal cortex, the first region to develop tau tangles [@braak1991].',
    hotspots: [
      { id: 'tissue', label: 'Zoom into CA1', to: 'tissue' },
      { id: 'entorhinal', label: 'Entorhinal cortex', concept: 'alzheimers', note: 'The front of the parahippocampal gyrus. Its layer II neurons feed the hippocampus, and it is where tau tangles first appear (Braak I–II).' },
      { id: 'amygdala', label: 'Amygdala', note: 'Emotional memory and fear. Reached by tangles in Braak stage III.' },
    ],
    topics: ['hippocampus', 'alzheimers'],
    credit: '[@bodyparts3d]',
  },
  tissue: {
    title: 'Brain tissue (CA1)',
    scale: '≈ 0.3 mm',
    parent: 'hippocampus',
    blurb:
      'A block of Alzheimer\'s hippocampus. Pyramidal neurons line up in a layer, with apical dendrites reaching upward. A capillary runs through, wrapped by astrocyte end-feet (the blood–brain barrier). Microglia patrol the space between. Amyloid plaques sit outside cells; tau tangles fill some neurons [@selkoe2016,hansen2018,abbott2010].',
    hotspots: [
      { id: 'neuron', label: 'Pyramidal neuron', to: 'neuron' },
      { id: 'plaque', label: 'Amyloid plaque', to: 'abeta' },
      { id: 'tangle', label: 'Tau tangle', to: 'microtubule' },
      { id: 'microglia', label: 'Microglia', concept: 'microglia' },
      { id: 'capillary', label: 'Capillary', concept: 'blood-brain-barrier' },
    ],
    topics: ['microglia', 'blood-brain-barrier', 'amyloid-beta', 'tau'],
    stylised: true,
  },
  neuron: {
    title: 'CA1 pyramidal neuron',
    scale: '≈ 0.5 mm tall',
    parent: 'tissue',
    blurb:
      'A real human CA1 pyramidal neuron, traced in 3D from a brain donor [@benavides2019] and shared through NeuroMorpho.Org [@ascoli2007]. Its dendrites (blue) collect input from thousands of synapses. The reconstruction includes only dendrites, so the axon here is drawn in schematically.',
    hotspots: [
      { id: 'synapse', label: 'Dendritic spine / synapse', to: 'synapse' },
      { id: 'axon', label: 'Inside the axon', to: 'microtubule' },
      { id: 'nucleus', label: 'Nucleus → DNA', to: 'chromosome' },
    ],
    topics: ['neuron', 'synapse'],
    credit: '[@benavides2019,ascoli2007]',
  },
  synapse: {
    title: 'Synapse',
    scale: '≈ 1 µm',
    parent: 'neuron',
    blurb:
      'An axon terminal meets a dendritic spine across a ~20 nm cleft. Vesicles fuse when Ca²⁺ rushes in, releasing transmitter onto receptors [@sudhof2013]. In Alzheimer\'s, soluble Aβ oligomers gather here and damage synapses [@spires2014].',
    hotspots: [
      { id: 'oligomer', label: 'Aβ oligomers', to: 'abeta' },
      { id: 'receptor', label: 'Receptors', concept: 'synapse' },
    ],
    topics: ['synapse', 'amyloid-beta'],
    stylised: true,
  },
  microtubule: {
    title: 'Microtubule and tau',
    scale: '≈ 100 nm',
    parent: 'neuron',
    blurb:
      'Inside the axon: a microtubule built from 13 protofilaments of α/β-tubulin, about 25 nm wide [@nogales1998,alberts]. Tau (purple) binds along its surface [@kellogg2018]. A kinesin motor walks cargo toward the synapse. Hyperphosphorylate tau and watch it let go [@wang2016].',
    hotspots: [
      { id: 'tau', label: 'Tau filament', to: 'tau' },
    ],
    topics: ['tau', 'neuron'],
    stylised: true,
  },
  abeta: {
    title: 'Amyloid-β fibril',
    scale: '≈ 10 nm',
    parent: 'tissue',
    pdb: '5OQV',
    blurb:
      'The atomic structure of an Aβ42 fibril solved by cryo-EM [@gremer2017]. Each colour is one Aβ peptide; they stack into a ribbon held together by β-sheet hydrogen bonds. Millions of these fibrils make up a plaque.',
    hotspots: [],
    topics: ['amyloid-beta', 'anti-amyloid-therapies'],
    credit: '[@gremer2017]',
  },
  tau: {
    title: 'Tau filament',
    scale: '≈ 10 nm',
    parent: 'microtubule',
    pdb: '5O3L',
    blurb:
      'A paired helical filament extracted from an Alzheimer\'s brain [@fitzpatrick2017]. Each tau molecule\'s core folds into a C shape and stacks with others. Bundles of these filaments form the tangles.',
    hotspots: [],
    topics: ['tau'],
    credit: '[@fitzpatrick2017]',
  },
  chromosome: {
    title: 'Chromosomes 21 and 17',
    scale: '≈ 1–3 µm (in mitosis)',
    parent: 'neuron',
    blurb:
      'Real banding patterns (GRCh38) from Ensembl [@ensembl2024]. **APP**, the gene for the amyloid precursor protein, sits on chromosome 21, which is why people with Down syndrome (three copies of chr21) develop amyloid pathology [@selkoe2016]. **MAPT**, the tau gene, sits on chromosome 17.',
    hotspots: [
      { id: 'APP', label: 'APP gene', to: 'dna-APP' },
      { id: 'MAPT', label: 'MAPT gene', to: 'dna-MAPT' },
    ],
    topics: ['amyloid-beta', 'tau'],
    credit: '[@ensembl2024]',
  },
  'dna-APP': {
    title: 'DNA: start of the APP gene',
    scale: '≈ 2 nm wide',
    parent: 'chromosome',
    gene: 'APP',
    blurb:
      'The double helix [@watson1953], showing the real first coding bases of APP from Ensembl [@ensembl2024]. Every three bases (a codon) encode one amino acid, so the protein begins M-L-P-G-L-A-L-L…',
    hotspots: [],
    topics: ['amyloid-beta'],
    credit: '[@ensembl2024]',
  },
  'dna-MAPT': {
    title: 'DNA: start of the MAPT (tau) gene',
    scale: '≈ 2 nm wide',
    parent: 'chromosome',
    gene: 'MAPT',
    blurb:
      'The double helix [@watson1953], showing the real first coding bases of MAPT from Ensembl [@ensembl2024]. Alternative splicing of MAPT produces six tau isoforms in the adult brain [@wang2016].',
    hotspots: [],
    topics: ['tau'],
    credit: '[@ensembl2024]',
  },
};

export default levels;

// Breadcrumb trail from the body down to a level.
export function trail(id) {
  const out = [];
  for (let cur = id; cur; cur = levels[cur]?.parent) out.unshift(cur);
  return out;
}

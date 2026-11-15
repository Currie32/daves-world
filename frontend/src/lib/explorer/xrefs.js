// Standard biomedical identifiers for explorer places and parts, so our data links to the wider
// ecosystem: UBERON (anatomy), CL (cell types), GO (cellular components and processes), ChEBI
// (molecules), MONDO (diseases), PR (proteins). Every id was checked against the EBI Ontology Lookup Service
// (https://www.ebi.ac.uk/ols4) by exact label match on 2026-11-10; the label is kept next to each id
// so a reader can verify it. Never add an id from memory — look it up.
//
// Keys are place ids or `placeId/partId`. Body-page ids (the atlas) share the same entries via `body`.

export const XREFS = {
  // places
  brain: [['UBERON:0000955', 'brain']],
  hippocampus: [['UBERON:0002421', 'hippocampal formation']],
  neurons: [['UBERON:0003881', 'CA1 field of hippocampus']],
  dendrite: [['GO:0030425', 'dendrite']],
  synapse: [['GO:0098978', 'glutamatergic synapse'], ['GO:0045202', 'synapse']],
  actionPotential: [['GO:0001508', 'action potential']],
  // a whole neuron: the cell type, and the hippocampal layers its parts sit in (every id looked up in the EBI OLS by exact label, 2026-11-12)
  neuron: [['CL:0000598', 'pyramidal neuron'], ['UBERON:0005371', 'hippocampus stratum oriens'], ['UBERON:0002313', 'hippocampus pyramidal layer'], ['UBERON:0005372', 'hippocampus stratum radiatum'], ['UBERON:0007640', 'hippocampus stratum lacunosum moleculare']],
  'neuron/soma': [['GO:0043025', 'neuronal cell body']],
  'neuron/nucleus': [['GO:0005634', 'nucleus']],
  'neuron/apical': [['GO:0097440', 'apical dendrite']],
  'neuron/oblique': [['GO:0030425', 'dendrite']],
  'neuron/tuft': [['GO:0097440', 'apical dendrite'], ['UBERON:0007640', 'hippocampus stratum lacunosum moleculare']],
  'neuron/basal': [['GO:0097441', 'basal dendrite']],
  'neuron/spines': [['GO:0043197', 'dendritic spine']],
  'neuron/ais': [['GO:0043194', 'axon initial segment']],
  'neuron/axon': [['GO:0030424', 'axon'], ['GO:0043203', 'axon hillock']],

  // brain
  'brain/frontal': [['UBERON:0016525', 'frontal lobe']],
  'brain/parietal': [['UBERON:0001872', 'parietal lobe']],
  'brain/temporal': [['UBERON:0001871', 'temporal lobe']],
  'brain/occipital': [['UBERON:0002021', 'occipital lobe']],
  'brain/cerebellum': [['UBERON:0002037', 'cerebellum']],
  'brain/brainstem': [['UBERON:0002298', 'brainstem']],
  'brain/hippocampus': [['UBERON:0002421', 'hippocampal formation']],
  'brain/entorhinal': [['UBERON:0002728', 'entorhinal cortex']],

  // hippocampus
  'hippocampus/dentate': [['UBERON:0001885', 'dentate gyrus of hippocampal formation']],
  'hippocampus/ca1': [['UBERON:0003881', 'CA1 field of hippocampus']],
  'hippocampus/subiculum': [['UBERON:0002191', 'subiculum']],
  // the realistic hippocampus (every id looked up in the EBI OLS by exact label, 2026-11-13; no standard term exists for the head, body or tail, nor for Schaffer collaterals, so none is given)
  'hippocampus/fimbria': [['UBERON:0002310', 'hippocampus fimbria'], ['UBERON:0000052', 'fornix of brain']],
  'hippocampus/alveus': [['UBERON:0007639', 'hippocampus alveus']],
  'hippocampus/so': [['UBERON:0005371', 'hippocampus stratum oriens']],
  'hippocampus/sp': [['UBERON:0002313', 'hippocampus pyramidal layer']],
  'hippocampus/sr': [['UBERON:0005372', 'hippocampus stratum radiatum']],
  'hippocampus/slm': [['UBERON:0007640', 'hippocampus stratum lacunosum moleculare']],
  'hippocampus/sulcus': [['UBERON:0002899', 'hippocampal sulcus']],
  'hippocampus/ca2': [['UBERON:0003882', 'CA2 field of hippocampus']],
  'hippocampus/ca3': [['UBERON:0003883', 'CA3 field of hippocampus']],
  'hippocampus/dml': [['UBERON:0004679', 'dentate gyrus molecular layer']],
  'hippocampus/gcl': [['UBERON:0005381', 'dentate gyrus granule cell layer']],
  'hippocampus/hilus': [['UBERON:0002136', 'hilus of dentate gyrus']],
  'hippocampus/entorhinal': [['UBERON:0002728', 'entorhinal cortex'], ['UBERON:0002973', 'parahippocampal gyrus']],
  'hippocampus/perforant': [['UBERON:0034931', 'perforant path']],
  'hippocampus/mossy': [['UBERON:2002210', 'mossy fiber']],

  // neurons
  'neurons/neuron': [['CL:0000598', 'pyramidal neuron']],
  'neurons/axon': [['GO:0030424', 'axon']],
  'neurons/astrocyte': [['CL:0000127', 'astrocyte']],
  'neurons/capillary': [['UBERON:0001982', 'capillary']],

  'dendrite/dendrite': [['GO:0030425', 'dendrite']],
  'dendrite/mushroom': [['GO:0043197', 'dendritic spine']],
  'dendrite/thin': [['GO:0043197', 'dendritic spine']],
  'dendrite/stubby': [['GO:0043197', 'dendritic spine']],
  'dendrite/axon': [['GO:0030424', 'axon']],
  'dendrite/bouton': [['GO:0043195', 'terminal bouton']],

  // synapse
  'synapse/bouton': [['GO:0043195', 'terminal bouton']],
  'synapse/azone': [['GO:0048786', 'presynaptic active zone']],
  'synapse/spine': [['GO:0043197', 'dendritic spine']],
  'synapse/psd': [['GO:0014069', 'postsynaptic density']],
  'synapse/cleft': [['GO:0043083', 'synaptic cleft']],
  'synapse/astro': [['CL:0000127', 'astrocyte']],
  'synapse/vesicles': [['GO:0008021', 'synaptic vesicle']],
  'synapse/snare': [['GO:0031201', 'SNARE complex']],
  'synapse/vgcc': [['GO:0005891', 'voltage-gated calcium channel complex']],
  'synapse/mito': [['GO:0005739', 'mitochondrion']],
  'synapse/ampa': [['GO:0032281', 'AMPA glutamate receptor complex']],
  'synapse/nmda': [['GO:0017146', 'NMDA selective glutamate receptor complex']],
  'synapse/nmdaIn': [['GO:0017146', 'NMDA selective glutamate receptor complex']],
  'synapse/dend': [['GO:0030425', 'dendrite']],
  'synapse/endo': [['GO:0005768', 'endosome']],
  'synapse/actin': [['GO:0005884', 'actin filament']],
  'synapse/mt': [['GO:0005874', 'microtubule']],
  'synapse/glu': [['CHEBI:14321', 'glutamate(1-)']],
  'synapse/ca': [['CHEBI:29108', 'calcium(2+)']],
  'synapse/na': [['CHEBI:29101', 'sodium(1+)']],
  'synapse/mg': [['CHEBI:18420', 'magnesium(2+)']],
  'synapse/abeta': [['CHEBI:64645', 'amyloid-beta']],
  'synapse/ap': [['GO:0001508', 'action potential']],

  // action potential
  'actionPotential/nav': [['GO:0001518', 'voltage-gated sodium channel complex']],
  'actionPotential/kv': [['GO:0008076', 'voltage-gated potassium channel complex']],
  'actionPotential/pump': [['GO:0005890', 'sodium:potassium-exchanging ATPase complex']],
  'actionPotential/na': [['CHEBI:29101', 'sodium(1+)']],
  'actionPotential/k': [['CHEBI:29103', 'potassium(1+)']],
  'actionPotential/axon': [['GO:0030424', 'axon']],
  'actionPotential/bilayer': [['GO:0005886', 'plasma membrane']],

  // inside a neuron (every id looked up in the EBI OLS by exact label, 2026-11-11; "Nissl body" and "perinuclear space" have no exact match, so none is given)
  neuronCell: [['CL:0000598', 'pyramidal neuron'], ['GO:0043025', 'neuronal cell body']],
  'neuronCell/membrane': [['GO:0005886', 'plasma membrane']],
  'neuronCell/apical': [['GO:0097440', 'apical dendrite']],
  'neuronCell/basal': [['GO:0097441', 'basal dendrite']],
  'neuronCell/axon': [['GO:0043203', 'axon hillock'], ['GO:0043194', 'axon initial segment']],
  'neuronCell/spines': [['GO:0043197', 'dendritic spine']],
  'neuronCell/nucleus': [['GO:0005634', 'nucleus']],
  'neuronCell/envelope': [['GO:0005635', 'nuclear envelope']],
  'neuronCell/pores': [['GO:0005643', 'nuclear pore']],
  'neuronCell/chromatin': [['GO:0000785', 'chromatin']],
  'neuronCell/nucleolus': [['GO:0005730', 'nucleolus']],
  'neuronCell/rer': [['GO:0005791', 'rough endoplasmic reticulum']],
  'neuronCell/ribosomes': [['GO:0005840', 'ribosome']],
  'neuronCell/ser': [['GO:0005790', 'smooth endoplasmic reticulum']],
  'neuronCell/golgi': [['GO:0005794', 'Golgi apparatus']],
  'neuronCell/vesicles': [['GO:0031982', 'vesicle'], ['GO:0030133', 'transport vesicle']],
  'neuronCell/mito': [['GO:0005739', 'mitochondrion']],
  'neuronCell/cristae': [['GO:0030061', 'mitochondrial crista']],
  'neuronCell/lyso': [['GO:0005764', 'lysosome']],
  'neuronCell/mt': [['GO:0005874', 'microtubule']],
  'neuronCell/nf': [['GO:0005883', 'neurofilament']],
  'neuronCell/cargo': [['GO:0030133', 'transport vesicle'], ['GO:0005871', 'kinesin complex']],

  // membrane (in progress)
  'membrane/chol': [['CHEBI:16113', 'cholesterol']],
  'membrane/pc': [['CHEBI:64482', 'phosphatidylcholine']],
  'membrane/ps': [['CHEBI:18303', 'phosphatidyl-L-serine']],
  'membrane/glyco': [['GO:0030112', 'glycocalyx']],
  'membrane/bilayer': [['GO:0005886', 'plasma membrane']],

  // AMPA receptor (every id looked up in the EBI OLS by exact label, 2026-11-10)
  ampa: [['GO:0032281', 'AMPA glutamate receptor complex'], ['GO:0004971', 'AMPA glutamate receptor activity'], ['GO:0099094', 'ligand-gated monoatomic cation channel activity']],
  'ampa/site': [['GO:0016595', 'glutamate binding']],
  'ampa/m3': [['GO:0022836', 'gated channel activity']],
  'ampa/m2': [['GO:0005261', 'monoatomic cation channel activity']],
  'ampa/tmd': [['GO:0034702', 'monoatomic ion channel complex']],
  'ampa/ctail': [['GO:0009898', 'cytoplasmic side of plasma membrane']],
  'ampa/tarp': [['PR:000004951', 'voltage-dependent calcium channel gamma-2 subunit']],
  'ampa/glu': [['CHEBI:29985', 'L-glutamate(1-)'], ['CHEBI:14321', 'glutamate(1-)']],
  'ampa/na': [['CHEBI:29101', 'sodium(1+)']],
  'ampa/k': [['CHEBI:29103', 'potassium(1+)']],
  'ampa/bilayer': [['GO:0005886', 'plasma membrane']],

  // disease layers and processes
  'layer/alzheimers': [['MONDO:0004975', 'Alzheimer disease']],
  'process/ltp': [['GO:0060291', 'long-term synaptic potentiation']],
};

export const PREFIX_URL = {
  UBERON: id => `http://purl.obolibrary.org/obo/${id.replace(':', '_')}`,
  CL: id => `http://purl.obolibrary.org/obo/${id.replace(':', '_')}`,
  GO: id => `http://purl.obolibrary.org/obo/${id.replace(':', '_')}`,
  CHEBI: id => `http://purl.obolibrary.org/obo/${id.replace(':', '_')}`,
  MONDO: id => `http://purl.obolibrary.org/obo/${id.replace(':', '_')}`,
  PR: id => `http://purl.obolibrary.org/obo/${id.replace(':', '_')}`,
};
export const xrefUrl = id => PREFIX_URL[id.split(':')[0]]?.(id) ?? null;
export const xrefsFor = (placeId, partId) => XREFS[partId ? `${placeId}/${partId}` : placeId] || [];

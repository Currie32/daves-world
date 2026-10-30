// The /science concept graph. Each concept is one page: a summary, one or
// more interactive visuals, and sections of text.
//
// Inline markup in paragraph strings:
//   [[id]] or [[id|label]]  link to another concept
//   [@key] or [@key1,key2]   cite sources.js entries (numbered per page)
//   **text**                 bold
//
// `buildsOn` lists the concepts to dig into to understand this one; the map
// draws those edges and each page lists them as "Dig deeper". `x`/`y` place the
// node on the 1000×720 concept map.

export const DOMAINS = {
  disease: { label: 'Disease', color: '#c0622f' },
  molecular: { label: 'Molecular biology', color: '#b0892a' },
  neuro: { label: 'Neuroscience', color: '#2f6db5' },
  immune: { label: 'Immunology', color: '#3a8f55' },
  drugs: { label: 'Drug development', color: '#7a5aa6' },
};

const concepts = [
  // ───────────────────────────── Dementia ─────────────────────────────
  {
    id: 'dementia',
    title: 'Dementia',
    domain: 'disease',
    x: 500, y: 60,
    buildsOn: ['alzheimers', 'anti-amyloid-therapies', 'hippocampus', 'synapse'],
    summary:
      'Not one disease but a syndrome: a decline in memory, thinking or behaviour severe enough to interfere with daily life, caused by many different diseases that damage the brain.',
    visuals: [{ type: 'DementiaTypes' }, { type: 'RiskFactors' }],
    sections: [
      {
        heading: 'A syndrome, not a disease',
        paragraphs: [
          '"Dementia" describes what is happening, not why. Clinically it means an acquired decline in one or more cognitive domains, such as memory, language, attention, executive function (planning, judgement), visuospatial skills or behaviour, that is bad enough to cost a person their independence. When the decline is measurable but people still manage daily life on their own, it is called **mild cognitive impairment (MCI)**.',
          'In 2021 about 57 million people worldwide were living with dementia, with nearly 10 million new cases every year. [[alzheimers|Alzheimer\'s disease]] is the most common cause, contributing to an estimated 60–70% of cases. [@who2025]',
        ],
      },
      {
        heading: 'Many diseases, a few shared themes',
        paragraphs: [
          'Most dementias are **proteinopathies**: a particular protein misfolds, sticks to copies of itself and accumulates in or around brain cells. Which protein, and where it accumulates, defines the disease. Alzheimer\'s involves [[amyloid-beta|amyloid-β]] and [[tau]]; dementia with Lewy bodies involves α-synuclein [@mckeith2017,tuttle2016]; frontotemporal dementia most often involves tau or a protein called TDP-43 [@rascovsky2011]. Vascular dementia is the exception: the damage comes from strokes and disease of the brain\'s small blood vessels [@obrien2015].',
          'In older people these processes frequently overlap. Someone diagnosed with Alzheimer\'s may also carry vascular damage or Lewy bodies, which is one reason modern criteria treat co-pathology as the expected case, not the exception [@jack2024].',
        ],
      },
      {
        heading: 'Where the damage is decides the symptoms',
        paragraphs: [
          'Different diseases attack different brain networks first, so they look different early on. Alzheimer\'s typically starts in the entorhinal cortex and [[hippocampus]], so the first sign is trouble forming new memories. Frontotemporal dementia hits the frontal and anterior temporal lobes, so personality, behaviour or language change first while memory is relatively spared [@rascovsky2011]. Lewy body dementia brings fluctuating attention, vivid visual hallucinations, REM sleep behaviour disorder and parkinsonism [@mckeith2017]. Vascular dementia often shows slowed thinking and poor executive function, sometimes worsening in steps after each stroke [@obrien2015].',
          'Underneath all of them, what most closely tracks cognitive decline is the loss of [[synapse|synapses]], the connections between neurons [@terry1991].',
        ],
      },
      {
        heading: 'Risk: a lot of it is modifiable',
        paragraphs: [
          'The biggest risk factor is age, and genes matter too: the APOE ε4 allele raises Alzheimer\'s risk in a dose-dependent way [@corder1993]. But the 2024 Lancet Commission estimated that **14 modifiable risk factors together account for about 45% of dementia cases** worldwide. The largest single contributors are hearing loss and high LDL cholesterol in midlife (about 7% each) [@livingston2024]. Explore them in the chart above.',
          'These are population attributable fractions: the share of cases that would theoretically disappear if a risk factor were eliminated. They assume the associations are causal, which is strongly supported for some factors (e.g. hypertension, education) and still debated for others [@livingston2024].',
        ],
      },
      {
        heading: 'Treatment',
        paragraphs: [
          'For decades the only drugs were symptomatic. Cholinesterase inhibitors (donepezil, rivastigmine, galantamine) boost the neurotransmitter acetylcholine at the [[synapse]], and memantine dampens excessive glutamate signalling. Neither changes the underlying disease [@alzassoc2024]. Since 2023, [[anti-amyloid-therapies|anti-amyloid antibodies]] have become the first approved treatments that modestly slow Alzheimer\'s itself, in its early stages [@vandyck2023,sims2023].',
        ],
      },
    ],
  },

  // ───────────────────────────── Alzheimer's ─────────────────────────────
  {
    id: 'alzheimers',
    title: "Alzheimer's disease",
    domain: 'disease',
    x: 360, y: 190,
    buildsOn: ['amyloid-beta', 'tau', 'hippocampus', 'microglia'],
    summary:
      'The most common cause of dementia. Amyloid-β plaques build up silently for decades, then tau tangles spread through the brain in a predictable order, and synapses and neurons are lost.',
    visuals: [{ type: 'BrainStages' }, { type: 'BiomarkerTimeline' }],
    sections: [
      {
        heading: 'Plaques and tangles',
        paragraphs: [
          'Alzheimer\'s disease is defined by two kinds of abnormal protein deposit. **Amyloid plaques** are extracellular clumps of the [[amyloid-beta|amyloid-β (Aβ)]] peptide. **Neurofibrillary tangles** are intracellular aggregates of the [[tau]] protein. Together with loss of synapses and neurons, and a strong reaction from the brain\'s immune cells, the [[microglia]], they make up the disease\'s pathology [@selkoe2016,heneka2015].',
          'Diagnosis used to require an autopsy, or rested on symptoms alone. The 2024 Alzheimer\'s Association criteria define the disease biologically: a positive amyloid PET scan, cerebrospinal fluid test or blood test (such as plasma p-tau217) establishes Alzheimer\'s disease even before symptoms appear [@jack2024].',
        ],
      },
      {
        heading: 'It starts decades before symptoms',
        paragraphs: [
          'Families with inherited, early-onset Alzheimer\'s made the timeline visible, because their age at onset is predictable. In the DIAN study, cerebrospinal fluid Aβ42 began falling about **25 years** before expected symptom onset (a sign that Aβ is being trapped in plaques). Amyloid deposits, rising CSF tau and brain shrinkage were detectable about 15 years before, reduced brain glucose metabolism and memory problems about 10 years before, and global cognitive impairment about 5 years before [@bateman2012].',
          'The "dynamic biomarker" model generalises this sequence: amyloid, then tau, then neurodegeneration, then symptoms [@jack2013]. Drag through the timeline above to see it unfold.',
        ],
      },
      {
        heading: 'Tau spreads in a predictable order',
        paragraphs: [
          'In 1991 Heiko and Eva Braak examined 83 brains and found that tangles appear in a stereotyped sequence. They start in the **transentorhinal and entorhinal cortex** (stages I–II), move into the [[hippocampus]] and limbic system (III–IV) and finally reach the neocortex (V–VI), with the primary sensory and motor areas affected last [@braak1991]. That order matches how symptoms progress: memory first, then language, reasoning and spatial skills, with movement and vision preserved until late.',
          'Amyloid follows a different, almost opposite route. Thal phases begin in the neocortex and move inward and downward to the hippocampus, deep grey matter, brainstem and cerebellum [@thal2002]. Use the toggle on the brain map to compare the two. The mismatch is a clue: amyloid accumulates broadly but tau tracks where neurons are actually dying and what symptoms people have [@spires2014].',
        ],
      },
      {
        heading: 'Genes',
        paragraphs: [
          'Fewer than 1% of cases are caused by dominant mutations in one of three genes: **APP** (the precursor of Aβ) or **PSEN1/PSEN2** (parts of the γ-secretase enzyme that cuts it). Every one of them increases the production of Aβ, or the proportion of the stickier Aβ42 form. This is the strongest evidence that amyloid can start the disease [@alzassoc2024,selkoe2016,hardy1992]. Conversely, a rare APP variant (A673T) that reduces Aβ production protects against Alzheimer\'s [@jonsson2012].',
          'For the common late-onset form, the biggest genetic factor is **APOE ε4**. Each copy raises risk and lowers the age of onset [@corder1993]. Variants in microglial genes such as **TREM2** also raise risk, implicating the immune system directly [@guerreiro2013,jonsson2013]; see [[microglia]].',
        ],
      },
    ],
  },

  // ───────────────────────────── Amyloid-β ─────────────────────────────
  {
    id: 'amyloid-beta',
    title: 'Amyloid-β',
    domain: 'molecular',
    x: 150, y: 330,
    buildsOn: ['neuron', 'synapse'],
    summary:
      'A small, sticky peptide cut out of a larger membrane protein. It is normally cleared, but when it accumulates it clumps into toxic oligomers and then plaques.',
    visuals: [
      { type: 'AppCleavage' },
      {
        type: 'Molecule',
        pdb: '5OQV',
        title: 'Aβ42 fibril (cryo-EM)',
        caption:
          'Cryo-EM structure of a fibril of full-length Aβ42 [@gremer2017]. Each colour is one Aβ molecule; they stack into flat, LS-shaped layers held together by β-sheet hydrogen bonds running along the fibril axis.',
        style: 'cartoon-chain',
      },
    ],
    sections: [
      {
        heading: 'Cut from a bigger protein',
        paragraphs: [
          'Aβ is not made directly. It is cut out of the **amyloid precursor protein (APP)**, a protein that spans the membrane of [[neuron|neurons]] and is abundant at [[synapse|synapses]]. Enzymes called secretases cut APP in one of two ways [@obrien2011]:',
          '**Non-amyloidogenic:** α-secretase (ADAM10) cuts *inside* the Aβ sequence, so no intact Aβ can form. Most APP is processed this way.',
          '**Amyloidogenic:** β-secretase (BACE1) cuts at the start of the Aβ sequence, then γ-secretase, a complex whose catalytic core is presenilin, cuts within the membrane. This releases Aβ peptides of 38–43 amino acids. Aβ40 is the most abundant; Aβ42, with two extra hydrophobic residues, is far more prone to aggregate [@obrien2011].',
          'Try both pathways in the diagram above.',
        ],
      },
      {
        heading: 'From monomer to plaque',
        paragraphs: [
          'Single Aβ molecules (monomers) are largely harmless. As concentration rises they assemble into **soluble oligomers** and **protofibrils**, then into long **fibrils** with a cross-β structure, which pack into plaques [@selkoe2016]. The 3D model above is one such fibril [@gremer2017].',
          'Plaques are the visible end-product, but the soluble oligomers and protofibrils are thought to be the most toxic to synapses [@selkoe2016,spires2014]. That matters for drug design: lecanemab was selected for binding protofibrils [@vandyck2023], while solanezumab, which binds monomers, failed [@doody2014]. See [[anti-amyloid-therapies]].',
        ],
      },
      {
        heading: 'The amyloid cascade hypothesis',
        paragraphs: [
          'In 1992 Hardy and Higgins proposed that Aβ accumulation is the initiating event, with tangles, synapse loss and neuron death following downstream [@hardy1992]. The evidence for this is mostly genetic. Every known causal mutation raises Aβ production, people with Down syndrome (an extra copy of APP on chromosome 21) almost all develop Alzheimer\'s pathology, and the protective A673T variant lowers Aβ [@selkoe2016,jonsson2012]. Antibodies that remove plaque modestly slow decline [@vandyck2023,sims2023].',
          'Critics point out that many older people have abundant plaques with no dementia, that plaque load correlates poorly with symptoms, and that decades of Aβ-lowering drugs failed [@kepp2023]. A common synthesis is that amyloid is the trigger, while [[tau]] and [[microglia|inflammation]] drive the damage once it is under way, so removing amyloid late helps only a little [@selkoe2016,spires2014].',
        ],
      },
      {
        heading: 'Clearance',
        paragraphs: [
          'The brain normally makes and clears Aβ every day. Clearance routes include breakdown by enzymes, engulfment by [[microglia]], and transport out across the [[blood-brain-barrier|blood–brain barrier]] by the receptor LRP1. In late-onset Alzheimer\'s, failure of clearance is thought to matter more than overproduction [@sweeney2018,hansen2018].',
        ],
      },
    ],
  },

  // ───────────────────────────── Tau ─────────────────────────────
  {
    id: 'tau',
    title: 'Tau',
    domain: 'molecular',
    x: 330, y: 340,
    buildsOn: ['neuron'],
    summary:
      'A protein that normally stabilises the microtubule "rails" inside axons. In Alzheimer\'s it becomes hyperphosphorylated, lets go, and folds into tangles that spread from neuron to neuron.',
    visuals: [
      { type: 'TauMicrotubule' },
      {
        type: 'Molecule',
        pdb: '5O3L',
        title: "Tau paired helical filament from an Alzheimer's brain",
        caption:
          "Cryo-EM structure of tau filaments extracted from the brain of a person who died with Alzheimer's [@fitzpatrick2017]. Each tau molecule's core (residues ~306–378) folds into a C shape, and the molecules stack into a helical filament.",
        style: 'cartoon-chain',
      },
    ],
    sections: [
      {
        heading: 'Normal job: holding the rails together',
        paragraphs: [
          'Axons can be up to a metre long, and almost everything they need (mitochondria, vesicles, proteins) is made in the cell body and carried along **microtubules** by motor proteins. Tau, encoded by the MAPT gene, is a microtubule-associated protein concentrated in axons. Its repeat domains bind along the microtubule surface, promoting assembly and stability [@wang2016]. Cryo-EM shows tau lying lengthwise along the microtubule protofilaments, like a staple across the tubulin subunits [@kellogg2018].',
          'Alternative splicing produces six tau isoforms in the adult human brain, with either three or four microtubule-binding repeats (3R or 4R) [@wang2016].',
        ],
      },
      {
        heading: 'What goes wrong',
        paragraphs: [
          'Tau\'s grip on microtubules is tuned by phosphorylation: kinases add phosphate groups to loosen it and phosphatases remove them. Tau has around 85 potential phosphorylation sites. In Alzheimer\'s it is **hyperphosphorylated**, carrying several times the normal amount of phosphate [@wang2016]. It detaches, moves out of the axon into the cell body and dendrites, and self-assembles into **paired helical filaments**, which bundle into neurofibrillary tangles.',
          'Move the slider above to watch this happen: as phosphorylation rises, tau lets go, the microtubule falls apart and cargo transport stops. The 3D model is the real filament core from an Alzheimer\'s brain [@fitzpatrick2017].',
        ],
      },
      {
        heading: 'Prion-like spread',
        paragraphs: [
          'Misfolded tau can act as a template that converts normal tau into the misfolded shape. Aggregates released by one neuron can be taken up by connected neurons, so pathology spreads along neural circuits [@wang2016]. This helps explain why [[alzheimers|Braak staging]] follows anatomical connections, from the entorhinal cortex into the [[hippocampus]] and outward [@braak1991].',
        ],
      },
      {
        heading: 'Why tau matters clinically',
        paragraphs: [
          'Tangle burden and its spread track neuron loss and cognitive symptoms much better than amyloid plaque load. Amyloid and tau also appear to amplify each other\'s toxicity at [[synapse|synapses]] [@spires2014]. Tau tangles also define other diseases, the "tauopathies", including some forms of frontotemporal dementia [@rascovsky2011]. Phosphorylated tau species such as p-tau217 can now be measured in blood as a diagnostic biomarker [@jack2024].',
        ],
      },
    ],
  },

  // ───────────────────────────── Hippocampus ─────────────────────────────
  {
    id: 'hippocampus',
    title: 'Hippocampus',
    domain: 'neuro',
    x: 520, y: 340,
    buildsOn: ['neuron', 'synapse'],
    summary:
      'A seahorse-shaped structure deep in each temporal lobe that turns experiences into lasting memories. It is also one of the first places Alzheimer\'s strikes.',
    visuals: [{ type: 'HippocampusCircuit' }],
    sections: [
      {
        heading: 'Where it is',
        paragraphs: [
          'The hippocampus is a curved strip of cortex folded into the medial (inner) side of each temporal lobe, part of the limbic system. Its main gateway is the **entorhinal cortex**, which funnels in highly processed information from the rest of the cortex and sends the hippocampus\'s output back out [@purves].',
        ],
      },
      {
        heading: 'Patient H.M. and memory systems',
        paragraphs: [
          'In 1953 a young man known as H.M. had most of both medial temporal lobes removed to treat severe epilepsy. Afterwards he could no longer form new long-term memories of facts or events (**anterograde amnesia**), yet his intelligence, his older memories and his ability to learn new motor skills were intact [@scoville1957].',
          'His case showed that memory is not one thing. **Declarative** memory (facts and events) depends on the hippocampus and medial temporal lobe; **non-declarative** memory (skills, habits, priming) relies on other systems such as the basal ganglia and cerebellum [@squire2004].',
        ],
      },
      {
        heading: 'The circuit',
        paragraphs: [
          'Information flows through a largely one-way loop (click each stage in the diagram). Entorhinal cortex layer II neurons send the **perforant path** to the dentate gyrus. Dentate granule cells send **mossy fibres** to CA3. CA3 sends **Schaffer collaterals** to CA1, and CA1 projects to the subiculum and back to the entorhinal cortex [@purves]. The CA3→CA1 [[synapse]] is where long-term potentiation, the main cellular model of learning, is most studied [@purves].',
          'The hippocampus also builds maps of space. **Place cells** in the hippocampus fire when an animal is in a particular location [@okeefe1971], and **grid cells** in the entorhinal cortex fire in a repeating triangular lattice across the environment [@hafting2005]. These discoveries shared the 2014 Nobel Prize.',
        ],
      },
      {
        heading: 'Ground zero for Alzheimer\'s',
        paragraphs: [
          'The very first [[tau]] tangles appear in the transentorhinal and entorhinal cortex (Braak stages I–II) [@braak1991]. In people with only very mild Alzheimer\'s, about 60% of entorhinal layer II neurons, the cells that feed the perforant path, are already gone [@gomezisla1996]. Losing the input to the hippocampus explains the classic early symptoms: forgetting recent conversations and appointments, repeating questions and getting lost in unfamiliar places. Hippocampal shrinkage on MRI is one of the earliest structural signs of [[alzheimers|the disease]] [@jack2013].',
        ],
      },
    ],
  },

  // ───────────────────────────── Neuron ─────────────────────────────
  {
    id: 'neuron',
    title: 'Neuron',
    domain: 'neuro',
    x: 280, y: 620,
    buildsOn: [],
    summary:
      "The brain's signalling cell. It collects inputs on its dendrites, adds them up in the cell body, and fires an all-or-nothing electrical spike down its axon.",
    visuals: [{ type: 'NeuronFire' }],
    sections: [
      {
        heading: 'Parts of a neuron',
        paragraphs: [
          'The human brain has about 86 billion neurons and a similar number of non-neuronal (glial) cells [@azevedo2009]. A typical neuron has **dendrites** that receive inputs, a **soma** (cell body) containing the nucleus, and a single **axon** that carries output, sometimes over long distances. The axon begins at the **axon initial segment**, where spikes are triggered, and ends in **terminals** that form [[synapse|synapses]] onto other cells [@purves].',
          'Many axons are wrapped in **myelin**, layers of insulating membrane made in the brain by oligodendrocytes. The myelin is interrupted at regular gaps called **nodes of Ranvier** [@purves].',
        ],
      },
      {
        heading: 'Resting potential and the action potential',
        paragraphs: [
          'The sodium–potassium pump keeps Na⁺ high outside the cell and K⁺ high inside. Because the resting membrane leaks mainly K⁺, the inside sits at about **−70 mV** relative to the outside [@purves].',
          'When inputs depolarise the initial segment past a threshold (around −55 mV), voltage-gated Na⁺ channels snap open and Na⁺ rushes in, driving the membrane to about +40 mV within a millisecond. The Na⁺ channels then inactivate and voltage-gated K⁺ channels open, repolarising the membrane and briefly overshooting below rest. During the following **refractory period** the neuron cannot fire again, which keeps the spike travelling in one direction. Hodgkin and Huxley worked out this mechanism in the squid giant axon [@hodgkin1952].',
        ],
      },
      {
        heading: 'Myelin and speed',
        paragraphs: [
          'In an unmyelinated axon the spike has to regenerate continuously along the membrane, which is slow (around 0.5–2 m/s). Myelin stops current leaking out, so the signal jumps from node to node (**saltatory conduction**) at up to about 100+ m/s [@purves]. Toggle myelin in the visual to compare.',
        ],
      },
      {
        heading: 'Why neurons are vulnerable',
        paragraphs: [
          'Most neurons are never replaced. They are as old as you are, so damage accumulates. Their enormous axons depend on constant transport along microtubules held together by [[tau]], and they have high energy demands [@wang2016,purves]. That combination makes them sensitive to the slow protein aggregation seen in [[dementia]].',
        ],
      },
    ],
  },

  // ───────────────────────────── Synapse ─────────────────────────────
  {
    id: 'synapse',
    title: 'Synapse',
    domain: 'neuro',
    x: 330, y: 480,
    buildsOn: ['neuron'],
    summary:
      'The junction where one neuron talks to the next. An electrical spike becomes a chemical message, then electrical again, in about a millisecond.',
    visuals: [
      { type: 'SynapseSim' },
      {
        type: 'Molecule',
        pdb: '4EY7',
        title: 'Acetylcholinesterase holding donepezil',
        caption:
          "Human acetylcholinesterase, the enzyme that breaks down acetylcholine in the synaptic cleft, with the Alzheimer's drug donepezil (shown as sticks) wedged in its active-site gorge [@cheung2012].",
        style: 'cartoon-ligand',
      },
    ],
    sections: [
      {
        heading: 'Electrical → chemical → electrical',
        paragraphs: [
          'When an action potential reaches the axon terminal it opens **voltage-gated Ca²⁺ channels**. Calcium flooding in is detected by synaptotagmin, which triggers SNARE proteins to fuse **synaptic vesicles** with the membrane. Each vesicle releases thousands of neurotransmitter molecules into the ~20 nm synaptic cleft, all within a fraction of a millisecond of Ca²⁺ entry [@sudhof2013].',
          'The transmitter diffuses across and binds **receptors** on the postsynaptic membrane. Ionotropic receptors are themselves ion channels, so they produce an excitatory or inhibitory postsynaptic potential (EPSP/IPSP) almost instantly. The signal is ended by **reuptake** transporters or **enzymes**, such as acetylcholinesterase for acetylcholine [@purves]. Fire the synapse in the simulation above.',
        ],
      },
      {
        heading: 'Excitation, inhibition and learning',
        paragraphs: [
          'Glutamate is the main excitatory transmitter (acting through AMPA and NMDA receptors) and GABA the main inhibitory one. The NMDA receptor only opens when glutamate is bound *and* the postsynaptic cell is already depolarised. That makes it a coincidence detector, and the Ca²⁺ it lets in can trigger **long-term potentiation (LTP)**, a lasting strengthening of the synapse thought to underlie learning, especially in the [[hippocampus]] [@purves].',
        ],
      },
      {
        heading: "Synapses in Alzheimer's",
        paragraphs: [
          'In a classic study, the density of synapses in the cortex correlated with cognitive scores far better than plaques or tangles did [@terry1991]. Soluble [[amyloid-beta|Aβ]] oligomers and [[tau]] both accumulate at synapses and impair them [@spires2014], and in mouse models [[microglia]] remove complement-tagged synapses early in the disease [@hong2016].',
          'Cholinergic neurons projecting from the basal forebrain are hit hard in Alzheimer\'s. **Cholinesterase inhibitors** such as donepezil block the enzyme that clears acetylcholine, so each release lasts longer. Toggle the drug in the simulation to see it. The 3D model shows donepezil bound inside the enzyme [@cheung2012]. These drugs help symptoms modestly but don\'t slow the disease [@alzassoc2024].',
        ],
      },
    ],
  },

  // ───────────────────────────── Immune system ─────────────────────────────
  {
    id: 'immune-system',
    title: 'Immune system',
    domain: 'immune',
    x: 760, y: 620,
    buildsOn: [],
    summary:
      'Two cooperating defence systems: a fast, generic innate response that acts within hours, and a slower adaptive response that learns the specific invader and remembers it.',
    visuals: [{ type: 'ImmuneTimeline' }],
    sections: [
      {
        heading: 'Innate immunity: fast and generic',
        paragraphs: [
          'The first line of defence is physical and chemical barriers (skin, mucus, stomach acid). Beyond these, innate immune cells recognise molecular patterns shared by whole classes of microbes, such as bacterial cell-wall components and viral RNA, using **pattern-recognition receptors** like the Toll-like receptors [@janeway,chaplin2010].',
          'Key players are **neutrophils** and **macrophages** (phagocytes that engulf and kill microbes), **natural killer cells** (kill infected or stressed cells), the **complement** system (blood proteins that tag microbes and punch holes in them) and **dendritic cells**, which link innate to adaptive immunity. Innate responses start within minutes to hours and cause inflammation: heat, redness, swelling and pain [@janeway].',
        ],
      },
      {
        heading: 'Adaptive immunity: slow, specific, with memory',
        paragraphs: [
          '**B cells** and **T cells** each carry a unique receptor generated by randomly recombining gene segments (V(D)J recombination), so the body holds millions to billions of different specificities before it has ever seen a pathogen [@janeway].',
          'Dendritic cells carry fragments of the invader to lymph nodes and present them on **MHC** molecules. The rare T cells whose receptors match are activated and multiply (**clonal selection and expansion**). **Helper T cells (CD4⁺)** coordinate the response, **cytotoxic T cells (CD8⁺)** kill infected cells, and B cells, with T-cell help, become plasma cells that secrete [[antibodies]] [@janeway,chaplin2010]. This takes days, peaking roughly one to two weeks after first exposure.',
        ],
      },
      {
        heading: 'Memory and vaccines',
        paragraphs: [
          'After an infection, long-lived memory B and T cells remain. On re-exposure the response is faster, bigger and made of higher-affinity antibodies, often clearing the pathogen before symptoms appear. Vaccines work by creating this memory without the disease [@janeway]. Use the "second exposure" toggle above to compare primary and secondary responses.',
        ],
      },
      {
        heading: 'The brain and the immune system',
        paragraphs: [
          'The brain was long called "immune privileged" because the [[blood-brain-barrier|blood–brain barrier]] keeps most immune cells and antibodies out. That picture has softened: lymphatic vessels in the meninges drain brain fluid and immune cells to lymph nodes [@louveau2015], and the brain has its own resident innate immune cells, the [[microglia]] [@ginhoux2010]. Innate immune activation is now seen as a core part of Alzheimer\'s disease, not just a reaction to it [@heneka2015].',
        ],
      },
    ],
  },

  // ───────────────────────────── Antibodies ─────────────────────────────
  {
    id: 'antibodies',
    title: 'Antibodies',
    domain: 'immune',
    x: 860, y: 480,
    buildsOn: ['immune-system'],
    summary:
      'Y-shaped proteins made by B cells. The two arms grab one specific target; the stem tells the rest of the immune system what to do with it.',
    visuals: [
      { type: 'AntibodyDiagram' },
      {
        type: 'Molecule',
        pdb: '1IGT',
        title: 'An intact IgG antibody',
        caption:
          'X-ray structure of a complete mouse IgG2a antibody [@harris1997]. Two heavy chains and two light chains are coloured separately; you can see the two Fab arms and the Fc stem, joined by a flexible hinge (so the Y is lopsided).',
        style: 'cartoon-chain',
      },
    ],
    sections: [
      {
        heading: 'Structure',
        paragraphs: [
          'An IgG antibody (~150 kDa) is built from **two identical heavy chains** and **two identical light chains** held together by disulfide bonds. Each chain is a string of immunoglobulin domains. The domains at the tips of the arms are **variable** (they differ between antibodies); the rest are **constant** [@janeway].',
          'The two arms are the **Fab** regions (fragment, antigen-binding). At their tips, three hypervariable loops from the heavy chain and three from the light chain, the **complementarity-determining regions (CDRs)**, form the binding surface. The stem is the **Fc** region (fragment, crystallisable), joined to the arms by a flexible **hinge** [@janeway]. Click each part in the diagram, then rotate the real structure [@harris1997].',
        ],
      },
      {
        heading: 'Where the diversity comes from',
        paragraphs: [
          'Each developing B cell randomly assembles its heavy-chain variable region from V, D and J gene segments and its light chain from V and J, with extra random nucleotides added at the joins. After activation, B cells in lymph-node germinal centres mutate their variable regions (**somatic hypermutation**), and those that bind antigen best are selected (**affinity maturation**) [@janeway].',
        ],
      },
      {
        heading: 'Classes',
        paragraphs: [
          'The heavy-chain constant region defines the class. **IgM** is made first and forms pentamers; **IgG** dominates in blood and tissue, crosses the placenta and lasts weeks; **IgA** protects mucosal surfaces as a dimer; **IgE** triggers mast cells in allergy and anti-parasite responses; **IgD** sits on naive B cells [@janeway].',
        ],
      },
      {
        heading: 'What antibodies actually do',
        paragraphs: [
          'An antibody rarely destroys anything itself. It **neutralises** (blocks a toxin or virus from binding its target), **opsonises** (coats a target so phagocytes with Fc receptors recognise and engulf it) and **activates complement** [@janeway].',
          'Opsonisation is how [[anti-amyloid-therapies|anti-amyloid drugs]] work. The antibody binds amyloid with its Fab arms and its Fc stem recruits [[microglia]] to clear the plaque [@sevigny2016]. Making antibodies into drugs is covered in [[monoclonal-antibodies]].',
        ],
      },
    ],
  },

  // ───────────────────────────── Microglia ─────────────────────────────
  {
    id: 'microglia',
    title: 'Microglia',
    domain: 'immune',
    x: 700, y: 340,
    buildsOn: ['immune-system', 'synapse'],
    summary:
      "The brain's resident immune cells. They constantly survey their territory, prune synapses and eat debris, and many Alzheimer's risk genes act through them.",
    visuals: [{ type: 'MicrogliaScene' }],
    sections: [
      {
        heading: 'Macrophages that moved in early',
        paragraphs: [
          'Microglia are the brain\'s own macrophages. Unlike most immune cells, they don\'t come from the bone marrow: they descend from primitive macrophages in the embryonic yolk sac that colonise the brain before birth and then renew themselves for life [@ginhoux2010].',
        ],
      },
      {
        heading: 'Constant surveillance',
        paragraphs: [
          '"Resting" microglia turn out to be anything but. Imaging in living mice showed their fine processes constantly extending and retracting, sampling the entire brain tissue every few hours and converging within minutes on a site of injury [@nimmerjahn2005].',
        ],
      },
      {
        heading: 'Gardeners of synapses',
        paragraphs: [
          'During development the brain makes far more [[synapse|synapses]] than it keeps. Weak synapses get tagged with **complement** proteins (C1q, C3), the same tags the [[immune-system|innate immune system]] puts on bacteria, and microglia with complement receptors engulf them [@schafer2012]. In Alzheimer\'s mouse models this pruning program switches back on early, before plaques form, and removes healthy synapses [@hong2016].',
        ],
      },
      {
        heading: 'Microglia and plaques',
        paragraphs: [
          'Microglia cluster around [[amyloid-beta|amyloid]] plaques, wall them off and try to engulf them. In response they switch on a "disease-associated microglia" (DAM) gene program, which depends on the receptor **TREM2** [@kerenshaul2017]. People carrying the TREM2 R47H variant, which weakens this response, have roughly two- to four-fold higher Alzheimer\'s risk [@guerreiro2013,jonsson2013]. Toggle it in the scene above.',
          'Microglia are double-edged. Chronically activated microglia release inflammatory cytokines and can harm neurons [@heneka2015,hansen2018]. They are also how [[anti-amyloid-therapies|anti-amyloid antibodies]] work: the antibody tags the plaque and microglial Fc receptors drive its removal [@sevigny2016].',
        ],
      },
    ],
  },

  // ───────────────────────────── Blood–brain barrier ─────────────────────────────
  {
    id: 'blood-brain-barrier',
    title: 'Blood–brain barrier',
    domain: 'neuro',
    x: 560, y: 500,
    buildsOn: ['neuron'],
    summary:
      "A seal of tightly joined cells lining the brain's blood vessels. It protects neurons from toxins and pathogens, and it also blocks about 98% of small-molecule drugs and almost all antibodies.",
    visuals: [{ type: 'BBBCrossing' }],
    sections: [
      {
        heading: 'Structure',
        paragraphs: [
          'In most of the body, capillary walls have gaps that let small molecules leak out. In the brain the endothelial cells lining capillaries are sealed together by **tight junctions** (proteins such as claudin-5 and occludin), have no gaps and do very little vesicular transport. They are wrapped by **pericytes** and the end-feet of **astrocytes**. Together with neurons this assembly is called the neurovascular unit [@abbott2010].',
        ],
      },
      {
        heading: 'What gets through',
        paragraphs: [
          'Small, fat-soluble molecules (under about 400–500 Da, with few hydrogen bonds) can diffuse straight through the cell membranes: oxygen, CO₂, ethanol, caffeine, nicotine. Essential nutrients that are water-soluble need dedicated **transporters**, such as GLUT1 for glucose and LAT1 for large amino acids. Many other molecules are actively pumped back out by efflux pumps like **P-glycoprotein** [@abbott2010].',
          'This is a huge problem for drug development. Pardridge estimated that about 98% of small-molecule drugs and nearly 100% of large-molecule drugs don\'t cross [@pardridge2005]. Try sending different molecules across in the visual. Parkinson\'s therapy uses a workaround: dopamine itself can\'t cross, but its precursor L-DOPA rides LAT1 in.',
        ],
      },
      {
        heading: 'Antibodies and the barrier',
        paragraphs: [
          'Antibodies are large (~150 kDa) and only about **0.1%** of circulating antibody reaches the brain [@pardridge2005,bbb_shuttle2020]. That is why [[anti-amyloid-therapies|anti-amyloid antibodies]] are given as large intravenous doses. Newer "brain shuttle" designs add a binding site for the transferrin receptor, which the barrier uses to import iron, so the antibody is carried across by receptor-mediated transcytosis [@bbb_shuttle2020].',
        ],
      },
      {
        heading: "The barrier in Alzheimer's",
        paragraphs: [
          'The barrier is not just a passive wall. It actively exports [[amyloid-beta|Aβ]] from the brain via the LRP1 receptor, and in Alzheimer\'s it breaks down: pericytes are lost, the barrier leaks, and Aβ clearance falls [@sweeney2018]. Amyloid also builds up in vessel walls (cerebral amyloid angiopathy), which is linked to the swelling and microbleeds (ARIA) seen with antibody treatment [@salloway2022].',
        ],
      },
    ],
  },

  // ───────────────────────────── Monoclonal antibodies ─────────────────────────────
  {
    id: 'monoclonal-antibodies',
    title: 'Monoclonal antibodies',
    domain: 'drugs',
    x: 880, y: 330,
    buildsOn: ['antibodies'],
    summary:
      "Identical antibodies made from a single B-cell clone and engineered to hit one target. They have become one of the biggest classes of medicine, including the first drugs that slow Alzheimer's.",
    visuals: [{ type: 'MabEvolution' }],
    sections: [
      {
        heading: 'From polyclonal to monoclonal',
        paragraphs: [
          'An immune response produces a mix of [[antibodies]] from many different B cells (polyclonal), each recognising a different part of the target. For a medicine you want one antibody, identical in every molecule. But a single B cell dies in culture after a few divisions.',
          'In 1975 Köhler and Milstein solved this by fusing antibody-producing mouse B cells with immortal myeloma (cancer) cells. The resulting **hybridomas** grow indefinitely, and each one secretes a single antibody of chosen specificity [@kohler1975]. They shared the 1984 Nobel Prize.',
        ],
      },
      {
        heading: 'Making them human',
        paragraphs: [
          'Mouse antibodies given to people are recognised as foreign. Patients make antibodies against them, which clear the drug and cause reactions. Antibody engineering progressively replaced mouse sequence with human sequence. **Chimeric** antibodies keep the mouse variable domains on human constant regions. **Humanised** antibodies keep only the mouse CDR loops grafted into a human framework. **Fully human** antibodies come from phage display, transgenic mice with human antibody genes, or human B cells directly [@lu2020]. Step through the evolution above.',
          'The names encoded this history: -**o**mab (mouse), -**xi**mab (chimeric), -**zu**mab (humanised), -**u**mab (human) [@whoInn]. Lecanemab and donanemab are humanised antibodies [@vandyck2023,sims2023]; aducanumab is fully human, cloned from B cells of cognitively healthy elderly people [@sevigny2016].',
        ],
      },
      {
        heading: 'Why they behave like they do',
        paragraphs: [
          'Antibodies are proteins, so they would be digested if swallowed and must be injected or infused. Their Fc region binds the recycling receptor FcRn, rescuing them from breakdown, so IgG drugs typically last weeks in the body and can be dosed every few weeks [@lu2020]. Their size is also why so little crosses the [[blood-brain-barrier|blood–brain barrier]] [@pardridge2005].',
        ],
      },
    ],
  },

  // ───────────────────────────── Anti-amyloid therapies ─────────────────────────────
  {
    id: 'anti-amyloid-therapies',
    title: 'Anti-amyloid therapies',
    domain: 'drugs',
    x: 700, y: 190,
    buildsOn: ['monoclonal-antibodies', 'amyloid-beta', 'blood-brain-barrier', 'microglia'],
    summary:
      'Twenty years of failed attempts to lower amyloid-β, followed by the first antibodies that clear plaques and modestly slow decline, at the cost of a risk of brain swelling and bleeding.',
    visuals: [
      { type: 'DrugTimeline' },
      { type: 'TrialEffect' },
      {
        type: 'Molecule',
        pdb: '6CO3',
        title: 'Aducanumab gripping an Aβ fragment',
        caption:
          'Crystal structure of the antigen-binding fragment (Fab) of aducanumab with a short Aβ peptide (residues 2–7, shown as sticks) lying in a shallow groove between its heavy and light chains. The weak, shallow grip is why aducanumab binds aggregated Aβ, which offers many copies at once, far more strongly than single monomers [@arndt2018].',
        style: 'cartoon-ligand-peptide',
      },
    ],
    sections: [
      {
        heading: 'Two decades of failure',
        paragraphs: [
          'Between 2002 and 2012, 99.6% of Alzheimer\'s drug candidates failed [@cummings2014]. Many targeted [[amyloid-beta|Aβ]] directly. **Semagacestat**, a γ-secretase inhibitor, worsened cognition and raised skin-cancer risk, probably because γ-secretase cuts many other proteins too [@doody2013]. **Verubecestat**, a BACE1 inhibitor, cut Aβ production but gave no benefit [@egan2018]. The antibody **bapineuzumab** failed [@salloway2014], and **solanezumab**, which binds soluble monomers, failed in mild-to-moderate disease [@doody2014] and again in people with amyloid but no symptoms [@sperling2023]. **Gantenerumab** removed less plaque than hoped and also failed [@bateman2023].',
          'In hindsight the lessons were: treat earlier, confirm that participants actually have amyloid, target aggregated forms rather than monomers, and remove a lot of plaque [@selkoe2016,kepp2023]. Click through the timeline above.',
        ],
      },
      {
        heading: 'Aducanumab: the controversial first',
        paragraphs: [
          'Aducanumab selectively binds aggregated Aβ [@arndt2018] and cleared plaque in a dose-dependent way [@sevigny2016]. Its two phase 3 trials were stopped for futility in 2019; reanalysis with more data found that one (EMERGE) met its endpoint and the other (ENGAGE) did not [@buddhaeberlein2022]. The FDA nonetheless granted **accelerated approval** in June 2021 based on plaque reduction, a decision widely criticised. The approval was withdrawn in November 2024 [@fdaWithdrawn].',
        ],
      },
      {
        heading: 'Lecanemab and donanemab',
        paragraphs: [
          '**Lecanemab** preferentially binds soluble Aβ protofibrils. In the CLARITY AD trial (1,795 people with early Alzheimer\'s, 18 months), the CDR-SB score worsened by 1.21 points on lecanemab versus 1.66 on placebo, a 27% slowing [@vandyck2023]. It received traditional FDA approval in July 2023 [@fdaLeqembi2023].',
          '**Donanemab** targets a modified form of Aβ (with a pyroglutamate at position 3) found only in established plaques. In TRAILBLAZER-ALZ 2 (1,736 people, 76 weeks), decline slowed by about 35% on the iADRS scale in people with low or intermediate tau. Dosing stopped once plaque was cleared, which happened for many participants within a year [@sims2023,mintun2021]. It was approved by the FDA in July 2024 [@fdaKisunla2024].',
        ],
      },
      {
        heading: 'ARIA: the main risk',
        paragraphs: [
          '**Amyloid-related imaging abnormalities** are brain swelling (ARIA-E, for edema) or small bleeds (ARIA-H, for hemosiderin) seen on MRI. They are usually silent, but are sometimes serious or fatal. ARIA-E occurred in 12.6% on lecanemab versus 1.7% on placebo [@vandyck2023], in 24.0% on donanemab versus 2.1% [@sims2023], and in about 35% on high-dose aducanumab [@salloway2022]. Risk is highest in APOE ε4 carriers, especially those with two copies, and is thought to involve clearing amyloid from blood-vessel walls [@salloway2022]. Patients need regular MRI monitoring.',
        ],
      },
      {
        heading: 'How big is the benefit?',
        paragraphs: [
          'A 0.45-point difference on the 18-point CDR-SB scale is statistically clear. Whether it is clinically meaningful is debated: it amounts to delaying progression by several months over 18 months [@vandyck2023,kepp2023]. The "Effect size" chart above puts it in proportion. Hopes now rest on treating earlier, before symptoms, and on getting more antibody into the brain with [[blood-brain-barrier|brain-shuttle]] designs [@bbb_shuttle2020].',
        ],
      },
    ],
  },
];

export default concepts;

export const conceptById = Object.fromEntries(concepts.map(c => [c.id, c]));

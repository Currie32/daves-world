import { lazy } from 'react';
import DementiaTypes from './DementiaTypes';
import RiskFactors from './RiskFactors';
import BrainStages from './BrainStages';
import BiomarkerTimeline from './BiomarkerTimeline';
import AppCleavage from './AppCleavage';
import TauMicrotubule from './TauMicrotubule';
import HippocampusCircuit from './HippocampusCircuit';
import NeuronFire from './NeuronFire';
import SynapseSim from './SynapseSim';
import ImmuneTimeline from './ImmuneTimeline';
import AntibodyDiagram from './AntibodyDiagram';
import MicrogliaScene from './MicrogliaScene';
import BBBCrossing from './BBBCrossing';
import MabEvolution from './MabEvolution';
import DrugTimeline from './DrugTimeline';
import TrialEffect from './TrialEffect';

// type (as used in concepts.js) → { Component, cites }. `cites` lists the
// sources a visual references so the page can number them.
export const VISUALS = {
  BBBCrossing: { Component: BBBCrossing, cites: ['abbott2010', 'pardridge2005', 'bbb_shuttle2020'] },
  MicrogliaScene: { Component: MicrogliaScene, cites: ['nimmerjahn2005', 'ginhoux2010', 'schafer2012', 'hong2016', 'kerenshaul2017', 'hansen2018', 'guerreiro2013', 'jonsson2013', 'sevigny2016', 'heneka2015'] },
  BiomarkerTimeline: { Component: BiomarkerTimeline, cites: ['bateman2012', 'jack2013'] },
  DrugTimeline: { Component: DrugTimeline, cites: ['doody2013', 'salloway2014', 'doody2014', 'egan2018', 'buddhaeberlein2022', 'fdaWithdrawn', 'sevigny2016', 'bateman2023', 'vandyck2023', 'fdaLeqembi2023', 'sperling2023', 'sims2023', 'fdaKisunla2024'] },
  RiskFactors: { Component: RiskFactors, cites: ['livingston2024'] },
  DementiaTypes: { Component: DementiaTypes, cites: ['who2025', 'braak1991', 'jack2024', 'obrien2015', 'mckeith2017', 'rascovsky2011'] },
  TrialEffect: { Component: TrialEffect, cites: ['vandyck2023', 'sims2023', 'salloway2022'] },
  HippocampusCircuit: { Component: HippocampusCircuit, cites: ['hafting2005', 'gomezisla1996', 'purves', 'okeefe1971', 'braak1991'] },
  SynapseSim: { Component: SynapseSim, cites: ['sudhof2013', 'purves', 'spires2014', 'cheung2012', 'alzassoc2024'] },
  AntibodyDiagram: { Component: AntibodyDiagram, cites: ['janeway', 'harris1997'] },
  TauMicrotubule: { Component: TauMicrotubule, cites: ['wang2016', 'kellogg2018'] },
  NeuronFire: { Component: NeuronFire, cites: ['purves', 'hodgkin1952'] },
  BrainStages: { Component: BrainStages, cites: ['braak1991', 'thal2002', 'spires2014'] },
  ImmuneTimeline: { Component: ImmuneTimeline, cites: ['janeway', 'chaplin2010'] },
  MabEvolution: { Component: MabEvolution, cites: ['lu2020', 'whoInn', 'kohler1975', 'sevigny2016'] },
  AppCleavage: { Component: AppCleavage, cites: ['obrien2011', 'selkoe2016', 'vandyck2023'] },
  // The 3D viewer pulls in 3Dmol.js, so it is split into its own chunk.
  Molecule: { Component: lazy(() => import('./Molecule')), cites: [] },
};

import BodyScene from './BodyScene';
import BrainScene, { BrainControls } from './BrainScene';
import HippocampusScene from './HippocampusScene';
import TissueScene from './TissueScene';
import NeuronScene from './NeuronScene';
import SynapseScene from './SynapseScene';
import MicrotubuleScene, { MicrotubuleControls } from './MicrotubuleScene';
import ProteinScene, { ProteinControls } from './ProteinScene';
import ChromosomeScene from './ChromosomeScene';
import DnaScene from './DnaScene';

// level id → scene component, optional side-panel controls, and home camera.
export const SCENES = {
  body: { Component: BodyScene, camera: { position: [0, 0.8, 15], target: [0, 0.6, 0] } },
  brain: { Component: BrainScene, Controls: BrainControls, camera: { position: [-13, 4, 10], target: [0, -0.3, 0] } },
  hippocampus: { Component: HippocampusScene, camera: { position: [-12, 5, 9], target: [0, -0.3, 0] } },
  tissue: { Component: TissueScene, camera: { position: [1.5, 2.8, 15], target: [0, 0.4, 0] } },
  neuron: { Component: NeuronScene, camera: { position: [0, 1, 28], target: [0, 0.9, 0] } },
  synapse: { Component: SynapseScene, camera: { position: [7.5, 3, 10.5], target: [0, 0.4, 0] } },
  microtubule: { Component: MicrotubuleScene, Controls: MicrotubuleControls, camera: { position: [2, 4, 12], target: [0, 0.8, 0] } },
  abeta: { Component: ProteinScene, Controls: ProteinControls, camera: { position: [0, 0, 15] } },
  tau: { Component: ProteinScene, Controls: ProteinControls, camera: { position: [0, 0, 15] } },
  chromosome: { Component: ChromosomeScene, camera: { position: [0, -1.8, 22], target: [0, -1.8, 0] } },
  'dna-APP': { Component: DnaScene, camera: { position: [0, -0.5, 19] } },
  'dna-MAPT': { Component: DnaScene, camera: { position: [0, -0.5, 19] } },
};

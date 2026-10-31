import h5py, numpy as np, json
D='/Users/davidcurie/Projects/daves-world/science/reference/cardiac-atlas/'
OUT='/Users/davidcurie/Projects/daves-world/frontend/public/science/models/'
SCR='/private/tmp/claude-501/-Users-davidcurie-Projects-daves-world/dbd8d371-e3b1-4cc9-804f-fac675efa548/scratchpad/'
K=20
f=h5py.File(D+'UKBRVLV.h5','r'); MU=np.array(f['MU']).ravel(); C=np.array(f['COEFF'])[:K]; L=np.array(f['LATENT']).ravel()[:K]; EX=np.array(f['EXPLAINED']).ravel()[:K]
faces=(np.loadtxt(D+'biv-me/ETIndicesSorted.txt',dtype=int)-1).astype(np.uint16)
labels=[l.split('\t')[1].strip() for l in open(D+'biv-me/ETIndicesMaterials.txt')]
names=sorted(set(labels)); mat=np.array([names.index(x) for x in labels],dtype=np.uint8)
modes=np.sqrt(L)[:,None]*C                       # mm per SD
scale=np.abs(modes).max(1)/32767.0
q=np.round(modes/scale[:,None]).astype(np.int16)
R=np.load(SCR+'atlas_R.npy'); t=np.load(SCR+'atlas_t.npy')
chunks=[]; layout={}; off=0
def add(name,arr):
    global off
    b=arr.tobytes(); layout[name]={'offset':off,'count':int(arr.size),'dtype':str(arr.dtype)}; chunks.append(b); off+=len(b)
    pad=(-off)%4; chunks.append(b'\0'*pad); off+=pad
add('mu',MU.astype(np.float32)); add('modes',q); add('modeScale',scale.astype(np.float32))
add('faces',faces.ravel()); add('materials',mat)
open(OUT+'heart-atlas.bin','wb').write(b''.join(chunks))
json.dump({
  'description':'Mean biventricular shape at end-diastole (ED) and end-systole (ES) and the first 20 PCA modes (mm per SD) of the UK Biobank healthy reference atlas (630 subjects).',
  'source':{'atlas':'Cardiac Atlas Project, Biventricular PCA Modes (UK Biobank), UKBRVLV.h5, sha256 f6145755b5bf0fd43c2a26a5d20a14a30c32bb657a3ee61120ac1eecd06bef08',
            'atlasCitation':'Mauger CA et al. Right ventricular shape and function: cardiovascular magnetic resonance reference morphology and biventricular risk factor morphometrics in UK Biobank. J Cardiovasc Magn Reson 2019;21:41. doi:10.1186/s12968-019-0551-6',
            'cohortCitation':'Petersen SE et al. Reference ranges for cardiac structure and function using CMR in Caucasians from the UK Biobank population cohort. J Cardiovasc Magn Reson 2017;19:18. doi:10.1186/s12968-017-0327-9',
            'template':'biv-me template (5810 nodes, 11760 triangles), Apache-2.0, UOA-Heart-Mechanics-Research/biv-me @ d4e80103; Pankewitz et al. Med Image Anal 2024;93:103091, doi:10.1016/j.media.2024.103091',
            'use':'Education only, with citation (no explicit licence on the atlas download page).'},
  'nodes':5810,'modes':K,'varianceExplainedPercent':float(EX.sum()),'eigenvalueSqrtMm':np.sqrt(L).round(4).tolist(),
  'materialNames':names,
  'toBodyParts3D':{'R':R.round(6).tolist(),'t':t.round(4).tolist(),
     'method':'rigid ICP of ED mean epicardium to BodyParts3D FJ2428 (Wall of ventricle), worst 10% excluded; no scaling',
     'residualMm':{'mean':4.09,'median':3.11,'p90':8.84}},
  'layout':layout,
},open(OUT+'heart-atlas.json','w'),indent=1)
print('wrote', off, 'bytes;', {k:v['count'] for k,v in layout.items()})

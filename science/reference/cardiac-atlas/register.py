import h5py, numpy as np, itertools
from scipy.spatial import cKDTree
D='/Users/davidcurie/Projects/daves-world/science/reference/cardiac-atlas/'
MU=np.array(h5py.File(D+'UKBRVLV.h5','r')['MU']).ravel(); n=5810
faces=np.loadtxt(D+'biv-me/ETIndicesSorted.txt',dtype=int)-1
mat=np.array([l.split('\t')[1].strip() for l in open(D+'biv-me/ETIndicesMaterials.txt')])
ed=MU[:3*n].reshape(n,3)
epi_nodes=np.unique(faces[np.isin(mat,['LV_EPICARDIAL','RV_EPICARDIAL'])])
A=ed[epi_nodes]
# BodyParts3D "Wall of ventricle" (FJ2428), mm
SCR='/private/tmp/claude-501/-Users-davidcurie-Projects-daves-world/dbd8d371-e3b1-4cc9-804f-fac675efa548/scratchpad/'
B=np.array([[float(x) for x in l.split()[1:4]] for l in open(SCR+'bp3d/isa_BP3D_4.0_obj_99/FJ2428.obj') if l.startswith('v ')])
tree=cKDTree(B)
def pca(X):
    c=X.mean(0); u,s,vt=np.linalg.svd(X-c,full_matrices=False); return c,vt
ca,va=pca(A); cb,vb=pca(B)
def kabsch(P,Q):
    pc,qc=P.mean(0),Q.mean(0); H=(P-pc).T@(Q-qc); U,_,Vt=np.linalg.svd(H); d=np.sign(np.linalg.det(Vt.T@U.T))
    R=Vt.T@np.diag([1,1,d])@U.T; return R, qc-R@pc
best=None
for signs in itertools.product([1,-1],repeat=3):
    R0=vb.T@np.diag(signs)@va
    if np.linalg.det(R0)<0: continue
    R,t=R0,cb-R0@ca
    for it in range(80):
        X=A@R.T+t; d,idx=tree.query(X)
        keep=d<np.percentile(d,90)        # ignore the worst 10% (basal region differs)
        R,t=kabsch(A[keep],B[idx[keep]])
    d,_=tree.query(A@R.T+t)
    if best is None or d.mean()<best[0]: best=(d.mean(),np.median(d),np.percentile(d,90),R,t)
m,med,p90,R,t=best
print(f'mean distance {m:.2f} mm, median {med:.2f} mm, 90th percentile {p90:.2f} mm')
print('R=',np.round(R,4).tolist()); print('t=',np.round(t,3).tolist(), 'det', round(np.linalg.det(R),6))
np.save(SCR+'atlas_R.npy',R); np.save(SCR+'atlas_t.npy',t)

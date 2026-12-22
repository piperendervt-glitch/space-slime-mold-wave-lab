"""Static SW05 extension. Matched outage sets in a ring and a square lattice."""
from itertools import combinations
from pathlib import Path
from math import isqrt
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from links import MODES, ring, limits, graph, largest
from experiments import save
HERE=Path(__file__).resolve().parent

def lattice(n):
    w=isqrt(n)
    k=np.arange(n)
    return 10.*np.stack((k%w,k//w,np.zeros(n)),axis=1)

def run(out):
    rows=[]
    samples=[]
    for n in (12,100,1000):
        failed=n//4
        rng=np.random.default_rng(60500+n)
        draws=list(combinations(range(n),failed)) if n==12 else [
            rng.choice(n,failed,replace=False) for _ in range(200)]
        for shape,positions in [('ring',ring(n)),('grid',lattice(n))]:
            for mode in MODES:
                edges=cKDTree(positions).query_pairs(limits(mode),output_type='ndarray')
                counts=[]
                for trial,stops in enumerate(draws):
                    live=np.ones(n,bool)
                    live[list(stops)]=False
                    i,j=edges[live[edges].all(axis=1)].T
                    adj=csr_matrix((np.ones(len(i)),(i,j)),shape=(n,n))
                    _,cc=connected_components(adj,directed=False)
                    sizes=np.bincount(cc[live])
                    best=int(sizes.max())
                    if trial==0:
                        assert best==largest(graph(positions,live,mode),live)
                    counts.append(best)
                    samples.append(dict(shape=shape,n=n,mode=mode,trial=trial,losses=failed,
                                        largest=best,groups=int(np.count_nonzero(sizes))))
                rows.append(dict(shape=shape,n=n,mode=mode,losses=failed,samples=len(counts),
                                 connected=counts.count(n-failed),median=float(np.median(counts))))
    # Uniform extra attenuation. These are stress cases, not a noise distribution.
    sweep=[]
    p=ring()
    for mode in MODES[1:]:
        full=graph(p,np.ones(12,bool),mode)
        for loss_db in (0.,1.,2.,2.5,3.,6.,10.):
            distance=limits(mode)*10**(-loss_db/20.)
            d=np.linalg.norm(p[:,None,:]-p[None,:,:],axis=2)
            net=(d<=distance)&(full>0)
            total=0
            for drops in combinations(range(12),3):
                live=np.ones(12,bool)
                live[list(drops)]=False
                total+=int(largest(net,live)==9)
            sweep.append(dict(mode=mode,extra_loss_dB=loss_db,reach_m=distance,
                              initial_neighbors=int(net[0].sum()),fully_connected=total,subsets=220))
    save(out/'attenuation.csv',sweep)
    save(out/'scale.csv',rows)
    save(out/'scale-samples.csv',samples)
    return {key:[{k:v for k,v in r.items() if k!='shape'} for r in rows if r['shape']==shape]
            for key,shape in (('scale','ring'),('grid','grid'))}

if __name__=='__main__':run(HERE)

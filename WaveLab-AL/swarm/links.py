"""Ideal demodulatable one-way signal power for a 50 mm, 10 g light sail.

Allocate the same 1% of the sun-facing area to signaling hardware in every
configuration. Conversion/heat losses remain on the body, not extra propulsion.
At one sun, 34.025 mW falls on this area. Mode 'passive' refers to the origin
of the carrier, not to a zero-energy decoder, switch, relay or memory.
"""
import numpy as np
from math import pi, sqrt

MODES = ('off', 'passive', 'active')
C = 299792458.
SUN = 1361.
AREA = .05**2
FRACTION = .01
AVAILABLE = SUN*AREA*FRACTION
LAMBDA = C/60.e9
RX_AREA = dict(off=0., passive=1.e-4, active=LAMBDA**2/(4*pi))
TX = dict(off=0., passive=.002, active=.001)
MIN = dict(off=1., passive=1.e-10, active=10.**(-9.6)*1.e-3)

def limits(mode):
    return sqrt(TX[mode]*RX_AREA[mode]/(4.*pi*MIN[mode]))

def ring(n=12, spacing=10.):
    if n<3 or spacing<=0:
        raise ValueError('At least 3 nodes and positive spacing')
    a=np.arange(n)*(2.*pi/n)
    return np.stack([np.cos(a),np.sin(a),np.zeros(n)],axis=1)*(spacing/(2*np.sin(pi/n)))

def power(p,alive,mode,light=1.):
    """Signal power [W] before receiver threshold. Each row broadcasts once.

    Isotropic equivalent aperture, unobstructed far-field spreading. A cap on
    summed reception precludes delivering more than the radiated signal at very
    short ranges where the model is not quantitatively reliable.
    """
    x=np.asarray(p,dtype=float)
    a=np.asarray(alive,dtype=bool)
    if mode=='off':return np.zeros((len(a),len(a)))
    flux=np.maximum(0.,np.asarray(light,dtype=float))
    if mode=='active':flux=np.minimum(1.,flux)
    d=x[:,None,:]-x[None,:,:]
    d2=np.einsum('ijk,ijk->ij',d,d)
    f=(RX_AREA[mode]/(4*pi))/np.maximum(d2,.05**2)
    f*=a[:,None]&a[None,:]
    np.fill_diagonal(f,0.)
    f/=np.maximum(1.,f.sum(axis=1,keepdims=True))
    return f*(TX[mode]*flux*a)[:,None]

def graph(p,alive,mode,light=1.):
    w=power(p,alive,mode,light)
    w[w<MIN[mode]]=0.
    return w

def largest(net,alive):
    mutual=(net>0)&(net.T>0)
    left=set(np.flatnonzero(alive).tolist())
    biggest=0
    while left:
        queue=[left.pop()]
        for i in queue:
            adj=left.intersection(np.flatnonzero(mutual[i]).tolist())
            queue.extend(adj)
            left.difference_update(adj)
        biggest=max(biggest,len(queue))
    return biggest

def pairs(net):
    return np.argwhere(np.triu((net>0)&(net.T>0),1)).tolist()

def check():
    x=ring()
    mask=np.ones(12,bool)
    assert np.allclose(np.linalg.norm(np.roll(x,1,axis=0)-x,axis=1),10)
    assert AVAILABLE>.03
    for mode,degree in zip(MODES,(0,2,4)):
        g=graph(x,mask,mode)
        assert len(pairs(g))==degree*6 and np.allclose(g,g.T,atol=0)
        assert largest(g,mask)==(1 if mode=='off' else 12)
        assert np.all(graph(x,mask,mode,0.)==0.)
        if mode=='off':continue
        assert TX[mode]/AVAILABLE<.06
        for distance in (.999,1.001):
            p=np.array([[0.,0.,0.],[limits(mode)*distance,0.,0.]])
            assert bool(graph(p,[1,1],mode)[0,1])==(distance<1)
        assert largest(graph(x,mask,mode),np.zeros(12,bool))==0
        assert np.all(power(np.zeros((500,3)),np.ones(500,bool),mode).sum(axis=1)<=TX[mode]*(1.+1.e-12))
    return True

if __name__=='__main__':
    check()
    print({m:limits(m) for m in MODES})

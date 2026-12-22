"""Physics guardrails for AL10–14. Run: python optics_test.py [--train]."""
import sys
import numpy as np

import optics as o


def close(a, b, tol=2e-12):
    np.testing.assert_allclose(a, b, rtol=0, atol=tol)


def direct(h, theta, count):
    """Independent dense DFT at several angles, no FFT or lookup table."""
    lam, weights = o.spectrum(count)
    a = np.deg2rad(theta)
    q, s = np.cos(a), np.sin(a)
    result = np.zeros(3)
    indices = np.arange(o.N)
    orders = indices-o.N//2
    dft = np.exp((-2j*np.pi/o.N)*orders[:, None]*indices[None, :])/np.sqrt(o.N)
    masks = h if q>0 else h[::-1]
    for wavelength, weight in zip(lam,weights):
        tangents = s + orders*wavelength/(o.N*o.PITCH)
        possible = np.abs(tangents)<1.
        normals = np.sqrt(np.clip(1.-tangents**2,0,1))
        g = 2*np.pi/wavelength
        op = np.exp(1j*g*(.48+.012/wavelength**2)*masks)
        lower = dft@(op[0]/np.sqrt(o.N))
        upper = dft.conj().T@(possible*lower*np.exp(1j*g*normals*o.GAP))
        power = possible*(1-o.ABS)*np.abs(dft@(op[1]*upper))**2
        result += weight*np.array([q-np.sign(q)*(power@normals),
                                  s-power@tangents, o.ABS])
    return result


def run(retrain):
    table = o.tables()
    assert table.shape == (7,361,3,3) and np.isfinite(table).all()
    assert not table.flags.writeable
    close(table[:,0], table[:,-1])
    a = np.deg2rad(o.ANGLES)
    inc = np.stack([np.cos(a),np.sin(a)],axis=1)
    close(table[...,2],o.ABS)
    close(table[0,:,1,:2],inc*o.ABS)
    # At grazing angles the intercepted power vanishes, even if the
    # per-intercepted-watt coefficient is nonzero.
    close(table[:,[90,270]]*np.abs(inc[[90,270],0])[None,:,None,None],0.)
    flat = np.zeros((2,o.N))
    select = np.abs(inc[:,0])>.01
    close(o.scatter(flat, o.ANGLES[select]),table[0,select,1])
    close(table[2],table[1,::-1]*[1,-1,1])
    close(table[3,:,0],table[2,:,1])
    close(table[3,:,2],table[1,:,1])
    close(table[3,:,1],.5*(table[1,:,1]+table[2,:,1]))
    close(table[4], table[3,:,::-1])
    close(table[5:],table[5:,::-1]*[1,-1,1])
    assert table[1,180,1,1]>.3 and table[5,180,1,0]>table[6,180,1,0]>.2
    net = inc[None,:,None,:]-table[...,:2]
    assert np.linalg.norm(net,axis=-1).max()<1.-o.ABS+2e-12

    for name,h in o.profiles().items():
        idx = o.NAMES.index(name)
        v = table[idx,:,1]
        force, audit = o.scatter(h, audit=True)
        close(v,force)
        close(o.scatter(h[:,::-1]), force[::-1]*[1,-1,1])
        close(audit['transmission']+audit['diffuse']+o.ABS, 1.)
        assert audit['diffuse'].min()>-1e-12 and audit['power'].min()>=0.
        out = np.hypot(audit['outgoing_n'],audit['outgoing_t'])
        assert np.max(out-audit['transmission'])<1e-12
        for angle in [-157., -40., 0., 19., 109.]:
            close(direct(h,angle,o.BANDS),v[int(angle)+180])
        # Numerical sensitivity of the photon force, normalized by
        # incident power for face-on area divided by c.
        sub = o.ANGLES[::5]
        fine = o.scatter(h, sub, count=4*o.BANDS)
        spectral = np.linalg.norm(v[::5,:2]-fine[:,:2],axis=1)*np.abs(inc[::5,0])
        mid = o.ANGLES[:-1]+.5
        full = o.scatter(h, mid)
        interp = .5*(v[1:,:2]+v[:-1,:2])
        angular = np.linalg.norm(interp-full[:,:2],axis=1)*np.abs(np.cos(np.deg2rad(mid)))
        print(name,'max projected coefficient errors (band grid, angle interpolation)',
              '%.7f %.7f'%(max(spectral),max(angular)))
        assert max(spectral)<.02 and max(angular)<.02
        if retrain:
            trial = o.train(name)
            close(o.scatter(trial,[0.]),o.scatter(h,[0.]),1e-4)
    print('PASS optical momentum, energy, reverse layer order, mirrored masks, thermal mixing, resolution' +
          (', trained replay' if retrain else ''))


if __name__=='__main__':
    run('--train' in sys.argv)

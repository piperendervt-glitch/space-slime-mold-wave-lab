"""LUNA 60 3D companion. A deliberately 1-D, lossless modal thought experiment.
One row of 20 phase pixels per sheet, free propagation between sheets.
The FFT basis is defined to be power-normalized. No reflection, loss,
finite thickness, polarization, housing or dynamics of the craft.
Run in a new directory with Python 3, NumPy and SciPy. Outputs are predictions.
"""
from pathlib import Path
import csv
import numpy as np
from scipy.optimize import minimize

C = 299792458.
PITCH = 2.5  # mm
WAVELENGTH = C * 1000. / 60e9  # mm
GAP = 25.  # mm between each plane
CELLS = 20
LAYERS = 3
SEED = 601
HERE = Path(__file__).resolve().parent

def fft(y):
    return np.fft.fft(y, axis=-1, norm="ortho")

def ifft(y):
    return np.fft.ifft(y, axis=-1, norm="ortho")

def power(y):
    return np.abs(y)**2

def geometry(n):
    # Padding beyond 50 mm is transparent. Odd n keeps +/- spatial modes paired.
    assert n % 2 and n >= 41
    x = (np.arange(n) - n//2 + .5) * PITCH
    active = np.abs(x) < CELLS*PITCH/2
    u = WAVELENGTH * np.fft.fftfreq(n, PITCH)
    assert np.max(np.abs(u)) < 1
    kz = np.sqrt(1-u*u)
    h = np.exp(2j*np.pi*GAP*kz/WAVELENGTH)
    return x, active, u, kz, h

def inputs(x, phase_deg=(0,180), offset=0., right=1.):
    # Two external, coherent, nonoverlapping soft apertures 20 mm apart.
    def spot(x0):
        d = (x-x0)/10
        return np.where(np.abs(d)<1, np.cos(np.pi*d/2)**2, 0.)
    ph = np.asarray(phase_deg)[:,None]
    y = spot(offset-10) + right*np.exp(1j*np.deg2rad(ph))*spot(offset+10)
    return y / np.linalg.norm(y,axis=1,keepdims=True)

def forward(incident, phase, g):
    x, active, u, kz, h = g
    y = incident.copy()
    history = []
    for row in phase:
        y = ifft(fft(y)*h)
        y[:,active] *= np.exp(1j*row)
        history.append(y.copy())
    return fft(y), history

def train():
    g = geometry(201)
    x, active, u, kz, h = g
    incident = inputs(x)
    # Desired direction cosines correspond to +30 deg and -30 deg.
    weights = (u - np.array([[.5],[-.5]]))**2
    def lossgrad(flat):
        phase = flat.reshape(LAYERS,CELLS)
        y, hist = forward(incident, phase, g)
        loss = np.sum(weights*power(y))
        b = ifft(weights*y)
        grad = np.zeros_like(phase)
        for layer in reversed(range(LAYERS)):
            grad[layer] = 2*np.imag(np.sum(hist[layer][:,active].conj()*b[:,active], axis=0))
            b[:,active] *= np.exp(-1j*phase[layer])
            b = ifft(fft(b)*h.conj())
        return loss, grad.ravel()
    rng = np.random.default_rng(SEED)
    start = .35*rng.standard_normal(LAYERS*CELLS)
    v = rng.normal(size=start.shape)
    exact = np.dot(lossgrad(start)[1],v)
    diff = (lossgrad(start+1e-6*v)[0]-lossgrad(start-1e-6*v)[0]) / 2e-6
    assert abs(exact-diff)<1e-6
    opt = minimize(lossgrad, start, jac=True, method="L-BFGS-B",
                   options={"maxiter":1200,"ftol":1e-13,"gtol":1e-8})
    print("Fit:",opt.message, "loss", round(opt.fun,7))
    return opt.x.reshape(LAYERS,CELLS)%(2*np.pi)

def run(phase, n=801, angles=(0,180), offset=0., right=1.):
    g = geometry(n)
    x, active, u, kz, h = g
    incident = inputs(x, angles, offset, right)
    out,_ = forward(incident,phase,g)
    a, b = power(fft(incident)), power(out)
    assert max(np.max(np.abs(p.sum(axis=1)-1)) for p in (a,b)) < 1e-10
    fx = (a-b) @ u * (1e9/C)  # nN per W of total incident power
    fz = (a-b) @ kz * (1e9/C)
    return np.column_stack([angles,a@u,b@u,fx,fz,b[:,u<0].sum(1),
                            b[:,u==0].sum(1),b[:,u>0].sum(1)])

def save(file,head,rows):
    with (HERE/file).open("w",encoding="utf8",newline="") as f:
        writer = csv.writer(f)
        writer.writerow(head)
        writer.writerows(rows)

if __name__=="__main__":
    phase = train()
    save("phase_rad.csv", ["layer"]+[f"x{(j-9.5)*PITCH:g}mm" for j in range(20)],
         [[i+1,*row] for i,row in enumerate(phase)])
    head = ["phase_deg","mean_in_sin","mean_out_sin","Fx_nN_per_W","Fz_nN_per_W",
            "P_left_fraction","P_axis_fraction","P_right_fraction"]
    sweep = run(phase,angles=np.arange(361))
    save("sweep.csv",head,sweep)
    print("phase, in-u, out-u, Fx, Fz, left, zero, right:")
    print(np.round(sweep[::90],6))
    tests = [
        ("flat",np.zeros_like(phase),{},801),
        ("fit_grid",phase,{},201),
        ("wide_grid",phase,{},801),
        ("wider_grid",phase,{},1601),
        ("mirror_x",phase[:,::-1],{},801),
        ("four_levels",np.round(phase/(np.pi/2))*(np.pi/2),{},801),
        ("offset_2.5mm",phase,{"offset":2.5},801),
        ("right_amplitude_0.8",phase,{"right":.8},801),
    ]
    rows=[]
    for name,mask,kwargs,n in tests:
        result = run(mask,n=n,**kwargs)
        print(name,"Fx nN/W",np.round(result[:,3],6))
        rows.extend([[name,*v] for v in result])
    save("checks.csv",["test"]+head,rows)
    assert np.max(np.abs(run(phase)-run(phase,n=1601))[:,:5])<.001
    assert np.max(np.abs(run(np.zeros_like(phase))[:,3:5]))<1e-10
    assert np.max(np.abs(run(phase)[:,3]+run(phase[:,::-1])[:,3]))<1e-9
    assert np.max(np.abs(run(phase)[:,1]))<1e-12
    assert sweep[0,3]<0<sweep[180,3]
    print("Checks passed")

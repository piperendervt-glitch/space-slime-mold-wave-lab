"""Passive transverse feedback test using a SECOND, symmetric three-screen design.
One stationary Gaussian input (sigma parameter of the field amplitude = 8 mm).
x = signed cell position relative to beam. x > 0 means cell displaced right.
The relative input centre in the cell frame is therefore -x.
The beam profile, longitudinal separation and body orientation are held fixed.
"""
import numpy as np
from scipy.optimize import minimize
from scipy.interpolate import CubicSpline
from scipy.integrate import solve_ivp
from steer import (C, GAP, CELLS, LAYERS, WAVELENGTH, PITCH, geometry, fft, ifft,
                   forward, power, save, HERE)

def illuminate(x, positions):
    a = np.exp(-.5*((x+np.asarray(positions)[:,None])/8.)**2)
    return a/np.linalg.norm(a,axis=1,keepdims=True)

def symmetric(z):
    half = z.reshape(LAYERS,CELLS//2)
    return np.concatenate((half,half[:,::-1]),axis=1)

def fit():
    # Optimize the angular pattern, not just the central point in the near field.
    g = geometry(201)
    x, active, u, kz, h = g
    shifts = np.arange(-10,11,2.5)
    y0 = illuminate(x,shifts)
    w = (u - shifts[:,None]/20)**2 / len(shifts)
    def objective(z):
        y, hist = forward(y0, symmetric(z), g)
        b = ifft(w*y)
        grad = np.zeros((LAYERS,CELLS))
        for i in reversed(range(LAYERS)):
            grad[i] = 2*np.imag((hist[i][:,active].conj()*b[:,active]).sum(0))
            b[:,active] *= np.exp(-1j*symmetric(z)[i])
            b = ifft(fft(b)*h.conj())
        return (w*power(y)).sum(),(grad[:,:10]+grad[:,::-1][:,:10]).ravel()
    rng = np.random.default_rng(602)
    z = .35*rng.standard_normal(30)
    v = rng.standard_normal(30)
    diff=(objective(z+1e-6*v)[0]-objective(z-1e-6*v)[0])/2e-6
    assert abs(diff-objective(z)[1]@v)<1e-6
    opt = minimize(objective,z,jac=True,method='L-BFGS-B',
                   options={'maxiter':6000,'ftol':1e-11,'gtol':1e-8})
    print(opt.message,opt.fun)
    return symmetric(opt.x)%(2*np.pi)

def evaluate(mask, shifts, n=801):
    g = geometry(n)
    x, active, u, kz, h = g
    y0 = illuminate(x,shifts)
    y,_ = forward(y0,mask,g)
    delta = (power(fft(y0))-power(y))*(1e9/C)
    return delta@u,delta@kz

def finer(mask,shifts,q=32):
    # This is only a transmitted-direction check, not an estimate of total force.
    step=PITCH/q
    n=400*q
    x=(np.arange(n)-n/2+.5)*step
    u=WAVELENGTH*np.fft.fftfreq(n,step)
    kz=np.sqrt(1-u*u+0j)
    h=np.exp(2j*np.pi*GAP*kz/WAVELENGTH)
    active=np.abs(x)<CELLS*PITCH/2
    y=illuminate(x,shifts).astype(complex)
    def flux(y):
        return power(fft(y))*kz.real
    a=flux(y)
    for sheet in mask:
        y=ifft(fft(y)*h)
        y[:,active]*=np.repeat(np.exp(1j*sheet),q)
    b=flux(y)
    return (b@u)/b.sum(1),b.sum(1)/a.sum(1)

if __name__=='__main__':
    phase=fit()
    save('restore_phase_rad.csv',['layer']+[f'x{(j-9.5)*PITCH:g}mm' for j in range(20)],
          [[i+1,*row] for i,row in enumerate(phase)])
    shifts=np.linspace(-15,15,301)
    fx,fz=evaluate(phase,shifts)
    coarse,_=evaluate(np.round(phase/(np.pi/2))*(np.pi/2),shifts)
    blank,_=evaluate(np.zeros_like(phase),shifts)
    assert max(abs(blank))<1e-8 and max(abs(fx+fx[::-1]))<1e-6
    assert max(abs(fx-evaluate(phase,shifts,1601)[0]))<.001
    sel=(abs(shifts)<=10)&(abs(shifts)>.01)
    assert np.all(shifts[sel]*fx[sel]<0)
    save('restore.csv',['x_cell_mm','Fx_nN_per_W','Fz_nN_per_W','four_level_Fx_nN_per_W','flat_Fx_nN_per_W'],
         zip(shifts,fx,fz,coarse,blank))
    print('displacement mm, nN/W x, z, x (4 levels)')
    print(np.round(np.column_stack((shifts,fx,fz,coarse))[::25],5))
    fine_pos=shifts[::10]
    mean,ratio=finer(phase,fine_pos)
    save('restore_fine.csv',['x_cell_mm','transmitted_mean_sin','scalar_flux_ratio'],zip(fine_pos,mean,ratio))
    print('fine x mm, transmitted mean sin, flux ratio')
    print(np.round(np.column_stack((fine_pos,mean,ratio))[::5],5))
    # Constrained transverse test. No drag, no beam spreading change, no torque.
    # 1 nN / 0.010 kg = 1e-4 mm/s^2.
    force=CubicSpline(shifts,fx)
    def ode(t,y):
        return [y[1],1e-4*force(y[0])]
    def zero(t,y):
        return y[0]
    sol=solve_ivp(ode,[0.,2000.],[5.,0.],max_step=1,rtol=1e-10,atol=1e-11,
                  events=zero,t_eval=np.arange(2001))
    assert sol.success and np.max(abs(sol.y[0]))<5.001
    save('lateral_motion.csv',['t_s','x_cell_mm','vx_mm_per_s'],zip(sol.t,*sol.y))
    print('First two centre crossings (s): ',sol.t_events[0][:2])
    print('Restoring slope (nN/W/mm) at centre:',force(0,1))
    print('Checks passed')

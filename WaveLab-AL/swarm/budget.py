"""Illustrative communication power allocation and a bound on omitted forces."""
from pathlib import Path
import numpy as np
from links import AVAILABLE, C, TX, MODES, power, ring
from experiments import save

def run(out):
    rows=[]
    for flux in (.5,1.,1.5):
        for mode in MODES:
            incident=AVAILABLE*flux
            reflected=TX['passive']*flux if mode=='passive' else 0.
            rf=TX['active']*min(1.,flux) if mode=='active' else 0.
            # Hypothetical per-sail budget. Operation is not assumed in eclipse.
            electric=.20*(incident-reflected)
            logic=0. if mode=='off' else .001
            idle=electric-logic-rf/.3
            heat=(incident-reflected-electric)+logic+idle+rf*(1./.3-1.)
            residual=incident-reflected-rf-heat
            assert idle>=0 and abs(residual)<1.e-15
            incoming=power(ring(),np.ones(12,bool),mode,flux).sum(axis=0).max()
            assert 12*incoming<=12*(rf+reflected)+1.e-12
            # No vector cancellation or absorption assumed in this upper bound.
            rows.append(dict(mode=mode,suns=flux,panel_port_W=incident,
                             reflected_signal_W=reflected,RF_W=rf,logic_W=logic,
                             hypothetical_DC_margin_W=idle,heat_W=heat,residual_W=residual,
                             initial_ring_rx_total_max_W=incoming,
                             initial_ring_rx_force_bound_N=2.*incoming/C))
    save(Path(out)/'budget.csv',rows)

if __name__=='__main__':run(Path(__file__).resolve().parent)

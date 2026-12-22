"""Thermal discrimination at the same crossing of 1 au. Prescribed Kepler histories."""
from math import sqrt,sin,cos
import json
import numpy as np
from pathlib import Path
ROOT=Path(__file__).resolve().parent
from dynamics import AU,GM,A0,T0,F0,heat_step,response,laminate


def crossings(g):
    tab=laminate(12,g)
    n=sqrt((GM/AU**2-A0*tab[180,1,0])/AU)
    data=[]
    for speed in (.006,1.,100.,1000.):
        # At E=+/-pi/2 in a Kepler ellipse, r=a and dr/dt=+/-a*n*e.
        ecc=speed/(AU*n)
        for sign in (-1,1):
            end=sign*(np.pi/2-ecc)
            temp=T0
            for second in range(-43200,0):
                m=end+n*(second+.5)
                e=m
                for _ in range(5):
                    e-=(e-ecc*sin(e)-m)/(1-ecc*cos(e))
                teq=T0/sqrt(1.-ecc*cos(e))
                if second==-43200:
                    temp=teq
                temp=heat_step(temp,teq,1.,g[5])
            ct=response(tab,12,0.,temp,g[3])[1]
            assert sign*(temp-T0)>0.
            data.append([sign*speed,ecc,temp-T0,0.,F0*ct*1.e9])
    return [['radial_m_s','eccentricity','delta_K','AL11_nN','AL12_nN'],data]


if __name__=='__main__':
    winner=np.array(json.loads((ROOT/'winners.json').read_text())[3])
    from study import csvtext
    print(csvtext(*crossings(winner)),end='')

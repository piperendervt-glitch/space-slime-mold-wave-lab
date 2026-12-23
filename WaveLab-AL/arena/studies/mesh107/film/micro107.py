"""Phase 107 detail cutaways. Dimensions in mm, x = body +Y, z points to the sun.
Diaphragm and illuminated footprints follow the 1D optical model; slider width
follows solved differential travel. Layer thickness and linkage geometry in
the drawing are diagrammatic, with extra separation in the 'bend' cutaway.
"""
from math import sin, cos, tan, radians, pi, sqrt
from pathlib import Path
import sys
import numpy as np
from OpenGL import GL as gl
from OpenGL.GL.shaders import compileShader, compileProgram
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scales097'/'film'))
from organism import _Shape

vs = """#version 330 core
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=3) in float mat;
layout(location=4) in float anim;
uniform mat4 mvp;
uniform float slide, lean, detail;
out vec3 world, normal, local;
flat out int material;
flat out int motion;
void main(){
    material=int(mat+.5);
    motion=int(anim+.5);
    world=p;
    local=p;
    normal=n;
    if(motion==1){ // a ray through the mask
        world.x += lean*(1.25-p.z);
    }
    if(motion==2)world.x+=slide;
    if(motion==6){ // transmitted ray stays inside open fraction of the port
        world.x+=slide*clamp((1.79-p.x)/.16,0.,1.)+lean*(.046-p.z);
    }
    if(motion==3){ // blade concealed in the shadow of its housing
        world.x+=slide*clamp((p.x-1.47)/.16,0.,1.);
    }
    if(motion==4 || motion==5){
        float s=motion==4?1.:-1.;
        float a=clamp((p.x-.39)/1.025,0.,1.);
        float h=sin(a*3.14159265);
        float bend=.15+s*slide*1.17;
        float z=bend*h+.034*a;
        float dz=(bend*3.14159265*cos(a*3.14159265)+.034)/1.025;
        world.z+=(z+.095*detail*h);
        world.x+=slide*a;
        world.y+=s*.104*h;
        dz+=detail*.095*3.14159265*cos(a*3.14159265)/1.025;
        normal.x-=dz*n.z+.319*s*cos(a*3.14159265)*n.y;
        normal=normalize(normal);
    }
    gl_Position=mvp*vec4(world,1.);
}"""
fs="""#version 330 core
in vec3 world,normal,local;
flat in int material;
flat in int motion;
out vec4 frag;
uniform vec3 eye;
uniform float slide, lean, light, sec;
uniform vec2 heat;
float sq(float x){return x*x;}
float sat(float x){return clamp(x,0.,1.);}
float bar(float x,float width){return exp(-sq(x/width));}
float periodic(float x,float spacing,float width){
    return bar(spacing*(fract(x/spacing+.5)-.5),width);
}
vec3 studio(vec3 r,float g){
    float x=dot(r,vec3(.664,-.185,.723));
    float y=dot(r,vec3(.03,.911,-.402));
    float z=dot(r,vec3(-.737,.534,.396));
    vec3 c=mix(vec3(.023,.039,.061),vec3(.24,.39,.61),.5+.5*r.z);
    c+=vec3(2.5,2.2,1.8)*bar(x-.06,.016+g*.35);
    c+=vec3(1.45,1.52,1.59)*bar(x-.21,.08+g);
    c+=vec3(.37,.82,1.35)*bar(z+.54,.042+g*.56);
    c*=1.-.82*bar(x-.434,.07+g*.2);
    c+=vec3(.84,1.14,1.75)*bar(y+.65,.011+g*.3);
    c+=vec3(2.24,1.65,1.18)*bar(z-.79,.018+g*.26);
    c+=vec3(1.58,1.65,1.85)*bar(x+.804,.018+g*.4);
    c+=vec3(.26,.47,.74)*bar(z-.156,.11+g*.49);
    return c;
}
void main(){
    vec3 N=normalize(normal),V=normalize(eye-world),L=normalize(vec3(-.37,-.21,.86));
    if(dot(N,V)<0.) N=-N;
    int m=material;
    vec3 p=local;
    float a=abs(dot(N,V)),f=pow(1.-a,4.);
    vec3 r=reflect(-V,N);
    vec3 gold=vec3(1.,.5,.095),ice=vec3(.129,.612,1.),steel=vec3(.52,.71,.82);
    vec3 base=steel,emit=vec3(0.);
    float rough=.073,gloss=.83,alpha=1.,occ=1.;
    float strength=clamp((heat.x-heat.y)/17.42,-1.,1.);
    float signSide=(m==5 || m==7 || motion==4)?1.:-1.;
    vec3 hue=signSide>0.?gold:ice;
    float heatA=.5+.5*strength*signSide;
    if(m==1){base=vec3(.10,.194,.269);rough=.13;}
    if(m==2){base=vec3(.92,.51,.135);rough=.048;}
    if(m==3){base=vec3(.025,.056,.088);rough=.12;}
    if(m==4){
        base=vec3(.236,.59,.716);rough=.038;
        emit=vec3(.03,.22,.31)*(.24+.2*light);
    }
    if(m==5 || m==6){ // opaque receiver cells
        base=.09*hue+.012;
        float outline=max(abs(p.x-signSide*.15),abs(p.y));
        float grate=periodic(p.y,.015,.0013);
        float grid=periodic(p.x,.015,.00085);
        float edge=bar(outline-.136,.0027);
        float footprint=max(abs(p.x-lean*1.25),abs(p.y));
        float inside=1.-smoothstep(.148,.152,footprint);
        float litEdge=bar(footprint-.15,.0036);
        emit=hue*(.06+.19*heatA+.18*edge+.055*grate);
        emit+=light*((.27+.25*heatA)*hue+.043)*inside*(1.-.31*grate-.17*grid);
        emit+=light*vec3(1.,.71,.245)*.63*litEdge;
        gloss=.28;rough=.16;
    }
    if(m==7 || m==8){
        base=.66*hue+.045;emit=hue*(.14+.44*heatA);
    }
    if(m==9){ // etched graphite carrier
        base=vec3(.012,.028,.043);
        float streak=periodic(p.y,.012,.0013);
        float line=periodic(p.y,.064,.0015);
        emit=vec3(.024,.049,.083)*(.2+.56*streak+.41*line);
        rough=.184;gloss=.27;
    }
    if(m==10 || m==11){
        float o=(p.x-.39)/1.025;
        base=m==10?vec3(.94,.43,.084):vec3(.33,.635,.85);
        float pulse=pow(sat(.5+.5*cos(13.*o-3.4*sec)),8.);
        emit=hue*(.1+.24*heatA)*(.68+pulse*.46);
        if(m==10)emit+=vec3(.16,.044,.01);
        rough=.099;
        occ=.94+.06*cos(615.*p.x);
    }
    if(m==12){
        base=hue;rough=.15;
        emit=hue*(.16+.59*heatA);gloss=.6;
    }
    if(m==13){
        base=vec3(.045,.10,.14); emit=vec3(.082,.195,.277);
    }
    if(m>=20){
        float envelope=smoothstep(-.012,.07,p.z)*(1.-smoothstep(1.28,1.55,p.z));
        if(m==23 || m==24)envelope=smoothstep(-.39,-.04,p.z)*(1.-smoothstep(.17,.39,p.z))*smoothstep(0.,.11,.16-slide);
        float wave=pow(.5+.5*cos(p.z*20.+sec*5.-p.x*5.),14.);
        if(m==20 || m==23){
            float aa=(m==20?.052:.037)+.031*wave;
            frag=vec4(1.,.66,.22,aa*envelope*light);return;
        }
        frag=vec4(1.,.73+.17*wave,.31+.32*wave,(m==22?.74:m==24?.43:.37)*envelope*light*(.66+.56*wave));return;
    }
    float nl=abs(dot(L,N));
    vec3 env=studio(r,rough);
    float key=sat(dot(r,L));
    vec3 col=base*(.08+.135*nl)+env*mix(base,vec3(.87),.34*f)*gloss;
    col+=(vec3(.84,.97,1.)*.098)*f;
    col+=vec3(1.1,.964,.82)*pow(key,49.)*.39*base*gloss;
    col*=mix(vec3(.105,.156,.218),vec3(.83),light)*occ;
    if(m==0 && abs(N.z)>.85)col*=.49;
    col+=emit;
    col=col*(1.63*col+.188)/(col*(1.56*col+.612)+.182);
    frag=vec4(pow(clamp(col,0.,1.),vec3(.454545)),alpha);
}"""

class Shape(_Shape):
    def __init__(self):
        super().__init__()
        self.move=0
    def ring(self,P,N,m,articulates=False):
        return super().ring(P,N,m,self.move)
    def box(self,x,y,z,hx,hy,hz,m,c=.005,b=.002):
        c=min(hx*.56,hy*.56,c)
        b=min(b,hz*.59,c*.72)
        def loop(d,h):
            X=hx-d;Y=hy-d
            return [(x+i,y+j,z+h) for i,j in [(-X+c,-Y),(X-c,-Y),(X,-Y+c),(X,Y-c),(X-c,Y),(-X+c,Y),(-X,Y-c),(-X,-Y+c)]]
        ns=[(-.43,-.9),(.43,-.9),(.9,-.43),(.9,.43),(.43,.9),(-.43,.9),(-.9,.43),(-.9,-.43)]
        for sign in [-1,1]:
            r=self.ring(loop(b,sign*hz),[(0,0,sign)]*8,m)
            for i in range(1,7):self.i.extend([r,r+i,r+i+1])
            a=self.ring(loop(b,sign*hz),[(u*.47,v*.47,sign*.87) for u,v in ns],m)
            e=self.ring(loop(0,sign*(hz-b)),[(u,v,sign*.31) for u,v in ns],m)
            self.connect(a,e,8)
            if sign<0:first=e
            else:self.connect(first,e,8)
    def rim(self,x,y,z,hx,hy,wx,wy,h,m):
        for s in [-1,1]:
            self.box(x+s*(hx+wx)*.5,y,z,(hx-wx)*.5,hy,h,m,.014,.005)
            self.box(x,y+s*(hy+wy)*.5,z,wx+.002,(hy-wy)*.5,h,m,.009,.003)
    def pin(self,x,y,z,r=.022,m=0):
        self.spindle(z,r,.008,m,axis=2,sides=16,center=(x,y,0))
        self.spindle(z+.009,r*.57,.003,3,axis=2,sides=8,center=(x,y,0))
        self.spindle(z+.012,r*.25,.003,0,axis=2,sides=6,center=(x,y,0))
    def batch(self):return self.upload([(0.,0.,0.,0.)])
    def strip(self,x0,x1,y,z,w,h,m):
        last=None
        for i in range(61):
            x=x0+(x1-x0)*i/60
            p=[(x,y-w,z+h),(x,y+w,z+h),(x,y+w,z-h),(x,y-w,z-h)]
            q=self.ring([p[j] for j in (0,1,1,2,2,3,3,0)],[(0,0,1)]*2+[(0,1,0)]*2+[(0,0,-1)]*2+[(0,-1,0)]*2,m)
            if last is not None:
                for j in [0,2,4,6]:
                    self.i.extend((last+j,q+j,last+j+1,q+j,last+j+1,q+j+1))
            last=q
    def veil(self,x,y,w,h,z0,z1,m):
        def square(z):
            return [(x-w,y-h,z),(x+w,y-h,z),(x+w,y+h,z),(x-w,y+h,z)]
        a=self.ring(square(z0),[(0,0,1)]*4,m)
        b=self.ring(square(z1),[(0,0,1)]*4,m)
        self.connect(a,b,4)

def _sensor():
    s=Shape()
    s.box(0,0,-.078,.407,.281,.037,1,.038,.007)
    s.box(0,0,-.042,.386,.267,.009,0,.031,.004)
    s.box(0,0,-.022,.355,.229,.012,3,.025,.004)
    s.rim(0,0,1.218,.409,.29,.15,.15,.028,1)
    s.rim(0,0,1.247,.39,.277,.156,.156,.004,1)
    s.rim(0,0,1.251,.177,.177,.15,.15,.005,2)
    for a in [-1,1]:
        x=.15*a
        s.box(x,0,-.007,.149,.15,.007,5 if a>0 else 6,.005,.0015)
        acc=7 if a>0 else 8
        for b in [-1,1]:
            s.tube([(x-.141,.159*b,-.005),(x+.141,.159*b,-.005)],.003,acc)
            s.tube([(x+.14*b,-.16,-.005),(x+.14*b,.16,-.005)],.003,acc)
            xx=a*.364;yy=b*.244
            s.tube([(xx,yy,-.04),(xx,yy,1.235)],.007,4,10)
            for q in [-.021,1.166]:
                s.spindle(q,.014,.026,0,axis=2,center=(xx,yy,0))
                s.spindle(q+.017,.015,.004,2,axis=2,center=(xx,yy,0))
            s.pin(xx,yy,1.25,.022)
            s.pin(xx,yy,-.021,.023)
        for i in range(-5,6):
            s.box(.31*a,i*.032,1.253,.022 if i%5==0 else .013,.002,.001,0,.001,.0004)
        s.tube([(x,a*.16,-.008),(x,a*.198,-.008),(.305,a*.198,-.008),(.362,a*.155,.004)],.006,acc)
        s.pin(x,.198*a,-.004,.011,2)
        s.pin(.344,.155*a,0,.016,0)
    s.tube([(0,-.158,.002),(0,.158,.002)],.0018,0)
    return s.batch()

def _rays():
    s=Shape();s.move=1
    s.veil(0,0,.149,.149,.001,1.52,20)
    for i in [-1,0,1]:
        for j in [-1,0,1]:
            x,y=.142*i,.142*j
            s.tube([(x,y,k/100*1.54) for k in range(101)],.00175 if i or j else .00255,21 if i or j else 22,6)
    return s.batch()

def _bend():
    s=Shape()
    for i in [-1,1]:
        c=7 if i>0 else 8
        y=i*.155
        s.move=0
        s.box(.384,y,.011,.041,.078,.036,1,.017,.004)
        s.box(.379,y,.045,.042,.074,.005,0,.008,.003)
        s.box(.383,y,.051,.021,.043,.002,c,.004,.001)
        s.pin(.387,y,.057,.014,2)
        s.move=4 if i>0 else 5
        s.strip(.39,1.415,y,.011,.048,.0095,11)
        s.strip(.39,1.415,y,.031,.048,.0100,10)
        for sign in [-1,1]:
            Y=y+sign*.048
            s.strip(.39,1.415,Y,.021,.0016,.0022,3)
            s.strip(.39,1.415,Y,.038,.0017,.002,2)
            s.strip(.39,1.415,Y,.004,.0017,.002,0)
        s.strip(.39,1.415,y,.041,.006,.001,12)
        s.move=2
        s.box(1.414,y,.054,.036,.07,.038,1,.009,.004)
        s.box(1.414,y,.093,.036,.064,.004,c,.006,.002)
        s.pin(1.414,y,.097,.016,0)
    return s.batch()

def _gate():
    s=Shape()
    x=1.63
    s.rim(x,0,-.029,.394,.595,.16,.5,.042,1)
    s.rim(x,0,.011,.38,.583,.167,.506,.006,0)
    s.rim(x,0,.016,.171,.511,.16,.5,.005,2)
    for a in [-1,1]:
        s.box(x+.297*a,0,.022,.047,.453,.007,3,.014)
        s.tube([(x+.297*a,-.457,.031),(x+.297*a,.457,.031)],.009,4)
        for j in [-1,1]:
            s.spindle(.432*j,.014,.023,0,axis=1,center=(x+.297*a,0,.031))
            s.pin(x+.336*j,a*.548,.02,.026)
        s.box(x,.53*a,.029,.236,.009,.009,1,.003)
        s.tube([(x-.237,.53*a,.039),(x+.237,.53*a,.039)],.006,0)
        for k in range(-8,9):
            s.box(x+.02*k,.563*a,.019,.0018,.013 if k%4==0 else .007,.0017,13)
    s.move=3
    s.box(x-.08,0,.046,.08,.499,.006,9,.003,.001)
    s.move=2
    s.box(x,0,.051,.007,.513,.008,2,.002,.001)
    s.box(x,0,.059,.002,.515,.002,0,.001,.0004)
    for i in [-1,1]:
        s.box(x-.13,.504*i,.054,.136,.013,.01,0,.005,.002)
        s.pin(x,.505*i,.064,.016,2)
        s.box(x-.212,.328*i,.045,.012,.175,.015,1,.004)
        s.pin(x-.212,.492*i,.066,.016,0)
        s.box(x-.103,.506*i,.068,.078,.004,.001,2,.003)
    return s.batch()

def _passed():
    s=Shape();s.move=6
    for j in range(-3,4):
        y=.139*j
        s.veil(1.71,y,.069,.055,-.39,.38,23)
        for x in [1.657,1.763]:
            s.tube([(x,y,k*.008) for k in range(-49,51)],.00175,24,6)
    return s.batch()

class Micro:
    def __init__(self):
        self.program=compileProgram(compileShader(vs,gl.GL_VERTEX_SHADER),compileShader(fs,gl.GL_FRAGMENT_SHADER))
        self.u={name:gl.glGetUniformLocation(self.program,name) for name in ('mvp','eye','slide','lean','light','sec','heat','detail')}
        self.sensor=_sensor();self.rays=_rays();self.beams=_bend();self.gate=_gate();self.passed=_passed()
    def draw(self,renderer,t,u,shot,data):
        if shot not in ('unit','slit','bend','gate'):raise ValueError(shot)
        v=u*u*(3.-2.*u)
        yaw,el,D={
            'unit':(23+18*v,28+11*v,8.7),
            'slit':(-22+35*v,23+8*v,7.9),
            'bend':(-14+30*v,20+12*v,6.2),
            'gate':(27+25*v,58+12*v,6.5),
        }[shot]
        a,b=radians(yaw),radians(el)
        R=np.array([[cos(a),-sin(a),0],[sin(b)*sin(a),sin(b)*cos(a),cos(b)],[-cos(b)*sin(a),-cos(b)*cos(a),sin(b)]])
        ext=[]
        def corners(l,r,w,lo,hi):ext.extend((x,y,z) for x in [l,r] for y in [-w,w] for z in [lo,hi])
        if shot in ('unit','slit'):
            corners(-.41,.41,.29,-.115,1.255)
            corners(-.22,.22,.15,1.25,1.52)
        if shot in ('unit','gate'):
            corners(1.236,2.024,.598,-.074,.1)
        if shot=='bend':corners(.34,1.57,.32,-.035,.436)
        ext=np.array(ext);origin=ext.mean(axis=0)
        camera=(R@(ext-origin).T).T
        plane=camera[:,:2]/(1.-camera[:,2:]/D)
        low,high=plane.min(axis=0),plane.max(axis=0)
        scale=min(1060/(high-low)[0],717/(high-low)[1])
        mid=np.array([1260.,578.])-scale*(high+low)*np.array([.5,-.5])
        mat=np.eye(4)
        mat[0,:3]=R[0]*scale/960;mat[1,:3]=R[1]*scale/540
        mat[2,:3]=-R[2]*.319;mat[3,:3]=-R[2]/D
        mat[:,3]-=mat[:,:3]@origin
        mat[0]+=mat[3]*(mid[0]/960-1);mat[1]+=mat[3]*(1-mid[1]/540)
        def pt(x,y,z):
            q=mat@np.array([x,y,z,1.])
            return (float(960+960*q[0]/q[3]),float(540-540*q[1]/q[3]))
        u=self.u
        slide=max(-.16,min(.16,float(data.get('travel',0))))
        lean=tan(radians(data.get('angle',0)))
        light=float(bool(data.get('lit',True)))
        gl.glEnable(gl.GL_DEPTH_TEST);gl.glDepthMask(gl.GL_TRUE)
        gl.glDisable(gl.GL_BLEND);gl.glDisable(gl.GL_CULL_FACE)
        gl.glUseProgram(self.program)
        gl.glUniformMatrix4fv(u['mvp'],1,gl.GL_TRUE,np.ascontiguousarray(mat,dtype=np.float32))
        gl.glUniform3f(u['eye'],*(origin+R[2]*D))
        for key,value in [('slide',slide),('lean',lean),('sec',t),('light',light),('detail',float(shot=='bend'))]:
            gl.glUniform1f(u[key],value)
        gl.glUniform2f(u['heat'],data.get('tP',300.),data.get('tM',300.))
        if shot in ('unit','slit'):self.sensor.draw()
        if shot in ('unit','bend'):self.beams.draw()
        if shot in ('unit','gate'):self.gate.draw()
        if light:
            gl.glEnable(gl.GL_BLEND);gl.glBlendFunc(gl.GL_SRC_ALPHA,gl.GL_ONE)
            gl.glDepthMask(gl.GL_FALSE)
            if shot in ('unit','slit'):self.rays.draw()
            if shot=='gate' and slide<.159:self.passed.draw()
            gl.glDepthMask(gl.GL_TRUE);gl.glDisable(gl.GL_BLEND)
            gl.glBlendFunc(gl.GL_SRC_ALPHA,gl.GL_ONE_MINUS_SRC_ALPHA)
        gl.glBindVertexArray(0);gl.glUseProgram(0)
        return {'slit':pt(.15,-.15,1.25),'plus':pt(.17,-.071,.002),'minus':pt(-.17,-.071,.002),
                'bend':pt(.9025+slide*.5,-.259,.208-1.17*slide+(.095 if shot=='bend' else 0)),
                'bendP':pt(.9025+slide*.5,.259,.208+1.17*slide+(.095 if shot=='bend' else 0)),
                'bendM':pt(.9025+slide*.5,-.259,.208-1.17*slide+(.095 if shot=='bend' else 0)),
                'gate':pt(1.71+.5*slide,0,.013),'blade':pt(1.628+slide,-.194,.058),
                'ray':pt(.61*lean,0,.64)}

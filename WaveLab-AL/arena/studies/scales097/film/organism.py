"""
LUNA 60 / 097 cinematic scale array. Object-space XY is the glass web,
+Z faces the Sun. One pitched cell is 0.25 model units = 6.4 mm.

The film illustrates the two angle/heat groups of the planar model. Strands,
bearings, glints, warm colour, and the optical pulse are illustrative. Their
thickness is exaggerated to be legible at the scale of the full web.
"""
import math
from math import cos, sin, pi
import numpy as np
from OpenGL import GL as gl
from OpenGL.GL.shaders import compileProgram, compileShader

_VS = r"""
#version 330 core
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec2 uv;
layout(location=3) in float tag;
layout(location=4) in float articulated;
layout(location=5) in vec4 site;      // local x,y, rotation in plane, bank
uniform mat4 mvp, model;
uniform vec2 angles, heat;            // in radians, from edge-on
out vec3 worldP, localP, normW, alongW, acrossW;
out vec2 v;
flat out float kind, bank, warmth, grain;
void main(){
    float b = site.w;
    float a = (b<0. ? angles.x:angles.y);
    float pitch=b*(1.5707963268-a)*articulated;
    float s=sin(pitch),c=cos(pitch);
    float u=cos(site.z),w=sin(site.z);
    mat3 R=mat3(u,w,0.,-w,u,0.,0.,0.,1.)*mat3(c,0.,-s,0.,1.,0.,s,0.,c);
    localP=R*p + vec3(site.xy,0.);
    gl_Position=mvp*vec4(localP,1.);
    worldP=(model*vec4(localP,1.)).xyz;
    normW=mat3(model)*R*n;
    alongW=mat3(model)*R[0];
    acrossW=mat3(model)*R[1];
    v=uv;
    kind=tag;
    bank=b;
    grain=fract(sin(dot(site.xy,vec2(197.6,53.19)))*1253.125);
    warmth=b<0.?heat.x:(b>0.?heat.y:(heat.x+heat.y)*.5);
}"""

_FS = r"""
#version 330 core
in vec3 worldP, localP, normW, alongW, acrossW;
in vec2 v;
flat in float kind, bank, warmth, grain;
uniform vec3 eye, sun;
uniform float timeSec, lit;
out vec4 frag;
float sq(float a){return a*a;}
float sat(float a){return clamp(a,0.,1.);}
float bump(float d,float w){return exp(-sq(d/w));}
float stripe(float d,float w,float aa){
    return sat((w+.5*aa-abs(d))/aa);
}
vec3 studio(vec3 r,float rough) {
    // Broad sources in the virtual light tent, with a dark bar and two
    // contrasting edge strips. No texture map or external IBL is required.
    float y=dot(r,vec3(.36,.886,-.29));
    float x=dot(r,vec3(.568,-.18,.803));
    float z=dot(r,vec3(-.8,.459,.34));
    vec3 env=mix(vec3(.014,.023,.033),vec3(.16,.24,.38), .5+.5*y);
    env+=vec3(1.37,1.43,1.56)*bump(x-.19,.082+rough);
    env+=vec3(2.41,2.26,1.87)*bump(x-.04,.012+rough*.38);
    env+=vec3(.76,.81,1.37)*bump(z+.5,.045+rough*.5);
    env*=1.-.82*bump(x-.46,.063+rough*.25);
    env+=vec3(.91,1.1,1.4)*bump(y+.65,.09+rough);
    env+=vec3(1.88,1.60,1.12)*bump(z-.79,.025+rough*.3);
    env+=vec3(1.57,1.66,1.85)*bump(x+.803,.016+rough*.4);
    env+=vec3(.47,.64,.95)*bump(z-.174,.086+rough*.5);
    return env;
}
void main(){
    vec3 N=normalize(normW), V=normalize(eye-worldP), L=normalize(sun);
    if(dot(N,V)<0.)N=-N;
    vec3 T=normalize(alongW),B=normalize(acrossW);
    vec3 base=vec3(.52,.665,.76);
    float rough=.082;
    float facet=1.,rim=.0;
    vec3 emit=vec3(0.);
    int part=int(kind+.5);
    float h=clamp(warmth,0.,1.);
    if(part==1) {
        // Vacuum-deposited reflective face. Die-pressed perimeter, a shallow
        // centre fold with low relief facets, and nested etched traces.
        vec2 a=abs(v);
        float aa=clamp(max(fwidth(v.x),fwidth(v.y)),.0002,.55);
        float panel=max(max(a.x,a.y), (a.x*.704+a.y)/1.529);
        float hilite=stripe(panel-.927,.011,aa);
        float gasket=stripe(panel-.89,.015,aa);
        float route=abs(a.x-.47)+abs(a.y-.25)*.18;
        float spine=stripe(a.x,.014,aa);
        float etched=stripe(route-.29,.006,aa)+stripe(a.y-.72,.006,aa);
        float fine=sin(300.*v.y+19.*v.x+grain*6.28)*exp(-sq(aa*105.));
        float fold=tanh(v.x*14.)*.036;
        vec2 slope=vec2(.103*v.x+fold+(.5-grain)*.069,
                        .11*v.y+.031*sin(v.y*6.+abs(v.x)*2.3+grain)+.015*fine);
        slope+=.065*vec2(tanh(v.x*6.),tanh(v.y*6.))*smoothstep(.8,.99,panel);
        N=normalize(N+T*slope.x+B*slope.y);
        float nv=abs(dot(V,N));
        vec3 iri=.5+.5*cos(vec3(.2,2.3,4.4)+7.6*nv+v.y*1.35+grain*.65);
        if(bank<0.)base=vec3(1.,.505,.118)*vec3(1.07,.96+.14*grain,.9);
        else base=vec3(.345,.654,.885)*vec3(1.+.16*grain,1.,1.);
        base=base*(.875+.19*iri)+.026*iri;
        rough=.028+.045*grain;
        facet=.95+.05*grain;
        facet*=1.-.78*gasket-.43*etched-.45*spine;
        facet+=.68*hilite+.075*fine;
        facet*=1.-.78*bump(v.x,.078);
        // Four registration notches form a delicate etched rim.
        float notch=stripe(a.y-.59,.009,aa)*step(.715,a.x);
        facet+=notch*.6;
        rim=hilite*.16;
        emit+=vec3(1.,.41,.09)*h*h*exp(-a.x*11.)*exp(-a.y*3.)*.31;
    } else if(part==2) { // raised edge of foil
        base=bank<0.?vec3(.98,.69,.28):vec3(.66,.85,1.);
        rough=.038;
        rim=.24;
    } else if(part==3) { // glass waveguide
        base=vec3(.29,.55,.66);
        rough=.048;
        float signal=pow(.5+.5*cos(5.5*abs(localP.x)+7.75*abs(localP.y)-4.7*timeSec),8.);
        emit+=vec3(.082,.65,.64)*signal*lit*(.28+.52*h);
        rim=.23;
    } else if(part==4) { // dark clamp
        base=vec3(.063,.113,.162);
        rough=.16;
    } else if(part==5) { // golden sleeve
        base=vec3(.9,.48,.12);
        rough=.079;
    } else if(part==6) { // thermal actuator
        base=mix(vec3(.107,.15,.17),vec3(.81,.173,.051),h);
        emit=vec3(1.2,.32,.047)*h*h;
        rough=.15;
    } else if(part==7) { // fibre coupler
        base=vec3(.21,.58,.67);
        emit=vec3(.18,.87,.82)*(.18+.73*lit);
        rough=.04;
        rim=.2;
    } else if(part==8) {
        base=vec3(.177,.268,.34);
        rough=.10;
    } else {
        base=vec3(.58,.72,.8);
        rim=.06;
    }
    float nv=clamp(abs(dot(N,V)),0.,1.);
    float nl=abs(dot(N,L));
    vec3 R=reflect(-V,N);
    float fl=pow(1.-nv,4.);
    vec3 f=mix(base,vec3(.98),.38*fl);
    vec3 env=studio(R,rough);
    float reflection=sat(dot(R,L));
    vec3 sheen=env*f*facet;
    vec3 warmKey=vec3(1.13,1.,.87);
    vec3 rgb=base*(.027+.081*nl)*facet+sheen*.9+rim*vec3(.86,.96,1.);
    rgb+=base*.052*max(0.,dot(N,vec3(-.611,.71,.347)));
    rgb+=warmKey*(pow(reflection,38.)*.63*f + pow(reflection,420.)*2.37*f);
    rgb+=vec3(.68,.871,.975)*fl*.067;
    if(part==1){
        float fold=dot(R,normalize(vec3(.58,.66,.36)))+.095*v.x+.18*v.y;
        float freq=4.82;
        float lightband=1.-.78*bump(sin(fold*freq),.53);
        rgb *= lightband;
        float aa=clamp(.25*fwidth(fold),.0,.14);
        rgb += (.83*base+.17)*(.15*sq(sin(fold*freq))+
               .72*bump(sin((fold+.154)*freq),.19+aa));
        rgb += vec3(.91,.935,1.)*bump(sin((fold+.231)*freq),.08+aa)*.24;
        float seam=bump(v.x,.112);
        rgb*=1.-seam*.8;
        rgb+=vec3(1.12,.22,.024)*(.42*h*h*seam);
    }
    rgb*=mix(vec3(.064,.097,.173),vec3(1.,.985,.94),lit);
    rgb+=emit;
    // Filmic shoulder then transfer to a normal sRGB display target.
    rgb=max(vec3(0.),rgb);
    rgb=rgb*(1.63*rgb+.188)/(rgb*(1.56*rgb+.612)+.182);
    frag=vec4(pow(clamp(rgb,0.,1.),vec3(.454545)),1.);
}"""


def _unit(a):
    x,y,z=a
    k=1/math.sqrt(x*x+y*y+z*z)
    return (x*k,y*k,z*k)


def _cross(a,b):
    return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])


class _Shape:
    def __init__(self):
        self.v=[]
        self.i=[]

    def ring(self, points, normals, mat, articulates=False):
        start=len(self.v)
        for q,n in zip(points,normals):
            self.v.append((*q,*n,q[0]/.069,q[1]/.098,mat,float(articulates)))
        return start

    def connect(self,a,b,n):
        for j in range(n):
            k=(j+1)%n
            self.i.extend((a+j,b+j,a+k,a+k,b+j,b+k))

    def tube(self,points,r,mat,n=8):
        end=len(points)-1
        last=None
        for i,q in enumerate(points):
            axis=_unit([a-b for a,b in zip(points[min(i+1,end)],points[max(i-1,0)])])
            ref=(1,0,0) if abs(axis[2])>.89 else (0,0,1)
            right=_unit(_cross(axis,ref))
            out=_cross(axis,right)
            normals=[]; pts=[]
            for j in range(n):
                a=cos(2*pi*j/n);b=sin(2*pi*j/n)
                norm=[x*a+y*b for x,y in zip(right,out)]
                normals.append(norm)
                pts.append([x+r*y for x,y in zip(q,norm)])
            p=self.ring(pts,normals,mat)
            if last is not None:
                self.connect(last,p,n)
            last=p

    def spindle(self,sy,r,half,mat,axis=1,sides=12,center=(0.,0.,0.)):
        last=None
        for s,f,g in [(-1,.03,-1),(-1,.78,-1),(-.81,1,-.24),(.81,1,.24),(1,.78,1),(1,.03,1)]:
            pts=[]; normals=[]
            for j in range(sides):
                u=2*pi*j/sides
                q=list(center); normal=[0.,0.,0.]
                q[axis]+=sy+s*half
                normal[axis]=g
                for k,a in enumerate([cos(u),sin(u)]):
                    j0=(axis+k+1)%3
                    q[j0]+=r*f*a
                    normal[j0]=a*(.018 if f<.08 else 1)
                pts.append(q);normals.append(_unit(normal))
            idx=self.ring(pts,normals,mat)
            if last is not None:self.connect(last,idx,sides)
            last=idx

    def foil(self):
        # Opposing pressed faces and a real edge; pivot axis through x=z=0.
        contour=[(-.047,-.098),(.047,-.098),(.069,-.076),(.069,.076),
                 (.047,.098),(-.047,.098),(-.069,.076),(-.069,-.076)]
        for side in [-1,1]:
            flat=[(x*.972,y*.978,side*.00115) for x,y in contour]
            nn=[(0.,0.,side)]*8
            f=self.ring(flat,nn,1,True)
            for j in range(1,7):
                self.i.extend((f,f+j,f+j+1))
            bevel=self.ring(flat,[_unit((x*10,y*10,side)) for x,y in contour],2,True)
            edge=self.ring([(x,y,0.) for x,y in contour],[_unit((x,y,.005*side)) for x,y in contour],2,True)
            self.connect(bevel,edge,8)

    def upload(self,sites):
        return _Batch(self.v,self.i,sites)


class _Batch:
    def __init__(self,verts,elems,sites):
        verts=np.ascontiguousarray(verts,dtype=np.float32)
        elems=np.asarray(elems,dtype=np.uint32)
        sites=np.ascontiguousarray(sites,dtype=np.float32)
        self.size=len(elems);self.n=len(sites)
        self.vao=gl.glGenVertexArrays(1)
        self.buffers=gl.glGenBuffers(3)
        gl.glBindVertexArray(self.vao)
        gl.glBindBuffer(gl.GL_ARRAY_BUFFER,int(self.buffers[0]))
        gl.glBufferData(gl.GL_ARRAY_BUFFER,verts.nbytes,verts,gl.GL_STATIC_DRAW)
        start=0
        for k,count in enumerate((3,3,2,1,1)):
            gl.glEnableVertexAttribArray(k)
            gl.glVertexAttribPointer(k,count,gl.GL_FLOAT,False,40,gl.ctypes.c_void_p(start))
            start+=4*count
        gl.glBindBuffer(gl.GL_ELEMENT_ARRAY_BUFFER,int(self.buffers[1]))
        gl.glBufferData(gl.GL_ELEMENT_ARRAY_BUFFER,elems.nbytes,elems,gl.GL_STATIC_DRAW)
        gl.glBindBuffer(gl.GL_ARRAY_BUFFER,int(self.buffers[2]))
        gl.glBufferData(gl.GL_ARRAY_BUFFER,sites.nbytes,sites,gl.GL_STATIC_DRAW)
        gl.glEnableVertexAttribArray(5)
        gl.glVertexAttribPointer(5,4,gl.GL_FLOAT,False,16,None)
        gl.glVertexAttribDivisor(5,1)
        gl.glBindVertexArray(0)
        gl.glBindBuffer(gl.GL_ARRAY_BUFFER,0)

    def draw(self):
        gl.glBindVertexArray(self.vao)
        gl.glDrawElementsInstanced(gl.GL_TRIANGLES,self.size,gl.GL_UNSIGNED_INT,None,self.n)


def _shapes():
    # Central torsion axle and thermal collars on each of 64 independently
    # drawn plate instances. Two banks receive the two simulated actuations.
    s=_Shape()
    s.foil()
    s.tube([(0,-.125,0),(0,.125,0)],.0022,8)
    for side in [-1,1]:
        for q,r,w,mat in [(.114,.0063,.011,4),(.121,.0065,.0021,5),
                          (.106,.0068,.0017,0),(.094,.0046,.0061,6),
                          (.084,.0037,.0033,0)]:
            s.spindle(side*q,r,w,mat)
        # A pair of forked glass roots runs into the bearing block.
        for d in [-1,1]:
            s.tube([(0,side*.105,0),(.009*d,side*.115,0),
                    (.022*d,side*.121,0),(.038*d,side*.125,0)],.0017,3,6)
    s.spindle(0,.0039,.04,6)
    s.spindle(0,.0059,.012,4)
    s.spindle(0,.0063,.007,6)
    for side in [-1,1]:
        s.spindle(side*.036,.0045,.0035,5)
    yield s.upload([((x-3.5)*.25,(y-3.5)*.25,0,-1 if x<4 else 1)
                    for x in range(8) for y in range(8)])
    # Under tension, the two wound optical strands cross only at the nodes.
    for outer in [False,True]:
        s=_Shape()
        for q in [0,pi]:
            count=26 if outer else 15
            gap=.0038 if outer else .00187
            s.tube([(-.125+.25*i/count,
                     gap*cos(q+2*pi*(3 if outer else 1.5)*i/count),
                     gap*sin(q+2*pi*(3 if outer else 1.5)*i/count)) for i in range(count+1)],
                   .0028 if outer else .00147,0 if q==0 else 3,6)
        if outer:s.tube([(-.125,0,0),(.125,0,0)],.0022,8)
        sites=[]
        for j in ((0,8) if outer else range(1,8)):
            for i in range(8):
                x,y=.25*(i-3.5),.25*(j-4)
                sites.extend([(x,y,0,np.sign(x)),(y,x,pi/2,np.sign(y))])
        yield s.upload(sites)
    for outer in [False,True]:
        s=_Shape()
        r=.0104 if outer else .0069
        s.spindle(0,r,r*.73,4,axis=2,sides=8)
        s.spindle(.0001,r*1.05,r*.25,5 if outer else 0,axis=2,sides=8)
        for sign in [-1,1]:
            s.spindle(sign*r*.77,r*.63,r*.14,0,axis=2,sides=8)
            s.spindle(sign*r*.92,r*.37,r*.076,7,axis=2,sides=8)
        yield s.upload([(i*.25,j*.25,0,np.sign(i)) for i in range(-4,5) for j in range(-4,5)
                        if (max(abs(i),abs(j))==4)==outer])


class Organism:
    def __init__(self):
        self.program=compileProgram(compileShader(_VS,gl.GL_VERTEX_SHADER),
                                    compileShader(_FS,gl.GL_FRAGMENT_SHADER))
        self.u={k:gl.glGetUniformLocation(self.program,k) for k in
                ('mvp','model','eye','sun','timeSec','angles','heat','lit')}
        self.parts=list(_shapes())

    def draw(self,mvp,model,eye,sun,t,angleA,angleB,heatA,heatB,light=1.0):
        gl.glEnable(gl.GL_DEPTH_TEST)
        gl.glDepthMask(gl.GL_TRUE)
        gl.glDisable(gl.GL_CULL_FACE)
        gl.glDisable(gl.GL_BLEND)
        gl.glUseProgram(self.program)
        u=self.u
        gl.glUniformMatrix4fv(u['mvp'],1,gl.GL_TRUE,np.ascontiguousarray(mvp,dtype=np.float32))
        gl.glUniformMatrix4fv(u['model'],1,gl.GL_TRUE,np.ascontiguousarray(model,dtype=np.float32))
        gl.glUniform3f(u['eye'],*eye)
        gl.glUniform3f(u['sun'],*sun)
        gl.glUniform1f(u['timeSec'],t)
        gl.glUniform1f(u['lit'],light)
        gl.glUniform2f(u['angles'],math.radians(angleA),math.radians(angleB))
        gl.glUniform2f(u['heat'],heatA,heatB)
        for batch in self.parts:batch.draw()
        gl.glBindVertexArray(0)
        gl.glUseProgram(0)

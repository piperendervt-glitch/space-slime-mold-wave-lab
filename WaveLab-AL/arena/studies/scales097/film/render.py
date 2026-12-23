"""OpenGL film renderer. Rendered off screen, no downloads or display changes."""
from pathlib import Path
import numpy as np, glfw, math, sys, time, json
from math import cos,sin,pi,sqrt
from PIL import Image, ImageFont, ImageDraw
from OpenGL.GL import *
from OpenGL.GL.shaders import compileShader, compileProgram
from organism import Organism
DIR=Path(__file__).resolve().parent
ROOT=DIR.parents[4]
WORK=ROOT/'verify-sun097'/'orbit-film-en'
W,H=1920,1080
FPS=30
VERT="""#version 330 core
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}
"""
POST="""#version 330 core
out vec4 outc;
uniform sampler2D raw,labels;
uniform float fade;
void main(){
 vec2 uv=gl_FragCoord.xy/vec2(1920.,1080.);
 vec3 c=texture(raw,uv).rgb;
 vec3 b=textureLod(raw,uv,2.).rgb;
 vec3 glow=textureLod(raw,uv,4.).rgb;
 c+=max(b-.41,0.)*.14+max(glow-.21,0.)*.12;
 c=c/(vec3(1.)+.32*max(c-vec3(.78),vec3(0.)));
 vec4 text=texture(labels,vec2(uv.x,1.-uv.y));
 outc=vec4(mix(c,text.rgb,text.a)*fade,1.);
}
"""
def norm(v):
    return np.asarray(v,float)/np.linalg.norm(v)
def sat(q):
    return min(1.,max(0.,q))
def smooth(q):
    q=sat(q);return q*q*(3-2*q)
def mix(a,b,x):return a+(b-a)*x
def interp(t,x,y):return float(np.interp(t,x,y))
def shader(f):
    return compileProgram(compileShader(VERT,GL_VERTEX_SHADER),compileShader(f,GL_FRAGMENT_SHADER))
def tex(w,h,data=None,mips=False):
    tid=glGenTextures(1)
    glBindTexture(GL_TEXTURE_2D,tid)
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR)
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR_MIPMAP_LINEAR if mips else GL_LINEAR)
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_REPEAT if data else GL_CLAMP_TO_EDGE)
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE)
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA8,w,h,0,GL_RGBA,GL_UNSIGNED_BYTE,data)
    if mips:glGenerateMipmap(GL_TEXTURE_2D)
    return tid
def buffer(texture=None,ms=0):
    f=glGenFramebuffers(1)
    glBindFramebuffer(GL_FRAMEBUFFER,f)
    if texture is not None:
        glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,texture,0)
    else:
        for fmt,target in [(GL_RGBA8,GL_COLOR_ATTACHMENT0),(GL_DEPTH_COMPONENT24,GL_DEPTH_ATTACHMENT)]:
            buf=glGenRenderbuffers(1);glBindRenderbuffer(GL_RENDERBUFFER,buf)
            glRenderbufferStorageMultisample(GL_RENDERBUFFER,ms,fmt,W,H)
            glFramebufferRenderbuffer(GL_FRAMEBUFFER,target,GL_RENDERBUFFER,buf)
    assert glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE
    return f

class Render:
    def __init__(self):
        assert glfw.init()
        glfw.window_hint(glfw.VISIBLE,glfw.FALSE)
        glfw.window_hint(glfw.CONTEXT_VERSION_MAJOR,3);glfw.window_hint(glfw.CONTEXT_VERSION_MINOR,3)
        glfw.window_hint(glfw.OPENGL_PROFILE,glfw.OPENGL_CORE_PROFILE)
        self.window=glfw.create_window(128,128,'Off-screen',None,None)
        glfw.make_context_current(self.window)
        glViewport(0,0,W,H)
        glPixelStorei(GL_PACK_ALIGNMENT,1); glPixelStorei(GL_UNPACK_ALIGNMENT,1)
        self.vao=glGenVertexArrays(1)
        self.world=shader((DIR/'space.frag').read_text())
        self.post=shader(POST)
        self.org=Organism()
        moon=Image.open(ROOT/'WaveLab-Flight'/'assets'/'moon.jpg').convert('RGBA')
        self.moon=tex(*moon.size,moon.tobytes(),True)
        self.plate=tex(W,H,None,True)
        self.label=tex(W,H)
        self.ms=buffer(ms=4)
        self.res=buffer(texture=self.plate)
        self.out=buffer(texture=tex(W,H))
        self.overlay=Image.new('RGBA',(W,H),(0,0,0,0))
        self.ui=ImageDraw.Draw(self.overlay)
        self.trace=json.loads((WORK/'trace.json').read_text())
        for name in ['daylight','daylightPlus','plus','minus','fixedPlus','fixedMinus']:
            self.trace[name]=np.array(self.trace[name])
    def start(self,t,moon=(-1,-1,-1),sun=(-1,-1,-1),key=(-.88,.42,.2),track=(0,1,0,0),dim=1,shift=(0,0),longitude=.012,penumbra=0,haze=.75):
        self.overlay.paste((0,0,0,0),(0,0,W,H))
        glBindFramebuffer(GL_FRAMEBUFFER,self.ms)
        glDepthMask(GL_TRUE);glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT)
        glDisable(GL_BLEND);glDisable(GL_CULL_FACE);glDisable(GL_DEPTH_TEST)
        glUseProgram(self.world);glBindVertexArray(self.vao)
        glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,self.moon)
        glUniform1i(glGetUniformLocation(self.world,'lunar'),0)
        for name,vals in [('size',(W,H)),('moon',moon),('sun',sun),('key',key),('track',track),('shift',shift),('haze',(haze,)),('longitude',(longitude,)),('time',(t,)),('penumbra',(penumbra,)),('dim',(dim,))]:
            [None,glUniform1f,glUniform2f,glUniform3f,glUniform4f][len(vals)](glGetUniformLocation(self.world,name),*vals)
        glDrawArrays(GL_TRIANGLES,0,3)
    def mesh(self,t,center,scale,eye,roll,angles,heat=(.8,0),light=1,sun=(0,0,1)):
        # Perspective view centred on an off-axis sensor.
        z=norm(eye);x=norm(np.cross((0,1,0),z));y=np.cross(z,x)
        R=np.array([cos(roll)*x+sin(roll)*y,-sin(roll)*x+cos(roll)*y,z])
        mvp=np.eye(4)
        mvp[0,:3]=R[0]*(2*scale/W);mvp[1,:3]=R[1]*(2*scale/H)
        mvp[2,:3]=-R[2]*.27;mvp[3,:3]=-R[2]/6.8
        mvp[0]+=mvp[3]*(center[0]/W*2-1);mvp[1]+=mvp[3]*(1-center[1]/H*2)
        self.org.draw(mvp,np.eye(4),6.8*z,norm(sun),t,*angles,*heat,light)
        def screen(pt):
            q=mvp@np.array([*pt,1]);return ((1+q[0]/q[3])*W*.5,(1-q[1]/q[3])*H*.5)
        return screen
    def read(self,fade=1):
        glBindFramebuffer(GL_READ_FRAMEBUFFER,self.ms)
        glBindFramebuffer(GL_DRAW_FRAMEBUFFER,self.res)
        glBlitFramebuffer(0,0,W,H,0,0,W,H,GL_COLOR_BUFFER_BIT,GL_NEAREST)
        glBindFramebuffer(GL_FRAMEBUFFER,self.out)
        glDisable(GL_DEPTH_TEST);glDisable(GL_CULL_FACE);glDisable(GL_BLEND)
        glUseProgram(self.post);glBindVertexArray(self.vao)
        glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,self.plate);glGenerateMipmap(GL_TEXTURE_2D)
        glUniform1i(glGetUniformLocation(self.post,'raw'),0)
        glActiveTexture(GL_TEXTURE1);glBindTexture(GL_TEXTURE_2D,self.label)
        glTexSubImage2D(GL_TEXTURE_2D,0,0,0,W,H,GL_RGBA,GL_UNSIGNED_BYTE,self.overlay.tobytes())
        glUniform1i(glGetUniformLocation(self.post,'labels'),1)
        glUniform1f(glGetUniformLocation(self.post,'fade'),fade)
        glDrawArrays(GL_TRIANGLES,0,3)
        glActiveTexture(GL_TEXTURE0)
        return glReadPixels(0,0,W,H,GL_RGBA,GL_UNSIGNED_BYTE)
    def save(self,name):
        data=self.read()
        Image.frombytes('RGBA',(W,H),data).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB').resize((1152,648),Image.Resampling.LANCZOS).save(WORK/(name+'.jpg'),quality=95)
    def close(self):glfw.terminate()
if __name__=='__main__':
    gl=Render()
    gl.start(1,moon=(1240,645,485),sun=(350,389,82))
    gl.mesh(1,(1350,575),363,(-.87,.2,.70),.47,(30,0))
    gl.save('test')
    gl.start(2,moon=(960,551,323),sun=(80,547,52),key=(-.99,.03,.1),track=(460,.89,.23,.92),penumbra=.9)
    gl.save('orbit')
    gl.close()

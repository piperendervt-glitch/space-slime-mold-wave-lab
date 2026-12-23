#version 330 core
// Lunar sphere in orthographic space. Pixel units referenced to the 1920x1080 master.
out vec4 color;
uniform vec2 size;
uniform vec3 moon, sun, key;
uniform vec4 track; // orbit radius in px, apparent vertical ratio, rotation, opacity
uniform float time, longitude, dim, penumbra, haze;
uniform vec2 shift;
uniform sampler2D lunar;
const float PI=3.14159265;
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float H(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z); }
vec3 H3(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
float N(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(H(i),H(i+vec2(1,0)),f.x),mix(H(i+vec2(0,1)),H(i+1.),f.x),f.y);}
float flow(vec2 p){
  float v=.5*N(p); mat2 m=mat2(1.66,1.25,-1.25,1.66);
  p=m*p+12.;v+=.25*N(p);p=m*p+27.;v+=.125*N(p);p=m*p+11.;v+=.0625*N(p);
  p=m*p+12.;return v+.03125*N(p);
}
vec3 stars(vec2 xy,float span,float brightness,float r){
  vec2 u=xy/span; vec2 j=floor(u);vec3 a=H3(j);vec2 dp=(fract(u)-.15-.70*a.xy)*span;
  float z=dot(dp,dp);float lum=a.z*a.z*a.z;
  float v=exp(-z/(r*r))+.08*exp(-z/(13.*r*r));
  vec3 temp=mix(vec3(.46,.71,1),vec3(1.,.83,.63),a.y*a.y);
  return brightness*v*lum*temp;
}
vec3 spaceLight(vec2 p){
  vec2 g=(p+shift)*.00124;
  float v=flow(g*2.1+vec2(30.,10.));
  float lat=abs(g.y+.51*g.x-1.3+v*.54);
  float d=flow(5.*g+v*1.4);
  float edge=exp(-3.9*lat);
  vec3 q=mix(vec3(.009,.018,.042),vec3(.031,.061,.11),d);
  q+=haze*vec3(.12,.16,.245)*edge*(.37+d)*smoothstep(.24,.64,v);
  q+=haze*vec3(.07,.025,.085)*smoothstep(.25,.74,d)*exp(-8.*abs(lat-.22));
  vec2 s=p+shift;
  q+=stars(s,17.,.38,.75)+stars(s*1.07+81.,43.,.87,.91)+stars(s-34.,119.,1.12,1.32);
  return q;
}
float detail(vec2 p) {
  vec2 f=fract(p);float z=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) {
    vec2 q=vec2(x,y);vec3 a=H3(floor(p)+q);
    float radius=.065+.29*a.z*a.z;vec2 d=(q+.21+.58*a.xy-f)/radius;
    float r=length(d);
    z+=a.z*(.55*exp(-65.*(r-.92)*(r-.92))-.64*exp(-3.*r*r)-.95*(d.x+.48*d.y)*exp(-13.*(r-.68)*(r-.68)));
  }
  return z;
}
vec3 lunarSphere(vec3 n) {
  vec3 p=n;p.xy=turn(-.18)*p.xy;
  vec2 uv=vec2(.5+atan(p.x,p.z)/(2.*PI)+longitude,.5-asin(clamp(p.y,-1.,1.))/PI);
  float tex=texture(lunar,uv).r;
  float a=dot(n,normalize(key));
  vec2 tile=uv*vec2(2.,1.);
  float g=flow(tile*335.);
  float b=detail(tile*103.)*.34+detail(tile*227.)*.19+detail(tile*467.)*.09;
  float rock=max(.09,tex*1.65-.31+(g-.5)*.39+b);
  float terminator=smoothstep(-.04,.09,a+(g-.5)*.044+b*.034);
  float lit=pow(max(a,.0),.52)*terminator;
  vec3 earthshine=vec3(.060,.106,.174)*(.62+.43*n.z);
  vec3 albedo=vec3(1.13,1.096,1.063)*rock;
  vec3 v=albedo*(lit*1.32+earthshine)+vec3(.007,.011,.022);
  v+=vec3(.115,.16,.225)*pow(1.-n.z,4.)*(.45+.65*lit);
  v+=vec3(.20,.17,.14)*pow(1.-n.z,7.)*lit;
  return v;
}
vec3 sunshine(vec2 p,vec3 bg,float blocker){
  vec2 d=p-sun.xy;float radius=max(.1,sun.z);vec2 u=d/radius;
  float r=length(u);float a=atan(u.y,u.x), edge=max(0.,r-1.);
  float l=length(d);
  float q=N(vec2(a*27.,time*.061+edge*.6));
  float streak=pow(N(vec2(a*80.,time*.036)),5.);
  float v=exp(-edge*2.2)*.61+exp(-edge*12.)*.5+exp(-edge*.52)*(.22+q*.095);
  vec3 corona=vec3(1.,.52,.20)*v;
  corona+=vec3(1.,.65,.36)*(streak+.3*q)*exp(-edge*.46)*.3;
  bg+=corona;
  if(r<1.){
    vec2 w=u*(1.+r*r*.21);
    float f=flow(w*6.+.12*time),g=flow(w*42.+vec2(f,1.-f)*6.+time*.21);
    float y=smoothstep(.26,.86,g*.6+f*.49);
    bg=mix(vec3(1.,.40,.064),vec3(1.24,1.04,.73),.33+y*.86);
    bg+=vec3(.16,.1,.01)*(1.-r*r);
  }
  return bg;
}
void main(){
  vec2 p=gl_FragCoord.xy/size*vec2(1920.,1080.);
  p.y=1080.-p.y;
  vec2 off=vec2(p.x-moon.x,moon.y-p.y);
  float d=length(off);
  vec3 sky=spaceLight(p);
  if(sun.z>0.) sky=sunshine(p,sky,0.);
  float inMoon=0.;
  if(moon.z>0.&&d<moon.z){
    vec2 q=off/moon.z;
    vec3 n=vec3(q,sqrt(max(0.,1.-dot(q,q))));
    sky=lunarSphere(n);inMoon=n.z*moon.z;
  }
  if (penumbra>0. && off.x>0. && inMoon<=0.) {
    float k=(1.-smoothstep(moon.z-3.,moon.z+3.,abs(off.y)))*smoothstep(0.,100.,off.x);
    sky=mix(sky,vec3(.016,.032,.061),.83*k*penumbra);
    sky+=vec3(.08,.23,.3)*exp(-abs(abs(off.y)-moon.z)*.19)*smoothstep(0.,125.,off.x)*penumbra;
  }
  if(track.w>.001){
    vec2 plane=turn(-track.z)*off;
    plane.y/=track.y;
    float diff=abs(length(plane)-track.x)*min(1.,track.y+.03);
    float depth=-plane.y*sqrt(max(0.,1.-track.y*track.y));
    if(d>=moon.z || depth>inMoon){
      sky+=vec3(.12,.74,.84)*track.w*(exp(-diff*diff*.44)*.86+.17*exp(-diff*.19));
    }
  }
  if(sun.z>0.){
    float solar=smoothstep(-.93*sun.z,1.1*sun.z,length(moon.xy-sun.xy)-moon.z);
    vec2 q=p-sun.xy;
    float l=length(q);
    float glint=exp(-abs(q.y)*.124-abs(q.x)*.0026)*.37+.10*exp(-abs(q.y)*.035-abs(q.x)*.0012);
    sky+=vec3(1.,.65,.32)*solar*(glint+.40*exp(-l*.004));
  }
  sky*=.99-.19*pow(length((p-vec2(960.,540.))/1220.),2.);
  sky*=dim;sky+=(H(p)*2.-1.)/550.;
  color=vec4(sky,1.);
}

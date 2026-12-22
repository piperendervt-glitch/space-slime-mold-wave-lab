// Maxwell Yee scheme. Fields H are in E units (scaled by impedance of free space).
// Staggering: Ex(i+1/2,j,k), Ey(i,j+1/2,k), Ez(i,j,k+1/2).
// X varies fastest. Material occupancy is volume averaged around each E edge.
// The graded outer damping zone is a sponge, not a PML.
#define NX @{NX}
#define NY @{NY}
#define NZ @{NZ}
#define XY (NX*NY)
#define V (NX*NY*NZ)
#define IP @{IP}
#define KP @{KP}
// Interpolate Ex,Ey,Ez,Hx,Hy,Hz on a common grid vertex, then accumulate
// the complex Fourier coefficients for all six faces on both vacuum boxes.
extern "C" __global__ void surface(const float* __restrict__ e, const float* __restrict__ h,
                                 const int* __restrict__ pos, float* __restrict__ acc,
                                 int n, float c, float s){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    int p=i+blockIdx.y*NX;
    if(i>=NX || p>=n)return;
    int q=pos[p];
    float u[6];
    u[0]=.5f*(e[q]+e[q-1]);
    u[1]=.5f*(e[V+q]+e[V+q-NX]);
    u[2]=.5f*(e[2*V+q]+e[2*V+q-XY]);
    u[3]=.25f*(h[q]+h[q-NX]+h[q-XY]+h[q-XY-NX]);
    u[4]=.25f*(h[V+q]+h[V+q-1]+h[V+q-XY]+h[V+q-XY-1]);
    u[5]=.25f*(h[2*V+q]+h[2*V+q-1]+h[2*V+q-NX]+h[2*V+q-NX-1]);
    for(int m=0;m<6;m++){
        acc[p+m*n]+=u[m]*c;
        acc[p+(m+6)*n]+=u[m]*s;
    }
}
#define LIMITS int i=blockIdx.x*blockDim.x+threadIdx.x; int j=blockIdx.y;int k=blockIdx.z; int q=i+NX*j+XY*k; if(i<=0 || i>=NX-1 || j<=0 || j>=NY-1 || k<=0 || k>=NZ-1)return;
#define POSN (q)
#define GAIN (ax[i]*ay[j]*az[k])
extern "C" __global__ void magnet(float* __restrict__ h,const float* __restrict__ e,
const float* __restrict__ ax,const float* __restrict__ ay,const float* __restrict__ az,float s){
    LIMITS
    const float f=GAIN;
    float x=e[q],y=e[q+V],z=e[q+2*V];
    h[q]=f*(h[q]-s*((e[q+NX+2*V]-z)-(e[q+XY+V]-y)));
    h[q+V]=f*(h[q+V]-s*((e[q+XY]-x)-(e[q+1+2*V]-z)));
    h[q+2*V]=f*(h[q+2*V]-s*((e[q+1+V]-y)-(e[q+NX]-x)));
}
extern "C" __global__ void electric(float* __restrict__ e,const float* __restrict__ h,
const float* __restrict__ ax,const float* __restrict__ ay,const float* __restrict__ az,
const unsigned char* __restrict__ occ,const float* __restrict__ aa,const float* __restrict__ bb,
const float* __restrict__ src,float a){
    LIMITS
    const float f=GAIN;
    float x=h[q],y=h[q+V],z=h[q+2*V];
    int xx=occ[q],yy=occ[q+V],zz=occ[q+2*V];
    float sy=(k==IP)?src[j*NX+i]*a:0.f;
    e[q]=f*(aa[xx]*e[q]+bb[xx]*((z-h[q-NX+2*V])-(y-h[q-XY+V])));
    e[q+V]=f*(aa[yy]*e[q+V]+bb[yy]*((x-h[q-XY])-(z-h[q-1+2*V])+sy));
    e[q+2*V]=f*(aa[zz]*e[q+2*V]+bb[zz]*((y-h[q-1+V])-(x-h[q-NX])));
}

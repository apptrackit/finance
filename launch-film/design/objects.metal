// World units in half-card widths. Positive z faces the camera.
// Anisotropic sweep lights, rounded solids, synthetic guilloche and chip engraving.
#include <metal_stdlib>
using namespace metal;
typedef float2 V;
typedef float3 C;
float hash(V p) {
  float3 q = fract(float3(p.xyx)*float3(.1031,.1030,.0973));
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float ease(float x, float a, float b){return smoothstep(a,b,x);}
float bell(float x,float w){return exp(-x*x/(w*w));}
V rot(V p,float a) {return V(p.x*cos(a)-p.y*sin(a),p.y*cos(a)+p.x*sin(a));}
float box(V p,V r,float b){
  V d=abs(p)-r+b;return min(max(d.x,d.y),0.f)+length(max(d,0.f))-b;
}
float line(V p,V a,V b){
  V d=b-a;return length(p-a-d*saturate(dot(p-a,d)/dot(d,d)));
}
float roundEdge(float d,float z,float b) {
  V q=V(d,z)+b;
  return length(max(q,0.f))+min(0.f,max(q.x,q.y))-b;
}
float cutF(V p){
  p*=.91;
  float d=box(p-V(-.318,0),V(.122,.54),.009);
  d=min(d,box(p-V(0,.418),V(.44,.122),.009));
  return min(d,box(p-V(-.122,-.031),V(.318,.122),.009));
}
float solid(C p,int k){
  if(k==9)return roundEdge(cutF(p.xy),abs(p.z)-.075,.016);
  bool icon=k==8;
  return roundEdge(box(p.xy,icon?V(1):V(1,.63),icon?.24:.088),abs(p.z)-(icon?.12:.019),icon?.048:.009);
}
// The tabletop softboxes are reflected in world space.
C sky(C v, float t, float blur){
  v.xy=rot(v.xy,.36+.17*sin(t*1.7));
  float a=v.x+sin(t*1.39)*.49;
  return C(.009,.026,.067)
    + C(.62,.87,1.3)*(bell(a+.62,.056+blur)+.3*bell(a+.73,.014+blur))
    + C(.98,1.,1.08)*bell(a-.53,.18+blur)*1.5
    + C(.08,.27,1.)*bell(v.y+.8,.19+blur)*2.
    + C(.24,.57,1.25)*bell(v.y-.73,.13+blur)*2.
    + C(.87,.96,1.)*bell(v.x-v.y-.38,.027+blur);
}
C material(C p,C n,C wn,C ray,int k,float f,float occ){
  C view=reflect(ray,wn);
  V a=p.xy;
  float t=f/30., nz=abs(n.z);
  C env=sky(view,t,.01);
  float sweep=a.x+.4*a.y+sin(t*1.53)*1.6;
  float rim=pow(saturate(1.+dot(ray,wn)),3.f);
  float grain=hash(floor(a*1460.))-.5;
  float brush=hash(floor(a*V(12,1800)))-.5;
  if(k==9) {
    C silver=C(.60,.71,.88)+C(.5)*bell(sweep,.74)+.23*a.y+.04*grain;
    C side=C(.06,.13,.28)+env*.78;
    return mix(side,silver,ease(nz,.89,.999))+.3*rim;
  }
  if(k==8){
    float bevel=-box(a,V(1),.24);
    C dark=C(.008,.015,.025)+C(.08,.16,.29)*bell(sweep,.5)+C(.08,.22,.52)*bell(a.y+.92,.32);
    dark+=grain*.013+brush*.009;
    C edge=C(.013,.05,.16)+env*C(.48,.73,1.25);
    dark+=.35*env*bell(bevel-.061,.002);
    dark*=1.-.7*exp(-16.*max(cutF(a+V(-.024,.047)),0.f));
    return mix(edge,dark,ease(nz,.86,1.))+.23*rim;
  }
  C base=k==0?C(.046,.11,.24):k==1?C(.09,.34,.92):k==2?C(.62,.78,.9):k==3?C(.1,.45,.51):k==4?C(.21,.17,.48):C(.065,.14,.42);
  float sd=-box(a,V(1,.63),.088);
  float light=bell(sweep,.72);
  C face=base*(.38+light*.81+.42*a.y+.14*a.x)+C(.047,.075,.126)+grain*.039+brush*.02;
  face+=C(.167,.23,.33)*bell(sweep,.42)+env*.047;
  // Fine, concentric wave engraving that bends around a second moving centre.
  float curve=length((a-V(.79+.16*sin(k*2.f),.64))*V(.8,1.))+.081*sin(a.y*5.+k)*cos(a.x*3.1+.2*k);
  float groove=bell(fract(curve*39.)-.5,.112);
  face+=C(.6,.81,1.)*groove*(.134+.67*bell(sweep,.22))*ease(a.x,-.55,.65);
  face+=.4*bell(sd-.036,.0012);
  V chip=a-V(-.69,.035);
  if(box(chip,V(.144,.114),.027)<0.){
    float x=abs(chip.x),y=abs(chip.y);
    float path=min(abs(x-.054),abs(y-.04));
    if(x<.052 && y<.069)path=.1;
    path=min(path,abs(box(chip,V(.054,.069),.02)));
    path=min(path,line(abs(chip),V(.054,.056),V(.142,.114)));
    face=(C(.78,.76,.65)+brush*.05+grain*.061)*(.57+.6*bell(sweep-.19,.43)+.49*bell(chip.y+chip.x*.5,.062))*(.21+.79*ease(path,.0017,.0034));
  }
  // Contactless emblem and four recessed dots.
  V c=a-V(-.615,.035);
  for(int j=0;j<4;j++) {
    if(abs(length(c)-(.136+.028*j))<.005 && abs(c.y)<.45*c.x) face=C(.95);
    if(length(a-V(-.793+.088*j,-.433))<.023) face=C(.96);
  }
  // Abstract interchange of two polished disks.
  if(length(abs(a-V(.69,-.407))-V(.064,0))<.103)face=mix(face,C(.95)+env*.3,.67);
  C edge=env*.83+base*.31+C(.03,.065,.09);
  return mix(edge,face,ease(nz,.93,.999))*(.28+occ*.72)+rim*.23;
}
struct Pose { C loc; C angles; };
C local(C p, C r){
  p.yz=rot(p.yz,-r.x); p.xz=rot(p.xz,-r.y);p.xy=rot(p.xy,-r.z);return p;
}
C world(C p,C r){
  p.xy=rot(p.xy,r.z);p.xz=rot(p.xz,r.y);p.yz=rot(p.yz,r.x);return p;
}
C shade(V uv, float f){
  bool logo=f>=179.;
  float t=logo?f-180.:f;
  float zone=ease(t,3.,61.),close=ease(t,107.,145.),flip=ease(t,129.,164.);
  float reveal=1.-pow(1.-ease(t,-12.,59.),2.f),left=ease(t,32.,68.);
  float zoom=logo?mix(.24,3.54,reveal)+t*.0011:mix(.51,1.52,zone)+.001*t-.45*close-.62*flip;
  V offset=logo?V((.79*left)*zoom,0):V(-1.69*zone-.54*(1.-zone)+1.69*close,-.1*(1.-zone));
  V q=uv*zoom+offset;
  C eye=C(offset,6.),ray=normalize(C(q,0)-eye);
  float near=100.;
  float edgeGlow=bell(length(uv-V(.36,.1)),.95);
  C col=C(.002,.006,.02)+C(.013,.072,.168)*edgeGlow;
  for(int j=0;j<(logo?2:6);j++){
    int k=logo?8+j:j;
    float i=float(j);
    Pose obj;
    if(logo){
      obj.angles=C(-.48*(1.-reveal)-.04*sin(t*.036),-1.32*(1.-reveal)+.14*sin(t*.04)*reveal,-.37*(1.-reveal));
      obj.loc=world(C(0,0,float(j)*.188),obj.angles);
    }else{
      float spread=ease(t,10.+i*2.7,64.+i*2.7)*(1.-ease(t,102.+i*2.7,128.+i*2.7));
      float phase=i*.92+.48+t*.0037;
      C angle=C(-.38+.5*zone-.58*close,-.5+.81*zone+.31*close+.92*flip,.39+.12*zone-flip*.51);
      V step=V(cos(phase)*1.12,sin(phase)*1.13)*spread;
      obj.loc=world(C(step,-.047*i-(i*.49+.09)*spread),angle);
      obj.angles=angle+C(.22*sin(phase)*spread,.28*cos(phase)*spread,spread*(.75-i*.53)-.2*zone+.2*close);
    }
    C ro=local(eye-obj.loc,obj.angles),rd=local(ray,obj.angles);
    C r=logo?C(1.,1.,.12):C(1.,.63,.02);
    C lo=(-r-ro)/rd,hi=(r-ro)/rd;
    C m=min(lo,hi),b=max(lo,hi);
    float d=max(m.x,max(m.y,m.z)),end=min(near,min(b.x,min(b.y,b.z)));
    if(d>end) continue;
    for(int s=0;s<55;s++){
      C p=ro+rd*d;
      float hit=solid(p,k);
      if(hit<.00017){
        C h=C(.00023,0,0);
        C n=normalize(C(solid(p+h.xyy,k)-solid(p-h.xyy,k),solid(p+h.yxy,k)-solid(p-h.yxy,k),solid(p+h.yyx,k)-solid(p-h.yyx,k)));
        float occ=logo?1.:1.-.33*min(i,2.f)*ease(t,105.,141.);
        col=material(p,n,world(n,obj.angles),ray,k,f,occ);
        near=d;break;
      }
      d+=hit;
      if(d>end) break;
    }
  }
  return col;
}
// The allocations and start angle correspond to the real portfolio screen.
float sector(C p,int k) {
  const float a[]={0,.5748988,.77732794,.9325236,1};
  float start=a[k],end=a[k+1];
  float mid=(end+start)*M_PI_F;
  V xy=rot(p.xy,mid);
  float limit=(end-start)*M_PI_F;
  float d=max(abs(length(xy)-.876)-.124,
              abs(xy.x)*cos(limit)-xy.y*sin(limit)+.0105);
  return roundEdge(d,abs(p.z)-.155,.017);
}
C portfolio(V uv,float f){
  float t=f-300;
  float zoom=.53+.74*ease(t,-12.,21.)+.1*t/75.;
  float settle=ease(t,11.,74.);
  V offset=V(-.812*zoom*ease(t,-11.,19.),.32*(1.-ease(t,-10.,31.)));
  C eye=C(offset,6.),ray=normalize(C(uv*zoom,-6.));
  C r=C(-.9*(1.-settle),.4*(1.-settle),.52*(1.-settle)-1.5*(1.-ease(t,-21.,18.)));
  C ro=local(eye,r),rd=local(ray,r);
  float near=100;
  C col=C(.002,.016,.045)+C(.018,.099,.23)*bell(length(uv-V(.68,0)),.87);
  for(int j=0;j<4;j++){
    float s=1.-ease(t,12.+j*3,45.+j*3);
    C origin=ro-C(0,0,(.09-j*.069)*s);
    float d=(.156-origin.z)/rd.z;
    for(int k=0;k<88;k++){
      if(d>near || d>10.)break;
      C p=origin+rd*d;
      float sd=sector(p,j);
      if(sd<.00012){
        C h=C(.0002,0,0);
        C n=normalize(C(sector(p+h.xyy,j)-sector(p-h.xyy,j),sector(p+h.yxy,j)-sector(p-h.yxy,j),sector(p+h.yyx,j)-sector(p-h.yyx,j)));
        C wn=world(n,r);
        C base=j==0?C(.2,.52,1.):j==1?C(.49,.29,1.):j==2?C(.008,.76,.68):C(.99,.52,.025);
        C env=sky(reflect(ray,wn),t*.04,.025);
        float sweep=bell(p.x+p.y*.71-1.6*cos(t*.093),.48);
        float brush=hash(V(floor(length(p)*1200),2.))-.5;
        float diffuse=.57+.38*n.z+.17*p.y+.11*brush;
        float edge=bell(abs(length(p.xy)-.876)-.096,.0014);
        col=base*diffuse+.43*sweep*base+.18*sweep+.33*edge+.037*env;
        col=mix(env*(.24+.52*base)+base*.22,col,ease(n.z,.71,1.));
        near=d;break;
      }
      d+=sd;
    }
  }
  return col;
}
kernel void image(device uchar4* out [[buffer(0)]],constant int4& info [[buffer(1)]],uint2 id [[thread_position_in_grid]]){
  V size=V(info.xy);C col=0;
  for(int s=0;s<info.w;s++){
    float u=(s+.5)/float(info.w);
    V aa=V(u,fract(s*.618034+.18));
    V uv=(2.*(V(id)+aa)-size)/size.y*V(1,-1);
    float motion=info.z>=180?.29:.46;
    float frame=info.z+(u-.5)*motion;
    col+=info.z>=300?portfolio(uv,frame):shade(uv,frame);
  }
  col/=info.w;
  col+=.006*(hash(V(id))-.5);
  out[id.x+info.x*id.y]=uchar4(uchar3(saturate(col)*255.+.5),255);
}

/* Native WebGL food studio. Procedural, triangulated 3D models;
   no remote model library or image-based rotation. */
(() => {
window.foodStudios={};
function createStudio(viewer){
const category=viewer.dataset.viewer,canvas=viewer.querySelector('canvas');
if(window.foodStudios[category])return;
let gl=null;try{gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true})}catch(_){}
const software=!gl;const ctx=software?canvas.getContext('2d',{alpha:true}):null;
const fail=()=>{viewer.classList.add('no-gl');viewer.querySelector('.view-label').textContent='CINEMATIC PHOTO VIEW';viewer.querySelector('.drag-hint').textContent='3D rendering is unavailable in this browser.';window.foodStudios[category]={rotate(){},pause(){},progress(){},pointer(){},nudge(){}}};
if(software&&!ctx){fail();return}

const vert=`attribute vec3 aPos;attribute vec3 aNormal;attribute vec3 aColor;attribute vec2 aMat;
uniform mat4 uVP; varying vec3 vPos;varying vec3 vNormal;varying vec3 vColor;varying vec2 vMat;
void main(){vPos=aPos;vNormal=aNormal;vColor=aColor;vMat=aMat;gl_Position=uVP*vec4(aPos,1.0);}`;
const frag=`precision highp float;varying vec3 vPos;varying vec3 vNormal;varying vec3 vColor;varying vec2 vMat;uniform vec3 uEye;
float hash(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){vec3 n=normalize(vNormal),v=normalize(uEye-vPos);
float coarse=noise(vPos*13.), fine=noise(vPos*94.),grain=noise(vPos*230.);
float strength=.06;float colourNoise=.16;float m=vMat.y;
if(m>0.5&&m<1.5){strength=.14;colourNoise=.28;} // baked bread
if(m>1.5&&m<2.5){strength=.24;colourNoise=.42;} // roast meat
if(m>2.5&&m<3.5){strength=.04;colourNoise=.23;} // cheese
if(m>3.5&&m<4.5){strength=.09;colourNoise=.28;} // leaves
if(m>4.5&&m<5.5){strength=.08;colourNoise=.22;} // crust
vec3 bump=vec3(noise(vPos*74.+vec3(.33,0,0))-fine,noise(vPos*74.+vec3(0,.44,0))-fine,noise(vPos*74.+vec3(0,0,.47))-fine);
n=normalize(n+bump*strength);
vec3 l=normalize(vec3(-2.9,5.5,3.8)),rim=normalize(vec3(3.6,3.2,-4.0)),fill=normalize(vec3(-3.0,1.4,-2.8));
float d=max(dot(n,l),0.),r=max(dot(n,rim),0.),f=max(dot(n,fill),0.);
float spec=pow(max(dot(n,normalize(l+v)),0.),mix(85.,8.,vMat.x));
float rr=pow(max(dot(n,normalize(rim+v)),0.),mix(65.,8.,vMat.x));
vec3 base=vColor*(1.+(coarse-.5)*colourNoise+(fine-.5)*colourNoise*.7+(grain-.5)*colourNoise*.22);
float ambient=.28+.16*max(n.y,0.);
vec3 light=vec3(ambient)+vec3(1.17,1.04,.81)*d*.83+vec3(1.,.65,.26)*r*.54+vec3(.5,.56,.64)*f*.22;
vec3 col=base*light + vec3(1.,.86,.61)*spec*(.29*(1.-vMat.x)) + vec3(1.,.66,.29)*rr*.31*(1.-vMat.x);
if(m<.5)col*=.62;
col=pow(max(col,vec3(0.)),vec3(.86));gl_FragColor=vec4(clamp(col,0.,1.),1.);}`;
function shader(kind,src){const s=gl.createShader(kind);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
let prog;if(gl)try{prog=gl.createProgram();gl.attachShader(prog,shader(gl.VERTEX_SHADER,vert));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,frag));gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog)}catch(e){console.warn('WebGL shader unavailable',e);fail();return}
const loc={};if(gl){['aPos','aNormal','aColor','aMat'].forEach(k=>loc[k]=gl.getAttribLocation(prog,k));['uVP','uEye'].forEach(k=>loc[k]=gl.getUniformLocation(prog,k));}
const TAU=Math.PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), mix=(a,b,t)=>a+(b-a)*t, rgb=(r,g,b)=>[r/255,g/255,b/255];
const colMix=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>{let d=Math.hypot(...a)||1;return a.map(x=>x/d)};
let seed=38714;function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function wave(a,b){return Math.sin(a*11+b*8)*.46+Math.sin(a*23-b*13)*.25+Math.sin(a*39+b*17)*.16+Math.sin(a*7+b*37)*.13}
let data=[];
function surface(fn,nu,nv,color,rough,mat,flip=false){
 if(software){nu=Math.max(8,Math.round(nu*.61));nv=Math.max(5,Math.round(nv*.63))}const rows=[];for(let j=0;j<=nv;j++){const v=j/nv, row=[];for(let i=0;i<=nu;i++){const u=i/nu;const pos=fn(u,v);const eps=.0003;
  let du=sub(fn((u+eps)%1,v),fn((u-eps+1)%1,v)),dv=sub(fn(u,Math.min(v+eps,1)),fn(u,Math.max(v-eps,0)));
  let n=norm(flip?cross(du,dv):cross(dv,du));if(Math.hypot(...n)<.01)n=[0,v<.5?-1:1,0];
  const c=typeof color==='function'?color(u,v,pos):color;row.push([...pos,...n,...c,rough,mat]);
 }rows.push(row)}
 for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){let a=rows[j][i],b=rows[j][i+1],c=rows[j+1][i],d=rows[j+1][i+1];data.push(...a,...c,...b,...b,...c,...d)}
}
function profileAt(profile,v){let t=v*(profile.length-1),k=Math.min(profile.length-2,Math.floor(t));const f=t-k,p0=profile[Math.max(0,k-1)],p1=profile[k],p2=profile[k+1],p3=profile[Math.min(profile.length-1,k+2)];return [0,1].map(i=>.5*((2*p1[i])+(-p0[i]+p2[i])*f+(2*p0[i]-5*p1[i]+4*p2[i]-p3[i])*f*f+(-p0[i]+3*p1[i]-3*p2[i]+p3[i])*f*f*f))}
function lathe(profile,opts={}){
 const {x=0,z=0,nu=110,nv=60,irregular=.01,rough=.65,mat=1,color=rgb(160,110,50),wobble=0}=opts;
 surface((u,v)=>{let a=u*TAU,[r,y]=profileAt(profile,v);let w=wave(a,v);r=Math.max(0,r*(1+w*irregular));return[x+r*Math.cos(a),y+w*wobble*Math.min(1,r*2),z+r*Math.sin(a)]},nu,nv,color,rough,mat)
}
function ellipsoid(x,y,z,rx,ry,rz,color,rough=.6,mat=1,angle=0,jitter=0,n=16){
 surface((u,v)=>{const a=u*TAU,t=(v-.5)*Math.PI;const w=1+jitter*wave(a,v);let xx=rx*Math.cos(t)*Math.cos(a)*w,zz=rz*Math.cos(t)*Math.sin(a)*w;return[x+xx*Math.cos(angle)-zz*Math.sin(angle),y+ry*Math.sin(t)*w,z+xx*Math.sin(angle)+zz*Math.cos(angle)]},n,Math.max(8,Math.floor(n/2)),color,rough,mat)
}
function ring(major,minor,y,color,rough=.7,mat=0,irregular=.009,x=0,z=0,nu=100,nv=20){
 surface((u,v)=>{let a=u*TAU,b=v*TAU,w=wave(a,v),r=major*(1+irregular*wave(a,0))+minor*(1+w*irregular*2)*Math.cos(b);return[x+Math.cos(a)*r,y+minor*Math.sin(b)*(1+w*irregular*2),z+Math.sin(a)*r]},nu,nv,color,rough,mat)
}
function plate(){
 lathe([[0,-.15],[1.5,-.15],[2.0,-.13],[2.24,-.095],[2.28,.01],[2.21,.14],[2.04,.12],[1.92,.045],[0,.045]],{nu:112,nv:40,color:(u,v)=>colMix(rgb(25,25,25),rgb(51,45,35),.6*v),mat:0,rough:.22,irregular:0});
 ring(2.22,.014,.07,rgb(183,135,65),.3,3,0,0,0,110,8)
}
function layer(profile,base,peak,mat,rough,irregular,wobble){
 lathe(profile,{color:(u,v)=>colMix(base,peak,clamp(v*.78+.12+wave(u*TAU,v)*.13,0,1)),mat,rough,irregular,wobble})
}
function lettuce(y,r){
 surface((u,v)=>{let a=u*TAU;let r1=.28+(r-.28)*v;let frill=(Math.sin(a*17)+.55*Math.sin(a*31)+.34*Math.cos(a*49))*.105;const rr=r1*(1+(frill+.025*Math.sin(a*8))*v*v); const yy=y+.085*Math.sin(a*16+v*7)*v+.067*Math.cos(a*27)*v*v+.04*Math.sin(v*16+a*9);return[rr*Math.cos(a),yy,rr*Math.sin(a)]},150,25,(u,v)=>colMix(rgb(47,83,21),rgb(104,134,43),.38+.42*Math.sin(u*61+v*7)*Math.sin(u*93)+v*.17),.76,4,true);
 // isolated curled leaves give the green layer a real ruffled silhouette
 for(let j=0;j<33;j++){let a=rnd()*TAU,rr=r*(.83+rnd()*.11);ellipsoid(Math.cos(a)*rr,y+(rnd()-.5)*.11,Math.sin(a)*rr,.16,.035,.10,rgb(49+rnd()*40,92+rnd()*41,23),.85,4,a,0.2,10)}
}
function cheeseSlice(y,r,shade){
 const col=shade||rgb(206,130,35);
 surface((u,v)=>{let a=u*TAU,rmax=r/(Math.pow(Math.pow(Math.abs(Math.cos(a)),6)+Math.pow(Math.abs(Math.sin(a)),6),1/6)),rr=rmax*v;let drip=Math.pow(Math.abs(Math.sin(a*2)),4)*.18*v*v*v;return[Math.cos(a)*rr,y-.045*v-drip+.009*Math.sin(a*7),Math.sin(a)*rr]},104,34,(u,v)=>colMix(col,rgb(234,180,81),.22+.16*wave(u*TAU,v)),.28,3,true);
 // melted folded cheese drips
 for(let j=0;j<9;j++){let a=(j/9)*TAU+.1;let rad=r*.97;ellipsoid(Math.cos(a)*rad,y-.11-rnd()*.04,Math.sin(a)*rad,.15,.10,.10,col,.3,3,a,.14,16)}
}
function patty(y,r){
 layer([[0,y-.11],[r*.80,y-.11],[r*.96,y-.08],[r,y-.025],[r*.99,y+.06],[r*.88,y+.11],[0,y+.11]],rgb(105,49,18),rgb(207,110,30),2,.8,.048,.047)
 // Browned crust beads provide geometric micro-relief rather than a flat cylinder.
 for(let j=0;j<145;j++){const a=rnd()*TAU,rr=r*(.93+rnd()*.055),yy=y+(rnd()-.5)*.17;const sr=.035+rnd()*.048;ellipsoid(rr*Math.cos(a),yy,rr*Math.sin(a),sr,sr*(.55+rnd()*.6),sr*.85,rgb(159+rnd()*64,77+rnd()*50,18+rnd()*21),.85,2,a,.22,9)}
}
function burger(){
 data=[];seed=27813;plate();
 layer([[0,.09],[.95,.09],[1.27,.12],[1.43,.23],[1.47,.37],[1.41,.52],[1.28,.57],[0,.57]],rgb(137,68,20),rgb(231,156,59),1,.54,.018,.018);
 lettuce(.62,1.53);
 for(let j=0;j<3;j++){const a=j*TAU/3;lathe([[0,.66],[.64,.66],[.68,.69],[.67,.78],[.6,.8],[0,.8]],{x:.48*Math.cos(a),z:.48*Math.sin(a),nu:48,nv:22,irregular:.025,color:rgb(157,43,29),rough:.52,mat:4})}
 patty(.91,1.36);cheeseSlice(1.04,1.25);patty(1.29,1.37);cheeseSlice(1.43,1.25,rgb(207,135,42));
 // pickled onion ribbons and glistening brown sauce under the crown
 for(let j=0;j<7;j++){let a=j*TAU/7;ring(.26+.13*rnd(),.037,1.58+rnd()*.035,rgb(192,127,58),.42,3,.09,.74*Math.cos(a),.74*Math.sin(a),34,9)}
 const bunProfile=[[0,1.59],[1.0,1.59],[1.32,1.64],[1.46,1.73],[1.47,1.88],[1.4,2.04],[1.27,2.23],[1.04,2.42],[.74,2.57],[.37,2.66],[0,2.70]];
 lathe(bunProfile,{nu:160,nv:90,irregular:.016,wobble:.02,mat:1,rough:.33,color:(u,v,pos)=>{let t=clamp((pos[1]-1.6)/1.05,0,1);return colMix(rgb(202,124,39),rgb(145,65,19),clamp(t*.77+.1+.16*wave(u*TAU,v),0,1))}});
 // Seeds lie against the domed brioche surface with varied orientations.
 for(let j=0;j<178;j++){let a=rnd()*TAU,rad=Math.sqrt(rnd())*1.36;let profile=bunProfile.slice(3);let yy=2.68;for(let i=0;i<profile.length-1;i++){if(rad<=profile[i][0]&&rad>=profile[i+1][0]){yy=mix(profile[i][1],profile[i+1][1],(profile[i][0]-rad)/(profile[i][0]-profile[i+1][0]));break}}
  const sz=.055+rnd()*.028;ellipsoid(rad*Math.cos(a),yy+.021,rad*Math.sin(a),sz,.024,sz*.36,rgb(233+rnd()*17,205+rnd()*25,145+rnd()*35),.63,1,a+rnd()*TAU,.05,11)}
 return new Float32Array(data)
}
function topping(x,z,y,kind){
 let a=rnd()*TAU;
 if(kind===0){let dark=rgb(125,44,17);ellipsoid(x,y,z,.15+rnd()*.08,.095+rnd()*.055,.14+rnd()*.07,dark,.81,2,a,.22,19);ellipsoid(x+.032,y+.065,z-.015,.11,.08,.1,rgb(190,86,26),.78,2,a,.22,14)}
 if(kind===1){lathe([[0,y-.01],[.15,y-.01],[.16,y+.02],[.15,y+.045],[0,y+.045]],{x,z,nu:29,nv:10,irregular:.04,color:(u,v)=>colMix(rgb(123,32,20),rgb(173,65,34),.4+.3*wave(u*TAU,v)),rough:.59,mat:2});for(let k=0;k<5;k++){let ang=rnd()*TAU,rad=rnd()*.12;ellipsoid(x+rad*Math.cos(ang),y+.052,z+rad*Math.sin(ang),.017,.007,.025,rgb(239,177,112),.8,1,ang,.1,8)}}
 if(kind===2){ring(.115,.021,y+.017,rgb(155,102,130),.48,4,.20,x,z,30,7)}
 if(kind===3){ring(.10,.026,y+.025,rgb(52,106,35),.58,4,.16,x,z,24,9)}
 if(kind===4){ellipsoid(x,y+.014,z,.12,.025,.048,rgb(54,93,28),.72,4,a,.31,18)}
}
function pizza(){
 data=[];seed=811223;plate();
 layer([[0,.09],[1.72,.09],[1.99,.115],[2.04,.18],[2.03,.25],[1.97,.30],[1.77,.33],[0,.33]],rgb(123,60,20),rgb(224,150,60),5,.73,.025,.020);
 // Hand-shaped crust with irregular air bubbles
 ring(1.87,.20,.25,(u,v)=>colMix(rgb(112,48,12),rgb(236,165,75),clamp(.48+Math.sin(v*TAU)*.21+wave(u*TAU,v)*.37,0,1)),.65,5,.036,0,0,160,43);
 // Tomato and cheese top sit inside the raised crust.
 lathe([[0,.31],[1.59,.31],[1.80,.30],[1.82,.33],[1.69,.357],[0,.357]],{color:rgb(132,40,19),mat:3,rough:.63,irregular:.027,wobble:.008});
 surface((u,v)=>{let a=u*TAU,rad=v*1.76*(1+wave(a,.3)*.024);return[rad*Math.cos(a),.358+.018*Math.sin(a*12+v*21)*v+.014*wave(a,v),rad*Math.sin(a)]},130,53,(u,v)=>colMix(rgb(218,151,65),rgb(242,204,126),.52+.39*wave(u*TAU,v)),.36,3,true);
 // Blistered cheese pools with roasted crumb details.
 for(let j=0;j<62;j++){let a=rnd()*TAU,r=Math.sqrt(rnd())*1.65;ellipsoid(r*Math.cos(a),.375+rnd()*.009,r*Math.sin(a),.035+rnd()*.071,.009+rnd()*.022,.045+rnd()*.05,rgb(150+rnd()*80,70+rnd()*80,19+rnd()*49),.62,5,a,.28,12)}
 // Deliberate spacing and distinct toppings across the pie.
 for(let j=0;j<72;j++){let a=j*2.39996+.14*rnd(),r=Math.sqrt((j+.5)/72)*1.65;let x=r*Math.cos(a),z=r*Math.sin(a);topping(x,z,.39,j%5===0?1:j%5===1?0:j%5===2?3:j%5===3?2:4)}
 // Charred bubbles around hand-stretched crust.
 for(let j=0;j<140;j++){let a=rnd()*TAU,b=.35+rnd()*2.2,rr=1.87+.18*Math.cos(b),y=.25+.19*Math.sin(b);const sr=.012+rnd()*.052;ellipsoid(rr*Math.cos(a),y,rr*Math.sin(a),sr,.012+rnd()*.014,sr*.70,rgb(65+rnd()*75,27+rnd()*48,10+rnd()*23),.68,5,a,.20,10)}
 return new Float32Array(data)
}

// A filled, open-ended flatbread mesh. All filling pieces are triangulated
// in world space with independent geometry, lighting and surface normals.
function moveMesh(start,rot,az,x,y,z){
 const cz=Math.cos(rot),sz=Math.sin(rot),ca=Math.cos(az),sa=Math.sin(az);
 for(let k=start;k<data.length;k+=11){
   const px=data[k],py=data[k+1],pz=data[k+2],xx=px*cz-py*sz,yy=px*sz+py*cz;
   data[k]=xx*ca-pz*sa+x;data[k+1]=yy+y;data[k+2]=xx*sa+pz*ca+z;
   const nx=data[k+3],ny=data[k+4],nz=data[k+5],nnx=nx*cz-ny*sz,nny=nx*sz+ny*cz;
   data[k+3]=nnx*ca-nz*sa;data[k+4]=nny;data[k+5]=nnx*sa+nz*ca;
 }
}
function wrapUnit(type,length,r,rot,az,x,y,z){
 const start=data.length,L=length/2,crisp=type==='roll';
 const bread=crisp?rgb(219,150,67):rgb(210,163,101),toast=crisp?rgb(112,54,20):rgb(117,69,34);
 // Hollow lip, closed folded base and irregular open end.
 lathe([[0,-L],[r*.47,-L],[r*.80,-L+.07],[r*.99,-L+.24],[r,-L*.42],[r*.99,L*.35],[r*1.025,L-.06],[r*.98,L+.025],[r*.86,L+.035],[r*.79,L-.08],[r*.78,L-.23],[0,L-.25]],{
  nu:135,nv:82,irregular:crisp?.053:.027,wobble:crisp?.03:.047,mat:crisp?5:1,rough:crisp?.62:.7,
  color:(u,v,pos)=>{let a=u*TAU,py=pos[1],spot=(Math.sin(a*19+py*12)+Math.sin(a*7-py*19)+Math.sin(a*29+py*23))/3;let scorched=Math.pow(Math.max(0,spot),2.2)*.87;let layers=crisp?.15*(.5+.5*Math.sin(py*36+a*8)):0;return colMix(bread,toast,clamp(scorched+layers+.10*wave(a,v),0,.85))}
 });
 // Curved outer flap and slight diagonal overlap seam.
 surface((u,v)=>{const a=(u*.76+.07)*TAU+v*.58;const rr=r*(1.008+.037*Math.sin(v*Math.PI)+.014*wave(a,v));let yy=mix(-L+.13,L+.014,v)+(.07*Math.sin(a*2))*v*v;return[rr*Math.cos(a),yy,rr*Math.sin(a)]},88,52,(u,v)=>colMix(bread,toast,.12+.19*Math.max(0,wave(u*TAU,v))+.08*(crisp?.6:0)),.7,crisp?5:1);
 // Internal food bed and texture of torn grilled chicken.
 ellipsoid(0,L-.11,0,r*.81,.18,r*.81,rgb(163,103,46),.85,2,.2,.11,36);
 for(let j=0;j<56;j++){let a=j*2.39996,rr=Math.sqrt((j+.5)/56)*r*.79,xx=rr*Math.cos(a),zz=rr*Math.sin(a),yy=L-.04+rnd()*.14;
  let choice=j%7;if(choice<3){let c=colMix(rgb(143,65,21),rgb(229,166,86),rnd()*.8);ellipsoid(xx,yy,zz,.085+rnd()*.08,.055+rnd()*.09,.055+rnd()*.07,c,.76,2,a,.29,14)}
  else if(choice<5){ellipsoid(xx,yy+.03,zz,.105+rnd()*.035,.035+rnd()*.023,.055+rnd()*.04,rgb(66+rnd()*49,105+rnd()*54,26),.77,4,a,.26,14)}
  else if(choice===5){ellipsoid(xx,yy,zz,.105,.045,.075,rgb(167,49,31),.59,4,a,.1,14)}
  else{ellipsoid(xx,yy+.07,zz,.08,.027,.044,rgb(232,218,170),.34,3,a,.24,14)}
 }
 // Organic green leaf curls around the visible cross-section.
 for(let j=0;j<15;j++){let a=j/15*TAU,rr=r*.77;ellipsoid(rr*Math.cos(a),L+.04+rnd()*.09,rr*Math.sin(a),.09,.08,.065,rgb(56+rnd()*46,108+rnd()*47,22),.79,4,a,.38,12)}
 moveMesh(start,rot,az,x,y,z);
}
function wraps(type){
 data=[];seed=type==='roll'?72123:123321;plate();
 if(type==='shawarma'){
    wrapUnit(type,2.45,.72,-.36,.32,-.10,1.29,-.12);
    wrapUnit(type,1.8,.61,-1.42,-.5,.18,.74,.75);
 }else{
    wrapUnit(type,3.13,.49,-1.52,.25,-.02,.60,-.58);
    wrapUnit(type,2.90,.48,-1.47,-.15,-.07,.59,.60);
 }
 return new Float32Array(data)
}
function bakeShadows(arr){
 const S=260,B=2.95,L=norm([-2.9,5.5,3.8]),U=norm(cross([0,1,0],L)),V=cross(L,U),depth=new Float32Array(S*S);depth.fill(-Infinity);
 const n=arr.length/11,pts=new Float32Array(n*3);
 for(let j=0,k=0;j<n;j++,k+=11){let x=arr[k],y=arr[k+1]-.8,z=arr[k+2];pts[j*3]=(x*U[0]+y*U[1]+z*U[2])/B*S*.5+S*.5;pts[j*3+1]=(x*V[0]+y*V[1]+z*V[2])/B*S*.5+S*.5;pts[j*3+2]=x*L[0]+y*L[1]+z*L[2]}
 for(let k=0;k<pts.length;k+=9){
 let ax=pts[k],ay=pts[k+1],az=pts[k+2],bx=pts[k+3],by=pts[k+4],bz=pts[k+5],cx=pts[k+6],cy=pts[k+7],cz=pts[k+8],a=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(a)<.001)continue;
 const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(S-1,Math.floor(Math.max(ax,bx,cx))),y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(S-1,Math.floor(Math.max(ay,by,cy)));for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let b=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/a,c=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/a,d=1-b-c;if(b<0||c<0||d<0)continue;let dep=az*b+bz*c+cz*d,i=y*S+x;if(dep>depth[i])depth[i]=dep}
 }
 for(let j=0,k=0;j<n;j++,k+=11){let px=Math.floor(pts[j*3]),py=Math.floor(pts[j*3+1]),z=pts[j*3+2],hit=0,num=0;for(let yy=-1;yy<=1;yy++)for(let xx=-1;xx<=1;xx++){let x=px+xx,y=py+yy;if(x<0||x>=S||y<0||y>=S)continue;num++;if(depth[y*S+x]>z+.07)hit++}let factor=1-.42*hit/(num||1);if(arr[k+10]===0)factor=1-.52*hit/(num||1);arr[k+6]*=factor;arr[k+7]*=factor;arr[k+8]*=factor}
}
function buffer(arr){bakeShadows(arr);if(software)return{arr,count:arr.length/11};let b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);return{b,count:arr.length/11}}
let model;try{model=buffer(category==='burger'?burger():category==='pizza'?pizza():wraps(category))}catch(e){console.error(e);fail();return}
if(gl){gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0)}
const perspective=(fov,aspect,n,f)=>{let q=1/Math.tan(fov/2);return [q/aspect,0,0,0,0,q,0,0,0,0,(f+n)/(n-f),-1,0,0,2*f*n/(n-f),0]};
const look=(e,t)=>{let z=norm(sub(e,t)),x=norm(cross([0,1,0],z)),y=cross(z,x);return[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1]};
const mul=(a,b)=>{let out=[];for(let c=0;c<4;c++)for(let r=0;r<4;r++){let n=0;for(let k=0;k<4;k++)n+=a[k*4+r]*b[c*4+k];out[c*4+r]=n}return out};
// Depth-buffered software triangle renderer for devices without WebGL.
// This renders the actual meshes (not image rotation) with Gouraud lighting.
let zbuf,pixels,img,projected,softLast=0;
function softwareDraw(m,vp,e){
 const w=canvas.width,h=canvas.height;if(!img||img.width!==w||img.height!==h){img=ctx.createImageData(w,h);pixels=new Uint32Array(img.data.buffer);zbuf=new Float32Array(w*h)}
 zbuf.fill(Infinity);pixels.fill(0);
 const ar=m.arr,count=m.count; if(!projected||projected.length<count*6)projected=new Float32Array(count*6);
 const light=norm([-2.9,5.5,3.8]),rim=norm([3.6,3.2,-4]),fill=norm([-3,1.4,-2.8]);
 const eye=norm(e),half=norm(add(light,eye)),rh=norm(add(rim,eye));
 let j=0;
 for(let k=0;k<ar.length;k+=11,j+=6){
  let x=ar[k],y=ar[k+1],z=ar[k+2],nx=ar[k+3],ny=ar[k+4],nz=ar[k+5];
  let cw=vp[3]*x+vp[7]*y+vp[11]*z+vp[15],inv=1/cw;
  projected[j]=(vp[0]*x+vp[4]*y+vp[8]*z+vp[12])*inv*w*.5+w*.5;
  projected[j+1]=h*.5-(vp[1]*x+vp[5]*y+vp[9]*z+vp[13])*inv*h*.5;
  projected[j+2]=(vp[2]*x+vp[6]*y+vp[10]*z+vp[14])*inv;
  let rough=ar[k+9],mat=ar[k+10],d=Math.max(0,nx*light[0]+ny*light[1]+nz*light[2]),r=Math.max(0,nx*rim[0]+ny*rim[1]+nz*rim[2]),f=Math.max(0,nx*fill[0]+ny*fill[1]+nz*fill[2]);
  let sp=Math.pow(Math.max(0,nx*half[0]+ny*half[1]+nz*half[2]),36-rough*24)*.18*(1-rough);
  let specr=Math.pow(Math.max(0,nx*rh[0]+ny*rh[1]+nz*rh[2]),24-rough*15)*.13*(1-rough);
  let amb=.32+.16*Math.max(ny,0),texture=1+(.05+.06*mat)*Math.sin(x*113+y*173+z*103)*Math.sin(x*79-z*97+y*51),dark=mat<.5?.65:1;
  projected[j+3]=Math.min(255,Math.max(0,(ar[k+6]*(amb+.93*d+.51*r+.1*f)*texture+sp+specr)*255*dark));
  projected[j+4]=Math.min(255,Math.max(0,(ar[k+7]*(amb+.87*d+.35*r+.12*f)*texture+sp*.85+specr*.7)*255*dark));
  projected[j+5]=Math.min(255,Math.max(0,(ar[k+8]*(amb+.74*d+.15*r+.14*f)*texture+sp*.65+specr*.38)*255*dark))
 }
 for(let i=0;i<count*6;i+=18){
  let ax=projected[i],ay=projected[i+1],az=projected[i+2],bx=projected[i+6],by=projected[i+7],bz=projected[i+8],cx=projected[i+12],cy=projected[i+13],cz=projected[i+14];
  let area=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(area)<.0001)continue;
  let x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.floor(Math.max(ax,bx,cx))),y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.floor(Math.max(ay,by,cy)));if(x0>x1||y0>y1)continue;
  let ai=1/area;let ra=projected[i+3],ga=projected[i+4],ba=projected[i+5],rb=projected[i+9],gb=projected[i+10],bb=projected[i+11],rc=projected[i+15],gc=projected[i+16],bc=projected[i+17];
  for(let py=y0;py<=y1;py++)for(let px=x0;px<=x1;px++){let a=((by-cy)*(px-cx)+(cx-bx)*(py-cy))*ai,b=((cy-ay)*(px-cx)+(ax-cx)*(py-cy))*ai,c=1-a-b;if(a<-.0001||b<-.0001||c<-.0001)continue;let depth=a*az+b*bz+c*cz,idx=py*w+px;if(depth>=zbuf[idx])continue;zbuf[idx]=depth;let rr=a*ra+b*rb+c*rc,gg=a*ga+b*gb+c*gc,bl=a*ba+b*bb+c*bc;pixels[idx]=0xff000000|((bl|0)<<16)|((gg|0)<<8)|(rr|0)}
 }
 ctx.putImageData(img,0,0)
}
const profile={
 pizza:{angle:.48,tilt:.61,center:.28,distance:8.6,sweep:1.45,rise:.23,zoom:.65},
 burger:{angle:.75,tilt:.20,center:1.23,distance:8.5,sweep:-1.24,rise:.25,zoom:.58},
 shawarma:{angle:.48,tilt:.29,center:1.16,distance:8.2,sweep:1.8,rise:.16,zoom:.61},
 roll:{angle:.38,tilt:.49,center:.50,distance:8.3,sweep:-1.8,rise:-.17,zoom:.55}
}[category];
let scroll=0,userAngle=0,angle=profile.angle,tilt=profile.tilt,dist=profile.distance,center=profile.center,paused=viewer.querySelector('.motion').getAttribute('aria-pressed')==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches,visible=true,drag=false,lastX=0,lastY=0,verticalOffset=0,previous=performance.now(),t=0,px=0,py=0,nudge=0;

function resize(){let r=canvas.getBoundingClientRect(),dpr=software?Math.min(1,580/Math.max(r.width,r.height)):Math.min(window.devicePixelRatio||1,1.6);let w=Math.max(1,Math.round(r.width*dpr)),h=Math.max(1,Math.round(r.height*dpr));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;if(gl)gl.viewport(0,0,w,h)}}
const ro=new ResizeObserver(resize);ro.observe(canvas);resize();
new IntersectionObserver(([e])=>{visible=e.isIntersecting},{rootMargin:'55px'}).observe(viewer);
function draw(now){requestAnimationFrame(draw);if(!visible||document.hidden)return;if(software&&now-softLast<65)return;softLast=now;const dt=Math.min(software?.09:.04,(now-previous)/1000);previous=now;if(!paused&&!drag)t+=dt;
 let aspect=canvas.width/canvas.height;let p=paused?0:scroll;let targetAngle=profile.angle+p*profile.sweep+userAngle+(paused?0:Math.sin(t*.31)*.17+px*.12)+nudge;angle=mix(angle,targetAngle,.085);nudge*=.93;tilt=mix(tilt,clamp(profile.tilt+p*profile.rise+verticalOffset+(paused?0:py*.055),.09,1.18),.085);center=mix(center,profile.center,.075);dist=mix(dist,profile.distance*(aspect<1.0?1/aspect*.93:1)-p*profile.zoom,.075);
 let e=[Math.cos(angle)*Math.cos(tilt)*dist,center+Math.sin(tilt)*dist,Math.sin(angle)*Math.cos(tilt)*dist];
 let vp=mul(perspective(.66,aspect,.1,45),look(e,[0,center,0]));if(software){softwareDraw(model,vp,e);return}gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 gl.useProgram(prog);gl.uniformMatrix4fv(loc.uVP,false,new Float32Array(vp));gl.uniform3fv(loc.uEye,new Float32Array(e));const m=model;gl.bindBuffer(gl.ARRAY_BUFFER,m.b);
 for(let [attr,size,offset] of [['aPos',3,0],['aNormal',3,12],['aColor',3,24],['aMat',2,36]]){gl.enableVertexAttribArray(loc[attr]);gl.vertexAttribPointer(loc[attr],size,gl.FLOAT,false,44,offset)}
 gl.drawArrays(gl.TRIANGLES,0,m.count)
}
canvas.addEventListener('pointerdown',e=>{drag=true;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(drag){userAngle+=(e.clientX-lastX)*.009;verticalOffset=clamp(verticalOffset+(e.clientY-lastY)*.003,-.4,.55);lastX=e.clientX;lastY=e.clientY}});
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,()=>{drag=false});
canvas.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();userAngle+=(e.key==='ArrowLeft'?-.28:.28)}});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail()});
window.foodStudios[category]={rotate(delta){userAngle+=delta},pause(value){paused=value},progress(v){scroll=v},pointer(x,y){px=x;py=y},nudge(){nudge=.28},is3d:true,renderer:software?'software':'webgl',vertexCount:model.count};
requestAnimationFrame(draw)
}
// Lazy creation avoids allocating four mesh buffers before the first screen.
const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);createStudio(entry.target)}},{rootMargin:'150px'});
document.querySelectorAll('.viewer').forEach(v=>observer.observe(v));
})();

"use strict";
(() => {
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit = v => v.map(k=>k/Math.hypot(...v));
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const faces = [
    [[1,0,0],[0,0,-1],[0,1,0]], [[-1,0,0],[0,0,1],[0,1,0]],
    [[0,1,0],[1,0,0],[0,0,-1]], [[0,-1,0],[1,0,0],[0,0,1]],
    [[0,0,1],[1,0,0],[0,1,0]], [[0,0,-1],[-1,0,0],[0,1,0]]
  ];
  const cornerSigns=[[-1,-1],[1,-1],[1,1],[-1,1]];
  function makeMesh(world) {
    let bytes=new ArrayBuffer(8*1024*1024), pos=new Float32Array(bytes), data=new Uint8Array(bytes), count=0;
    const {cells,W,D,H,X0,Y0,Z0}=world;
    const step = ([x,y,z])=> x+y*W*D+z*W;
    const faceSteps=faces.map(f=>f.map(step));
    function quad(x,y,z,w,h,d,side,c,cell) {
      if((count+6)*20>bytes.byteLength) {
        const large=new ArrayBuffer(bytes.byteLength*2); new Uint8Array(large).set(data);
        bytes=large; pos=new Float32Array(bytes);data=new Uint8Array(bytes);
      }
      const [n,u,v]=faces[side], [ns,us,vs]=faceSteps[side], ao=[];
      for(const [a,b] of cornerSigns) {
        if(cell<0) {ao.push(255);continue;}
        const base=cell+ns, p=!!cells[base+a*us],q=!!cells[base+b*vs],r=!!cells[base+a*us+b*vs];
        ao.push(255-(p&&q?3:(Number(p)+Number(q)+Number(r)))*31);
      }
      const order=ao[0]+ao[2]>ao[1]+ao[3]?[0,1,3,1,2,3]:[0,1,2,0,2,3];
      for(const k of order) {
        const [a,b]=cornerSigns[k], p=count*5, i=count*20;
        pos[p]=x+(1+n[0]+u[0]*a+v[0]*b)*w*.5;
        pos[p+1]=y+(1+n[1]+u[1]*a+v[1]*b)*h*.5;
        pos[p+2]=z+(1+n[2]+u[2]*a+v[2]*b)*d*.5;
        data[i+12]=(c>>>16)&255;data[i+13]=(c>>>8)&255;data[i+14]=c&255;
        data[i+15]=c>>>24;data[i+16]=side;data[i+17]=ao[k];count++;
      }
    }
    for(let y=1;y<H-1;y++) for(let z=1;z<D-1;z++) for(let x=1;x<W-1;x++) {
      const i=y*W*D+z*W+x,c=cells[i]; if(!c)continue;
      for(let s=0;s<6;s++) if(!cells[i+faceSteps[s][0]]) quad(x-X0,y-Y0,z-Z0,1,1,1,s,c,i);
    }
    for(const [x,y,z,x1,y1,z1,c] of world.details) {
      for(let side=0;side<6;side++) quad(x,y,z,x1-x,y1-y,z1-z,side,c,-1);
    }
    return {data:new Uint8Array(bytes,0,count*20),count};
  }
  const geometrySource = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 position;
  layout(location=1) in vec4 pigment;
  layout(location=2) in vec2 faceAO;
  uniform vec3 center, rightDir, upDir, eyeDir;
  uniform vec2 scale, offset;
  out vec3 worldPos; out vec4 surface; out vec2 attributes;
  void main(){
    vec3 p=position-center;
    gl_Position=vec4(dot(p,rightDir)*scale.x+offset.x,dot(p,upDir)*scale.y+offset.y,-dot(p,eyeDir)/160.,1.);
    worldPos=position;surface=pigment;attributes=faceAO;
  }`;
  const normalsSource=`vec3 normalOf(int i){
    if(i==0)return vec3(1,0,0);if(i==1)return vec3(-1,0,0);if(i==2)return vec3(0,1,0);
    if(i==3)return vec3(0,-1,0);if(i==4)return vec3(0,0,1);return vec3(0,0,-1);
  }`;
  const shadowSource=`uniform vec3 sunRight, sunUp, sunDir; uniform sampler2D shadowMap;
    float shadowAt(vec3 p,vec3 n){
      vec3 v=p-vec3(0.,16.,0.);
      vec2 uv=vec2(dot(v,sunRight),dot(v,sunUp))/136.+.5;
      float z=.5-dot(v,sunDir)/320., sum=0.;
      float bias=.00035+.0009*(1.-max(dot(n,sunDir),0.));
      vec2 texel=1./vec2(textureSize(shadowMap,0));
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)
        sum+=step(z-bias,texture(shadowMap,uv+vec2(i,j)*texel*1.65).r);
      return sum/9.;
    }`;
  const baseFragment=`#version 300 es
    precision highp float; in vec3 worldPos; in vec4 surface; in vec2 attributes;
    layout(location=0) out vec4 albedo; layout(location=1) out vec4 lightingData;
    ${normalsSource} ${shadowSource}
    void main(){
      int face=int(attributes.x+.5);
      albedo=vec4(surface.rgb,1.);
      lightingData=vec4(attributes.x/8.,attributes.y/255.,shadowAt(worldPos,normalOf(face)),surface.a);
    }`;
  const screenSource=`#version 300 es
    precision highp float; out vec2 uv;
    void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
  const composeFragment=`#version 300 es
    precision highp float; in vec2 uv;out vec4 outputColor;
    uniform sampler2D albedoMap, surfaceMap, depthMap;
    uniform vec3 center,rightDir,upDir,eyeDir,sunDir;
    uniform vec2 scale,offset;
    uniform vec4 lamps[LAMP_COUNT];uniform vec4 flies[14];
    uniform bool lampsOn, fliesOn;uniform float night;
    ${normalsSource}
    vec3 irradiance(vec3 p,vec3 n,vec3 src,float radius,vec3 power){
      vec3 delta=src-p;float d=length(delta);
      float atten=max(0.,1.-d/radius);
      return power*atten*atten*(.32+.68*max(0.,dot(n,delta/max(.01,d))));
    }
    void main(){
      vec4 base=texture(albedoMap,uv);if(base.a<.01){outputColor=vec4(0);return;}
      vec4 info=texture(surfaceMap,uv);int face=int(info.r*8.+.5);
      vec3 n=normalOf(face);
      vec2 plane=(uv*2.-1.-offset)/scale;
      vec3 p=center+rightDir*plane.x+upDir*plane.y-eyeDir*((texture(depthMap,uv).r*2.-1.)*160.);
      float sky=.92+.08*n.y-.045*n.x+.015*n.z;
      vec3 day=vec3(.73,.77,.80)*sky+max(dot(n,sunDir),0.)*info.b*vec3(.51,.455,.34);
      vec3 moon=vec3(.30,.39,.52)*sky+max(dot(n,sunDir),0.)*info.b*vec3(.19,.225,.29);
      vec3 lighting=mix(day,moon,night)*info.g;
      if(lampsOn)for(int i=0;i<LAMP_COUNT;i++) lighting+=irradiance(p,n,lamps[i].xyz,lamps[i].w,vec3(1.9,.91,.23)*mix(.47,1.5,night));
      if(fliesOn)for(int i=0;i<14;i++) lighting+=irradiance(p,n,flies[i].xyz,4.,vec3(.86,1.,.23)*flies[i].w*mix(.3,.95,night));
      vec3 lit=base.rgb*lighting;
      outputColor=vec4(lit,1.);
    }`;
  const fxVertex=`#version 300 es
    precision highp float;layout(location=0) in vec3 position;layout(location=1) in vec4 params;layout(location=2) in vec3 tint;
    uniform vec3 center,rightDir,upDir,eyeDir;uniform vec2 scale,offset;uniform float pixelScale;
    out vec4 effect;out vec3 color;out float sourceDepth;out vec2 sourceUV;
    void main(){
      vec3 p=position-center;
      gl_Position=vec4(dot(p,rightDir)*scale.x+offset.x,dot(p,upDir)*scale.y+offset.y,-dot(p,eyeDir)/160.,1.);
      gl_PointSize=max(1.,params.x*pixelScale);
      effect=params;color=tint;sourceDepth=gl_Position.z*.5+.5;sourceUV=gl_Position.xy*.5+.5;
    }`;
  const fxFragment=`#version 300 es
    precision highp float;in vec4 effect;in vec3 color;in float sourceDepth;in vec2 sourceUV;out vec4 outColor;
    uniform sampler2D depthMap;uniform vec2 size;
    void main(){
      int kind=int(effect.y+.5);vec2 q=gl_PointCoord-.5;float a=effect.z;vec3 rgb=color;
      float surface=texture(depthMap,gl_FragCoord.xy/size).r;
      if(kind==1||kind==2){
        // The source center may lie inside its own lantern housing.
        float tolerance=kind==1?.0058:.0008;
        if(sourceDepth>texture(depthMap,sourceUV).r+tolerance)discard;
        if(sourceDepth>surface+tolerance)discard;
        float r=length(q)*2.;if(r>=1.)discard;
        a*=kind==1?pow(1.-r,2.5):pow(1.-r,3.);
        if(kind==2&&max(abs(q.x),abs(q.y))<.065){a=1.;rgb=vec3(1.,1.,.62);}
      }else{
        if(sourceDepth>surface+.00015)discard;
        if(kind==3){float c=cos(effect.w),s=sin(effect.w);vec2 p=mat2(c,-s,s,c)*q;
          if(abs(p.x)>.42||abs(p.y)>.21)discard;
        }else if(kind==4){if(abs(q.y)>.095||abs(q.x)>.43)discard;}
        else if(kind==5){if(abs(q.y)>.25||abs(q.x)>.41)discard;}
        else if(kind==6){if(abs(q.x)>.12)discard;}
      }outColor=vec4(rgb,a);
    }`;
  const emitterFragment=`#version 300 es
    precision highp float;in vec2 uv;out vec4 outputColor;uniform sampler2D surfaceMap;
    void main(){if(abs(texture(surfaceMap,uv).a*255.-2.)>.45)discard;outputColor=vec4(1.,.83,.46,1.);}`;

  class GardenRenderer {
    constructor(canvas,world) {
      this.canvas=canvas;this.world=world;
      const gl=canvas.getContext("webgl2",{alpha:true,antialias:false,depth:true,premultipliedAlpha:false});
      if(!gl)throw Error("WebGL 2 is unavailable");
      this.gl=gl;this.lastCamera="";
      this.sun=unit([-.54,.91,.57]);this.sunRight=unit(cross([0,1,0],this.sun));this.sunUp=cross(this.sun,this.sunRight);
      this.base=this.program(geometrySource,baseFragment);
      this.shadow=this.program(geometrySource,"#version 300 es\nprecision highp float;void main(){}");
      this.compose=this.program(screenSource,composeFragment.replaceAll("LAMP_COUNT",String(world.lamps.length)));
      this.lampSources=new Float32Array(world.lamps.flat());
      this.emit=this.program(screenSource,emitterFragment);
      this.fx=this.program(fxVertex,fxFragment);
      const mesh=makeMesh(world);
      this.meshCount=mesh.count;this.geometry=gl.createVertexArray();gl.bindVertexArray(this.geometry);
      this.meshBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.meshBuffer);gl.bufferData(gl.ARRAY_BUFFER,mesh.data,gl.STATIC_DRAW);
      const attr=(i,n,type,normalized,stride,off)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,type,normalized,stride,off);};
      attr(0,3,gl.FLOAT,false,20,0);attr(1,4,gl.UNSIGNED_BYTE,true,20,12);attr(2,2,gl.UNSIGNED_BYTE,false,20,16);
      this.fxVao=gl.createVertexArray();gl.bindVertexArray(this.fxVao);
      this.fxBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.fxBuffer);
      attr(0,3,gl.FLOAT,false,40,0);attr(1,4,gl.FLOAT,false,40,12);attr(2,3,gl.FLOAT,false,40,28);
      gl.bindVertexArray(null);
      this.shadowSize=Math.min(2048,gl.getParameter(gl.MAX_TEXTURE_SIZE));
      this.shadowTexture=this.texture(this.shadowSize,this.shadowSize,true);
      this.shadowFb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.shadowTexture,0);
      gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);this.checkBuffer();
      this.drawShadow();this.flyPositions=new Float32Array(14*4);
      this.home={yaw:.64,pitch:.36,zoom:1};this.camera={...this.home};
      this.bounds=[];
      const {cells,W,D,H,X0,Y0,Z0}=world;
      for(let x=1;x<W;x+=2)for(let z=1;z<D;z+=2){
        let lo=H,hi=0;
        for(let y=0;y<H;y++)if(cells[y*W*D+z*W+x]){lo=Math.min(lo,y);hi=y;}
        if(hi>0){this.bounds.push([x-X0,lo-Y0,z-Z0],[x-X0+1,hi-Y0+1,z-Z0+1]);}
      }
      this.bounds.push([-7,61,-8]);
    }
    program(vs,fs){
      const gl=this.gl,pr=gl.createProgram();
      for(const [src,type] of [[vs,gl.VERTEX_SHADER],[fs,gl.FRAGMENT_SHADER]]){
        const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(pr,shader);gl.deleteShader(shader);
      }
      gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));
      const u={};
      for(let i=0;i<gl.getProgramParameter(pr,gl.ACTIVE_UNIFORMS);i++){
        const info=gl.getActiveUniform(pr,i);u[info.name.replace(/\[0\]$/,"")]=gl.getUniformLocation(pr,info.name);
      }
      return {pr,u};
    }
    texture(w,h,depth=false){
      const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texImage2D(gl.TEXTURE_2D,0,depth?gl.DEPTH_COMPONENT24:gl.RGBA8,w,h,0,depth?gl.DEPTH_COMPONENT:gl.RGBA,depth?gl.UNSIGNED_INT:gl.UNSIGNED_BYTE,null);
      for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.NEAREST);
      for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
      return t;
    }
    checkBuffer(){const gl=this.gl;if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error("Incomplete scene framebuffer");}
    bindTexture(tex,unit,location){
      const gl=this.gl;gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(location,unit);
    }
    view(u,frame){
      const gl=this.gl;
      gl.uniform3fv(u.center,frame.center);gl.uniform3fv(u.rightDir,frame.right);gl.uniform3fv(u.upDir,frame.up);gl.uniform3fv(u.eyeDir,frame.eye);
      gl.uniform2fv(u.scale,frame.scale);gl.uniform2fv(u.offset,frame.offset);
    }
    drawShadow(){
      const gl=this.gl;
      gl.viewport(0,0,this.shadowSize,this.shadowSize);gl.useProgram(this.shadow.pr);
      this.view(this.shadow.u,{center:[0,16,0],right:this.sunRight,up:this.sunUp,eye:this.sun,scale:[1/68,1/68],offset:[0,0]});
      gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(this.geometry);gl.drawArrays(gl.TRIANGLES,0,this.meshCount);gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    resize(){
      const gl=this.gl,c=this.canvas, ratio=Math.min(window.devicePixelRatio||1,1.35);
      const w=Math.max(1,Math.round(c.clientWidth*ratio)),h=Math.max(1,Math.round(c.clientHeight*ratio));
      if(c.width===w&&c.height===h&&this.framebuffer)return;
      c.width=w;c.height=h;
      if(this.framebuffer) {
        [this.albedo,this.surface,this.depth].forEach(t=>gl.deleteTexture(t));gl.deleteFramebuffer(this.framebuffer);
      }
      this.albedo=this.texture(w,h);this.surface=this.texture(w,h);this.depth=this.texture(w,h,true);
      this.framebuffer=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.framebuffer);
      for(const [slot,tex] of [[gl.COLOR_ATTACHMENT0,this.albedo],[gl.COLOR_ATTACHMENT1,this.surface],[gl.DEPTH_ATTACHMENT,this.depth]])gl.framebufferTexture2D(gl.FRAMEBUFFER,slot,gl.TEXTURE_2D,tex,0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);this.checkBuffer();this.lastCamera="";
    }
    createFrame(){
      const {yaw,pitch,zoom}=this.camera, c=this.canvas,w=c.width,h=c.height;
      const axes=(a,b)=>{const eye=[Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)],right=[Math.cos(a),0,-Math.sin(a)];return {eye,right,up:cross(eye,right)};};
      const {eye,right,up}=axes(yaw,pitch),home=axes(this.home.yaw,this.home.pitch);
      let left=Infinity,r=-Infinity,low=Infinity,high=-Infinity;
      for(const p of this.bounds){
        const x=dot(p,home.right),y=dot(p,home.up);
        left=Math.min(left,x);r=Math.max(r,x);low=Math.min(low,y);high=Math.max(high,y);
      }
      const small=c.clientWidth<=540,mid=c.clientWidth<=760;
      const top=small?Math.min(h*.27,135*h/c.clientHeight):mid?h*.10:h*.015;
      const usableH=h-top-(small?h*.075:h*.04);
      const s=Math.min(w*(small?.955:mid?.91:.748)/(r-left),usableH/(high-low))*zoom;
      const center=[0,((high+low)/2)/Math.cos(this.home.pitch),0];
      const xFraction=small?.50:mid?.528:.592;
      return {center,eye,right,up,scale:[s*2/w,s*2/h],offset:[xFraction*2-1,1-(top+usableH*.5)*2/h],pixelScale:s};
    }
    drawBase(frame){
      const gl=this.gl,u=this.base.u;
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.framebuffer);gl.viewport(0,0,this.canvas.width,this.canvas.height);
      gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.disable(gl.BLEND);gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.base.pr);this.view(u,frame);
      gl.uniform3fv(u.sunDir,this.sun);gl.uniform3fv(u.sunRight,this.sunRight);gl.uniform3fv(u.sunUp,this.sunUp);
      this.bindTexture(this.shadowTexture,3,u.shadowMap);
      gl.bindVertexArray(this.geometry);gl.drawArrays(gl.TRIANGLES,0,this.meshCount);gl.bindVertexArray(null);
    }
    particles(t,state){
      const a=[],w=this.world,night=state.night?1:0;
      const put=(x,y,z,size,kind,opacity,angle,r,g,b)=>a.push(x,y,z,size,kind,opacity,angle,r,g,b);
      if(state.lamps)for(const [x,y,z] of w.lamps)put(x,y,z,night?6.8:3.4,1,night?.43:.19,0,1,.68,.27);
      for(let i=0;i<14;i++){
        const q=i*7.73, x=8+Math.sin(q*3.7)*26+Math.sin(t*.34+q)*2,
          y=4.0+(Math.sin(t*.54+q)+1)*1.9,z=9+Math.cos(q*2.18)*15+Math.cos(t*.42+q)*1.6;
        const pulse=.65+.35*Math.sin(t*1.7+q);
        this.flyPositions.set([x,y,z,pulse],i*4);
        if(state.flies)put(x,y,z,night?2.8:1.9,2,pulse*(night?.74:.5),0,.90,1.,.40);
      }
      if(state.petals)for(let i=0;i<58;i++){
        const c=w.blossoms[(i*11)%w.blossoms.length],phase=(t*(.043+(i%5)*.004)+i*.618034)%1;
        const x=c[0]+Math.sin(i*31.1)*2+phase*4+Math.sin(phase*12+i)*.8;
        const y=c[1]*(1-phase)+3.4*phase,z=c[2]+Math.cos(i)*2+phase*1.9;
        const k=night?.61:1;
        put(x,y,z,.55+(i%3)*.1,3,.94,phase*12+i,.99*k,.74*k,.78*k);
      }
      for(let i=0;i<95;i++){
        const p=w.waterTiles[(i*97+33)%w.waterTiles.length],k=night?.48:1;
        const wave=Math.sin(t*1.2+p[0]*.45+p[2]*.23);
        if(wave>-.45)put(p[0]+Math.sin(t*.68+i)*.42,p[1]+.035,p[2],1.3+(i%7)*.35,4,(wave+.48)*.34,0,.71*k,.90*k,.85*k);
      }
      for(let i=0;i<5;i++){
        const f=t*.16+i*3.14,z=-5+Math.sin(f)*6+i*.9,x=15+Math.cos(f)*2+i*.3,k=night?.52:1;
        put(x,1.12,z,1.45,3,.98,f*.4,(i%2?1:.91)*k,(i%2?.65:.48)*k,.28*k);
        put(x-.42,1.13,z+.28,.64,3,.96,f,.94*k,.85*k,.68*k);
      }
      for(let i=0;i<w.falls.length;i++){
        const [x,y,z,len]=w.falls[i],p=(t*.48+i*.231)%1;
        const tint=night?.54:1;
        put(x,y-p*len,z+.08,1.9,6,.5*(1-p*.7),0,.67*tint,.9*tint,.9*tint);
        put(x,y+.06,z-.4,.85,4,.58+.2*Math.sin(t*2+i),0,.78*tint,.95*tint,.92*tint);
        put(x+Math.sin(i+p*8)*.35,y-len-p*1.4,z+.2+p*.48,.48,5,(1-p)*.5,0,.68*tint,.89*tint,.88*tint);
      }
      return new Float32Array(a);
    }
    illuminate(frame,state){
      const gl=this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.canvas.width,this.canvas.height);
      gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);
      gl.useProgram(this.compose.pr);const u=this.compose.u;this.view(u,frame);
      this.bindTexture(this.albedo,0,u.albedoMap);this.bindTexture(this.surface,1,u.surfaceMap);this.bindTexture(this.depth,2,u.depthMap);
      gl.uniform3fv(u.sunDir,this.sun);gl.uniform1f(u.night,state.night?1:0);
      gl.uniform1i(u.lampsOn,state.lamps?1:0);gl.uniform1i(u.fliesOn,state.flies?1:0);
      gl.uniform4fv(u.lamps,this.lampSources);gl.uniform4fv(u.flies,this.flyPositions);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    drawEffects(frame,state,particles){
      const gl=this.gl;
      if(state.lamps){
        gl.useProgram(this.emit.pr);this.bindTexture(this.surface,1,this.emit.u.surfaceMap);gl.drawArrays(gl.TRIANGLES,0,3);
      }
      gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.fx.pr);const fu=this.fx.u;this.view(fu,frame);
      gl.uniform1f(fu.pixelScale,frame.pixelScale);gl.uniform2f(fu.size,this.canvas.width,this.canvas.height);
      this.bindTexture(this.depth,2,fu.depthMap);gl.bindVertexArray(this.fxVao);gl.bindBuffer(gl.ARRAY_BUFFER,this.fxBuffer);
      gl.bufferData(gl.ARRAY_BUFFER,particles,gl.DYNAMIC_DRAW);gl.drawArrays(gl.POINTS,0,particles.length/10);gl.bindVertexArray(null);
    }
    render(t,state){
      this.resize();
      const key=[this.camera.yaw,this.camera.pitch,this.camera.zoom,this.canvas.width,this.canvas.height].join("/");
      if(key!==this.lastCamera){
        this.frame=this.createFrame();
        this.drawBase(this.frame);
        this.lastCamera=key;
      }
      // Geometry writes immutable material colors. Rebuild illumination from that
      // buffer each frame, then draw emissions and particles from the same state.
      const particles=this.particles(t,state);
      this.illuminate(this.frame,state);
      this.drawEffects(this.frame,state,particles);
    }
  }
  window.GardenRenderer=GardenRenderer;
})();

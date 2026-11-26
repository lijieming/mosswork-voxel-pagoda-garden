"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const canvas=$("garden"), notice=$("render-message");
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  const state={night:false,lamps:true,flies:true,petals:true,paused:reduced.matches};
  let renderer, elapsed=0, lastTime=0, request=0, dirty=true, sound=false;
  let audioContext, audioGain, birdTimer;
  function icon(button,name){button.querySelector("use").setAttribute("href","#"+name);}
  function message(text){notice.textContent=text;notice.hidden=!text;}
  function paint(time){
    request=0;
    const delta=lastTime?Math.min((time-lastTime)/1000,.1):0;
    if(!state.paused && !document.hidden)elapsed+=delta;
    lastTime=time;
    if(renderer && !document.hidden && (!state.paused || dirty)){
      renderer.render(elapsed,state);dirty=false;
    }
    if(renderer && !state.paused && !document.hidden) request=requestAnimationFrame(paint);
  }
  function update(){dirty=true;if(!request)request=requestAnimationFrame(paint);}
  function timeOfDay(night) {
    state.night=night;document.body.classList.toggle("night",night);
    $("day").setAttribute("aria-pressed",String(!night));$("night").setAttribute("aria-pressed",String(night));
    update();
  }
  $("day").addEventListener("click",()=>timeOfDay(false));$("night").addEventListener("click",()=>timeOfDay(true));
  for(const key of ["lamps","flies","petals"]) $(key).addEventListener("click",()=>{
    state[key]=!state[key];$(key).setAttribute("aria-checked",String(state[key]));update();
  });
  function motion(paused) {
    state.paused=paused;lastTime=0;
    document.body.classList.toggle("paused",paused);
    const btn=$("motion"),label=paused?"Resume animation":"Pause animation";
    btn.setAttribute("aria-label",label);btn.title=label;btn.setAttribute("aria-pressed",String(paused));
    icon(btn,paused?"play":"pause");document.querySelector(".live-status span").textContent=paused?"Garden paused":"Garden live";update();
  }
  $("motion").addEventListener("click",()=>motion(!state.paused));
  reduced.addEventListener("change",e=>motion(e.matches));
  function zoom(factor){
    if(!renderer)return;
    renderer.camera.zoom=Math.max(.68,Math.min(1.85,renderer.camera.zoom*factor));
    $("zoom-in").disabled=renderer.camera.zoom>=1.85;$("zoom-out").disabled=renderer.camera.zoom<=.68;update();
  }
  function reset(){if(renderer)Object.assign(renderer.camera,renderer.home);zoom(1);}
  function orbit(dx,dy){
    if(!renderer)return;
    renderer.camera.yaw-=dx*.007;
    renderer.camera.pitch=Math.max(.16,Math.min(.99,renderer.camera.pitch+dy*.005));update();
  }
  $("zoom-in").addEventListener("click",()=>zoom(1.13));$("zoom-out").addEventListener("click",()=>zoom(1/1.13));$("reset").addEventListener("click",reset);
  const pointers=new Map();
  canvas.addEventListener("pointerdown",e=>{
    if(e.pointerType==="mouse"&&e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);canvas.focus({preventScroll:true});
  });
  canvas.addEventListener("pointermove",e=>{
    const prev=pointers.get(e.pointerId);if(!prev)return;
    const next=[e.clientX,e.clientY];
    if(pointers.size===1)orbit(next[0]-prev[0],next[1]-prev[1]);
    if(pointers.size===2){
      const other=[...pointers].find(([id])=>id!==e.pointerId)[1];
      const dist=p=>Math.hypot(p[0]-other[0],p[1]-other[1]);
      if(dist(prev)>1 && dist(next)>1)zoom(dist(next)/dist(prev));
    }
    pointers.set(e.pointerId,next);
  });
  for(const event of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(event,e=>pointers.delete(e.pointerId));
  canvas.addEventListener("wheel",e=>{e.preventDefault();zoom(Math.exp(-Math.max(-200,Math.min(200,e.deltaY*(e.deltaMode===1?16:1)))*.0012));},{passive:false});
  canvas.addEventListener("keydown",e=>{
    const keys={ArrowLeft:()=>orbit(-9,0),ArrowRight:()=>orbit(9,0),ArrowUp:()=>orbit(0,7),ArrowDown:()=>orbit(0,-7),
      "+":()=>zoom(1.1),"=":()=>zoom(1.1),"-":()=>zoom(1/1.1),Home:reset," ":()=>motion(!state.paused)};
    if(keys[e.key]){e.preventDefault();keys[e.key]();}
  });
  // All sound is synthesized locally. Water noise loops beneath occasional birds or crickets.
  function makeAudio(){
    const Context=window.AudioContext||window.webkitAudioContext;
    audioContext=new Context();audioGain=audioContext.createGain();audioGain.gain.value=0;
    audioGain.connect(audioContext.destination);
    const length=audioContext.sampleRate*4,buffer=audioContext.createBuffer(2,length,audioContext.sampleRate);
    for(let ch=0;ch<2;ch++){
      const channel=buffer.getChannelData(ch);let brown=0;
      for(let i=0;i<length;i++){brown=(brown+.055*(Math.random()*2-1))/.98;if(Math.abs(brown)>1)brown*=.8;
        channel[i]=.36*(Math.random()*2-1)+.12*brown;}
    }
    const stream=audioContext.createBufferSource();stream.buffer=buffer;stream.loop=true;
    const filter=audioContext.createBiquadFilter();filter.type="lowpass";filter.frequency.value=1800;
    stream.connect(filter);filter.connect(audioGain);stream.start();
  }
  function chirp(){
    if(!sound||document.hidden)return;
    const ctx=audioContext,start=ctx.currentTime,base=state.night?3800:1700+Math.random()*800;
    for(let i=0;i<(state.night?4:2);i++){
      const osc=ctx.createOscillator(),g=ctx.createGain(),t=start+i*(state.night?.087:.17);
      osc.type="sine";osc.frequency.setValueAtTime(base,t);
      osc.frequency.exponentialRampToValueAtTime(base*(state.night?1.04:1.38),t+.09);
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(state.night?.06:.12,t+.025);
      g.gain.exponentialRampToValueAtTime(.0001,t+.14);osc.connect(g);g.connect(audioGain);osc.start(t);osc.stop(t+.16);
      osc.onended=()=>{osc.disconnect();g.disconnect();};
    }
  }
  $("sound").addEventListener("click",async()=>{
    const next=!sound;
    try{
      if(!audioContext)makeAudio();
      if(next)await audioContext.resume();
      sound=next;audioGain.gain.setTargetAtTime(sound?.14:0,audioContext.currentTime,.16);
      clearInterval(birdTimer);if(sound){chirp();birdTimer=setInterval(chirp,5400);}
      const btn=$("sound");btn.setAttribute("aria-pressed",String(sound));btn.querySelector("span").textContent=sound?"Sound on":"Sound off";
      icon(btn,sound?"sound-on":"sound-off");
    }catch{message("Ambient audio is unavailable in this browser.");}
  });
  const full=$("fullscreen");
  if(!document.fullscreenEnabled)full.hidden=true;
  full.addEventListener("click",async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
    catch{message("Fullscreen is unavailable in this window.");}
  });
  document.addEventListener("fullscreenchange",()=>{
    const active=!!document.fullscreenElement,label=active?"Exit fullscreen":"Enter fullscreen";full.setAttribute("aria-label",label);full.title=label;icon(full,active?"shrink":"expand");update();
  });
  const touchLayout=matchMedia("(pointer:coarse) and (max-width:760px)");
  function zoomHint(){document.querySelector(".zoom-copy").textContent=touchLayout.matches?"Pinch to zoom":"Scroll to zoom";}
  zoomHint();touchLayout.addEventListener("change",zoomHint);
  document.addEventListener("visibilitychange",()=>{
    lastTime=0;if(document.hidden){cancelAnimationFrame(request);request=0;}else update();
    if(audioContext)audioGain.gain.setTargetAtTime(sound&&!document.hidden?.14:0,audioContext.currentTime,.12);
  });
  new ResizeObserver(update).observe(canvas);
  let world;
  function initialize(){
    try{
      world??=buildGarden();renderer=new GardenRenderer(canvas,world);
      message("");motion(state.paused);
    }catch(error){console.error(error);message("The garden needs WebGL 2. Enable graphics acceleration in your browser to explore it.");}
  }
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();renderer=null;message("Restoring the garden…");});
  canvas.addEventListener("webglcontextrestored",initialize);
  initialize();
})();

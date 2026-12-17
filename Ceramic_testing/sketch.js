// The Shape of Becoming — p5.js, Alan Sans Light, ml5 HandPose.
// Research content and form profiles are independent from tracking;
// setStudio(...) can later be called by the tangram project.

// ----- Research data -----
const STUDIOS = {
  judi: {
    name: "Judi", attribution: "Judi · Ceramic artist",
    color: "#60332c", // prototype palette, from the provided design
    paragraphs: [
      "I started working with clay 54 years ago, during a stressful period in my life. What began as a way to unwind became something I would return to throughout my life.",
      "Even after all these years, I am still curious. There is always something new to discover, something I have not tried before, and something I do not yet understand.",
      "What I love about ceramics is its unpredictability. I can shape the clay and prepare the surface, but I cannot completely control what happens in the fire. Sometimes things crack, sometimes they break, and sometimes the results are more beautiful than I could have imagined.",
      "I enjoy finding ways to turn mistakes into something intentional. A crack, an uneven surface, or an unexpected pattern can become part of the beauty of a piece.",
      "Nature is also part of my creative process. Fire, smoke, heat, and organic materials leave their own marks. I create the conditions, but I allow nature to participate in shaping the final work.",
      "For me, making ceramics is a continuous process of learning, experimenting, and discovering. After 54 years, I am still learning."
    ]
  }
};

// ----- Geometry settings -----
// t=0: base; t=1: top. Each value is the width of a tile in design pixels.
const N = 42;
const W = 860, H = 740, CX = W / 2;
const BOTTOM = 680, STEP = 14.8;
const MIN_WIDTH = 32, MAX_WIDTH = 590;
const PROFILES = {
  jar: [[0,218],[.04,240],[.15,310],[.29,390],[.43,436],[.56,442],
        [.69,406],[.8,336],[.9,244],[1,218]],
  totem: [[0,42],[.055,116],[.12,170],[.20,190],[.26,157],[.31,54],
          [.34,175],[.365,190],[.40,58],[.46,152],[.53,192],[.60,176],
          [.67,62],[.70,170],[.725,174],[.76,54],[.80,125],
          [.87,164],[.92,138],[.97,68],[1,30]]
};
let form = "jar", studio = STUDIOS.judi, story = "";
let widths = [], targetWidths = [], activeCount = N;
let displayedCount = N, baseMode = false, minCount = 3;
let scaleFactor = 1, offsetX = 0, offsetY = 0;
let sketchCanvas, stage, fontReady = false;
let pressed = false, mark = null, previousRow = null;
let smoothRow = null, smoothWidth = null, lastHandTime = 0;
let glyphs = new Map(), layout = [], lastLayoutKey = "";
let displayedFont = 12, usedCharacters = 0;
let cameraStream = null, handModel = null, handResults = [];
let cameraState = "off", generation = 0, ml5Loader = null;
let statusTimer;
const measureCache = new Map();

const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
const mix = (a,b,t) => a+(b-a)*t;
function profileAt(t) {
  const points = PROFILES[form];
  for (let j=1; j<points.length; j++) {
    const [a,x] = points[j-1], [b,y] = points[j];
    if(t<=b) {
      let u=clamp((t-a)/(b-a),0,1);
      // Linear profile with slight smoothing; preserves totem shoulders.
      return mix(x,y,u*u*(3-2*u)) * (form==="totem" ? 1.27 : 1);
    }
  }
  return points.at(-1)[1] * (form==="totem" ? 1.27 : 1);
}
function setForm(next, buildFromBase=false) {
  form=next;
  baseMode=buildFromBase;
  targetWidths=Array.from({length:N},(_,i)=>profileAt(i/(N-1)));
  if(widths.length!==N || buildFromBase) widths=targetWidths.slice();
  activeCount=buildFromBase?minCount:N;
  displayedCount=activeCount;
  previousRow=null; smoothRow=null; smoothWidth=null; mark=null;
  lastLayoutKey="";
  document.querySelectorAll(".presets button").forEach(el=>el.setAttribute("aria-pressed",String(el.id===form)));
  updateProgress();
}
function setStudio(data) {
  const next = typeof data==="string" ? STUDIOS[data] : data;
  if (!next || !Array.isArray(next.paragraphs) || !next.paragraphs.length) return false;
  studio=next;
  story=next.paragraphs.join(" ").replace(/\s+/g," ").trim();
  document.documentElement.style.setProperty("--studio", next.color || "#60332c");
  document.getElementById("source").textContent=next.attribution || next.name;
  document.getElementById("dialogSource").textContent=next.attribution || next.name;
  document.getElementById("storyBody").replaceChildren(...next.paragraphs.map(s=>{
    const p=document.createElement("p"); p.textContent=s; return p;
  }));
  glyphs.clear(); measureCache.clear(); lastLayoutKey="";
  return true;
}
window.setStudio=setStudio;

// ----- Setup -----
function setup() {
  stage=document.getElementById("stage");
  pixelDensity(Math.min(window.devicePixelRatio||1, 2));
  sketchCanvas=createCanvas(Math.max(1,stage.clientWidth),Math.max(1,stage.clientHeight));
  sketchCanvas.parent(stage);
  frameRate(60);
  // Camera preview and UI stay separate from the artwork.
  setStudio("judi");
  setForm("jar");
  document.fonts.load('300 14px "Alan Sans"').then(()=>{
    fontReady=true; measureCache.clear(); lastLayoutKey="";
  });
  document.getElementById("jar").onclick=()=>setForm("jar");
  document.getElementById("totem").onclick=()=>setForm("totem");
  document.getElementById("build").onclick=()=>{
    setForm(form,true);
    hint("Start near the base, move upwards, and widen or narrow each layer.");
  };
  document.getElementById("camera").onclick=toggleCamera;
  const dialog=document.getElementById("storyDialog");
  document.getElementById("read").onclick=()=>dialog.showModal();
  document.getElementById("close").onclick=()=>dialog.close();
  dialog.addEventListener("click",e=>{ if(e.target===dialog)dialog.close(); });
  installPointerEvents(sketchCanvas.elt);
  new ResizeObserver(()=>resizeCanvas(Math.max(1,stage.clientWidth),Math.max(1,stage.clientHeight))).observe(stage);
}
function hint(message,ms=3500) {
  document.getElementById("hint").textContent=message;
  clearTimeout(statusTimer);
  if(ms)statusTimer=setTimeout(()=>document.getElementById("hint").textContent="",ms);
}
function updateProgress() {
  document.getElementById("progressText").textContent=
    activeCount+" / "+N+" layers · first-person adaptation of interview notes";
}

// ----- Interaction: shape a local band, not the whole vessel -----
function applyGesture(row, width, power=.32) {
  row=clamp(row,0,N-1);
  width=clamp(width,MIN_WIDTH,MAX_WIDTH);
  let i=Math.round(row);
  // Going upwards reveals the next layers; moving down revisits the previous ones.
  if(i+1>activeCount) { activeCount=i+1; updateProgress(); }
  // Interpolate strokes so quick vertical moves do not skip layers.
  let start=previousRow===null?row:previousRow;
  if(Math.abs(start-row)>6) start=row + Math.sign(start-row)*6;
  const lower=Math.max(0,Math.floor(Math.min(start,row)-2));
  const upper=Math.min(activeCount-1,Math.ceil(Math.max(start,row)+2));
  for(let k=lower;k<=upper;k++) {
    const d=k<Math.min(start,row)?Math.min(start,row)-k:k>Math.max(start,row)?k-Math.max(start,row):0;
    const weight=Math.exp(-d*d/2.5);
    targetWidths[k]=mix(targetWidths[k],width,power*weight);
  }
  previousRow=row;
  mark={row,width,until:performance.now()+200};
}
function installPointerEvents(el) {
  function readPointer(e) {
    if(cameraState==="on") return;
    const r=el.getBoundingClientRect();
    const x=(e.clientX-r.left-offsetX)/scaleFactor;
    const y=(e.clientY-r.top-offsetY)/scaleFactor;
    let row=clamp((BOTTOM-y)/STEP,0,N-1);
    let w=clamp(2*Math.abs(x-CX),MIN_WIDTH,MAX_WIDTH);
    applyGesture(row,w,.55);
    pointerTarget={row,w};
  }
  el.addEventListener("pointerdown",e=>{
    if(e.button!==0 && e.pointerType==="mouse")return;
    if(cameraState==="on")return;
    pressed=true; previousRow=null; el.setPointerCapture(e.pointerId); readPointer(e);
  });
  el.addEventListener("pointermove",e=>{if(pressed)readPointer(e);});
  function release(){pressed=false;pointerTarget=null;previousRow=null;mark=null;}
  el.addEventListener("pointerup",release); el.addEventListener("pointercancel",release);
  el.addEventListener("lostpointercapture",release);
}
let pointerTarget=null;
function keyPressed() {
  if(document.getElementById("storyDialog").open)return;
  if(key==="1")setForm("jar");
  if(key==="2")setForm("totem");
  if(key==="r"||key==="R")setForm(form,true);
  if(key==="c"||key==="C")toggleCamera();
}

// ----- Typography -----
// Each glyph retains its original index, so letters slide from their old
// positions to their new positions, rather than being randomly regenerated.
function metrics(fontSize) {
  const key=fontSize.toFixed(2);
  if(measureCache.has(key))return measureCache.get(key);
  const ctx=drawingContext;
  ctx.font='300 '+fontSize+'px "Alan Sans", Arial';
  const m=new Map();
  for(const c of new Set(story))m.set(c,ctx.measureText(c).width);
  measureCache.set(key,m); return m;
}
function packRows(rows,fontSize,distribute=false,pressure=1) {
  const m=metrics(fontSize), space=m.get(" ")||fontSize*.24;
  const getW=c=>m.get(c)??fontSize*.55;
  let cursor=0;
  const widthsAvail=rows.map(r=>Math.max(0,r.w-14));
  let total=widthsAvail.reduce((a,b)=>a+b,0);
  let remainingTextWidth=Array.from(story).reduce((s,c)=>s+getW(c),0);
  const lines=[];
  for(let ri=0;ri<rows.length;ri++) {
    const r=rows[ri], avail=widthsAvail[ri];
    while(story[cursor]===" ") {cursor++;remainingTextWidth-=space;}
    if(avail<fontSize*1.6 || cursor>=story.length) {
      lines.push({row:r,start:cursor,end:cursor});total-=avail;continue;
    }
    let goal=avail;
    if(distribute && ri<rows.length-1 && remainingTextWidth<total) {
      goal=clamp(avail*remainingTextWidth/Math.max(total,1)*pressure,fontSize*1.4,avail);
      // Keep sufficient room for the rest of the passage.
      goal=Math.min(avail,goal);
    }
    let end=cursor, actual=0, lastSpace=-1;
    while(end<story.length && actual+getW(story[end])<=avail+.01) {
      if(story[end]===" ")lastSpace=end;
      actual+=getW(story[end]);end++;
      if(actual>=goal && (end===story.length||story[end]===" "||story[end-1]===" "))break;
    }
    if(end<story.length && story[end]!==" " && story[end-1]!==" " && lastSpace>cursor) {
      // Prefer a complete word; split only if a single word exceeds the tile.
      end=lastSpace;
    }
    if(distribute && end>cursor && ri<rows.length-1) {
      let w=0, best=end, bestError=Infinity;
      for(let k=cursor;k<end;k++) {
        w+=getW(story[k]);
        if(story[k+1]===" " || k===end-1) {
          const error=Math.abs(w-goal);
          if(error<bestError && w>=Math.min(goal*.55,avail*.55)) {best=k+1;bestError=error;}
        }
      }
      end=best;
    }
    if(end===cursor && getW(story[cursor])<=avail)end++;
    while(end>cursor && story[end-1]===" ")end--;
    let lineWidth=0;
    for(let j=cursor;j<end;j++)lineWidth+=getW(story[j]);
    lines.push({row:r,start:cursor,end,width:lineWidth,avail});
    cursor=end; remainingTextWidth-=lineWidth;total-=avail;
  }
  return {lines,cursor};
}
function createLayout(rows) {
  // Use all of Judi's text when it fits; narrow or unfinished forms show
  // as much as they can accommodate at a readable size. Full text is always
  // available under Read interview.
  let chosen=12.7;
  if(activeCount===N) {
    for(let size=form==="totem"?11.3:13.3;size>=8.9;size-=.4) {
      chosen=Math.round(size*10)/10;
      if(packRows(rows,chosen).cursor>=story.length)break;
    }
  }
  let greedy=packRows(rows,chosen,false);
  let distributed=greedy;
  if(greedy.cursor>=story.length) {
    for(const pressure of [1,1.015,1.035,1.06,1.10,1.18]) {
      const candidate=packRows(rows,chosen,true,pressure);
      if(candidate.cursor>=story.length){distributed=candidate;break;}
    }
  }
  displayedFont=chosen; usedCharacters=distributed.cursor;
  const m=metrics(chosen);
  const next=[];
  for(const line of distributed.lines) {
    const r=line.row, string=story.slice(line.start,line.end);
    if(!string.length)continue;
    const letters=Array.from(string);
    const natural=letters.reduce((s,c)=>s+(m.get(c)||chosen*.5),0);
    const spaces=letters.filter(c=>c===" ").length;
    // Spacing weights favor word gaps, while a little tracking gives the
    // stretched, tile-like appearance in the design reference.
    const gapCount=Math.max(1,letters.length-1+spaces*1.35);
    const gap=Math.min(chosen*.65,Math.max(0,(line.avail-natural)/gapCount));
    const actual=natural+(letters.length-1)*gap+spaces*1.35*gap;
    let x=CX-actual/2;
    for(let j=0;j<letters.length;j++) {
      const char=letters[j], w=m.get(char)||chosen*.5;
      if(char!==" ")next.push({id:line.start+j,char,x:x+w/2,y:r.y,font:chosen});
      x+=w+gap+(char===" "?gap*1.35:0);
    }
  }
  return next;
}

// ----- Render white ceramic tiles and the moving text -----
function draw() {
  clear();
  scaleFactor=Math.min(width/W,height/H);
  offsetX=(width-W*scaleFactor)/2; offsetY=(height-H*scaleFactor)/2;
  if(pointerTarget&&pressed)applyGesture(pointerTarget.row,pointerTarget.w,.16);
  if(cameraState==="on")updateHands();
  for(let i=0;i<N;i++)widths[i]=mix(widths[i],targetWidths[i],.15);
  displayedCount=mix(displayedCount,activeCount,.25);
  const rows=[];
  // Top to bottom reading order; construction progresses base to rim.
  for(let i=activeCount-1;i>=0;i--) {
    const enter=clamp(displayedCount-i,0,1);
    if(enter<.03)continue;
    rows.push({i,w:widths[i]*mix(.1,1,enter),y:BOTTOM-i*STEP,alpha:enter});
  }
  const key=rows.map(r=>Math.round(r.w/2)).join(",")+"|"+activeCount+"|"+fontReady;
  if(key!==lastLayoutKey) { layout=createLayout(rows);lastLayoutKey=key; }
  push(); translate(offsetX,offsetY); scale(scaleFactor);
  const ctx=drawingContext;
  // Bottom tiles first: each next tile casts a thin shadow onto the one below.
  for(let r of [...rows].reverse()) {
    ctx.save();
    ctx.globalAlpha=r.alpha;
    ctx.shadowColor="rgba(26,13,8,0.30)";
    ctx.shadowBlur=4.4;ctx.shadowOffsetY=2.6;
    const grad=ctx.createLinearGradient(0,r.y-STEP/2,0,r.y+STEP/2);
    grad.addColorStop(0,"#fffef9");
    grad.addColorStop(.84,"#f8f7f0");
    grad.addColorStop(1,"#e8e6db");
    ctx.fillStyle=grad;ctx.fillRect(CX-r.w/2,r.y-STEP/2,r.w,STEP-.45);
    ctx.restore();
  }
  // Clip glyphs to the tile geometry during transitions.
  ctx.save();ctx.beginPath();
  for(const r of rows)ctx.rect(CX-r.w/2+1,r.y-STEP/2+.25,Math.max(0,r.w-2),STEP-.5);
  ctx.clip();
  const alive=new Set();
  for(const target of layout) {
    alive.add(target.id);
    let g=glyphs.get(target.id);
    if(!g) {g={...target,alpha:0};glyphs.set(target.id,g);}
    g.x=mix(g.x,target.x,.20);g.y=mix(g.y,target.y,.20);
    g.font=mix(g.font,target.font,.2);g.alpha=mix(g.alpha,1,.18);
    ctx.font='300 '+g.font+'px "Alan Sans", Arial';
    ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.fillStyle="rgba(50,45,41,"+g.alpha+")";
    ctx.fillText(target.char,g.x,g.y-.2);
  }
  for(const id of glyphs.keys())if(!alive.has(id))glyphs.delete(id);
  ctx.restore();
  if(mark && performance.now()<mark.until) {
    // A subtle working-line indicator only during gestures.
    const i=Math.round(mark.row), y=BOTTOM-i*STEP, w=widths[i];
    stroke(255,245,220,125);strokeWeight(.8);
    line(CX-w/2-14,y,CX-w/2-5,y);line(CX+w/2+5,y,CX+w/2+14,y);
  }
  pop();
}

// ----- HandPose -----
// Library is local. Model weights are downloaded by ml5 on first use.
// A sequential detect loop lets us handle errors instead of leaving a
// failed background tracking loop running.
function loadML5() {
  if(window.ml5)return Promise.resolve();
  if(!ml5Loader)ml5Loader=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="assets/ml5.min.js";
    script.onload=resolve;
    script.onerror=()=>{ml5Loader=null;reject(new Error("Could not load ml5.js"));};
    document.head.appendChild(script);
  });
  return ml5Loader;
}
function timeout(promise,ms,message) {
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(new Error(message)),ms))])
    .finally(()=>clearTimeout(timer));
}
async function toggleCamera() {
  if(cameraState==="on" || cameraState==="loading"){stopCamera();return;}
  const token=++generation;
  cameraState="loading";
  const button=document.getElementById("camera"), video=document.getElementById("video");
  document.getElementById("preview").hidden=false;
  button.textContent="Cancel camera";
  document.getElementById("handStatus").textContent="Opening camera…";
  if(!navigator.mediaDevices?.getUserMedia) {
    stopCamera();hint("Camera requires localhost or HTTPS. Mouse shaping still works.",6000);return;
  }
  try {
    const stream=await navigator.mediaDevices.getUserMedia({
      video:{width:{ideal:640},height:{ideal:480},facingMode:{ideal:"user"}},audio:false
    });
    if(token!==generation){stream.getTracks().forEach(t=>t.stop());return;}
    cameraStream=stream;
    stream.getVideoTracks()[0]?.addEventListener("ended",()=>{
      if(token===generation){stopCamera();hint("Camera disconnected. Try mouse shaping.",5000);}
    });
    video.srcObject=stream;
    await video.play();
    if(token!==generation)return;
    document.getElementById("handStatus").textContent="Loading hand model…";
    await timeout(loadML5(),20000,"Hand tracking library did not load.");
    if(token!==generation)return;
    if(!handModel) {
      const model=window.ml5.handPose({maxHands:2, runtime:"tfjs",modelType:"lite",flipped:false});
      await timeout(model.ready,60000,"The hand model could not load. Check your internet connection.");
      if(token!==generation)return;
      handModel=model;
    }
    cameraState="on";button.textContent="Disable hands";pressed=false;pointerTarget=null;
    previousRow=null;
    document.getElementById("instruction").textContent="Move both hands up to build. Open to widen; close to narrow.";
    hint("Show both palms to the camera.",4000);
    detectLoop(token);
  } catch(error) {
    if(token!==generation)return;
    console.error("Hand tracking:",error);
    stopCamera();
    hint(error.name==="NotAllowedError"?"Camera permission denied. Mouse shaping is available.":error.message+" Mouse shaping is available.",6500);
  }
}
async function detectLoop(token) {
  if(token!==generation||cameraState!=="on")return;
  try {
    const results=await handModel.detect(document.getElementById("video"));
    if(token!==generation)return;
    handResults=Array.isArray(results)?results:[];
    lastHandTime=performance.now();
    updatePreview();
    setTimeout(()=>detectLoop(token),35);
  } catch(error) {
    if(token!==generation)return;
    console.error(error);stopCamera();hint("Hand tracking stopped. Retry or use the mouse.",6000);
  }
}
function palm(hand) {
  const k=hand.keypoints;
  if(!k||k.length<18)return null;
  const ids=[0,5,9,13,17];
  return {
    x:ids.reduce((s,i)=>s+k[i].x,0)/ids.length,
    y:ids.reduce((s,i)=>s+k[i].y,0)/ids.length,
    size:Math.hypot(k[0].x-k[9].x,k[0].y-k[9].y)
  };
}
function updateHands() {
  const video=document.getElementById("video");
  const palms=handResults.map(palm).filter(Boolean);
  if(palms.length<2||performance.now()-lastHandTime>700||!video.videoHeight) {
    smoothRow=null;smoothWidth=null;previousRow=null;mark=null;return;
  }
  const [a,b]=palms, size=(a.size+b.size)/2;
  if(size<8)return;
  const ratio=Math.abs(a.x-b.x)/size;
  const y=(a.y+b.y)/2/video.videoHeight;
  const nextWidth=mix(MIN_WIDTH,MAX_WIDTH,clamp((ratio-1.0)/5.3,0,1));
  const nextRow=(1-clamp((y-.13)/.74,0,1))*(N-1);
  smoothWidth=smoothWidth===null?nextWidth:mix(smoothWidth,nextWidth,.11);
  smoothRow=smoothRow===null?nextRow:mix(smoothRow,nextRow,.12);
  // A small dead zone avoids changing the silhouette and text when hands hold still.
  if(Math.abs(targetWidths[Math.round(smoothRow)]-smoothWidth)>2 ||
     previousRow===null || Math.abs(previousRow-smoothRow)>.3) {
    applyGesture(smoothRow,smoothWidth,.22);
  }
}
function updatePreview() {
  const el=document.getElementById("handOverlay"), c=el.getContext("2d");
  const video=document.getElementById("video");
  c.clearRect(0,0,el.width,el.height);
  for(const h of handResults) {
    const p=palm(h);if(!p)continue;
    c.beginPath();c.arc((1-p.x/video.videoWidth)*el.width,p.y/video.videoHeight*el.height,4,0,Math.PI*2);
    c.fillStyle="#fff1b0";c.fill();
  }
  document.getElementById("handStatus").textContent=handResults.length>=2?"Two hands · shaping":handResults.length+" / 2 hands";
}
function stopCamera() {
  ++generation; cameraState="off";
  if(cameraStream){cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null;}
  const video=document.getElementById("video");video.srcObject=null;
  handResults=[];smoothRow=null;smoothWidth=null;mark=null;previousRow=null;
  document.getElementById("preview").hidden=true;
  document.getElementById("camera").textContent="Enable hands";
  document.getElementById("instruction").textContent="Drag vertically to choose a layer; drag away from the centre to widen it.";
}
window.addEventListener("pagehide",()=>{if(cameraStream)cameraStream.getTracks().forEach(t=>t.stop());});

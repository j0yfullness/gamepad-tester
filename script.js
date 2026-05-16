/* ================================================
   GAMEPAD ANALYZER — Warm Beige Edition
   script.js
   ================================================ */
'use strict';

/* ---- STATE ---- */
const S = {
  gp: null, connected: false, raf: null,
  lsDZ: 0.10, rsDZ: 0.10, driftThr: 0.05,
  ls: { x:0,y:0,px:0,py:0,trail:[],jSamp:[],dSamp:[],hm:null,relT:0,wasActive:false },
  rs: { x:0,y:0,px:0,py:0,trail:[],jSamp:[],dSamp:[],hm:null,relT:0,wasActive:false },
  lsRawX:0,lsRawY:0, rsRawX:0,rsRawY:0,
  lt:{ val:0,peak:0,avg:0,samp:[],pressT:null },
  rt:{ val:0,peak:0,avg:0,samp:[],pressT:null },
  buttons:[], btnCounts:{}, lastPress:{}, totalPresses:0, recentPresses:[],
  audioEnabled:false, controllerType:'Generic',
  pollingRates:[], pollingHist:new Array(200).fill(0), lastPollT:0,
  fps:0, frameCount:0, fpsTimer:0, lastT:0, fpsLimit:60, fpsInterval:1000/60,
  sessionStart: Date.now(),
  /* waveforms */
  lsWave:new Array(200).fill(0),   rsWave:new Array(200).fill(0),
  ltWave:new Array(200).fill(0),   rtWave:new Array(200).fill(0),
  ldWave:new Array(200).fill(0),   rdWave:new Array(200).fill(0),
  sbWaveX:new Array(300).fill(0),  sbWaveY:new Array(300).fill(0),
  ltComp:new Array(300).fill(0),   rtComp:new Array(300).fill(0),
  vibWave:new Array(300).fill(0),
  /* snapback */
  lsSnapPct:0, rsSnapPct:0, peakRebound:0, curSev:'NORMAL',
  sbWatchLS:false, sbWatchRS:false,
  sbPeakLS:0,  sbPeakRS:0,
  sbPassLS:false, sbPassRS:false,
  sbPrevLS:0,  sbPrevRS:0,
  /* circularity */
  circActive:false, circPts:[],
  circularity: null,
  /* misc */
  noiseLevel:0,
  vibInf:false, vibLoop:null, vibI:0.75, vibL:1.0, vibR:1.0,
  recording:false, recordedInputs:[],
  overallScore:null, lastRecoT:0,
};

/* ---- AUDIO ---- */
let audioCtx = null;
function getACtx() { if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); return audioCtx; }
function beep(f=440, d=60, v=0.07) {
  if (!S.audioEnabled) return;
  try {
    const c=getACtx(), o=c.createOscillator(), g=c.createGain();
    o.connect(g); g.connect(c.destination);
    o.frequency.value = f;
    g.gain.setValueAtTime(v, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + d/1000);
    o.start(); o.stop(c.currentTime + d/1000);
  } catch(e) {}
}

/* ---- GAMEPAD CONNECT / DISCONNECT ---- */
window.addEventListener('gamepadconnected', e => {
  S.gp = e.gamepad; S.connected = true;
  initBtns(e.gamepad);
  document.getElementById('connect-view').style.display = 'none';
  document.getElementById('main-view').classList.remove('hidden');
  document.getElementById('dot').className = 'dot on';
  document.getElementById('status-txt').textContent = 'Connected';
  detectType(e.gamepad.id);
  initHM('ls'); initHM('rs');
  if (!S.raf) loop();
  notify('Controller connected');
});
window.addEventListener('gamepaddisconnected', () => {
  S.connected = false; S.gp = null;
  document.getElementById('connect-view').style.display = '';
  document.getElementById('main-view').classList.add('hidden');
  document.getElementById('dot').className = 'dot';
  document.getElementById('status-txt').textContent = 'No controller';
  if (S.raf) { cancelAnimationFrame(S.raf); S.raf = null; }
  notify('Controller disconnected', true);
});

function detectType(id) {
  const n = id.toLowerCase();
  let t = 'Generic';
  if (n.includes('xbox')) t = 'Xbox';
  else if (n.includes('dualsense') || n.includes('ps5')) t = 'DualSense';
  else if (n.includes('dualshock') || n.includes('ps4') || n.includes('playstation')) t = 'DualShock 4';
  else if (n.includes('switch') || n.includes('pro controller')) t = 'Switch Pro';
  S.controllerType = t;
  setText('device-name', t);
  setText('sum-type', t);
}

function initBtns(gp) {
  const grid = document.getElementById('btn-grid');
  grid.innerHTML = '';
  const names = ['A/✕','B/○','X/□','Y/△','LB','RB','LT','RT','Sel','Start','L3','R3','↑','↓','←','→','Home','Touch'];
  for (let i = 0; i < gp.buttons.length; i++) {
    S.btnCounts[i] = 0;
    const d = document.createElement('div');
    d.className = 'btn-key'; d.id = `bk-${i}`;
    d.innerHTML = `<span class="btn-key-name">${names[i] || 'B'+i}</span><span class="btn-key-val" id="bkv-${i}">—</span><span class="btn-key-cnt" id="bkc-${i}">0×</span>`;
    grid.appendChild(d);
  }
}

/* ---- TABS ---- */
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(x => x.classList.remove('active'));
  b.classList.add('active');
  document.getElementById('tp-' + b.dataset.t).classList.add('active');
}));

/* ---- SLIDERS ---- */
function sl(id, cb) { document.getElementById(id).addEventListener('input', function() { cb(parseFloat(this.value), this.value); }); }
sl('ls-dz',  (v, s) => { S.lsDZ = v;  setText('ls-dz-v', s); });
sl('rs-dz',  (v, s) => { S.rsDZ = v;  setText('rs-dz-v', s); });
sl('dth',    (v, s) => { S.driftThr = v; setText('dth-v', s); });
sl('vi',     (v, s) => { S.vibI = v; setText('vi-v', s); });
sl('vl',     (v, s) => { S.vibL = v; setText('vl-v', s); });
sl('vr',     (v, s) => { S.vibR = v; setText('vr-v', s); });
document.getElementById('aud-tog').addEventListener('change', function() {
  S.audioEnabled = this.checked;
  if (this.checked) { getACtx(); beep(660, 40, 0.04); }
});

/* ---- MAIN LOOP ---- */
function loop(ts = 0) {
  S.raf = requestAnimationFrame(loop);
  const delta = ts - S.lastT;
  if (S.fpsLimit > 0 && delta < S.fpsInterval) return;
  S.lastT = ts;
  // FPS
  S.frameCount++; S.fpsTimer += delta;
  if (S.fpsTimer >= 1000) {
    S.fps = S.frameCount; S.frameCount = 0; S.fpsTimer = 0;
    setText('fps-disp', S.fps);
  }
  // Polling
  const pd = ts - S.lastPollT; S.lastPollT = ts;
  if (pd > 0 && pd < 200) {
    const hz = Math.round(1000 / pd);
    S.pollingRates.push(hz); if (S.pollingRates.length > 60) S.pollingRates.shift();
    S.pollingHist.push(hz); if (S.pollingHist.length > 200) S.pollingHist.shift();
    const avg = S.pollingRates.reduce((a,b)=>a+b,0) / S.pollingRates.length;
    setText('poll-hz', Math.round(avg) + ' Hz');
  }
  // Clock
  setText('time-disp', new Date().toTimeString().slice(0,8));
  // Read gamepad
  const gps = navigator.getGamepads();
  if (gps[0]) S.gp = gps[0];
  if (!S.gp) return;
  processGP();
  render(ts);
}

/* ---- DEADZONE ---- */
function applyDZ(x, y, dz) {
  const m = Math.sqrt(x*x + y*y);
  if (m < dz) return { x:0, y:0 };
  const s = (m - dz) / (1 - dz);
  return { x: (x/m)*s, y: (y/m)*s };
}

/* ---- PROCESS GAMEPAD ---- */
function processGP() {
  const gp = S.gp;
  const lrX = gp.axes[0]||0, lrY = gp.axes[1]||0;
  const rrX = gp.axes[2]||0, rrY = gp.axes[3]||0;
  S.lsRawX=lrX; S.lsRawY=lrY; S.rsRawX=rrX; S.rsRawY=rrY;

  const ls = applyDZ(lrX,lrY,S.lsDZ), rs = applyDZ(rrX,rrY,S.rsDZ);
  S.ls.px=S.ls.x; S.ls.py=S.ls.y; S.ls.x=ls.x; S.ls.y=ls.y;
  S.rs.px=S.rs.x; S.rs.py=S.rs.y; S.rs.x=rs.x; S.rs.y=rs.y;

  stickMetrics('ls', lrX, lrY);
  stickMetrics('rs', rrX, rrY);
  snapDetect('ls', lrX, lrY);
  snapDetect('rs', rrX, rrY);

  if (S.circActive) {
    const m = Math.sqrt(lrX*lrX + lrY*lrY);
    if (m > 0.7) S.circPts.push({ x:lrX, y:lrY });
  }

  const lm = Math.sqrt(lrX*lrX+lrY*lrY), rm = Math.sqrt(rrX*rrX+rrY*rrY);
  pushWave(S.lsWave, lm, 200); pushWave(S.rsWave, rm, 200);
  pushWave(S.ldWave, lm, 200); pushWave(S.rdWave, rm, 200);

  const ltV = gp.buttons[6] ? gp.buttons[6].value : 0;
  const rtV = gp.buttons[7] ? gp.buttons[7].value : 0;
  procTrig('lt', ltV); procTrig('rt', rtV);
  pushWave(S.ltComp, ltV, 300); pushWave(S.rtComp, rtV, 300);

  processBtns(gp);

  if (Math.abs(ls.x)>0.01||Math.abs(ls.y)>0.01) { S.ls.trail.push({x:ls.x,y:ls.y}); if(S.ls.trail.length>60)S.ls.trail.shift(); }
  if (Math.abs(rs.x)>0.01||Math.abs(rs.y)>0.01) { S.rs.trail.push({x:rs.x,y:rs.y}); if(S.rs.trail.length>60)S.rs.trail.shift(); }

  updateHM('ls', lrX, lrY);
  updateHM('rs', rrX, rrY);

  if (S.recording) S.recordedInputs.push({ t:Date.now(), lrX,lrY,rrX,rrY,ltV,rtV, btns:Array.from(gp.buttons).map(b=>b.pressed) });
}

function pushWave(arr, val, max) { arr.push(val); if (arr.length > max) arr.shift(); }

/* ---- STICK METRICS ---- */
function stickMetrics(sk, rx, ry) {
  const s = S[sk];
  const mag = Math.sqrt(rx*rx + ry*ry);
  const angle = Math.atan2(ry, rx) * 180 / Math.PI;
  const dx = rx - s.px, dy = ry - s.py;
  const jit = Math.sqrt(dx*dx + dy*dy);
  s.jSamp.push(jit); if (s.jSamp.length > 60) s.jSamp.shift();
  const avgJ = s.jSamp.reduce((a,b)=>a+b,0) / s.jSamp.length;
  if (mag < S.driftThr * 2) { s.dSamp.push(mag); if (s.dSamp.length > 120) s.dSamp.shift(); }
  const avgD = s.dSamp.length > 10 ? s.dSamp.reduce((a,b)=>a+b,0)/s.dSamp.length : 0;
  S.noiseLevel = S.noiseLevel * 0.95 + avgJ * 0.05;

  // Center speed
  const isActive = mag > 0.3;
  if (s.wasActive && !isActive) {
    if (s.relT > 0) setText(`${sk}-csp`, (performance.now() - s.relT).toFixed(0) + ' ms');
    s.relT = performance.now();
  }
  s.wasActive = isActive;

  setText(`${sk}-xv`, rx.toFixed(3));
  setText(`${sk}-yv`, ry.toFixed(3));
  setText(`${sk}-mag`, mag.toFixed(3));
  setText(`${sk}-ang`, angle.toFixed(1) + '°');
  setText(`${sk}-jit`, avgJ.toFixed(4));
  setText(`${sk}-noi`, avgJ.toFixed(4));
  setText(`${sk}-drv`, avgD.toFixed(4));

  // Axis bars (centered)
  setAxisBar(`${sk}-xb`, rx);
  setAxisBar(`${sk}-yb`, ry);

  // Badge
  let health = 'Healthy', badgeClass = 'badge';
  if (avgD > 0.03 || avgJ > 0.01) { health = 'Monitor'; badgeClass = 'badge info'; }
  if (avgD > 0.06 || avgJ > 0.025) { health = 'Degraded'; badgeClass = 'badge warn'; }
  if (avgD > 0.1) { health = 'Critical'; badgeClass = 'badge warn'; }
  const hEl = document.getElementById(`${sk}-badge`);
  if (hEl) { hEl.textContent = health; hEl.className = badgeClass; }
}

function setAxisBar(id, val) {
  const el = document.getElementById(id);
  if (!el) return;
  if (val >= 0) { el.style.left = '50%'; el.style.width = (val * 50) + '%'; }
  else           { el.style.left = ((val+1)*50) + '%'; el.style.width = (Math.abs(val)*50) + '%'; }
}

/* ---- TRIGGER ---- */
function procTrig(t, v) {
  const tr = S[t];
  if (v > 0.01 && !tr.pressT) tr.pressT = performance.now();
  if (v > 0.95 && tr.pressT) setText(`${t}-rsp`, (performance.now()-tr.pressT).toFixed(0)+' ms');
  if (v < 0.01) tr.pressT = null;
  tr.val=v; if(v>tr.peak)tr.peak=v;
  tr.samp.push(v); if(tr.samp.length>120)tr.samp.shift();
  tr.avg = tr.samp.reduce((a,b)=>a+b,0)/tr.samp.length;
  pushWave(S[`${t}Wave`], v, 200);
  setText(`${t}-val`, v.toFixed(3));
  setText(`${t}-pk`, tr.peak.toFixed(3));
  setText(`${t}-avg`, tr.avg.toFixed(3));
  setText(`${t}-bar-lbl`, v.toFixed(3));
  const bar = document.getElementById(`${t}-bar`);
  if (bar) bar.style.height = (v*100) + '%';
}

/* ---- BUTTONS ---- */
function btnName(i) { const n=['A/✕','B/○','X/□','Y/△','LB','RB','LT','RT','Sel','Start','L3','R3','↑','↓','←','→','Home']; return n[i]||'Btn '+i; }
function processBtns(gp) {
  const now = performance.now();
  for (let i = 0; i < gp.buttons.length; i++) {
    const btn=gp.buttons[i], was=S.buttons[i], is=btn.pressed;
    if (!was && is) {
      S.totalPresses++; S.btnCounts[i]=(S.btnCounts[i]||0)+1;
      S.recentPresses.push(now); S.recentPresses=S.recentPresses.filter(t=>now-t<1000);
      S.lastPress[i]=now;
      addLog(i,'press'); beep(220+i*25, 35);
      setText('t-last', btnName(i));
    }
    if (was && !is) addLog(i,'release');
    S.buttons[i] = is;
    const el=document.getElementById(`bk-${i}`);
    if (el) { el.className='btn-key'+(is?' active':''); }
    const vEl=document.getElementById(`bkv-${i}`); if(vEl)vEl.textContent=is?btn.value.toFixed(2):'—';
    const cEl=document.getElementById(`bkc-${i}`); if(cEl)cEl.textContent=(S.btnCounts[i]||0)+'×';
  }
  setText('t-presses', S.totalPresses);
  setText('t-spam', S.recentPresses.length+' /s');
  const recent=Object.values(S.lastPress).filter(t=>now-t<5000).sort((a,b)=>a-b);
  if (recent.length >= 2) {
    const gaps=[]; for(let i=1;i<recent.length;i++)gaps.push(recent[i]-recent[i-1]);
    setText('t-fast', Math.min(...gaps).toFixed(0)+' ms');
  }
}
function addLog(i, type) {
  const log=document.getElementById('btn-log');
  if(!log)return;
  const d=document.createElement('div'); d.className='log-entry '+(type==='press'?'press':'');
  d.textContent=`${new Date().toTimeString().slice(0,8)}  ${type}  ${btnName(i)}`;
  log.insertBefore(d,log.firstChild);
  if(log.children.length>60)log.removeChild(log.lastChild);
}

/* ---- SNAPBACK ---- */
function snapDetect(sk, rx, ry) {
  const wk = sk==='ls'?'sbWatchLS':'sbWatchRS';
  const pk = sk==='ls'?'sbPeakLS':'sbPeakRS';
  const psk= sk==='ls'?'sbPassLS':'sbPassRS';
  const mag = Math.sqrt(rx*rx+ry*ry);
  if (mag > 0.85 && !S[wk]) { S[wk]=true; S[pk]=mag; S[psk]=false; }
  if (S[wk]) {
    if (mag > S[pk]) S[pk]=mag;
    if (mag < 0.1) S[psk]=true;
    if (S[psk] && mag > 0.08) {
      const dir=getDir(rx,ry);
      if(sk==='ls')S.lsSnapPct=Math.max(S.lsSnapPct,mag*100);
      else S.rsSnapPct=Math.max(S.rsSnapPct,mag*100);
      S.peakRebound=Math.max(S.peakRebound,mag);
      logSnap(sk,mag,dir);
      S[psk]=false; S[wk]=false;
    }
    if (mag < 0.02 && S[psk]) S[wk]=false;
  }
  pushWave(S.sbWaveX, sk==='ls'?rx:S.sbWaveX[S.sbWaveX.length-1]||0, 300);
  pushWave(S.sbWaveY, sk==='rs'?ry:S.sbWaveY[S.sbWaveY.length-1]||0, 300);
  if (sk==='ls') { S.sbWaveX[S.sbWaveX.length-1]=rx; }
  else           { S.sbWaveY[S.sbWaveY.length-1]=ry; }

  setText('sb-ls', S.lsSnapPct.toFixed(1)+'%');
  setText('sb-rs', S.rsSnapPct.toFixed(1)+'%');
  setText('sb-pk', S.peakRebound.toFixed(3));

  const worst=Math.max(S.lsSnapPct,S.rsSnapPct);
  let sev='NORMAL'; if(worst>8)sev='LIGHT'; if(worst>18)sev='MODERATE'; if(worst>30)sev='SEVERE';
  S.curSev=sev;
  setText('sb-sev-badge', sev.charAt(0)+sev.slice(1).toLowerCase());
  document.querySelectorAll('.sev').forEach(b=>b.classList.remove('active'));
  const sevIds={NORMAL:'sev-n',LIGHT:'sev-l',MODERATE:'sev-m',SEVERE:'sev-s'};
  const sel=document.getElementById(sevIds[sev]); if(sel)sel.classList.add('active');
}
function getDir(x,y){const a=Math.atan2(y,x)*180/Math.PI;if(a>-22.5&&a<=22.5)return'Right';if(a>22.5&&a<=67.5)return'Down-right';if(a>67.5&&a<=112.5)return'Down';if(a>112.5&&a<=157.5)return'Down-left';if(a>157.5||a<=-157.5)return'Left';if(a>-157.5&&a<=-112.5)return'Up-left';if(a>-112.5&&a<=-67.5)return'Up';return'Up-right';}
function logSnap(sk,mag,dir){
  const log=document.getElementById('sb-log'); if(!log)return;
  const d=document.createElement('div'); d.className='log-entry press';
  d.textContent=`${new Date().toTimeString().slice(0,8)}  ${sk.toUpperCase()}  ${(mag*100).toFixed(1)}%  ${dir}`;
  log.insertBefore(d,log.firstChild); if(log.children.length>30)log.removeChild(log.lastChild);
  setText('sb-dir',dir);
  if(mag>0.2)notify(`Snapback ${(mag*100).toFixed(1)}%`, true);
}

/* ---- CIRCULARITY ---- */
window.startCirc = function() {
  S.circActive=true; S.circPts=[];
  const b=document.getElementById('circ-badge');
  b.textContent='Active'; b.className='badge info';
  notify('Rotate left stick slowly in a full circle');
};
window.stopCirc = function() {
  S.circActive=false;
  analyzeCirc();
  const b=document.getElementById('circ-badge');
  b.textContent='Complete'; b.className='badge';
};
window.clearCirc = function() {
  S.circPts=[]; S.circActive=false;
  const b=document.getElementById('circ-badge');
  b.textContent='Inactive'; b.className='badge info';
};
function analyzeCirc() {
  const pts=S.circPts; if(pts.length<20)return;
  let sx=0,sy=0; pts.forEach(p=>{sx+=p.x;sy+=p.y;});
  const cx=sx/pts.length, cy=sy/pts.length;
  const radii=pts.map(p=>Math.sqrt((p.x-cx)**2+(p.y-cy)**2));
  const avgR=radii.reduce((a,b)=>a+b,0)/radii.length;
  const errs=radii.map(r=>Math.abs(r-avgR));
  const avgE=errs.reduce((a,b)=>a+b,0)/errs.length;
  const maxD=Math.max(...errs);
  const ec=Math.max(0,(1-avgE/avgR)*100);
  const angles=pts.map(p=>Math.atan2(p.y-cy,p.x-cx)*180/Math.PI);
  const cards=[0,45,90,135,180,-135,-90,-45]; let oct=0;
  cards.forEach(ca=>{const nr=radii.filter((_,i)=>Math.abs(angles[i]-ca)<12);if(nr.length>0&&Math.max(...nr)<avgR*0.85)oct++;});
  const isOct=oct>=4;
  S.circularity=ec;
  let rating='Excellent'; if(ec<90)rating='Good'; if(ec<75)rating='Average'; if(ec<60)rating='Poor';
  setText('circ-ae',avgE.toFixed(4));
  setText('circ-md',maxD.toFixed(4));
  setText('circ-ec',ec.toFixed(1)+'%');
  setText('circ-gt',isOct?'Octagonal':'Circular');
  const rEl=document.getElementById('circ-rat');
  if(rEl){rEl.textContent=rating;const c={Excellent:'#5a8a5e',Good:'#b8703a',Average:'#7a5e8c',Poor:'#b04040'};rEl.style.color=c[rating];}
}

/* ---- HEATMAP ---- */
function initHM(sk) {
  const c=document.getElementById(`${sk}-hm`); if(!c)return;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#f2ede4'; ctx.fillRect(0,0,c.width,c.height);
  ctx.strokeStyle='rgba(160,138,105,0.2)'; ctx.lineWidth=1;
  ctx.beginPath(); ctx.arc(c.width/2,c.height/2,c.width/2-2,0,Math.PI*2); ctx.stroke();
  S[sk].hm=ctx;
}
function updateHM(sk, rx, ry) {
  const ctx=S[sk].hm; if(!ctx)return;
  const c=document.getElementById(`${sk}-hm`);
  const cx=c.width/2+rx*(c.width/2-4), cy=c.height/2+ry*(c.height/2-4);
  ctx.globalAlpha=0.07;
  ctx.fillStyle=sk==='ls'?'#b8703a':'#7a5e8c';
  ctx.beginPath(); ctx.arc(cx,cy,4,0,Math.PI*2); ctx.fill();
  ctx.globalAlpha=1;
}
window.clearHM = function(sk) { initHM(sk); };

/* ---- RENDER ---- */
function render(ts) {
  renderStick('ls', '#b8703a');
  renderStick('rs', '#7a5e8c');
  drawWave('ls-w', S.lsWave, '#b8703a', false);
  drawWave('rs-w', S.rsWave, '#7a5e8c', false);
  drawWave('lt-w', S.ltWave, '#b8703a', false);
  drawWave('rt-w', S.rtWave, '#7a5e8c', false);
  drawTrigComp();
  drawWave('sbx-w', S.sbWaveX, '#b04040', true);
  drawWave('sby-w', S.sbWaveY, '#b04040', true);
  drawWave('ld-w', S.ldWave, '#b04040', false);
  drawWave('rd-w', S.rdWave, '#b04040', false);
  drawPollWave();
  drawVibWave(ts);
  drawCircCanvas();
  drawScoreRing();
  updateDriftUI();
  updateAnalytics();
  if (Date.now()-S.lastRecoT > 3000) { updateRecos(); S.lastRecoT=Date.now(); }
}

/* ---- STICK CANVAS ---- */
function renderStick(sk, color) {
  const c=document.getElementById(`${sk}-c`); if(!c)return;
  const ctx=c.getContext('2d'), w=c.width, h=c.height, cx=w/2, cy=h/2;
  const r=w/2-10;
  ctx.clearRect(0,0,w,h);

  // BG
  ctx.fillStyle='#faf7f2';
  ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fill();

  // Grid
  ctx.strokeStyle='rgba(160,138,105,0.12)'; ctx.lineWidth=0.5;
  ctx.beginPath(); ctx.moveTo(cx-r,cy); ctx.lineTo(cx+r,cy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx,cy-r); ctx.lineTo(cx,cy+r); ctx.stroke();

  // Deadzone ring
  const dz=sk==='ls'?S.lsDZ:S.rsDZ;
  ctx.strokeStyle='rgba(160,138,105,0.3)'; ctx.lineWidth=1;
  ctx.setLineDash([3,3]);
  ctx.beginPath(); ctx.arc(cx,cy,r*dz,0,Math.PI*2); ctx.stroke();
  ctx.setLineDash([]);

  // Outer rings at 0.5 and 1.0
  ctx.strokeStyle='rgba(160,138,105,0.1)'; ctx.lineWidth=0.5;
  ctx.beginPath(); ctx.arc(cx,cy,r*0.7,0,Math.PI*2); ctx.stroke();

  // Trail
  const s=S[sk], hex=color;
  const rr=parseInt(hex.slice(1,3),16), gg=parseInt(hex.slice(3,5),16), bb=parseInt(hex.slice(5,7),16);
  for (let i=0; i<s.trail.length; i++) {
    const t=s.trail[i], alpha=i/s.trail.length*0.2;
    ctx.fillStyle=`rgba(${rr},${gg},${bb},${alpha})`;
    ctx.beginPath(); ctx.arc(cx+t.x*r, cy+t.y*r, 2.5, 0, Math.PI*2); ctx.fill();
  }

  // Line to dot
  const px=cx+s.x*r, py=cy+s.y*r;
  ctx.strokeStyle=`rgba(${rr},${gg},${bb},0.2)`; ctx.lineWidth=1;
  ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(px,py); ctx.stroke();

  // Outer border
  ctx.strokeStyle='rgba(160,138,105,0.2)'; ctx.lineWidth=1;
  ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.stroke();

  // Halo
  ctx.fillStyle=`rgba(${rr},${gg},${bb},0.12)`;
  ctx.beginPath(); ctx.arc(px,py,18,0,Math.PI*2); ctx.fill();

  // Dot
  ctx.fillStyle=color;
  ctx.beginPath(); ctx.arc(px,py,8,0,Math.PI*2); ctx.fill();

  // Inner white
  ctx.fillStyle='#ffffff';
  ctx.beginPath(); ctx.arc(px,py,3,0,Math.PI*2); ctx.fill();

  // Center cross
  ctx.strokeStyle='rgba(160,138,105,0.25)'; ctx.lineWidth=0.5;
  ctx.beginPath(); ctx.moveTo(cx-5,cy); ctx.lineTo(cx+5,cy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx,cy-5); ctx.lineTo(cx,cy+5); ctx.stroke();
}

/* ---- WAVE RENDERER ---- */
function drawWave(id, data, color, center) {
  const c=document.getElementById(id); if(!c)return;
  const ctx=c.getContext('2d'), w=c.width, h=c.height;
  ctx.fillStyle='#faf7f2'; ctx.fillRect(0,0,w,h);

  if (center) {
    ctx.strokeStyle='rgba(160,138,105,0.12)'; ctx.lineWidth=0.5;
    ctx.beginPath(); ctx.moveTo(0,h/2); ctx.lineTo(w,h/2); ctx.stroke();
  }

  const hex=color, rr=parseInt(hex.slice(1,3),16), gg=parseInt(hex.slice(3,5),16), bb=parseInt(hex.slice(5,7),16);
  // Shadow line
  ctx.strokeStyle=`rgba(${rr},${gg},${bb},0.18)`; ctx.lineWidth=3;
  ctx.beginPath();
  data.forEach((v,i)=>{const x=i/(data.length-1)*w,y=center?h/2-v*h/2.2:h-v*h;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
  ctx.stroke();
  // Main line
  ctx.strokeStyle=color; ctx.lineWidth=1.5;
  ctx.beginPath();
  data.forEach((v,i)=>{const x=i/(data.length-1)*w,y=center?h/2-v*h/2.2:h-v*h;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
  ctx.stroke();
}

function drawTrigComp() {
  const c=document.getElementById('tc-w'); if(!c)return;
  const ctx=c.getContext('2d'), w=c.width, h=c.height;
  ctx.fillStyle='#faf7f2'; ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='rgba(184,112,58,0.5)'; ctx.lineWidth=1.5;
  ctx.beginPath(); S.ltComp.forEach((v,i)=>{const x=i/(S.ltComp.length-1)*w,y=h-v*h;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}); ctx.stroke();
  ctx.strokeStyle='rgba(122,94,140,0.5)'; ctx.lineWidth=1.5;
  ctx.beginPath(); S.rtComp.forEach((v,i)=>{const x=i/(S.rtComp.length-1)*w,y=v*h;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}); ctx.stroke();
}

function drawPollWave() {
  const c=document.getElementById('poll-w'); if(!c)return;
  const ctx=c.getContext('2d'), w=c.width, h=c.height;
  ctx.fillStyle='#faf7f2'; ctx.fillRect(0,0,w,h);
  const ty=h-(125/200)*h;
  ctx.strokeStyle='rgba(90,138,94,0.2)'; ctx.lineWidth=0.5; ctx.setLineDash([4,4]);
  ctx.beginPath(); ctx.moveTo(0,ty); ctx.lineTo(w,ty); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle='rgba(90,138,94,0.6)'; ctx.lineWidth=1.5;
  ctx.beginPath();
  S.pollingHist.forEach((v,i)=>{const x=i/(S.pollingHist.length-1)*w,y=h-Math.min(v/200,1)*h;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
  ctx.stroke();
}

function drawVibWave(ts) {
  const c=document.getElementById('vib-w'); if(!c)return;
  const ctx=c.getContext('2d'), w=c.width, h=c.height;
  ctx.fillStyle='#faf7f2'; ctx.fillRect(0,0,w,h);
  const v=S.vibInf?Math.sin(ts*0.003*Math.PI*2)*S.vibI:0;
  pushWave(S.vibWave, v, 300);
  ctx.strokeStyle='rgba(122,94,140,0.5)'; ctx.lineWidth=1.5;
  ctx.beginPath();
  S.vibWave.forEach((val,i)=>{const x=i/(S.vibWave.length-1)*w,y=h/2-val*h/2.2;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
  ctx.stroke();
}

function drawCircCanvas() {
  const c=document.getElementById('circ-c'); if(!c)return;
  const ctx=c.getContext('2d'), w=c.width, h=c.height, cx=w/2, cy=h/2, r=w/2-8;
  ctx.fillStyle='#faf7f2'; ctx.fillRect(0,0,w,h);
  ctx.save(); ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.clip();
  ctx.strokeStyle='rgba(160,138,105,0.1)'; ctx.lineWidth=0.5;
  ctx.beginPath(); ctx.moveTo(cx-r,cy); ctx.lineTo(cx+r,cy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx,cy-r); ctx.lineTo(cx,cy+r); ctx.stroke();
  ctx.strokeStyle='rgba(122,94,140,0.18)'; ctx.lineWidth=1; ctx.setLineDash([4,4]);
  ctx.beginPath(); ctx.arc(cx,cy,r*0.9,0,Math.PI*2); ctx.stroke(); ctx.setLineDash([]);
  if (S.circPts.length>1) {
    ctx.strokeStyle='rgba(122,94,140,0.7)'; ctx.lineWidth=1.5;
    ctx.beginPath();
    S.circPts.forEach((p,i)=>{const x=cx+p.x*r*0.9,y=cy+p.y*r*0.9;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
    ctx.stroke();
    ctx.fillStyle='#b8703a';
    ctx.beginPath(); ctx.arc(cx+S.circPts[0].x*r*0.9,cy+S.circPts[0].y*r*0.9,4,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle='rgba(160,138,105,0.3)'; ctx.lineWidth=1;
  ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.stroke();
}

/* ---- SCORE RING ---- */
function drawScoreRing() {
  const c=document.getElementById('ring-c'); if(!c)return;
  const ctx=c.getContext('2d'), w=c.width, h=c.height, cx=w/2, cy=h/2, r=76;
  ctx.clearRect(0,0,w,h);
  const score=computeOverall(); S.overallScore=score;
  setText('ovr-score', score);
  ctx.strokeStyle='rgba(160,138,105,0.15)'; ctx.lineWidth=9; ctx.lineCap='round';
  ctx.beginPath(); ctx.arc(cx,cy,r,-Math.PI/2,Math.PI*1.5); ctx.stroke();
  const ea=-Math.PI/2+(score/100)*Math.PI*2;
  const sc=score>=80?'#5a8a5e':score>=60?'#b8703a':score>=40?'#7a5e8c':'#b04040';
  ctx.strokeStyle=sc; ctx.lineWidth=9;
  ctx.beginPath(); ctx.arc(cx,cy,r,-Math.PI/2,ea); ctx.stroke();
  document.getElementById('ovr-score').style.color=sc;

  const q=score>=80?'Excellent':score>=60?'Good':score>=40?'Fair':'Poor';
  setText('sum-aq', q);
  setText('sum-comp', score>=80?'Tournament ready':score>=60?'Casual competitive':'Not recommended');
  setText('sum-wear', score>=80?'Low':score>=60?'Moderate':'High');
  setText('sum-hall', S.noiseLevel<0.005?'Hall effect likely':'Potentiometer est.');
  setText('sum-sess', Math.round((Date.now()-S.sessionStart)/1000)+'s');

  const an=document.getElementById('sum-action');
  if(an){
    if(score>=85)an.textContent='Controller is in excellent condition. No action required.';
    else if(score>=70)an.textContent='Minor wear detected. Consider cleaning analog sticks and slightly increasing the deadzone.';
    else if(score>=50)an.textContent='Moderate degradation. Clean analog modules with contact cleaner and increase deadzone to 0.15+.';
    else an.textContent='Significant degradation. Replace analog potentiometers or upgrade to Hall Effect sticks. Not suitable for competitive play.';
  }
}

/* ---- SCORE HELPERS ---- */
function stabScore()  { return Math.max(0,Math.min(100,100-S.noiseLevel*2000)); }
function pollScore()  { if(S.pollingRates.length<10)return 90; const r=S.pollingRates,avg=r.reduce((a,b)=>a+b,0)/r.length,v=r.reduce((s,x)=>s+(x-avg)**2,0)/r.length;return Math.max(0,Math.min(100,100-Math.sqrt(v)*2)); }
function healthScore(){ const ls=S.ls.dSamp.length>0?S.ls.dSamp.reduce((a,b)=>a+b,0)/S.ls.dSamp.length:0,rs=S.rs.dSamp.length>0?S.rs.dSamp.reduce((a,b)=>a+b,0)/S.rs.dSamp.length:0;return Math.max(0,Math.min(100,100-(ls+rs)/2*1000)); }
function driftScore() { const lm=Math.sqrt(S.lsRawX**2+S.lsRawY**2),rm=Math.sqrt(S.rsRawX**2+S.rsRawY**2);return Math.max(0,Math.min(100,100-(lm+rm)*200)); }
function computeOverall() { return Math.round([stabScore(),(S.circularity||75),pollScore(),healthScore(),driftScore()].reduce((a,b)=>a+b,0)/5); }

/* ---- ANALYTICS UI ---- */
function updateAnalytics() {
  const pairs=[['sc-stab',stabScore()],['sc-circ',S.circularity||75],['sc-drf',driftScore()],['sc-ah',healthScore()],['sc-poll',pollScore()]];
  pairs.forEach(([id,v])=>{
    const bar=document.getElementById(id),pct=document.getElementById(id+'-p');
    if(bar){bar.style.width=v+'%';bar.style.background=v>=80?'#5a8a5e':v>=60?'#b8703a':v>=40?'#7a5e8c':'#b04040';}
    if(pct)pct.textContent=v.toFixed(0)+'%';
  });
  const pb=document.getElementById('poll-badge');
  if(pb){const s=pollScore()>70;pb.textContent=s?'Stable':'Unstable';pb.className='badge '+(s?'':'warn');}
}

function updateDriftUI() {
  const lx=Math.abs(S.lsRawX),ly=Math.abs(S.lsRawY),rx=Math.abs(S.rsRawX),ry=Math.abs(S.rsRawY),th=S.driftThr;
  [[lx,'ld-xb','ld-xv'],[ly,'ld-yb','ld-yv'],[rx,'rd-xb','rd-xv'],[ry,'rd-yb','rd-yv']].forEach(([v,bid,vid])=>{
    const bar=document.getElementById(bid),val=document.getElementById(vid);
    if(bar){bar.style.width=Math.min(v/0.3*100,100)+'%';bar.style.background=v>th?'#b04040':'#5a8a5e';}
    if(val)val.textContent=v.toFixed(4);
  });
  const warns=document.getElementById('drift-warns'); if(!warns)return;
  warns.innerHTML='';
  let hasDrift=false;
  [[lx,'LS X'],[ly,'LS Y'],[rx,'RS X'],[ry,'RS Y']].forEach(([v,lbl])=>{
    if(v>th){hasDrift=true;const d=document.createElement('div');d.className='drift-warn';d.textContent=`${lbl} drift: ${v.toFixed(4)} (threshold: ${th.toFixed(2)})`;warns.appendChild(d);}
  });
  const badge=document.getElementById('drft-badge');
  if(badge){badge.textContent=hasDrift?'Drift detected':'No drift';badge.className='badge '+(hasDrift?'warn':'');}
}

function updateRecos() {
  const el=document.getElementById('recos'); if(!el)return;
  el.innerHTML='';
  const r=[], ah=healthScore(), df=driftScore(), st=stabScore(), n=S.noiseLevel, pc=pollScore();
  if(ah>90&&df>90&&st>90)r.push({t:'good',txt:'Controller is in excellent condition.'});
  if(df<80)r.push({t:'',txt:'Drift detected — consider increasing the deadzone.'});
  if(df<60)r.push({t:'warn',txt:'Severe drift — clean sticks or replace potentiometers.'});
  if(n>0.01)r.push({t:'',txt:'Elevated noise level — possible analog wear.'});
  if(n>0.03)r.push({t:'warn',txt:'Critical noise — Hall Effect upgrade recommended for competitive play.'});
  if(st<70)r.push({t:'',txt:'Unstable polling — check USB connection or wireless interference.'});
  if(S.curSev==='MODERATE')r.push({t:'',txt:'Moderate snapback — adjust deadzone or consider stick replacement.'});
  if(S.curSev==='SEVERE')r.push({t:'warn',txt:'Severe snapback — mechanical fault detected. Replace analog module.'});
  if(r.length===0)r.push({t:'',txt:'Collecting data… continue testing to generate diagnostics.'});
  r.forEach(rc=>{const d=document.createElement('div');d.className='reco '+(rc.t||'');d.textContent=rc.txt;el.appendChild(d);});
}

/* ---- VIBRATION ---- */
window.doVib = function(ms) {
  const gp=navigator.getGamepads()[0];
  if(!gp||!gp.vibrationActuator){notify('Vibration not supported by this controller',true);return;}
  gp.vibrationActuator.playEffect('dual-rumble',{startDelay:0,duration:ms,weakMagnitude:S.vibI*S.vibR,strongMagnitude:S.vibI*S.vibL});
  setText('vib-st','Vibrating'); setTimeout(()=>setText('vib-st','Ready'),ms);
};
window.doVibMotor = function(m) {
  const gp=navigator.getGamepads()[0]; if(!gp||!gp.vibrationActuator)return;
  gp.vibrationActuator.playEffect('dual-rumble',{startDelay:0,duration:500,weakMagnitude:m==='right'?S.vibI:0,strongMagnitude:m==='left'?S.vibI:0});
};
window.toggleInfVib = function() {
  S.vibInf=!S.vibInf;
  const btn=document.getElementById('vib-inf-btn');
  btn.classList.toggle('active', S.vibInf);
  if(S.vibInf){
    const lv=()=>{
      if(!S.vibInf)return;
      const gp=navigator.getGamepads()[0];
      if(gp&&gp.vibrationActuator)gp.vibrationActuator.playEffect('dual-rumble',{startDelay:0,duration:200,weakMagnitude:S.vibI*S.vibR,strongMagnitude:S.vibI*S.vibL});
      S.vibLoop=setTimeout(lv,150);
    };
    lv();
  } else { clearTimeout(S.vibLoop); stopVib(); }
};
window.stopVib = function() {
  S.vibInf=false; clearTimeout(S.vibLoop);
  document.getElementById('vib-inf-btn').classList.remove('active');
  const gp=navigator.getGamepads()[0]; if(gp&&gp.vibrationActuator)gp.vibrationActuator.reset();
  setText('vib-st','Stopped');
};

/* ---- TOOLS ---- */
window.doExport = function() {
  const data={
    timestamp:new Date().toISOString(),
    controller:S.controllerType,
    overallScore:S.overallScore,
    scores:{stability:stabScore().toFixed(1),circularity:(S.circularity||0).toFixed(1),driftFree:driftScore().toFixed(1),analogHealth:healthScore().toFixed(1),pollingConsistency:pollScore().toFixed(1)},
    snapback:{severity:S.curSev,lsPct:S.lsSnapPct.toFixed(1),rsPct:S.rsSnapPct.toFixed(1),peakRebound:S.peakRebound.toFixed(4)},
    triggers:{lt:{peak:S.lt.peak.toFixed(3),avg:S.lt.avg.toFixed(3)},rt:{peak:S.rt.peak.toFixed(3),avg:S.rt.avg.toFixed(3)}},
    noiseLevel:S.noiseLevel.toFixed(6),
    sessionSec:Math.round((Date.now()-S.sessionStart)/1000),
    totalPresses:S.totalPresses,
  };
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='gamepad-report-'+Date.now()+'.json'; a.click();
  notify('Report exported successfully');
};
window.toggleRec = function() {
  S.recording=!S.recording;
  const btn=document.getElementById('rec-btn');
  btn.textContent=S.recording?'Stop recording':'Record input';
  if(!S.recording) notify('Recorded '+S.recordedInputs.length+' frames');
  else { S.recordedInputs=[]; notify('Recording started…'); }
};
window.resetAll = function() {
  S.lsSnapPct=0; S.rsSnapPct=0; S.peakRebound=0;
  S.ls.trail=[]; S.rs.trail=[]; S.lt.peak=0; S.rt.peak=0;
  S.totalPresses=0; S.btnCounts={}; S.sessionStart=Date.now();
  initHM('ls'); initHM('rs');
  notify('Session reset');
};
window.setFpsCap = function(v) { S.fpsLimit=+v; S.fpsInterval=S.fpsLimit>0?1000/S.fpsLimit:0; };

/* ---- UTILITIES ---- */
function setText(id, val) { const el=document.getElementById(id); if(el) el.textContent=val; }
function notify(msg, warn=false) {
  const c=document.getElementById('notifs'), d=document.createElement('div');
  d.className='notif'+(warn?' w':''); d.textContent=msg;
  c.appendChild(d); setTimeout(()=>d.remove(), 3000);
}

/* ---- INIT ON LOAD ---- */
window.addEventListener('load', () => {
  // Check for already-connected gamepad
  const gps=navigator.getGamepads();
  for(let i=0;i<gps.length;i++){
    if(gps[i]){
      S.gp=gps[i]; S.connected=true;
      initBtns(gps[i]);
      document.getElementById('connect-view').style.display='none';
      document.getElementById('main-view').classList.remove('hidden');
      document.getElementById('dot').className='dot on';
      document.getElementById('status-txt').textContent='Connected';
      detectType(gps[i].id);
      setTimeout(()=>{initHM('ls');initHM('rs');},100);
      if(!S.raf)loop();
      break;
    }
  }
  setTimeout(()=>{initHM('ls');initHM('rs');},200);
});

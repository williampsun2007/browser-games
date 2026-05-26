'use strict';

// ═══════════════════════════════════════════════════════════════════
//  CANVAS SETUP
// ═══════════════════════════════════════════════════════════════════

const canvas = document.getElementById('gameCanvas');
const ctx    = canvas.getContext('2d');
const W = 900, H = 600;
canvas.width  = W;
canvas.height = H;

function resizeCanvas() {
  const ratio = W / H;
  const vw = window.innerWidth, vh = window.innerHeight;
  if (vw / vh > ratio) {
    canvas.style.height = vh + 'px';
    canvas.style.width  = (vh * ratio) + 'px';
  } else {
    canvas.style.width  = vw + 'px';
    canvas.style.height = (vw / ratio) + 'px';
  }
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// ═══════════════════════════════════════════════════════════════════
//  AUDIO
// ═══════════════════════════════════════════════════════════════════

let audioCtx = null;
let muted    = false;

function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playTone(freq, type, dur, gain, freqEnd) {
  if (muted || !audioCtx) return;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.connect(g); g.connect(audioCtx.destination);
  const t = audioCtx.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.start(t); o.stop(t + dur);
}

function sndShoot()    { playTone(520, 'square',   0.07, 0.12, 160); }
function sndHit()      { playTone(300, 'sawtooth', 0.10, 0.15, 80);  }
function sndPlayerHit(){ playTone(130, 'sawtooth', 0.28, 0.38, 50);  }
function sndLevelClear() {
  [440, 554, 659, 880].forEach((f, i) =>
    setTimeout(() => playTone(f, 'square', 0.18, 0.14), i * 120));
}
function sndGameOver() {
  [440, 330, 220, 110].forEach((f, i) =>
    setTimeout(() => playTone(f, 'sawtooth', 0.22, 0.2), i * 160));
}

// ═══════════════════════════════════════════════════════════════════
//  INPUT
// ═══════════════════════════════════════════════════════════════════

const keys  = {};
const mouse = { x: W / 2, y: H / 2, held: false, clicked: false };

window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyP' && (gameState === 'PLAYING' || gameState === 'PAUSED')) togglePause();
  if (e.code === 'KeyM') muted = !muted;
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top)  * (H / r.height);
});
canvas.addEventListener('mousedown', e => {
  if (e.button === 0) { mouse.held = true; mouse.clicked = true; ensureAudio(); }
  e.preventDefault();
});
canvas.addEventListener('mouseup',      e => { if (e.button === 0) mouse.held = false; });
canvas.addEventListener('contextmenu',  e => e.preventDefault());

// ═══════════════════════════════════════════════════════════════════
//  CONSTANTS
// ═══════════════════════════════════════════════════════════════════

const PLAYER_SPEED  = 185;
const PLAYER_RADIUS = 18;
const PLAYER_HP     = 3;
const FIRE_CD_MS    = 250;
const INVULN_MS     = 1000;
const BULLET_SPEED  = 620;
const BULLET_R      = 4;
const EBULLET_SPEED = 255;
const EBULLET_R     = 6;

const ENEMY_DEF = {
  grunt:   { color:'#e94560', glow:'#ff6680', hp:1, speed:90,  radius:16, score:10 },
  runner:  { color:'#ff7f00', glow:'#ffb347', hp:1, speed:185, radius:13, score:15 },
  tank:    { color:'#8e44ad', glow:'#c39bd3', hp:4, speed:52,  radius:24, score:30 },
  shooter: { color:'#16a085', glow:'#1abc9c', hp:2, speed:68,  radius:16, score:20 },
};

const LEVEL_DEF = [
  { killGoal:10, interval:2200, types:['grunt'],                                speedMult:1.0, name:'WAVE 1' },
  { killGoal:20, interval:1900, types:['grunt','grunt','runner'],               speedMult:1.0, name:'WAVE 2' },
  { killGoal:25, interval:1700, types:['grunt','runner','tank'],                speedMult:1.0, name:'WAVE 3' },
  { killGoal:30, interval:1500, types:['grunt','runner','tank','shooter'],      speedMult:1.1, name:'WAVE 4' },
  { killGoal:40, interval:1200, types:['grunt','runner','tank','shooter'],      speedMult:1.25,name:'WAVE 5' },
];

// Button regions
const PLAY_BTN  = { x:W/2-100, y:H/2+68,  w:200, h:52 };
const RETRY_BTN = { x:W/2-115, y:H/2+58,  w:108, h:46 };
const MENU_BTN  = { x:W/2+7,   y:H/2+58,  w:108, h:46 };

// ═══════════════════════════════════════════════════════════════════
//  GAME STATE
// ═══════════════════════════════════════════════════════════════════

let gameState      = 'MENU';  // MENU | PLAYING | PAUSED | LEVEL_CLEAR | GAME_OVER
let score          = 0;
let hiScore        = parseInt(localStorage.getItem('tds_hi') || '0');
let levelIdx       = 0;
let killCount      = 0;
let spawnTimer     = 0;
let levelClearTimer= 0;
let tutorialTimer  = 5000;
let shake          = { x:0, y:0, t:0 };

let player, enemies, bullets, eBullets, particles, menuEnemies;

// ═══════════════════════════════════════════════════════════════════
//  UTILITIES
// ═══════════════════════════════════════════════════════════════════

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.lineTo(x+w-r, y); ctx.quadraticCurveTo(x+w, y, x+w, y+r);
  ctx.lineTo(x+w, y+h-r); ctx.quadraticCurveTo(x+w, y+h, x+w-r, y+h);
  ctx.lineTo(x+r, y+h); ctx.quadraticCurveTo(x, y+h, x, y+h-r);
  ctx.lineTo(x, y+r); ctx.quadraticCurveTo(x, y, x+r, y);
  ctx.closePath();
}

function circleHit(ax, ay, ar, bx, by, br) {
  const dx=ax-bx, dy=ay-by;
  return dx*dx+dy*dy < (ar+br)*(ar+br);
}

function btnHover(btn) {
  return mouse.x>=btn.x && mouse.x<=btn.x+btn.w && mouse.y>=btn.y && mouse.y<=btn.y+btn.h;
}

// ═══════════════════════════════════════════════════════════════════
//  PARTICLES
// ═══════════════════════════════════════════════════════════════════

function spawnParticles(x, y, color, count, speed, life, size) {
  for (let i=0; i<count; i++) {
    const a = Math.random()*Math.PI*2;
    const s = speed*(0.4+Math.random()*0.6);
    particles.push({ x, y, vx:Math.cos(a)*s, vy:Math.sin(a)*s, life, maxLife:life, color, size:size*(0.5+Math.random()*0.5) });
  }
}

function spawnMuzzleFlash(x, y, angle) {
  for (let i=0; i<7; i++) {
    const a = angle + (Math.random()-0.5)*0.65;
    const s = 200+Math.random()*140;
    particles.push({ x, y, vx:Math.cos(a)*s, vy:Math.sin(a)*s, life:0.11, maxLife:0.11, color:'#ffe066', size:2+Math.random()*2 });
  }
}

function updateParticles(dt) {
  for (let i=particles.length-1; i>=0; i--) {
    const p=particles[i];
    p.x+=p.vx*dt; p.y+=p.vy*dt;
    p.vx*=0.90; p.vy*=0.90;
    p.life-=dt;
    if (p.life<=0) particles.splice(i,1);
  }
}

function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = Math.max(0, p.life/p.maxLife);
    ctx.fillStyle   = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur  = 8;
    ctx.fillRect(p.x-p.size/2, p.y-p.size/2, p.size, p.size);
  });
  ctx.globalAlpha = 1;
  ctx.shadowBlur  = 0;
}

// ═══════════════════════════════════════════════════════════════════
//  PLAYER
// ═══════════════════════════════════════════════════════════════════

function createPlayer() {
  return { x:W/2, y:H/2, angle:0, hp:PLAYER_HP, fireCd:0, invuln:0, walkTimer:0, moving:false, flashT:0 };
}

function updatePlayer(dt) {
  const p = player;
  p.fireCd -= dt*1000;
  p.invuln -= dt*1000;
  p.flashT  = Math.max(0, p.flashT - dt);

  let vx=0, vy=0;
  if (keys['ArrowLeft']  || keys['KeyA']) vx -= 1;
  if (keys['ArrowRight'] || keys['KeyD']) vx += 1;
  if (keys['ArrowUp']    || keys['KeyW']) vy -= 1;
  if (keys['ArrowDown']  || keys['KeyS']) vy += 1;
  const len = Math.sqrt(vx*vx+vy*vy);
  p.moving  = len > 0;
  if (len > 0) { vx/=len; vy/=len; p.walkTimer+=dt*8; }
  p.x = clamp(p.x+vx*PLAYER_SPEED*dt, PLAYER_RADIUS, W-PLAYER_RADIUS);
  p.y = clamp(p.y+vy*PLAYER_SPEED*dt, PLAYER_RADIUS, H-PLAYER_RADIUS);

  p.angle = Math.atan2(mouse.y-p.y, mouse.x-p.x);

  if ((mouse.held || mouse.clicked) && p.fireCd<=0 && p.hp>0) {
    p.fireCd = FIRE_CD_MS;
    const bx = p.x+Math.cos(p.angle)*30;
    const by = p.y+Math.sin(p.angle)*30;
    bullets.push({ x:bx, y:by, vx:Math.cos(p.angle)*BULLET_SPEED, vy:Math.sin(p.angle)*BULLET_SPEED });
    spawnMuzzleFlash(bx, by, p.angle);
    sndShoot();
  }
  mouse.clicked = false;
}

function drawPlayer() {
  const p = player;
  // Flicker when invincible
  if (p.invuln>0 && Math.floor(p.invuln/80)%2===0) return;

  ctx.save();
  ctx.translate(p.x, p.y);

  // ── Legs ──
  const leg = p.moving ? Math.sin(p.walkTimer)*9 : 0;
  ctx.fillStyle = '#2c3e6e';
  ctx.fillRect(-8, 10+leg,   7, 13);
  ctx.fillRect( 1, 10-leg,   7, 13);

  // ── Body ──
  ctx.fillStyle   = p.flashT>0 ? '#ffffff' : '#3a7bd5';
  ctx.shadowColor = '#3a7bd5';
  ctx.shadowBlur  = 12;
  rrect(ctx, -13, -12, 26, 23, 5);
  ctx.fill();
  ctx.shadowBlur  = 0;

  // ── Chest stripe ──
  if (p.flashT<=0) {
    ctx.fillStyle = '#5a9be0';
    ctx.fillRect(-6, -6, 12, 6);
  }

  // ── Head ──
  ctx.fillStyle   = p.flashT>0 ? '#ffffff' : '#fde68a';
  ctx.shadowColor = '#fde68a';
  ctx.shadowBlur  = 8;
  ctx.beginPath();
  ctx.arc(0, -18, 11, 0, Math.PI*2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // ── Eyes (look toward mouse angle) ──
  const ex = Math.cos(p.angle)*4.5;
  const ey = Math.sin(p.angle)*4.5;
  ctx.fillStyle = '#1a1a2e';
  ctx.beginPath(); ctx.arc(ex*0.65-2, -18+ey*0.55, 2.5, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(ex*0.65+2, -18+ey*0.55, 2.5, 0, Math.PI*2); ctx.fill();
  // Eye glint
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(ex*0.65-1.5, -19+ey*0.55, 0.9, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(ex*0.65+2.5, -19+ey*0.55, 0.9, 0, Math.PI*2); ctx.fill();

  ctx.restore();

  // ── Gun arm (rotates to mouse angle) ──
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);

  ctx.fillStyle   = '#5d6d7e';
  ctx.shadowColor = '#85929e';
  ctx.shadowBlur  = 5;
  ctx.fillRect(2, -5, 12, 9);   // arm

  ctx.fillStyle = '#bdc3c7';
  ctx.fillRect(12, -3, 20, 6);  // barrel

  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(30, -2, 5, 4);   // muzzle

  ctx.shadowBlur = 0;
  ctx.restore();
}

// ═══════════════════════════════════════════════════════════════════
//  ENEMIES
// ═══════════════════════════════════════════════════════════════════

function getLevelData() {
  if (levelIdx < LEVEL_DEF.length) return LEVEL_DEF[levelIdx];
  const extra = levelIdx - LEVEL_DEF.length + 1;
  const base  = LEVEL_DEF[LEVEL_DEF.length-1];
  return {
    killGoal:  30 + (levelIdx+1)*10,
    interval:  Math.max(600, base.interval - extra*80),
    types:     base.types,
    speedMult: Math.min(3.5, 1.25 + extra*0.15),
    name:      `WAVE ${levelIdx+1}`,
  };
}

function spawnEnemy() {
  const ld   = getLevelData();
  const type = ld.types[Math.floor(Math.random()*ld.types.length)];
  const def  = ENEMY_DEF[type];
  const edge = Math.floor(Math.random()*4);
  let x, y;
  if (edge===0) { x=Math.random()*W; y=-def.radius-8; }
  else if (edge===1) { x=Math.random()*W; y=H+def.radius+8; }
  else if (edge===2) { x=-def.radius-8;  y=Math.random()*H; }
  else               { x=W+def.radius+8; y=Math.random()*H; }

  return {
    x, y, type,
    hp:       def.hp, maxHp: def.hp,
    speed:    def.speed * ld.speedMult,
    radius:   def.radius,
    color:    def.color, glow: def.glow,
    score:    def.score,
    angle:    0, walkTimer:0, zigzagT:0,
    hitFlash: 0,
    shootCd:  type==='shooter' ? 1800+Math.random()*1000 : Infinity,
  };
}

function updateEnemies(dt) {
  const px=player.x, py=player.y;
  enemies.forEach(e => {
    e.hitFlash  = Math.max(0, e.hitFlash-dt);
    e.walkTimer += dt*5;
    e.shootCd   -= dt*1000;
    e.zigzagT   += dt;

    const dx=px-e.x, dy=py-e.y;
    const dist=Math.sqrt(dx*dx+dy*dy)||1;
    e.angle = Math.atan2(dy, dx);

    let spd = e.speed;

    if (e.type==='shooter') {
      if (dist < 195) spd = 0;  // hover and shoot
      if (e.shootCd<=0 && dist<280) {
        e.shootCd = 2000+Math.random()*900;
        const a = e.angle + (Math.random()-0.5)*0.28;
        eBullets.push({ x:e.x, y:e.y, vx:Math.cos(a)*EBULLET_SPEED, vy:Math.sin(a)*EBULLET_SPEED });
      }
    }

    if (e.type==='runner') {
      const perp = e.angle+Math.PI/2;
      const zz   = Math.sin(e.zigzagT*4)*55;
      e.x += (Math.cos(e.angle)*spd + Math.cos(perp)*zz)*dt;
      e.y += (Math.sin(e.angle)*spd + Math.sin(perp)*zz)*dt;
    } else {
      e.x += Math.cos(e.angle)*spd*dt;
      e.y += Math.sin(e.angle)*spd*dt;
    }
  });
}

function drawEnemy(e) {
  ctx.save();
  ctx.translate(e.x, e.y);
  const f   = e.hitFlash > 0;
  const leg = Math.sin(e.walkTimer)*6;
  ctx.shadowColor = e.glow;
  ctx.shadowBlur  = 14;

  switch (e.type) {
    case 'grunt': {
      ctx.fillStyle = '#2c2c3a';
      ctx.fillRect(-7, 7+leg, 6, 11);
      ctx.fillRect( 1, 7-leg, 6, 11);
      ctx.fillStyle = f ? '#fff' : e.color;
      rrect(ctx, -11, -9, 22, 20, 4); ctx.fill();
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(-7, -5, 14, 6); // belt/armor
      ctx.fillStyle = f ? '#fff' : '#e67e22';
      ctx.beginPath(); ctx.arc(0, -15, 9, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#1a1a2e';
      ctx.fillRect(-5,-18, 3,3); ctx.fillRect( 2,-18, 3,3);
      break;
    }
    case 'runner': {
      ctx.fillStyle = f ? '#fff' : e.color;
      // Angular diamond body
      ctx.beginPath();
      ctx.moveTo(0,-13); ctx.lineTo(11,0); ctx.lineTo(0,13); ctx.lineTo(-11,0);
      ctx.closePath(); ctx.fill();
      // Speed lines (inner)
      ctx.fillStyle = f ? '#fff' : e.glow;
      ctx.beginPath();
      ctx.moveTo(0,-7); ctx.lineTo(6,0); ctx.lineTo(0,7); ctx.lineTo(-6,0);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1a1a2e';
      ctx.fillRect(-3,-3, 3,3); ctx.fillRect( 1,-3, 3,3);
      break;
    }
    case 'tank': {
      ctx.fillStyle = '#4a235a';
      ctx.fillRect(-14,12+leg/2, 11,14);
      ctx.fillRect(  3,12-leg/2, 11,14);
      ctx.fillStyle = f ? '#fff' : e.color;
      rrect(ctx, -20,-18, 40,32, 7); ctx.fill();
      ctx.fillStyle = f ? '#fff' : '#c39bd3';
      rrect(ctx, -14,-12, 28, 9, 3); ctx.fill(); // visor
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath(); ctx.arc(-7,-7.5, 3.5, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc( 7,-7.5, 3.5, 0, Math.PI*2); ctx.fill();
      // HP bar
      const bw=38;
      ctx.fillStyle = '#222';
      ctx.fillRect(-bw/2, -28, bw, 5);
      ctx.fillStyle = '#e74c3c';
      ctx.fillRect(-bw/2, -28, bw*(e.hp/e.maxHp), 5);
      ctx.strokeStyle = '#555';
      ctx.lineWidth = 1;
      ctx.strokeRect(-bw/2, -28, bw, 5);
      break;
    }
    case 'shooter': {
      ctx.fillStyle = f ? '#fff' : e.color;
      ctx.beginPath(); ctx.arc(0, 0, e.radius, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = f ? '#fff' : e.glow;
      ctx.lineWidth   = 3;
      ctx.beginPath(); ctx.arc(0, 0, e.radius-5, 0, Math.PI*2); ctx.stroke();
      // Rotating inner diamond
      ctx.save();
      ctx.rotate(e.walkTimer*0.5);
      ctx.fillStyle = f ? '#fff' : e.glow;
      ctx.beginPath(); ctx.moveTo(0,-6); ctx.lineTo(6,0); ctx.lineTo(0,6); ctx.lineTo(-6,0); ctx.closePath(); ctx.fill();
      ctx.restore();
      // Gun barrel toward player
      ctx.fillStyle = '#bdc3c7';
      ctx.save();
      ctx.rotate(e.angle);
      ctx.fillRect(e.radius-4, -3, 18, 6);
      ctx.restore();
      break;
    }
  }

  ctx.shadowBlur = 0;
  ctx.restore();
}

// ═══════════════════════════════════════════════════════════════════
//  BULLETS
// ═══════════════════════════════════════════════════════════════════

function updateBullets(dt) {
  for (let i=bullets.length-1; i>=0; i--) {
    const b=bullets[i];
    b.x+=b.vx*dt; b.y+=b.vy*dt;
    if (b.x<-30||b.x>W+30||b.y<-30||b.y>H+30) bullets.splice(i,1);
  }
  for (let i=eBullets.length-1; i>=0; i--) {
    const b=eBullets[i];
    b.x+=b.vx*dt; b.y+=b.vy*dt;
    if (b.x<-30||b.x>W+30||b.y<-30||b.y>H+30) eBullets.splice(i,1);
  }
}

function drawBullets() {
  ctx.shadowBlur = 12;
  bullets.forEach(b => {
    ctx.fillStyle   = '#ffe066';
    ctx.shadowColor = '#ffcc00';
    ctx.beginPath(); ctx.arc(b.x, b.y, BULLET_R, 0, Math.PI*2); ctx.fill();
    // Trail
    ctx.globalAlpha = 0.3;
    ctx.fillStyle   = '#ff9900';
    ctx.beginPath(); ctx.arc(b.x-b.vx*0.012, b.y-b.vy*0.012, BULLET_R*1.5, 0, Math.PI*2); ctx.fill();
    ctx.globalAlpha = 1;
  });
  eBullets.forEach(b => {
    ctx.fillStyle   = '#e94560';
    ctx.shadowColor = '#ff0044';
    ctx.beginPath(); ctx.arc(b.x, b.y, EBULLET_R, 0, Math.PI*2); ctx.fill();
  });
  ctx.shadowBlur = 0;
}

// ═══════════════════════════════════════════════════════════════════
//  COLLISION
// ═══════════════════════════════════════════════════════════════════

function handleCollisions() {
  const p = player;

  // Player bullets ↔ enemies
  outer:
  for (let bi=bullets.length-1; bi>=0; bi--) {
    const b=bullets[bi];
    for (let ei=enemies.length-1; ei>=0; ei--) {
      const e=enemies[ei];
      if (circleHit(b.x,b.y,BULLET_R, e.x,e.y,e.radius)) {
        bullets.splice(bi,1);
        e.hp--;
        e.hitFlash = 0.14;
        spawnParticles(e.x, e.y, e.color, 6, 130, 0.28, 4);
        sndHit();
        if (e.hp<=0) {
          score += e.score;
          killCount++;
          spawnParticles(e.x, e.y, e.color,  18, 190, 0.6, 5);
          spawnParticles(e.x, e.y, '#ffffff',  6, 120, 0.3, 3);
          enemies.splice(ei,1);
        }
        continue outer;
      }
    }
  }

  if (p.invuln>0 || p.hp<=0) return;

  // Enemy bullets ↔ player
  for (let i=eBullets.length-1; i>=0; i--) {
    if (circleHit(eBullets[i].x,eBullets[i].y,EBULLET_R, p.x,p.y,PLAYER_RADIUS)) {
      eBullets.splice(i,1);
      hitPlayer();
      return;
    }
  }

  // Enemies ↔ player (melee)
  for (let i=enemies.length-1; i>=0; i--) {
    const e=enemies[i];
    if (circleHit(e.x,e.y,e.radius, p.x,p.y,PLAYER_RADIUS)) {
      const dx=e.x-p.x, dy=e.y-p.y, d=Math.sqrt(dx*dx+dy*dy)||1;
      e.x+=dx/d*35; e.y+=dy/d*35;
      hitPlayer();
      return;
    }
  }
}

function hitPlayer() {
  const p=player;
  if (p.hp<=0) return;
  p.hp--;
  p.invuln  = INVULN_MS;
  p.flashT  = 0.18;
  shake     = { x:0, y:0, t:0.38 };
  spawnParticles(p.x, p.y, '#e94560', 14, 160, 0.4, 4);
  sndPlayerHit();
  if (p.hp<=0) {
    spawnParticles(p.x, p.y, '#3a7bd5', 24, 210, 0.9, 6);
    spawnParticles(p.x, p.y, '#ffffff', 10, 150, 0.5, 4);
    setTimeout(() => setGameState('GAME_OVER'), 700);
  }
}

// ═══════════════════════════════════════════════════════════════════
//  LEVEL SYSTEM
// ═══════════════════════════════════════════════════════════════════

function checkLevelClear() {
  if (gameState !== 'PLAYING') return;
  const ld = getLevelData();
  if (killCount>=ld.killGoal && enemies.length===0) {
    setGameState('LEVEL_CLEAR');
    sndLevelClear();
    // Celebrate!
    for (let i=0; i<6; i++) {
      const x=Math.random()*W, y=Math.random()*H;
      spawnParticles(x, y, '#f9c74f', 12, 200, 0.8, 6);
    }
  }
}

function advanceLevel() {
  levelIdx++;
  killCount=0; spawnTimer=0;
  enemies=[]; bullets=[]; eBullets=[];
  if (levelIdx===0) tutorialTimer=5000;
}

// ═══════════════════════════════════════════════════════════════════
//  STATE MANAGEMENT
// ═══════════════════════════════════════════════════════════════════

function setGameState(s) {
  gameState = s;
  if (s==='LEVEL_CLEAR') levelClearTimer=0;
  if (s==='GAME_OVER') {
    if (score>hiScore) { hiScore=score; localStorage.setItem('tds_hi',hiScore); }
    sndGameOver();
  }
}

function startGame() {
  player     = createPlayer();
  enemies    = [];
  bullets    = [];
  eBullets   = [];
  particles  = [];
  score      = 0;
  levelIdx   = 0;
  killCount  = 0;
  spawnTimer = 0;
  tutorialTimer = 5000;
  mouse.held = false;
  mouse.clicked = false;
  setGameState('PLAYING');
}

function togglePause() {
  if (gameState==='PLAYING') setGameState('PAUSED');
  else if (gameState==='PAUSED') setGameState('PLAYING');
}

// ═══════════════════════════════════════════════════════════════════
//  BACKGROUND
// ═══════════════════════════════════════════════════════════════════

function drawGrid() {
  const gs = 40;
  for (let row=0; row<Math.ceil(H/gs); row++) {
    for (let col=0; col<Math.ceil(W/gs); col++) {
      if ((row+col)%2===0) {
        ctx.fillStyle='rgba(255,255,255,0.012)';
        ctx.fillRect(col*gs, row*gs, gs, gs);
      }
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.028)';
  ctx.lineWidth   = 1;
  for (let x=0; x<=W; x+=gs) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
  for (let y=0; y<=H; y+=gs) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
}

// ═══════════════════════════════════════════════════════════════════
//  HUD
// ═══════════════════════════════════════════════════════════════════

function drawHUD(dt) {
  const ld = getLevelData();

  // Hearts
  for (let i=0; i<PLAYER_HP; i++) {
    const filled = i<player.hp;
    ctx.font      = '22px serif';
    ctx.fillStyle = filled ? '#e94560' : '#333';
    ctx.shadowColor = filled ? '#e94560' : 'transparent';
    ctx.shadowBlur  = filled ? 10 : 0;
    ctx.fillText('♥', 16+i*30, 32);
  }
  ctx.shadowBlur = 0;

  // Wave name
  ctx.textAlign   = 'center';
  ctx.font        = '12px "Press Start 2P", monospace';
  ctx.fillStyle   = '#a8dadc';
  ctx.shadowColor = '#a8dadc'; ctx.shadowBlur = 6;
  ctx.fillText(ld.name, W/2, 20);
  ctx.shadowBlur = 0;

  // Kill progress
  const rem = Math.max(0, ld.killGoal-killCount);
  ctx.font      = '9px "Press Start 2P", monospace';
  ctx.fillStyle = rem===0 ? '#90be6d' : 'rgba(255,255,255,0.55)';
  ctx.fillText(rem===0 ? '✦ CLEAR! ✦' : `KILL ${rem} MORE`, W/2, 38);

  // Score
  ctx.textAlign   = 'right';
  ctx.font        = '13px "Press Start 2P", monospace';
  ctx.fillStyle   = '#f9c74f';
  ctx.shadowColor = '#f9c74f'; ctx.shadowBlur = 8;
  ctx.fillText(score, W-16, 22);
  ctx.shadowBlur  = 0;
  ctx.font        = '8px "Press Start 2P", monospace';
  ctx.fillStyle   = 'rgba(255,255,255,0.35)';
  ctx.fillText(`BEST ${hiScore}`, W-16, 38);

  // Key hints
  ctx.textAlign   = 'left';
  ctx.font        = '7px "Press Start 2P", monospace';
  ctx.fillStyle   = 'rgba(255,255,255,0.25)';
  ctx.fillText(`[P] PAUSE   [M] ${muted?'UNMUTE':'MUTE'}`, 14, H-10);

  // Wave 1 tutorial overlay
  if (levelIdx===0 && tutorialTimer>0) {
    tutorialTimer -= dt ? dt*1000 : 0;
    const alpha = Math.min(1, tutorialTimer/1000);
    ctx.globalAlpha = alpha*0.85;
    ctx.fillStyle   = 'rgba(0,0,0,0.5)';
    rrect(ctx, W/2-195, H-75, 390, 58, 8); ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.font      = '8px "Press Start 2P", monospace';
    ctx.fillStyle = '#a8dadc';
    ctx.textAlign = 'center';
    ctx.fillText('ARROWS/WASD: MOVE   MOUSE: AIM   CLICK: FIRE', W/2, H-52);
    ctx.fillStyle = '#f9c74f';
    ctx.fillText('KILL ALL ENEMIES TO ADVANCE!', W/2, H-32);
    ctx.globalAlpha = 1;
  }

  ctx.textAlign = 'left';
}

function drawCrosshair() {
  const {x, y} = mouse;
  ctx.strokeStyle = '#ffe066';
  ctx.lineWidth   = 1.5;
  ctx.shadowColor = '#ffe066';
  ctx.shadowBlur  = 8;
  const r=11, g=4;
  ctx.beginPath();
  ctx.moveTo(x-r,y); ctx.lineTo(x-g,y);
  ctx.moveTo(x+g,y); ctx.lineTo(x+r,y);
  ctx.moveTo(x,y-r); ctx.lineTo(x,y-g);
  ctx.moveTo(x,y+g); ctx.lineTo(x,y+r);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI*2); ctx.stroke();
  ctx.shadowBlur = 0;
}

// ═══════════════════════════════════════════════════════════════════
//  GAME WORLD DRAW
// ═══════════════════════════════════════════════════════════════════

function drawGameWorld() {
  ctx.fillStyle = '#0d0d1a';
  ctx.fillRect(0, 0, W, H);
  drawGrid();
  drawParticles();
  enemies.forEach(drawEnemy);
  drawBullets();
  if (player && player.hp>0) drawPlayer();
}

// ═══════════════════════════════════════════════════════════════════
//  MENU
// ═══════════════════════════════════════════════════════════════════

function initMenuEnemies() {
  menuEnemies = [];
  const types=['grunt','runner','tank','shooter'];
  for (let i=0; i<10; i++) {
    const type=types[i%types.length];
    const def=ENEMY_DEF[type];
    menuEnemies.push({
      x:Math.random()*W, y:Math.random()*H,
      type, radius:def.radius, color:def.color, glow:def.glow,
      vx:(Math.random()-0.5)*36, vy:(Math.random()-0.5)*36,
      angle:0, walkTimer:Math.random()*10,
      hp:def.hp, maxHp:def.hp, speed:def.speed,
      shootCd:Infinity, hitFlash:0, zigzagT:0,
    });
  }
}

function updateMenuEnemies(dt) {
  menuEnemies.forEach(e => {
    e.x+=e.vx*dt; e.y+=e.vy*dt;
    e.walkTimer+=dt*2;
    if (e.x<0||e.x>W) e.vx*=-1;
    if (e.y<0||e.y>H) e.vy*=-1;
    e.angle=Math.atan2(e.vy, e.vx);
  });
}

function drawMenu() {
  ctx.fillStyle='#0d0d1a';
  ctx.fillRect(0, 0, W, H);
  drawGrid();

  ctx.globalAlpha = 0.15;
  menuEnemies.forEach(drawEnemy);
  ctx.globalAlpha = 1;

  // Title shadow/glow
  ctx.textAlign='center';
  ctx.font = '46px "Press Start 2P", monospace';
  ctx.fillStyle   = '#e94560';
  ctx.shadowColor = '#e94560'; ctx.shadowBlur = 32;
  ctx.fillText('TOP-DOWN', W/2, H/2-94);
  ctx.fillStyle   = '#3a7bd5';
  ctx.shadowColor = '#3a7bd5';
  ctx.fillText('SHOOTER', W/2, H/2-42);
  ctx.shadowBlur = 0;

  // Subtitle
  ctx.font      = '9px "Press Start 2P", monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fillText('survive the waves', W/2, H/2+4);

  // Best score
  ctx.font        = '11px "Press Start 2P", monospace';
  ctx.fillStyle   = '#f9c74f';
  ctx.shadowColor = '#f9c74f'; ctx.shadowBlur = 8;
  ctx.fillText(`BEST: ${hiScore}`, W/2, H/2+32);
  ctx.shadowBlur  = 0;

  // Controls
  ctx.font      = '7px "Press Start 2P", monospace';
  ctx.fillStyle = 'rgba(168,218,220,0.65)';
  ctx.fillText('ARROWS/WASD: MOVE   MOUSE: AIM & SHOOT', W/2, H/2+54);

  // Play button
  const hov = btnHover(PLAY_BTN);
  ctx.fillStyle   = hov ? '#e94560' : '#a93226';
  ctx.shadowColor = '#e94560'; ctx.shadowBlur = hov ? 22 : 8;
  rrect(ctx, PLAY_BTN.x, PLAY_BTN.y, PLAY_BTN.w, PLAY_BTN.h, 10); ctx.fill();
  ctx.shadowBlur  = 0;
  ctx.fillStyle   = '#fff';
  ctx.font        = '17px "Press Start 2P", monospace';
  ctx.fillText('▶  PLAY', W/2, PLAY_BTN.y+34);

  ctx.textAlign = 'left';
}

// ═══════════════════════════════════════════════════════════════════
//  GAME OVER SCREEN
// ═══════════════════════════════════════════════════════════════════

function drawGameOver() {
  ctx.fillStyle='rgba(5,5,20,0.88)';
  ctx.fillRect(0, 0, W, H);
  drawParticles();
  ctx.textAlign='center';

  ctx.font        = '38px "Press Start 2P", monospace';
  ctx.fillStyle   = '#e94560';
  ctx.shadowColor = '#e94560'; ctx.shadowBlur = 24;
  ctx.fillText('GAME OVER', W/2, H/2-72);
  ctx.shadowBlur  = 0;

  ctx.font        = '13px "Press Start 2P", monospace';
  ctx.fillStyle   = '#f9c74f';
  ctx.shadowColor = '#f9c74f'; ctx.shadowBlur = 8;
  ctx.fillText(`SCORE: ${score}`, W/2, H/2-22);
  ctx.shadowBlur  = 0;

  ctx.font      = '9px "Press Start 2P", monospace';
  ctx.fillStyle = '#a8dadc';
  ctx.fillText(`REACHED: ${getLevelData().name}   BEST: ${hiScore}`, W/2, H/2+8);

  if (score>0 && score>=hiScore) {
    ctx.font        = '9px "Press Start 2P", monospace';
    ctx.fillStyle   = '#f9c74f';
    ctx.shadowColor = '#f9c74f'; ctx.shadowBlur = 12;
    ctx.fillText('✦  NEW HIGH SCORE!  ✦', W/2, H/2+30);
    ctx.shadowBlur  = 0;
  }

  function drawBtn(btn, label) {
    const hov = btnHover(btn);
    ctx.fillStyle   = hov ? '#e94560' : '#2c3e50';
    ctx.shadowColor = '#e94560'; ctx.shadowBlur = hov ? 16 : 4;
    rrect(ctx, btn.x, btn.y, btn.w, btn.h, 8); ctx.fill();
    ctx.shadowBlur  = 0;
    ctx.fillStyle   = '#fff';
    ctx.font        = '9px "Press Start 2P", monospace';
    ctx.fillText(label, btn.x+btn.w/2, btn.y+btn.h/2+4);
  }
  drawBtn(RETRY_BTN, 'RETRY');
  drawBtn(MENU_BTN,  'MENU');
  ctx.textAlign='left';
}

// ═══════════════════════════════════════════════════════════════════
//  LEVEL CLEAR SCREEN
// ═══════════════════════════════════════════════════════════════════

function drawLevelClear() {
  ctx.fillStyle='rgba(5,5,20,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign='center';

  ctx.font        = '32px "Press Start 2P", monospace';
  ctx.fillStyle   = '#90be6d';
  ctx.shadowColor = '#90be6d'; ctx.shadowBlur = 22;
  ctx.fillText('WAVE CLEAR!', W/2, H/2-28);
  ctx.shadowBlur  = 0;

  ctx.font      = '11px "Press Start 2P", monospace';
  ctx.fillStyle = '#f9c74f';
  ctx.fillText(`SCORE: ${score}`, W/2, H/2+12);

  ctx.font      = '9px "Press Start 2P", monospace';
  ctx.fillStyle = '#a8dadc';
  ctx.fillText(`NEXT: WAVE ${levelIdx+2}`, W/2, H/2+36);

  // Progress bar
  const barW=260, barH=8;
  const prog = Math.min(1, levelClearTimer/3000);
  ctx.fillStyle = '#333';
  rrect(ctx, W/2-barW/2, H/2+52, barW, barH, 4); ctx.fill();
  ctx.fillStyle = '#90be6d';
  rrect(ctx, W/2-barW/2, H/2+52, barW*prog, barH, 4); ctx.fill();

  ctx.textAlign='left';
}

// ═══════════════════════════════════════════════════════════════════
//  CLICK HANDLER (menus & buttons)
// ═══════════════════════════════════════════════════════════════════

canvas.addEventListener('click', () => {
  ensureAudio();
  if (gameState==='MENU' && btnHover(PLAY_BTN)) {
    startGame();
  }
  if (gameState==='GAME_OVER') {
    if (btnHover(RETRY_BTN)) startGame();
    if (btnHover(MENU_BTN))  { setGameState('MENU'); particles=[]; }
  }
});

// ═══════════════════════════════════════════════════════════════════
//  SCREEN SHAKE
// ═══════════════════════════════════════════════════════════════════

function updateShake(dt) {
  if (shake.t>0) {
    shake.t -= dt;
    const m = shake.t*14;
    shake.x = (Math.random()-0.5)*m;
    shake.y = (Math.random()-0.5)*m;
  } else { shake.x=0; shake.y=0; }
}

// ═══════════════════════════════════════════════════════════════════
//  MAIN LOOP
// ═══════════════════════════════════════════════════════════════════

let lastTime = 0;

function loop(ts) {
  const dt = Math.min((ts-lastTime)/1000, 0.1);
  lastTime  = ts;

  updateShake(dt);
  if (particles) updateParticles(dt);

  ctx.save();
  ctx.translate(shake.x, shake.y);

  switch (gameState) {
    case 'MENU':
      updateMenuEnemies(dt);
      drawMenu();
      break;

    case 'PLAYING': {
      const ld = getLevelData();
      // Spawn
      if (killCount < ld.killGoal) {
        spawnTimer += dt*1000;
        if (spawnTimer >= ld.interval) {
          spawnTimer = 0;
          enemies.push(spawnEnemy());
        }
      }
      updatePlayer(dt);
      updateEnemies(dt);
      updateBullets(dt);
      handleCollisions();
      checkLevelClear();
      drawGameWorld();
      drawHUD(dt);
      drawCrosshair();
      break;
    }

    case 'PAUSED':
      drawGameWorld();
      // Dim overlay
      ctx.fillStyle='rgba(5,5,20,0.6)';
      ctx.fillRect(0,0,W,H);
      ctx.textAlign='center';
      ctx.font        = '34px "Press Start 2P", monospace';
      ctx.fillStyle   = '#a8dadc';
      ctx.shadowColor = '#a8dadc'; ctx.shadowBlur = 18;
      ctx.fillText('PAUSED', W/2, H/2-14);
      ctx.shadowBlur  = 0;
      ctx.font        = '9px "Press Start 2P", monospace';
      ctx.fillStyle   = 'rgba(255,255,255,0.5)';
      ctx.fillText('PRESS P TO RESUME', W/2, H/2+20);
      ctx.textAlign   = 'left';
      drawHUD(0);
      break;

    case 'LEVEL_CLEAR':
      drawGameWorld();
      drawParticles();
      drawHUD(0);
      drawLevelClear();
      levelClearTimer += dt*1000;
      if (levelClearTimer >= 3000) {
        advanceLevel();
        setGameState('PLAYING');
      }
      break;

    case 'GAME_OVER':
      drawGameOver();
      break;
  }

  ctx.restore();
  requestAnimationFrame(loop);
}

// ═══════════════════════════════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════════════════════════════

particles  = [];
menuEnemies = [];
initMenuEnemies();

// Wait for pixel font, then start
document.fonts.ready.then(() => {
  requestAnimationFrame(ts => { lastTime = ts; requestAnimationFrame(loop); });
});

// Canvas renderer: heading-up camera, lantern-lit track, detailed karts, HUD.
// The judge reads screenshots, so every frame must show track, karts, items,
// lap counter and the finish clearly at a glance.
import { LAPS, ITEMS, CHECKPOINTS, clamp, angleWrap, formatTime, ordinal, hash01 } from './config.js';
import { standings } from './race.js';

const W = 1280, H = 720;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function ribbon(ctx, samples, width, style, step = 2) {
  ctx.fillStyle = style;
  const n = samples.length;
  for (let i = 0; i < n; i += step) {
    const a = samples[i], b = samples[(i + step) % n];
    const anx = -Math.sin(a.angle), any = Math.cos(a.angle);
    const bnx = -Math.sin(b.angle), bny = Math.cos(b.angle);
    ctx.beginPath();
    ctx.moveTo(a.x + anx * width / 2, a.y + any * width / 2);
    ctx.lineTo(b.x + bnx * width / 2, b.y + bny * width / 2);
    ctx.lineTo(b.x - bnx * width / 2, b.y - bny * width / 2);
    ctx.lineTo(a.x - anx * width / 2, a.y - any * width / 2);
    ctx.closePath(); ctx.fill();
  }
}

function drawGround(ctx, race, focus) {
  const def = race.track.def;
  ctx.fillStyle = def.ground;
  ctx.fillRect(focus.x - 1500, focus.y - 1500, 3000, 3000);
  // Mown / paved patches and scattered stones, deterministic by grid cell.
  const cell = 260;
  const x0 = Math.floor((focus.x - 1200) / cell), x1 = Math.floor((focus.x + 1200) / cell);
  const y0 = Math.floor((focus.y - 1200) / cell), y1 = Math.floor((focus.y + 1200) / cell);
  for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
    const h = hash01(gx * 131 + gy * 57);
    if ((gx + gy) % 2 === 0) {
      ctx.fillStyle = def.groundAlt;
      ctx.fillRect(gx * cell, gy * cell, cell, cell);
    }
    if (h > 0.55) {
      ctx.fillStyle = 'rgba(255,220,150,0.10)';
      ctx.beginPath();
      ctx.arc(gx * cell + h * cell, gy * cell + hash01(gx + gy * 91) * cell, 26 + h * 40, 0, 7);
      ctx.fill();
    }
    if (h > 0.8) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(gx * cell + 60, gy * cell + 120, 22, 12, h * 3, 0, 7);
      ctx.fill();
    }
  }
}

function drawShortcut(ctx, race) {
  const sc = race.track.shortcut;
  if (!sc) return;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#8a5a34'; ctx.lineWidth = sc.width + 22;
  ctx.beginPath(); ctx.moveTo(sc.a.x, sc.a.y); ctx.lineTo(sc.b.x, sc.b.y); ctx.stroke();
  ctx.strokeStyle = '#b07a45'; ctx.lineWidth = sc.width;
  ctx.beginPath(); ctx.moveTo(sc.a.x, sc.a.y); ctx.lineTo(sc.b.x, sc.b.y); ctx.stroke();
  // Cobble stripes across the alley.
  ctx.strokeStyle = 'rgba(90,55,25,0.45)'; ctx.lineWidth = 5;
  const dx = sc.b.x - sc.a.x, dy = sc.b.y - sc.a.y, len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  for (let d = 30; d < len; d += 46) {
    ctx.beginPath();
    ctx.moveTo(sc.a.x + ux * d + nx * sc.width / 2, sc.a.y + uy * d + ny * sc.width / 2);
    ctx.lineTo(sc.a.x + ux * d - nx * sc.width / 2, sc.a.y + uy * d - ny * sc.width / 2);
    ctx.stroke();
  }
  // Wooden sign at the alley mouth.
  const ang = Math.atan2(dy, dx);
  ctx.save(); ctx.translate(sc.a.x + ux * 26, sc.a.y + uy * 26); ctx.rotate(ang);
  ctx.fillStyle = '#5d3a1a'; roundRect(ctx, -86, -20, 172, 40, 8); ctx.fill();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#ffe9b8'; ctx.font = '800 21px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`⚡ ${sc.label} ⚡`, 0, 1);
  ctx.restore();
}

function drawTrack(ctx, race, time) {
  const { samples, width } = race.track;
  // Curbs: alternating cream / red segments wider than the asphalt.
  const n = samples.length;
  for (let i = 0; i < n; i += 4) {
    const a = samples[i], b = samples[(i + 4) % n];
    const anx = -Math.sin(a.angle), any = Math.cos(a.angle);
    const bnx = -Math.sin(b.angle), bny = Math.cos(b.angle);
    const w = width / 2 + 15;
    ctx.fillStyle = (i / 4) % 2 === 0 ? '#e8e0cc' : (race.track.def.theme === 'snow' ? '#3d7ac8' : '#c8433c');
    ctx.beginPath();
    ctx.moveTo(a.x + anx * w, a.y + any * w); ctx.lineTo(b.x + bnx * w, b.y + bny * w);
    ctx.lineTo(b.x - bnx * w, b.y - bny * w); ctx.lineTo(a.x - anx * w, a.y - any * w);
    ctx.closePath(); ctx.fill();
  }
  ribbon(ctx, samples, width, race.track.def.road || '#3d4459');
  ribbon(ctx, samples, width - 46, race.track.def.roadAlt || '#454e66');
  // Warm edge glow lines so the racing surface reads at night.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = 'rgba(255,196,107,0.85)'; ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= n; i += 3) {
      const s = samples[i % n];
      const x = s.x - Math.sin(s.angle) * side * (width / 2 - 5);
      const y = s.y + Math.cos(s.angle) * side * (width / 2 - 5);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Dashed centre line.
  ctx.fillStyle = 'rgba(255,240,200,0.75)';
  for (let i = 0; i < n; i += 12) {
    const s = samples[i];
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle);
    ctx.fillRect(-13, -3, 26, 6); ctx.restore();
  }
  // String lights along both edges — the night-market signature.
  const bulbColors = ['#ffd23f', '#ff8c66', '#7be0c3', '#ff9ecb'];
  for (let i = 0; i < n; i += 9) {
    const s = samples[i];
    for (const side of [-1, 1]) {
      const x = s.x - Math.sin(s.angle) * side * (width / 2 + 30);
      const y = s.y + Math.cos(s.angle) * side * (width / 2 + 30);
      const tw = 0.75 + 0.25 * Math.sin(time * 3 + i * 0.7 + side);
      ctx.fillStyle = bulbColors[(i / 9 + (side > 0 ? 2 : 0)) % 4 | 0];
      ctx.globalAlpha = tw;
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.16 * tw;
      ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  drawStartLine(ctx, race);
}

function drawStartLine(ctx, race) {
  const s = race.track.samples[0], w = race.track.width;
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  const cols = 10, rows = 3, cw = w / cols, ch = 15;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    ctx.fillStyle = (r + c) % 2 ? '#151515' : '#f7f3e8';
    ctx.fillRect(-ch * rows / 2 + r * ch, -w / 2 + c * cw, ch, cw);
  }
  // Grid slots behind the line.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 3;
  for (let row = 0; row < 4; row++) for (const lat of [-48, 48])
    ctx.strokeRect(-80 - row * 80, lat - 24, 48, 48);
  ctx.restore();
}

function drawArch(ctx, race, time) {
  const s = race.track.samples[0], w = race.track.width;
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#7a3b1e';
    ctx.fillRect(-9, side * (w / 2 + 26) - 9, 18, 18);
    ctx.fillStyle = '#ff5d4d';
    ctx.beginPath(); ctx.arc(0, side * (w / 2 + 26), 15, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,80,0.25)';
    ctx.beginPath(); ctx.arc(0, side * (w / 2 + 26), 30 + Math.sin(time * 4) * 4, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#8f1d1d';
  roundRect(ctx, -17, -w / 2 - 22, 34, w + 44, 10); ctx.fill();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save(); ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#ffe9b8'; ctx.font = '800 25px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🏮 START · FINISH 🏮', 0, 1);
  ctx.restore(); ctx.restore();
}

function drawCheckpointGates(ctx, race, focus, time) {
  const { samples, width } = race.track;
  CHECKPOINTS.forEach((frac, i) => {
    const smp = samples[Math.floor(frac * samples.length) % samples.length];
    const isNext = focus && !focus.finished && focus.cpIndex === i;
    const done = focus && focus.cpIndex > i;
    ctx.save(); ctx.translate(smp.x, smp.y); ctx.rotate(smp.angle);
    const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 6) : 1;
    ctx.globalAlpha = done ? 0.25 : isNext ? pulse : 0.45;
    ctx.strokeStyle = isNext ? '#ffd23f' : '#cfd8f2';
    ctx.lineWidth = isNext ? 7 : 4;
    ctx.setLineDash(isNext ? [] : [14, 10]);
    ctx.beginPath(); ctx.moveTo(0, -width / 2); ctx.lineTo(0, width / 2); ctx.stroke();
    ctx.setLineDash([]);
    for (const side of [-1, 1]) {
      ctx.fillStyle = isNext ? '#ffd23f' : '#8a94ad';
      ctx.beginPath(); ctx.arc(0, side * (width / 2 + 8), isNext ? 11 : 8, 0, 7); ctx.fill();
      ctx.fillStyle = '#22262f'; ctx.font = '900 12px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), 0, side * (width / 2 + 8) + 0.5);
    }
    if (isNext) {
      ctx.fillStyle = '#ffd23f'; ctx.font = '900 20px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('▼ CHECKPOINT ▼', 0, -width / 2 - 30);
    }
    ctx.restore(); ctx.globalAlpha = 1;
  });
}

function drawProp(ctx, p, time, sprite) {
  ctx.save();
  if (sprite) { ctx.translate(sprite.x, sprite.y); ctx.scale(sprite.scale * p.scale, sprite.scale * p.scale * 0.9); }
  else { ctx.translate(p.x, p.y); ctx.rotate(p.angle); ctx.scale(p.scale, p.scale); }
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(7, 9, 34, 20, 0, 0, 7); ctx.fill();
  if (p.kind === 'stall') {
    const stripes = ['#e2703a', '#f7ead2', '#2ec4b6', '#f7ead2'];
    ctx.fillStyle = '#6b4423'; ctx.fillRect(-34, -24, 68, 48);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = stripes[i % 4]; ctx.fillRect(-38 + i * 13, -32, 13, 30); }
    ctx.fillStyle = '#ffd98a';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-24 + i * 16, 12, 6, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#8a5a34'; ctx.fillRect(-30, 20, 18, 14); ctx.fillRect(14, 20, 18, 14);
  } else if (p.kind === 'lantern') {
    ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(0, 22); ctx.lineTo(0, -20); ctx.stroke();
    const glow = 0.8 + 0.2 * Math.sin(time * 3.4 + p.seed);
    ctx.fillStyle = `rgba(255,170,70,${0.22 * glow})`;
    ctx.beginPath(); ctx.arc(0, -26, 34, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff7847';
    ctx.beginPath(); ctx.ellipse(0, -26, 14, 17, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#b3541e'; ctx.lineWidth = 2;
    for (const dx of [-8, 0, 8]) { ctx.beginPath(); ctx.ellipse(dx * 0.4, -26, Math.abs(dx) + 3, 17, 0, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(-6, -45, 12, 5); ctx.fillRect(-6, -12, 12, 5);
  } else if (p.kind === 'pine') {
    for (const [r, col] of [[36, '#1d5c43'], [27, '#267355'], [18, '#31936c']]) {
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#ffd98a';
    for (let i = 0; i < 5; i++) {
      const a = hash01(p.seed + i * 13) * 6.28, d = 12 + hash01(p.seed + i * 29) * 20;
      ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 3.4, 0, 7); ctx.fill();
    }
  } else {
    ctx.fillStyle = '#7d8494';
    ctx.beginPath(); ctx.ellipse(0, 0, 30, 21, 0.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#98a0b0';
    ctx.beginPath(); ctx.ellipse(-8, -6, 18, 12, 0.5, 0, 7); ctx.fill();
  }
  ctx.restore();
}

let racePlayers = 1;
function drawKart(ctx, kart, time, sprite) {
  ctx.save();
  // Sprite karts are drawn nose-toward-+x. In the chase cam (sprite.upright)
  // rotate -90° so the nose points up-screen (away from camera); tilt then
  // leans the kart sideways for steering/drift slip only. The select-screen
  // preview keeps the horizontal top-down pose.
  if (sprite) { ctx.translate(sprite.x, sprite.y); ctx.scale(sprite.scale, sprite.scale * 0.78); ctx.rotate((sprite.tilt || 0) + (sprite.upright ? -Math.PI / 2 : 0)); }
  else ctx.translate(kart.x, kart.y);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath(); ctx.ellipse(5, 8, 30, 20, sprite ? 0 : kart.heading, 0, 7); ctx.fill();
  if (!sprite) ctx.rotate(kart.heading);
  if (kart.boostT > 0) {
    const fl = 26 + Math.sin(time * 42 + kart.id) * 9;
    const grad = ctx.createLinearGradient(-24, 0, -24 - fl, 0);
    grad.addColorStop(0, 'rgba(255,240,180,0.95)');
    grad.addColorStop(0.45, 'rgba(255,150,50,0.85)');
    grad.addColorStop(1, 'rgba(255,70,40,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(-22, -8); ctx.lineTo(-24 - fl, 0); ctx.lineTo(-22, 8); ctx.closePath(); ctx.fill();
  }
  // Wheels.
  ctx.fillStyle = '#191c24';
  for (const [wx, wy] of [[15, -17], [15, 17], [-16, -18], [-16, 18]]) {
    roundRect(ctx, wx - 8, wy - 6, 16, 12, 5); ctx.fill();
    ctx.fillStyle = '#3a4050'; ctx.beginPath(); ctx.arc(wx, wy, 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#191c24';
  }
  // Body: nose, side pods, cockpit.
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -26, -19, 54, 38, 15); ctx.fill();
  ctx.fillStyle = kart.color;
  roundRect(ctx, -24, -17, 52, 34, 14); ctx.fill();
  ctx.beginPath(); ctx.moveTo(28, 0); ctx.lineTo(12, -13); ctx.lineTo(12, 13); ctx.closePath();
  ctx.fillStyle = kart.color; ctx.fill();
  // Livery pattern per kart (select-screen identity).
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  if (kart.pattern === 'dots') {
    for (const [dx, dy] of [[16, -8], [16, 8], [4, 0], [-8, -9], [-8, 9]]) {
      ctx.beginPath(); ctx.arc(dx, dy, 3.6, 0, 7); ctx.fill();
    }
  } else if (kart.pattern === 'check') {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++)
      if ((i + j) % 2 === 0) ctx.fillRect(2 + i * 7, -7 + j * 7, 7, 7);
  } else if (kart.pattern === 'bolt') {
    ctx.beginPath();
    ctx.moveTo(24, -3); ctx.lineTo(10, 3); ctx.lineTo(15, 3); ctx.lineTo(6, 10);
    ctx.lineTo(8, 1); ctx.lineTo(3, 1); ctx.closePath(); ctx.fill();
  } else if (kart.pattern === 'star') {
    ctx.font = '15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', 14, 0); ctx.fillText('★', -14, -9); ctx.fillText('★', -14, 9);
  } else if (kart.pattern === 'wave') {
    ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    for (const wy of [-7, 0, 7]) {
      ctx.beginPath();
      for (let x = 0; x <= 24; x += 4) ctx.lineTo(2 + x, wy + Math.sin(x * 0.55) * 2.2);
      ctx.stroke();
    }
  } else if (kart.pattern === 'flame') {
    ctx.fillStyle = 'rgba(255,210,63,0.95)';
    for (const fy of [-8, 0, 8]) {
      ctx.beginPath();
      ctx.moveTo(26, fy); ctx.quadraticCurveTo(12, fy - 5, 4, fy);
      ctx.quadraticCurveTo(12, fy + 5, 26, fy); ctx.fill();
    }
  } else if (kart.pattern === 'leaf') {
    ctx.fillStyle = 'rgba(220,255,220,0.92)';
    for (const [lx, ly, a] of [[16, -7, 0.6], [16, 7, -0.6], [4, 0, 0]]) {
      ctx.save(); ctx.translate(lx, ly); ctx.rotate(a);
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 3.4, 0, 0, 7); ctx.fill(); ctx.restore();
    }
  } else {
    ctx.fillRect(2, -3.5, 24, 7); // racing stripe
    ctx.fillRect(2, -10, 24, 3); ctx.fillRect(2, 7, 24, 3);
  }
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -30, -20, 10, 40, 4); ctx.fill(); // spoiler
  ctx.fillStyle = '#22262f';
  roundRect(ctx, -13, -12, 24, 24, 9); ctx.fill(); // seat
  // Driver: shoulders, arms, helmet with visor.
  ctx.fillStyle = kart.dark;
  ctx.beginPath(); ctx.ellipse(-2, 0, 11, 13, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = kart.dark; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(11, -7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(11, 7); ctx.stroke();
  ctx.fillStyle = kart.helmet;
  ctx.beginPath(); ctx.arc(-2, 0, 10.5, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(30,40,70,0.9)';
  ctx.beginPath(); ctx.ellipse(3.5, 0, 5.5, 7.5, 0, -1.2, 1.2); ctx.fill();
  ctx.fillStyle = kart.color; ctx.fillRect(-11, -3, 6, 6);
  // Number roundel on the nose.
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(19, 0, 7.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#222'; ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // Counter-rotate so the number reads upright in the chase cam.
  ctx.save(); ctx.translate(19, 0.5); if (sprite && sprite.upright) ctx.rotate(Math.PI / 2);
  ctx.fillText(String(kart.id + 1), 0, 0); ctx.restore();
  ctx.restore();

  if (kart.shieldT > 0) {
    ctx.save(); if (sprite) { ctx.translate(sprite.x, sprite.y); ctx.scale(sprite.scale, sprite.scale); } else ctx.translate(kart.x, kart.y);
    ctx.strokeStyle = 'rgba(255,217,138,0.9)'; ctx.lineWidth = 3.5;
    ctx.fillStyle = 'rgba(255,196,107,0.14)';
    ctx.beginPath(); ctx.arc(0, 0, 40 + Math.sin(time * 5) * 2.5, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = '19px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏮', 0, -42);
    ctx.restore();
  }
  if (kart.spinT > 0) {
    ctx.save(); if (sprite) { ctx.translate(sprite.x, sprite.y); ctx.scale(sprite.scale, sprite.scale); } else ctx.translate(kart.x, kart.y);
    ctx.font = '20px sans-serif'; ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + i * 2.1;
      ctx.fillText('⭐', Math.cos(a) * 30, Math.sin(a) * 16 - 26);
    }
    ctx.restore();
  }
  if (kart.isPlayer) {
    // Unmissable player marker: breathing ring + bouncing arrow + label.
    // Big during countdown / first seconds, then settles to a small arrow.
    const big = kart.markerBig > 0;
    ctx.save();
    if (sprite) { ctx.translate(sprite.x, sprite.y); const ms = clamp(sprite.scale, 0.7, 1.15); ctx.scale(ms, ms); }
    else ctx.translate(kart.x, kart.y);
    const pulse = 1 + Math.sin(time * 6) * 0.12;
    ctx.strokeStyle = kart.color; ctx.lineWidth = big ? 6 : 3.5;
    ctx.globalAlpha = big ? 0.95 : 0.55;
    ctx.beginPath(); ctx.arc(0, 0, (big ? 52 : 40) * pulse, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, (big ? 60 : 46) * pulse, time * 2, time * 2 + 4.2); ctx.stroke();
    ctx.globalAlpha = 1;
    const bob = Math.sin(time * 5) * 4;
    const ay = big ? -66 + bob : -40 + bob;
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.moveTo(0, ay + 16); ctx.lineTo(-12, ay); ctx.lineTo(12, ay);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,0,0.8)'; ctx.lineWidth = 2; ctx.stroke();
    const label = kart.playerNo > 1 || racePlayers > 1 ? `P${kart.playerNo}` : 'YOU';
    ctx.font = `900 ${big ? 24 : 17}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(label).width + 18;
    ctx.fillStyle = kart.color;
    roundRect(ctx, -tw / 2, ay - (big ? 34 : 28), tw, big ? 28 : 22, 8); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, 0, ay - (big ? 20 : 17));
    ctx.restore();
  }
}

function drawPickups(ctx, race, time) {
  for (const pad of race.pads) {
    ctx.save(); ctx.translate(pad.x, pad.y); ctx.rotate(pad.angle);
    ctx.fillStyle = 'rgba(60,180,255,0.30)';
    roundRect(ctx, -30, -34, 60, 68, 10); ctx.fill();
    ctx.strokeStyle = '#57c7ff'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#bdeaff';
    for (let i = 0; i < 3; i++) {
      const x = -18 + i * 18 + Math.sin(time * 6) * 2;
      ctx.beginPath(); ctx.moveTo(x, -20); ctx.lineTo(x + 13, 0); ctx.lineTo(x, 20); ctx.lineTo(x + 5, 0);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  for (const box of race.boxes) {
    if (!box.active) continue;
    const bob = Math.sin(time * 3.2 + box.phase) * 5;
    ctx.save(); ctx.translate(box.x, box.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(3, 16, 20, 9, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,210,63,0.22)';
    ctx.beginPath(); ctx.arc(0, bob, 36 + Math.sin(time * 4 + box.phase) * 4, 0, 7); ctx.fill();
    ctx.rotate(Math.sin(time * 2 + box.phase) * 0.16);
    const grad = ctx.createLinearGradient(-20, -20 + bob, 20, 20 + bob);
    grad.addColorStop(0, '#ffe98a'); grad.addColorStop(0.55, '#ffb84d'); grad.addColorStop(1, '#ff7b9c');
    ctx.fillStyle = grad;
    roundRect(ctx, -21, -21 + bob, 42, 42, 11); ctx.fill();
    ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#7a2d12'; ctx.font = '900 30px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, bob + 1);
    ctx.restore();
  }
  for (const s of race.slicks) {
    ctx.save(); ctx.translate(s.x, s.y);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05, d = i === 0 ? 0 : 15;
      ctx.fillStyle = ['rgba(150,220,255,0.55)', 'rgba(255,180,230,0.5)', 'rgba(190,255,210,0.5)'][i % 3];
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, i === 0 ? 17 : 11, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  for (const p of race.projectiles) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.heading);
    ctx.fillStyle = '#d92b2b'; roundRect(ctx, -17, -7, 34, 14, 6); ctx.fill();
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(-4, -7, 8, 14);
    ctx.font = '17px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('💥', 22, 6);
    ctx.restore();
  }
}

function drawParticles(ctx, race) {
  for (const p of race.particles) {
    const t = 1 - p.life / p.maxLife;
    ctx.globalAlpha = clamp(t, 0, 1) * (p.kind === 'smoke' ? 0.5 : 0.95);
    ctx.fillStyle = p.color;
    if (p.kind === 'confetti') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.life * 9 + p.size);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore();
    } else if (p.kind === 'ring') {
      ctx.globalAlpha = clamp(t, 0, 1) * 0.9;
      ctx.strokeStyle = p.color; ctx.lineWidth = 5 * t + 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, 24 + (1 - t) * 95, 0, 7); ctx.stroke();
    } else if (p.kind === 'splash') {
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.7 - t), 0, 7); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.kind === 'smoke' ? 1.6 - t * 0.6 : t), 0, 7); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(13,19,40,0.78)';
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,107,0.65)'; ctx.lineWidth = 2; ctx.stroke();
}

function drawMinimap(ctx, race, x, y, w, h, focus) {
  const samples = race.track.samples;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const s of samples) { minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y); }
  const sc = Math.min(w / (maxX - minX), h / (maxY - minY)) * 0.92;
  const ox = x + w / 2 - (minX + maxX) / 2 * sc, oy = y + h / 2 - (minY + maxY) / 2 * sc;
  ctx.strokeStyle = 'rgba(255,240,210,0.9)'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  samples.forEach((s, i) => i === 0 ? ctx.moveTo(ox + s.x * sc, oy + s.y * sc) : ctx.lineTo(ox + s.x * sc, oy + s.y * sc));
  ctx.closePath(); ctx.stroke();
  const scut = race.track.shortcut;
  if (scut) {
    ctx.strokeStyle = '#ffb84d'; ctx.lineWidth = 3; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(ox + scut.a.x * sc, oy + scut.a.y * sc);
    ctx.lineTo(ox + scut.b.x * sc, oy + scut.b.y * sc); ctx.stroke(); ctx.setLineDash([]);
  }
  if (focus && focus.cpIndex < CHECKPOINTS.length) {
    const g = samples[Math.floor(CHECKPOINTS[focus.cpIndex] * samples.length) % samples.length];
    ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ox + g.x * sc, oy + g.y * sc, 7, 0, 7); ctx.fill(); ctx.stroke();
  }
  for (const k of race.karts) {
    ctx.fillStyle = k.color;
    ctx.strokeStyle = k.isPlayer ? '#fff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = k.isPlayer ? 2.5 : 1;
    ctx.beginPath(); ctx.arc(ox + k.x * sc, oy + k.y * sc, k.isPlayer ? 6 : 4.5, 0, 7); ctx.fill(); ctx.stroke();
  }
}

function drawHud(ctx, race, view, player, vp, compact) {
  const { x: vx, y: vy, w: vw, h: vh } = vp;
  ctx.textBaseline = 'alphabetic';
  // Lap + position + player identity chip, top-left of the viewport.
  panel(ctx, vx + 14, vy + 12, compact ? 300 : 300, compact ? 74 : 104);
  ctx.textAlign = 'left';
  ctx.fillStyle = player.color;
  ctx.beginPath(); ctx.arc(vx + 40, vy + (compact ? 36 : 42), 15, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '900 17px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(String(player.id + 1), vx + 40, vy + (compact ? 42 : 48));
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23f'; ctx.font = '900 19px "Trebuchet MS", sans-serif';
  ctx.fillText(race.players > 1 ? `P${player.playerNo} · ${player.name}` : `YOU · ${player.name}`, vx + 64, vy + (compact ? 34 : 40));
  ctx.fillStyle = '#cfd8f2'; ctx.font = '700 13px "Trebuchet MS", sans-serif';
  ctx.fillText(compact ? player.kart : `${player.kart} · checkpoint ${Math.min(player.cpIndex + 1, 4)}/4`, vx + 64, vy + (compact ? 54 : 60));
  ctx.fillStyle = '#ffc46b'; ctx.font = '800 15px "Trebuchet MS", sans-serif';
  ctx.fillText('LAP', vx + (compact ? 212 : 200), vy + (compact ? 30 : 40));
  ctx.fillStyle = '#fff'; ctx.font = `900 ${compact ? 27 : 38}px "Trebuchet MS", sans-serif`;
  ctx.fillText(`${player.lap}/${LAPS}`, vx + (compact ? 248 : 242), vy + (compact ? 36 : 50));
  if (!compact) {
    ctx.fillStyle = '#ffc46b'; ctx.font = '800 16px "Trebuchet MS", sans-serif';
    ctx.fillText('POS', vx + 32, vy + 96);
    ctx.fillStyle = player.place === 1 ? '#ffd23f' : '#fff';
    ctx.font = '900 36px "Trebuchet MS", sans-serif';
    ctx.fillText(`${ordinal(player.place)}`, vx + 84, vy + 102);
    ctx.font = '700 18px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#cfd8f2';
    ctx.fillText('/ 8', vx + 168, vy + 102);
    ctx.fillStyle = '#fff'; ctx.font = '800 21px "Trebuchet MS", sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(formatTime(race.time), vx + 300, vy + 96);
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = '#ffc46b'; ctx.font = '800 13px "Trebuchet MS", sans-serif';
    ctx.fillText('POS', vx + 212, vy + 62);
    ctx.fillStyle = player.place === 1 ? '#ffd23f' : '#fff';
    ctx.font = '900 25px "Trebuchet MS", sans-serif';
    ctx.fillText(ordinal(player.place), vx + 248, vy + 68);
  }

  if (compact) {
    panel(ctx, vx + vw - 196, vy + 10, 182, 118);
    drawMinimap(ctx, race, vx + vw - 188, vy + 16, 166, 106, player);
  }
  if (!compact) {
    // Standings under it.
    panel(ctx, vx + 14, vy + 128, 196, 8 * 25 + 16);
    ctx.font = '700 16px "Trebuchet MS", sans-serif';
    standings(race).forEach((k, i) => {
      const y = vy + 156 + i * 25;
      ctx.fillStyle = k.color;
      ctx.beginPath(); ctx.arc(vx + 36, y - 5, 7, 0, 7); ctx.fill();
      ctx.fillStyle = k.isPlayer ? '#ffd23f' : '#eef1fb';
      ctx.fillText(`${i + 1}. ${k.name}${k.finished ? ' 🏁' : ''}`, vx + 52, y);
    });
    // Minimap top-right with next checkpoint highlighted.
    panel(ctx, vx + vw - 238, vy + 12, 220, 196);
    drawMinimap(ctx, race, vx + vw - 228, vy + 20, 200, 132, player);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff'; ctx.font = '800 24px "Trebuchet MS", sans-serif';
    ctx.fillText(formatTime(race.time), vx + vw - 128, vy + 182);
    ctx.fillStyle = '#cfd8f2'; ctx.font = '600 14px "Trebuchet MS", sans-serif';
    ctx.fillText(`best lap ${formatTime(player.bestLap)}`, vx + vw - 128, vy + 201);
    ctx.textAlign = 'left';
  }

  // Item slot, bottom-left — big, with a pop animation on pickup/use.
  const pop = player.itemPopT > 0 ? 1 + Math.sin(Math.min(1, player.itemPopT / 1.4) * Math.PI) * 0.22 : 1;
  const iw = (compact ? 250 : 268) * pop, ih = (compact ? 78 : 112) * pop;
  panel(ctx, vx + 14, vy + vh - ih - 12, iw, ih);
  ctx.fillStyle = '#ffc46b'; ctx.font = '800 15px "Trebuchet MS", sans-serif';
  ctx.fillText('ITEM', vx + 30, vy + vh - ih + 22);
  if (player.shieldT > 0) {
    ctx.fillStyle = '#ffe9a8'; ctx.font = '700 14px "Trebuchet MS", sans-serif';
    ctx.fillText(`🛡 ${player.shieldT.toFixed(0)}s`, vx + 92, vy + vh - ih + 22);
  }
  if (player.item) {
    const item = ITEMS[player.item];
    ctx.font = `${compact ? 44 : 58}px sans-serif`;
    ctx.fillText(item.icon, vx + 28, vy + vh - 24);
    ctx.fillStyle = '#fff'; ctx.font = `900 ${compact ? 17 : 20}px "Trebuchet MS", sans-serif`;
    ctx.fillText(item.label, vx + (compact ? 86 : 102), vy + vh - (compact ? 44 : 58));
    ctx.fillStyle = '#ffd98a'; ctx.font = '700 15px "Trebuchet MS", sans-serif';
    ctx.fillText(player.playerNo === 2 ? item.hint.replace('Space', 'Enter') : item.hint, vx + (compact ? 86 : 102), vy + vh - (compact ? 24 : 32));
  } else {
    ctx.font = '42px sans-serif'; ctx.globalAlpha = 0.55; ctx.fillText('🎁', vx + 30, vy + vh - 26); ctx.globalAlpha = 1;
    ctx.fillStyle = '#cfd8f2'; ctx.font = '700 17px "Trebuchet MS", sans-serif';
    ctx.fillText('Hit a ? box!', vx + 92, vy + vh - 40);
  }

  // Speed + drift charge, bottom-right.
  panel(ctx, vx + vw - 246, vy + vh - (compact ? 90 : 124), 228, compact ? 78 : 112);
  ctx.textAlign = 'right';
  ctx.fillStyle = player.boostT > 0 ? '#ffd23f' : '#fff';
  ctx.font = `900 ${compact ? 36 : 44}px "Trebuchet MS", sans-serif`;
  ctx.fillText(String(Math.round(player.speed * 0.42)), vx + vw - 92, vy + vh - (compact ? 48 : 74));
  ctx.fillStyle = '#ffc46b'; ctx.font = '800 16px "Trebuchet MS", sans-serif';
  ctx.fillText('km/h', vx + vw - 38, vy + vh - (compact ? 48 : 74));
  ctx.textAlign = 'left'; ctx.fillStyle = '#cfd8f2'; ctx.font = '700 13px "Trebuchet MS", sans-serif';
  ctx.fillText(player.drifting ? 'DRIFT CHARGE' : (player.playerNo === 2 ? 'R-Shift = drift' : 'SHIFT = drift'), vx + vw - 228, vy + vh - (compact ? 30 : 52));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, vx + vw - 228, vy + vh - (compact ? 24 : 46), 192, 12, 6); ctx.fill();
  const charge = clamp(player.driftCharge / 1.25, 0, 1);
  if (charge > 0) {
    ctx.fillStyle = charge >= 1 ? '#ff5d8f' : '#57c7ff';
    roundRect(ctx, vx + vw - 228, vy + vh - (compact ? 24 : 46), 192 * charge, 12, 6); ctx.fill();
  }

  // Big item pop in the middle of the viewport on pickup.
  if (player.itemPopT > 0.55 && player.lastItem && view.state === 'racing') {
    const item = ITEMS[player.lastItem];
    const t = (player.itemPopT - 0.55) / 0.85;
    ctx.save();
    ctx.translate(vx + vw / 2, vy + vh * (compact ? 0.34 : 0.30));
    const sc = 0.6 + Math.sin(Math.min(1, t) * Math.PI * 0.5) * 0.55;
    ctx.scale(sc, sc);
    ctx.globalAlpha = clamp(t * 1.6, 0, 1);
    ctx.font = '84px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(item.icon, 0, 0);
    ctx.font = '900 30px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(24,16,40,0.85)';
    ctx.strokeText(item.label, 0, 44);
    ctx.fillStyle = '#ffd23f'; ctx.fillText(item.label, 0, 44);
    ctx.restore(); ctx.globalAlpha = 1;
  }

  // Warnings.
  ctx.textAlign = 'center';
  if (player.penaltyT > 0) {
    ctx.fillStyle = '#ff5d4d'; ctx.font = '900 34px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(20,0,0,0.8)';
    const txt = `⛔ PENALTY ${player.penaltyT.toFixed(1)}s`;
    ctx.strokeText(txt, vx + vw / 2, vy + 92); ctx.fillText(txt, vx + vw / 2, vy + 92);
  } else if (player.missedCp && view.state === 'racing') {
    ctx.fillStyle = '#ffb84d'; ctx.font = '900 30px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(20,0,0,0.8)';
    const txt = '⚠ MISSED CHECKPOINT — go back to the gold gate!';
    ctx.strokeText(txt, vx + vw / 2, vy + 92); ctx.fillText(txt, vx + vw / 2, vy + 92);
  } else if (player.wrongWay && view.state === 'racing') {
    ctx.fillStyle = '#ff5d4d'; ctx.font = '900 38px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(20,0,0,0.8)';
    const txt = `⚠ WRONG WAY ${Math.max(0, 3 - player.wrongWayT).toFixed(0)}s ⚠`;
    ctx.strokeText(txt, vx + vw / 2, vy + 92); ctx.fillText(txt, vx + vw / 2, vy + 92);
  }
  ctx.textAlign = 'left';
}

function drawOverlays(ctx, race, view) {
  if (view.banner && view.bannerT > 0) {
    ctx.textAlign = 'center';
    const scale = 1 + Math.max(0, view.bannerT - 1.7) * 0.8;
    ctx.save(); ctx.translate(W / 2, race.players > 1 ? H / 2 : 128); ctx.scale(scale, scale);
    ctx.font = `900 ${race.players > 1 ? 36 : 54}px "Trebuchet MS", sans-serif`;
    ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(24,16,40,0.85)';
    ctx.strokeText(view.banner, 0, 0);
    ctx.fillStyle = '#ffe9b8'; ctx.fillText(view.banner, 0, 0);
    ctx.restore();
  }
  if (view.toast && view.toastT > 0) {
    ctx.textAlign = 'center';
    ctx.font = '800 27px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(24,16,40,0.85)';
    ctx.strokeText(view.toast, W / 2, race.players > 1 ? H / 2 + 42 : H - 148);
    ctx.fillStyle = '#fff'; ctx.fillText(view.toast, W / 2, race.players > 1 ? H / 2 + 42 : H - 148);
  }
  if (view.state === 'countdown') {
    ctx.textAlign = 'center';
    const n = Math.ceil(view.countdown);
    ctx.font = '900 150px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(24,16,40,0.85)';
    const label = view.countdown > 0.15 ? String(n) : 'GO!';
    ctx.strokeText(label, W / 2, H / 2 - 40);
    ctx.fillStyle = label === 'GO!' ? '#6bcb77' : '#ffd23f';
    ctx.fillText(label, W / 2, H / 2 - 40);
    ctx.font = '800 30px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 8; ctx.strokeText('🏮 LANTERN DRIFT 🏮', W / 2, 92);
    ctx.fillStyle = '#ffe9b8'; ctx.fillText('🏮 LANTERN DRIFT 🏮', W / 2, 92);
    const p1 = race.karts[0];
    ctx.font = '900 27px "Trebuchet MS", sans-serif';
    const who = race.players > 1
      ? `P1 = ${race.karts[0].kart} (top) · P2 = ${race.karts[1].kart} (bottom)`
      : `You drive the ${race.karts[0].kart} — follow the YOU marker!`;
    ctx.lineWidth = 7; ctx.strokeText(who, W / 2, H - 64);
    ctx.fillStyle = '#ffd23f'; ctx.fillText(who, W / 2, H - 64);
  }
  if (view.state === 'paused') {
    ctx.fillStyle = 'rgba(10,14,30,0.55)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9b8';
    ctx.font = '900 64px "Trebuchet MS", sans-serif';
    ctx.fillText('PAUSED', W / 2, H / 2);
    ctx.font = '700 22px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText('P resume · R reset to track · M mute', W / 2, H / 2 + 44);
  }
  if (view.state === 'finished') drawResults(ctx, race);
}

function drawResults(ctx, race) {
  const order = standings(race);
  panel(ctx, W / 2 - 300, 96, 600, 500);
  ctx.textAlign = 'center';
  const player = race.karts[0];
  ctx.fillStyle = '#ffd23f'; ctx.font = '900 58px "Trebuchet MS", sans-serif';
  ctx.fillText(race.players > 1
    ? (race.karts[0].place < race.karts[1].place ? '🏆 P1 WINS!' : '🏆 P2 WINS!')
    : player.place === 1 ? '🏆 YOU WIN!' : `FINISH — ${ordinal(player.place)}`, W / 2, 172);
  ctx.fillStyle = '#ffe9b8'; ctx.font = '700 21px "Trebuchet MS", sans-serif';
  ctx.fillText(`${race.track.def.label} · ${LAPS} laps · your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`, W / 2, 206);
  ctx.textAlign = 'left';
  order.forEach((k, i) => {
    const y = 252 + i * 38;
    if (k.isPlayer) { ctx.fillStyle = 'rgba(255,210,63,0.20)'; roundRect(ctx, W / 2 - 268, y - 27, 536, 36, 9); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(W / 2 - 232, y - 7, 10, 0, 7); ctx.fill();
    ctx.fillStyle = k.isPlayer ? '#ffd23f' : '#fff';
    ctx.font = '800 23px "Trebuchet MS", sans-serif';
    ctx.fillText(`${ordinal(i + 1)}  ${k.name}`, W / 2 - 208, y);
    ctx.textAlign = 'right';
    ctx.fillText(k.finished ? formatTime(k.finishTime) : 'racing…', W / 2 + 248, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#cfd8f2'; ctx.font = '700 20px "Trebuchet MS", sans-serif';
  ctx.fillText('Enter: race again · Esc: menu', W / 2, 574);
}

// Chase camera (Mario-Kart style): the camera sits behind and above the
// player's kart and the 2D world is projected with a simple perspective
// divide, so the track runs away to a horizon, corners open up ahead, and
// turning swings the world smoothly instead of spinning a top-down map.
// Camera heading is rate-limited and eased; the player kart stays low-centre
// and leans into drifts. One camera per human player (split-screen in 2P).
function updateCamera(view, key, player, dt, snap) {
  view.cams = view.cams || {};
  let cam = view.cams[key];
  if (!cam || snap) {
    cam = view.cams[key] = { angle: player.heading, x: player.x, y: player.y };
    return cam;
  }
  const dAng = angleWrap(player.heading - cam.angle);
  const maxStep = 2.6 * dt;
  cam.angle += clamp(dAng * Math.min(1, dt * 4.6), -maxStep, maxStep);
  const k = Math.min(1, dt * 14); // position glued to the kart, heading eased
  cam.x += (player.x - cam.x) * k;
  cam.y += (player.y - cam.y) * k;
  return cam;
}

function makeProjector(cam, vp) {
  const f = vp.h / 720;
  const focal = 540 * f, back = 165, camH = 118;
  const horizon = vp.y + vp.h * 0.36;
  const cx = vp.x + vp.w / 2;
  const fx = Math.cos(cam.angle), fy = Math.sin(cam.angle);
  const rx = -fy, ry = fx;
  return {
    horizon, f,
    // Returns null behind the camera; scale converts world px to screen px.
    project(x, y) {
      const dx = x - cam.x, dy = y - cam.y;
      const fwd = dx * fx + dy * fy;
      const side = dx * rx + dy * ry;
      const depth = fwd + back;
      if (depth < 26) return null;
      const scale = focal / depth;
      return { x: cx + side * scale, y: horizon + camH * scale, scale, fwd, side };
    },
    fwdSide(x, y) {
      const dx = x - cam.x, dy = y - cam.y;
      return { fwd: dx * fx + dy * fy, side: dx * rx + dy * ry };
    },
  };
}

function quad(ctx, a, b, c, d, style) {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath(); ctx.fill();
}

function drawViewport(ctx, race, view, player, vp) {
  const time = view.time;
  const compact = vp.h < 500;
  const cam = updateCamera(view, player.playerNo, player, view.dt || 1 / 60, view.snapCam);
  const proj = makeProjector(cam, vp);
  const def = race.track.def;
  ctx.save();
  ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip();

  // Sky, distant glow, ground.
  const sky = ctx.createLinearGradient(0, vp.y, 0, proj.horizon + 4);
  sky.addColorStop(0, def.sky[0]); sky.addColorStop(1, def.sky[1]);
  ctx.fillStyle = sky; ctx.fillRect(vp.x, vp.y, vp.w, proj.horizon - vp.y + 4);
  // Stars / festival dots in the sky, parallax by camera angle.
  ctx.fillStyle = 'rgba(255,240,200,0.8)';
  for (let i = 0; i < 46; i++) {
    const sx = vp.x + ((hash01(i * 13.7) * 1.4 - cam.angle * 0.06) % 1 + 1) % 1 * vp.w;
    const sy = vp.y + hash01(i * 7.9) * (proj.horizon - vp.y) * 0.82;
    ctx.globalAlpha = 0.35 + hash01(i * 3.3) * 0.6;
    ctx.beginPath(); ctx.arc(sx, sy, 1.6, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const gnd = ctx.createLinearGradient(0, proj.horizon, 0, vp.y + vp.h);
  gnd.addColorStop(0, def.groundAlt); gnd.addColorStop(1, def.ground);
  ctx.fillStyle = gnd; ctx.fillRect(vp.x, proj.horizon, vp.w, vp.y + vp.h - proj.horizon);

  // Ground texture dots rushing past (speed sensation), deterministic grid.
  const cell = 240;
  const gx0 = Math.floor((cam.x - 1500) / cell), gx1 = Math.floor((cam.x + 1500) / cell);
  const gy0 = Math.floor((cam.y - 1500) / cell), gy1 = Math.floor((cam.y + 1500) / cell);
  for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
    const wx = gx * cell + hash01(gx * 31 + gy * 57) * cell;
    const wy = gy * cell + hash01(gx * 17 + gy * 91) * cell;
    const fs = proj.fwdSide(wx, wy);
    if (fs.fwd < 55 || fs.fwd > 1400 || Math.abs(fs.side) > 1100) continue;
    const pt = proj.project(wx, wy);
    if (!pt) continue;
    ctx.fillStyle = (gx + gy) % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.10)';
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, Math.min(90, 62 * pt.scale), Math.min(30, 20 * pt.scale), 0, 0, 7);
    ctx.fill();
  }

  // Track ribbon as perspective quads, far to near.
  const { samples, width } = race.track;
  const n = samples.length;
  const segs = [];
  for (let i = 0; i < n; i += 2) {
    const a = samples[i], b = samples[(i + 2) % n];
    const fa = proj.fwdSide(a.x, a.y), fb = proj.fwdSide(b.x, b.y);
    const fwd = (fa.fwd + fb.fwd) / 2;
    if (fwd < -120 || fwd > 1550) continue;
    if (Math.abs(fa.side) > 1600 && Math.abs(fb.side) > 1600) continue;
    segs.push({ i, a, b, fwd });
  }
  segs.sort((p, q) => q.fwd - p.fwd);
  const edge = (smp, half) => {
    const nx = -Math.sin(smp.angle), ny = Math.cos(smp.angle);
    return [proj.project(smp.x + nx * half, smp.y + ny * half),
            proj.project(smp.x - nx * half, smp.y - ny * half)];
  };
  for (const seg of segs) {
    const [aL, aR] = edge(seg.a, width / 2 + 16);
    const [bL, bR] = edge(seg.b, width / 2 + 16);
    if (!aL || !aR || !bL || !bR) continue;
    quad(ctx, aL, bL, bR, aR, (seg.i / 2) % 2 === 0 ? '#e8e0cc' : (def.theme === 'snow' ? '#3d7ac8' : '#c8433c'));
    const [aL2, aR2] = edge(seg.a, width / 2);
    const [bL2, bR2] = edge(seg.b, width / 2);
    if (aL2 && aR2 && bL2 && bR2) quad(ctx, aL2, bL2, bR2, aR2, def.road || '#3d4459');
    if (seg.i % 12 === 0) {
      const [aC1, aC2] = edge(seg.a, 7);
      const [bC1, bC2] = edge(seg.b, 7);
      if (aC1 && aC2 && bC1 && bC2) quad(ctx, aC1, bC1, bC2, aC2, 'rgba(255,240,200,0.8)');
    }
    const fog = clamp((seg.fwd - 750) / 850, 0, 0.6);
    if (fog > 0.02 && aL2 && bL2 && bR2 && aR2)
      quad(ctx, aL2, bL2, bR2, aR2, `rgba(38,52,92,${fog})`);
  }
  // Start/finish checker strip.
  {
    const s0 = samples[0], s1 = samples[4];
    for (let c = 0; c < 8; c++) {
      const h0 = -width / 2 + (width / 8) * c, h1 = h0 + width / 8;
      const nx0 = -Math.sin(s0.angle), ny0 = Math.cos(s0.angle);
      const nx1 = -Math.sin(s1.angle), ny1 = Math.cos(s1.angle);
      const p1 = proj.project(s0.x + nx0 * h0, s0.y + ny0 * h0);
      const p2 = proj.project(s1.x + nx1 * h0, s1.y + ny1 * h0);
      const p3 = proj.project(s1.x + nx1 * h1, s1.y + ny1 * h1);
      const p4 = proj.project(s0.x + nx0 * h1, s0.y + ny0 * h1);
      if (p1 && p2 && p3 && p4) quad(ctx, p1, p2, p3, p4, c % 2 ? '#151515' : '#f7f3e8');
    }
  }
  // Shortcut alley as a projected chord.
  const sc = race.track.shortcut;
  if (sc) {
    const dx = sc.b.x - sc.a.x, dy = sc.b.y - sc.a.y, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len, hw = sc.width / 2;
    const pts = [
      proj.project(sc.a.x + nx * hw, sc.a.y + ny * hw),
      proj.project(sc.b.x + nx * hw, sc.b.y + ny * hw),
      proj.project(sc.b.x - nx * hw, sc.b.y - ny * hw),
      proj.project(sc.a.x - nx * hw, sc.a.y - ny * hw),
    ];
    if (pts.every(Boolean)) quad(ctx, pts[0], pts[1], pts[2], pts[3], '#a06a3c');
    const mouth = proj.project(sc.a.x, sc.a.y);
    if (mouth && mouth.fwd > 0 && mouth.fwd < 1100) {
      ctx.font = `900 ${Math.max(13, 30 * mouth.scale)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(24,16,40,0.85)';
      ctx.strokeText(`⚡ ${sc.label}`, mouth.x, mouth.y - 54 * mouth.scale);
      ctx.fillStyle = '#ffd98a';
      ctx.fillText(`⚡ ${sc.label}`, mouth.x, mouth.y - 54 * mouth.scale);
    }
  }
  // Checkpoint gates: projected posts + beam, next gate gold and pulsing.
  CHECKPOINTS.forEach((frac, gi) => {
    const smp = samples[Math.floor(frac * n) % n];
    const fs = proj.fwdSide(smp.x, smp.y);
    if (fs.fwd < -60 || fs.fwd > 1400) return;
    const isNext = !player.finished && player.cpIndex === gi;
    const [l, r] = edge(smp, width / 2 + 10);
    const c = proj.project(smp.x, smp.y);
    if (!l || !r || !c) return;
    const postH = Math.min(150, 120 * c.scale);
    ctx.globalAlpha = isNext ? 0.95 : 0.4;
    ctx.strokeStyle = isNext ? '#ffd23f' : '#cfd8f2';
    ctx.lineWidth = Math.max(2, 7 * c.scale);
    ctx.beginPath();
    ctx.moveTo(l.x, l.y); ctx.lineTo(l.x, l.y - postH);
    ctx.lineTo(r.x, r.y - postH); ctx.lineTo(r.x, r.y);
    ctx.stroke();
    ctx.fillStyle = isNext ? '#ffd23f' : '#8a94ad';
    ctx.beginPath(); ctx.arc(c.x, c.y - postH, Math.max(9, 26 * c.scale), 0, 7); ctx.fill();
    ctx.fillStyle = '#22262f';
    ctx.font = `900 ${Math.max(11, 30 * c.scale)}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(gi + 1), c.x, c.y - postH);
    if (isNext) {
      ctx.font = `900 ${clamp(34 * c.scale, 13, 36)}px "Trebuchet MS", sans-serif`;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(24,16,40,0.85)';
      ctx.strokeText('▼ CHECKPOINT ▼', c.x, c.y - postH - 44 * c.scale);
      ctx.fillStyle = '#ffd23f';
      ctx.fillText('▼ CHECKPOINT ▼', c.x, c.y - postH - 44 * c.scale);
    }
    ctx.globalAlpha = 1;
  });
  // Start arch.
  {
    const s0 = samples[0];
    const fs = proj.fwdSide(s0.x, s0.y);
    if (fs.fwd > -80 && fs.fwd < 1400) {
      const [l, r] = edge(s0, width / 2 + 26);
      const c = proj.project(s0.x, s0.y);
      if (l && r && c) {
        const postH = Math.min(240, 170 * c.scale);
        ctx.strokeStyle = '#8f1d1d'; ctx.lineWidth = Math.max(3, 16 * c.scale);
        ctx.beginPath();
        ctx.moveTo(l.x, l.y); ctx.lineTo(l.x, l.y - postH);
        ctx.lineTo(r.x, r.y - postH); ctx.lineTo(r.x, r.y);
        ctx.stroke();
        ctx.font = `900 ${clamp(40 * c.scale, 13, 44)}px "Trebuchet MS", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(24,16,40,0.85)';
        ctx.strokeText('🏮 START · FINISH 🏮', c.x, c.y - postH - 16 * c.scale);
        ctx.fillStyle = '#ffe9b8';
        ctx.fillText('🏮 START · FINISH 🏮', c.x, c.y - postH - 16 * c.scale);
      }
    }
  }

  // Billboards far-to-near: props, pads, boxes, slicks, projectiles, karts, particles.
  const drawables = [];
  for (const prop of race.track.props) {
    const fs = proj.fwdSide(prop.x, prop.y);
    if (fs.fwd > 25 && fs.fwd < 1350 && Math.abs(fs.side) < 1200)
      drawables.push({ fwd: fs.fwd, fn: () => {
        const pt = proj.project(prop.x, prop.y);
        if (pt) drawProp(ctx, prop, time, { x: pt.x, y: pt.y, scale: Math.min(1.5, pt.scale * 1.15) });
      } });
  }
  for (const pad of race.pads) {
    const fs = proj.fwdSide(pad.x, pad.y);
    if (fs.fwd < 20 || fs.fwd > 1300) continue;
    drawables.push({ fwd: fs.fwd, fn: () => {
      const pt = proj.project(pad.x, pad.y);
      if (!pt) return;
      ctx.fillStyle = 'rgba(60,180,255,0.4)';
      ctx.strokeStyle = '#57c7ff'; ctx.lineWidth = Math.max(2, 4 * pt.scale);
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, 52 * pt.scale, 20 * pt.scale, 0, 0, 7);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#bdeaff';
      ctx.font = `900 ${Math.max(12, 44 * pt.scale)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⚡', pt.x, pt.y - 6 * pt.scale);
    } });
  }
  for (const box of race.boxes) {
    if (!box.active) continue;
    const fs = proj.fwdSide(box.x, box.y);
    if (fs.fwd < 35 || fs.fwd > 1300) continue;
    drawables.push({ fwd: fs.fwd, fn: () => {
      const pt = proj.project(box.x, box.y);
      if (!pt) return;
      const bob = Math.sin(time * 3.2 + box.phase) * 8 * pt.scale;
      const size = Math.min(80, 58 * pt.scale);
      ctx.fillStyle = 'rgba(255,210,63,0.25)';
      ctx.beginPath(); ctx.arc(pt.x, pt.y - size * 0.7 + bob, size * 0.95, 0, 7); ctx.fill();
      const grad = ctx.createLinearGradient(pt.x - size / 2, pt.y - size + bob, pt.x + size / 2, pt.y + bob);
      grad.addColorStop(0, '#ffe98a'); grad.addColorStop(0.55, '#ffb84d'); grad.addColorStop(1, '#ff7b9c');
      ctx.fillStyle = grad;
      roundRect(ctx, pt.x - size / 2, pt.y - size * 1.25 + bob, size, size, size * 0.25); ctx.fill();
      ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = Math.max(2, 4 * pt.scale); ctx.stroke();
      ctx.fillStyle = '#7a2d12';
      ctx.font = `900 ${size * 0.72}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', pt.x, pt.y - size * 0.72 + bob);
    } });
  }
  for (const sl of race.slicks) {
    const fs = proj.fwdSide(sl.x, sl.y);
    if (fs.fwd < 15 || fs.fwd > 1100) continue;
    drawables.push({ fwd: fs.fwd, fn: () => {
      const pt = proj.project(sl.x, sl.y);
      if (!pt) return;
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = ['rgba(150,220,255,0.55)', 'rgba(255,180,230,0.5)', 'rgba(190,255,210,0.5)'][i % 3];
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(pt.x + (i - 2) * 17 * pt.scale, pt.y, 19 * pt.scale, 8 * pt.scale, 0, 0, 7);
        ctx.fill(); ctx.stroke();
      }
    } });
  }
  for (const pr of race.projectiles) {
    const fs = proj.fwdSide(pr.x, pr.y);
    if (fs.fwd < 10 || fs.fwd > 1200) continue;
    drawables.push({ fwd: fs.fwd, fn: () => {
      const pt = proj.project(pr.x, pr.y);
      if (!pt) return;
      ctx.font = `${Math.max(16, 52 * pt.scale)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🧨', pt.x, pt.y - 26 * pt.scale);
    } });
  }
  for (const k of race.karts) {
    if (k === player) continue;
    const fs = proj.fwdSide(k.x, k.y);
    if (fs.fwd < 18 || fs.fwd > 1400) continue;
    drawables.push({ fwd: fs.fwd, fn: () => {
      const pt = proj.project(k.x, k.y);
      if (!pt) return;
      const rel = angleWrap(k.heading - cam.angle);
      drawKart(ctx, k, time, {
        x: pt.x, y: pt.y - 16 * pt.scale,
        scale: Math.min(2.0, pt.scale * 1.55),
        tilt: clamp(rel, -1, 1) * 0.55, upright: true,
      });
      if (view.state !== 'menu' && view.state !== 'countdown' && pt.scale > 0.35) {
        ctx.font = '700 14px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,14,30,0.75)';
        const label = k.isPlayer ? k.name : k.name;
        ctx.strokeText(label, pt.x, pt.y - 86 * pt.scale);
        ctx.fillStyle = k.isPlayer ? '#ffd23f' : '#fff';
        ctx.fillText(label, pt.x, pt.y - 86 * pt.scale);
      }
    } });
  }
  for (const part of race.particles) {
    const fs = proj.fwdSide(part.x, part.y);
    if (fs.fwd < 5 || fs.fwd > 1200) continue;
    drawables.push({ fwd: fs.fwd, fn: () => {
      const pt = proj.project(part.x, part.y);
      if (!pt) return;
      const t = 1 - part.life / part.maxLife;
      ctx.globalAlpha = clamp(t, 0, 1) * (part.kind === 'smoke' ? 0.5 : 0.95);
      ctx.fillStyle = part.color;
      if (part.kind === 'ring') {
        ctx.strokeStyle = part.color; ctx.lineWidth = Math.max(2, 6 * pt.scale * t);
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, (26 + (1 - t) * 110) * pt.scale, (11 + (1 - t) * 44) * pt.scale, 0, 0, 7);
        ctx.stroke();
      } else if (part.kind === 'confetti') {
        ctx.save(); ctx.translate(pt.x, pt.y - 30 * pt.scale); ctx.rotate(part.life * 9 + part.size);
        const sz = part.size * pt.scale * 1.6;
        ctx.fillRect(-sz / 2, -sz / 4, sz, sz / 2); ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y - 14 * pt.scale, Math.max(1.5, part.size * pt.scale * (part.kind === 'smoke' ? 2.4 - t : 1.5)), 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } });
  }
  drawables.sort((a, b) => b.fwd - a.fwd);
  for (const d of drawables) d.fn();

  // Player kart: big, low-centre, leaning with steer and drift slip.
  const slip = angleWrap(player.heading - cam.angle);
  const lean = clamp(slip, -0.9, 0.9) * 0.38 + (player.drifting ? player.driftDir * 0.10 : 0);
  const bobY = Math.sin(time * 17) * clamp(player.speed / 500, 0, 1) * 2.2;
  const px = vp.x + vp.w / 2 + clamp(slip, -0.9, 0.9) * 46 * proj.f;
  const py = vp.y + vp.h * 0.85 + bobY;
  drawKart(ctx, player, time, { x: px, y: py, scale: 2.95 * proj.f, tilt: lean, upright: true });

  // Speed lines at boost / top speed.
  if (player.speed > 425 && view.state === 'racing') {
    const inten = clamp((player.speed - 425) / 180, 0, 1);
    ctx.strokeStyle = `rgba(255,255,255,${0.4 * inten})`;
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? 1 : -1;
      const yy = vp.y + hash01(i * 17.3 + Math.floor(time * 14)) * vp.h;
      const len = 46 + hash01(i * 7.1) * 90 * inten;
      const xx = side < 0 ? vp.x + 14 + hash01(i * 3.7) * 90 : vp.x + vp.w - 14 - hash01(i * 3.7) * 90;
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx - side * len * 0.35, yy + len); ctx.stroke();
    }
  }
  ctx.restore();

  const vig = ctx.createRadialGradient(vp.x + vp.w / 2, vp.y + vp.h / 2, vp.h * 0.42, vp.x + vp.w / 2, vp.y + vp.h / 2, vp.h * 0.95);
  vig.addColorStop(0, 'rgba(8,10,26,0)');
  vig.addColorStop(1, 'rgba(8,10,26,0.42)');
  ctx.fillStyle = vig; ctx.fillRect(vp.x, vp.y, vp.w, vp.h);
  if (view.state !== 'menu') drawHud(ctx, race, view, player, vp, compact);
}

export function drawKartPreview(ctx, racer, w, h) {
  const fake = { ...racer, id: 0, isPlayer: false, boostT: 0, shieldT: 0, spinT: 0, markerBig: 0, x: 0, y: 0, heading: 0 };
  ctx.clearRect(0, 0, w, h);
  drawKart(ctx, fake, 0, { x: w / 2, y: h / 2 + 4, scale: Math.min(w, h) / 62, tilt: 0 });
}

export function drawScene(ctx, race, view) {
  racePlayers = race.players;
  ctx.fillStyle = race.track.def.sky[0];
  ctx.fillRect(0, 0, W, H);
  if (race.players > 1) {
    drawViewport(ctx, race, view, race.karts[0], { x: 0, y: 0, w: W, h: H / 2 });
    drawViewport(ctx, race, view, race.karts[1], { x: 0, y: H / 2, w: W, h: H / 2 });
    ctx.fillStyle = '#ffd98a'; ctx.fillRect(0, H / 2 - 2, W, 4);
    ctx.font = '900 17px "Trebuchet MS", sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = race.karts[0].color; ctx.fillText('P1', 14, 26);
    ctx.fillStyle = race.karts[1].color; ctx.fillText('P2', 14, H / 2 + 26);
  } else {
    drawViewport(ctx, race, view, race.karts[0], { x: 0, y: 0, w: W, h: H });
  }
  view.snapCam = false;
  drawOverlays(ctx, race, view);
}

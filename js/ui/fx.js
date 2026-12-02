// Living background: drifting golden dust, twinkling stars, orbit trails and shooting stars.
// Plus confetti bursts. Adapts its density to the device so phones stay smooth.

export function startCosmos(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1, raf = 0, last = performance.now();
  let tint = opts.tint || [243, 200, 115];
  let tint2 = opts.tint2 || [114, 222, 214];
  const pointer = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
  const stars = [], dust = [], shooters = [];
  const density = opts.density || 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, opts.maxDpr || 1.5);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const area = (W * H) / (1920 * 1080);
    const nStars = Math.floor(260 * area * density + 40), nDust = Math.floor(120 * area * density + 20);
    stars.length = 0; dust.length = 0;
    for (let i = 0; i < nStars; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, z: Math.random(), r: Math.random() * 1.3 + 0.2, p: Math.random() * 6.28 });
    for (let i = 0; i < nDust; i++) dust.push(newDust(true));
  }
  function newDust(init) {
    return { x: Math.random() * W, y: init ? Math.random() * H : H + 20, z: Math.random() * 0.8 + 0.2, r: Math.random() * 2.4 + 0.6, vy: -(Math.random() * 14 + 6), vx: (Math.random() - 0.5) * 8, p: Math.random() * 6.28, alt: Math.random() < 0.25 };
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    pointer.x += (pointer.tx - pointer.x) * 0.04; pointer.y += (pointer.ty - pointer.y) * 0.04;
    ctx.clearRect(0, 0, W, H);
    const px = (pointer.x - 0.5) * 30, py = (pointer.y - 0.5) * 20;
    for (const s of stars) {
      s.p += dt * (0.8 + s.z * 2);
      const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(s.p)) * s.z;
      ctx.fillStyle = `rgba(230,240,255,${a})`;
      ctx.beginPath(); ctx.arc(s.x + px * s.z, s.y + py * s.z, s.r, 0, 6.283); ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const d of dust) {
      d.y += d.vy * dt * d.z; d.x += d.vx * dt + Math.sin(d.p + now / 1600) * 0.15; d.p += dt;
      if (d.y < -20) Object.assign(d, newDust(false));
      const c = d.alt ? tint2 : tint;
      const a = 0.18 + 0.4 * d.z * (0.6 + 0.4 * Math.sin(d.p * 2));
      const x = d.x + px * d.z * 1.6, y = d.y + py * d.z * 1.6;
      const g = ctx.createRadialGradient(x, y, 0, x, y, d.r * 4);
      g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${a})`); g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, d.r * 4, 0, 6.283); ctx.fill();
    }
    if (!reduce && Math.random() < dt * 0.25 * density) shooters.push({ x: Math.random() * W * 0.8 + W * 0.2, y: Math.random() * H * 0.4, vx: -(600 + Math.random() * 500), vy: 260 + Math.random() * 200, life: 1 });
    for (let i = shooters.length - 1; i >= 0; i--) {
      const s = shooters[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 1.4;
      if (s.life <= 0) { shooters.splice(i, 1); continue; }
      const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.12, s.y - s.vy * 0.12);
      g.addColorStop(0, `rgba(255,240,200,${s.life})`); g.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.12, s.y - s.vy * 0.12); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    raf = requestAnimationFrame(frame);
  }
  const onMove = (e) => { const p = e.touches ? e.touches[0] : e; pointer.tx = p.clientX / innerWidth; pointer.ty = p.clientY / innerHeight; };
  addEventListener('resize', resize);
  addEventListener('pointermove', onMove, { passive: true });
  resize();
  if (reduce) { frame(performance.now()); cancelAnimationFrame(raf); } else raf = requestAnimationFrame(frame);
  return {
    setTint(a, b) { if (a) tint = a; if (b) tint2 = b; },
    stop() { cancelAnimationFrame(raf); removeEventListener('resize', resize); removeEventListener('pointermove', onMove); },
  };
}

// Confetti on a dedicated canvas
export function confetti(canvas, { count = 220, colors = ['#F3C873', '#FFE6A3', '#72DED6', '#F3F6F8', '#A78BFA', '#D6BB6B'], duration = 6000, origin = null } = {}) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  const W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const parts = [];
  for (let i = 0; i < count; i++) {
    const ox = origin ? origin.x * W : Math.random() * W, oy = origin ? origin.y * H : -20 - Math.random() * H * 0.5;
    const ang = origin ? -Math.PI / 2 + (Math.random() - 0.5) * 1.6 : Math.PI / 2;
    const sp = origin ? 600 + Math.random() * 900 : 60 + Math.random() * 120;
    parts.push({ x: ox, y: oy, vx: Math.cos(ang) * sp * (origin ? 1 : 0.3) + (Math.random() - 0.5) * 120, vy: Math.sin(ang) * sp, w: 6 + Math.random() * 8, h: 10 + Math.random() * 12, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 12, c: colors[i % colors.length], flip: Math.random() * 6.28, ribbon: Math.random() < 0.15 });
  }
  const start = performance.now();
  let last = start;
  return new Promise((res) => {
    function f(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      ctx.clearRect(0, 0, W, H);
      const age = now - start;
      for (const p of parts) {
        p.vy += 520 * dt; p.vx *= 0.99; p.vy = Math.min(p.vy, 260);
        p.x += p.vx * dt + Math.sin(now / 300 + p.flip) * 0.8; p.y += p.vy * dt; p.r += p.vr * dt; p.flip += dt * 8;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(1, Math.cos(p.flip));
        ctx.globalAlpha = Math.max(0, Math.min(1, (duration - age) / 1200));
        ctx.fillStyle = p.c;
        if (p.ribbon) { ctx.fillRect(-p.w / 4, -p.h, p.w / 2, p.h * 2.4); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (age < duration) requestAnimationFrame(f); else { ctx.clearRect(0, 0, W, H); res(); }
    }
    requestAnimationFrame(f);
  });
}

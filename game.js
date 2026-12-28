(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  // UI Elements
  const hud = document.getElementById('hud');
  const startScreen = document.getElementById('startScreen');
  const pauseScreen = document.getElementById('pauseScreen');
  const gameOverScreen = document.getElementById('gameOverScreen');

  const scoreVal = document.getElementById('scoreVal');
  const comboVal = document.getElementById('comboVal');
  const rpmVal = document.getElementById('rpmVal');
  const bestVal = document.getElementById('bestVal');
  const hullBar = document.getElementById('hullBar');
  const boostBar = document.getElementById('boostBar');

  const finalScore = document.getElementById('finalScore');
  const finalBest = document.getElementById('finalBest');
  const finalRpm = document.getElementById('finalRpm');

  const startBtn = document.getElementById('startBtn');
  const resumeBtn = document.getElementById('resumeBtn');
  const restartFromPauseBtn = document.getElementById('restartFromPauseBtn');
  const restartBtn = document.getElementById('restartBtn');
  const muteBtn = document.getElementById('muteBtn');
  const startMuteBtn = document.getElementById('startMuteBtn');
  const startMuteIcon = document.getElementById('startMuteIcon');
  const startMuteLabel = document.getElementById('startMuteLabel');
  const pauseBtn = document.getElementById('pauseBtn');

  // Audio Synthesizer (Web Audio API)
  const audio = {
    ctx: null,
    muted: false,
    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    },
    playTone(freq, endFreq, duration, type = 'sine', vol = 0.12) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    },
    jump() { this.playTone(220, 520, 0.18, 'triangle', 0.12); },
    land() { this.playTone(140, 70, 0.12, 'sine', 0.1); },
    orb() { this.playTone(580, 980, 0.14, 'sine', 0.11); },
    shield() { this.playTone(360, 720, 0.25, 'triangle', 0.13); },
    hit() { this.playTone(160, 40, 0.28, 'sawtooth', 0.18); },
    boost() { this.playTone(180, 320, 0.1, 'square', 0.06); }
  };

  // Game State
  let width = 0;
  let height = 0;
  let cx = 0;
  let cy = 0;
  let ringRadius = 260;

  let state = 'START'; // START, PLAYING, PAUSED, GAMEOVER
  let score = 0;
  let highScore = Number(localStorage.getItem('eclipse_centrifuge_best') || 0);
  let combo = 1;
  let comboTimer = 0;
  let elapsed = 0;
  let ringAngle = 0;
  let ringSpeed = 0.55; // rad/s
  let peakRpm = 0;
  let shakeTime = 0;
  let shakeMag = 0;

  const keys = {};

  // Player Vehicle
  const player = {
    // Polar when onWall = true
    angle: Math.PI / 2,
    angVel: 0,
    onWall: true,
    // Cartesian when onWall = false (airborne across core)
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    hull: 100,
    maxHull: 100,
    boost: 100,
    maxBoost: 100,
    boosting: false,
    invuln: 0,
    shieldTime: 0,
    trail: []
  };

  let stars = [];
  let particles = [];
  let orbs = [];
  let hazards = [];
  let spawnOrbTimer = 0;
  let spawnHazardTimer = 0;

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;
    cx = width / 2;
    cy = height / 2;
    ringRadius = Math.min(width, height) * 0.39;
    initStars();
  }

  function initStars() {
    stars = [];
    for (let i = 0; i < 120; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.6 + 0.4,
        alpha: Math.random() * 0.7 + 0.2,
        twinkle: Math.random() * 2 + 1
      });
    }
  }

  function resetGame() {
    score = 0;
    combo = 1;
    comboTimer = 0;
    elapsed = 0;
    ringAngle = 0;
    ringSpeed = 0.55;
    peakRpm = 12;
    shakeTime = 0;

    player.angle = Math.PI / 2;
    player.angVel = 0;
    player.onWall = true;
    player.hull = 100;
    player.boost = 100;
    player.boosting = false;
    player.invuln = 0;
    player.shieldTime = 0;
    player.trail = [];

    particles = [];
    orbs = [];
    hazards = [];
    spawnOrbTimer = 0.4;
    spawnHazardTimer = 1.4;

    for (let i = 0; i < 4; i++) spawnOrb();
    updateHUD();
  }

  function spawnParticles(x, y, color, count = 12, speed = 140) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (Math.random() * 0.7 + 0.3) * speed;
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
        color,
        size: Math.random() * 3 + 1.5
      });
    }
  }

  function spawnOrb() {
    const isCore = Math.random() < 0.55;
    const isShield = Math.random() < 0.08;
    const angle = Math.random() * Math.PI * 2;
    const r = isCore ? (Math.random() * 0.55 + 0.15) * ringRadius : ringRadius - 22;
    orbs.push({
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      angle,
      r,
      isCore,
      type: isShield ? 'shield' : 'energy',
      radius: isShield ? 11 : 8,
      pulse: Math.random() * Math.PI * 2
    });
  }

  function spawnHazard() {
    const type = Math.random() < 0.65 ? 'barrier' : 'meteor';
    if (type === 'barrier') {
      // Plasma barrier attached to the rotating ring
      hazards.push({
        type: 'barrier',
        localAngle: Math.random() * Math.PI * 2,
        height: 36 + Math.random() * 20,
        width: 14,
        life: 14
      });
    } else {
      // Drifting meteor across the core
      const a = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 80 + elapsed * 1.2;
      const startR = ringRadius + 40;
      const targetAngle = a + Math.PI + (Math.random() - 0.5) * 0.9;
      hazards.push({
        type: 'meteor',
        x: cx + Math.cos(a) * startR,
        y: cy + Math.sin(a) * startR,
        vx: Math.cos(targetAngle) * speed,
        vy: Math.sin(targetAngle) * speed,
        radius: 12 + Math.random() * 8,
        rot: 0,
        rotSpeed: (Math.random() - 0.5) * 5
      });
    }
  }

  function triggerShake(mag, time) {
    shakeMag = mag;
    shakeTime = time;
  }

  function jumpAcrossCore() {
    if (!player.onWall) return;
    player.onWall = false;
    const r = ringRadius - 16;
    player.x = cx + Math.cos(player.angle) * r;
    player.y = cy + Math.sin(player.angle) * r;

    // Launch inward toward the center + tangential momentum
    const nx = -Math.cos(player.angle);
    const ny = -Math.sin(player.angle);
    const tx = -Math.sin(player.angle);
    const ty = Math.cos(player.angle);

    const launchSpeed = 390;
    const tangentSpeed = (player.angVel + ringSpeed) * r * 0.55;

    player.vx = nx * launchSpeed + tx * tangentSpeed;
    player.vy = ny * launchSpeed + ty * tangentSpeed;

    spawnParticles(player.x, player.y, '#38e8ff', 14, 160);
    audio.jump();
  }

  function damagePlayer(amount) {
    if (player.invuln > 0) return;
    if (player.shieldTime > 0) {
      player.shieldTime = 0;
      player.invuln = 1.0;
      triggerShake(6, 0.2);
      audio.hit();
      return;
    }
    player.hull = Math.max(0, player.hull - amount);
    player.invuln = 1.1;
    combo = 1;
    triggerShake(10, 0.3);
    audio.hit();

    if (player.hull <= 0) {
      endGame();
    }
  }

  function endGame() {
    state = 'GAMEOVER';
    if (score > highScore) {
      highScore = Math.floor(score);
      localStorage.setItem('eclipse_centrifuge_best', String(highScore));
    }
    finalScore.textContent = Math.floor(score);
    finalBest.textContent = highScore;
    finalRpm.textContent = Math.round(peakRpm);
    hud.classList.add('hidden');
    gameOverScreen.classList.remove('hidden');
  }

  function updateHUD() {
    scoreVal.textContent = Math.floor(score);
    comboVal.textContent = `x${combo}`;
    const rpm = Math.round((ringSpeed * 60) / (Math.PI * 2) * 2.2);
    if (rpm > peakRpm) peakRpm = rpm;
    rpmVal.textContent = rpm;
    bestVal.textContent = Math.max(highScore, Math.floor(score));
    hullBar.style.width = `${(player.hull / player.maxHull) * 100}%`;
    boostBar.style.width = `${(player.boost / player.maxBoost) * 100}%`;
  }

  function update(dt) {
    if (state !== 'PLAYING') return;

    elapsed += dt;
    ringSpeed = 0.55 + Math.min(1.6, elapsed * 0.015);
    ringAngle += ringSpeed * dt;

    if (shakeTime > 0) shakeTime -= dt;
    if (player.invuln > 0) player.invuln -= dt;
    if (player.shieldTime > 0) player.shieldTime -= dt;
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 1;
    }

    // Boost logic
    const wantBoost = keys['ShiftLeft'] || keys['ShiftRight'];
    if (wantBoost && player.boost > 2) {
      player.boosting = true;
      player.boost = Math.max(0, player.boost - 32 * dt);
      if (Math.random() < 0.35) audio.boost();
    } else {
      player.boosting = false;
      player.boost = Math.min(player.maxBoost, player.boost + 10 * dt);
    }

    const driveInput = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) -
                       (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);

    if (player.onWall) {
      const accel = (player.boosting ? 5.2 : 3.2);
      player.angVel += driveInput * accel * dt;
      player.angVel *= Math.pow(0.08, dt); // friction
      player.angle += (player.angVel + ringSpeed * 0.35) * dt;

      const r = ringRadius - 16;
      player.x = cx + Math.cos(player.angle) * r;
      player.y = cy + Math.sin(player.angle) * r;

      score += dt * (12 + ringSpeed * 10) * (player.boosting ? 1.5 : 1);
    } else {
      // Airborne in zero-G core with slight centrifugal pull outward
      const dx = player.x - cx;
      const dy = player.y - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;

      // Mild outward centrifugal drift
      const pull = 120;
      player.vx += nx * pull * dt;
      player.vy += ny * pull * dt;

      // Air steering
      if (driveInput !== 0) {
        const tx = -ny;
        const ty = nx;
        player.vx += tx * driveInput * 220 * dt;
        player.vy += ty * driveInput * 220 * dt;
      }

      player.x += player.vx * dt;
      player.y += player.vy * dt;

      // Check landing back on inner wall
      if (dist >= ringRadius - 16) {
        player.onWall = true;
        player.angle = Math.atan2(dy, dx);
        player.angVel = 0;
        player.x = cx + Math.cos(player.angle) * (ringRadius - 16);
        player.y = cy + Math.sin(player.angle) * (ringRadius - 16);
        spawnParticles(player.x, player.y, '#ffbe3b', 10, 120);
        audio.land();
      }
    }

    // Trail
    player.trail.push({ x: player.x, y: player.y, life: 0.25 });
    for (let i = player.trail.length - 1; i >= 0; i--) {
      player.trail[i].life -= dt;
      if (player.trail[i].life <= 0) player.trail.splice(i, 1);
    }

    // Spawners
    spawnOrbTimer -= dt;
    if (spawnOrbTimer <= 0 && orbs.length < 8) {
      spawnOrb();
      spawnOrbTimer = 0.8 + Math.random() * 0.7;
    }

    spawnHazardTimer -= dt;
    if (spawnHazardTimer <= 0) {
      spawnHazard();
      spawnHazardTimer = Math.max(0.75, 2.2 - elapsed * 0.02);
    }

    // Orbs collision
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      o.pulse += dt * 4;
      const dist = Math.hypot(player.x - o.x, player.y - o.y);
      if (dist < o.radius + 16) {
        if (o.type === 'shield') {
          player.shieldTime = 6;
          spawnParticles(o.x, o.y, '#38e8ff', 16, 150);
          audio.shield();
        } else {
          score += 50 * combo;
          combo = Math.min(8, combo + 1);
          comboTimer = 4.0;
          player.boost = Math.min(player.maxBoost, player.boost + 20);
          spawnParticles(o.x, o.y, '#ffbe3b', 14, 150);
          audio.orb();
        }
        orbs.splice(i, 1);
      }
    }

    // Hazards update & collision
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      if (h.type === 'barrier') {
        h.life -= dt;
        const worldAngle = h.localAngle + ringAngle;
        const bx = cx + Math.cos(worldAngle) * (ringRadius - h.height * 0.5);
        const by = cy + Math.sin(worldAngle) * (ringRadius - h.height * 0.5);
        if (Math.hypot(player.x - bx, player.y - by) < 22) {
          if (player.boosting) {
            spawnParticles(bx, by, '#ff4d6d', 18, 180);
            score += 75;
            hazards.splice(i, 1);
            continue;
          } else {
            damagePlayer(25);
            spawnParticles(bx, by, '#ff4d6d', 18, 180);
            hazards.splice(i, 1);
            continue;
          }
        }
        if (h.life <= 0) hazards.splice(i, 1);
      } else {
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.rot += h.rotSpeed * dt;
        if (Math.hypot(player.x - h.x, player.y - h.y) < h.radius + 13) {
          if (player.boosting) {
            spawnParticles(h.x, h.y, '#ff4d6d', 20, 190);
            score += 100;
            hazards.splice(i, 1);
            continue;
          } else {
            damagePlayer(30);
            spawnParticles(h.x, h.y, '#ff4d6d', 20, 190);
            hazards.splice(i, 1);
            continue;
          }
        }
        if (Math.hypot(h.x - cx, h.y - cy) > ringRadius + 120) {
          hazards.splice(i, 1);
        }
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    updateHUD();
  }

  function draw() {
    ctx.save();
    ctx.fillStyle = '#05060b';
    ctx.fillRect(0, 0, width, height);

    if (shakeTime > 0) {
      ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
    }

    // Stars
    for (const s of stars) {
      const a = s.alpha * (0.65 + 0.35 * Math.sin(elapsed * s.twinkle));
      ctx.fillStyle = `rgba(210, 230, 255, ${a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Solar Eclipse in the center
    const sunR = ringRadius * 0.24;
    const coronaGrad = ctx.createRadialGradient(cx, cy, sunR * 0.85, cx, cy, sunR * 2.5);
    coronaGrad.addColorStop(0, 'rgba(255, 190, 59, 0.55)');
    coronaGrad.addColorStop(0.4, 'rgba(255, 110, 40, 0.16)');
    coronaGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = coronaGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, sunR * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Moon disc blocking the sun
    ctx.fillStyle = '#06070c';
    ctx.beginPath();
    ctx.arc(cx, cy, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 210, 120, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Centrifuge Outer Ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ringAngle);

    // Track glow
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.22)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius + 4, 0, Math.PI * 2);
    ctx.stroke();

    // Main metallic ring
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Rotating centrifuge spokes / markers
    const numMarkers = 16;
    for (let i = 0; i < numMarkers; i++) {
      const a = (i / numMarkers) * Math.PI * 2;
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(255, 190, 59, 0.55)' : 'rgba(56, 232, 255, 0.28)';
      ctx.lineWidth = i % 4 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * ringRadius, Math.sin(a) * ringRadius);
      ctx.lineTo(Math.cos(a) * (ringRadius + 14), Math.sin(a) * (ringRadius + 14));
      ctx.stroke();
    }
    ctx.restore();

    // Orbs
    for (const o of orbs) {
      const r = o.radius + Math.sin(o.pulse) * 2;
      ctx.fillStyle = o.type === 'shield' ? '#38e8ff' : '#ffbe3b';
      ctx.shadowColor = o.type === 'shield' ? '#38e8ff' : '#ffbe3b';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(o.x, o.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Hazards
    for (const h of hazards) {
      if (h.type === 'barrier') {
        const worldAngle = h.localAngle + ringAngle;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(worldAngle);
        ctx.fillStyle = '#ff4d6d';
        ctx.shadowColor = '#ff4d6d';
        ctx.shadowBlur = 12;
        ctx.fillRect(ringRadius - h.height, -h.width / 2, h.height, h.width);
        ctx.shadowBlur = 0;
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.rotate(h.rot);
        ctx.fillStyle = '#ff4d6d';
        ctx.strokeStyle = '#ff9ebb';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const rad = h.radius * (i % 2 === 0 ? 1 : 0.72);
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Player Trail
    for (const t of player.trail) {
      const alpha = (t.life / 0.25) * 0.45;
      ctx.fillStyle = player.boosting
        ? `rgba(255, 190, 59, ${alpha})`
        : `rgba(56, 232, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player Vehicle
    if (state === 'PLAYING' || state === 'PAUSED') {
      const blink = player.invuln > 0 && Math.floor(elapsed * 16) % 2 === 0;
      if (!blink) {
        ctx.save();
        ctx.translate(player.x, player.y);
        const rot = player.onWall
          ? player.angle - Math.PI / 2
          : Math.atan2(player.vy, player.vx);
        ctx.rotate(rot);

        // Shield bubble
        if (player.shieldTime > 0) {
          ctx.strokeStyle = 'rgba(56, 232, 255, 0.8)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, 20, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Vehicle body
        ctx.fillStyle = player.boosting ? '#ffbe3b' : '#38e8ff';
        ctx.shadowColor = player.boosting ? '#ffbe3b' : '#38e8ff';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(-11, -9);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-11, 9);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.restore();
      }
    }

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // Input Listeners
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if ((e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') && state === 'PLAYING') {
      e.preventDefault();
      jumpAcrossCore();
    }
    if ((e.code === 'KeyP' || e.code === 'Escape') && (state === 'PLAYING' || state === 'PAUSED')) {
      togglePause();
    }
    if (e.code === 'KeyM') {
      toggleMute();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  function startGame() {
    audio.init();
    resetGame();
    state = 'PLAYING';
    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    hud.classList.remove('hidden');
  }

  function togglePause() {
    if (state === 'PLAYING') {
      state = 'PAUSED';
      pauseScreen.classList.remove('hidden');
    } else if (state === 'PAUSED') {
      state = 'PLAYING';
      pauseScreen.classList.add('hidden');
    }
  }

  function toggleMute() {
    audio.muted = !audio.muted;
    muteBtn.textContent = audio.muted ? '🔇' : '🔊';
    if (startMuteIcon && startMuteLabel && startMuteBtn) {
      startMuteIcon.textContent = audio.muted ? '🔇' : '🔊';
      startMuteLabel.textContent = audio.muted ? 'SOUND OFF' : 'SOUND ON';
      startMuteBtn.classList.toggle('muted', audio.muted);
    }
  }

  startBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', startGame);
  restartFromPauseBtn.addEventListener('click', startGame);
  resumeBtn.addEventListener('click', togglePause);
  pauseBtn.addEventListener('click', togglePause);
  muteBtn.addEventListener('click', toggleMute);
  if (startMuteBtn) startMuteBtn.addEventListener('click', toggleMute);

  window.addEventListener('resize', resize);
  resize();
  bestVal.textContent = highScore;
  requestAnimationFrame(loop);
})();

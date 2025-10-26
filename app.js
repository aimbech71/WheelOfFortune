// ---- Config & State -------------------------------------------------------
const canvas = document.getElementById('wheel');
const ctx = canvas.getContext('2d');
const spinBtn = document.getElementById('spinBtn');
const loadBtn = document.getElementById('loadConfigBtn');
const exportBtn = document.getElementById('exportConfigBtn');
const fileInput = document.getElementById('fileInput');
const configInput = document.getElementById('configInput');
const removeWinnerChk = document.getElementById('removeWinnerChk');
const confettiChk = document.getElementById('confettiChk');
const resultEl = document.getElementById('result');

let config = null;
let items = [];
let rotation = -Math.PI / 2; // 12 o'clock pointer
let spinning = false;
let spinStart = 0;
let spinDuration = 0;
let startAngle = 0;
let targetAngle = 0;
let winningIndex = -1;

// Default palette
const PALETTE = [
  '#7AD0FF', '#B8FFA1', '#FFD37A', '#FF9AA2',
  '#C7AEFF', '#8EE3F5', '#FFDAC1', '#E2F0CB',
  '#FFB7B2', '#B5EAD7', '#C6D8FF', '#F7D6E0'
];

// Default configuration
const defaultConfig = {
  title: "Sample Wheel",
  items: [
    { label: "Option A" },
    { label: "Option B" },
    { label: "Option C" },
    { label: "Option D" },
    { label: "Option E" },
    { label: "Option F" }
  ]
};

// Load default config into textarea
configInput.value = `# You can use YAML or JSON
title: Sample Wheel
items:
  - label: Option A
  - label: Option B
  - label: Option C
  - label: Option D
  - label: Option E
  - label: Option F
`;

// ---- Helpers ---------------------------------------------------------------
function parseConfig(text) {
  text = text.trim();
  if (!text) return JSON.parse(JSON.stringify(defaultConfig));
  try {
    // Try JSON first
    return JSON.parse(text);
  } catch (e) {
    // Then YAML
    try {
      return jsyaml.load(text);
    } catch (y) {
      throw new Error("Config is neither valid JSON nor valid YAML.");
    }
  }
}

function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems)) throw new Error("`items` must be an array.");
  const out = [];
  rawItems.forEach((it, i) => {
    if (!it) return;
    if (typeof it === 'string') {
      out.push({ label: it, weight: 1, color: PALETTE[i % PALETTE.length] });
    } else if (typeof it === 'object') {
      const label = String(it.label ?? `Item ${i+1}`);
      const weight = Number(it.weight ?? 1);
      const color = String(it.color ?? PALETTE[i % PALETTE.length]);
      if (!(weight > 0)) throw new Error("Item weights must be positive numbers.");
      out.push({ label, weight, color });
    }
  });
  if (out.length < 2) throw new Error("Provide at least two items.");
  return out;
}

function totalWeight(items) {
  return items.reduce((s, it) => s + (it.weight || 1), 0);
}

function pickWeightedIndex(items) {
  const tw = totalWeight(items);
  let r = Math.random() * tw;
  for (let i = 0; i < items.length; i++) {
    r -= (items[i].weight || 1);
    if (r <= 0) return i;
  }
  return items.length - 1;
}

// Easing: easeOutCubic
function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

// Convert degrees to radians
const deg = d => (d * Math.PI) / 180;

// ---- Drawing ---------------------------------------------------------------
function drawWheel() {
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(cx, cy) - 8;

  ctx.clearRect(0, 0, w, h);

  if (!items.length) return;

  const arc = (Math.PI * 2) / items.length;

  // Segments
  for (let i = 0; i < items.length; i++) {
    const start = rotation + i * arc;
    const end = start + arc;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, start, end);
    ctx.closePath();
    ctx.fillStyle = items[i].color || PALETTE[i % PALETTE.length];
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.08)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Text
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(start + arc / 2);
    ctx.textAlign = "right";
    ctx.fillStyle = "#0b1220";
    ctx.font = "bold 18px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto";
    const text = items[i].label;
    const maxWidth = r - 22;
    drawWrappedText(ctx, text, maxWidth);
    ctx.restore();
  }

  // Center circle
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.fillStyle = "#0e1629";
  ctx.fill();
  ctx.strokeStyle = "#223054";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Title
  if (config?.title) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = "#8ec5ff";
    ctx.font = "600 14px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto";
    ctx.textAlign = "center";
    ctx.fillText(config.title, 0, 5);
    ctx.restore();
  }
}

// draw wrapped text along radial right-aligned
function drawWrappedText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  for (let w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);

  const lineHeight = 20;
  const totalH = lines.length * lineHeight;
  const startY = totalH / -2 + 6;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], Math.min(maxWidth, 240), startY + i * lineHeight);
  }
}

// ---- Spin Logic ------------------------------------------------------------
function computeTargetForWinner(index) {
  const arc = (Math.PI * 2) / items.length;
  const segmentCenter = index * arc + arc / 2;
  // We want (rotation % 2π) + segmentCenter == -90° (pointer)
  // So target rotation = -90° - segmentCenter + k*2π
  const pointerAngle = -Math.PI / 2;
  let base = pointerAngle - segmentCenter;
  // add extra rotations for effect
  const extraTurns = 4 + Math.floor(Math.random() * 2); // 4–5 turns
  base += extraTurns * Math.PI * 2;
  return base;
}

function spin() {
  if (spinning || items.length < 2) return;
  winningIndex = pickWeightedIndex(items);
  startAngle = rotation;
  targetAngle = computeTargetForWinner(winningIndex);
  spinDuration = 3500 + Math.random() * 1200; // ms
  spinStart = performance.now();
  spinning = true;
  resultEl.textContent = "Spinning…";
  requestAnimationFrame(tick);
}

function tick(now) {
  const t = Math.min(1, (now - spinStart) / spinDuration);
  const eased = easeOutCubic(t);
  rotation = startAngle + (targetAngle - startAngle) * eased;
  drawWheel();
  if (t < 1) {
    requestAnimationFrame(tick);
  } else {
    spinning = false;
    const winner = items[winningIndex];
    resultEl.textContent = `Winner: ${winner.label}`;
    if (confettiChk.checked) launchConfetti();
    if (removeWinnerChk.checked) {
      items.splice(winningIndex, 1);
      if (items.length < 2) {
        resultEl.textContent += " — no more spins (need ≥ 2 items).";
      }
      // Recompute rotation so visual doesn't jump
      rotation = rotation % (Math.PI * 2);
      drawWheel();
      // update textarea to reflect removal
      config.items = items.map(it => ({ label: it.label, weight: it.weight, color: it.color }));
      configInput.value = toYAML(config);
    }
  }
}

// ---- Confetti (simple) -----------------------------------------------------
function launchConfetti() {
  // Tiny inline confetti without deps
  const n = 120;
  const particles = [];
  const cw = canvas.width, ch = canvas.height;
  for (let i = 0; i < n; i++) {
    particles.push({
      x: Math.random() * cw,
      y: -10,
      vx: (Math.random() - 0.5) * 2,
      vy: 2 + Math.random() * 2,
      life: 60 + Math.random() * 40,
      color: PALETTE[i % PALETTE.length]
    });
  }
  const overlay = document.createElement('canvas');
  overlay.width = cw; overlay.height = ch;
  overlay.style.position = 'absolute';
  overlay.style.left = '0';
  overlay.style.top = '0';
  overlay.style.pointerEvents = 'none';
  document.querySelector('.canvas-wrap').appendChild(overlay);
  const octx = overlay.getContext('2d');

  let frames = 0;
  const confettiAnim = () => {
    octx.clearRect(0,0,cw,ch);
    particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.02;
      p.life--;
      octx.fillStyle = p.color;
      octx.fillRect(p.x, p.y, 4, 8);
    });
    frames++;
    if (frames < 120) {
      requestAnimationFrame(confettiAnim);
    } else {
      overlay.remove();
    }
  };
  confettiAnim();
}

// ---- Import/Export ---------------------------------------------------------
function toYAML(obj) {
  try {
    return jsyaml.dump(obj, { noRefs: true, lineWidth: 100 });
  } catch {
    return JSON.stringify(obj, null, 2);
  }
}

function loadConfigFromText() {
  const cfg = parseConfig(configInput.value);
  if (!cfg.items) throw new Error("Config must include an `items` array.");
  config = cfg;
  items = normalizeItems(cfg.items);
  resultEl.textContent = "";
  drawWheel();
}

function exportCurrentConfig() {
  const blob = new Blob([configInput.value], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (config?.title ? config.title.toLowerCase().replace(/\s+/g,'-') : "wheel-config") + ".yaml";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// File upload
fileInput.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  const text = await f.text();
  configInput.value = text;
  try {
    loadConfigFromText();
  } catch (err) {
    resultEl.textContent = err.message;
  }
});

// ---- Wire up ---------------------------------------------------------------
loadBtn.addEventListener('click', () => {
  try {
    loadConfigFromText();
  } catch (err) {
    resultEl.textContent = err.message;
  }
});

exportBtn.addEventListener('click', exportCurrentConfig);
spinBtn.addEventListener('click', spin);

// Initialize
try {
  loadConfigFromText();
} catch (e) {
  console.error(e);
  items = normalizeItems(defaultConfig.items);
  drawWheel();
}

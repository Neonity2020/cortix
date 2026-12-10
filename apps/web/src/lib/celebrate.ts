/**
 * Pure JS high-DPI Canvas celebratory confetti & sparkle burst for task completion.
 * Zero external dependencies; auto-mounts a shared pointer-events-none overlay canvas
 * while particles are active and cleans it up cleanly when finished.
 */

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  shape: 'ribbon' | 'dot' | 'star';
  rotation: number;
  rotationSpeed: number;
  tiltPhase: number;
  tiltSpeed: number;
  life: number;
  maxLife: number;
}

interface RippleRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

const CELEBRATION_COLORS = [
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#38BDF8', // Sky
  '#F472B6', // Pink
  '#A78BFA', // Violet
  '#34D399', // Mint
  '#FBBF24', // Gold
];

let overlayCanvas: HTMLCanvasElement | null = null;
let overlayCtx: CanvasRenderingContext2D | null = null;
let particles: ConfettiParticle[] = [];
let rings: RippleRing[] = [];
let rafId: number | null = null;
let lastFrameTime = 0;

function ensureOverlayCanvas(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;

  if (!overlayCanvas) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('data-cortix-celebration', 'true');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.position = 'fixed';
    canvas.style.inset = '0';
    canvas.style.width = '100vw';
    canvas.style.height = '100vh';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '9999';
    document.body.appendChild(canvas);
    overlayCanvas = canvas;
    overlayCtx = canvas.getContext('2d');
  }

  if (overlayCanvas.width !== Math.floor(width * dpr) || overlayCanvas.height !== Math.floor(height * dpr)) {
    overlayCanvas.width = Math.floor(width * dpr);
    overlayCanvas.height = Math.floor(height * dpr);
  }

  if (overlayCtx) {
    overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return overlayCtx;
}

function cleanupOverlayCanvas(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (overlayCanvas) {
    overlayCanvas.remove();
    overlayCanvas = null;
    overlayCtx = null;
  }
  lastFrameTime = 0;
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  radius: number,
): void {
  const inner = radius * 0.42;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? radius : inner;
    const angle = (i * Math.PI) / 4;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function tick(now: number): void {
  const ctx = ensureOverlayCanvas();
  if (!ctx || !overlayCanvas) {
    cleanupOverlayCanvas();
    return;
  }

  const dt = lastFrameTime ? Math.min((now - lastFrameTime) / 1000, 0.05) : 1 / 60;
  lastFrameTime = now;

  const width = window.innerWidth;
  const height = window.innerHeight;
  ctx.clearRect(0, 0, width, height);

  // 1. Expanding celebratory rings
  const nextRings: RippleRing[] = [];
  for (const ring of rings) {
    ring.life += dt;
    if (ring.life >= ring.maxLife) continue;
    const progress = ring.life / ring.maxLife;
    const eased = 1 - (1 - progress) * (1 - progress);
    ring.radius = 6 + (ring.maxRadius - 6) * eased;
    const alpha = Math.max(0, (1 - progress) * 0.65);

    ctx.save();
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(1, 2.5 * (1 - progress));
    ctx.stroke();
    ctx.restore();
    nextRings.push(ring);
  }
  rings = nextRings;

  // 2. Confetti ribbons, dots, and sparkles
  const gravity = 460; // px/s^2
  const drag = Math.pow(0.92, dt * 60);
  const nextParticles: ConfettiParticle[] = [];

  for (const p of particles) {
    p.life += dt;
    if (p.life >= p.maxLife) continue;

    p.vx *= drag;
    p.vy = p.vy * drag + gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rotation += p.rotationSpeed * dt;
    p.tiltPhase += p.tiltSpeed * dt;

    const progress = p.life / p.maxLife;
    const alpha = progress < 0.65 ? 1 : Math.max(0, 1 - (progress - 0.65) / 0.35);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;

    if (p.shape === 'ribbon') {
      const flutter = Math.max(0.22, Math.abs(Math.cos(p.tiltPhase)));
      ctx.fillRect(-p.size * 0.65, -p.size * 0.3 * flutter, p.size * 1.3, p.size * 0.6 * flutter);
    } else if (p.shape === 'star') {
      drawFourPointStar(ctx, p.size * 0.72);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    nextParticles.push(p);
  }
  particles = nextParticles;

  if (particles.length > 0 || rings.length > 0) {
    rafId = requestAnimationFrame(tick);
  } else {
    cleanupOverlayCanvas();
  }
}

/**
 * Triggers a celebratory burst originating from the given element (or viewport coordinates).
 */
export function triggerTaskCelebration(anchor?: HTMLElement | { x: number; y: number }): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;

  if (anchor instanceof HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }
  } else if (anchor) {
    x = anchor.x;
    y = anchor.y;
  }

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  rings.push({
    x,
    y,
    radius: 6,
    maxRadius: prefersReducedMotion ? 22 : 30,
    color: '#10B981',
    life: 0,
    maxLife: 0.42,
  });

  if (!prefersReducedMotion) {
    const count = 26;
    for (let i = 0; i < count; i += 1) {
      // Spread 360° with an upward fountain bias
      const baseAngle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 95 + Math.random() * 175;
      const vx = Math.cos(baseAngle) * speed;
      const vy = Math.sin(baseAngle) * speed - 75;
      const shapeRoll = Math.random();
      const shape: ConfettiParticle['shape'] =
        shapeRoll < 0.55 ? 'ribbon' : shapeRoll < 0.8 ? 'dot' : 'star';

      particles.push({
        x,
        y,
        vx,
        vy,
        size: 4 + Math.random() * 3.5,
        color: CELEBRATION_COLORS[i % CELEBRATION_COLORS.length]!,
        shape,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 11,
        tiltPhase: Math.random() * Math.PI * 2,
        tiltSpeed: 7 + Math.random() * 8,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.35,
      });
    }
  }

  if (rafId === null) {
    lastFrameTime = 0;
    rafId = requestAnimationFrame(tick);
  }
}

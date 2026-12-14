type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string };
type TextStyle = "score" | "banner";
const FX = {
  capacity: 400, textLimit: 16, textMs: 850, drift: 44, particleGravity: 160,
  particleSize: 4, minimumLife: 0.25, lifeVariance: 0.35, minBurstSpeed: 0.3,
  maxStopMs: 120, minTimeScale: 0.1, slowRecoveryMs: 180, flashOpacity: 0.5,
};

export function createJuice({ shakeEnabled, motion, vibration }: {
  shakeEnabled: () => boolean; motion: boolean; vibration: () => boolean;
}) {
  const pool: Particle[] = Array.from({ length: FX.capacity }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "" }));
  const labels: { x: number; y: number; value: string; style: TextStyle; life: number }[] = [];
  let cursor = 0, stop = 0, elapsed = 0, shakeMs = 0, shakeDuration = 1, amplitude = 0;
  let slowMs = 0, slowScale = 1;
  let fadeMs = 0, fadeDuration = 1, fadeX = 0, fadeY = 0, radial = false;
  const random = Math.random;
  const api = {
    shake(intensity: number, durationMs: number) {
      if (!motion || !shakeEnabled()) return;
      amplitude = intensity;
      shakeDuration = shakeMs = Math.max(1, durationMs);
    },
    hitStop(ms: number) { if (motion) stop = Math.max(stop, Math.min(ms, FX.maxStopMs)); },
    slowMo(scale: number, durationMs: number) {
      if (motion) { slowScale = Math.max(FX.minTimeScale, Math.min(1, scale)); slowMs = durationMs + FX.slowRecoveryMs; }
    },
    vibrate(pattern: number | number[]) {
      if (vibration() && typeof navigator !== "undefined") navigator.vibrate?.(pattern);
    },
    flash(ms: number, x?: number, y?: number) {
      if (!motion) return;
      fadeDuration = fadeMs = Math.max(1, ms);
      radial = x !== undefined && y !== undefined;
      fadeX = x ?? 0;
      fadeY = y ?? 0;
    },
    floatText(x: number, y: number, text: string, style: TextStyle = "score") {
      if (labels.length === FX.textLimit) labels.shift();
      labels.push({ x, y, value: text, style, life: FX.textMs });
    },
    burst(x: number, y: number, color: string, count: number, speed: number) {
      if (!motion) return;
      for (let i = 0; i < Math.min(count, pool.length); i++) {
        const particle = pool[cursor++ % pool.length];
        const angle = random() * Math.PI * 2;
        const velocity = speed * (FX.minBurstSpeed + random() * (1 - FX.minBurstSpeed));
        particle.x = x;
        particle.y = y;
        particle.vx = Math.cos(angle) * velocity;
        particle.vy = Math.sin(angle) * velocity;
        particle.life = FX.minimumLife + random() * FX.lifeVariance;
        particle.color = color;
      }
    },
  };
  return {
    api,
    get stopped() { return stop > 0; },
    advance(dt: number) {
      const ms = dt * 1000;
      elapsed += ms;
      const available = Math.max(0, ms - stop);
      stop = Math.max(0, stop - ms);
      slowMs = Math.max(0, slowMs - available);
      fadeMs = Math.max(0, fadeMs - ms);
      shakeMs = Math.max(0, shakeMs - ms);
      for (const particle of pool) {
        if (particle.life <= 0) continue;
        particle.life -= dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vy += FX.particleGravity * dt;
      }
      for (let i = labels.length - 1; i >= 0; i--) {
        labels[i].life -= ms;
        if (labels[i].life <= 0) labels.splice(i, 1);
      }
      return (available / 1000) * (1 - (1 - slowScale) * Math.min(1, slowMs / FX.slowRecoveryMs));
    },
    transform(ctx: CanvasRenderingContext2D) {
      if (shakeMs > 0 && shakeEnabled()) {
        const size = amplitude * shakeMs / shakeDuration;
        ctx.translate(size * Math.sin(elapsed * 0.13), size * Math.cos(elapsed * 0.17));
      }
    },
    draw(ctx: CanvasRenderingContext2D, width: number, height: number) {
      ctx.save();
      for (const particle of pool) {
        if (particle.life <= 0) continue;
        ctx.fillStyle = particle.color;
        ctx.globalAlpha = Math.min(1, particle.life * 3);
        ctx.fillRect(particle.x, particle.y, FX.particleSize, FX.particleSize);
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const label of labels) {
        const progress = 1 - label.life / FX.textMs;
        ctx.globalAlpha = motion ? Math.min(1, 2 - progress * 2) : 1;
        ctx.font = label.style === "banner" ? "bold 42px serif" : "bold 20px monospace";
        ctx.fillStyle = label.style === "banner" ? "#ec7863" : "#f2ede4";
        ctx.strokeStyle = "#151311";
        ctx.lineWidth = 3;
        const y = label.y - (motion ? FX.drift * progress : 0);
        ctx.strokeText(label.value, label.x, y, width * 0.9);
        ctx.fillText(label.value, label.x, y, width * 0.9);
      }
      if (fadeMs > 0) {
        ctx.globalAlpha = FX.flashOpacity * fadeMs / fadeDuration;
        ctx.fillStyle = "#fff";
        if (radial) {
          ctx.beginPath();
          ctx.arc(fadeX, fadeY, Math.hypot(width, height) * (1 - fadeMs / fadeDuration), 0, Math.PI * 2);
          ctx.fill();
        } else ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();
    },
  };
}

export type Juice = ReturnType<typeof createJuice>["api"];

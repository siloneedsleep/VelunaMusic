export class PopupProgressMotion {
  value = 0;
  velocity = 0;
  private valid = false;

  reset(target: number): void {
    this.value = Math.min(1, Math.max(0, target));
    this.velocity = 0;
    this.valid = true;
  }

  step(targetRaw: number, dtRaw: number): void {
    const target = Math.min(1, Math.max(0, targetRaw));
    if (!this.valid) {
      this.reset(target);
      return;
    }
    const dt = Math.min(0.05, Math.max(0, dtRaw));
    const omega = 42.0;
    const offset = this.value - target;
    const c = this.velocity + omega * offset;
    const decay = Math.exp(-omega * dt);
    const next = target + (offset + c * dt) * decay;
    this.velocity = (this.velocity - omega * c * dt) * decay;
    const lo = Math.min(this.value, target);
    const hi = Math.max(this.value, target);
    const bounded = Math.min(hi, Math.max(lo, next));
    if (bounded !== next) this.velocity = 0;
    this.value = bounded;
    if (Math.abs(this.value - target) < 0.00001 && Math.abs(this.velocity) < 0.0005) {
      this.reset(target);
    }
  }
}

export class PopupCometSpeedMotion {
  aperture = 1;
  settling = false;

  step(velocity: number, dtRaw: number): void {
    const speed = Math.max(0, Math.abs(velocity) - 0.08) / 1.8;
    const target = 1.0 - (0.84 * speed) / (1.0 + speed);
    const tau = target < this.aperture ? 0.035 : 0.12;
    const blend = 1.0 - Math.exp(-Math.min(0.05, Math.max(0, dtRaw)) / tau);
    this.aperture += (target - this.aperture) * blend;
    if (Math.abs(this.aperture - target) < 0.0001) this.aperture = target;
    this.settling = Math.abs(this.aperture - target) > 0.005;
  }
}

export function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

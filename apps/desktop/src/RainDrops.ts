// CSS-pixel coordinates on a vertical pane. Each bead is pinned until it gets
// heavy enough to slide. Volume, rather than radius, adds on contact.
type Drop = {
  x: number;
  y: number;
  radius: number;
  speed: number;
  phase: number;
  age: number;
  lifetime: number;
  trail: number;
};

export const dropLimit = 2400;
// A bounded second set of points traces the thin wet channel left by each runner.
export const vertexLimit = dropLimit + 1200;

export function mergeRadius(a: number, b: number) {
  return Math.min(8, Math.cbrt(a ** 3 + b ** 3));
}

export function rainDrops(width: number, height: number) {
  let seed = 53819;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const drops: Drop[] = [];
  const vertices = new Float32Array(vertexLimit * 4);
  const area = Math.min(1.6, (width * height) / 1e6);
  let previous: number | undefined;
  let arrivals = 0;

  function add(x: number, y: number, radius: number, lifetime: number, initial = false) {
    // Leave headroom for fresh runners on large displays at maximum intensity.
    if (drops.length >= dropLimit - (radius < 4.4 ? 64 : 0)) return;
    drops.push({
      x,
      y,
      radius,
      lifetime,
      phase: random() * 20,
      speed: 0,
      trail: 0,
      age: initial ? 1 + random() * lifetime * 0.8 : 0,
    });
  }
  function bead(initial: boolean) {
    add(
      random() * width,
      random() * height,
      0.85 + random() ** 2.6 * 2.75,
      15 + random() * 28,
      initial,
    );
  }
  function runner(initial: boolean) {
    add(
      random() * width,
      initial ? random() * height : random() * height * 0.72 - 8,
      4.55 + random() * 1.65,
      22,
      initial,
    );
  }

  function drift(y: number, phase: number) {
    return 0.09 * Math.sin(y * 0.077 + phase) + 0.045 * Math.cos(y * 0.023);
  }
  function advance(dt: number, amount: number) {
    const count = drops.length;
    for (let i = 0; i < count; i++) {
      const d = drops[i];
      d.age += dt;
      if (d.radius < 4.4 || d.age < 0.25) continue;
      // Surface tension makes the leading edge alternately stick and accelerate.
      const slope = Math.sin(d.phase + d.y * 0.035) + 0.55 * Math.sin(d.y * 0.09 + d.phase);
      const target = (d.radius - 3.94) * 43 * Math.max(0.08, 1 + slope * 0.73);
      d.speed += (target - d.speed) * Math.min(1, dt * 7);
      const dy = d.speed * dt;
      d.y += dy;
      d.trail = Math.min(64, d.trail + dy);
      d.x += dy * drift(d.y, d.phase);
      for (let j = 0; j < count; j++) {
        const other = drops[j];
        if (
          i === j ||
          other.radius <= 0 ||
          other.radius > d.radius ||
          Math.abs(d.x - other.x) > d.radius + other.radius
        )
          continue;
        const reach = d.radius + other.radius;
        if ((d.x - other.x) ** 2 + (d.y - other.y) ** 2 > reach * reach) continue;
        d.x += ((other.x - d.x) * 0.28 * other.radius) / d.radius;
        d.radius = mergeRadius(d.radius, other.radius);
        other.radius = 0;
      }
      if (dy > random() * 13) {
        add(d.x + random() - 0.5, d.y - d.radius * 2.6, 0.68 + random() * 1.45, 1.2 + random() * 4);
      }
    }
    let kept = 0;
    for (const d of drops) {
      if (d.radius > 0 && d.y < height + 30 && d.age < d.lifetime) drops[kept++] = d;
    }
    drops.length = kept;
    arrivals += dt * area * (3 + amount * 24);
    while (arrivals >= 1) {
      if (random() < 0.04) runner(false);
      else bead(false);
      arrivals--;
    }
  }

  return (time: number, amount: number, limited: boolean) => {
    if (previous === undefined) {
      for (let i = 0; i < area * (75 + amount * 340); i++) bead(true);
      for (let i = 0; i < area * (1 + amount * 7); i++) runner(true);
    }
    let dt = Math.min(0.3, time - (previous ?? time));
    previous = time;
    while (dt > 0) {
      const step = Math.min(1 / 40, dt);
      advance(step, amount);
      dt -= step;
    }
    let n = 0,
      trails = 0;
    for (const d of drops) {
      if (limited && d.radius < 1.2) continue;
      const fade = Math.min(1, d.age * 4, (d.lifetime - d.age) * 1.5);
      vertices[n++] = d.x;
      vertices[n++] = d.y;
      vertices[n++] = d.radius * fade * (0.54 + 0.65 * amount);
      vertices[n++] = Math.min(1, d.speed / 140);
      if (!limited && d.trail > d.radius) {
        // Integrate the same lateral drift backwards along the trail. Negative
        // speed marks a shallow film rather than another spherical bead.
        let x = d.x;
        for (let offset = 0; offset < d.trail && trails < vertexLimit - dropLimit; offset += 2) {
          const y = d.y - offset;
          x -= 2 * drift(y, d.phase);
          vertices[n++] = x;
          vertices[n++] = y;
          vertices[n++] = d.radius * 0.54 * fade * (1 - offset / d.trail);
          vertices[n++] = -1;
          trails++;
        }
      }
    }
    return vertices.subarray(0, n);
  };
}

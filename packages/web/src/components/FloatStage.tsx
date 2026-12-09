import { useEffect, useMemo, useRef } from "react";
import type { ReactElement, ReactNode } from "react";

export interface Floater {
  key: string;
  figure: string;
  label: string;
  /** What the figure means, in a sentence, shown on hover, focus or tap. */
  hint: string;
  /** Radius in px. Crucial figures get more of it, which is the hierarchy. */
  radius: number;
  /**
   * What the figure is about, carried as the bubble's glow: earning is blue,
   * saving is green, a limit stays neutral, and red is reserved for what the
   * issuer does not publish or does not pay.
   */
  tone: "earn" | "save" | "limit" | "flag";
}

/**
 * The card with its figures floating over it as a live layer.
 *
 * Each bubble drifts, is pulled gently back toward a home position, and bounces
 * off its neighbours. The physics runs outside React: positions live in a ref
 * and every frame writes transforms straight to the DOM, so nothing re-renders
 * at 60fps.
 *
 * Home positions are computed deterministically from the card id, because the
 * prerendered HTML and the hydrating client must produce identical markup. The
 * simulation only starts after mount, and never starts at all under
 * prefers-reduced-motion — the settled layout already has no overlaps.
 */
export function FloatStage({
  items,
  seed,
  children,
}: {
  items: Floater[];
  seed: number;
  children: ReactNode;
}): ReactElement {
  const stageRef = useRef<HTMLElement>(null);
  const nodesRef = useRef<Array<HTMLDivElement | null>>([]);

  const homes = useMemo(() => settle(items, seed), [items, seed]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const wide = window.matchMedia("(min-width: 761px)");

    let raf = 0;
    let running = false;
    let last = 0;
    let W = 0;
    let H = 0;

    interface Body {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      hx: number;
      hy: number;
      node: HTMLDivElement;
    }
    let bodies: Body[] = [];
    // The cursor, as a soft body the bubbles shy away from.
    const pointer = { x: 0, y: 0, active: false };

    const measure = (): void => {
      const rect = stage.getBoundingClientRect();
      const oldW = W;
      const oldH = H;
      W = rect.width;
      H = rect.height;
      if (oldW > 0 && bodies.length > 0) {
        for (const b of bodies) {
          b.x *= W / oldW;
          b.y *= H / oldH;
          b.hx *= W / oldW;
          b.hy *= H / oldH;
        }
      }
    };

    const init = (): void => {
      measure();
      bodies = [];
      items.forEach((item, i) => {
        const node = nodesRef.current[i];
        const home = homes[i];
        if (!node || !home) return;
        bodies.push({
          x: (home.x / REF_W) * W,
          y: (home.y / REF_H) * H,
          vx: 0,
          vy: 0,
          r: item.radius,
          hx: (home.x / REF_W) * W,
          hy: (home.y / REF_H) * H,
          node,
        });
      });
    };

    const tick = (now: number): void => {
      if (!running) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const t = now / 1000;

      // A gentle repulsion around the cursor, fading to nothing at its rim.
      if (pointer.active) {
        const REACH = 150;
        for (const b of bodies) {
          if (isHeld(b.node)) continue;
          const dx = b.x - pointer.x;
          const dy = b.y - pointer.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          if (dist < REACH + b.r) {
            const falloff = 1 - dist / (REACH + b.r);
            b.vx += (dx / dist) * 120 * falloff * dt;
            b.vy += (dy / dist) * 120 * falloff * dt;
          }
        }
      }

      bodies.forEach((b, i) => {
        // A bubble being read stays where it is, or its tooltip slides away.
        if (isHeld(b.node)) {
          b.vx = 0;
          b.vy = 0;
          return;
        }
        // A slow figure-of-eight wander, out of phase per bubble.
        b.vx += Math.sin(t * (0.35 + (i % 5) * 0.07) + i * 1.9) * 14 * dt;
        b.vy += Math.cos(t * (0.29 + (i % 4) * 0.08) + i * 2.6) * 14 * dt;
        // A soft spring home, so the cluster keeps its shape.
        b.vx += (b.hx - b.x) * 1.1 * dt;
        b.vy += (b.hy - b.y) * 1.1 * dt;
        b.vx *= 1 - 0.6 * dt;
        b.vy *= 1 - 0.6 * dt;
        b.x += b.vx * dt * 60;
        b.y += b.vy * dt * 60;
      });

      // The caption keep-out, scaled to the live stage.
      for (const b of bodies) {
        const before = { x: b.x, y: b.y };
        const wasIn = ejectFromKeepout(b, W / REF_W, H / REF_H) < 1;
        if (wasIn) {
          const nx = b.x - before.x;
          const ny = b.y - before.y;
          const nlen = Math.hypot(nx, ny) || 0.001;
          const inward = (b.vx * nx + b.vy * ny) / nlen;
          if (inward < 0) {
            b.vx -= (nx / nlen) * inward * 1.6;
            b.vy -= (ny / nlen) * inward * 1.6;
          }
        }
      }

      // Pairwise collisions: separate, then reflect the approach speed.
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const a = bodies[i]!;
          const b = bodies[j]!;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const min = a.r + b.r + 6;
          if (dist < min) {
            const nx = dx / dist;
            const ny = dy / dist;
            const aHeld = isHeld(a.node);
            const bHeld = isHeld(b.node);
            if (aHeld && bHeld) continue;
            const overlap = min - dist;
            const aShare = aHeld ? 0 : bHeld ? 1 : 0.5;
            a.x -= nx * overlap * aShare;
            a.y -= ny * overlap * aShare;
            b.x += nx * overlap * (1 - aShare);
            b.y += ny * overlap * (1 - aShare);
            const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
            if (approach > 0) {
              const impulse = approach * 0.82;
              a.vx -= impulse * nx;
              a.vy -= impulse * ny;
              b.vx += impulse * nx;
              b.vy += impulse * ny;
            }
          }
        }
      }

      for (const b of bodies) {
        if (b.x < b.r) {
          b.x = b.r;
          b.vx = Math.abs(b.vx) * 0.8;
        }
        if (b.x > W - b.r) {
          b.x = W - b.r;
          b.vx = -Math.abs(b.vx) * 0.8;
        }
        if (b.y < b.r) {
          b.y = b.r;
          b.vy = Math.abs(b.vy) * 0.8;
        }
        if (b.y > H - b.r) {
          b.y = H - b.r;
          b.vy = -Math.abs(b.vy) * 0.8;
        }
        const ox = b.x - b.hx;
        const oy = b.y - b.hy;
        b.node.style.transform = `translate(calc(-50% + ${ox.toFixed(1)}px), calc(-50% + ${oy.toFixed(1)}px))`;
      }

      raf = requestAnimationFrame(tick);
    };

    const start = (): void => {
      if (running || reduced.matches || !wide.matches) return;
      running = true;
      init();
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const stop = (): void => {
      running = false;
      cancelAnimationFrame(raf);
      for (const node of nodesRef.current) {
        if (node) node.style.transform = "";
      }
    };

    const onChange = (): void => {
      stop();
      start();
    };

    const onPointerMove = (e: PointerEvent): void => {
      const rect = stage.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };
    const onPointerLeave = (): void => {
      pointer.active = false;
    };

    const ro = new ResizeObserver(() => {
      if (running) measure();
    });
    ro.observe(stage);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerleave", onPointerLeave);
    reduced.addEventListener("change", onChange);
    wide.addEventListener("change", onChange);
    start();

    return () => {
      stop();
      ro.disconnect();
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerleave", onPointerLeave);
      reduced.removeEventListener("change", onChange);
      wide.removeEventListener("change", onChange);
    };
  }, [items, homes]);

  return (
    <section className="float" ref={stageRef}>
      <div className="float__card">{children}</div>

      {items.map((item, i) => {
        const home = homes[i] ?? { x: REF_W / 2, y: REF_H / 2 };
        const d = item.radius * 2;
        // The figure shrinks to fit its own circle: monospace runs ~0.62em per
        // character, and the usable width of a circle is about 1.5 radii.
        const figureSize = Math.round(
          Math.min(item.radius * 0.34, (item.radius * 2.4) / item.figure.length),
        );
        return (
          <div
            key={item.key}
            ref={(el) => {
              nodesRef.current[i] = el;
            }}
            className={`floater floater--${item.tone}${home.y > REF_H * 0.55 ? " floater--hint-up" : ""}`}
            tabIndex={0}
            aria-describedby={`floater-hint-${i}`}
            style={{
              left: `${((home.x / REF_W) * 100).toFixed(2)}%`,
              top: `${((home.y / REF_H) * 100).toFixed(2)}%`,
              width: `${d}px`,
              height: `${d}px`,
            }}
          >
            <span className="floater__figure" style={{ fontSize: `${figureSize}px` }}>
              {item.figure}
            </span>
            <span className="floater__label">{item.label}</span>
            <span className="floater__hint" role="tooltip" id={`floater-hint-${i}`}>
              {item.hint}
            </span>
          </div>
        );
      })}
    </section>
  );
}

/** Pointed at or focused: the reader is looking at this one. */
function isHeld(node: HTMLElement): boolean {
  return node.matches(":hover, :focus");
}

const REF_W = 1000;
const REF_H = 620;

/*
 * A phantom body over the card's name, so the one line the stage must keep
 * legible never ends up under glass. An ellipse rather than a circle, because
 * a two-line product name is wide and shallow. It repels in the settle pass
 * and stands as an immovable collider in the live simulation.
 */
const KEEPOUT = { x: REF_W / 2, y: 482, rx: 315, ry: 118 };

/**
 * Pushes a body out of the keep-out ellipse, in the ellipse's own scaled
 * space. Returns the fraction of the way in it was, or 1 when clear.
 */
function ejectFromKeepout(
  b: { x: number; y: number; r: number },
  sx: number,
  sy: number,
): number {
  const rx = KEEPOUT.rx * sx + b.r * 0.7;
  const ry = KEEPOUT.ry * sy + b.r * 0.7;
  const dx = b.x - KEEPOUT.x * sx;
  const dy = b.y - KEEPOUT.y * sy;
  const len = Math.hypot(dx / rx, dy / ry) || 0.001;
  if (len >= 1) return 1;
  b.x = KEEPOUT.x * sx + (dx / len) * 1.02;
  b.y = KEEPOUT.y * sy + (dy / len) * 1.02;
  return len;
}

/**
 * Deterministic starting positions: scattered around the centre, then relaxed
 * apart until nothing overlaps. Pure arithmetic, so the server and the client
 * compute byte-identical markup.
 */
function settle(items: Floater[], seed: number): Array<{ x: number; y: number }> {
  const rand = mulberry32(seed || 1);
  const GOLDEN = 2.399963;

  const placed = items.map((item, i) => {
    const angle = i * GOLDEN + rand() * 0.5;
    const reach = 0.3 + 0.2 * ((i * 0.37 + rand() * 0.4) % 1);
    return {
      x: REF_W / 2 + Math.cos(angle) * REF_W * reach,
      y: REF_H / 2 + Math.sin(angle) * REF_H * reach * 1.05,
      r: item.radius,
    };
  });

  for (let pass = 0; pass < 140; pass++) {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]!;
        const b = placed[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const min = a.r + b.r + 10;
        if (dist < min) {
          const push = (min - dist) / 2;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
    for (const p of placed) {
      ejectFromKeepout(p, 1, 1);
      p.x = Math.min(REF_W - p.r, Math.max(p.r, p.x));
      p.y = Math.min(REF_H - p.r, Math.max(p.r, p.y));
    }
  }

  return placed.map((p) => ({ x: p.x, y: p.y }));
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

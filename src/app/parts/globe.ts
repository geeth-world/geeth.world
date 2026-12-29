import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, DestroyRef, ElementRef, inject, input, viewChild } from '@angular/core';

/** A point on the globe, on a unit sphere. */
type Point = [number, number, number];

/** Points spread evenly over a sphere (a Fibonacci lattice). */
function sphere(count: number): Point[] {
  const points: Point[] = [];
  const turn = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    points.push([Math.cos(turn * i) * r, y, Math.sin(turn * i) * r]);
  }
  return points;
}

/**
 * The hero's 3D globe: the geeth.world mark as a world of dots, with apps in orbit that one sign-in reaches.
 * It turns slowly by itself, and faster, nearer and tilted as the page scrolls (`progress`, 0 to 1). Drawn on a
 * canvas in the theme's colours; nothing moves for people who ask for less motion.
 */
@Component({
  selector: 'gw-globe',
  template: `<canvas #canvas aria-hidden="true"></canvas>`,
  styles: `:host { display: block; position: relative; width: 100%; height: 100%; } canvas { width: 100%; height: 100%; display: block; }`,
})
export class Globe {
  /** How far the page has scrolled through the hero, 0 to 1. */
  readonly progress = input(0);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    const [page, ends] = [inject(DOCUMENT), inject(DestroyRef)];
    afterNextRender(() => {
      const window = page.defaultView!;
      const canvas = this.canvas().nativeElement;
      const pen = canvas.getContext('2d');
      if (!pen) return;
      const still = window.matchMedia('(prefers-reduced-motion: reduce)');
      const dots = sphere(1100);
      const apps = Array.from({ length: 7 }, (_, i) => (i / 7) * Math.PI * 2);
      let colours = { dot: '#7b9dff', text: '#e8ebf2', accent: '#7b9dff', mint: '#9fe7c7' };
      const readColours = () => {
        const style = window.getComputedStyle(canvas);
        const value = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
        colours = { dot: value('--accent', colours.dot), text: value('--text', colours.text), accent: value('--accent', colours.accent), mint: '#9fe7c7' };
      };
      readColours();
      // The theme can change while the page is open.
      const watcher = new MutationObserver(readColours);
      watcher.observe(page.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-mode', 'style', 'class'] });

      let frame = 0;
      let size = { w: 0, h: 0, ratio: 1 };
      const fit = () => {
        const box = canvas.getBoundingClientRect();
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        size = { w: box.width, h: box.height, ratio };
        canvas.width = Math.round(box.width * ratio);
        canvas.height = Math.round(box.height * ratio);
      };
      fit();
      const resize = new ResizeObserver(fit);
      resize.observe(canvas);

      const draw = (time: number) => {
        const p = Math.min(1, Math.max(0, this.progress()));
        const { w, h, ratio } = size;
        pen.setTransform(ratio, 0, 0, ratio, 0, 0);
        pen.clearRect(0, 0, w, h);
        const radius = Math.min(w, h) * (0.34 + p * 0.16);
        const [cx, cy] = [w / 2, h / 2 + p * h * 0.04];
        const spin = (still.matches ? 0.6 : time / 9000) + p * 2.4;
        const tilt = 0.42 - p * 0.3;
        const [sinS, cosS, sinT, cosT] = [Math.sin(spin), Math.cos(spin), Math.sin(tilt), Math.cos(tilt)];
        const project = ([x, y, z]: Point, r = radius): [number, number, number] => {
          const x1 = x * cosS - z * sinS;
          const z1 = x * sinS + z * cosS;
          const y1 = y * cosT - z1 * sinT;
          const z2 = y * sinT + z1 * cosT;
          const depth = 2.6 / (2.6 - z2);
          return [cx + x1 * r * depth, cy + y1 * r * depth, z2];
        };

        // Glow behind the globe.
        const glow = pen.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 1.6);
        glow.addColorStop(0, colours.accent);
        glow.addColorStop(1, 'transparent');
        pen.globalAlpha = 0.22;
        pen.fillStyle = glow;
        pen.fillRect(0, 0, w, h);

        // The dots of the world, the far side faint.
        pen.fillStyle = colours.dot;
        for (const dot of dots) {
          const [x, y, z] = project(dot);
          pen.globalAlpha = z > 0 ? 0.35 + z * 0.6 : 0.07 + (1 + z) * 0.08;
          const s = (z > 0 ? 1.5 : 1) * (0.6 + p * 0.5);
          pen.fillRect(x - s / 2, y - s / 2, s, s);
        }

        // The equator, the bar of the G, in the mark's mint.
        pen.globalAlpha = 0.9;
        pen.strokeStyle = colours.mint;
        pen.lineWidth = 2;
        pen.beginPath();
        let first = true;
        for (let a = -0.9; a <= 0.9; a += 0.05) {
          const [x, y] = project([Math.cos(a - spin + Math.PI / 2), 0, Math.sin(a - spin + Math.PI / 2)]);
          if (first) pen.moveTo(x, y);
          else pen.lineTo(x, y);
          first = false;
        }
        pen.stroke();

        // Apps in orbit, joined to the world as the page scrolls: one sign-in for every app.
        const orbit = radius * (1.5 - p * 0.15);
        for (const [i, start] of apps.entries()) {
          const a = start + (still.matches ? 0 : time / 14000) + p * 1.2;
          const point: Point = [Math.cos(a), Math.sin(a * 2 + i) * 0.18, Math.sin(a)];
          const [x, y, z] = project(point, orbit);
          const near = (z + 1) / 2;
          if (p > 0.15) {
            pen.globalAlpha = Math.min(1, (p - 0.15) * 2.5) * (0.15 + near * 0.35);
            pen.strokeStyle = colours.accent;
            pen.lineWidth = 1;
            pen.beginPath();
            pen.moveTo(cx, cy);
            pen.lineTo(x, y);
            pen.stroke();
          }
          pen.globalAlpha = 0.45 + near * 0.55;
          pen.fillStyle = colours.text;
          const s = 3 + near * 4;
          pen.beginPath();
          pen.roundRect(x - s, y - s, s * 2, s * 2, s * 0.6);
          pen.fill();
        }
        pen.globalAlpha = 1;
        if (!still.matches) frame = window.requestAnimationFrame(draw);
      };
      frame = window.requestAnimationFrame(draw);
      // With less motion, draw again only when the scroll changes.
      const redraw = () => still.matches && window.requestAnimationFrame(draw);
      window.addEventListener('scroll', redraw, { passive: true });

      ends.onDestroy(() => {
        window.cancelAnimationFrame(frame);
        window.removeEventListener('scroll', redraw);
        resize.disconnect();
        watcher.disconnect();
      });
    });
  }
}

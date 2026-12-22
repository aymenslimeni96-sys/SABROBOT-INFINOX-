import { useEffect, useRef } from 'react';

function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  angleRadians: number,
) {
  const innerRadius = outerRadius * (Math.sin(Math.PI / 10) / Math.sin((3 * Math.PI) / 10));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRadians);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const theta = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(theta) * r;
    const y = Math.sin(theta) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#FFDE00';
  ctx.fill();
  ctx.restore();
}

function createFlagSourceCanvas(width: number, height: number): HTMLCanvasElement {
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return offscreen;

  // Base crimson silk fabric gradient
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, '#E83015');
  baseGrad.addColorStop(0.5, '#DE2910');
  baseGrad.addColorStop(1, '#BF1F08');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // Soft vertical silk sheen baked inside the fabric so curved edges stay razor-clean
  const sheen = ctx.createLinearGradient(0, 0, 0, height);
  sheen.addColorStop(0, 'rgba(255, 248, 224, 0.16)');
  sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(1, 'rgba(28, 6, 4, 0.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);

  // Official PRC star proportions (30 x 20 grid)
  const ux = width / 30;
  const uy = height / 20;

  const bigX = 5 * ux;
  const bigY = 5 * uy;
  drawFivePointStar(ctx, bigX, bigY, 3 * uy, 0);

  const smallStars: Array<[number, number]> = [
    [10 * ux, 2 * uy],
    [12 * ux, 4 * uy],
    [12 * ux, 7 * uy],
    [10 * ux, 9 * uy],
  ];

  for (const [sx, sy] of smallStars) {
    const angleToBig = Math.atan2(bigY - sy, bigX - sx) + Math.PI / 2;
    drawFivePointStar(ctx, sx, sy, 1 * uy, angleToBig);
  }

  return offscreen;
}

export function ChinaFlagShowcase() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let animId = 0;
    let isVisible = true;
    let flagSource = createFlagSourceCanvas(1080, 720);
    let logicalW = 860;
    let logicalH = 560;

    const updateCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const availW = Math.max(290, Math.min(rect.width, 960));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      // Large prominent 3:2 flag (~half-screen presence) with transparent margin for 3D motion & glow
      const padX = Math.round(availW * 0.035);
      const flagW = Math.round(availW - padX * 2);
      const flagH = Math.round((flagW * 2) / 3);
      const padY = Math.round(flagH * 0.16);

      logicalW = flagW + padX * 2;
      logicalH = flagH + padY * 2;

      canvas.width = Math.round(logicalW * dpr);
      canvas.height = Math.round(logicalH * dpr);
      canvas.style.width = `${logicalW}px`;
      canvas.style.height = `${logicalH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const srcW = Math.max(840, Math.round(flagW * dpr));
      const srcH = Math.round((srcW * 2) / 3);
      if (flagSource.width !== srcW) {
        flagSource = createFlagSourceCanvas(srcW, srcH);
      }
    };

    updateCanvasSize();

    const resizeObserver = new ResizeObserver(() => {
      updateCanvasSize();
    });
    resizeObserver.observe(container);

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    const renderFrame = (timeMs: number) => {
      const t = prefersReducedMotion ? 0 : timeMs * 0.0023;

      ctx.clearRect(0, 0, logicalW, logicalH);

      const padX = Math.round(logicalW * 0.035);
      const flagW = logicalW - padX * 2;
      const flagH = Math.round((flagW * 2) / 3);
      const originY = Math.round((logicalH - flagH) / 2);

      // Soft translucent royal gold & natural ambient ground shadow directly beneath floating cloth
      ctx.save();
      const shadowGrad = ctx.createRadialGradient(
        padX + flagW * 0.52,
        originY + flagH + 18,
        flagW * 0.06,
        padX + flagW * 0.52,
        originY + flagH + 18,
        flagW * 0.5,
      );
      shadowGrad.addColorStop(0, 'rgba(184, 134, 11, 0.18)');
      shadowGrad.addColorStop(0.5, 'rgba(17, 13, 4, 0.07)');
      shadowGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(
        padX + flagW * 0.52,
        originY + flagH + 18,
        flagW * 0.46,
        Math.max(12, flagH * 0.055),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();

      // 3D fabric strip mesh with traveling breeze waves, perspective foreshortening, and silk shading
      const slices = 128;
      const srcSliceW = flagSource.width / slices;
      const baseSliceW = flagW / slices;
      const ampBase = flagH * 0.068;

      let accumX = padX;
      const xs: number[] = new Array(slices + 1);
      const ys: number[] = new Array(slices + 1);
      const zs: number[] = new Array(slices + 1);
      const scales: number[] = new Array(slices + 1);

      for (let i = 0; i <= slices; i++) {
        const u = i / slices;
        // Soft natural wind envelope: gently anchored on hoist, fuller billowing wave across fly end
        const env = 0.12 + 0.88 * Math.pow(u, 1.12);
        const primaryWave = Math.sin(u * 5.8 - t * 1.48);
        const secondaryRipple = Math.sin(u * 10.8 - t * 2.2 + 0.9) * 0.36;
        const microFlutter = Math.cos(u * 16.4 - t * 3.15) * 0.1;

        const z = env * (primaryWave + secondaryRipple + microFlutter);
        const yOff =
          env *
          ampBase *
          (Math.sin(u * 5.4 - t * 1.48 + 0.35) + Math.sin(u * 9.8 - t * 2.25) * 0.3);

        xs[i] = accumX;
        ys[i] = yOff;
        zs[i] = z;
        // 3D depth perspective scaling per slice
        scales[i] = 1 + z * 0.036;

        if (i < slices) {
          const nextU = (i + 1) / slices;
          const nextEnv = 0.12 + 0.88 * Math.pow(nextU, 1.12);
          const nextZ =
            nextEnv *
            (Math.sin(nextU * 5.8 - t * 1.48) +
              Math.sin(nextU * 10.8 - t * 2.2 + 0.9) * 0.36);
          const slope = (nextZ - z) * slices * 0.145;
          const foreshorten = Math.max(0.83, 1 - Math.min(0.17, slope * slope * 0.45));
          accumX += baseSliceW * foreshorten;
        }
      }

      for (let i = 0; i < slices; i++) {
        const sx = i * srcSliceW;
        const dx = xs[i];
        const dw = Math.max(1.2, xs[i + 1] - xs[i] + 0.75);
        const sliceH = flagH * scales[i];
        const dy = originY + ys[i] + (flagH - sliceH) * 0.5;

        ctx.drawImage(
          flagSource,
          sx,
          0,
          srcSliceW + 0.5,
          flagSource.height,
          dx,
          dy,
          dw,
          sliceH,
        );

        // 3D silk specular crests & velvet fold shadows derived from surface slope
        const dz = zs[i + 1] - zs[i];
        const slopeLight = dz * 16.0;

        if (slopeLight > 0.01) {
          const highlightAlpha = Math.min(0.34, slopeLight * 0.25);
          ctx.fillStyle = `rgba(255, 245, 210, ${highlightAlpha.toFixed(3)})`;
          ctx.fillRect(dx, dy, dw, sliceH);
        } else if (slopeLight < -0.01) {
          const shadowAlpha = Math.min(0.44, -slopeLight * 0.31);
          ctx.fillStyle = `rgba(24, 5, 3, ${shadowAlpha.toFixed(3)})`;
          ctx.fillRect(dx, dy, dw, sliceH);
        }
      }
    };

    const tick = (now: number) => {
      if (isVisible) {
        renderFrame(now);
      }
      if (!prefersReducedMotion) {
        animId = window.requestAnimationFrame(tick);
      }
    };

    renderFrame(0);
    if (!prefersReducedMotion) {
      animId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <section
      aria-label="China Flag Showcase"
      className="w-full py-2 sm:py-4 bg-transparent"
    >
      <div
        ref={containerRef}
        className="relative w-full min-h-[260px] sm:min-h-[420px] lg:min-h-[50vh] flex items-center justify-center bg-transparent"
      >
        <canvas
          ref={canvasRef}
          className="block max-w-full h-auto bg-transparent [filter:drop-shadow(0_0_24px_rgba(212,175,55,0.34))_drop-shadow(0_18px_28px_rgba(17,13,4,0.16))]"
        />
      </div>
    </section>
  );
}

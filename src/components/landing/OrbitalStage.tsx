'use client';

import { FileCheck2, MousePointer2, RotateCcw, ShieldAlert, Wifi } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface ClocksState {
  sfo: string;
  lon: string;
  blr: string;
}

function getFormattedClocks(): ClocksState {
  const now = new Date();
  const fmt = (timeZone: string) =>
    new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(now);

  return {
    sfo: fmt('America/Los_Angeles'),
    lon: fmt('Europe/London'),
    blr: fmt('Asia/Kolkata'),
  };
}

export function OrbitalStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [clocks, setClocks] = useState<ClocksState>({
    sfo: '--:--',
    lon: '--:--',
    blr: '--:--',
  });
  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const sync = () => setClocks(getFormattedClocks());
    const initial = window.setTimeout(sync, 0);
    const id = window.setInterval(sync, 15000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animFrame = 0;
    let t = 0;
    let stars: Array<{ x: number; y: number; r: number; a: number; speed: number }> = [];

    function resize() {
      if (!canvas || !stage) return;
      canvas.width = stage.clientWidth;
      canvas.height = stage.clientHeight;
      stars = Array.from({ length: 75 }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: Math.random() * 1.4 + 0.3,
        a: Math.random() * 0.7 + 0.2,
        speed: Math.random() * 0.015 + 0.005,
      }));
    }

    function draw() {
      if (!canvas || !ctx) return;
      t += 0.008;
      if (canvas.width > 0) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const g1 = ctx.createRadialGradient(
          canvas.width * (0.3 + Math.sin(t) * 0.08),
          canvas.height * (0.72 + Math.cos(t * 0.8) * 0.06),
          10,
          canvas.width * 0.3,
          canvas.height * 0.7,
          canvas.width * 0.55,
        );
        g1.addColorStop(0, 'rgba(124, 92, 255, 0.28)');
        g1.addColorStop(0.5, 'rgba(56, 189, 248, 0.12)');
        g1.addColorStop(1, 'transparent');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        for (const s of stars) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 6 * s.speed * 100 + s.x);
          ctx.fillStyle = `rgba(255, 255, 255, ${s.a * (0.55 + pulse * 0.45)})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      animFrame = window.requestAnimationFrame(draw);
    }

    resize();
    draw();
    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(animFrame);
      window.removeEventListener('resize', resize);
    };
  }, []);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    stage.style.transform = `rotateY(${x * 7}deg) rotateX(${-y * 7}deg)`;
  }

  function handleMouseLeave() {
    if (stageRef.current) {
      stageRef.current.style.transform = 'rotateY(0deg) rotateX(0deg)';
    }
  }

  const mins = String(Math.floor(timerSeconds / 60)).padStart(2, '0');
  const secs = String(timerSeconds % 60).padStart(2, '0');
  const timerLabel = running
    ? 'Pause'
    : timerSeconds === 25 * 60
      ? 'Start'
      : timerSeconds === 0
        ? 'Done'
        : 'Resume';

  return (
    <div className="orbital-stage lg:col-span-6">
      <div
        ref={stageRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="orbital-tilt relative flex h-full min-h-[500px] flex-col justify-between overflow-hidden rounded-[28px] border border-white/10 bg-[#05050a] p-6 sm:p-8 lg:min-h-full"
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="glass-pill flex items-center gap-3 rounded-full px-4 py-1.5 font-mono text-[12.5px] text-white/90">
            <span className="flex items-center gap-1.5">
              <span className="text-white/50">SFO</span> {clocks.sfo}
            </span>
            <span className="text-white/25">|</span>
            <span className="flex items-center gap-1.5">
              <span className="text-white/50">LON</span> {clocks.lon}
            </span>
            <span className="text-white/25">|</span>
            <span className="flex items-center gap-1.5">
              <span className="text-white/50">BLR</span> {clocks.blr}
            </span>
          </div>
          <div className="glass-pill flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[11.5px] text-emerald-300">
            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            <span>SYNCED</span>
          </div>
        </div>

        <div className="relative z-10 my-10 flex items-center justify-center">
          <div className="relative flex h-64 w-64 items-center justify-center sm:h-80 sm:w-80">
            <div className="iridescent-ring animate-spin-slow absolute inset-0 rounded-full opacity-35 blur-md" />
            <div className="absolute inset-2 rounded-full border border-white/15" />
            <div
              className="animate-spin-slow absolute inset-8 rounded-full border border-dashed border-white/20"
              style={{ animationDirection: 'reverse' }}
            />

            <div className="glass-pill animate-float relative z-10 flex h-40 w-40 flex-col items-center justify-center rounded-[28px] p-5 text-center shadow-2xl sm:h-48 sm:w-48">
              <span className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-300">
                Focus Orbit
              </span>
              <div className="font-mono text-[34px] font-semibold tracking-tight text-white sm:text-[42px]">
                {mins}:{secs}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (timerSeconds === 0) setTimerSeconds(25 * 60);
                    setRunning((prev) => !prev);
                  }}
                  className="rounded-full bg-white px-3.5 py-1 text-[12.5px] font-semibold text-black transition-colors hover:bg-indigo-100 cursor-pointer"
                >
                  {timerLabel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunning(false);
                    setTimerSeconds(25 * 60);
                  }}
                  aria-label="Reset focus timer"
                  className="rounded-full bg-white/10 p-1.5 text-white transition-colors hover:bg-white/20 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="glass-pill animate-float-delayed absolute -top-2 -right-8 hidden items-center gap-2.5 rounded-2xl px-4 py-2.5 text-[12.5px] text-white shadow-xl sm:flex">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/25 text-emerald-300">
                <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <div className="font-semibold leading-none">Brief Ready</div>
                <div className="mt-1 text-[10.5px] text-emerald-300">
                  E-commerce &middot; $800
                </div>
              </div>
            </div>

            <div className="glass-pill animate-float absolute bottom-2 -left-10 hidden items-center gap-2.5 rounded-2xl px-4 py-2.5 text-[12.5px] text-white shadow-xl sm:flex">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/25 text-sky-300">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <div className="font-semibold leading-none">Risks Flagged</div>
                <div className="mt-1 text-[10.5px] text-white/60">
                  4 client questions
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-[12.5px] text-white/65">
          <span className="flex items-center gap-1.5">
            <MousePointer2 className="h-3.5 w-3.5" aria-hidden="true" />
            Move cursor to tilt orbital plane
          </span>
          <span className="font-mono text-white/50">99.98% uptime</span>
        </div>
      </div>
    </div>
  );
}

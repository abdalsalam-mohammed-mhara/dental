import { useEffect, useRef } from 'react';

/** Finger, pen or mouse. onChange gets a PNG data URL, or null when cleared. Change `key` to clear. */
export default function SignaturePad({ onChange, label }) {
  const ref = useRef(null);
  const drawing = useRef(false);

  useEffect(() => {
    const canvas = ref.current;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.offsetWidth * ratio;
    canvas.height = canvas.offsetHeight * ratio;
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    Object.assign(ctx, { lineWidth: 2.2, lineCap: 'round', lineJoin: 'round', strokeStyle: '#0f172a' });
  }, []);

  const at = (e) => {
    const box = ref.current.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  const start = (e) => {
    e.preventDefault();
    ref.current.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = ref.current.getContext('2d');
    const [x, y] = at(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y);
    ctx.stroke();
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = ref.current.getContext('2d');
    ctx.lineTo(...at(e));
    ctx.stroke();
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(ref.current.toDataURL('image/png'));
  };

  return <canvas ref={ref} role="img" aria-label={label} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} className="h-40 w-full cursor-crosshair touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white" />;
}

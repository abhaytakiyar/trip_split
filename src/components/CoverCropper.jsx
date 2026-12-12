import { useCallback, useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Check, Move } from 'lucide-react';
import { prettyDate, money } from '../lib/format';

// Same aspect ratio as the trip header so the preview matches what gets saved.
export const COVER_ASPECT = 6 / 5;
const OUT_W = 1200;
const OUT_H = Math.round(OUT_W / COVER_ASPECT);
const MAX_ZOOM = 4;

export default function CoverCropper({ src, trip, onDone, onCancel }) {
  const frameRef = useRef(null);
  const [img, setImg] = useState(null);
  const [frame, setFrame] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [touched, setTouched] = useState(false);
  const pointers = useRef(new Map());
  const pinch = useRef(null);

  useEffect(() => {
    const el = new Image();
    el.onload = () => setImg(el);
    el.src = src;
  }, [src]);

  useEffect(() => {
    const measure = () => {
      const w = frameRef.current?.clientWidth || 0;
      setFrame({ w, h: w / COVER_ASPECT });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const base = img && frame.w ? Math.max(frame.w / img.width, frame.h / img.height) : 1;
  const dispW = img ? img.width * base * zoom : 0;
  const dispH = img ? img.height * base * zoom : 0;

  const clamp = useCallback((p, w = dispW, h = dispH) => ({
    x: Math.min(0, Math.max(frame.w - w, p.x)),
    y: Math.min(0, Math.max(frame.h - h, p.y))
  }), [dispW, dispH, frame]);

  // Center the image once it and the frame are known
  useEffect(() => {
    if (img && frame.w) setPos({ x: (frame.w - img.width * base) / 2, y: (frame.h - img.height * base) / 2 });
  }, [img, frame.w]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Zoom keeping the point (cx, cy) in frame coordinates fixed. */
  const zoomTo = useCallback((nextZoom, cx = frame.w / 2, cy = frame.h / 2) => {
    if (!img) return;
    const z = Math.min(MAX_ZOOM, Math.max(1, nextZoom));
    const ratio = z / zoom;
    const nw = img.width * base * z, nh = img.height * base * z;
    setZoom(z);
    setPos((p) => clamp({ x: cx - (cx - p.x) * ratio, y: cy - (cy - p.y) * ratio }, nw, nh));
  }, [img, base, zoom, frame, clamp]);

  const local = (e) => {
    const r = frameRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    setDragging(true);
    setTouched(true);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    }
  };

  const onMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    const prev = pointers.current.get(e.pointerId);
    const cur = local(e);
    pointers.current.set(e.pointerId, cur);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      zoomTo(pinch.current.zoom * (dist / pinch.current.dist), (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (pointers.current.size === 1) {
      setPos((p) => clamp({ x: p.x + cur.x - prev.x, y: p.y + cur.y - prev.y }));
    }
  };

  const onUp = (e) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (!pointers.current.size) setDragging(false);
  };

  const onWheel = (e) => {
    const p = local(e);
    zoomTo(zoom * (e.deltaY < 0 ? 1.1 : 0.9), p.x, p.y);
  };

  const apply = () => {
    const s = base * zoom;
    const canvas = document.createElement('canvas');
    canvas.width = OUT_W; canvas.height = OUT_H;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, -pos.x / s, -pos.y / s, frame.w / s, frame.h / s, 0, 0, OUT_W, OUT_H);
    // Keep well under Firestore's 1 MB document limit for very detailed photos
    let q = 0.85, url = canvas.toDataURL('image/jpeg', q);
    while (url.length > 550_000 && q > 0.5) { q -= 0.08; url = canvas.toDataURL('image/jpeg', q); }
    onDone(url);
  };

  const reset = () => {
    setZoom(1);
    setPos({ x: (frame.w - img.width * base) / 2, y: (frame.h - img.height * base) / 2 });
  };

  return (
    <div className="cropper">
      <div
        ref={frameRef}
        className={`crop-frame ${dragging ? 'dragging' : ''}`}
        style={{ height: frame.h || undefined }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}
      >
        {img && (
          <img src={src} alt="" draggable={false} className="crop-img"
            style={{ width: dispW, height: dispH, transform: `translate(${pos.x}px, ${pos.y}px)` }} />
        )}
        {/* Live replica of the trip header overlay */}
        <div className="crop-overlay">
          <div className="row between"><span className="icon-btn light fake" /><span className="icon-btn light fake" /></div>
          <div className="crop-hero-title">
            <span className="trip-emoji big">{trip.emoji}</span>
            <div>
              <h1>{trip.name || 'Your epic trip'}</h1>
              <p>{prettyDate(trip.startDate)} – {prettyDate(trip.endDate)}</p>
            </div>
          </div>
          <div className="hero-stats">
            <div><small>Group spend</small><b>{money(0, trip.currency, true)}</b></div>
            <div><small>You are</small><b>Settled ✨</b></div>
          </div>
        </div>
        <div className="crop-grid" />
        {!touched && <div className="crop-hint"><Move size={14} /> Drag to move · pinch to zoom</div>}
      </div>

      <div className="crop-controls">
        <button type="button" className="icon-btn" onClick={() => zoomTo(zoom / 1.2)} aria-label="Zoom out"><ZoomOut size={18} /></button>
        <input type="range" min="1" max={MAX_ZOOM} step="0.01" value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} aria-label="Zoom" />
        <button type="button" className="icon-btn" onClick={() => zoomTo(zoom * 1.2)} aria-label="Zoom in"><ZoomIn size={18} /></button>
        <button type="button" className="icon-btn" onClick={reset} aria-label="Reset"><RotateCcw size={18} /></button>
      </div>

      <div className="row gap">
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn primary block" onClick={apply} disabled={!img}><Check size={18} /> Use this cover</button>
      </div>
    </div>
  );
}

import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  Camera,
  X,
  Upload,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Pause,
  Play,
  Flashlight,
  Search,
  ZoomIn,
  ScanBarcode,
} from 'lucide-react';
import {
  BarcodeDecoderInstance,
  createBarcodeDecoder,
} from '../lib/barcodeDecoder';
import { playScanBeep } from '../lib/sound';
import { useLanguage } from '../context/LanguageContext';

export interface ScanPreviewResult {
  found: boolean;
  label: string;
  meta?: string;
}

interface ScanLogEntry {
  id: number;
  code: string;
  format: string;
  time: string;
  count: number;
  preview: ScanPreviewResult | null;
}

interface CameraQrScannerModalProps {
  title?: string;
  subtitle?: string;
  continuous?: boolean;
  playBeep?: boolean;
  resolvePreview?: (code: string) => ScanPreviewResult | null;
  footerExtra?: ReactNode;
  onScan: (code: string) => void;
  onClose: () => void;
}

interface ExtendedMediaTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
  zoom?: { min: number; max: number; step?: number };
  focusMode?: string[];
}

export function CameraQrScannerModal({
  title,
  subtitle,
  continuous = true,
  playBeep = true,
  resolvePreview,
  footerExtra,
  onScan,
  onClose,
}: CameraQrScannerModalProps) {
  const { t } = useLanguage();
  const resolvedTitle = title ?? t('लगातार QR / बारकोड स्क्यानर', 'Live Barcode & QR Scanner');
  const resolvedSubtitle =
    subtitle ??
    t(
      'EAN-13, UPC, Code 128 वा QR कोड क्यामेरा अगाडि राख्नुहोस्।',
      'Point the camera at any EAN-13, UPC, Code 128, or QR code.'
    );

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const decodingRef = useRef(false);
  const decoderRef = useRef<BarcodeDecoderInstance | null>(null);
  const lastCodeRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const highlightUntilRef = useRef<number>(0);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const resolvePreviewRef = useRef(resolvePreview);
  const pausedRef = useRef(false);
  const playBeepRef = useRef(playBeep);
  const scanCounterRef = useRef(0);

  onScanRef.current = onScan;
  onCloseRef.current = onClose;
  resolvePreviewRef.current = resolvePreview;
  playBeepRef.current = playBeep;

  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [paused, setPaused] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(
    null
  );
  const [zoom, setZoom] = useState(1);
  const [nativeFast, setNativeFast] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [scanHistory, setScanHistory] = useState<ScanLogEntry[]>([]);
  const [totalScans, setTotalScans] = useState(0);
  const [flashOk, setFlashOk] = useState(false);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const stopStream = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
    setZoomRange(null);
    setZoom(1);
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Torch toggle may fail on some browsers
    }
  };

  const applyZoom = async (nextZoom: number) => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !zoomRange) return;
    const clamped = Math.min(zoomRange.max, Math.max(zoomRange.min, nextZoom));
    setZoom(clamped);
    try {
      await track.applyConstraints({
        advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
      });
    } catch {
      // Ignore zoom constraint errors
    }
  };

  const pushScan = (raw: string, format: string, playAudio: boolean) => {
    const code = raw.trim();
    if (!code) return;
    if (playAudio && playBeepRef.current) {
      playScanBeep();
    }
    try {
      navigator.vibrate?.(45);
    } catch {
      // Vibration unavailable
    }
    setFlashOk(true);
    window.setTimeout(() => setFlashOk(false), 260);

    const preview = resolvePreviewRef.current ? resolvePreviewRef.current(code) : null;
    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    scanCounterRef.current += 1;
    const nextId = scanCounterRef.current;

    setTotalScans((c) => c + 1);
    setScanHistory((prev) => {
      const existingIdx = prev.findIndex((e) => e.code.toLowerCase() === code.toLowerCase());
      if (existingIdx === 0) {
        const updated = [...prev];
        updated[0] = {
          ...updated[0],
          count: updated[0].count + 1,
          time: nowTime,
          format,
          preview,
        };
        return updated;
      }
      return [{ id: nextId, code, format, time: nowTime, count: 1, preview }, ...prev].slice(0, 5);
    });

    onScanRef.current(code);
    if (!continuous) {
      stopStream();
      onCloseRef.current();
    }
  };

  useEffect(() => {
    let active = true;

    const ensureDecoder = async () => {
      if (!decoderRef.current) {
        decoderRef.current = await createBarcodeDecoder();
      }
      if (active) setNativeFast(decoderRef.current.hasNativeDetector);
      return decoderRef.current;
    };

    const drawOverlay = (
      overlay: HTMLCanvasElement,
      w: number,
      h: number,
      points?: { x: number; y: number }[]
    ) => {
      if (overlay.width !== w || overlay.height !== h) {
        overlay.width = w;
        overlay.height = h;
      }
      const octx = overlay.getContext('2d');
      if (!octx) return;
      octx.clearRect(0, 0, w, h);
      if (!points || points.length < 2) return;

      octx.lineWidth = 4;
      octx.strokeStyle = '#34d399';
      octx.fillStyle = 'rgba(52, 211, 153, 0.2)';
      if (points.length >= 3) {
        octx.beginPath();
        octx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
          octx.lineTo(points[i].x, points[i].y);
        }
        octx.closePath();
        octx.fill();
        octx.stroke();
      } else {
        // 1D barcode typically returns left & right baseline endpoints
        octx.beginPath();
        octx.moveTo(points[0].x, points[0].y);
        octx.lineTo(points[1].x, points[1].y);
        octx.stroke();
      }
    };

    const tick = () => {
      if (!active) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const overlay = overlayRef.current;

      if (
        !pausedRef.current &&
        !decodingRef.current &&
        decoderRef.current &&
        video &&
        canvas &&
        video.readyState >= video.HAVE_ENOUGH_DATA
      ) {
        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        // 800px width keeps thin EAN-13 bars sharp for decoding while staying fast
        const w = Math.min(800, vw);
        const h = Math.round(vh * (w / vw));
        if (w > 0 && h > 0) {
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            const imageData = ctx.getImageData(0, 0, w, h);
            decodingRef.current = true;
            decoderRef.current
              .decodeFrame(canvas, imageData, false)
              .then((hit) => {
                if (!active) return;
                if (hit?.text) {
                  if (overlay) drawOverlay(overlay, w, h, hit.points);
                  highlightUntilRef.current = Date.now() + 450;
                  const now = Date.now();
                  // Instant scan for distinct items; 1.2s cooldown for repeated same barcode
                  if (
                    lastCodeRef.current.value !== hit.text ||
                    now - lastCodeRef.current.time >= 1200
                  ) {
                    lastCodeRef.current = { value: hit.text, time: now };
                    pushScan(hit.text, hit.format, true);
                  }
                } else if (overlay && Date.now() > highlightUntilRef.current) {
                  drawOverlay(overlay, w, h);
                }
              })
              .finally(() => {
                decodingRef.current = false;
              });
          }
        }
      } else if (overlay && Date.now() > highlightUntilRef.current) {
        const octx = overlay.getContext('2d');
        octx?.clearRect(0, 0, overlay.width, overlay.height);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    const startCamera = async () => {
      stopStream();
      setStatus('starting');
      setErrorMsg(null);
      await ensureDecoder();

      if (!navigator.mediaDevices?.getUserMedia) {
        if (!active) return;
        setStatus('error');
        setErrorMsg(
          t(
            'यो ब्राउजरमा लाइभ क्यामेरा उपलब्ध छैन। तलबाट फोटो अपलोड गरेर स्क्यान गर्नुहोस्।',
            'Live camera is not available in this browser. Use Photo Scan or manual input below.'
          )
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as ExtendedMediaTrackCapabilities;
          setTorchSupported(Boolean(caps?.torch));
          if (caps?.zoom && caps.zoom.max > caps.zoom.min) {
            const min = caps.zoom.min;
            const max = Math.min(caps.zoom.max, 4);
            const step = caps.zoom.step && caps.zoom.step > 0 ? caps.zoom.step : 0.1;
            setZoomRange({ min, max, step });
            setZoom(min);
          }
          if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
            track
              .applyConstraints({
                advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
              })
              .catch(() => {});
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStatus('scanning');
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        if (!active) return;
        setStatus('error');
        setErrorMsg(
          t(
            'क्यामेरा अनुमति अस्वीकार भयो वा क्यामेरा भेटिएन। "फोटो स्क्यान" प्रयोग गर्नुहोस्।',
            'Camera permission denied or camera not found. Use Photo Scan or type the barcode below.'
          )
        );
      }
    };

    startCamera();
    return () => {
      active = false;
      stopStream();
    };
  }, [facing, continuous]);

  const handlePhotoScan = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const url = URL.createObjectURL(file);
    try {
      const decoder = decoderRef.current ?? (await createBarcodeDecoder());
      decoderRef.current = decoder;
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not read photo.'));
        el.src = url;
      });
      const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const hit = await decoder.decodeFrame(canvas, imageData, true);
      if (hit?.text) {
        pushScan(hit.text, hit.format, true);
      } else {
        setErrorMsg(
          t(
            'उक्त फोटोमा बारकोड वा QR कोड भेटिएन। स्पष्ट र नजिकको फोटो खिच्नुहोस्।',
            'No barcode or QR code detected. Try a clearer, closer photo with good lighting.'
          )
        );
      }
    } catch {
      setErrorMsg(
        t(
          'फोटो पढ्न सकिएन। कृपया पुनः प्रयास गर्नुहोस्।',
          'Could not read the selected photo. Please try again.'
        )
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    pushScan(code, 'MANUAL', true);
    setManualCode('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-2.5 sm:p-4 overflow-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-[#107c41] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 truncate">{resolvedTitle}</h2>
                {continuous && status === 'scanning' && !paused && (
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#0d6835] shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#107c41] animate-pulse" />
                    {t('लाइभ', 'LIVE')}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">{resolvedSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded"
            aria-label={t('स्क्यानर बन्द गर्नुहोस्', 'Close scanner')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {/* Viewfinder */}
          <div
            className={`relative w-full aspect-[4/3] bg-slate-900 rounded-lg overflow-hidden flex items-center justify-center transition-shadow ${
              flashOk ? 'ring-4 ring-[#34d399]' : ''
            }`}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${status === 'error' ? 'hidden' : 'block'}`}
            />
            <canvas ref={canvasRef} className="hidden" />
            <canvas
              ref={overlayRef}
              className={`pointer-events-none absolute inset-0 w-full h-full object-cover ${
                status === 'scanning' ? 'block' : 'hidden'
              }`}
            />

            {/* Wide aiming guide suited for both 1D retail barcodes & QR */}
            {status === 'scanning' && !paused && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative w-[78%] h-[48%] max-w-[340px] max-h-[190px] border-2 border-[#34d399]/90 rounded-xl shadow-[0_0_0_999px_rgba(15,23,42,0.42)] overflow-hidden">
                  <div className="absolute left-3 right-3 h-0.5 bg-[#34d399] shadow-[0_0_8px_#34d399] top-1/2 -translate-y-1/2 animate-pulse" />
                </div>
              </div>
            )}

            {/* Format support pill */}
            {status === 'scanning' && (
              <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900/70 text-slate-100 text-[10px] font-mono">
                <ScanBarcode className="w-3 h-3 text-[#34d399]" />
                <span>EAN · UPC · 128 · QR</span>
                {nativeFast && <span className="text-[#34d399] font-semibold">· HD</span>}
              </div>
            )}

            {status === 'scanning' && paused && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-xs text-white bg-slate-900/65 gap-1">
                <Pause className="w-6 h-6 text-amber-300" />
                <span className="font-semibold">{t('स्क्यान रोकिएको छ', 'Scanning paused')}</span>
              </div>
            )}

            {status === 'starting' && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-200 bg-slate-900/70">
                {t('क्यामेरा खुल्दैछ...', 'Starting camera...')}
              </div>
            )}

            {status === 'error' && (
              <div className="p-6 text-center text-xs text-slate-200 space-y-2">
                <AlertCircle className="w-7 h-7 text-amber-400 mx-auto" />
                <p>{errorMsg}</p>
              </div>
            )}

            {continuous && totalScans > 0 && status === 'scanning' && (
              <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[10.5px] font-mono tabular-nums">
                {t('स्क्यान:', 'Scanned:')} {totalScans}
              </div>
            )}
          </div>

          {/* Camera Zoom slider for small retail barcodes */}
          {status === 'scanning' && zoomRange && (
            <div className="flex items-center gap-2.5 px-1 text-[11px] text-slate-600">
              <ZoomIn className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="range"
                min={zoomRange.min}
                max={zoomRange.max}
                step={zoomRange.step}
                value={zoom}
                onChange={(e) => applyZoom(Number(e.target.value))}
                aria-label={t('क्यामेरा जुम', 'Camera zoom')}
                className="flex-1 accent-[#107c41]"
              />
              <span className="font-mono tabular-nums w-9 text-right">{zoom.toFixed(1)}×</span>
            </div>
          )}

          {/* Manual fallback input */}
          <form onSubmit={handleManualSubmit} className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder={t(
                  'वा बारकोड / SKU टाइप गरी Enter थिच्नुहोस्...',
                  'Or type barcode / SKU and press Enter...'
                )}
                className="w-full pl-8 pr-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md shrink-0"
            >
              {t('थप्नुहोस्', 'Add')}
            </button>
          </form>

          {/* Live continuous scan log */}
          {scanHistory.length > 0 && (
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
              {scanHistory.map((item) => {
                const ok = item.preview ? item.preview.found : true;
                return (
                  <div
                    key={item.id}
                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                      ok ? 'bg-emerald-50/60' : 'bg-amber-50/70'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {ok ? (
                        <CheckCircle2 className="w-4 h-4 text-[#107c41] shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                          <span className="truncate">
                            {item.preview ? item.preview.label : item.code}
                          </span>
                          {item.count > 1 && (
                            <span className="font-mono text-[#0d6835] shrink-0">×{item.count}</span>
                          )}
                        </div>
                        <div className="font-mono text-[10.5px] text-slate-500 truncate flex items-center gap-1.5">
                          <span>{item.code}</span>
                          <span className="px-1 py-px rounded bg-slate-200/70 text-[9px] font-semibold text-slate-600">
                            {item.format}
                          </span>
                          {item.preview?.meta ? <span>· {item.preview.meta}</span> : null}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      {item.time}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {errorMsg && status !== 'error' && (
            <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {footerExtra}

          {/* Action toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                handlePhotoScan(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
              >
                <Upload className="w-3.5 h-3.5" />
                {t('फोटो स्क्यान', 'Photo Scan')}
              </button>
              <button
                type="button"
                onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                title={t('क्यामेरा बदल्नुहोस्', 'Switch camera')}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t('फ्लिप', 'Flip')}
              </button>
              {continuous && status === 'scanning' && (
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                >
                  {paused ? (
                    <Play className="w-3.5 h-3.5 text-[#107c41]" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" />
                  )}
                  {paused ? t('जारी', 'Resume') : t('रोक्नुहोस्', 'Pause')}
                </button>
              )}
              {torchSupported && status === 'scanning' && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  className={`p-1.5 rounded-md border ${
                    torchOn
                      ? 'bg-amber-100 border-amber-300 text-amber-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                  title={t('फ्ल्यासलाइट', 'Flashlight')}
                  aria-label={t('फ्ल्यासलाइट', 'Flashlight')}
                >
                  <Flashlight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              {t('सम्पन्न', 'Done')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

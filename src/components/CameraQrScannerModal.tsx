import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, X, Upload, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';

interface CameraQrScannerModalProps {
  title?: string;
  subtitle?: string;
  continuous?: boolean;
  onScan: (code: string) => void;
  onClose: () => void;
}

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1046;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
    setTimeout(() => ctx.close().catch(() => {}), 200);
  } catch {
    // Audio feedback is optional
  }
}

export function CameraQrScannerModal({
  title = 'Scan Stock QR Code',
  subtitle = 'Point your phone camera at the QR sticker on the product.',
  continuous = true,
  onScan,
  onClose,
}: CameraQrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastCodeRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastScanned, setLastScanned] = useState<string | null>(null);

  const stopStream = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;

    const handleDetected = (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      const now = Date.now();
      if (lastCodeRef.current.value === code && now - lastCodeRef.current.time < 1600) {
        return;
      }
      lastCodeRef.current = { value: code, time: now };
      playScanBeep();
      setLastScanned(code);
      onScan(code);
      if (!continuous) {
        stopStream();
        onClose();
      }
    };

    const tick = () => {
      if (!active) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= video.HAVE_ENOUGH_DATA) {
        const w = Math.min(640, video.videoWidth || 640);
        const h = Math.round((video.videoHeight || 480) * (w / (video.videoWidth || 640)));
        if (w > 0 && h > 0) {
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            const imageData = ctx.getImageData(0, 0, w, h);
            const decoded = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
            if (decoded?.data) {
              handleDetected(decoded.data);
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    const startCamera = async () => {
      stopStream();
      setStatus('starting');
      setErrorMsg(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setErrorMsg('Live camera is not available in this browser. Upload a QR photo instead.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStatus('scanning');
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        if (!active) return;
        setStatus('error');
        setErrorMsg('Camera permission denied or no camera found. Use "Scan Photo" below.');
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
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not read photo.'));
        el.src = url;
      });
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const decoded = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
      if (decoded?.data) {
        playScanBeep();
        setLastScanned(decoded.data.trim());
        onScan(decoded.data.trim());
        if (!continuous) onClose();
      } else {
        setErrorMsg('No QR code detected in that image. Try a clearer, closer shot.');
      }
    } catch {
      setErrorMsg('Could not decode image. Please try again.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-[#107c41] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 truncate">{title}</h2>
              <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded"
            aria-label="Close scanner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {/* Viewfinder */}
          <div className="relative w-full aspect-[4/3] bg-slate-900 rounded-lg overflow-hidden flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${status === 'error' ? 'hidden' : 'block'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {status === 'scanning' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-44 h-44 border-2 border-[#34d399] rounded-xl shadow-[0_0_0_999px_rgba(15,23,42,0.45)]" />
              </div>
            )}

            {status === 'starting' && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-200 bg-slate-900/70">
                Opening camera...
              </div>
            )}

            {status === 'error' && (
              <div className="p-6 text-center text-xs text-slate-200 space-y-2">
                <AlertCircle className="w-7 h-7 text-amber-400 mx-auto" />
                <p>{errorMsg}</p>
              </div>
            )}
          </div>

          {lastScanned && (
            <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#107c41] shrink-0" />
              <span className="truncate">
                Scanned: <strong className="font-mono">{lastScanned}</strong>
              </span>
            </div>
          )}

          {errorMsg && status !== 'error' && (
            <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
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
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
              >
                <Upload className="w-3.5 h-3.5" />
                Scan Photo
              </button>
              <button
                type="button"
                onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                title="Switch camera"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Flip
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

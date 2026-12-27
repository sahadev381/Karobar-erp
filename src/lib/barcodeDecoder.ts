import jsQR from 'jsqr';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';

export interface DecodedBarcode {
  text: string;
  format: string;
  points?: { x: number; y: number }[];
  engine: 'native' | 'zxing' | 'jsqr';
}

const SUPPORTED_NATIVE_FORMATS = [
  'qr_code',
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar',
];

const ZXING_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.QR_CODE,
];

const ZXING_FORMAT_LABELS: Partial<Record<BarcodeFormat, string>> = {
  [BarcodeFormat.EAN_13]: 'EAN-13',
  [BarcodeFormat.EAN_8]: 'EAN-8',
  [BarcodeFormat.UPC_A]: 'UPC-A',
  [BarcodeFormat.UPC_E]: 'UPC-E',
  [BarcodeFormat.CODE_128]: 'CODE-128',
  [BarcodeFormat.CODE_39]: 'CODE-39',
  [BarcodeFormat.CODE_93]: 'CODE-93',
  [BarcodeFormat.ITF]: 'ITF',
  [BarcodeFormat.CODABAR]: 'CODABAR',
  [BarcodeFormat.QR_CODE]: 'QR',
};

interface NativeDetectedCode {
  rawValue?: string;
  format?: string;
  cornerPoints?: { x: number; y: number }[];
}

interface NativeBarcodeDetector {
  detect(source: CanvasImageSource): Promise<NativeDetectedCode[]>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

function rgbaToLuminance(data: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const len = width * height;
  const lum = new Uint8ClampedArray(len);
  for (let i = 0, j = 0; i < len; i++, j += 4) {
    // Fast Rec.601 integer approximation
    lum[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  }
  return lum;
}

function normalizeNativeFormat(fmt?: string): string {
  if (!fmt) return 'BARCODE';
  return fmt.replace(/_/g, '-').toUpperCase().replace('QR-CODE', 'QR');
}

export interface BarcodeDecoderInstance {
  hasNativeDetector: boolean;
  decodeFrame: (
    canvas: HTMLCanvasElement,
    imageData: ImageData,
    tryHarder?: boolean
  ) => Promise<DecodedBarcode | null>;
}

export async function createBarcodeDecoder(): Promise<BarcodeDecoderInstance> {
  // 1. Initialize hardware-accelerated native BarcodeDetector when available
  let nativeDetector: NativeBarcodeDetector | null = null;
  if (typeof window !== 'undefined') {
    const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (Ctor) {
      try {
        let formats = SUPPORTED_NATIVE_FORMATS;
        if (typeof Ctor.getSupportedFormats === 'function') {
          const supported = await Ctor.getSupportedFormats();
          formats = SUPPORTED_NATIVE_FORMATS.filter((f) => supported.includes(f));
        }
        if (formats.length > 0) {
          nativeDetector = new Ctor({ formats });
        }
      } catch {
        nativeDetector = null;
      }
    }
  }

  // 2. Initialize ZXing MultiFormatReader fallback (works on all browsers incl. Safari & Firefox)
  const fastHints = new Map<DecodeHintType, unknown>();
  fastHints.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS);

  const hardHints = new Map<DecodeHintType, unknown>();
  hardHints.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS);
  hardHints.set(DecodeHintType.TRY_HARDER, true);

  const zxingReader = new MultiFormatReader();
  zxingReader.setHints(fastHints);

  const decodeWithZxing = (
    imageData: ImageData,
    tryHarder: boolean
  ): DecodedBarcode | null => {
    try {
      const lum = rgbaToLuminance(imageData.data, imageData.width, imageData.height);
      const source = new RGBLuminanceSource(lum, imageData.width, imageData.height);
      const bitmap = new BinaryBitmap(new HybridBinarizer(source));
      zxingReader.setHints(tryHarder ? hardHints : fastHints);
      const result = zxingReader.decode(bitmap);
      const text = result.getText()?.trim();
      if (!text) return null;
      const rawPts = result.getResultPoints?.() ?? [];
      const points = rawPts
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .map((p) => ({ x: p.getX(), y: p.getY() }));
      return {
        text,
        format: ZXING_FORMAT_LABELS[result.getBarcodeFormat()] ?? 'BARCODE',
        points: points.length >= 2 ? points : undefined,
        engine: 'zxing',
      };
    } catch {
      return null;
    } finally {
      zxingReader.reset();
    }
  };

  return {
    hasNativeDetector: Boolean(nativeDetector),
    decodeFrame: async (
      canvas: HTMLCanvasElement,
      imageData: ImageData,
      tryHarder = false
    ): Promise<DecodedBarcode | null> => {
      // Stage A: Native BarcodeDetector (fastest, 1D + QR)
      if (nativeDetector) {
        try {
          const hits = await nativeDetector.detect(canvas);
          for (const hit of hits) {
            const text = hit.rawValue?.trim();
            if (text) {
              return {
                text,
                format: normalizeNativeFormat(hit.format),
                points: hit.cornerPoints,
                engine: 'native',
              };
            }
          }
        } catch {
          // Fall through to software decoders
        }
      }

      // Stage B: ZXing multi-format (EAN-13, EAN-8, UPC-A/E, Code 128/39/93, ITF, Codabar, QR)
      const zxingHit = decodeWithZxing(imageData, tryHarder);
      if (zxingHit) return zxingHit;

      // Stage C: jsQR fallback (especially strong on inverted / low-contrast QR labels)
      const qr = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (qr?.data) {
        const text = qr.data.trim();
        if (text) {
          return {
            text,
            format: 'QR',
            points: [
              qr.location.topLeftCorner,
              qr.location.topRightCorner,
              qr.location.bottomRightCorner,
              qr.location.bottomLeftCorner,
            ],
            engine: 'jsqr',
          };
        }
      }

      return null;
    },
  };
}

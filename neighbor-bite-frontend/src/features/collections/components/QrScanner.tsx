import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../shared/icons/Icon';
import './QrScanner.scss';

type Decoder = typeof import('jsqr').default;

// jsQR is only downloaded when someone opens the scanner.
let decoderPromise: Promise<Decoder> | null = null;
function loadDecoder() {
  decoderPromise ??= import('jsqr').then((module) => module.default);
  return decoderPromise;
}

function readQr(decode: Decoder, canvas: HTMLCanvasElement, source: CanvasImageSource, width: number, height: number) {
  // Big photos are scaled down: faster, and jsQR copes fine at this size.
  const scale = Math.min(1, 800 / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  return decode(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
}

function cameraProblem(error: unknown) {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera access was blocked. Allow the camera in your browser settings, or type the OTP instead.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No camera was found on this device. Upload a photo of the QR code, or type the OTP instead.';
  }
  if (name === 'NotReadableError') {
    return 'The camera is being used by another app. Close it and try again.';
  }
  return 'Could not start the camera. Upload a photo of the QR code, or type the OTP instead.';
}

interface QrScannerProps {
  /** Called once with the text of the first QR code found. */
  onDetected: (text: string) => void;
}

// Shows the back camera and reads QR codes from it, about 5 times a second.
// Unmount it to stop the camera.
export function QrScanner({ onDetected }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const detectedRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const [problem, setProblem] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [uploadNote, setUploadNote] = useState<string | null>(null);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  function found(text: string) {
    if (detectedRef.current) return;
    detectedRef.current = true;
    onDetectedRef.current(text);
  }

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    canvasRef.current ??= document.createElement('canvas');

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new DOMException('The camera needs a secure (HTTPS) page', 'SecurityError');
      }
      const [decode, media] = await Promise.all([
        loadDecoder(),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }),
      ]);
      if (stopped) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = media;
      const video = videoRef.current!;
      video.srcObject = media;
      await video.play();
      setReady(true);

      timer = setInterval(() => {
        if (video.readyState < video.HAVE_ENOUGH_DATA || !video.videoWidth) return;
        const text = readQr(decode, canvasRef.current!, video, video.videoWidth, video.videoHeight);
        if (text) found(text);
      }, 200);
    }

    start().catch((error) => {
      if (!stopped) setProblem(cameraProblem(error));
    });

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function readFile(file: File) {
    setUploadNote(null);
    try {
      const [decode, bitmap] = await Promise.all([loadDecoder(), createImageBitmap(file)]);
      const text = readQr(decode, canvasRef.current!, bitmap, bitmap.width, bitmap.height);
      bitmap.close();
      if (text) found(text);
      else setUploadNote('No QR code found in that picture. Try a sharper, closer photo.');
    } catch {
      setUploadNote('That file could not be read as a picture.');
    }
  }

  return (
    <div className="qr-scan">
      <div className="qr-scan-view">
        <video ref={videoRef} muted playsInline className={ready ? 'on' : ''} />
        {problem ? (
          <div className="qr-scan-problem">
            <Icon name="camera" size="lg" />
            <p>{problem}</p>
          </div>
        ) : (
          <>
            <div className="qr-scan-frame" aria-hidden="true">
              <span className="qr-scan-line" />
            </div>
            <span className="qr-scan-hint">
              {ready ? "Point the camera at the receiver's QR code" : 'Starting the camera…'}
            </span>
          </>
        )}
      </div>

      <div className="qr-scan-tools">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => fileRef.current?.click()}>
          <Icon name="image" size="sm" />
          Upload a QR image
        </button>
        <span>The camera needs permission and a secure (HTTPS) page.</span>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void readFile(file);
          }}
        />
      </div>
      {uploadNote && <p className="qr-scan-note">{uploadNote}</p>}
    </div>
  );
}

/** Mostra um MediaStream num <video>; sem stream (ou câmera off) mostra o avatar/placeholder. */
import { useEffect, useRef, type ReactNode } from "react";

export function VideoTile({ stream, muted, show, fallback, className = "", mirror }: {
  stream: MediaStream | null; muted?: boolean; show: boolean; fallback: ReactNode; className?: string; mirror?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream, show]);
  if (!stream || !show) return <>{fallback}</>;
  return <video ref={ref} autoPlay playsInline muted={muted} className={`${className} object-cover ${mirror ? "-scale-x-100" : ""}`} />;
}

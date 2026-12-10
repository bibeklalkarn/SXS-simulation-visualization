/** Canvas capture (PNG / WebM). The R3F canvas registers itself here via CaptureBridge. */
export const captureApi: {
  png: (() => Promise<Blob | null>) | null;
  stream: (() => MediaStream) | null;
} = { png: null, stream: null };

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function pickVideoMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export function startRecording(stream: MediaStream, mime: string): { stop: () => Promise<Blob> } {
  const chunks: Blob[] = [];
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.start(250);
  return {
    stop: () => new Promise((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: mime }));
      rec.stop();
    }),
  };
}

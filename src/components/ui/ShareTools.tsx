"use client";
import { useRef, useState, useSyncExternalStore } from "react";
import { useSimStore } from "@/store/useSimStore";
import { useViewStore } from "@/store/useViewStore";
import { captureApi, download, pickVideoMime, startRecording } from "@/lib/capture";
import { chirp } from "@/lib/audioChirp";
import { serializeUrlState } from "@/lib/urlState";

export function currentUrl(): string {
  const { sim, time } = useSimStore.getState();
  const { mass, cam } = useViewStore.getState();
  if (!sim) return window.location.href;
  return `${window.location.origin}${window.location.pathname}${serializeUrlState({ sim: sim.meta.id, t: time - sim.meta.tPeak, mass, cam })}`;
}

const subscribeNever = () => () => {};

export function ShareTools() {
  const sound = useViewStore((s) => s.sound);
  const sim = useSimStore((s) => s.sim);
  const [msg, setMsg] = useState("");
  const [recording, setRecording] = useState(false);
  const rec = useRef<{ stop: () => Promise<Blob> } | null>(null);
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 2500); };
  const name = () => `${sim?.meta.id.replace(/:/g, "_") ?? "sxs"}`;
  // browser capability: differs between server and client render, so it must not be read during render directly
  const mime = useSyncExternalStore(subscribeNever, pickVideoMime, () => null);

  const toggleSound = async () => {
    if (sound) { useViewStore.getState().set({ sound: false }); chirp.stop(); return; }
    try { await chirp.unlock(); } catch { flash("Audio unavailable in this browser"); return; }
    const st = useSimStore.getState();
    if (st.rt === null) st.setRt(1); // hear it in real time
    if (st.sim && st.time >= st.sim.tEnd - 1) st.setTime(st.sim.t0);
    st.setPlaying(true);
    useViewStore.getState().set({ sound: true });
  };

  const png = async () => {
    const b = await captureApi.png?.();
    if (b) download(b, `${name()}.png`); else flash("Capture failed");
  };
  const toggleRec = async () => {
    if (recording && rec.current) {
      const b = await rec.current.stop();
      rec.current = null; setRecording(false);
      download(b, `${name()}.webm`);
      return;
    }
    if (!captureApi.stream || !mime) { flash("Video recording unsupported"); return; }
    rec.current = startRecording(captureApi.stream(), mime);
    setRecording(true);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(currentUrl()); flash("Link copied"); } catch { flash("Copy failed"); }
  };

  const btn = "rounded-md bg-white/10 px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/20 aria-pressed:bg-cyan-400/25";
  return (
    <div className="pointer-events-auto mt-3 border-t border-white/10 pt-3">
      <div className="flex flex-wrap gap-1.5">
        <button className={btn} aria-pressed={sound} onClick={toggleSound}>{sound ? "🔊 Sound on" : "🔈 Hear the chirp"}</button>
        <button className={btn} onClick={png}>PNG</button>
        <button className={btn} onClick={toggleRec} aria-pressed={recording} disabled={!mime}>{recording ? "■ Stop & save" : "● Record WebM"}</button>
        <button className={btn} onClick={copy}>Copy link</button>
      </div>
      <p role="status" aria-live="polite" className="mt-1 h-3 text-[10px] text-cyan-300">{msg}</p>
    </div>
  );
}

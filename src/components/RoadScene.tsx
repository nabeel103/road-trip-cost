"use client";
// The 3D road behind every screen but the result (scene.ts draws it). Until it loads, and in a browser without WebGL,
// a plain sunrise sky stands in for it.
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/I18n.tsx";
import type { SceneInput } from "./scene";

// Without a graphics chip the browser draws WebGL on the processor, which freezes the page: the sky stays instead.
function hasGraphicsChip() {
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return !!gl;
}

// Runs once the page has loaded and has nothing more urgent to do, so the form answers first. Returns a cancel.
function whenIdle(run: () => void) {
  let id = 0;
  const idle = "requestIdleCallback" in window; // not in older Safari
  const wait = () => { id = idle ? requestIdleCallback(run, { timeout: 2000 }) : window.setTimeout(run, 300); };
  if (document.readyState === "complete") wait(); else window.addEventListener("load", wait, { once: true });
  return () => { window.removeEventListener("load", wait); if (idle) cancelIdleCallback(id); else clearTimeout(id); };
}

export default function RoadScene(props: SceneInput) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);
  // Everything shown, as one string: a new object with the same contents changes nothing.
  const { target, shot, vehicle, scenery, route } = props;
  const key = JSON.stringify({ target, shot, vehicle, scenery, route });
  const latest = useRef(key);
  const live = useRef<{ update: (next: SceneInput) => void; ready: Promise<void>; dispose: () => void } | null>(null);

  useEffect(() => {
    latest.current = key;
    live.current?.update(JSON.parse(key));
  }, [key]);

  useEffect(() => {
    let gone = false;
    const cancel = whenIdle(() => {
      if (!hasGraphicsChip()) return;
      // Loading the code and starting it are two separate turns, and the scene builds itself in many more.
      import("./scene").then((m) => new Promise<typeof m>((r) => setTimeout(() => r(m)))).then(async ({ createScene }) => {
        if (gone || !canvas.current) return;
        live.current = createScene(canvas.current, JSON.parse(latest.current));
        await live.current.ready;
        if (!gone) setShown(true);
      }).catch((e) => console.warn("3D road not available", e));
    });
    return () => { gone = true; cancel(); live.current?.dispose(); live.current = null; };
  }, []);

  return (
    <div className="scene-sky relative h-full w-full overflow-hidden">
      <canvas ref={canvas} className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${shown ? "" : "opacity-0"}`} role="img" aria-label={t.sceneAria} />
    </div>
  );
}

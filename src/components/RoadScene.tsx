"use client";
// The 3D road behind every screen but the result (scene.ts draws it). Until it loads, and in a browser without WebGL,
// a plain sunrise sky stands in for it.
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/I18n.tsx";
import type { SceneInput } from "./scene";

export default function RoadScene(props: SceneInput) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);
  // Everything shown, as one string: a new object with the same contents changes nothing.
  const { target, shot, vehicle, scenery, route } = props;
  const key = JSON.stringify({ target, shot, vehicle, scenery, route });
  const latest = useRef(key);
  const live = useRef<{ update: (next: SceneInput) => void; dispose: () => void } | null>(null);

  useEffect(() => {
    latest.current = key;
    live.current?.update(JSON.parse(key));
  }, [key]);

  useEffect(() => {
    let gone = false;
    import("./scene").then(({ createScene }) => {
      if (gone || !canvas.current) return;
      live.current = createScene(canvas.current, JSON.parse(latest.current));
      setShown(true);
    }).catch((e) => console.warn("3D road not available", e));
    return () => { gone = true; live.current?.dispose(); live.current = null; };
  }, []);

  return (
    <div className="scene-sky relative h-full w-full overflow-hidden">
      <canvas ref={canvas} className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${shown ? "" : "opacity-0"}`} role="img" aria-label={t.sceneAria} />
    </div>
  );
}

"use client";

/*
 * Development only. Builds the 3D bench and exposes window.__lab so the render script can ask for each layer, sprite
 * and close-up as a transparent PNG, plus the screen position of every anchor.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { buildBench, H, W, type Bench, type SpriteId } from "./bench";

type Job = { kind: "wall" | "bench" | "full" | "flatlay" } | { kind: "sprite"; id: SpriteId } | { kind: "item"; id: string; size: number };

declare global {
  interface Window {
    __lab?: { ready: boolean; render: (job: Job) => string; anchors: () => Record<string, [number, number]>; sprites: string[]; items: string[] };
  }
}

function visibleOnly(b: Bench, keep: THREE.Object3D[]) {
  const all = [...b.plate, ...b.wall, ...Object.values(b.sprites).map((s) => s.obj)];
  for (const o of all) o.visible = keep.includes(o);
}

export function RenderHarness() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const b = buildBench(ref.current!);
    const render = (job: Job): string => {
      b.renderer.setSize(W, H, false);
      b.catcher.visible = false;
      if (job.kind === "full") {
        visibleOnly(b, [...b.plate, ...b.wall, b.sprites.kitOpen.obj, b.sprites.beakerC.obj, b.sprites.beakerT.obj, b.sprites.sleeveRest.obj, b.sprites.pipA.obj, b.sprites.pipB.obj, b.sprites.copper.obj, b.sprites.goggles.obj, b.sprites.gloves.obj, b.sprites.coat.obj]);
      } else if (job.kind === "wall") visibleOnly(b, b.wall);
      else if (job.kind === "bench") visibleOnly(b, b.plate);
      else if (job.kind === "sprite") {
        const sp = b.sprites[job.id];
        visibleOnly(b, [sp.obj]);
        if (sp.catcher) {
          b.catcher.visible = true;
          (b.catcher.material as THREE.ShadowMaterial).opacity = sp.catcher;
        }
      } else if (job.kind === "flatlay") {
        // The opened kit from above, everything laid out in a neat grid: the catalog's hero picture.
        visibleOnly(b, []);
        const lay = new THREE.Group();
        const put = (id: string, x: number, z: number, ry = 0) => {
          const o = b.items[id]();
          o.position.set(x, 0, z);
          o.rotation.y = ry;
          lay.add(o);
        };
        const kit = b.makeKit(true);
        kit.position.set(0, 0, -0.27);
        lay.add(kit);
        put("beakerC", -0.2, 0.0);
        put("beakerT", -0.12, 0.0);
        put("lum", -0.03, -0.01);
        put("carb", 0.03, -0.01);
        put("h2o2", 0.09, -0.01);
        put("copper", 0.15, -0.01);
        put("plate", 0.0, 0.11);
        put("pipA", 0.16, 0.09, 0.2);
        put("pipB", 0.16, 0.13, 0.2);
        put("gloves", -0.2, 0.13, 0.3);
        put("sleeveFlat", 0.31, 0.03, 0.15);
        put("pencil", 0.12, 0.19, 0.1);
        b.scene.add(lay);
        b.catcher.visible = true;
        (b.catcher.material as THREE.ShadowMaterial).opacity = 0.3;
        const cam = new THREE.PerspectiveCamera(30, 16 / 10, 0.05, 10);
        cam.position.set(0.03, 1.05, 0.42);
        cam.lookAt(0.03, 0, -0.04);
        const key = b.lights.key;
        const kp = key.position.clone();
        const kt = key.target.position.clone();
        const ki = key.intensity;
        key.position.set(-0.3, 0.9, 0.3);
        key.target.position.set(0, 0, 0);
        key.intensity = 9;
        b.renderer.setSize(1920, 1200, false);
        b.renderer.render(b.scene, cam);
        const url = b.renderer.domElement.toDataURL("image/png");
        b.scene.remove(lay);
        key.position.copy(kp);
        key.target.position.copy(kt);
        key.intensity = ki;
        return url;
      } else if (job.kind === "item") {
        const make = b.items[job.id];
        const obj = make();
        const box = new THREE.Box3().setFromObject(obj);
        obj.position.sub(new THREE.Vector3((box.min.x + box.max.x) / 2, 0, (box.min.z + box.max.z) / 2));
        const { cam } = b.studio(obj);
        visibleOnly(b, []);
        b.scene.add(obj);
        b.catcher.visible = true;
        (b.catcher.material as THREE.ShadowMaterial).opacity = 0.35;
        const key = b.lights.key;
        const kp = key.position.clone();
        const kt = key.target.position.clone();
        const ki = key.intensity;
        key.intensity = 7;
        key.position.set(-0.35, 0.6, 0.35);
        key.target.position.set(0, 0, 0);
        b.renderer.setSize(job.size, job.size, false);
        b.renderer.render(b.scene, cam);
        const url = b.renderer.domElement.toDataURL("image/png");
        b.scene.remove(obj);
        key.intensity = ki;
        key.position.copy(kp);
        key.target.position.copy(kt);
        return url;
      }
      b.renderer.render(b.scene, b.camera);
      return b.renderer.domElement.toDataURL("image/png");
    };
    const anchors = () => {
      const out: Record<string, [number, number]> = {};
      for (const [k, v] of Object.entries(b.anchors)) {
        const p = v.clone().project(b.camera);
        out[k] = [Math.round(((p.x + 1) / 2) * W), Math.round(((1 - p.y) / 2) * H)];
      }
      return out;
    };
    window.__lab = { ready: true, render, anchors, sprites: Object.keys(b.sprites), items: Object.keys(b.items) };
    // Preview: the full scene.
    render({ kind: "full" });
  }, []);
  return <canvas ref={ref} style={{ width: "100%", height: "auto", display: "block", background: "#000" }} />;
}

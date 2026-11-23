"use client";

import { Environment, Lightformer, PresentationControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useRef } from "react";
import * as THREE from "three";
import { BeakerModel, GlovesModel, GogglesModel, ManualModel, PipetteModel, Rack, SampleTube, SleeveModel, SolutionBottle, type Quality } from "./models";
import { KIT_ITEMS, type ItemId } from "./procedure";
import styles from "./experience.module.css";

/** Each item at a size that fills the close-up view, with its centre near the origin. */
function ItemModel({ item, quality }: { item: ItemId; quality: Quality }) {
  switch (item) {
    case "tubes":
      return (
        <group scale={1.9} position={[0, -0.12, 0]}>
          <Rack>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <group key={n} position={[(n - 3.5) * 0.072, 0.004, 0]}>
                <SampleTube n={n} quality={quality} />
              </group>
            ))}
          </Rack>
        </group>
      );
    case "solutionA":
    case "solutionB":
      return (
        <group scale={3.6} position={[0, -0.22, 0]}>
          <SolutionBottle which={item === "solutionA" ? "A" : "B"} />
        </group>
      );
    case "sleeve":
      return (
        <group scale={1.7} position={[0, -0.23, 0]} rotation={[0, -0.5, 0]}>
          <SleeveModel />
        </group>
      );
    case "pipette":
      return (
        <group scale={3.4} position={[0, -0.21, 0]} rotation={[0, 0, 0.5]}>
          <PipetteModel quality={quality} loaded={false} />
        </group>
      );
    case "beakers":
      return (
        <group scale={3.6} position={[0, -0.17, 0]}>
          <BeakerModel label="CONTROL" level={0} quality={quality} />
        </group>
      );
    case "waste":
      return (
        <group scale={3} position={[0, -0.18, 0]}>
          <BeakerModel label="WASTE" level={0.3} quality={quality} waste />
        </group>
      );
    case "gloves":
      return (
        <group scale={3} rotation={[0.9, 0, 0]}>
          <GlovesModel />
        </group>
      );
    case "goggles":
      return (
        <group scale={2.6} position={[0, -0.08, 0]} rotation={[0.3, 0, 0]}>
          <GogglesModel quality={quality} />
        </group>
      );
    case "manual":
      return (
        <group scale={2.2} rotation={[1.2, 0, 0]}>
          <ManualModel />
        </group>
      );
  }
}

/**
 * A close-up of one item, picked up off the bench: drag (or swipe) to turn it over, and read what it is for.
 * A native <dialog>, so focus moves into it, Escape closes it, and focus returns to where it was.
 */
export function Inspector({ item, quality, onClose }: { item: ItemId; quality: Quality; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const info = KIT_ITEMS.find((i) => i.id === item)!;
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className={styles.inspector} aria-labelledby="inspect-title" aria-describedby="inspect-about" onClose={onClose} onCancel={onClose}>
      <div className={styles.inspectStage}>
        <Canvas dpr={quality === "high" ? [1, 1.75] : [1, 1]} camera={{ position: [0, 0.18, 1.15], fov: 32 }} gl={{ antialias: true }} onCreated={({ gl }) => (gl.toneMapping = THREE.ACESFilmicToneMapping)}>
          <Suspense fallback={null}>
            <ambientLight intensity={0.35} />
            <spotLight position={[1.2, 2, 2]} angle={0.5} penumbra={0.8} intensity={14} />
            <PresentationControls global snap={false} speed={1.4} rotation={[0.15, -0.4, 0]} polar={[-0.9, 0.9]} azimuth={[-Math.PI, Math.PI]}>
              <ItemModel item={item} quality={quality} />
            </PresentationControls>
            <Environment resolution={128} frames={1}>
              <Lightformer form="rect" intensity={2.5} position={[0, 2, 1]} rotation={[Math.PI / 2.5, 0, 0]} scale={[4, 2, 1]} />
              <Lightformer form="rect" intensity={1.4} position={[-2, 0.5, 0]} rotation={[0, Math.PI / 2, 0]} scale={[3, 1, 1]} color="#9fc6ff" />
              <Lightformer form="rect" intensity={1} position={[2, 0.5, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[3, 1, 1]} color="#7ee6ff" />
            </Environment>
          </Suspense>
        </Canvas>
        <p className={styles.inspectHint} aria-hidden="true">
          Drag to turn it over
        </p>
      </div>
      <div className={styles.inspectText}>
        <p className={styles.inspectKicker}>{info.inKit ? "In the kit" : "From the classroom"}</p>
        <h2 id="inspect-title" className={styles.inspectTitle}>
          {info.name}
        </h2>
        <p id="inspect-about">{info.about}</p>
        <form method="dialog">
          <button className="btn btn-solid" autoFocus>
            Put it back
          </button>
        </form>
      </div>
    </dialog>
  );
}

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") || probe.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function ThreeHeroViz() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = container.clientWidth || 560;
    const height = container.clientHeight || 420;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(6.2, 4.4, 7.6);
    camera.lookAt(0, 0.4, 0);

    // Lighting rig: warm key + cool hemisphere + cyan/blue rim
    const hemi = new THREE.HemisphereLight(0x60a5fa, 0x080d18, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1e0, 1.8);
    keyLight.position.set(6, 9, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.25);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Architectural grid base
    const grid = new THREE.GridHelper(12, 16, 0x3b82f6, 0x1e293b);
    grid.position.y = -0.85;
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.28;
    });
    rootGroup.add(grid);

    const disposables: Array<{ dispose: () => void }> = [];

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.72,
      roughness: 0.28,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.4,
      roughness: 0.58,
    });
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.9,
      metalness: 0.2,
      roughness: 0.2,
    });
    const blueGlowMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.75,
      metalness: 0.2,
      roughness: 0.25,
    });
    const alertGlowMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.1,
      metalness: 0.2,
      roughness: 0.2,
    });
    const healthyGlowMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 0.8,
      metalness: 0.2,
      roughness: 0.2,
    });
    disposables.push(chassisMat, trimMat, cyanGlowMat, blueGlowMat, alertGlowMat, healthyGlowMat);

    // Build composite 3-6 part server tower assembly
    function buildServerRack(
      x: number,
      z: number,
      heightScale: number,
      accentMat: THREE.Material
    ) {
      const rack = new THREE.Group();
      rack.position.set(x, -0.85, z);

      // 1. Plinth base
      const plinthGeo = new THREE.BoxGeometry(1.15, 0.14, 1.15);
      const plinth = new THREE.Mesh(plinthGeo, trimMat);
      plinth.position.y = 0.07;
      rack.add(plinth);

      // 2. Main anodized chassis
      const bodyH = 1.65 * heightScale;
      const bodyGeo = new THREE.BoxGeometry(0.95, bodyH, 0.95);
      const body = new THREE.Mesh(bodyGeo, chassisMat);
      body.position.y = 0.14 + bodyH / 2;
      rack.add(body);

      // 3. Top cap bevel plate
      const capGeo = new THREE.BoxGeometry(1.02, 0.08, 1.02);
      const cap = new THREE.Mesh(capGeo, trimMat);
      cap.position.y = 0.14 + bodyH + 0.04;
      rack.add(cap);

      // 4. Status telemetry ring
      const ringGeo = new THREE.TorusGeometry(0.32, 0.03, 10, 28);
      const ring = new THREE.Mesh(ringGeo, accentMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.14 + bodyH + 0.11;
      rack.add(ring);

      // 5. Blade slots on front face
      const slotCount = 3;
      const slotGeo = new THREE.BoxGeometry(0.68, 0.06, 0.04);
      for (let i = 0; i < slotCount; i++) {
        const slot = new THREE.Mesh(slotGeo, i === 0 ? accentMat : blueGlowMat);
        slot.position.set(0, 0.45 + i * 0.38 * heightScale, 0.48);
        rack.add(slot);
      }

      disposables.push(plinthGeo, bodyGeo, capGeo, ringGeo, slotGeo);
      return { rack, ring, topY: 0.14 + bodyH + 0.12 - 0.85 };
    }

    const nodes = [
      { pos: [0, 0] as [number, number], scale: 1.25, mat: cyanGlowMat }, // Core AI / Gateway
      { pos: [-2.4, -1.5] as [number, number], scale: 0.92, mat: healthyGlowMat },
      { pos: [2.4, -1.6] as [number, number], scale: 0.95, mat: blueGlowMat },
      { pos: [-2.2, 1.7] as [number, number], scale: 0.88, mat: healthyGlowMat },
      { pos: [2.3, 1.6] as [number, number], scale: 1.05, mat: alertGlowMat }, // Highlighted anomaly node
    ];

    const builtNodes = nodes.map((n) => {
      const built = buildServerRack(n.pos[0], n.pos[1], n.scale, n.mat);
      rootGroup.add(built.rack);
      return { ...built, x: n.pos[0], z: n.pos[1] };
    });

    // Edge connections + animated signal pulses
    const edgePairs: Array<[number, number]> = [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [1, 2],
      [3, 4],
    ];

    const pulseMeshes: Array<{
      mesh: THREE.Mesh;
      start: THREE.Vector3;
      end: THREE.Vector3;
      speed: number;
      offset: number;
    }> = [];

    const pulseGeo = new THREE.SphereGeometry(0.065, 12, 12);
    disposables.push(pulseGeo);

    edgePairs.forEach(([a, b], idx) => {
      const na = builtNodes[a];
      const nb = builtNodes[b];
      const start = new THREE.Vector3(na.x, na.topY, na.z);
      const end = new THREE.Vector3(nb.x, nb.topY, nb.z);
      const mid = start.clone().lerp(end, 0.5);
      mid.y += 0.45;

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.018, 8, false);
      const isAlertEdge = a === 4 || b === 4;
      const lineMat = new THREE.MeshBasicMaterial({
        color: isAlertEdge ? 0xf43f5e : 0x3b82f6,
        transparent: true,
        opacity: isAlertEdge ? 0.65 : 0.4,
      });
      const tube = new THREE.Mesh(tubeGeo, lineMat);
      rootGroup.add(tube);
      disposables.push(tubeGeo, lineMat);

      const pulse = new THREE.Mesh(pulseGeo, isAlertEdge ? alertGlowMat : cyanGlowMat);
      rootGroup.add(pulse);
      pulseMeshes.push({
        mesh: pulse,
        start,
        end,
        speed: 0.45 + idx * 0.07,
        offset: idx * 0.23,
      });
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== "function") {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const elapsed = clock.getElapsedTime();

      rootGroup.rotation.y = Math.sin(elapsed * 0.22) * 0.22 + 0.35;

      builtNodes.forEach((n, idx) => {
        n.ring.position.y = n.topY + 0.85 + Math.sin(elapsed * 1.8 + idx) * 0.03;
      });

      pulseMeshes.forEach((p) => {
        const t = (elapsed * p.speed + p.offset) % 1;
        _vecA.copy(p.start).lerp(p.end, t);
        _vecB.set(0, Math.sin(t * Math.PI) * 0.45, 0);
        p.mesh.position.copy(_vecA).add(_vecB);
      });

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 560;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener("resize", handleResize);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, []);

  if (webglFailed) {
    return (
      <div className="relative flex h-[400px] w-full items-center justify-center rounded-xl border border-slate-800 bg-[#0D1422] p-8">
        <svg viewBox="0 0 400 280" className="h-full w-full max-w-md" aria-label="Infrastructure network diagram">
          <line x1="200" y1="140" x2="90" y2="75" stroke="#3B82F6" strokeOpacity="0.4" strokeWidth="2" />
          <line x1="200" y1="140" x2="310" y2="75" stroke="#3B82F6" strokeOpacity="0.4" strokeWidth="2" />
          <line x1="200" y1="140" x2="90" y2="210" stroke="#22D3EE" strokeOpacity="0.5" strokeWidth="2" />
          <line x1="200" y1="140" x2="310" y2="210" stroke="#F43F5E" strokeOpacity="0.7" strokeWidth="2" strokeDasharray="5 4" />
          <circle cx="200" cy="140" r="24" fill="#172235" stroke="#22D3EE" strokeWidth="2" />
          <circle cx="90" cy="75" r="18" fill="#172235" stroke="#22C55E" strokeWidth="2" />
          <circle cx="310" cy="75" r="18" fill="#172235" stroke="#3B82F6" strokeWidth="2" />
          <circle cx="90" cy="210" r="18" fill="#172235" stroke="#22C55E" strokeWidth="2" />
          <circle cx="310" cy="210" r="20" fill="#172235" stroke="#F43F5E" strokeWidth="2" />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="relative h-[380px] w-full lg:h-[440px]"
      aria-label="Animated 3D infrastructure topology visualization"
    />
  );
}

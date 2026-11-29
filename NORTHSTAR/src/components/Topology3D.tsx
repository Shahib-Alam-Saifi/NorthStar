import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RotateCcw, ZoomIn, ZoomOut, Box, Network } from "lucide-react";
import { ServiceEdgeData, ServiceNodeData } from "../types/sentinel";

interface Topology3DProps {
  services: ServiceNodeData[];
  edges: ServiceEdgeData[];
  selectedServiceId: string | null;
  onSelectService: (id: string) => void;
  propagationEdges?: Array<[string, string]>;
  heightClass?: string;
}

const _mouse = new THREE.Vector2();
const _targetPos = new THREE.Vector3();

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

const STATUS_HEX: Record<string, number> = {
  healthy: 0x22c55e,
  warning: 0xf59e0b,
  affected: 0xf43f5e,
  selected: 0x22d3ee,
};

export function Topology3D({
  services,
  edges,
  selectedServiceId,
  onSelectService,
  propagationEdges = [],
  heightClass = "h-[520px]",
}: Topology3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [hoveredService, setHoveredService] = useState<ServiceNodeData | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Refs so Three.js loop stays mounted and never tears down on React state changes
  const servicesRef = useRef(services);
  const selectedRef = useRef(selectedServiceId);
  const onSelectRef = useRef(onSelectService);
  const propagationRef = useRef(propagationEdges);
  const cameraActionRef = useRef<{ zoomDelta: number; reset: boolean }>({
    zoomDelta: 0,
    reset: false,
  });

  servicesRef.current = services;
  selectedRef.current = selectedServiceId;
  onSelectRef.current = onSelectService;
  propagationRef.current = propagationEdges;

  useEffect(() => {
    if (viewMode !== "3d") return;
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglUnavailable(true);
      setViewMode("2d");
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0x080d18, 1);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x080d18, 0.025);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 120);
    const defaultCamPos = new THREE.Vector3(0, 8.8, 12.2);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.minDistance = 5;
    controls.maxDistance = 24;
    controls.target.set(0, 0.5, 0);

    // Lighting
    scene.add(new THREE.HemisphereLight(0x60a5fa, 0x080d18, 0.9));
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.8);
    keyLight.position.set(8, 12, 8);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.1);
    rimLight.position.set(-8, 6, -8);
    scene.add(rimLight);

    // Architectural grid floor
    const grid = new THREE.GridHelper(22, 22, 0x1e3a8a, 0x111827);
    grid.position.y = 0;
    scene.add(grid);

    const disposables: Array<{ dispose: () => void }> = [];
    const clickables: THREE.Object3D[] = [];
    const nodeObjects = new Map<
      string,
      {
        group: THREE.Group;
        beaconMat: THREE.MeshStandardMaterial;
        ring: THREE.Mesh;
        hitbox: THREE.Mesh;
      }
    >();

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x172235,
      metalness: 0.7,
      roughness: 0.3,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x0d1422,
      metalness: 0.5,
      roughness: 0.55,
    });
    disposables.push(chassisMat, darkMetalMat);

    // Build 3-6 part composite procedural service node
    services.forEach((svc) => {
      const group = new THREE.Group();
      group.position.set(svc.position3D[0], 0, svc.position3D[2]);

      // 1. Grounded plinth
      const plinthGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.14, 24);
      const plinth = new THREE.Mesh(plinthGeo, darkMetalMat);
      plinth.position.y = 0.07;
      group.add(plinth);

      // 2. Service housing based on type
      let bodyGeo: THREE.BufferGeometry;
      if (svc.type === "database") {
        bodyGeo = new THREE.CylinderGeometry(0.68, 0.68, 1.25, 24);
      } else if (svc.type === "gateway" || svc.type === "auth") {
        bodyGeo = new THREE.CylinderGeometry(0.72, 0.72, 1.15, 6);
      } else {
        bodyGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
      }
      const body = new THREE.Mesh(bodyGeo, chassisMat);
      body.position.y = 0.78;
      group.add(body);

      // 3. Cap plate
      const capGeo = new THREE.CylinderGeometry(0.58, 0.65, 0.1, 16);
      const cap = new THREE.Mesh(capGeo, darkMetalMat);
      cap.position.y = 1.44;
      group.add(cap);

      // 4. Semantic status beacon ring
      const beaconMat = new THREE.MeshStandardMaterial({
        color: STATUS_HEX[svc.status] || STATUS_HEX.healthy,
        emissive: STATUS_HEX[svc.status] || STATUS_HEX.healthy,
        emissiveIntensity: 0.85,
        metalness: 0.25,
        roughness: 0.2,
      });
      const ringGeo = new THREE.TorusGeometry(0.72, 0.055, 12, 32);
      const ring = new THREE.Mesh(ringGeo, beaconMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 1.56;
      group.add(ring);

      // 5. Simplified invisible raycast hitbox
      const hitboxGeo = new THREE.BoxGeometry(1.7, 2.0, 1.7);
      const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);
      hitbox.position.y = 0.95;
      hitbox.userData.serviceId = svc.id;
      hitbox.layers.set(1);
      group.add(hitbox);
      clickables.push(hitbox);

      disposables.push(plinthGeo, bodyGeo, capGeo, beaconMat, ringGeo, hitboxGeo, hitboxMat);
      scene.add(group);
      nodeObjects.set(svc.id, { group, beaconMat, ring, hitbox });
    });

    // Connection tubes
    const edgeMeshes: Array<{
      from: string;
      to: string;
      mat: THREE.MeshBasicMaterial;
      pulse: THREE.Mesh;
      start: THREE.Vector3;
      end: THREE.Vector3;
      speed: number;
    }> = [];

    const pulseGeo = new THREE.SphereGeometry(0.08, 10, 10);
    const pulseMatNormal = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const pulseMatAlert = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    disposables.push(pulseGeo, pulseMatNormal, pulseMatAlert);

    const posMap = new Map(services.map((s) => [s.id, new THREE.Vector3(s.position3D[0], 0.85, s.position3D[2])]));

    edges.forEach((edge, idx) => {
      const start = posMap.get(edge.from);
      const end = posMap.get(edge.to);
      if (!start || !end) return;

      const mid = start.clone().lerp(end, 0.5);
      mid.y += 0.45;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const tubeGeo = new THREE.TubeGeometry(curve, 20, 0.025, 8, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.35,
      });
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      scene.add(tube);

      const pulse = new THREE.Mesh(pulseGeo, pulseMatNormal);
      scene.add(pulse);

      disposables.push(tubeGeo, tubeMat);
      edgeMeshes.push({
        from: edge.from,
        to: edge.to,
        mat: tubeMat,
        pulse,
        start,
        end,
        speed: 0.4 + (idx % 4) * 0.08,
      });
    });

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);

    let lastMove = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const updateMouse = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return; // Was orbit drag, not click
      updateMouse(e);
      raycaster.setFromCamera(_mouse, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0) {
        const id = hits[0].object.userData.serviceId as string;
        onSelectRef.current(id);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMove < 50) return;
      lastMove = now;
      updateMouse(e);
      raycaster.setFromCamera(_mouse, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0) {
        const id = hits[0].object.userData.serviceId as string;
        const found = servicesRef.current.find((s) => s.id === id) || null;
        setHoveredService(found);
        renderer.domElement.style.cursor = "pointer";
      } else {
        setHoveredService(null);
        renderer.domElement.style.cursor = "grab";
      }
    };

    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);
    renderer.domElement.addEventListener("pointermove", handlePointerMove);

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

      // Apply camera buttons cleanly
      if (cameraActionRef.current.reset) {
        camera.position.copy(defaultCamPos);
        controls.target.set(0, 0.5, 0);
        cameraActionRef.current.reset = false;
      }
      if (cameraActionRef.current.zoomDelta !== 0) {
        _targetPos.copy(camera.position).sub(controls.target);
        _targetPos.multiplyScalar(cameraActionRef.current.zoomDelta > 0 ? 0.85 : 1.18);
        if (_targetPos.length() >= 5 && _targetPos.length() <= 24) {
          camera.position.copy(controls.target).add(_targetPos);
        }
        cameraActionRef.current.zoomDelta = 0;
      }

      controls.update();

      // Sync semantic colors from React refs without recreating scene
      const currentServices = servicesRef.current;
      const activeSelected = selectedRef.current;
      const activeProps = propagationRef.current;

      currentServices.forEach((svc) => {
        const obj = nodeObjects.get(svc.id);
        if (!obj) return;
        const isSelected = svc.id === activeSelected;
        const hex = isSelected
          ? STATUS_HEX.selected
          : STATUS_HEX[svc.status] ?? STATUS_HEX.healthy;
        obj.beaconMat.color.setHex(hex);
        obj.beaconMat.emissive.setHex(hex);
        obj.beaconMat.emissiveIntensity = isSelected ? 1.35 : svc.status === "affected" ? 1.15 : 0.75;
        obj.ring.position.y = 1.56 + (isSelected ? 0.14 : Math.sin(elapsed * 2 + svc.position3D[0]) * 0.03);
      });

      edgeMeshes.forEach((em, idx) => {
        const isProp = activeProps.some(
          ([a, b]) => (a === em.from && b === em.to) || (a === em.to && b === em.from)
        );
        const isConnectedToSelected =
          activeSelected && (em.from === activeSelected || em.to === activeSelected);

        if (isProp) {
          em.mat.color.setHex(0xf43f5e);
          em.mat.opacity = 0.85;
          em.pulse.material = pulseMatAlert;
        } else if (isConnectedToSelected) {
          em.mat.color.setHex(0x22d3ee);
          em.mat.opacity = 0.8;
          em.pulse.material = pulseMatNormal;
        } else {
          em.mat.color.setHex(0x3b82f6);
          em.mat.opacity = 0.3;
          em.pulse.material = pulseMatNormal;
        }

        const t = (elapsed * em.speed + idx * 0.17) % 1;
        _targetPos.copy(em.start).lerp(em.end, t);
        _targetPos.y += Math.sin(t * Math.PI) * 0.45;
        em.pulse.position.copy(_targetPos);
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
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 520;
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
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [viewMode, services.length, edges.length]);

  const statusBadgeStyle = (status: ServiceNodeData["status"], isSelected: boolean) => {
    if (isSelected) return "border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]";
    if (status === "affected") return "border-[#F43F5E] bg-[#F43F5E]/15 text-[#F43F5E]";
    if (status === "warning") return "border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]";
    return "border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]";
  };

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800/80 bg-[#080D18]">
      {/* Top-left semantic legend (solid background, no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-slate-800 bg-[#0D1422]/95 px-3 py-1.5 text-xs text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-xs bg-[#22C55E]" /> Healthy
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-xs bg-[#F59E0B]" /> Warning
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-xs bg-[#F43F5E]" /> Affected
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-xs bg-[#22D3EE]" /> Selected
        </span>
      </div>

      {/* Hover readout */}
      {hoveredService && (
        <div className="pointer-events-none absolute top-3 right-3 z-10 rounded-lg border border-slate-700 bg-[#0D1422]/95 px-3 py-2 text-xs text-slate-200">
          <div className="font-semibold text-white">{hoveredService.name}</div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
            {hoveredService.status.toUpperCase()} · {hoveredService.latencyMs}ms · {hoveredService.errorRatePct}% err
          </div>
        </div>
      )}

      {viewMode === "3d" && !webglUnavailable ? (
        <div ref={mountRef} className={`w-full ${heightClass}`} />
      ) : (
        <div className={`relative w-full ${heightClass} bg-grid-pattern p-6`}>
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {edges.map((edge, idx) => {
              const fromNode = services.find((s) => s.id === edge.from);
              const toNode = services.find((s) => s.id === edge.to);
              if (!fromNode || !toNode) return null;
              const isProp = propagationEdges.some(
                ([a, b]) => (a === edge.from && b === edge.to) || (a === edge.to && b === edge.from)
              );
              const isConnected =
                selectedServiceId && (edge.from === selectedServiceId || edge.to === selectedServiceId);
              return (
                <line
                  key={idx}
                  x1={fromNode.position2D.x}
                  y1={fromNode.position2D.y}
                  x2={toNode.position2D.x}
                  y2={toNode.position2D.y}
                  stroke={isProp ? "#F43F5E" : isConnected ? "#22D3EE" : "#3B82F6"}
                  strokeOpacity={isProp ? 0.9 : isConnected ? 0.85 : 0.35}
                  strokeWidth={isProp ? "0.65" : "0.4"}
                  strokeDasharray={isProp ? "1.5 1" : undefined}
                />
              );
            })}
          </svg>

          {services.map((svc) => {
            const isSelected = svc.id === selectedServiceId;
            return (
              <button
                key={svc.id}
                type="button"
                onClick={() => onSelectService(svc.id)}
                style={{ left: `${svc.position2D.x}%`, top: `${svc.position2D.y}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-lg border px-3 py-2 text-left transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-[#22D3EE] ${statusBadgeStyle(
                  svc.status,
                  isSelected
                )} bg-[#0D1422]`}
              >
                <div className="text-xs font-semibold text-white whitespace-nowrap">{svc.name}</div>
                <div className="font-mono text-[10px] text-slate-400 tabular-nums whitespace-nowrap">
                  {svc.status} · {svc.latencyMs}ms
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Compact bottom control dock */}
      <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0D1422]/95 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => setViewMode(viewMode === "3d" ? "2d" : "3d")}
          disabled={webglUnavailable}
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
        >
          {viewMode === "3d" ? <Network className="h-3.5 w-3.5 text-[#22D3EE]" /> : <Box className="h-3.5 w-3.5 text-[#22D3EE]" />}
          {viewMode === "3d" ? "Switch to 2D Map" : "Switch to 3D View"}
        </button>

        {viewMode === "3d" && (
          <>
            <span className="h-4 w-px bg-slate-800" />
            <button
              type="button"
              onClick={() => {
                cameraActionRef.current.zoomDelta = 1;
              }}
              title="Zoom in"
              aria-label="Zoom in"
              className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                cameraActionRef.current.zoomDelta = -1;
              }}
              title="Zoom out"
              aria-label="Zoom out"
              className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                cameraActionRef.current.reset = true;
              }}
              title="Reset camera"
              aria-label="Reset camera"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </>
        )}
      </div>
    </div>
  );
}

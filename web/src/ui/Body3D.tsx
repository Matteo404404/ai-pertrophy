import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, HemisphereLight, Mesh,
  MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { parseBody, shadeColor } from '../core/bodyfile';
import type { Muscle } from '../core/types';
import type { BodyViewProps } from './BodyMap';

let geometries: Promise<{ id: Muscle | 'other'; geo: BufferGeometry }[]> | null = null;

function loadGeometries() {
  geometries ??= fetch(new URL('body.bin', document.baseURI)).then((r) => {
    if (!r.ok) throw new Error(`body.bin: ${r.status}`);
    return r.arrayBuffer();
  }).then((buf) => parseBody(buf).map((p) => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(p.positions, 3));
    geo.setIndex(new BufferAttribute(p.indices, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return { id: p.id, geo };
  })).catch((e) => { geometries = null; throw e; });
  return geometries;
}

const HOME = { target: new Vector3(0, 86, 0), dist: 335 };
const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Body3D({ shade, selected, onSelect, height = 420, view, label }: BodyViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ paint: () => void; face: (azimuth: number) => void; reset: () => void } | null>(null);
  const props = useRef({ shade, selected, onSelect });
  props.current = { shade, selected, onSelect };
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};
    loadGeometries().then((parts) => {
      if (disposed) return;
      let renderer: WebGLRenderer;
      try {
        renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
      } catch {
        setState('failed');
        return;
      }
      renderer.setPixelRatio(Math.min(2, devicePixelRatio));
      el.prepend(renderer.domElement);
      renderer.domElement.className = 'body3d-canvas';
      const scene = new Scene();
      const camera = new PerspectiveCamera(30, 1, 10, 2000);
      scene.add(new HemisphereLight(0xdfe6ff, 0x1a1410, 1.1));
      scene.add(new AmbientLight(0xffffff, 0.25));
      const key = new DirectionalLight(0xffffff, 1.6);
      key.position.set(120, 260, 260);
      const rim = new DirectionalLight(0xffd9a8, 0.9);
      rim.position.set(-200, 120, -260);
      scene.add(key, rim);
      const meshes = parts.map(({ id, geo }) => {
        const m = new Mesh(geo, new MeshStandardMaterial({ roughness: 0.62, metalness: 0.05 }));
        m.userData.id = id;
        scene.add(m);
        return m;
      });
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(HOME.target);
      camera.position.set(0, HOME.target.y, HOME.dist);
      controls.minDistance = 70;
      controls.maxDistance = 520;
      controls.minPolarAngle = Math.PI * 0.18;
      controls.maxPolarAngle = Math.PI * 0.82;
      controls.enableDamping = !reducedMotion();
      controls.dampingFactor = 0.12;
      controls.rotateSpeed = 0.8;
      controls.update();

      let raf = 0;
      let tween: { t0: number; from: { az: number; dist: number; target: Vector3 }; to: { az: number; dist: number; target: Vector3 } } | null = null;
      const frame = (now: number) => {
        raf = 0;
        if (tween) {
          const k = Math.min(1, (now - tween.t0) / 420);
          const e = 1 - Math.pow(1 - k, 3);
          let d = tween.to.az - tween.from.az;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          const az = tween.from.az + d * e, dist = tween.from.dist + (tween.to.dist - tween.from.dist) * e;
          controls.target.lerpVectors(tween.from.target, tween.to.target, e);
          camera.position.set(controls.target.x + dist * Math.sin(az), controls.target.y, controls.target.z + dist * Math.cos(az));
          if (k >= 1) tween = null;
        }
        controls.update();
        renderer.render(scene, camera);
        if (tween) raf = requestAnimationFrame(frame);
      };
      const request = () => { if (!raf) raf = requestAnimationFrame(frame); };
      controls.addEventListener('change', request);

      const goTo = (az: number, dist: number, target: Vector3) => {
        const from = { az: controls.getAzimuthalAngle(), dist: camera.position.distanceTo(controls.target), target: controls.target.clone() };
        if (reducedMotion()) {
          controls.target.copy(target);
          camera.position.set(target.x + dist * Math.sin(az), target.y, target.z + dist * Math.cos(az));
        } else tween = { t0: performance.now(), from, to: { az, dist, target: target.clone() } };
        request();
      };
      const paint = () => {
        const base = css('--body-base', '#565a63'), accent = css('--accent', '#f0a63a'), cool = css('--cool', '#5b8def');
        const rest = new Color(css('--body-rest', '#3a3d44'));
        const { shade: sh, selected: sel } = props.current;
        for (const m of meshes) {
          const mat = m.material as MeshStandardMaterial;
          const id = m.userData.id as Muscle | 'other';
          if (id === 'other') mat.color.copy(rest);
          else {
            const [r, g, b] = shadeColor(sh[id], base, accent, cool);
            mat.color.setRGB(r / 255, g / 255, b / 255, 'srgb');
          }
          mat.emissive.set(id === sel ? accent : '#000000');
          mat.emissiveIntensity = id === sel ? 0.45 : 0;
        }
        request();
      };
      api.current = {
        paint,
        face: (az) => goTo(az, camera.position.distanceTo(controls.target), controls.target.clone()),
        reset: () => goTo(0, HOME.dist, HOME.target),
      };
      paint();
      // repaint when the theme changes the colour variables
      const themeObs = new MutationObserver(paint);
      themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

      // Tap selects a muscle, a second tap within 300 ms resets the view.
      const ray = new Raycaster();
      let down: { x: number; y: number; t: number } | null = null;
      let lastTap = 0;
      const onDown = (e: PointerEvent) => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; };
      const onUp = (e: PointerEvent) => {
        if (!down || !e.isPrimary || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || performance.now() - down.t > 350) return;
        const now = performance.now();
        if (now - lastTap < 300) { lastTap = 0; api.current?.reset(); return; }
        lastTap = now;
        const r = renderer.domElement.getBoundingClientRect();
        ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
        // A ray through a gap between muscles (the sternum, the linea alba) would reach the far
        // side of the body; only hits nearer than the body's centre count.
        const hit = ray.intersectObjects(meshes, false)[0];
        if (hit && hit.distance > camera.position.distanceTo(controls.target) + 4) { props.current.onSelect?.(null); return; }
        const id = hit?.object.userData.id as Muscle | 'other' | undefined;
        props.current.onSelect?.(id && id !== 'other' ? id : null);
      };
      renderer.domElement.addEventListener('pointerdown', onDown);
      renderer.domElement.addEventListener('pointerup', onUp);
      const onLost = (e: Event) => { e.preventDefault(); setState('failed'); };
      renderer.domElement.addEventListener('webglcontextlost', onLost);

      const resize = () => {
        const w = el.clientWidth, h = el.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        request();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(el);
      resize();
      setState('ready');
      cleanup = () => {
        ro.disconnect();
        themeObs.disconnect();
        cancelAnimationFrame(raf);
        controls.dispose();
        for (const m of meshes) (m.material as MeshStandardMaterial).dispose();
        renderer.domElement.removeEventListener('webglcontextlost', onLost);
        renderer.dispose();
        renderer.domElement.remove();
        api.current = null;
      };
    }, () => !disposed && setState('failed'));
    return () => { disposed = true; cleanup(); };
  }, []);

  useEffect(() => { api.current?.paint(); }, [shade, selected]);
  useEffect(() => { if (view != null) api.current?.face(view === 'back' ? Math.PI : 0); }, [view]);

  return (
    <div ref={host} className="body3d" style={{ height }}>
      {state === 'loading' && <div className="body3d-wait" aria-hidden="true" />}
      {state === 'failed' && <p className="muted small body3d-fail">The 3D view could not start on this device. The numbers below are the same data.</p>}
      {state === 'ready' && (
        <div className="body3d-tools">
          <button type="button" className="chip" onClick={() => api.current?.face(0)}>Front</button>
          <button type="button" className="chip" onClick={() => api.current?.face(Math.PI)}>Back</button>
          <button type="button" className="chip" onClick={() => api.current?.reset()}>Reset</button>
        </div>
      )}
      {label && <div className="body3d-label" aria-live="polite">{label}</div>}
    </div>
  );
}

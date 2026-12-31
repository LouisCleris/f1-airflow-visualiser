// Visual polish for the F1 scene: what the car's paint reflects, and the soft shadow where it meets the road. Neither
// touches the airflow, the track or the camera.

import * as THREE from 'three';

/**
 * What the car reflects: the dusk sky's greys, with long soft light panels overhead and to the sides, like a studio.
 * Applied to the car's materials only, so the track and sky look as before.
 */
export function createCarReflections(renderer) {
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d;
      void main(){ float h = normalize(d).y;
        vec3 sky = mix(vec3(0.2, 0.22, 0.26), vec3(0.05, 0.06, 0.08), smoothstep(0.0, 0.75, h));
        gl_FragColor = vec4(mix(vec3(0.035, 0.037, 0.042), sky, smoothstep(-0.06, 0.05, h)), 1.0); }`,
  }));
  s.add(dome);
  const panel = (w, h, pos, k, tint = [1, 1, 1]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...tint).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel(5, 26, [7, 17, 3], 3.4);
  panel(3, 26, [-9, 14, -2], 1.6, [0.85, 0.92, 1]);
  panel(26, 3, [22, 5, 0], .8);
  panel(26, 3, [-22, 5, 0], .7, [0.85, 0.92, 1]);
  panel(12, 3, [0, 7, 22], .8);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(s, 0.015);
  pmrem.dispose();
  s.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
  return target.texture;
}

/** Gives every material of the car the reflections above, and its paint a thin clear coat. */
export function polishCar(root, envMap) {
  const done = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const convert = (m) => {
      if (done.has(m)) return done.get(m);
      let out = m;
      if (m.name === 'Bodywork') {
        out = new THREE.MeshPhysicalMaterial({ color: m.color.clone().multiplyScalar(0.82), metalness: m.metalness, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.16, side: m.side });
        out.name = m.name;
      }
      out.envMap = envMap;
      out.envMapIntensity = m.name === 'Tyre rubber' ? 0.5 : 1;
      done.set(m, out);
      return out;
    };
    o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
  });
}

/**
 * The soft dark patch under the car. The car is drawn once from below, keeping only how near each point is to the
 * road, and blurred; after that it is one flat picture, so it costs nothing per frame.
 */
export function createContactShadow(renderer, scene, car, { size = 1024, height = 0.75, blur = 9, opacity = 0.85 } = {}) {
  const box = new THREE.Box3().setFromObject(car);
  const w = box.max.x - box.min.x + 1.2, l = box.max.z - box.min.z + 1.2;
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, l / 2, -l / 2, 0, height);
  cam.position.set(cx, 0, cz);
  cam.up.set(0, 0, 1);
  cam.lookAt(cx, 1, cz);
  const make = () => new THREE.WebGLRenderTarget(Math.round((size * w) / l), size, { type: THREE.HalfFloatType });
  const a = make(), b = make();

  const depth = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'varying float vH; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vH = p.y; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying float vH; void main(){ float k = 1.0 - clamp(vH / ${height.toFixed(3)}, 0.0, 1.0); gl_FragColor = vec4(k * k, 0.0, 0.0, 1.0); }`,
  });
  const stage = new THREE.Scene();
  const parent = car.parent;
  stage.add(car);
  stage.overrideMaterial = depth;
  const before = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  renderer.setClearColor(0x000000, 1);
  renderer.setRenderTarget(a);
  renderer.clear();
  renderer.render(stage, cam);
  if (parent) parent.add(car); else stage.remove(car);

  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, d: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform vec2 d; varying vec2 vUv;
      void main(){ float s = 0.0, w = 0.0; for (int i = -8; i <= 8; i++) { float f = float(i) / 4.0, g = exp(-0.5 * f * f); s += g * texture2D(map, vUv + d * float(i) / 8.0).r; w += g; } gl_FragColor = vec4(s / w, 0.0, 0.0, 1.0); }`,
    depthTest: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat);
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  let src = a, dst = b;
  for (const k of [1, 0.45]) for (const dir of [[1 / a.width, 0], [0, 1 / a.height]]) {
    blurMat.uniforms.map.value = src.texture;
    blurMat.uniforms.d.value.set(dir[0] * blur * 2 * k, dir[1] * blur * 2 * k);
    renderer.setRenderTarget(dst);
    renderer.render(quadScene, quadCam);
    [src, dst] = [dst, src];
  }
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.color, before.alpha);
  dst.dispose(); depth.dispose(); blurMat.dispose(); quad.geometry.dispose();

  // Laid flat on the road. World position picks the texel, through the same camera that drew it.
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.ShaderMaterial({
    uniforms: { map: { value: src.texture }, vp: { value: new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse) }, opacity: { value: opacity } },
    vertexShader: 'uniform mat4 vp; varying vec2 vUv; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vUv = (vp * p).xy * 0.5 + 0.5; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: 'uniform sampler2D map; uniform float opacity; varying vec2 vUv; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, opacity * min(1.0, texture2D(map, vUv).r * 1.15)); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  }));
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(cx, 0.001, cz);
  plane.renderOrder = -10; // on the road, before the flow lines
  plane.name = 'Contact Shadow';
  return plane;
}

import * as THREE from "three";

/** Tekstur langit mencakup elevasi 90° hingga -11.25° (16:4.5 dari equirect). */
const SKY_UV = `
  vec4 skyTex(sampler2D m, vec3 d, float rot) {
    float el = asin(clamp(d.y, -1., 1.)) * 57.29578;
    float u = atan(d.z, d.x) * .15915494 + .5 + rot;
    float v = clamp(1. - (90. - el) / 101.25, .004, .996);
    return texture2D(m, vec2(u, v));
  }`;

export interface SkyOptions {
  tex: THREE.Texture;
  rot: number;
  /** warna kabut di cakrawala (ruang sRGB) */
  haze: THREE.Color;
  hazeTop: number;
  ground: THREE.Color;
  envGain: number;
  envBoost: number;
}

export function sunDirection(u: number, elevDeg: number, rot: number) {
  const a = (u - 0.5 - rot) * Math.PI * 2;
  const e = (elevDeg * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
}

export function makeSkyDome(o: SkyOptions) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { m: { value: o.tex }, rot: { value: o.rot }, haze: { value: new THREE.Vector3(o.haze.r, o.haze.g, o.haze.b) }, top: { value: o.hazeTop } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: `uniform sampler2D m; uniform float rot; uniform vec3 haze; uniform float top; varying vec3 vD; ${SKY_UV}
      void main(){ vec3 d = normalize(vD); vec3 c = skyTex(m, d, rot).rgb; c = pow(c, vec3(1./2.2));
      c = mix(c, haze, smoothstep(top, -.004, d.y)); gl_FragColor = vec4(c, 1.); }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** Peta lingkungan PMREM untuk pantulan realistis pada bodi mobil. */
export function makeEnvironment(renderer: THREE.WebGLRenderer, o: SkyOptions, extra?: (scene: THREE.Scene) => void) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    uniforms: { m: { value: o.tex }, rot: { value: o.rot }, g: { value: o.ground }, gain: { value: o.envGain }, boost: { value: o.envBoost } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D m; uniform float rot; uniform vec3 g; uniform float gain; uniform float boost; varying vec3 vD; ${SKY_UV}
      void main(){ vec3 d = normalize(vD); vec3 c = skyTex(m, vec3(d.x, max(d.y, .0), d.z), rot).rgb;
      float l = max(c.r, max(c.g, c.b)); c *= gain * (1. + boost * smoothstep(.8, 1., l));
      float k = smoothstep(.012, -.02, d.y); c = mix(c, g * (1. + .5 * d.y), k); gl_FragColor = vec4(c, 1.); }`,
    side: THREE.BackSide,
    toneMapped: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), mat);
  scene.add(dome);
  extra?.(scene);
  const p = new THREE.PMREMGenerator(renderer);
  const rt = p.fromScene(scene, 0, 0.1, 100);
  p.dispose();
  mat.dispose();
  dome.geometry.dispose();
  return rt;
}

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface PostFXBundle {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  resize: (w: number, h: number) => void;
}

export function setupGTA6PostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera
): PostFXBundle {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const w = Math.max(1, renderer.domElement.clientWidth || 1280);
  const h = Math.max(1, renderer.domElement.clientHeight || 720);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.38, 0.55, 0.92);
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    composer,
    bloomPass,
    resize: (nw: number, nh: number) => {
      composer.setSize(nw, nh);
      bloomPass.setSize(nw, nh);
    },
  };
}

export function setupPBRReflections(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.65;
  pmrem.dispose();
}

export interface SkyDomeHandle {
  mesh: THREE.Mesh;
  uniforms: {
    uZenith: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uNightFactor: { value: number };
    uFlash: { value: number };
    uTime: { value: number };
  };
}

export function createViceSkyDome(): SkyDomeHandle {
  const uniforms = {
    uZenith: { value: new THREE.Color('#0f3a6b') },
    uMid: { value: new THREE.Color('#e8788a') },
    uHorizon: { value: new THREE.Color('#ffbd73') },
    uSunDir: { value: new THREE.Vector3(0.4, 0.25, -0.85).normalize() },
    uSunColor: { value: new THREE.Color('#fff2c6') },
    uNightFactor: { value: 0.0 },
    uFlash: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      uniform float uFlash;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.26, h));
        sky = mix(sky, uZenith, smoothstep(0.22, 0.85, h));

        // Glowing sun disc & Vice City atmospheric scatter halo
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        sky += uSunColor * pow(sunAmt, 10.0) * 0.42 * (1.0 - uNightFactor * 0.7);
        sky += vec3(1.5, 1.35, 1.0) * smoothstep(0.996, 0.999, sunAmt) * (1.0 - uNightFactor);

        // Soft glowing night moon
        vec3 moonDir = normalize(vec3(-uSunDir.x, max(0.18, -uSunDir.y), -uSunDir.z));
        float moonAmt = max(dot(dir, moonDir), 0.0);
        sky += vec3(0.85, 0.92, 1.2) * smoothstep(0.997, 0.9992, moonAmt) * uNightFactor;
        sky += vec3(0.18, 0.28, 0.48) * pow(moonAmt, 18.0) * uNightFactor;

        // Crisp procedural stars fading in at night
        if (uNightFactor > 0.05 && dir.y > 0.08) {
          vec2 uv = floor(dir.xz / (dir.y + 0.25) * 140.0);
          float s = hash(uv);
          if (s > 0.994) {
            float twinkle = 0.6 + 0.4 * sin(uTime * 3.0 + s * 200.0);
            sky += vec3(0.9, 0.95, 1.1) * twinkle * uNightFactor * smoothstep(0.08, 0.4, dir.y);
          }
        }

        // Electric storm lightning flash
        sky += vec3(0.85, 0.92, 1.35) * uFlash;

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export interface OceanShaderHandle {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uShallow: { value: THREE.Color };
    uDeep: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
  };
}

export function createGLSLOcean(coastZ: number): OceanShaderHandle {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.25, -0.85).normalize() },
    uSunColor: { value: new THREE.Color('#ffdca8') },
    uShallow: { value: new THREE.Color('#14b8a6') },
    uDeep: { value: new THREE.Color('#072f5f') },
    uSkyColor: { value: new THREE.Color('#ffbd73') },
  };

  const geo = new THREE.PlaneGeometry(1600, 320, 88, 30);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vWave;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w1 = sin(p.x * 0.05 + uTime * 1.65) * 0.48;
        float w2 = cos(p.z * 0.08 + uTime * 1.25) * 0.36;
        float w3 = sin((p.x + p.z) * 0.035 - uTime * 2.1) * 0.26;
        p.y += w1 + w2 + w3;
        vWave = (w1 + w2 + w3);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSkyColor;
      varying vec3 vWorldPos;
      varying float vWave;
      varying vec2 vUv;

      void main() {
        vec3 N = normalize(vec3(
          cos(vWorldPos.x * 0.05 + uTime * 1.65) * -0.12,
          1.0,
          sin(vWorldPos.z * 0.08 + uTime * 1.25) * 0.14
        ));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
        float depth = smoothstep(0.0, 0.45, 1.0 - vUv.y);
        vec3 baseCol = mix(uShallow, uDeep, depth);

        // Rolling white shoreline foam near the golden beach edge
        float shoreEdge = smoothstep(0.9, 1.0, vUv.y + sin(vWorldPos.x * 0.09 + uTime * 2.2) * 0.015);
        float crestFoam = smoothstep(0.68, 1.05, vWave) * 0.25;
        vec3 waterCol = mix(baseCol, uSkyColor, fresnel * 0.65);

        // Crisp sun/sunset specular glitter path
        float spec = pow(max(dot(N, H), 0.0), 64.0) * 1.6;
        waterCol += uSunColor * spec;
        waterCol = mix(waterCol, vec3(0.96, 0.99, 1.0), clamp(shoreEdge * 0.78 + crestFoam, 0.0, 0.85));

        gl_FragColor = vec4(waterCol, 0.94);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(240, -0.25, coastZ + 148);
  return { mesh, uniforms };
}

export function makePBRAsphaltTexture(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1f2630';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle aggregate grain + tire tracks
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 24 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.fillStyle = 'rgba(10, 14, 18, 0.26)';
  ctx.fillRect(42, 0, 32, 256);
  ctx.fillRect(182, 0, 32, 256);

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 1);
  map.colorSpace = THREE.SRGBColorSpace;

  const rc = document.createElement('canvas');
  rc.width = 256;
  rc.height = 256;
  const rctx = rc.getContext('2d')!;
  rctx.fillStyle = '#b5b5b5';
  rctx.fillRect(0, 0, 256, 256);
  // Slicker tire wear lanes + wet puddle patches
  rctx.fillStyle = '#5a5a5a';
  rctx.fillRect(42, 0, 32, 256);
  rctx.fillRect(182, 0, 32, 256);
  for (let i = 0; i < 8; i++) {
    rctx.fillStyle = 'rgba(40,40,40,0.6)';
    rctx.beginPath();
    rctx.ellipse(Math.random() * 256, Math.random() * 256, 24, 14, Math.random(), 0, Math.PI * 2);
    rctx.fill();
  }
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 1);

  return { map, roughnessMap };
}

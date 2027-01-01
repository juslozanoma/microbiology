import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

(() => {
  const canvas = document.getElementById('underwater-bg');
  if (!canvas) return;

  // Escena y renderizador
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    document.body.classList.add('no-water-webgl');
    console.error('No se pudo iniciar WebGL para el fondo acuático.', error);
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);

  const scene = new THREE.Scene();

  // Cámara ortográfica para el plano de fondo (cáusticas + luz)
  const bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // Uniforms compartidos con el shader GLSL
  const uniforms = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uScroll: { value: 0 }, // 0 = superficie, 1 = profundidad
    uMouse: { value: new THREE.Vector2(0.5, 0.5) },
  };

  // Shader de columna de agua realista (cáusticas + god rays + atenuación)
  const waterShader = new THREE.ShaderMaterial({
    uniforms,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform float uTime;
      uniform vec2 uResolution;
      uniform float uScroll;
      uniform vec2 uMouse;

      varying vec2 vUv;

      // Ruido suave 2D para olas y cáusticas orgánicas
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.02 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      // Cáusticas multicapa de aspecto fotográfico
      float caustics(vec2 p, float t) {
        vec2 p1 = p * 3.1 + vec2(t * 0.08, -t * 0.05);
        vec2 p2 = p * 4.3 - vec2(t * 0.06, t * 0.09);
        float n1 = fbm(p1);
        float n2 = fbm(p2 + n1 * 0.8);
        float c = abs(sin((n1 - n2) * 6.2831));
        return pow(1.0 - c, 5.0);
      }

      void main() {
        vec2 uv = vUv;
        float aspect = uResolution.x / max(uResolution.y, 1.0);
        vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

        // Leve refracción vinculada al mouse
        vec2 m = (uMouse - 0.5) * 0.04;
        vec2 refracted = p + m * (1.0 - length(p));

        // Profundidad combinada (altura de pantalla + scroll real)
        float depth = clamp((1.0 - uv.y) * 0.72 + uScroll * 0.65, 0.0, 1.0);

        // Paleta sobria y realista (turquesa profundo -> azul abisal)
        vec3 surfaceColor = vec3(0.05, 0.34, 0.40);
        vec3 midColor     = vec3(0.02, 0.16, 0.22);
        vec3 deepColor    = vec3(0.008, 0.04, 0.065);

        vec3 col = mix(surfaceColor, midColor, smoothstep(0.0, 0.55, depth));
        col = mix(col, deepColor, smoothstep(0.45, 1.0, depth));

        // Rayos de luz descendentes (God rays)
        float rayCoord = refracted.x * 2.8 + (uv.y - 1.0) * 0.65;
        float rayNoise = fbm(vec2(rayCoord * 2.2, uTime * 0.05 + uScroll * 0.4));
        float rays = pow(smoothstep(0.38, 0.92, rayNoise), 2.2);
        float rayFade = smoothstep(0.0, 0.95, uv.y) * (1.0 - uScroll * 0.65);
        col += vec3(0.36, 0.78, 0.74) * rays * rayFade * 0.36;

        // Cáusticas proyectadas desde arriba
        float caust = caustics(refracted + vec2(0.0, uScroll * 0.5), uTime);
        float caustMask = smoothstep(0.05, 0.98, uv.y) * (1.0 - depth * 0.75);
        col += vec3(0.42, 0.88, 0.82) * caust * caustMask * 0.42;

        // Viñeta óptica de lente sumergida
        float vignette = 1.0 - smoothstep(0.25, 1.15, length(p * vec2(0.9, 1.05)));
        col *= mix(0.55, 1.0, vignette);

        // Micro-grano cinematográfico muy sutil
        float grain = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.018;
        col += grain;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const bgQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), waterShader);
  const bgScene = new THREE.Scene();
  bgScene.add(bgQuad);

  // Capa 2: Partículas en suspensión 3D (nieve orgánica / microplancton)
  const particleCamera = new THREE.PerspectiveCamera(
    55,
    window.innerWidth / window.innerHeight,
    0.1,
    100
  );
  particleCamera.position.z = 12;

  const particleCount = 160;
  const positions = new Float32Array(particleCount * 3);
  const scales = new Float32Array(particleCount);
  const seeds = new Float32Array(particleCount);

  for (let i = 0; i < particleCount; i++) {
    positions[i * 3 + 0] = (Math.random() - 0.5) * 28;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 20;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 18;
    scales[i] = 0.6 + Math.random() * 2.4;
    seeds[i] = Math.random() * Math.PI * 2;
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  particleGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const particleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: uniforms.uTime,
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
      uScroll: uniforms.uScroll,
    },
    vertexShader: /* glsl */ `
      attribute float aScale;
      attribute float aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uScroll;
      varying float vAlpha;

      void main() {
        vec3 pos = position;
        pos.x += sin(uTime * 0.25 + aSeed) * 0.65;
        pos.y += cos(uTime * 0.18 + aSeed * 1.3) * 0.45 + uScroll * 4.5;
        pos.y = mod(pos.y + 10.0, 20.0) - 10.0;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = aScale * 18.0 * uPixelRatio / max(-mvPosition.z, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        // Efecto de enfoque/desenfoque según cercanía
        vAlpha = smoothstep(22.0, 6.0, -mvPosition.z) * 0.45;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlpha;

      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        // Círculo suave tipo bokeh
        float glow = smoothstep(0.5, 0.08, d);
        gl_FragColor = vec4(0.62, 0.94, 0.90, glow * vAlpha);
      }
    `,
  });

  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  // Interacción suave con mouse y scroll
  const targetMouse = new THREE.Vector2(0.5, 0.5);
  const pricingSection = document.querySelector('.home-desktop-pricing');
  const desktopPricingMedia = window.matchMedia('(min-width: 821px)');
  let pricingDepthActive = false;
  let targetScroll = 0;

  window.addEventListener('pointermove', (e) => {
    targetMouse.x = e.clientX / window.innerWidth;
    targetMouse.y = 1.0 - e.clientY / window.innerHeight;
  }, { passive: true });

  const updateScroll = () => {
    if (pricingSection && desktopPricingMedia.matches) {
      const sectionBounds = pricingSection.getBoundingClientRect();
      const activationOffset = 92;
      if (sectionBounds.top <= activationOffset && sectionBounds.bottom > activationOffset) {
        if (!pricingDepthActive) uniforms.uScroll.value = 0;
        pricingDepthActive = true;
        const sectionTop = window.scrollY + sectionBounds.top;
        targetScroll = THREE.MathUtils.clamp(
          (window.scrollY - (sectionTop - activationOffset)) /
            Math.max(pricingSection.offsetHeight, 1),
          0,
          1
        );
        return;
      }
    }
    pricingDepthActive = false;
    const maxScroll = Math.max(
      document.documentElement.scrollHeight - window.innerHeight,
      1
    );
    targetScroll = window.scrollY / maxScroll;
  };
  window.addEventListener('scroll', updateScroll, { passive: true });
  desktopPricingMedia.addEventListener('change', updateScroll);
  updateScroll();

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(w, h);
    uniforms.uResolution.value.set(w, h);
    particleMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 1.5);
    particleCamera.aspect = w / h;
    particleCamera.updateProjectionMatrix();
    updateScroll();
  });

  // Bucle principal
  renderer.autoClear = false;
  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();

    uniforms.uTime.value = t;
    uniforms.uMouse.value.lerp(targetMouse, 0.05);
    uniforms.uScroll.value += (targetScroll - uniforms.uScroll.value) * 0.06;

    // Leve paralaje en cámara de partículas
    particleCamera.position.x = (uniforms.uMouse.value.x - 0.5) * 1.4;
    particleCamera.position.y = (uniforms.uMouse.value.y - 0.5) * 1.0;
    particleCamera.lookAt(0, 0, 0);

    renderer.clear();
    renderer.render(bgScene, bgCamera);
    renderer.clearDepth();
    renderer.render(scene, particleCamera);
  }

  animate();
})();
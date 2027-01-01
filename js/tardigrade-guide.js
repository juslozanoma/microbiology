import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

(() => {
  const canvas = document.getElementById('tardigrade-guide');
  if (!canvas) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    document.body.classList.add('no-tardigrade-webgl');
    console.error('No se pudo iniciar WebGL para el tardígrado 3D.', error);
    return;
  }

  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    38,
    window.innerWidth / window.innerHeight,
    0.1,
    50
  );
  camera.position.set(0, 0, 8.5);

  function createEnvironmentMap() {
    const environmentCanvas = document.createElement('canvas');
    environmentCanvas.width = 512;
    environmentCanvas.height = 256;
    const context = environmentCanvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#091b26');
    gradient.addColorStop(0.32, '#416f70');
    gradient.addColorStop(0.52, '#d8d4b2');
    gradient.addColorStop(0.68, '#527b74');
    gradient.addColorStop(1, '#0a2029');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 256);

    const highlights = [
      [86, 82, 56, 25, 'rgba(193, 251, 229, 0.85)'],
      [244, 110, 76, 19, 'rgba(244, 226, 174, 0.8)'],
      [414, 77, 48, 30, 'rgba(139, 226, 204, 0.75)'],
      [332, 181, 82, 18, 'rgba(76, 150, 143, 0.55)'],
    ];
    highlights.forEach(([x, y, radiusX, radiusY, color]) => {
      const glow = context.createRadialGradient(x, y, 1, x, y, radiusX);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(120, 190, 175, 0)');
      context.save();
      context.translate(x, y);
      context.scale(1, radiusY / radiusX);
      context.fillStyle = glow;
      context.beginPath();
      context.arc(0, 0, radiusX, 0, Math.PI * 2);
      context.fill();
      context.restore();
    });

    const environmentTexture = new THREE.CanvasTexture(environmentCanvas);
    environmentTexture.mapping = THREE.EquirectangularReflectionMapping;
    environmentTexture.colorSpace = THREE.SRGBColorSpace;
    const generator = new THREE.PMREMGenerator(renderer);
    const environmentMap = generator.fromEquirectangular(environmentTexture).texture;
    environmentTexture.dispose();
    generator.dispose();
    return environmentMap;
  }

  scene.environment = createEnvironmentMap();

  const hemisphereLight = new THREE.HemisphereLight(0xd1fff0, 0x29332b, 1.5);
  scene.add(hemisphereLight);

  const keyLight = new THREE.DirectionalLight(0xf0ffe9, 2.6);
  keyLight.position.set(3.8, 4.5, 5);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x89bda4, 1.25);
  fillLight.position.set(-4, 1.2, 3);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0x74e8ca, 2.2);
  rimLight.position.set(-3.5, -2.2, -4);
  scene.add(rimLight);

  const coolKeyColor = new THREE.Color(0xf0ffe9);
  const warmKeyColor = new THREE.Color(0xffd8aa);
  const coolFillColor = new THREE.Color(0x89bda4);
  const warmFillColor = new THREE.Color(0x9187b7);
  const coolRimColor = new THREE.Color(0x74e8ca);
  const warmRimColor = new THREE.Color(0xd0a875);
  const coolGroundColor = new THREE.Color(0x29332b);
  const warmGroundColor = new THREE.Color(0x463527);

  function createCuticleMaps() {
    const size = 512;
    const bumpCanvas = document.createElement('canvas');
    const roughnessCanvas = document.createElement('canvas');
    bumpCanvas.width = bumpCanvas.height = size;
    roughnessCanvas.width = roughnessCanvas.height = size;
    const bumpContext = bumpCanvas.getContext('2d');
    const roughnessContext = roughnessCanvas.getContext('2d');
    const bumpData = bumpContext.createImageData(size, size);
    const roughnessData = roughnessContext.createImageData(size, size);
    let seed = 73129;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = (y * size + x) * 4;
        const fineNoise = (random() - 0.5) * 34;
        const grain = Math.sin(x * 0.31 + Math.sin(y * 0.047) * 2.4) * 7;
        const wrinkle = Math.sin(y * 0.18 + Math.sin(x * 0.025) * 2.1) * 4;
        const bump = THREE.MathUtils.clamp(128 + fineNoise + grain + wrinkle, 0, 255);
        const roughness = THREE.MathUtils.clamp(166 + fineNoise * 0.7 + grain * 0.8, 0, 255);
        bumpData.data[index] = bump;
        bumpData.data[index + 1] = bump;
        bumpData.data[index + 2] = bump;
        bumpData.data[index + 3] = 255;
        roughnessData.data[index] = roughness;
        roughnessData.data[index + 1] = roughness;
        roughnessData.data[index + 2] = roughness;
        roughnessData.data[index + 3] = 255;
      }
    }

    bumpContext.putImageData(bumpData, 0, 0);
    roughnessContext.putImageData(roughnessData, 0, 0);
    for (let i = 0; i < 1700; i++) {
      const x = random() * size;
      const y = random() * size;
      const radius = 0.35 + random() * 1.25;
      const light = random() > 0.5;
      bumpContext.beginPath();
      bumpContext.arc(x, y, radius, 0, Math.PI * 2);
      bumpContext.fillStyle = light ? 'rgba(238, 238, 224, 0.52)' : 'rgba(28, 37, 27, 0.48)';
      bumpContext.fill();
      roughnessContext.beginPath();
      roughnessContext.arc(x, y, radius, 0, Math.PI * 2);
      roughnessContext.fillStyle = light ? 'rgba(230, 230, 230, 0.22)' : 'rgba(30, 30, 30, 0.28)';
      roughnessContext.fill();
    }

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    const roughnessMap = new THREE.CanvasTexture(roughnessCanvas);
    [bumpMap, roughnessMap].forEach((texture) => {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(2.2, 1.2);
      texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    });
    return { bumpMap, roughnessMap };
  }

  const cuticleMaps = createCuticleMaps();
  const cuticleMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xc7d2a7,
    roughness: 0.48,
    roughnessMap: cuticleMaps.roughnessMap,
    bumpMap: cuticleMaps.bumpMap,
    bumpScale: 0.045,
    metalness: 0,
    transmission: 0.12,
    thickness: 0.72,
    ior: 1.38,
    attenuationColor: new THREE.Color(0xb4a16a),
    attenuationDistance: 1.2,
    clearcoat: 0.38,
    clearcoatRoughness: 0.28,
    sheen: 0.12,
    sheenRoughness: 0.82,
    sheenColor: new THREE.Color(0xb6c59a),
    envMapIntensity: 0.9,
    transparent: true,
    opacity: 0.96,
  });

  const detailMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x98a884,
    roughness: 0.62,
    bumpMap: cuticleMaps.bumpMap,
    bumpScale: 0.018,
    clearcoat: 0.18,
    transparent: true,
    opacity: 0.92,
  });
  const eyeMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x2c3225,
    roughness: 0.32,
    clearcoat: 0.7,
    clearcoatRoughness: 0.18,
  });
  const internalMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x8f7650,
    roughness: 0.48,
    transmission: 0.12,
    thickness: 0.2,
    transparent: true,
    opacity: 0.42,
  });
  const reserveMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xb3935c,
    roughness: 0.38,
    transmission: 0.08,
    thickness: 0.14,
    transparent: true,
    opacity: 0.28,
  });

  function sectionRadius(t) {
    const envelope = Math.pow(Math.max(Math.sin(Math.PI * t), 0), 0.58);
    const segments = 0.94 - 0.17 * Math.cos(Math.PI * 8 * t);
    const folds = 1 - 0.055 * Math.exp(-Math.pow(Math.sin(Math.PI * 4 * t) / 0.11, 2));
    return 0.57 * envelope * segments * folds;
  }

  function createBodyGeometry() {
    const longitudinalSegments = 144;
    const radialSegments = 56;
    const positions = [];
    const uvs = [];
    const indices = [];
    const axial = [];
    const angular = [];
    const length = 3.38;
    const front = 1.68;

    for (let i = 0; i <= longitudinalSegments; i++) {
      const t = i / longitudinalSegments;
      const radius = sectionRadius(t);
      for (let j = 0; j <= radialSegments; j++) {
        const angle = (j / radialSegments) * Math.PI * 2;
        const fineRidge = 1 + 0.018 * Math.sin(angle * 3 + t * 39) + 0.009 * Math.cos(angle * 5 - t * 23);
        const yRadius = radius * fineRidge;
        const zRadius = radius * 0.77 * fineRidge;
        positions.push(
          front - length * t,
          yRadius * Math.cos(angle),
          zRadius * Math.sin(angle)
        );
        uvs.push(t, j / radialSegments);
        axial.push(t);
        angular.push(angle);
      }
    }

    for (let i = 0; i < longitudinalSegments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * (radialSegments + 1) + j;
        const b = a + radialSegments + 1;
        const c = b + 1;
        const d = a + 1;
        indices.push(a, b, d, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.userData.basePositions = new Float32Array(positions);
    geometry.userData.axial = axial;
    geometry.userData.angular = angular;
    return geometry;
  }

  function createTaperedTube(points, radii, radialSegments = 10, tubularSegments = 24) {
    const curve = new THREE.CatmullRomCurve3(points);
    const positions = [];
    const uvs = [];
    const indices = [];
    const reference = new THREE.Vector3();

    for (let i = 0; i <= tubularSegments; i++) {
      const u = i / tubularSegments;
      const point = curve.getPointAt(u);
      const tangent = curve.getTangentAt(u).normalize();
      reference.set(Math.abs(tangent.y) < 0.9 ? 0 : 1, Math.abs(tangent.y) < 0.9 ? 1 : 0, 0);
      const normal = new THREE.Vector3().crossVectors(tangent, reference).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, normal).normalize();
      const radiusPosition = u * (radii.length - 1);
      const radiusIndex = Math.min(Math.floor(radiusPosition), radii.length - 2);
      const radius = THREE.MathUtils.lerp(radii[radiusIndex], radii[radiusIndex + 1], radiusPosition - radiusIndex);

      for (let j = 0; j <= radialSegments; j++) {
        const angle = (j / radialSegments) * Math.PI * 2;
        const ring = normal.clone().multiplyScalar(Math.cos(angle) * radius)
          .addScaledVector(binormal, Math.sin(angle) * radius);
        positions.push(point.x + ring.x, point.y + ring.y, point.z + ring.z);
        uvs.push(u, j / radialSegments);
      }
    }

    for (let i = 0; i < tubularSegments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * (radialSegments + 1) + j;
        const b = a + radialSegments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  const tardigrade = new THREE.Group();
  scene.add(tardigrade);

  const bodyGeometry = createBodyGeometry();
  const body = new THREE.Mesh(bodyGeometry, cuticleMaterial);
  tardigrade.add(body);

  const digestiveCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.2, -0.015, 0.02),
    new THREE.Vector3(0.75, -0.035, 0.045),
    new THREE.Vector3(0.15, -0.02, 0.05),
    new THREE.Vector3(-0.55, 0.015, 0.045),
    new THREE.Vector3(-1.25, 0.005, 0.02),
  ]);
  const digestiveTube = new THREE.Mesh(
    new THREE.TubeGeometry(digestiveCurve, 80, 0.052, 10, false),
    internalMaterial
  );
  tardigrade.add(digestiveTube);

  [
    [-0.66, 0.045, 0.065, 1],
    [-0.18, -0.055, 0.09, 0.78],
    [0.48, 0.01, 0.085, 0.68],
  ].forEach(([x, y, z, scale]) => {
    const reserve = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 2), reserveMaterial);
    reserve.position.set(x, y, z);
    reserve.scale.set(1.3 * scale, 0.7 * scale, 0.75 * scale);
    tardigrade.add(reserve);
  });

  const head = new THREE.Group();
  head.position.set(1.18, 0.015, 0);
  tardigrade.add(head);

  const sensoryBulgeGeometry = new THREE.SphereGeometry(0.12, 24, 18);
  const eyeGeometry = new THREE.SphereGeometry(0.034, 18, 14);
  const glintGeometry = new THREE.SphereGeometry(0.009, 10, 8);
  [-1, 1].forEach((side) => {
    const bulge = new THREE.Mesh(sensoryBulgeGeometry, cuticleMaterial);
    bulge.position.set(0.06, 0.12, side * 0.18);
    bulge.scale.set(0.75, 0.72, 0.82);
    head.add(bulge);

    const eye = new THREE.Mesh(eyeGeometry, eyeMaterial);
    eye.position.set(0.2, 0.145, side * 0.205);
    head.add(eye);

    const glint = new THREE.Mesh(glintGeometry, new THREE.MeshBasicMaterial({ color: 0xe4e2ca }));
    glint.position.set(0.215, 0.16, side * 0.226);
    head.add(glint);
  });

  const mouthRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.145, 0.026, 12, 40),
    detailMaterial
  );
  mouthRing.rotation.y = Math.PI / 2;
  mouthRing.position.set(0.5, -0.005, 0);
  head.add(mouthRing);

  const styletCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.49, -0.004, 0),
    new THREE.Vector3(0.61, -0.015, 0),
    new THREE.Vector3(0.72, -0.043, 0),
  ]);
  head.add(new THREE.Mesh(
    new THREE.TubeGeometry(styletCurve, 20, 0.018, 8, false),
    detailMaterial
  ));

  const legPairs = [];
  const legPhases = [0, Math.PI * 0.85, Math.PI * 1.7, Math.PI * 2.55];
  const legLocations = [0.14, 0.38, 0.62, 0.86];

  legLocations.forEach((t, pairIndex) => {
    const x = 1.68 - 3.38 * t;
    const radius = sectionRadius(t);
    [-1, 1].forEach((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, -radius * 0.84, side * radius * 0.77 * 0.48);
      tardigrade.add(pivot);

      const mammelon = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 20, 16),
        cuticleMaterial
      );
      mammelon.scale.set(0.9, 0.72, 0.86);
      pivot.add(mammelon);

      const legPoints = [
        new THREE.Vector3(0, -0.035, side * 0.015),
        new THREE.Vector3(0.045, -0.16, side * 0.065),
        new THREE.Vector3(0.075, -0.32, side * 0.13),
        new THREE.Vector3(0.035, -0.43, side * 0.18),
      ];
      const leg = new THREE.Mesh(
        createTaperedTube(legPoints, [0.105, 0.09, 0.06, 0.032], 12, 28),
        cuticleMaterial
      );
      pivot.add(leg);

      const claws = new THREE.Group();
      pivot.add(claws);
      for (let clawIndex = 0; clawIndex < 4; clawIndex++) {
        const spread = (clawIndex - 1.5) * 0.052;
        const start = new THREE.Vector3(0.035, -0.41, side * 0.18 + spread * 0.45);
        const clawCurve = new THREE.CatmullRomCurve3([
          start,
          new THREE.Vector3(0.07, -0.49, side * 0.2 + spread),
          new THREE.Vector3(0.12 + spread * 0.55, -0.56, side * 0.22 + spread * 1.25),
        ]);
        const claw = new THREE.Mesh(
          createTaperedTube(
            clawCurve.getPoints(3),
            [0.026, 0.018, 0.008, 0.0015],
            8,
            12
          ),
          detailMaterial
        );
        claws.add(claw);
      }

      legPairs.push({
        pivot,
        claws,
        side,
        phase: legPhases[pairIndex] + (side < 0 ? Math.PI : 0),
        baseY: pivot.position.y,
      });
    });
  });

  const baseScale = () => (window.innerWidth <= 700 ? 0.29 : 0.36);
  tardigrade.scale.setScalar(baseScale());

  let targetScroll = 0;
  let smoothScroll = 0;
  const mouse = new THREE.Vector2(0.55, 0.2);
  const smoothMouse = mouse.clone();
  const previousMouse = mouse.clone();
  let locomotion = 0;

  function updateScroll() {
    const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    targetScroll = window.scrollY / maxScroll;
  }
  window.addEventListener('scroll', updateScroll, { passive: true });
  window.addEventListener('pointermove', (event) => {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
  }, { passive: true });
  updateScroll();

  window.addEventListener('resize', () => {
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    tardigrade.scale.setScalar(baseScale());
  });

  const clock = new THREE.Clock();

  function angleDifference(from, to) {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
  }

  function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;
    const scrollDelta = targetScroll - smoothScroll;
    smoothScroll += scrollDelta * (1 - Math.exp(-delta * 2.6));
    smoothMouse.lerp(mouse, 1 - Math.exp(-delta * 5.2));

    const pointerVelocityX = (smoothMouse.x - previousMouse.x) / Math.max(delta, 0.001);
    const pointerVelocityY = (smoothMouse.y - previousMouse.y) / Math.max(delta, 0.001);
    previousMouse.copy(smoothMouse);
    const pointerActivity = Math.min(Math.hypot(pointerVelocityX, pointerVelocityY) * 0.58, 1);
    const scrollActivity = Math.min(Math.abs(scrollDelta) / Math.max(delta, 0.001) * 2.4, 1);
    const activityTarget = Math.max(pointerActivity, scrollActivity);
    locomotion += (activityTarget - locomotion) * (1 - Math.exp(-delta * 2.3));

    const visibleHalfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    const visibleHalfWidth = visibleHalfHeight * camera.aspect;
    const halfBodyWidth = tardigrade.scale.x * 2.05;
    const halfBodyHeight = tardigrade.scale.y * 0.82;
    const safeX = Math.max(visibleHalfWidth - halfBodyWidth, 0);
    const safeY = Math.max(visibleHalfHeight - halfBodyHeight, 0);
    const pathPhase = smoothScroll * Math.PI * 2;
    const pathX = Math.sin(pathPhase) * safeX * 0.22;
    const pathY = Math.cos(pathPhase) * safeY * 0.16;
    const float = Math.sin(time * 1.3) * 0.035;

    tardigrade.position.x = THREE.MathUtils.clamp(
      smoothMouse.x * safeX * 0.78 + pathX,
      -safeX,
      safeX
    );
    tardigrade.position.y = THREE.MathUtils.clamp(
      smoothMouse.y * safeY * 0.78 + pathY + float,
      -safeY,
      safeY
    );

    const travelAngle = Math.atan2(
      Math.cos(pathPhase) * safeY * 0.16,
      Math.cos(pathPhase) * safeX * 0.22 + 0.001
    );
    const cursorAngle = Math.atan2(pointerVelocityY, pointerVelocityX || 0.001);
    const orientationMix = THREE.MathUtils.clamp(pointerActivity * 0.42, 0, 0.58);
    const heading = travelAngle + angleDifference(travelAngle, cursorAngle) * orientationMix;
    tardigrade.rotation.z += angleDifference(tardigrade.rotation.z, heading) * (1 - Math.exp(-delta * 2.1));
    tardigrade.rotation.y += (
      -smoothMouse.x * 0.16 + Math.sin(time * 0.37) * 0.035 - tardigrade.rotation.y
    ) * (1 - Math.exp(-delta * 1.4));

    const warmShift = THREE.MathUtils.smoothstep(smoothScroll, 0.58, 1);
    keyLight.color.copy(coolKeyColor).lerp(warmKeyColor, warmShift);
    fillLight.color.copy(coolFillColor).lerp(warmFillColor, warmShift);
    rimLight.color.copy(coolRimColor).lerp(warmRimColor, warmShift);
    hemisphereLight.groundColor.copy(coolGroundColor).lerp(warmGroundColor, warmShift);
    renderer.toneMappingExposure = 1.08 + warmShift * 0.08;

    const bodyPosition = bodyGeometry.attributes.position;
    const basePositions = bodyGeometry.userData.basePositions;
    const axial = bodyGeometry.userData.axial;
    const angular = bodyGeometry.userData.angular;
    const waveAmplitude = 0.008 + locomotion * 0.024;
    for (let i = 0; i < bodyPosition.count; i++) {
      const offset = i * 3;
      const t = axial[i];
      const angle = angular[i];
      const phase = time * 2.4 - t * Math.PI * 3.2;
      const radialAmount = 0.35 + Math.abs(Math.cos(angle)) * 0.65;
      bodyPosition.array[offset] = basePositions[offset] + Math.sin(phase) * locomotion * 0.012;
      bodyPosition.array[offset + 1] =
        basePositions[offset + 1] + Math.sin(phase) * waveAmplitude * radialAmount;
      bodyPosition.array[offset + 2] =
        basePositions[offset + 2] + Math.cos(phase + 0.7) * waveAmplitude * 0.34;
    }
    bodyPosition.needsUpdate = true;
    bodyGeometry.computeVertexNormals();

    const shortening = 1 + Math.sin(time * 2.2) * locomotion * 0.012;
    tardigrade.scale.set(baseScale() * shortening, baseScale() / shortening, baseScale());

    const explorationPhase = (time % 6.4) / 6.4;
    const explorationWindow =
      THREE.MathUtils.smoothstep(explorationPhase, 0.04, 0.18) *
      (1 - THREE.MathUtils.smoothstep(explorationPhase, 0.36, 0.48));
    const headSweep = Math.sin(time * 2.3) * 0.11 * explorationWindow;
    head.rotation.z += (headSweep + smoothMouse.y * 0.025 - head.rotation.z) * (1 - Math.exp(-delta * 1.5));
    head.rotation.y += (smoothMouse.x * 0.045 - head.rotation.y) * (1 - Math.exp(-delta * 1.2));

    legPairs.forEach(({ pivot, claws, side, phase, baseY }) => {
      const gaitPhase = time * (2.2 + locomotion * 2.5) + phase;
      const stroke = Math.sin(gaitPhase);
      const lift = Math.max(0, Math.cos(gaitPhase));
      const swim = Math.max(0.025, locomotion);
      pivot.rotation.z = stroke * (0.035 + swim * 0.22);
      pivot.rotation.x = side * (0.025 + Math.cos(gaitPhase) * (0.025 + swim * 0.09));
      pivot.position.y = baseY + lift * (0.012 + swim * 0.09);
      claws.rotation.x = side * Math.sin(time * 11 + phase) * (0.009 + (1 - locomotion) * 0.012);
      claws.rotation.z = Math.cos(time * 9 + phase) * 0.012;
    });

    renderer.render(scene, camera);
  }

  animate();
})();

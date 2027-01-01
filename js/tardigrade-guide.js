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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    40,
    window.innerWidth / window.innerHeight,
    0.1,
    50
  );
  camera.position.set(0, 0, 8.5);
  const heroContent = document.querySelector('.hero-content');

  // Luces (fácil de adaptar al pasar de agua a estrellas/desierto)
  const hemiLight = new THREE.HemisphereLight(0x9ff7ea, 0x0b2a33, 1.25);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xe6fff9, 1.5);
  keyLight.position.set(4, 6, 5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x6ef3d6, 0.9);
  rimLight.position.set(-5, -2, -4);
  scene.add(rimLight);

  // Grupo principal del tardígrado
  const tardigrade = new THREE.Group();
  scene.add(tardigrade);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8ebe6,
    roughness: 0.42,
    metalness: 0.02,
    transmission: 0.35,
    transparent: true,
    opacity: 0.92,
    clearcoat: 0.35,
    clearcoatRoughness: 0.3,
  });

  const detailMat = new THREE.MeshStandardMaterial({
    color: 0x8fb3ac,
    roughness: 0.7,
    transparent: true,
    opacity: 0.75,
  });

  // Cuerpo segmentado (5 anillos orgánicos)
  const segmentRadii = [0.58, 0.76, 0.82, 0.72, 0.52];
  const segments = [];
  segmentRadii.forEach((r, idx) => {
    const geo = new THREE.SphereGeometry(r, 24, 18);
    geo.scale(1.15, 0.92, 0.92);
    const mesh = new THREE.Mesh(geo, bodyMat);
    mesh.position.x = (2 - idx) * 0.52;
    tardigrade.add(mesh);
    segments.push(mesh);
  });

  // Cabeza / cono bucal
  const headGeo = new THREE.ConeGeometry(0.42, 0.75, 20);
  headGeo.rotateZ(-Math.PI / 2);
  const head = new THREE.Mesh(headGeo, bodyMat);
  head.position.set(1.55, -0.02, 0);
  tardigrade.add(head);

  // Ojos / manchas sensoriales sutiles
  const eyeGeo = new THREE.SphereGeometry(0.065, 10, 10);
  [-0.14, 0.14].forEach((z) => {
    const eye = new THREE.Mesh(eyeGeo, detailMat);
    eye.position.set(1.38, 0.16, z);
    tardigrade.add(eye);
  });

  // 4 pares de patas articuladas
  const legs = [];
  const legXPositions = [0.85, 0.25, -0.35, -0.92];
  legXPositions.forEach((lx, i) => {
    [-1, 1].forEach((side) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, -0.45, side * 0.45);

      const upperGeo = new THREE.CylinderGeometry(0.16, 0.12, 0.65, 12);
      const upper = new THREE.Mesh(upperGeo, bodyMat);
      upper.rotation.x = side * 0.75;
      upper.position.set(0, -0.25, side * 0.22);
      legPivot.add(upper);

      // Pequeñas garras
      for (let c = -1; c <= 1; c++) {
        const clawGeo = new THREE.ConeGeometry(0.035, 0.16, 6);
        const claw = new THREE.Mesh(clawGeo, detailMat);
        claw.position.set(c * 0.06, -0.56, side * 0.44);
        claw.rotation.x = side * 1.1;
        legPivot.add(claw);
      }

      tardigrade.add(legPivot);
      legs.push({ pivot: legPivot, side, phase: i * 1.15 + (side > 0 ? 0 : Math.PI) });
    });
  });

  // Tamaño ajustado para que el modelo acompañe el cursor sin ocultar el contenido.
  const tardigradeScale = () => (window.innerWidth <= 700 ? 0.2 : 0.26);
  tardigrade.scale.setScalar(tardigradeScale());

  // Estado de scroll y cursor
  let targetScroll = 0;
  let smoothScroll = 0;
  const mouse = new THREE.Vector2(0.62, 0.38);
  const smoothMouse = mouse.clone();

  const updateScroll = () => {
    const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    targetScroll = window.scrollY / max;
  };
  window.addEventListener('scroll', updateScroll, { passive: true });
  updateScroll();

  window.addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
  }, { passive: true });

  window.addEventListener('resize', () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    tardigrade.scale.setScalar(tardigradeScale());
  });

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();

    smoothScroll += (targetScroll - smoothScroll) * 0.06;
    smoothMouse.lerp(mouse, 0.05);

    const visibleHalfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    const visibleHalfWidth = visibleHalfHeight * camera.aspect;
    const safeX = Math.max(visibleHalfWidth - tardigrade.scale.x * 2.1 - 0.15, 0);
    const safeY = Math.max(visibleHalfHeight - tardigrade.scale.y * 1.1 - 0.15, 0);
    const pathX = Math.sin(smoothScroll * Math.PI * 3) * 0.18;
    const pathY = Math.cos(smoothScroll * Math.PI * 2) * 0.14;

    let modelX = THREE.MathUtils.clamp(smoothMouse.x * safeX + 0.55 + pathX, -safeX, safeX);
    let modelY = THREE.MathUtils.clamp(
      smoothMouse.y * safeY + pathY + Math.sin(t * 1.4) * 0.08,
      -safeY,
      safeY
    );

    if (heroContent) {
      const heroBounds = heroContent.getBoundingClientRect();
      if (heroBounds.bottom > 0 && heroBounds.top < window.innerHeight) {
        const modelHalfWidth = (tardigrade.scale.x * 2.1 / visibleHalfWidth) * window.innerWidth / 2;
        const modelHalfHeight = (tardigrade.scale.y * 1.1 / visibleHalfHeight) * window.innerHeight / 2;
        const margin = 12;
        const minX = modelHalfWidth + margin;
        const maxX = window.innerWidth - modelHalfWidth - margin;
        const minY = modelHalfHeight + margin;
        const maxY = window.innerHeight - modelHalfHeight - margin;
        const screenX = (modelX / visibleHalfWidth + 1) * window.innerWidth / 2;
        const screenY = (1 - modelY / visibleHalfHeight) * window.innerHeight / 2;
        const overlapsHero = (x, y) =>
          x + modelHalfWidth > heroBounds.left &&
          x - modelHalfWidth < heroBounds.right &&
          y + modelHalfHeight > heroBounds.top &&
          y - modelHalfHeight < heroBounds.bottom;

        if (overlapsHero(screenX, screenY)) {
          const candidates = [
            [heroBounds.left - modelHalfWidth - margin, screenY],
            [heroBounds.right + modelHalfWidth + margin, screenY],
            [screenX, heroBounds.top - modelHalfHeight - margin],
            [screenX, heroBounds.bottom + modelHalfHeight + margin],
          ]
            .map(([x, y]) => ({
              x: THREE.MathUtils.clamp(x, minX, maxX),
              y: THREE.MathUtils.clamp(y, minY, maxY),
            }))
            .filter(({ x, y }) => !overlapsHero(x, y))
            .sort((a, b) => Math.hypot(a.x - screenX, a.y - screenY) - Math.hypot(b.x - screenX, b.y - screenY));

          if (candidates.length) {
            modelX = ((candidates[0].x / window.innerWidth) * 2 - 1) * visibleHalfWidth;
            modelY = (1 - (candidates[0].y / window.innerHeight) * 2) * visibleHalfHeight;
          }
        }
      }
    }

    tardigrade.position.x = modelX;
    tardigrade.position.y = modelY;

    // Orientación suave en el viaje
    const heading = Math.cos(smoothScroll * Math.PI * 3) * 0.45;
    tardigrade.rotation.z = heading + smoothMouse.y * 0.12;
    tardigrade.rotation.y = -smoothMouse.x * 0.28 + Math.sin(t * 0.5) * 0.15;

    // Ondulación corporal y movimiento de patas
    segments.forEach((seg, idx) => {
      seg.position.y = Math.sin(t * 3.2 - idx * 0.7) * 0.055;
    });

    legs.forEach(({ pivot, side, phase }) => {
      pivot.rotation.z = Math.sin(t * 4.2 + phase) * 0.28;
      pivot.rotation.x = side * (0.12 + Math.cos(t * 4.2 + phase) * 0.12);
    });

    renderer.render(scene, camera);
  }

  animate();
})();
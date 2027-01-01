import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';

(() => {
  const canvas = document.getElementById('tardigrade-guide');
  if (!canvas) return;

  const modelUrl = canvas.dataset.model;
  if (!modelUrl) {
    document.body.classList.add('no-tardigrade-model');
    console.error('Falta indicar el archivo GLB en data-model del canvas.');
    return;
  }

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
    gradient.addColorStop(0, '#0a1d28');
    gradient.addColorStop(0.35, '#39716f');
    gradient.addColorStop(0.52, '#ded3a7');
    gradient.addColorStop(0.7, '#52796f');
    gradient.addColorStop(1, '#0a2029');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 256);

    [
      [82, 76, 58, 'rgba(188, 246, 220, 0.85)'],
      [250, 104, 78, 'rgba(245, 222, 168, 0.78)'],
      [425, 83, 50, 'rgba(131, 224, 197, 0.8)'],
    ].forEach(([x, y, radius, color]) => {
      const glow = context.createRadialGradient(x, y, 1, x, y, radius);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(120, 190, 175, 0)');
      context.fillStyle = glow;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    });

    const texture = new THREE.CanvasTexture(environmentCanvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromEquirectangular(texture).texture;
    texture.dispose();
    pmrem.dispose();
    return environment;
  }

  scene.environment = createEnvironmentMap();

  const hemisphereLight = new THREE.HemisphereLight(0xd5fff1, 0x263128, 1.45);
  const keyLight = new THREE.DirectionalLight(0xf0ffe9, 2.5);
  const fillLight = new THREE.DirectionalLight(0x88c4a8, 1.15);
  const rimLight = new THREE.DirectionalLight(0x7debd0, 2.1);
  keyLight.position.set(3.8, 4.5, 5);
  fillLight.position.set(-4, 1.2, 3);
  rimLight.position.set(-3.5, -2.2, -4);
  scene.add(hemisphereLight, keyLight, fillLight, rimLight);

  const coolKey = new THREE.Color(0xf0ffe9);
  const warmKey = new THREE.Color(0xffd8aa);
  const coolFill = new THREE.Color(0x88c4a8);
  const warmFill = new THREE.Color(0x9187b7);
  const coolRim = new THREE.Color(0x7debd0);
  const warmRim = new THREE.Color(0xd0a875);
  const coolGround = new THREE.Color(0x263128);
  const warmGround = new THREE.Color(0x463527);

  const tardigrade = new THREE.Group();
  scene.add(tardigrade);
  const interactiveRotation = new THREE.Group();
  tardigrade.add(interactiveRotation);

  let fittedModel = null;
  const originalDimensions = new THREE.Vector3(1.4, 0.8, 0.5);
  let fittedDimensions = new THREE.Vector3(1.4, 0.8, 0.5);
  let modelScale = 1;
  let mixer = null;
  const loader = new GLTFLoader();

  function targetLength() {
    return window.innerWidth <= 700 ? 0.88 : 1.48;
  }

  function fitModel(gltf) {
    const asset = gltf.scene;
    asset.updateMatrixWorld(true);

    const sourceBounds = new THREE.Box3().setFromObject(asset);
    const sourceSize = sourceBounds.getSize(new THREE.Vector3());
    const longestAxis = Math.max(sourceSize.x, sourceSize.y, sourceSize.z);
    if (!Number.isFinite(longestAxis) || longestAxis <= 0) {
      document.body.classList.add('no-tardigrade-model');
      console.error(`El modelo GLB "${modelUrl}" no tiene dimensiones válidas.`);
      return;
    }

    const fit = new THREE.Group();
    fit.add(asset);
    if (sourceSize.y >= sourceSize.x && sourceSize.y >= sourceSize.z) {
      fit.rotation.z = -Math.PI / 2;
    } else if (sourceSize.z >= sourceSize.x && sourceSize.z >= sourceSize.y) {
      fit.rotation.y = Math.PI / 2;
    }

    fit.updateMatrixWorld(true);
    const alignedBounds = new THREE.Box3().setFromObject(fit);
    const alignedSize = alignedBounds.getSize(new THREE.Vector3());
    originalDimensions.copy(alignedSize);
    fittedModel = fit;

    fit.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = false;
      object.receiveShadow = false;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if ('envMapIntensity' in material) material.envMapIntensity = Math.max(material.envMapIntensity, 0.8);
      });
    });

    updateModelScale();
    interactiveRotation.add(fit);
    tardigrade.visible = true;

    if (gltf.animations.length) {
      mixer = new THREE.AnimationMixer(asset);
      gltf.animations.forEach((clip) => mixer.clipAction(clip).play());
    }
  }

  function updateModelScale() {
    if (!fittedModel) return;
    fittedModel.position.set(0, 0, 0);
    modelScale = targetLength() / originalDimensions.x;
    fittedModel.scale.setScalar(modelScale);
    fittedModel.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(fittedModel);
    fittedModel.position.sub(bounds.getCenter(new THREE.Vector3()));
    fittedModel.updateMatrixWorld(true);
    fittedDimensions.copy(originalDimensions).multiplyScalar(modelScale);
  }

  tardigrade.visible = false;
  loader.load(
    modelUrl,
    fitModel,
    undefined,
    (error) => {
      document.body.classList.add('no-tardigrade-model');
      console.error(`No se pudo cargar el modelo GLB "${modelUrl}".`, error);
    }
  );

  const pointer = new THREE.Vector2(0.62, 0.18);
  const smoothPointer = pointer.clone();
  const previousPointer = pointer.clone();
  const targetPosition = new THREE.Vector3();
  const targetManualRotation = new THREE.Vector3();
  const blockerSelector = '.navbar, main h1, main h2, main h3, main p, main a, main button, main li, .footer p';
  let blockerRects = [];
  let targetScroll = 0;
  let smoothScroll = 0;
  let dragPointerId = null;
  let dragMoved = false;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragStartX = 0;
  let dragStartY = 0;

  function updateBlockers() {
    blockerRects = Array.from(document.querySelectorAll(blockerSelector))
      .map((element) => element.getBoundingClientRect())
      .filter((rect) =>
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth
      );
  }

  function updateScroll() {
    const maximum = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    targetScroll = window.scrollY / maximum;
    updateBlockers();
  }

  window.addEventListener('scroll', updateScroll, { passive: true });
  window.addEventListener('pointermove', (event) => {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;

    if (dragPointerId === event.pointerId) {
      const deltaX = event.clientX - dragLastX;
      const deltaY = event.clientY - dragLastY;
      dragLastX = event.clientX;
      dragLastY = event.clientY;
      if (Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY) > 3) {
        dragMoved = true;
      }
      if (dragMoved) {
        targetManualRotation.y = THREE.MathUtils.euclideanModulo(
          targetManualRotation.y + deltaX * 0.009 + Math.PI,
          Math.PI * 2
        ) - Math.PI;
        targetManualRotation.x = THREE.MathUtils.clamp(
          targetManualRotation.x + deltaY * 0.008,
          -1.25,
          1.25
        );
        targetManualRotation.z = THREE.MathUtils.clamp(
          targetManualRotation.z + (deltaX - deltaY) * 0.0015,
          -0.7,
          0.7
        );
      }
    } else if (dragPointerId === null) {
      document.body.classList.toggle('tardigrade-hover', isOverTardigrade(event.clientX, event.clientY));
    }
  }, { passive: true });

  window.addEventListener('pointerdown', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.button !== 0 || (target && target.closest('a, button, input, textarea, select'))) return;
    if (!isOverTardigrade(event.clientX, event.clientY)) return;

    event.preventDefault();
    dragPointerId = event.pointerId;
    dragMoved = false;
    dragStartX = dragLastX = event.clientX;
    dragStartY = dragLastY = event.clientY;
    document.body.classList.add('tardigrade-dragging');
  });

  function endModelDrag(event) {
    if (dragPointerId !== event.pointerId) return;
    if (!dragMoved) {
      targetManualRotation.y = THREE.MathUtils.euclideanModulo(
        targetManualRotation.y + Math.PI / 2 + Math.PI,
        Math.PI * 2
      ) - Math.PI;
    }
    dragPointerId = null;
    document.body.classList.remove('tardigrade-dragging', 'tardigrade-hover');
  }

  window.addEventListener('pointerup', endModelDrag);
  window.addEventListener('pointercancel', endModelDrag);

  function resize() {
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    updateModelScale();
    updateScroll();
  }
  window.addEventListener('resize', resize);
  updateScroll();

  function angleDifference(from, to) {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
  }

  function clampScreenPoint(point, halfWidth, halfHeight) {
    return {
      x: THREE.MathUtils.clamp(point.x, halfWidth + 10, window.innerWidth - halfWidth - 10),
      y: THREE.MathUtils.clamp(point.y, halfHeight + 10, window.innerHeight - halfHeight - 10),
    };
  }

  function overlapsText(point, halfWidth, halfHeight) {
    return blockerRects.some((rect) =>
      point.x + halfWidth > rect.left &&
      point.x - halfWidth < rect.right &&
      point.y + halfHeight > rect.top &&
      point.y - halfHeight < rect.bottom
    );
  }

  function avoidText(point, halfWidth, halfHeight) {
    const origin = clampScreenPoint(point, halfWidth, halfHeight);
    if (!overlapsText(origin, halfWidth, halfHeight)) return origin;

    const collisions = blockerRects.filter((rect) =>
      origin.x + halfWidth > rect.left &&
      origin.x - halfWidth < rect.right &&
      origin.y + halfHeight > rect.top &&
      origin.y - halfHeight < rect.bottom
    );
    const candidates = [];
    collisions.forEach((rect) => {
      candidates.push(
        { x: rect.left - halfWidth - 14, y: origin.y },
        { x: rect.right + halfWidth + 14, y: origin.y },
        { x: origin.x, y: rect.top - halfHeight - 14 },
        { x: origin.x, y: rect.bottom + halfHeight + 14 }
      );
    });
    candidates.push(
      { x: halfWidth + 12, y: origin.y },
      { x: window.innerWidth - halfWidth - 12, y: origin.y },
      { x: origin.x, y: halfHeight + 12 },
      { x: origin.x, y: window.innerHeight - halfHeight - 12 },
      { x: halfWidth + 12, y: halfHeight + 12 },
      { x: window.innerWidth - halfWidth - 12, y: halfHeight + 12 },
      { x: halfWidth + 12, y: window.innerHeight - halfHeight - 12 },
      { x: window.innerWidth - halfWidth - 12, y: window.innerHeight - halfHeight - 12 }
    );

    return candidates
      .map((candidate) => clampScreenPoint(candidate, halfWidth, halfHeight))
      .filter((candidate) => !overlapsText(candidate, halfWidth, halfHeight))
      .sort((a, b) =>
        Math.hypot(a.x - origin.x, a.y - origin.y) -
        Math.hypot(b.x - origin.x, b.y - origin.y)
      )[0] || null;
  }

  function screenToWorld(point, halfWidth, halfHeight) {
    return new THREE.Vector3(
      (point.x / window.innerWidth * 2 - 1) * halfWidth,
      (1 - point.y / window.innerHeight * 2) * halfHeight,
      0
    );
  }

  function worldToScreen(position, halfWidth, halfHeight) {
    return {
      x: (position.x / halfWidth + 1) * window.innerWidth / 2,
      y: (1 - position.y / halfHeight) * window.innerHeight / 2,
    };
  }

  function isOverTardigrade(clientX, clientY) {
    if (!fittedModel || !tardigrade.visible) return false;
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    const halfWidth = halfHeight * camera.aspect;
    const radius = Math.hypot(fittedDimensions.x, fittedDimensions.y) / 2;
    const center = worldToScreen(tardigrade.position, halfWidth, halfHeight);
    const radiusX = radius / halfWidth * window.innerWidth / 2;
    const radiusY = radius / halfHeight * window.innerHeight / 2;
    return Math.abs(clientX - center.x) <= radiusX &&
      Math.abs(clientY - center.y) <= radiusY;
  }

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;
    smoothScroll += (targetScroll - smoothScroll) * (1 - Math.exp(-delta * 2.4));
    smoothPointer.lerp(pointer, 1 - Math.exp(-delta * 4.5));

    if (mixer) mixer.update(delta);

    if (fittedModel) {
      const visibleHalfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
      const visibleHalfWidth = visibleHalfHeight * camera.aspect;
      const margin = 0.08;
      const travelRadius = Math.hypot(fittedDimensions.x, fittedDimensions.y) / 2;
      const safeX = Math.max(visibleHalfWidth - travelRadius - margin, 0);
      const safeY = Math.max(visibleHalfHeight - travelRadius - margin, 0);
      const pointerSpeed = Math.hypot(
        smoothPointer.x - previousPointer.x,
        smoothPointer.y - previousPointer.y
      ) / Math.max(delta, 0.001);
      previousPointer.copy(smoothPointer);

      const phase = time * 0.2 + smoothScroll * Math.PI * 2;
      const orbitX = Math.cos(phase) * safeX * 0.82;
      const orbitY = Math.sin(phase) * safeY * 0.74;
      const desiredX = dragPointerId === null
        ? smoothPointer.x * safeX * 0.94 + orbitX * 0.06
        : tardigrade.position.x;
      const desiredY = dragPointerId === null
        ? smoothPointer.y * safeY * 0.94 + orbitY * 0.06
        : tardigrade.position.y;
      const desiredScreen = {
        x: (desiredX / visibleHalfWidth + 1) * window.innerWidth / 2,
        y: (1 - desiredY / visibleHalfHeight) * window.innerHeight / 2,
      };
      const halfWidthPixels = travelRadius / visibleHalfWidth * window.innerWidth / 2;
      const halfHeightPixels = travelRadius / visibleHalfHeight * window.innerHeight / 2;
      const safeScreen = avoidText(desiredScreen, halfWidthPixels, halfHeightPixels) ||
        clampScreenPoint(desiredScreen, halfWidthPixels, halfHeightPixels);

      tardigrade.visible = true;
      if (safeScreen) {
        const adjustedTarget = screenToWorld(safeScreen, visibleHalfWidth, visibleHalfHeight);
        targetPosition.copy(adjustedTarget);
        const followSpeed = 1 - Math.exp(-delta * (4.2 + Math.min(pointerSpeed, 2) * 1.8));
        const previousX = tardigrade.position.x;
        const previousY = tardigrade.position.y;
        tardigrade.position.lerp(targetPosition, followSpeed);
        const currentScreen = worldToScreen(tardigrade.position, visibleHalfWidth, visibleHalfHeight);
        if (overlapsText(currentScreen, halfWidthPixels, halfHeightPixels)) {
          const clearCurrent = avoidText(currentScreen, halfWidthPixels, halfHeightPixels);
          if (clearCurrent) {
            tardigrade.position.copy(screenToWorld(clearCurrent, visibleHalfWidth, visibleHalfHeight));
          } else {
            tardigrade.position.copy(adjustedTarget);
          }
        }

        const movementX = tardigrade.position.x - previousX;
        const movementY = tardigrade.position.y - previousY;
        let heading = Math.hypot(movementX, movementY) > 0.00001
          ? Math.atan2(movementY, movementX)
          : tardigrade.rotation.z;
        const edgeRangeX = Math.min(safeX, Math.max(fittedDimensions.x * 0.55, safeX * 0.16));
        const edgeRangeY = Math.min(safeY, Math.max(fittedDimensions.y * 0.55, safeY * 0.16));
        const edgeTurnX = safeX > 0
          ? THREE.MathUtils.smoothstep(Math.abs(tardigrade.position.x), safeX - edgeRangeX, safeX)
          : 0;
        const edgeTurnY = safeY > 0
          ? THREE.MathUtils.smoothstep(Math.abs(tardigrade.position.y), safeY - edgeRangeY, safeY)
          : 0;
        const inwardX = -Math.sign(tardigrade.position.x) * edgeTurnX;
        const inwardY = -Math.sign(tardigrade.position.y) * edgeTurnY;
        const edgeTurn = Math.max(edgeTurnX, edgeTurnY);
        if (edgeTurn > 0) {
          heading += angleDifference(heading, Math.atan2(inwardY, inwardX)) * edgeTurn;
        }

        tardigrade.rotation.z += angleDifference(tardigrade.rotation.z, heading) *
          (1 - Math.exp(-delta * (2 + edgeTurn * 3)));
        tardigrade.rotation.x = Math.sin(time * 0.48) * 0.018;
        tardigrade.rotation.y = Math.cos(time * 0.42) * 0.024;
        interactiveRotation.rotation.x += (
          targetManualRotation.x + Math.sin(time * 0.52) * 0.018 - interactiveRotation.rotation.x
        ) * (1 - Math.exp(-delta * 2.4));
        interactiveRotation.rotation.y += angleDifference(
          interactiveRotation.rotation.y,
          targetManualRotation.y + Math.sin(time * 0.37) * 0.02
        ) * (1 - Math.exp(-delta * 2.4));
        interactiveRotation.rotation.z += (
          targetManualRotation.z + Math.cos(time * 0.45) * 0.012 - interactiveRotation.rotation.z
        ) * (1 - Math.exp(-delta * 2.4));
        tardigrade.position.z = Math.sin(time * 1.4) * 0.035;
      }
    }

    const warmShift = THREE.MathUtils.smoothstep(smoothScroll, 0.58, 1);
    keyLight.color.copy(coolKey).lerp(warmKey, warmShift);
    fillLight.color.copy(coolFill).lerp(warmFill, warmShift);
    rimLight.color.copy(coolRim).lerp(warmRim, warmShift);
    hemisphereLight.groundColor.copy(coolGround).lerp(warmGround, warmShift);
    renderer.toneMappingExposure = 1.08 + warmShift * 0.08;
    renderer.render(scene, camera);
  }

  animate();
})();

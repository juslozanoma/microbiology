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
  const canvasBounds = () => canvas.getBoundingClientRect();
  const mobileViewport = window.matchMedia('(max-width: 700px), (pointer: coarse)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const initialBounds = canvasBounds();
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(initialBounds.width, initialBounds.height);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    38,
    initialBounds.width / initialBounds.height,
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
  const movementOrientation = new THREE.Group();
  tardigrade.add(movementOrientation);
  const interactiveRotation = new THREE.Group();
  movementOrientation.add(interactiveRotation);

  let fittedModel = null;
  const originalDimensions = new THREE.Vector3(1.4, 0.8, 0.5);
  let fittedDimensions = new THREE.Vector3(1.4, 0.8, 0.5);
  let modelScale = 1;
  let mixer = null;
  const proceduralLegRigs = [];
  const loader = new GLTFLoader();

  function targetLength() {
    if (!mobileViewport.matches) return 1.48;

    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    const halfWidth = halfHeight * camera.aspect;
    const radiusPerUnit = Math.hypot(
      originalDimensions.x,
      originalDimensions.y,
      originalDimensions.z
    ) / (2 * originalDimensions.x);
    const fitLimit = Math.min(halfWidth, halfHeight) / (radiusPerUnit + 0.08);
    return Math.min(1.14, fitLimit);
  }

  function createProceduralLegRig(mesh) {
    const geometry = mesh.geometry.clone();
    const position = geometry.getAttribute('position');
    if (!position) return null;

    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    const minimum = [bounds.min.x, bounds.min.y, bounds.min.z];
    const maximum = [bounds.max.x, bounds.max.y, bounds.max.z];
    const dimensions = maximum.map((value, axis) => value - minimum[axis]);
    const longitudinalAxis = dimensions.indexOf(Math.max(...dimensions));
    const crossAxes = [0, 1, 2]
      .filter((axis) => axis !== longitudinalAxis)
      .sort((a, b) => dimensions[a] - dimensions[b]);
    const ventralAxis = crossAxes[0];
    const lateralAxis = crossAxes[1];
    const center = minimum.map((value, axis) => (value + maximum[axis]) / 2);
    const longitudinalLength = dimensions[longitudinalAxis];
    const ventralSpan = dimensions[ventralAxis];
    const lateralSpan = dimensions[lateralAxis];
    const stations = [0.16, 0.38, 0.62, 0.83];

    if (longitudinalLength <= 0 || ventralSpan <= 0 || lateralSpan <= 0) {
      geometry.dispose();
      return null;
    }

    const bones = [];
    stations.forEach((station, pair) => {
      [-1, 1].forEach((side) => {
        const root = center.slice();
        root[longitudinalAxis] = minimum[longitudinalAxis] + longitudinalLength * station;
        root[ventralAxis] = center[ventralAxis] - ventralSpan * 0.08;
        root[lateralAxis] = center[lateralAxis] + side * lateralSpan * 0.12;

        const tip = root.slice();
        tip[longitudinalAxis] += side * longitudinalLength * 0.018;
        tip[ventralAxis] = minimum[ventralAxis] + ventralSpan * 0.06;
        tip[lateralAxis] = center[lateralAxis] + side * lateralSpan * 0.34;
        const direction = tip.map((value, axis) => value - root[axis]);
        const lengthSquared = direction.reduce((sum, value) => sum + value * value, 0);
        bones.push({
          root,
          direction,
          lengthSquared,
          phase: pair * 1.1 + (side > 0 ? Math.PI : 0),
        });
      });
    });

    const pivots = new Float32Array(position.count * 3);
    const axes = new Float32Array(position.count * 3);
    const weights = new Float32Array(position.count);
    const phases = new Float32Array(position.count);
    let influencedVertices = 0;

    for (let index = 0; index < position.count; index += 1) {
      const vertexX = position.getX(index);
      const vertexY = position.getY(index);
      const vertexZ = position.getZ(index);
      const offset = index * 3;
      axes[offset + lateralAxis] = 1;
      const longitudinalCoordinate = longitudinalAxis === 0
        ? vertexX
        : longitudinalAxis === 1 ? vertexY : vertexZ;
      const longitudinalPosition =
        (longitudinalCoordinate - minimum[longitudinalAxis]) / longitudinalLength;
      let nearestPair = 0;
      let nearestStationDistance = Infinity;
      for (let pair = 0; pair < stations.length; pair += 1) {
        const stationDistance = Math.abs(longitudinalPosition - stations[pair]);
        if (stationDistance < nearestStationDistance) {
          nearestStationDistance = stationDistance;
          nearestPair = pair;
        }
      }
      if (nearestStationDistance > 0.14) continue;

      let bestWeight = 0;
      let bestBone = null;

      for (let boneIndex = nearestPair * 2; boneIndex < nearestPair * 2 + 2; boneIndex += 1) {
        const bone = bones[boneIndex];
        const relativeX = vertexX - bone.root[0];
        const relativeY = vertexY - bone.root[1];
        const relativeZ = vertexZ - bone.root[2];
        const projection = (
          relativeX * bone.direction[0] +
          relativeY * bone.direction[1] +
          relativeZ * bone.direction[2]
        ) / bone.lengthSquared;
        if (projection < 0.18 || projection > 1.12) continue;

        const alongBone = THREE.MathUtils.clamp(projection, 0, 1);
        const differenceX = relativeX - bone.direction[0] * alongBone;
        const differenceY = relativeY - bone.direction[1] * alongBone;
        const differenceZ = relativeZ - bone.direction[2] * alongBone;
        const distance = Math.sqrt(
          differenceX * differenceX +
          differenceY * differenceY +
          differenceZ * differenceZ
        );
        const distanceWeight = 1 - THREE.MathUtils.smoothstep(distance, 5, 14);
        const lengthWeight = THREE.MathUtils.smoothstep(projection, 0.4, 0.68);
        const weight = distanceWeight * lengthWeight;

        if (weight > bestWeight) {
          bestWeight = weight;
          bestBone = bone;
        }
      }

      if (!bestBone || bestWeight < 0.02) continue;
      pivots[offset] = bestBone.root[0];
      pivots[offset + 1] = bestBone.root[1];
      pivots[offset + 2] = bestBone.root[2];
      weights[index] = bestWeight;
      phases[index] = bestBone.phase;
      influencedVertices += 1;
    }

    if (influencedVertices === 0) {
      geometry.dispose();
      console.warn(`No se pudieron asignar zonas de movimiento para las patas de "${mesh.name}".`);
      return null;
    }

    geometry.setAttribute('aRigPivot', new THREE.BufferAttribute(pivots, 3));
    geometry.setAttribute('aRigAxis', new THREE.BufferAttribute(axes, 3));
    geometry.setAttribute('aRigWeight', new THREE.BufferAttribute(weights, 1));
    geometry.setAttribute('aRigPhase', new THREE.BufferAttribute(phases, 1));
    mesh.geometry = geometry;
    mesh.frustumCulled = false;

    const uniforms = {
      uLegTime: { value: 0 },
      uLegFrequency: { value: 1.25 },
      uLegAmplitude: { value: 0.32 },
      uLegLift: { value: ventralSpan * 0.045 },
      uLegLiftAxis: {
        value: new THREE.Vector3(
          ventralAxis === 0 ? 1 : 0,
          ventralAxis === 1 ? 1 : 0,
          ventralAxis === 2 ? 1 : 0
        ),
      },
    };
    const commonShader = `
      attribute vec3 aRigPivot;
      attribute vec3 aRigAxis;
      attribute float aRigWeight;
      attribute float aRigPhase;
      uniform float uLegTime;
      uniform float uLegFrequency;
      uniform float uLegAmplitude;
      uniform float uLegLift;
      uniform vec3 uLegLiftAxis;
      vec3 rotateRigVector(vec3 vector, vec3 axis, float angle) {
        float sine = sin(angle);
        float cosine = cos(angle);
        return vector * cosine + cross(axis, vector) * sine +
          axis * dot(axis, vector) * (1.0 - cosine);
      }
    `;

    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach((material) => {
      if (!material || !material.isMeshStandardMaterial || material.userData.tardigradeLegRig) return;

      const originalOnBeforeCompile = material.onBeforeCompile.bind(material);
      const originalProgramCacheKey = material.customProgramCacheKey.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        originalOnBeforeCompile(shader, renderer);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader.replace(
          '#include <common>',
          `#include <common>\n${commonShader}`
        );
        shader.vertexShader = shader.vertexShader.replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          float normalLegAngle = sin(uLegTime * uLegFrequency + aRigPhase) *
            uLegAmplitude * aRigWeight;
          objectNormal = normalize(rotateRigVector(
            objectNormal, normalize(aRigAxis), normalLegAngle
          ));`
        );
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float positionLegCycle = uLegTime * uLegFrequency + aRigPhase;
          float positionLegAngle = sin(positionLegCycle) * uLegAmplitude * aRigWeight;
          vec3 legRelativePosition = position - aRigPivot;
          transformed += rotateRigVector(
            legRelativePosition, normalize(aRigAxis), positionLegAngle
          ) - legRelativePosition;
          transformed += uLegLiftAxis *
            (max(0.0, cos(positionLegCycle)) * uLegLift * aRigWeight);`
        );
      };
      material.customProgramCacheKey = () =>
        `${originalProgramCacheKey()}|tardigrade-procedural-leg-rig`;
      material.userData.tardigradeLegRig = true;
      material.needsUpdate = true;
    });

    return { uniforms };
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
      const legRig = createProceduralLegRig(object);
      if (legRig) proceduralLegRigs.push(legRig);
    });

    updateModelScale();
    const dorsalRoll = new THREE.Group();
    dorsalRoll.rotation.x = Math.PI;
    dorsalRoll.add(fit);
    interactiveRotation.add(dorsalRoll);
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
  const headingDirection = new THREE.Vector2();
  const previousHeadingDirection = new THREE.Vector2();
  const targetPosition = new THREE.Vector3();
  const targetManualRotation = new THREE.Vector3();
  const targetHeadingQuaternion = new THREE.Quaternion();
  const outwardTurnQuaternion = new THREE.Quaternion();
  const screenTurn = new THREE.Quaternion();
  const depthTurn = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    -Math.PI / 2
  );
  const leftFacingTurn = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    Math.PI
  );
  const screenNormal = new THREE.Vector3(0, 0, 1);
  let hasHeading = false;
  let turningOutward = false;
  let turnPhase = 0;
  let targetScroll = 0;
  let smoothScroll = 0;
  let dragPointerId = null;
  let dragMoved = false;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragStartX = 0;
  let dragStartY = 0;

  function updateScroll() {
    const maximum = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    targetScroll = window.scrollY / maximum;
  }

  function setPointerFromClient(clientX, clientY) {
    const bounds = canvasBounds();
    pointer.x = THREE.MathUtils.clamp(
      ((clientX - bounds.left) / Math.max(bounds.width, 1)) * 2 - 1,
      -1,
      1
    );
    pointer.y = THREE.MathUtils.clamp(
      1 - ((clientY - bounds.top) / Math.max(bounds.height, 1)) * 2,
      -1,
      1
    );
  }

  window.addEventListener('scroll', updateScroll, { passive: true });
  window.addEventListener('pointermove', (event) => {
    setPointerFromClient(event.clientX, event.clientY);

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
          targetManualRotation.y + deltaX * 0.005 + Math.PI,
          Math.PI * 2
        ) - Math.PI;
        targetManualRotation.x = THREE.MathUtils.clamp(
          targetManualRotation.x + deltaY * 0.005,
          -1.25,
          1.25
        );
        targetManualRotation.z = THREE.MathUtils.clamp(
          targetManualRotation.z + (deltaX - deltaY) * 0.0008,
          -0.7,
          0.7
        );
      }
    } else if (dragPointerId === null) {
      document.body.classList.toggle('tardigrade-hover', isOverTardigrade(event.clientX, event.clientY));
    }
  }, { passive: true });

  window.addEventListener('pointerdown', (event) => {
    setPointerFromClient(event.clientX, event.clientY);
    if (event.pointerType === 'touch') return;

    const target = event.target instanceof Element ? event.target : null;
    if (event.button !== 0 || (target && target.closest(
      'a, button, input, textarea, select, main h1, main h2, main h3, main p, main li'
    ))) return;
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
    const bounds = canvasBounds();
    const width = Math.max(bounds.width, 1);
    const height = Math.max(bounds.height, 1);
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    updateModelScale();
    updateScroll();
  }
  window.addEventListener('resize', resize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', resize);
  }
  updateScroll();

  function angleDifference(from, to) {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
  }

  function uprightHeadingAngle(x, y) {
    const angle = Math.atan2(y, x);
    return x < 0
      ? angle + (angle >= 0 ? -Math.PI : Math.PI)
      : angle;
  }

  function setFacingQuaternion(x, y, quaternion) {
    screenTurn.setFromAxisAngle(screenNormal, uprightHeadingAngle(x, y));
    quaternion.copy(screenTurn);
    if (x < 0) quaternion.multiply(leftFacingTurn);
  }

  function worldToScreen(position, halfWidth, halfHeight, bounds) {
    return {
      x: bounds.left + (position.x / halfWidth + 1) * bounds.width / 2,
      y: bounds.top + (1 - position.y / halfHeight) * bounds.height / 2,
    };
  }

  function isOverTardigrade(clientX, clientY) {
    if (!fittedModel || !tardigrade.visible) return false;
    const bounds = canvasBounds();
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    const halfWidth = halfHeight * camera.aspect;
    const radius = Math.hypot(
      fittedDimensions.x,
      fittedDimensions.y,
      fittedDimensions.z
    ) / 2;
    const center = worldToScreen(tardigrade.position, halfWidth, halfHeight, bounds);
    const radiusX = radius / halfWidth * bounds.width / 2;
    const radiusY = radius / halfHeight * bounds.height / 2;
    return Math.abs(clientX - center.x) <= radiusX &&
      Math.abs(clientY - center.y) <= radiusY;
  }

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;
    const slowFactor = mobileViewport.matches ? 0.4 : reducedMotion.matches ? 0.65 : 1;
    proceduralLegRigs.forEach(({ uniforms }) => {
      uniforms.uLegTime.value = time;
      uniforms.uLegFrequency.value = (mobileViewport.matches ? 0.55 : 1.25) *
        (reducedMotion.matches ? 0.65 : 1);
      uniforms.uLegAmplitude.value = mobileViewport.matches ? 0.24 : 0.32;
    });
    smoothScroll += (targetScroll - smoothScroll) * (1 - Math.exp(-delta * 2.4));
    smoothPointer.lerp(pointer, 1 - Math.exp(-delta * 0.7 * slowFactor));

    if (mixer) mixer.update(delta);

    if (fittedModel) {
      const visibleHalfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
      const visibleHalfWidth = visibleHalfHeight * camera.aspect;
      const margin = 0.08;
      const travelRadius = Math.hypot(
        fittedDimensions.x,
        fittedDimensions.y,
        fittedDimensions.z
      ) / 2;
      const safeX = Math.max(visibleHalfWidth - travelRadius - margin, 0);
      const safeY = Math.max(visibleHalfHeight - travelRadius - margin, 0);
      const desiredX = dragPointerId === null
        ? smoothPointer.x * safeX
        : tardigrade.position.x;
      const desiredY = dragPointerId === null
        ? smoothPointer.y * safeY
        : tardigrade.position.y;
      tardigrade.visible = true;
      targetPosition.set(desiredX, desiredY, 0);
      const followSpeed = 1 - Math.exp(-delta * 0.42 * slowFactor);
      const previousX = tardigrade.position.x;
      const previousY = tardigrade.position.y;
      tardigrade.position.lerp(targetPosition, followSpeed);

      const movementX = tardigrade.position.x - previousX;
      const movementY = tardigrade.position.y - previousY;
      if (Math.hypot(movementX, movementY) > 0.00001) {
        headingDirection.set(movementX, movementY).normalize();
        setFacingQuaternion(
          headingDirection.x,
          headingDirection.y,
          targetHeadingQuaternion
        );

        if (
          hasHeading &&
          !turningOutward &&
          headingDirection.dot(previousHeadingDirection) < -0.35
        ) {
          const previousAngle = uprightHeadingAngle(
            previousHeadingDirection.x,
            previousHeadingDirection.y
          );
          screenTurn.setFromAxisAngle(screenNormal, previousAngle);
          outwardTurnQuaternion.copy(screenTurn).multiply(depthTurn);
          turningOutward = true;
          turnPhase = 0;
        }

        previousHeadingDirection.copy(headingDirection);
        hasHeading = true;
      }

      if (turningOutward) {
        const turnTarget = turnPhase === 0
          ? outwardTurnQuaternion
          : targetHeadingQuaternion;
        movementOrientation.quaternion.slerp(
          turnTarget,
          1 - Math.exp(-delta * 1.25 * slowFactor)
        );
        if (turnPhase === 0 && movementOrientation.quaternion.angleTo(outwardTurnQuaternion) < 0.06) {
          turnPhase = 1;
        } else if (
          turnPhase === 1 &&
          movementOrientation.quaternion.angleTo(targetHeadingQuaternion) < 0.06
        ) {
          turningOutward = false;
        }
      } else if (hasHeading) {
        movementOrientation.quaternion.slerp(
          targetHeadingQuaternion,
          1 - Math.exp(-delta * 0.62 * slowFactor)
        );
      }

      tardigrade.rotation.x = Math.sin(time * 0.24 * slowFactor) * 0.008;
      tardigrade.rotation.y = Math.cos(time * 0.21 * slowFactor) * 0.01;
      tardigrade.rotation.z = Math.sin(time * 0.18 * slowFactor) * 0.006;
      interactiveRotation.rotation.x += (
        targetManualRotation.x + Math.sin(time * 0.26 * slowFactor) * 0.006 - interactiveRotation.rotation.x
      ) * (1 - Math.exp(-delta * 1.1 * slowFactor));
      interactiveRotation.rotation.y += angleDifference(
        interactiveRotation.rotation.y,
        targetManualRotation.y + Math.sin(time * 0.19 * slowFactor) * 0.006
      ) * (1 - Math.exp(-delta * 1.1 * slowFactor));
      interactiveRotation.rotation.z += (
        targetManualRotation.z + Math.cos(time * 0.22 * slowFactor) * 0.004 - interactiveRotation.rotation.z
      ) * (1 - Math.exp(-delta * 1.1 * slowFactor));
      tardigrade.position.z = Math.sin(time * 0.7 * slowFactor) * 0.018;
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

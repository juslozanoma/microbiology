import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';

(() => {
  const canvas = document.getElementById('tardigrade-guide');
  if (!canvas) return;

  const modelUrl = canvas.dataset.model;
  const footerMode = canvas.dataset.mode === 'footer';
  const welcomeArrival = document.body.classList.contains('home-page') && !footerMode;
  const arrivalDelay = 4000;
  const arrivalDuration = 10000;
  const welcomeMessageTime = 10000;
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
  renderer.setSize(initialBounds.width, initialBounds.height, false);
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

  function visibleViewportRect() {
    const bounds = canvasBounds();
    const viewport = mobileViewport.matches ? window.visualViewport : null;
    if (!viewport) return bounds;

    const left = Math.max(bounds.left, viewport.offsetLeft);
    const top = Math.max(bounds.top, viewport.offsetTop);
    const right = Math.min(bounds.right, viewport.offsetLeft + viewport.width);
    const bottom = Math.min(bounds.bottom, viewport.offsetTop + viewport.height);
    if (right <= left || bottom <= top) return bounds;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function cameraHalfExtents() {
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    return { halfHeight, halfWidth: halfHeight * camera.aspect };
  }

  function targetLength() {
    if (footerMode) {
      const coverLength = mobileViewport.matches ? 1.14 : 1.48;
      return coverLength * window.innerHeight / Math.max(canvasBounds().height, 1);
    }
    if (!mobileViewport.matches) return 1.48;

    const bounds = canvasBounds();
    const visible = visibleViewportRect();
    const { halfHeight, halfWidth } = cameraHalfExtents();
    const visibleHalfHeight = halfHeight * visible.height / Math.max(bounds.height, 1);
    const visibleHalfWidth = halfWidth * visible.width / Math.max(bounds.width, 1);
    const radiusPerUnit = Math.hypot(
      originalDimensions.x,
      originalDimensions.y,
      originalDimensions.z
    ) / (2 * originalDimensions.x);
    const fitLimit = Math.min(visibleHalfWidth, visibleHalfHeight) / (radiusPerUnit + 0.08);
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
          phase: 0,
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
      if (nearestStationDistance > 0.09) continue;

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
        if (projection < 0.52 || projection > 1.08) continue;

        const alongBone = THREE.MathUtils.clamp(projection, 0, 1);
        const differenceX = relativeX - bone.direction[0] * alongBone;
        const differenceY = relativeY - bone.direction[1] * alongBone;
        const differenceZ = relativeZ - bone.direction[2] * alongBone;
        const distance = Math.sqrt(
          differenceX * differenceX +
          differenceY * differenceY +
          differenceZ * differenceZ
        );
        const distanceWeight = 1 - THREE.MathUtils.smoothstep(distance, 2.5, 8);
        const lengthWeight = THREE.MathUtils.smoothstep(projection, 0.56, 0.78);
        const weight = distanceWeight * lengthWeight;

        if (weight > bestWeight) {
          bestWeight = weight;
          bestBone = bone;
        }
      }

      if (!bestBone || bestWeight < 0.05) continue;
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
      uLegFrequency: { value: 2.8 },
      uLegAmplitude: { value: 0.3 },
      uLegLift: { value: ventralSpan * 0.035 },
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
      varying vec3 vTardigradePosition;
      vec3 rotateRigVector(vec3 vector, vec3 axis, float angle) {
        float sine = sin(angle);
        float cosine = cos(angle);
        return vector * cosine + cross(axis, vector) * sine +
          axis * dot(axis, vector) * (1.0 - cosine);
      }
    `;
    const cuticleShader = `
      varying vec3 vTardigradePosition;
      float tardigradeHash(vec3 point) {
        return fract(sin(dot(point, vec3(127.1, 311.7, 74.7))) * 43758.5453);
      }
      float tardigradeNoise(vec3 point) {
        vec3 cell = floor(point);
        vec3 blend = fract(point);
        blend = blend * blend * (3.0 - 2.0 * blend);
        float c000 = tardigradeHash(cell);
        float c100 = tardigradeHash(cell + vec3(1.0, 0.0, 0.0));
        float c010 = tardigradeHash(cell + vec3(0.0, 1.0, 0.0));
        float c110 = tardigradeHash(cell + vec3(1.0, 1.0, 0.0));
        float c001 = tardigradeHash(cell + vec3(0.0, 0.0, 1.0));
        float c101 = tardigradeHash(cell + vec3(1.0, 0.0, 1.0));
        float c011 = tardigradeHash(cell + vec3(0.0, 1.0, 1.0));
        float c111 = tardigradeHash(cell + vec3(1.0, 1.0, 1.0));
        float lower = mix(
          mix(c000, c100, blend.x),
          mix(c010, c110, blend.x),
          blend.y
        );
        float upper = mix(
          mix(c001, c101, blend.x),
          mix(c011, c111, blend.x),
          blend.y
        );
        return mix(lower, upper, blend.z);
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
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <common>',
          `#include <common>\n${cuticleShader}`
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
            (max(0.0, cos(positionLegCycle)) * uLegLift * aRigWeight);
          vTardigradePosition = transformed;`
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          float cuticleBump = tardigradeNoise(vTardigradePosition * 2.4);
          normal = normalize(normal - vec3(
            dFdx(cuticleBump), dFdy(cuticleBump), 0.0
          ) * 0.045);`
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float cuticleFine = tardigradeNoise(vTardigradePosition * 1.8);
          float cuticleGrain = tardigradeNoise(vTardigradePosition * 0.62);
          float cuticlePore = smoothstep(
            0.78, 0.91, tardigradeNoise(vTardigradePosition * 1.15)
          );
          float cuticleFold = pow(max(0.0, cos(
            vTardigradePosition.y * 0.29 +
            sin(vTardigradePosition.x * 0.12 + vTardigradePosition.z * 0.15) * 0.7
          )), 12.0);
          diffuseColor.rgb *= 0.97 + cuticleFine * 0.045 +
            cuticleGrain * 0.035 - cuticlePore * 0.13 - cuticleFold * 0.055;
          diffuseColor.rgb = mix(
            diffuseColor.rgb,
            diffuseColor.rgb * vec3(0.84, 0.77, 0.66),
            cuticlePore * 0.18
          );`
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = clamp(
            roughnessFactor + (cuticleFine - 0.5) * 0.12 +
              cuticlePore * 0.14 + cuticleFold * 0.04,
            0.08, 1.0
          );`
        );
      };
      material.customProgramCacheKey = () =>
        `${originalProgramCacheKey()}|tardigrade-procedural-leg-rig-cuticle-v1`;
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
    if (footerMode) {
      proceduralLegRigs.forEach(({ uniforms }) => {
        uniforms.uLegFrequency.value = 0;
        uniforms.uLegAmplitude.value = 0;
      });
    }

    updateModelScale();
    const dorsalRoll = new THREE.Group();
    dorsalRoll.rotation.x = Math.PI;
    dorsalRoll.add(fit);
    interactiveRotation.add(dorsalRoll);
    if (footerMode) {
      tardigrade.position.set(0, 0.3, 0);
      tardigrade.rotation.set(0, 0, 0);
      movementOrientation.rotation.set(0, 0, Math.PI / 2);
      interactiveRotation.rotation.set(0, 0, 0);
    }
    if (welcomeArrival) {
      const playBounds = getWorldViewportBounds(projectedModelRadius() + 0.08);
      arrivalStartTimestamp = Math.max(arrivalStartTimestamp, performance.now());
      arrivalStartY = playBounds.minY - projectedModelRadius() * 1.5;
      tardigrade.position.set(0, arrivalStartY, 0);
      tardigrade.visible = false;
    } else {
      tardigrade.visible = !tardigradeHidden;
    }
    if (!footerMode && !welcomeArrival) {
      confineMobileModel();
      mobileSwimTarget.set(tardigrade.position.x, tardigrade.position.y);
      mobileSwimTimer = 0.8 + Math.random() * 1.2;
    }

    if (gltf.animations.length) {
      mixer = new THREE.AnimationMixer(asset);
      gltf.animations.forEach((clip) => mixer.clipAction(clip).play());
    }
    if (footerMode) renderer.render(scene, camera);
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
  const mobileVelocity = new THREE.Vector2();
  const mobileSwimTarget = new THREE.Vector2();
  const touchWorldPosition = new THREE.Vector2();
  const touchClampedPosition = new THREE.Vector2();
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
  let activeTouchIdentifier = null;
  let touchDragging = false;
  let touchMoved = false;
  let touchLastX = 0;
  let touchLastY = 0;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchLastTime = 0;
  let touchDragOffsetX = 0;
  let touchDragOffsetY = 0;
  let mobileSwimTimer = 0;
  let arrivalStartTimestamp = arrivalDelay;
  let arrivalStartY = 0;
  let arrivalVisibleAt = null;
  let arrivalComplete = !welcomeArrival;
  let welcomeBubbleShown = false;
  let tardigradeHidden = false;
  let footerSwimActive = false;
  let desktopPointerKnown = false;
  let factBubbleWasOpenAtPress = false;
  let previousScrollY = window.scrollY;

  function updateScroll() {
    if (footerMode) return;
    const maximum = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    targetScroll = window.scrollY / maximum;
    const scrollDelta = window.scrollY - previousScrollY;
    if (mobileViewport.matches && activeTouchIdentifier === null && scrollDelta !== 0) {
      applyMobileImpulse(0, -scrollDelta * 0.25);
    }
    previousScrollY = window.scrollY;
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
    if (footerMode) return;
    setPointerFromClient(event.clientX, event.clientY);
    if (event.pointerType === 'touch') return;
    desktopPointerKnown = true;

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
    if (footerMode) return;
    factBubbleWasOpenAtPress = Boolean(factBubble && !factBubble.hidden);
    setPointerFromClient(event.clientX, event.clientY);
    if (event.pointerType === 'touch') return;
    desktopPointerKnown = true;

    const target = event.target instanceof Element ? event.target : null;
    if (event.button !== 0 || (target && target.closest(
      'a, button, input, textarea, select, .tardigrade-fact-bubble'
    ))) return;
    if (!isOverTardigrade(event.clientX, event.clientY)) return;

    event.preventDefault();
    dragPointerId = event.pointerId;
    dragMoved = false;
    dragStartX = dragLastX = event.clientX;
    dragStartY = dragLastY = event.clientY;
    document.body.classList.add('tardigrade-dragging');
  });

  window.addEventListener('touchstart', (event) => {
    if (footerMode) return;
    factBubbleWasOpenAtPress = Boolean(factBubble && !factBubble.hidden);
    if (!mobileViewport.matches || activeTouchIdentifier !== null || !event.changedTouches.length) return;
    const touch = event.changedTouches[0];
    activeTouchIdentifier = touch.identifier;
    touchLastX = touchStartX = touch.clientX;
    touchLastY = touchStartY = touch.clientY;
    touchLastTime = performance.now();
    touchMoved = false;

    const target = event.target instanceof Element ? event.target : null;
    const onControl = target && target.closest(
      'a, button, input, textarea, select, .tardigrade-fact-bubble'
    );
    if (onControl || !isOverTardigrade(touch.clientX, touch.clientY)) return;

    event.preventDefault();
    touchDragging = true;
    const worldTouch = screenToWorld(touch.clientX, touch.clientY);
    touchDragOffsetX = tardigrade.position.x - worldTouch.x;
    touchDragOffsetY = tardigrade.position.y - worldTouch.y;
    document.body.classList.add('tardigrade-dragging');
  }, { passive: false });

  window.addEventListener('touchmove', (event) => {
    if (activeTouchIdentifier === null) return;
    let touch = null;
    for (let index = 0; index < event.touches.length; index += 1) {
      if (event.touches[index].identifier === activeTouchIdentifier) {
        touch = event.touches[index];
        break;
      }
    }
    if (!touch) return;

    const deltaX = touch.clientX - touchLastX;
    const deltaY = touch.clientY - touchLastY;
    const now = performance.now();
    const elapsed = Math.max((now - touchLastTime) / 1000, 0.01);
    if (Math.hypot(touch.clientX - touchStartX, touch.clientY - touchStartY) > 3) {
      touchMoved = true;
    }

    if (touchDragging && fittedModel) {
      event.preventDefault();
      const worldTouch = screenToWorld(touch.clientX, touch.clientY);
      const confined = clampWorldPosition(
        worldTouch.x + touchDragOffsetX,
        worldTouch.y + touchDragOffsetY,
        getWorldViewportBounds(projectedModelRadius() + 0.08)
      );
      const movementX = confined.x - tardigrade.position.x;
      const movementY = confined.y - tardigrade.position.y;
      tardigrade.position.x = confined.x;
      tardigrade.position.y = confined.y;
      mobileVelocity
        .set(movementX / elapsed, movementY / elapsed)
        .multiplyScalar(0.12)
        .clampLength(0, 0.45);
    } else if (!touchDragging) {
      applyMobileImpulse(deltaX, deltaY);
    }

    touchLastX = touch.clientX;
    touchLastY = touch.clientY;
    touchLastTime = now;
  }, { passive: false });

  function endTouchInteraction(event) {
    if (activeTouchIdentifier === null) return;
    let ended = false;
    for (let index = 0; index < event.changedTouches.length; index += 1) {
      if (event.changedTouches[index].identifier === activeTouchIdentifier) {
        ended = true;
        break;
      }
    }
    if (!ended) return;

    if (touchDragging && !touchMoved) {
      handleTardigradeTap();
    } else if (touchMoved) {
      mobileSwimTarget.set(tardigrade.position.x, tardigrade.position.y);
      mobileSwimTimer = 0.8 + Math.random() * 1.2;
    }
    touchDragging = false;
    activeTouchIdentifier = null;
    document.body.classList.remove('tardigrade-dragging');
  }

  window.addEventListener('touchend', endTouchInteraction, { passive: true });
  window.addEventListener('touchcancel', endTouchInteraction, { passive: true });

  function endModelDrag(event) {
    if (dragPointerId !== event.pointerId) return;
    if (!dragMoved) {
      handleTardigradeTap();
    }
    dragPointerId = null;
    document.body.classList.remove('tardigrade-dragging', 'tardigrade-hover');
  }

  window.addEventListener('pointerup', endModelDrag);
  window.addEventListener('pointercancel', endModelDrag);

  let renderedWidth = initialBounds.width;
  let renderedHeight = initialBounds.height;

  function resize() {
    const bounds = canvasBounds();
    const width = Math.max(bounds.width, 1);
    const height = Math.max(bounds.height, 1);
    if (
      mobileViewport.matches &&
      Math.abs(width - renderedWidth) < 1 &&
      Math.abs(height - renderedHeight) < 1
    ) {
      if (!footerMode) confineMobileModel();
      updateScroll();
      return;
    }

    const oldExtents = cameraHalfExtents();
    const relativeX = tardigrade.position.x / oldExtents.halfWidth;
    const relativeY = tardigrade.position.y / oldExtents.halfHeight;
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    updateModelScale();
    renderedWidth = width;
    renderedHeight = height;
    if (mobileViewport.matches && !footerMode) {
      const newExtents = cameraHalfExtents();
      tardigrade.position.x = relativeX * newExtents.halfWidth;
      tardigrade.position.y = relativeY * newExtents.halfHeight;
      confineMobileModel();
    }
    if (footerMode && fittedModel) renderer.render(scene, camera);
    updateScroll();
  }
  window.addEventListener('resize', resize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      if (mobileViewport.matches && !footerMode) confineMobileModel();
    });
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

  function getWorldViewportBounds(margin) {
    const bounds = canvasBounds();
    const visible = visibleViewportRect();
    const { halfHeight, halfWidth } = cameraHalfExtents();
    const width = Math.max(bounds.width, 1);
    const height = Math.max(bounds.height, 1);
    const minimumX = ((visible.left - bounds.left) / width * 2 - 1) * halfWidth + margin;
    const maximumX = ((visible.right - bounds.left) / width * 2 - 1) * halfWidth - margin;
    const minimumY = (1 - (visible.bottom - bounds.top) / height * 2) * halfHeight + margin;
    const maximumY = (1 - (visible.top - bounds.top) / height * 2) * halfHeight - margin;
    return {
      minX: minimumX <= maximumX ? minimumX : (minimumX + maximumX) / 2,
      maxX: minimumX <= maximumX ? maximumX : (minimumX + maximumX) / 2,
      minY: minimumY <= maximumY ? minimumY : (minimumY + maximumY) / 2,
      maxY: minimumY <= maximumY ? maximumY : (minimumY + maximumY) / 2,
    };
  }

  function clampWorldPosition(x, y, bounds) {
    return touchClampedPosition.set(
      THREE.MathUtils.clamp(x, bounds.minX, bounds.maxX),
      THREE.MathUtils.clamp(y, bounds.minY, bounds.maxY)
    );
  }

  function screenToWorld(clientX, clientY) {
    const bounds = canvasBounds();
    const { halfHeight, halfWidth } = cameraHalfExtents();
    return touchWorldPosition.set(
      ((clientX - bounds.left) / Math.max(bounds.width, 1) * 2 - 1) * halfWidth,
      (1 - (clientY - bounds.top) / Math.max(bounds.height, 1) * 2) * halfHeight
    );
  }

  function applyMobileImpulse(deltaX, deltaY) {
    const bounds = canvasBounds();
    const { halfHeight, halfWidth } = cameraHalfExtents();
    mobileVelocity.x += deltaX * halfWidth * 2 / Math.max(bounds.width, 1) * 0.55;
    mobileVelocity.y -= deltaY * halfHeight * 2 / Math.max(bounds.height, 1) * 0.55;
    mobileVelocity.clampLength(0, 0.45);
  }

  function confineMobileModel() {
    if (!fittedModel) return;
    const margin = projectedModelRadius() + 0.08;
    const bounds = getWorldViewportBounds(margin);
    const confined = clampWorldPosition(tardigrade.position.x, tardigrade.position.y, bounds);
    tardigrade.position.x = confined.x;
    tardigrade.position.y = confined.y;
  }

  function projectedModelRadius() {
    const radius = Math.hypot(
      fittedDimensions.x,
      fittedDimensions.y,
      fittedDimensions.z
    ) / 2;
    return radius * camera.position.z / Math.max(camera.position.z - radius, 0.1);
  }

  function tardigradeScreenBounds() {
    if (!fittedModel || !tardigrade.visible) return null;
    const bounds = canvasBounds();
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    const halfWidth = halfHeight * camera.aspect;
    const radius = projectedModelRadius();
    const center = worldToScreen(tardigrade.position, halfWidth, halfHeight, bounds);
    return {
      center,
      radiusX: radius / halfWidth * bounds.width / 2,
      radiusY: radius / halfHeight * bounds.height / 2,
    };
  }

  function isOverTardigrade(clientX, clientY) {
    const bounds = tardigradeScreenBounds();
    return Boolean(bounds) &&
      Math.abs(clientX - bounds.center.x) <= bounds.radiusX &&
      Math.abs(clientY - bounds.center.y) <= bounds.radiusY;
  }

  if (footerMode) {
    window.addEventListener('pointerdown', (event) => {
      if (
        !mobileViewport.matches ||
        event.pointerType === 'touch' ||
        event.button !== 0 ||
        !isOverTardigrade(event.clientX, event.clientY)
      ) return;

      footerSwimActive = true;
      mobileSwimTimer = 0;
    });

    window.addEventListener('touchstart', (event) => {
      if (!mobileViewport.matches || !event.changedTouches.length) return;
      const touch = event.changedTouches[0];
      if (!isOverTardigrade(touch.clientX, touch.clientY)) return;

      footerSwimActive = true;
      mobileSwimTimer = 0;
      event.preventDefault();
    }, { passive: false });
  }

  const tardigradeFacts = [
    {
      copy: '¿Sabías que algunos de nosotros también vivimos en Bogotá? Nos refugiamos en lugares húmedos, como los musgos y los líquenes.',
    },
    {
      copy: '¿Sabías que ya se han descrito más de 1.500 especies de tardígrados? Somos muy diversos y habitamos ambientes distintos.',
    },
    {
      copy: '¿Sabías que algunos de nosotros entramos en criptobiosis para resistir condiciones extremas? No somos indestructibles y necesitamos un ambiente adecuado para reactivarnos.',
    },
    {
      copy: '¿Sabías que no todos nosotros parecemos ositos de agua? Nuestras formas, patas y garras pueden ser muy distintas.',
    },
    {
      copy: 'Si quieres aprender más, anímate a tomar el curso. Serán 8 horas de mucho aprendizaje.',
    },
  ];
  const factBubble = document.getElementById('tardigrade-fact-bubble');
  const factCopy = document.getElementById('tardigrade-fact-copy');
  const factCount = document.getElementById('tardigrade-fact-count');
  const factHide = document.getElementById('tardigrade-fact-hide');
  const factClose = document.getElementById('tardigrade-fact-close');
  const hiddenTardigradeIcon = document.getElementById('tardigrade-hidden-icon');
  let currentFactIndex = 0;
  let welcomeBubbleOpen = false;

  function renderTardigradeFact() {
    factCopy.textContent = tardigradeFacts[currentFactIndex].copy;
    if (factCount) {
      factCount.textContent = `${currentFactIndex + 2}/${tardigradeFacts.length + 1}`;
    }
  }

  function updateFactBubblePosition() {
    if (!factBubble || factBubble.hidden) return;
    const modelBounds = tardigradeScreenBounds();
    if (!modelBounds) return;

    const visible = visibleViewportRect();
    const bubbleBounds = factBubble.getBoundingClientRect();
    const anchorOffsetY = modelBounds.radiusY * 0.55;
    const aboveAnchor = modelBounds.center.y - anchorOffsetY;
    const belowAnchor = modelBounds.center.y + anchorOffsetY;
    const horizontalInset = 12;
    const minLeft = visible.left + horizontalInset;
    const maxLeft = Math.max(minLeft, visible.right - bubbleBounds.width - horizontalInset);
    const left = THREE.MathUtils.clamp(
      modelBounds.center.x - bubbleBounds.width / 2,
      minLeft,
      maxLeft
    );
    const topInset = 10;
    const aboveTop = aboveAnchor - bubbleBounds.height - 12;
    const belowTop = belowAnchor + 12;
    const roomAbove = aboveTop >= visible.top + topInset;
    const roomBelow = belowTop + bubbleBounds.height <= visible.bottom - topInset;
    const tailAtBottom = roomAbove || (!roomBelow &&
      modelBounds.center.y > (visible.top + visible.bottom) / 2);
    const preferredTop = tailAtBottom ? aboveTop : belowTop;
    const maxTop = Math.max(
      visible.top + topInset,
      visible.bottom - bubbleBounds.height - topInset
    );

    factBubble.style.left = `${left}px`;
    factBubble.style.top = `${THREE.MathUtils.clamp(
      preferredTop,
      visible.top + topInset,
      maxTop
    )}px`;
    factBubble.style.setProperty(
      '--bubble-tail-x',
      `${THREE.MathUtils.clamp(modelBounds.center.x - left, 18, bubbleBounds.width - 18)}px`
    );
    factBubble.dataset.tail = tailAtBottom ? 'bottom' : 'top';
  }

  function openFactBubble() {
    if (
      !factBubble ||
      !factCopy ||
      !factHide ||
      !factClose ||
      !factBubble.hidden
    ) return;

    renderTardigradeFact();
    factBubble.hidden = false;
    updateFactBubblePosition();
  }

  function openWelcomeBubble() {
    if (
      !factBubble ||
      !factCopy ||
      !factHide
    ) return;

    factCopy.textContent = 'Hola, soy Tardi, el tardígrado, aunque algunos me llaman oso de agua por mi forma de caminar. Estaré aquí acompañándote, pero puedes moverme cuando quieras. Si me das un toque, te contaré datos interesantes.';
    if (factCount) factCount.textContent = `1/${tardigradeFacts.length + 1}`;
    welcomeBubbleOpen = true;
    factBubble.hidden = false;
    updateFactBubblePosition();
  }

  function closeFactBubble() {
    if (!factBubble || factBubble.hidden) return;
    if (!welcomeBubbleOpen) {
      currentFactIndex = (currentFactIndex + 1) % tardigradeFacts.length;
    }
    factBubble.hidden = true;
    welcomeBubbleOpen = false;
  }

  function hideTardigrade() {
    tardigradeHidden = true;
    tardigrade.visible = false;
    if (hiddenTardigradeIcon) hiddenTardigradeIcon.hidden = false;
    closeFactBubble();
  }

  function handleTardigradeTap() {
    if (mobileViewport.matches && arrivalComplete) {
      mobileSwimTimer = 0;
    }
    if (factBubble && !factBubble.hidden) {
      closeFactBubble();
      return;
    }
    openFactBubble();
  }

  if (factBubble) {
    document.addEventListener('click', (event) => {
      if (factBubble.hidden) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!factBubbleWasOpenAtPress) return;
      if (target && target.closest('#tardigrade-fact-hide, #tardigrade-fact-close')) return;
      if (target && factBubble.contains(target)) return;

      closeFactBubble();
      factBubbleWasOpenAtPress = false;
      if (!target || !factBubble.contains(target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  }

  if (factBubble && factClose && factHide) {
    factClose.addEventListener('click', closeFactBubble);
    factHide.addEventListener('click', hideTardigrade);
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeFactBubble();
    });
  }
  if (hiddenTardigradeIcon) {
    hiddenTardigradeIcon.addEventListener('click', () => {
      tardigradeHidden = false;
      tardigrade.visible = true;
      hiddenTardigradeIcon.hidden = true;
      if (mobileViewport.matches) {
        mobileSwimTarget.set(tardigrade.position.x, tardigrade.position.y);
        mobileSwimTimer = 0.8 + Math.random() * 1.2;
      }
    });
  }

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;
    const slowFactor = mobileViewport.matches ? 0.4 : reducedMotion.matches ? 0.65 : 1;
    proceduralLegRigs.forEach(({ uniforms }) => {
      uniforms.uLegTime.value = time;
      uniforms.uLegFrequency.value = footerMode && !footerSwimActive
        ? 0
        : (mobileViewport.matches ? 2 : 2.8) *
        (reducedMotion.matches ? 0.8 : 1);
      uniforms.uLegAmplitude.value = footerMode && !footerSwimActive
        ? 0
        : reducedMotion.matches ? 0.24 : mobileViewport.matches ? 0.36 : 0.3;
    });
    smoothScroll += (targetScroll - smoothScroll) * (1 - Math.exp(-delta * 2.4));
    smoothPointer.lerp(pointer, 1 - Math.exp(-delta * 0.7 * slowFactor));

    if (mixer && (!footerMode || footerSwimActive)) mixer.update(delta);

    if (fittedModel && (!footerMode || footerSwimActive)) {
      const playBounds = getWorldViewportBounds(projectedModelRadius() + 0.08);
      const trackingPointer = welcomeArrival && !mobileViewport.matches
        ? pointer
        : smoothPointer;
      const pointerTargetX = playBounds.minX + (trackingPointer.x + 1) / 2 *
        (playBounds.maxX - playBounds.minX);
      const pointerTargetY = playBounds.minY + (trackingPointer.y + 1) / 2 *
        (playBounds.maxY - playBounds.minY);
      const wasX = tardigrade.position.x;
      const wasY = tardigrade.position.y;
      if (welcomeArrival && !arrivalComplete) {
        const now = performance.now();
        const arrivalProgress = THREE.MathUtils.clamp(
          (now - arrivalStartTimestamp) / arrivalDuration,
          0,
          1
        );
        const canArrive = mobileViewport.matches || desktopPointerKnown;
        const justArrived = arrivalProgress > 0 && canArrive && arrivalVisibleAt === null;
        tardigrade.visible = arrivalProgress > 0 && canArrive && !tardigradeHidden;
        if (justArrived) {
          arrivalVisibleAt = now;
        }
        const easedProgress = arrivalProgress * arrivalProgress *
          (3 - 2 * arrivalProgress);
        if (mobileViewport.matches) {
          tardigrade.position.x = 0;
          tardigrade.position.y = THREE.MathUtils.lerp(arrivalStartY, 0, easedProgress);
        } else if (desktopPointerKnown) {
          targetPosition.set(pointerTargetX, pointerTargetY, 0);
          tardigrade.position.lerp(
            targetPosition,
            1 - Math.exp(-delta * 0.08)
          );
          arrivalComplete = arrivalProgress >= 1;
        }
        if (
          !welcomeBubbleShown &&
          arrivalVisibleAt !== null &&
          now >= welcomeMessageTime
        ) {
          welcomeBubbleShown = true;
          openWelcomeBubble();
        }
        if (mobileViewport.matches && arrivalProgress >= 1) {
          arrivalComplete = true;
          mobileSwimTarget.set(tardigrade.position.x, tardigrade.position.y);
          mobileSwimTimer = 0.8 + Math.random() * 1.2;
        }
      } else {
        tardigrade.visible = !tardigradeHidden;
      }
      if (mobileViewport.matches) {
        if (arrivalComplete && !touchDragging) {
          tardigrade.position.x += mobileVelocity.x * delta;
          tardigrade.position.y += mobileVelocity.y * delta;
          if (tardigrade.position.x < playBounds.minX) {
            tardigrade.position.x = playBounds.minX;
            mobileVelocity.x = Math.abs(mobileVelocity.x) * 0.18;
          } else if (tardigrade.position.x > playBounds.maxX) {
            tardigrade.position.x = playBounds.maxX;
            mobileVelocity.x = -Math.abs(mobileVelocity.x) * 0.18;
          }
          if (tardigrade.position.y < playBounds.minY) {
            tardigrade.position.y = playBounds.minY;
            mobileVelocity.y = Math.abs(mobileVelocity.y) * 0.18;
          } else if (tardigrade.position.y > playBounds.maxY) {
            tardigrade.position.y = playBounds.maxY;
            mobileVelocity.y = -Math.abs(mobileVelocity.y) * 0.18;
          }
          mobileVelocity.multiplyScalar(Math.exp(-delta * 5));

          mobileSwimTimer -= delta;
          let swimX = mobileSwimTarget.x - tardigrade.position.x;
          let swimY = mobileSwimTarget.y - tardigrade.position.y;
          let swimDistance = Math.hypot(swimX, swimY);
          if (mobileSwimTimer <= 0 || swimDistance < 0.08) {
            const rangeX = Math.min(0.9, (playBounds.maxX - playBounds.minX) * 0.35);
            const rangeY = Math.min(0.75, (playBounds.maxY - playBounds.minY) * 0.3);
            mobileSwimTarget.set(
              THREE.MathUtils.clamp(
                tardigrade.position.x + (Math.random() * 2 - 1) * rangeX,
                playBounds.minX,
                playBounds.maxX
              ),
              THREE.MathUtils.clamp(
                tardigrade.position.y + (Math.random() * 2 - 1) * rangeY,
                playBounds.minY,
                playBounds.maxY
              )
            );
            mobileSwimTimer = 2.5 + Math.random() * 2.5;
            swimX = mobileSwimTarget.x - tardigrade.position.x;
            swimY = mobileSwimTarget.y - tardigrade.position.y;
            swimDistance = Math.hypot(swimX, swimY);
          }
          if (swimDistance > 0.0001) {
            const swimStep = Math.min(swimDistance, delta * 0.14);
            tardigrade.position.x += swimX / swimDistance * swimStep;
            tardigrade.position.y += swimY / swimDistance * swimStep;
          }
        }
      } else if (!welcomeArrival || arrivalComplete) {
        const desiredX = dragPointerId === null
          ? pointerTargetX
          : tardigrade.position.x;
        const desiredY = dragPointerId === null
          ? pointerTargetY
          : tardigrade.position.y;
        targetPosition.set(desiredX, desiredY, 0);
        tardigrade.position.lerp(
          targetPosition,
          1 - Math.exp(-delta * (welcomeArrival ? 0.08 : 0.42) * slowFactor)
        );
      }

      const movementX = tardigrade.position.x - wasX;
      const movementY = tardigrade.position.y - wasY;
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

    updateFactBubblePosition();
    const warmShift = THREE.MathUtils.smoothstep(smoothScroll, 0.58, 1);
    keyLight.color.copy(coolKey).lerp(warmKey, warmShift);
    fillLight.color.copy(coolFill).lerp(warmFill, warmShift);
    rimLight.color.copy(coolRim).lerp(warmRim, warmShift);
    hemisphereLight.groundColor.copy(coolGround).lerp(warmGround, warmShift);
    renderer.toneMappingExposure = 1.08 + warmShift * 0.08;
    renderer.render(scene, camera);
  }

  if (!footerMode || mobileViewport.matches) animate();
})();

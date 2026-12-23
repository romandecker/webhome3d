/**
 * Sky, sun, shadows, night sky and the lamps that light up at dusk. After the
 * original viewer. The sky shader and its clouds are those of three.js (MIT).
 */
import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { seededRandom } from "../geometry.ts";
import { lightingFor, sunDirection, sunPosition } from "../sun.ts";

export interface Lamp {
  /** Metres. */
  position: THREE.Vector3;
  power: number;
}

export interface DaylightInput {
  month: number;
  hour: number;
  /** Radians, as in the compass of the plan. */
  latitude: number;
  longitude: number;
  northDirection: number;
  utcOffset: number;
}

export interface DaylightOptions {
  /** The plot in metres, to size the shadows. */
  centre: THREE.Vector3;
  radius: number;
  shadowMapSize: number;
  /** Size of the sky picture that surfaces reflect. */
  environmentSize: number;
  /** How many garden lamps give light at the same time. */
  lamps: number;
  /** Lights in rooms of the house, so that windows shine at night. In metres. */
  rooms: THREE.Vector3[];
}

/** Larger plots get sharp shadows only around their middle. In metres. */
const MAX_SHADOW_RADIUS = 34;
/**
 * The sun disc in the reflected sky is this many times wider, and as much
 * weaker for its area, so it gives the same light. The real disc is brighter
 * than a half float can hold (65504). Some phones then store infinity, and all
 * surfaces turn black.
 */
export const REFLECTED_SUN_SIZE = 4;

export function createDaylight(renderer: THREE.WebGLRenderer, scene: THREE.Scene, options: DaylightOptions) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Shadows are drawn only when the sun or the garden changes.
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const sky = new Sky();
  sky.scale.setScalar(3000);
  const uniforms = sky.material.uniforms as Record<string, THREE.IUniform>;
  uniforms["rayleigh"]!.value = 1.1;
  // The original has a turbidity of 2.6. The shader has 2 for that factor.
  uniforms["mieCoefficient"]!.value = (0.004 * 2.6) / 2;
  uniforms["mieDirectionalG"]!.value = 0.8;
  uniforms["cloudCoverage"]!.value = 0.34;
  uniforms["cloudDensity"]!.value = 0.45;
  uniforms["cloudElevation"]!.value = 0.5;
  scene.add(sky);

  const radius = Math.min(MAX_SHADOW_RADIUS, options.radius);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  const { shadow } = sun;
  const size = Math.min(options.shadowMapSize, renderer.capabilities.maxTextureSize);
  shadow.mapSize.set(size, size);
  shadow.bias = -0.0004;
  shadow.normalBias = 0.035;
  shadow.radius = 2.5;
  Object.assign(shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 1, far: radius * 5 });
  sun.target.position.copy(options.centre);
  const hemisphere = new THREE.HemisphereLight(0xcfe0f5, 0xa39d86, 0.5);
  scene.add(sun, sun.target, hemisphere);
  const fog = new THREE.Fog(0xc5d3e0, 120, 900);
  scene.fog = fog;

  const stars = starPoints();
  const nightSky = nightDome();
  scene.add(stars, nightSky);

  const pool = Array.from({ length: options.lamps }, () => {
    const light = new THREE.PointLight(0xffcf8f, 0, 9, 1.7);
    light.visible = false;
    scene.add(light);
    return light;
  });
  const roomLights = options.rooms.map((position) => {
    const light = new THREE.PointLight(0xffd6a0, 0, 9, 1.6);
    light.position.copy(position);
    light.visible = false;
    scene.add(light);
    return light;
  });
  // Surfaces reflect the sky: a small picture of it, made again when the sun moves.
  const generator = new THREE.PMREMGenerator(renderer);
  const surroundings = new THREE.Scene();
  const land = new THREE.Mesh(
    new THREE.CircleGeometry(900, 32).rotateX(-Math.PI / 2).translate(0, -8, 0),
    new THREE.MeshBasicMaterial(),
  );
  surroundings.add(land);
  let environment: THREE.WebGLRenderTarget | null = null;
  let environmentOf = "";
  const reflectSky = (day: number): void => {
    scene.environmentIntensity = 0.08 + 0.13 * day;
    const key = uniforms["sunPosition"]!.value.toArray().map((v: number) => v.toFixed(2)).join();
    if (key === environmentOf) return;
    environmentOf = key;
    land.material.color.set(0x59643a).multiplyScalar(0.05 + 0.5 * day);
    surroundings.add(sky);
    const { position } = sky;
    const own = position.clone();
    position.set(0, 0, 0);
    environment?.dispose();
    uniforms["sunSize"]!.value = REFLECTED_SUN_SIZE;
    uniforms["showSunDisc"]!.value = 1 / REFLECTED_SUN_SIZE ** 2;
    environment = generator.fromScene(surroundings, 0, 1, 5000, { size: options.environmentSize });
    uniforms["sunSize"]!.value = 1;
    uniforms["showSunDisc"]!.value = 1;
    position.copy(own);
    scene.add(sky);
    scene.environment = environment.texture;
  };
  let night = 0;
  let lamps: Lamp[] = [];
  const nearestFirst: Lamp[] = [];

  const colors = {
    moon: new THREE.Color(0x93a9d6),
    low: new THREE.Color(0xff9d55),
    high: new THREE.Color(0xfff1dc),
    skyNight: new THREE.Color(0x6f86b8),
    skyDay: new THREE.Color(0xf1f1ee),
    fogNight: new THREE.Color(0x18202f),
    fogDusk: new THREE.Color(0xe0b996),
    fogDay: new THREE.Color(0xbccddd),
  };

  return {
    /** How dark it is, 0 to 1. */
    night: (): number => night,
    setTime(input: DaylightInput): void {
      const position = sunPosition(input.month, input.hour, input.latitude, input.longitude, input.utcOffset);
      const degrees = THREE.MathUtils.radToDeg(position.elevation);
      const light = lightingFor(degrees);
      night = light.night;
      const direction = new THREE.Vector3(...sunDirection(position, input.northDirection));
      uniforms["sunPosition"]!.value.copy(direction);

      const from = light.moon
        ? new THREE.Vector3(-0.45, 0.75, 0.35).normalize()
        : direction.setY(Math.max(direction.y, 0.03)).normalize();
      sun.position.copy(options.centre).addScaledVector(from, radius * 2.5);
      sun.color.copy(light.moon ? colors.moon : colors.low).lerp(colors.high, light.sunWarmth);
      sun.intensity = light.sunIntensity;
      hemisphere.intensity = light.skyIntensity;
      hemisphere.color.copy(colors.skyNight).lerp(colors.skyDay, light.day);
      fog.color
        .copy(colors.fogNight)
        .lerp(colors.fogDusk, THREE.MathUtils.smoothstep(degrees, -7, 1))
        .lerp(colors.fogDay, THREE.MathUtils.smoothstep(degrees, 2, 14));
      stars.material.opacity = light.stars;
      stars.visible = light.stars > 0.01;
      nightSky.material.uniforms["strength"]!.value = light.nightSky;
      nightSky.visible = light.nightSky > 0;
      renderer.toneMappingExposure = light.exposure;
      // Thinner clouds at dusk, so that they do not take over the evening sky.
      uniforms["cloudDensity"]!.value = 0.45 * (0.4 + 0.6 * light.day);
      reflectSky(light.day);
      renderer.shadowMap.needsUpdate = true;
      for (const point of pool) point.visible = night > 0.02;
      for (const room of roomLights) {
        room.visible = night > 0.02;
        room.intensity = 24 * night;
      }
    },
    setLamps(next: Lamp[]): void {
      lamps = next;
      nearestFirst.length = 0;
      nearestFirst.push(...lamps);
    },
    /** Keeps the sky around the camera, and lights the lamps that are near. */
    follow(camera: THREE.Vector3): void {
      sky.position.set(camera.x, 0, camera.z);
      stars.position.copy(sky.position);
      nightSky.position.copy(sky.position);
      if (night <= 0.02) return;
      nearestFirst.sort((a, b) => a.position.distanceToSquared(camera) - b.position.distanceToSquared(camera));
      pool.forEach((point, i) => {
        const lamp = nearestFirst[i];
        point.intensity = lamp ? lamp.power * night : 0;
        if (lamp) point.position.copy(lamp.position);
      });
    },
    dispose(): void {
      sky.geometry.dispose();
      (sky as { dispose?(): void }).dispose?.();
      stars.geometry.dispose();
      stars.material.dispose();
      nightSky.geometry.dispose();
      nightSky.material.dispose();
      shadow.dispose();
      environment?.dispose();
      generator.dispose();
      land.geometry.dispose();
      land.material.dispose();
      scene.environment = null;
    },
  };
}

function starPoints(): THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> {
  const random = seededRandom(3);
  const positions: number[] = [];
  for (let i = 0; i < 700; i++) {
    const a = random() * Math.PI * 2;
    const up = random();
    const flat = Math.sqrt(1 - up * up);
    positions.push(1200 * Math.cos(a) * flat, 1200 * up, 1200 * Math.sin(a) * flat);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 1.6,
    sizeAttenuation: false,
    fog: false,
    transparent: true,
  });
  return new THREE.Points(geometry, material);
}

/** A dark blue gradient over the day sky. */
function nightDome(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: { strength: { value: 0 } },
    vertexShader: `varying float height;
      void main() {
        height = normalize(position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying float height;
      uniform float strength;
      void main() {
        float t = pow(clamp(height, 0.0, 1.0), 0.5);
        gl_FragColor = vec4(mix(vec3(0.15, 0.2, 0.32), vec3(0.022, 0.04, 0.1), t), strength);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1300, 32, 16), material);
  dome.renderOrder = -1;
  return dome;
}
export type Daylight = ReturnType<typeof createDaylight>;

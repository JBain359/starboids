import * as THREE from "three";
import { Boid, StarBody } from "./types";
import { ImprovedNoise } from "three/addons/math/ImprovedNoise.js";
import { getFresnelMat } from "./getFresnelMat";
import { GLTFLoader } from "three/examples/jsm/Addons.js";
import * as BufferGeometryUtils from "three/addons/utils/BufferGeometryUtils.js";
import getRandomGodName from "./gods";

const gltfLoader = new GLTFLoader();
const createTerrainGeometry = (size: number, seaLevel: number) => {
  const geometry = new THREE.IcosahedronGeometry(size, 3);
  const positions = geometry.attributes.position;
  const vertex = new THREE.Vector3();
  const perlin = new ImprovedNoise();
  const seaHeight = Math.random() * seaLevel;
  const heightFactor = 0.25 * size;

  for (let i = 0; i < positions.count; i++) {
    vertex.fromBufferAttribute(positions, i).normalize();
    const noise =
      perlin.noise(vertex.x * 10, vertex.y * 10, vertex.z * 10) - seaHeight;
    vertex.multiplyScalar(size + noise * heightFactor);
    positions.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }

  geometry.computeVertexNormals();
  return geometry;
};

export default function getStarPoints({ numStars = 500, r = 2 } = {}) {
  function randomSpherePoint() {
    const radius = Math.random() * r + r;
    const u = Math.random();
    const v = Math.random();

    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);

    let x = radius * Math.sin(phi) * Math.cos(theta);
    let y = radius * Math.sin(phi) * Math.sin(theta);
    let z = radius * Math.cos(phi);

    return {
      pos: new THREE.Vector3(x, y, z),
      hue: 0.6,
      minDist: radius,
    };
  }

  const verts = [];
  const colors = [];
  const positions = [];
  let col;

  for (let i = 0; i < numStars; i++) {
    let p = randomSpherePoint();
    const { pos, hue } = p;
    positions.push(p);

    col = new THREE.Color().setHSL(hue, 0.2, Math.random());
    verts.push(pos.x, pos.y, pos.z);
    colors.push(col.r, col.g, col.b);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.2,
    vertexColors: true,
    map: new THREE.TextureLoader().load("./assets/circle.png"),
    transparent: true,
  });
  const points = new THREE.Points(geometry, material);
  return points;
}

export const createBoidMesh = (b: Boid, group: THREE.Group) => {
  // Standard default material if model material isn't used
  const boidMaterial = new THREE.MeshStandardMaterial({
    color: b.color,
    wireframe: b.wireframe,
    metalness: 0.6,
    roughness: 0,
    side: 2,
  });

  const boidMesh = new THREE.Mesh(b.chassis.geometry, boidMaterial);

  if (b.wingL) {
    const boidWingL = new THREE.Mesh(b.wingL.geometry, boidMaterial);
    boidWingL.position.x = -2;
    boidWingL.position.y = 0.25;
    boidWingL.position.z = 0;
    boidWingL.userData.wing = true;
    boidMesh.add(boidWingL);
  }

  if (b.wingR) {
    const boidWingR = new THREE.Mesh(b.wingR.geometry, boidMaterial);
    boidWingR.position.x = 2;
    boidWingR.position.y = 0.25;
    boidWingR.position.z = 0;
    boidWingR.scale.set(-1, 1, 1);
    boidWingR.userData.wing = true;
    boidMesh.add(boidWingR);
  }

  // Adjust scale according to imported model dimensions
  boidMesh.scale.setScalar(0.000000001);
  boidMesh.position.copy(b.position);

  group.add(boidMesh);
};

export const createStarBody = (
  body: StarBody,
  group: THREE.Object3D,
  visibleOnComplete = true,
) => {
  const starName = getRandomGodName();

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: body.color,
    emissive: body.color,
    emissiveIntensity: body.lightIntensity / 100,
    metalness: 0.1,
    roughness: 1,
    flatShading: true,
  });
  const bodyGeometry = new THREE.IcosahedronGeometry(body.size, 1);
  const bodyMesh = new THREE.Mesh(bodyGeometry, bodyMaterial);
  bodyMesh.name = body.name ?? starName;
  bodyMesh.userData.definition = body;
  bodyMesh.position.copy(body.position);
  bodyMesh.scale.multiplyScalar(0.0001);
  bodyMesh.visible = false;
  group.add(bodyMesh);

  const terrainMaterial = new THREE.MeshStandardMaterial({
    color: body.terrainColor,
    emissive: body.terrainColor,
    emissiveIntensity: body.lightIntensity / 100,
    metalness: 0.6,
    roughness: 0.5,
  });
  const terrainGeometry = createTerrainGeometry(body.size, body.seaLevel);
  const terrainMesh = new THREE.Mesh(terrainGeometry, terrainMaterial);
  terrainMesh.name = starName + "terrain";
  terrainMesh.userData.definition = body;

  const atmoMaterial = getFresnelMat({
    facingHex: 0x000000,
    rimHex: body.color.getHex(),
  });
  const atmoGeometry = BufferGeometryUtils.mergeGeometries([
    terrainGeometry,
    bodyGeometry,
  ]);
  const atmoMesh = new THREE.Mesh(atmoGeometry, atmoMaterial);
  atmoMesh.name = starName + "atmosphere";
  atmoMesh.userData.definition = body;
  atmoMesh.scale.multiplyScalar(1 + body.atmosphereSize / 1000);

  bodyMesh.add(atmoMesh);
  bodyMesh.add(terrainMesh);

  const starLight = new THREE.PointLight(
    body.color,
    body.lightIntensity * 2,
    body.lightRange,
  );
  starLight.position.copy(body.position);

  //add stars
  if (body.stars) {
    const stars = getStarPoints({
      numStars: body.stars?.numStars,
      r: body.stars?.starRange,
    });
    bodyMesh.add(stars);
  }

  bodyMesh.add(starLight);

  for (const orb of body.orbitingBodies) {
    const pivot = new THREE.Group();

    pivot.userData.orbitable = true;
    orb.position.y = 0;

    const moon = createStarBody(orb, pivot);
    pivot.rotation.setFromVector3(
      new THREE.Vector3().crossVectors(
        new THREE.Vector3(0, 0, 1),
        orb.position,
      ),
    );
    bodyMesh.add(pivot);
    bodyMesh.userData.bodies = {
      [moon.name]: moon,
      ...bodyMesh.userData.bodies,
    };
  }

  bodyMesh.visible = visibleOnComplete;
  return bodyMesh;
};

export const loadCrocMesh = async (
  url: string,
  onProgress?: (event: ProgressEvent<EventTarget>) => void,
) => {
  let retGeo: THREE.BufferGeometry;
  let retMat: THREE.Material | null = null;
  try {
    const loadedScene = await gltfLoader.loadAsync(url, onProgress);
    let loadedMesh: THREE.Mesh | null = null;
    loadedScene.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && !loadedMesh) {
        loadedMesh = child as THREE.Mesh;
      }
    });

    if (loadedMesh) {
      // Clone geometry so modifications won't mutate cached assets
      retGeo = (loadedMesh as THREE.Mesh).geometry.clone();

      // Optional: Standardize geometry center and orientation
      retGeo.center();

      // Use model's original material or keep your custom materials
      retMat = (loadedMesh as THREE.Mesh)
        .material as THREE.Material<THREE.MaterialEventMap>;
    } else {
      retGeo = new THREE.ConeGeometry(0.1, 0.2, 3);
      retMat = new THREE.MeshBasicMaterial();
    }

    return { geometry: retGeo, material: retMat };
  } catch (err) {
    console.warn(
      "Failed to load GLTF model, falling back to ConeGeometry",
      err,
    );
    return {
      geometry: new THREE.ConeGeometry(0.1, 0.2, 3),
      material: new THREE.MeshBasicMaterial(),
    };
  }
};

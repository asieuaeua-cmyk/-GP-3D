import * as THREE from 'three';
import { RacerConfig } from './types';

export interface KartVisual {
  root: THREE.Group;        // Positioned at (x, y, z), rotated by yaw
  tiltGroup: THREE.Group;   // Local pitch/roll/drift angle/hop/spinout
  frontLeftWheel: THREE.Group;
  frontRightWheel: THREE.Group;
  rearLeftWheel: THREE.Group;
  rearRightWheel: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  exhaustGlowL: THREE.Mesh;
  exhaustGlowR: THREE.Mesh;
  sparkL: THREE.Mesh;
  sparkR: THREE.Mesh;
  shadow: THREE.Mesh;
  hitboxMesh: THREE.Mesh;
  dispose: () => void;
}

/**
 * Composite procedural 3D Kart (12+ distinct parts) with beveled styling,
 * steering front wheels, dual exhaust glow, drift spark emitters, and driver helmet.
 */
export function buildKartVisual(
  config: RacerConfig,
  shadowTexture: THREE.Texture,
): KartVisual {
  const root = new THREE.Group();
  const tiltGroup = new THREE.Group();
  root.add(tiltGroup);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.bodyColor),
    roughness: 0.28,
    metalness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.accentColor),
    roughness: 0.35,
    metalness: 0.25,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.2,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.88,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.9,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.7,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.helmetColor),
    roughness: 0.2,
    metalness: 0.25,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.visorColor),
    roughness: 0.08,
    metalness: 0.9,
  });

  // Base chassis plate (bottom-center pivot sits cleanly above wheel bottom)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 2.75), chassisMat);
  chassis.position.set(0, 0.45, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  tiltGroup.add(chassis);

  // Main body fairing (primary silhouette)
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.52, 2.1), bodyMat);
  hull.position.set(0, 0.72, -0.05);
  hull.castShadow = true;
  tiltGroup.add(hull);

  // Tapered front nose cone (-Z is forward!)
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 0.95), accentMat);
  nose.position.set(0, 0.62, -1.25);
  nose.rotation.x = 0.14;
  nose.castShadow = true;
  tiltGroup.add(nose);

  // Front bumper
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.22, 0.32), chassisMat);
  bumper.position.set(0, 0.45, -1.55);
  bumper.castShadow = true;
  tiltGroup.add(bumper);

  // Side pods (left & right)
  const podGeo = new THREE.BoxGeometry(0.36, 0.34, 1.35);
  const podL = new THREE.Mesh(podGeo, bodyMat);
  podL.position.set(-0.88, 0.58, 0.08);
  podL.castShadow = true;
  tiltGroup.add(podL);

  const podR = new THREE.Mesh(podGeo, bodyMat);
  podR.position.set(0.88, 0.58, 0.08);
  podR.castShadow = true;
  tiltGroup.add(podR);

  // Side stripe trim
  const trimGeo = new THREE.BoxGeometry(0.4, 0.08, 1.15);
  const trimL = new THREE.Mesh(trimGeo, accentMat);
  trimL.position.set(-0.89, 0.68, 0.08);
  tiltGroup.add(trimL);
  const trimR = new THREE.Mesh(trimGeo, accentMat);
  trimR.position.set(0.89, 0.68, 0.08);
  tiltGroup.add(trimR);

  // Rear engine block
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.46, 0.65), metalMat);
  engine.position.set(0, 0.78, 1.15);
  engine.castShadow = true;
  tiltGroup.add(engine);

  // Dual exhaust pipes (+Z is rear)
  const pipeGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.75, 10);
  const pipeL = new THREE.Mesh(pipeGeo, metalMat);
  pipeL.position.set(-0.42, 0.96, 1.48);
  pipeL.rotation.x = Math.PI * 0.38;
  tiltGroup.add(pipeL);

  const pipeR = new THREE.Mesh(pipeGeo, metalMat);
  pipeR.position.set(0.42, 0.96, 1.48);
  pipeR.rotation.x = Math.PI * 0.38;
  tiltGroup.add(pipeR);

  // Boost exhaust flames
  const flameGeo = new THREE.ConeGeometry(0.16, 0.85, 8);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
  });
  const exhaustGlowL = new THREE.Mesh(flameGeo, flameMat);
  exhaustGlowL.position.set(-0.42, 1.05, 1.98);
  exhaustGlowL.visible = false;
  tiltGroup.add(exhaustGlowL);

  const exhaustGlowR = new THREE.Mesh(flameGeo, flameMat);
  exhaustGlowR.position.set(0.42, 1.05, 1.98);
  exhaustGlowR.visible = false;
  tiltGroup.add(exhaustGlowR);

  // Rear spoiler wing
  const strutGeo = new THREE.BoxGeometry(0.1, 0.55, 0.22);
  const strutL = new THREE.Mesh(strutGeo, chassisMat);
  strutL.position.set(-0.58, 1.1, 1.28);
  tiltGroup.add(strutL);
  const strutR = new THREE.Mesh(strutGeo, chassisMat);
  strutR.position.set(0.58, 1.1, 1.28);
  tiltGroup.add(strutR);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 0.42), accentMat);
  wing.position.set(0, 1.38, 1.32);
  wing.rotation.x = 0.2;
  wing.castShadow = true;
  tiltGroup.add(wing);

  // Steering wheel
  const steeringCol = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.45, 8), chassisMat);
  steeringCol.position.set(0, 1.08, -0.45);
  steeringCol.rotation.x = 0.65;
  tiltGroup.add(steeringCol);
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 8, 12), chassisMat);
  steeringWheel.position.set(0, 1.24, -0.3);
  steeringWheel.rotation.x = -0.8;
  tiltGroup.add(steeringWheel);

  // Driver torso & shoulders
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.68, 10), bodyMat);
  torso.position.set(0, 1.22, 0.18);
  torso.castShadow = true;
  tiltGroup.add(torso);

  // Driver Helmet + glossy visor
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), helmetMat);
  helmet.position.set(0, 1.78, 0.18);
  helmet.castShadow = true;
  tiltGroup.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.39, 12, 8, Math.PI * 1.18, Math.PI * 0.64, Math.PI * 0.28, Math.PI * 0.34),
    visorMat,
  );
  visor.position.set(0, 1.8, 0.12);
  tiltGroup.add(visor);

  // Helper to build a wheel pivot
  const makeWheel = (radius: number, width: number, x: number, y: number, z: number): THREE.Group => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 14), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(rim);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.25, radius * 0.25, width + 0.06, 8), bodyMat);
    cap.rotation.z = Math.PI / 2;
    wg.add(cap);
    tiltGroup.add(wg);
    return wg;
  };

  const frontLeftWheel = makeWheel(0.38, 0.32, -1.12, 0.38, -0.96);
  const frontRightWheel = makeWheel(0.38, 0.32, 1.12, 0.38, -0.96);
  const rearLeftWheel = makeWheel(0.46, 0.44, -1.18, 0.46, 0.92);
  const rearRightWheel = makeWheel(0.46, 0.44, 1.18, 0.46, 0.92);

  // Drift spark spheres near rear wheels
  const sparkGeo = new THREE.OctahedronGeometry(0.34, 0);
  const sparkMatL = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const sparkMatR = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const sparkL = new THREE.Mesh(sparkGeo, sparkMatL);
  sparkL.position.set(-1.35, 0.26, 1.05);
  sparkL.visible = false;
  tiltGroup.add(sparkL);
  const sparkR = new THREE.Mesh(sparkGeo, sparkMatR);
  sparkR.position.set(1.35, 0.26, 1.05);
  sparkR.visible = false;
  tiltGroup.add(sparkR);

  // Contact shadow disc grounded just above road surface
  const shadowGeo = new THREE.PlaneGeometry(3.4, 4.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.set(0, 0.08, 0);
  root.add(shadow);

  // Debug wireframe hitbox
  const hitboxGeo = new THREE.BoxGeometry(2.6, 2.2, 3.2);
  const hitboxMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true });
  const hitboxMesh = new THREE.Mesh(hitboxGeo, hitboxMat);
  hitboxMesh.position.set(0, 1.1, 0);
  hitboxMesh.visible = false;
  root.add(hitboxMesh);

  return {
    root,
    tiltGroup,
    frontLeftWheel,
    frontRightWheel,
    rearLeftWheel,
    rearRightWheel,
    bodyMat,
    accentMat,
    exhaustGlowL,
    exhaustGlowR,
    sparkL,
    sparkR,
    shadow,
    hitboxMesh,
    dispose() {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material.dispose();
          }
        }
      });
    },
  };
}

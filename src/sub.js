// sub.js — the player submarine: voxel hull, cockpit interior, floodlights,
// thrusters, bubbles, sediment, and first/third person camera rig.

import * as THREE from '../vendor/three.module.min.js';

const V = 1; // sub voxel size

function vox(w, h, d, color, opts = {}) {
  const g = new THREE.BoxGeometry(w * V, h * V, d * V);
  const m = new THREE.MeshLambertMaterial({
    color,
    emissive: opts.emissive || 0x000000,
    emissiveIntensity: opts.ei || 0,
    transparent: !!opts.opacity,
    opacity: opts.opacity ?? 1,
  });
  return new THREE.Mesh(g, m);
}

export class Submarine {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);

    this.yaw = 0;
    this.pitch = 0;
    this.vel = new THREE.Vector3();
    this.throttle = 0;      // -1..1
    this.strafe = 0;
    this.heave = 0;
    this.boost = false;
    this.floodlights = true;
    this.hull = 100;
    this.power = 100;
    this.o2 = 100;

    this.buildHull();
    this.buildCockpit();
    this.buildCanopy();
    this.buildLights();
    this.buildBubbles();
    this.buildSediment();

    this.camFP = new THREE.PerspectiveCamera(72, 1, 0.1, 2600);
    this.camTP = new THREE.PerspectiveCamera(60, 1, 0.1, 2600);
    this.mode = 'fp'; // 'fp' | 'tp'
    this.tpDist = 26;
    this.tpHeight = 9;
  }

  buildHull() {
    // Main hull: nose points along -Z (the direction of travel).
    const hull = new THREE.Group();
    const body = vox(6, 5, 16, 0xd8a018);
    body.position.y = 0;
    hull.add(body);
    const nose = vox(5, 4, 4, 0xc89010);
    nose.position.z = -9;
    hull.add(nose);
    const tail = vox(5, 4, 4, 0xc89010);
    tail.position.z = 9;
    hull.add(tail);
    // sail / conning tower
    const sail = vox(3, 4, 6, 0xb07808);
    sail.position.set(0, 4, -1);
    hull.add(sail);
    // dive planes
    const planeL = vox(5, 0.6, 3, 0x906008);
    planeL.position.set(-5, 0, 2);
    hull.add(planeL);
    const planeR = planeL.clone(); planeR.position.x = 5;
    hull.add(planeR);
    // prop duct
    const duct = vox(4, 4, 2, 0x604808);
    duct.position.z = 11.5;
    hull.add(duct);
    this.prop = vox(3.2, 3.2, 0.6, 0x403008);
    this.prop.position.z = 12.2;
    hull.add(this.prop);
    // viewport ring (front)
    const ring = vox(3.4, 3.4, 1, 0x203038, { emissive: 0x0a2a3a, ei: 0.4 });
    ring.position.set(0, 0.4, -10.6);
    hull.add(ring);

    this.hullGroup = hull;
    this.root.add(hull);
  }

  buildCockpit() {
    // Interior seen from first person: frame, canopy struts, dashboard,
    // seats, consoles. Forward is -Z (toward the nose / canopy).
    const cp = new THREE.Group();

    // floor
    const floor = vox(7, 0.5, 8, 0x2a2f33);
    floor.position.set(0, -2.2, -4);
    cp.add(floor);
    // side walls
    const wallL = vox(0.5, 4.5, 8, 0x333a40);
    wallL.position.set(-3.4, 0, -4);
    cp.add(wallL);
    const wallR = wallL.clone(); wallR.position.x = 3.4;
    cp.add(wallR);
    // roof
    const roof = vox(7, 0.5, 8, 0x2a2f33);
    roof.position.set(0, 2.4, -4);
    cp.add(roof);
    // canopy frame: front + angled struts
    const frameF = vox(7, 0.6, 0.6, 0x4a5258);
    frameF.position.set(0, 2.0, -7.8);
    cp.add(frameF);
    const frameB = frameF.clone(); frameB.position.z = -0.4; frameB.position.y = 2.0;
    cp.add(frameB);
    const strutL = vox(0.5, 4.6, 0.5, 0x4a5258);
    strutL.position.set(-3.2, 0, -7.8);
    strutL.rotation.x = -0.35;
    cp.add(strutL);
    const strutR = strutL.clone(); strutR.position.x = 3.2;
    cp.add(strutR);
    // centre strut
    const strutC = vox(0.4, 4.4, 0.4, 0x4a5258);
    strutC.position.set(0, 0.1, -7.9);
    cp.add(strutC);
    // dashboard
    const dash = vox(6.4, 1.2, 1.6, 0x1c2226);
    dash.position.set(0, -1.2, -7.0);
    cp.add(dash);
    // dash screens (glow)
    for (let i = 0; i < 3; i++) {
      const scr = vox(1.5, 0.8, 0.1, 0x061014, { emissive: 0x0f6f8f, ei: 1.2 });
      scr.position.set(-2 + i * 2, -0.9, -6.2);
      scr.rotation.x = 0.5;
      cp.add(scr);
    }
    // seat (behind the pilot eye point)
    const seat = vox(2.4, 1.0, 2.4, 0x3a2a20);
    seat.position.set(0, -1.6, -2.6);
    cp.add(seat);
    const seatBack = vox(2.4, 2.2, 0.5, 0x3a2a20);
    seatBack.position.set(0, -0.4, -1.5);
    cp.add(seatBack);
    // side consoles with blinking lights
    this.consoleLights = [];
    for (const side of [-1, 1]) {
      const con = vox(1.0, 1.6, 3.0, 0x242a2e);
      con.position.set(side * 2.6, -1.0, -4.4);
      cp.add(con);
      for (let i = 0; i < 4; i++) {
        const l = vox(0.25, 0.25, 0.1, 0x110a04, { emissive: i % 2 ? 0xff8830 : 0x30ff80, ei: 1.5 });
        l.position.set(side * 2.1, -0.4 + (i % 2) * 0.5, -3.2 - Math.floor(i / 2) * 0.8);
        cp.add(l);
        this.consoleLights.push(l);
      }
    }

    this.cockpit = cp;
    this.root.add(cp);
  }

  buildCanopy() {
    // A transparent glass dome + metal frame mounted ahead of the hull,
    // enclosing the FP eye point (0, 1.1, -13.5). The dome is rendered with
    // backside culling off and low opacity so the pilot sees the ocean
    // through "glass" while the frame struts give the inside-cockpit feel.
    const g = new THREE.Group();
    const cx = 0, cy = 1.1, cz = -13.5;

    // glass dome: a sphere shell, transparent, slightly blue
    const domeGeo = new THREE.SphereGeometry(3.4, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const domeMat = new THREE.MeshPhongMaterial({
      color: 0x9fd8ff, transparent: true, opacity: 0.12,
      shininess: 120, specular: 0xbfe8ff, side: THREE.DoubleSide,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.set(cx, cy - 0.4, cz);
    dome.rotation.x = Math.PI; // open downward, dome above
    g.add(dome);

    // frame rings (horizontal hoops) around the dome
    const ringMat = new THREE.MeshLambertMaterial({ color: 0x4a5258 });
    for (const [ry, rr] of [[cy + 1.6, 2.2], [cy + 0.2, 3.2], [cy - 1.2, 3.3]]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.16, 8, 24), ringMat);
      hoop.position.set(cx, ry, cz);
      hoop.rotation.x = Math.PI / 2;
      g.add(hoop);
    }
    // vertical ribs
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.6, 0.18), ringMat);
      rib.position.set(cx + Math.cos(a) * 3.1, cy - 0.2, cz + Math.sin(a) * 3.1);
      rib.rotation.z = Math.cos(a) * 0.3;
      rib.rotation.x = -Math.sin(a) * 0.3;
      g.add(rib);
    }
    // mounting arm connecting canopy to the hull nose (z=-11)
    const arm = vox(1.2, 1.0, 3.2, 0x3a4248);
    arm.position.set(0, cy - 1.4, cz + 2.6);
    g.add(arm);

    this.canopy = g;
    this.root.add(g);
  }

  buildLights() {
    // Floodlights: two spotlights from the nose + a ambient fill.
    this.floodL = new THREE.SpotLight(0xbfe8ff, 0, 260, Math.PI / 5, 0.5, 1.2);
    this.floodL.position.set(-2.2, -0.6, -10.5);
    this.floodR = new THREE.SpotLight(0xbfe8ff, 0, 260, Math.PI / 5, 0.5, 1.2);
    this.floodR.position.set(2.2, -0.6, -10.5);
    const tgtL = new THREE.Object3D(); tgtL.position.set(-6, -4, -60);
    const tgtR = new THREE.Object3D(); tgtR.position.set(6, -4, -60);
    this.root.add(tgtL, tgtR);
    this.floodL.target = tgtL;
    this.floodR.target = tgtR;
    this.root.add(this.floodL, this.floodR);

    // interior warm glow
    this.cabinLight = new THREE.PointLight(0xffb060, 0.9, 14, 1.6);
    this.cabinLight.position.set(0, 1.2, -4);
    this.root.add(this.cabinLight);

    // volumetric-ish light cones (additive translucent cones) for the floods
    const coneGeo = new THREE.ConeGeometry(16, 90, 16, 1, true);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x9fd8ff, transparent: true, opacity: 0.05,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.coneL = new THREE.Mesh(coneGeo, coneMat);
    this.coneL.position.set(-2.2, -0.6, -10.5 - 45);
    this.coneL.rotation.x = -Math.PI / 2;
    this.coneR = this.coneL.clone();
    this.coneR.position.x = 2.2;
    this.root.add(this.coneL, this.coneR);
  }

  buildBubbles() {
    // Thruster bubbles: a points cloud recycled behind the sub.
    const N = 220;
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N * 3);
    const life = new Float32Array(N);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xbfe8ff, size: 0.5, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.bubbles = new THREE.Points(geo, mat);
    this.bubbleData = { pos, vel, life, N, geo };
    this.scene.add(this.bubbles);
  }

  buildSediment() {
    // Sediment puff when thrusters stir the bottom.
    const N = 160;
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N * 3);
    const life = new Float32Array(N);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x8a7a5a, size: 1.6, transparent: true, opacity: 0.4,
      depthWrite: false,
    });
    this.sediment = new THREE.Points(geo, mat);
    this.sedimentData = { pos, vel, life, N, geo };
    this.scene.add(this.sediment);
  }

  setFloodlights(on) {
    this.floodlights = on;
    const i = on ? 2.6 : 0;
    this.floodL.intensity = i;
    this.floodR.intensity = i;
    this.coneL.visible = on;
    this.coneR.visible = on;
  }

  toggleCamera() {
    this.mode = this.mode === 'fp' ? 'tp' : 'fp';
    return this.mode;
  }

  update(dt, t, input, terrain) {
    // --- physics ---
    const accel = this.boost ? 46 : 22;
    const maxSpeed = this.boost ? 34 : 16;
    const drag = 0.92;

    // yaw from input (Q = turn left)
    this.yaw += input.yaw * dt * 1.6;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.pitch * dt * 1.2, -0.9, 0.9);

    // thrust along forward
    const fwd = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const thrust = fwd.clone().multiplyScalar(this.throttle * accel * dt);
    const strafe = right.clone().multiplyScalar(this.strafe * accel * 0.6 * dt);
    this.vel.add(thrust).add(strafe);
    this.vel.y += this.heave * 26 * dt;
    this.vel.multiplyScalar(Math.pow(drag, dt * 60));
    if (this.vel.length() > maxSpeed) this.vel.setLength(maxSpeed);
    this.root.position.addScaledVector(this.vel, dt);

    // terrain collision
    const floor = terrain.heightAt(this.root.position.x, this.root.position.z);
    const clearance = floor + 4;
    if (this.root.position.y < clearance) {
      this.root.position.y = clearance;
      if (this.vel.y < 0) this.vel.y = 0;
      // stirring sediment
      this.stirSediment(Math.min(1, this.vel.length() / 10));
    }
    // sea level cap
    if (this.root.position.y > -6) { this.root.position.y = -6; if (this.vel.y > 0) this.vel.y = 0; }

    // orientation: face travel direction gently, bank into turns.
    // Only auto-face on meaningful *horizontal* travel so a vertical dive
    // (or a small sideways drift) never spins the sub 180°.
    const speed = this.vel.length();
    const horiz = Math.hypot(this.vel.x, this.vel.z);
    if (horiz > 3.0) {
      const targetYaw = Math.atan2(-this.vel.x, -this.vel.z);
      let dy = targetYaw - this.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      this.yaw += dy * Math.min(1, dt * 1.5);
      this.root.rotation.y = this.yaw;
      this.root.rotation.x = -this.pitch * 0.6;
      this.root.rotation.z = THREE.MathUtils.lerp(this.root.rotation.z, -dy * 0.4, Math.min(1, dt * 3));
    } else {
      this.root.rotation.y = this.yaw;
      this.root.rotation.x = -this.pitch * 0.6;
      this.root.rotation.z = THREE.MathUtils.lerp(this.root.rotation.z, 0, Math.min(1, dt * 3));
    }

    // prop spin
    this.prop.rotation.z += (2 + speed) * dt * 6;

    // console blink
    for (let i = 0; i < this.consoleLights.length; i++) {
      const l = this.consoleLights[i];
      l.material.emissiveIntensity = 0.8 + Math.sin(t * 3 + i * 2.1) * 0.7;
    }

    // bubbles from thrusters when moving
    this.updateBubbles(dt, speed);
    this.updateSediment(dt);

    // --- cameras ---
    // FP eye point: the pilot sits in a canopy bubble mounted ahead of the
    // solid hull. The hull nose ends at z=-11; the eye floats at z=-13.5 so
    // nothing solid is between the camera and the open water ahead. The
    // cockpit interior (dash, seat, consoles, frame) sits behind/below for
    // the "inside the vessel" feeling, and a transparent canopy dome
    // (built in buildCanopy) frames the view like glass.
    const eye = new THREE.Vector3(0, 1.1, -13.5);
    this.camFP.position.copy(eye);
    this.camFP.rotation.set(0, 0, 0);
    // Compose world transform: root matrix * local eye offset, orientation
    // from the sub's yaw/pitch (Euler YXZ matches -Z forward convention).
    this.root.updateMatrixWorld();
    this.camFP.position.copy(eye.clone().applyMatrix4(this.root.matrixWorld));
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    this.camFP.quaternion.copy(q);

    // TP: orbit behind (+Z local) and above
    const back = new THREE.Vector3(0, this.tpHeight, this.tpDist);
    back.applyQuaternion(q);
    this.camTP.position.copy(this.root.position).add(back);
    this.camTP.lookAt(this.root.position.clone().add(new THREE.Vector3(0, 2, 0)));
  }

  stirSediment(amount) {
    const d = this.sedimentData;
    let spawned = 0;
    for (let i = 0; i < d.N && spawned < 6; i++) {
      if (d.life[i] <= 0) {
        d.life[i] = 1.4 + Math.random();
        d.pos[i * 3] = this.root.position.x + (Math.random() - 0.5) * 8;
        d.pos[i * 3 + 1] = this.root.position.y - 2;
        d.pos[i * 3 + 2] = this.root.position.z + (Math.random() - 0.5) * 8;
        d.vel[i * 3] = (Math.random() - 0.5) * 3;
        d.vel[i * 3 + 1] = Math.random() * 1.5;
        d.vel[i * 3 + 2] = (Math.random() - 0.5) * 3;
        spawned++;
      }
    }
  }

  updateBubbles(dt, speed) {
    const d = this.bubbleData;
    const rate = Math.min(1, speed / 8);
    let spawned = 0;
    for (let i = 0; i < d.N && spawned < 4; i++) {
      if (d.life[i] <= 0) {
        d.life[i] = 1.2 + Math.random() * 1.4;
        d.pos[i * 3] = this.root.position.x + (Math.random() - 0.5) * 3;
        d.pos[i * 3 + 1] = this.root.position.y - 1;
        d.pos[i * 3 + 2] = this.root.position.z + 10 + (Math.random() - 0.5) * 2;
        d.vel[i * 3] = (Math.random() - 0.5) * 1.5;
        d.vel[i * 3 + 1] = 1.5 + Math.random() * 2;
        d.vel[i * 3 + 2] = 2 + Math.random() * 3 * rate;
        spawned++;
      }
    }
    for (let i = 0; i < d.N; i++) {
      if (d.life[i] > 0) {
        d.life[i] -= dt;
        d.pos[i * 3] += d.vel[i * 3] * dt;
        d.pos[i * 3 + 1] += d.vel[i * 3 + 1] * dt;
        d.pos[i * 3 + 2] += d.vel[i * 3 + 2] * dt;
        d.vel[i * 3 + 1] += 1.2 * dt; // buoyancy
      } else {
        d.pos[i * 3 + 1] = -9999;
      }
    }
    d.geo.attributes.position.needsUpdate = true;
  }

  updateSediment(dt) {
    const d = this.sedimentData;
    for (let i = 0; i < d.N; i++) {
      if (d.life[i] > 0) {
        d.life[i] -= dt;
        d.pos[i * 3] += d.vel[i * 3] * dt;
        d.pos[i * 3 + 1] += d.vel[i * 3 + 1] * dt;
        d.pos[i * 3 + 2] += d.vel[i * 3 + 2] * dt;
        d.vel[i * 3] *= 0.98; d.vel[i * 3 + 2] *= 0.98;
      } else {
        d.pos[i * 3 + 1] = -9999;
      }
    }
    d.geo.attributes.position.needsUpdate = true;
  }

  get camera() { return this.mode === 'fp' ? this.camFP : this.camTP; }
  get position() { return this.root.position; }
}

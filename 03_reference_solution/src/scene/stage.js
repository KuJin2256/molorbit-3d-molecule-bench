import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MoleculeAssembly } from './mol_builder.js';
import {
  computeAngleDeg,
  computeBoundingRadius,
  computeDistanceAngstrom,
  getAtomRadiusForMode,
} from '../core/chem_math.js';

export class MolStage {
  constructor(canvasHost, overlayHost, onSelectChange) {
    this.canvasHost = canvasHost;
    this.overlayHost = overlayHost;
    this.onSelectChange = onSelectChange;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070d19');

    const width = Math.max(1, canvasHost.clientWidth);
    const height = Math.max(1, canvasHost.clientHeight);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 150);
    this.camera.position.set(1.8, 3.0, 9.2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    canvasHost.appendChild(this.renderer.domElement);

    // Subtle scientific ceramic/glass environment lighting
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this._envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this._envTarget.texture;
    pmrem.dispose();

    this._setupLightsAndFloor();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 32;
    this.controls.target.set(0, 0, 0);

    this.assembly = null;
    this.currentMolecule = null;
    this.selectedIndices = [];
    this.measurement = { distanceAngstrom: null, angleDeg: null };

    this.measureGroup = new THREE.Group();
    this.scene.add(this.measureGroup);
    this._calloutItems = [];

    this._raycaster = new THREE.Raycaster();
    this._pointerDown = null;
    this._vibrationTime = 0;
    this._lastFrameTime = performance.now();
    this._rafId = 0;

    this._bindEvents();
    this._animate();
  }

  _setupLightsAndFloor() {
    const hemi = new THREE.HemisphereLight('#c7e4ff', '#0b1426', 0.9);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffffff', 1.45);
    key.position.set(7, 10, 8);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight('#7dd3fc', 0.65);
    fill.position.set(-8, 4, -5);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight('#fbbf24', 0.42);
    rim.position.set(0, -6, -9);
    this.scene.add(rim);

    // Subtle laboratory reference polar grid below the molecule
    const polar = new THREE.PolarGridHelper(9.5, 12, 5, 64, 0x1e3a5f, 0x132640);
    polar.position.y = -3.4;
    polar.material.transparent = true;
    polar.material.opacity = 0.36;
    this.scene.add(polar);
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      this._pointerDown = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointerup', (e) => {
      if (!this._pointerDown) return;
      const moved = Math.hypot(e.clientX - this._pointerDown.x, e.clientY - this._pointerDown.y);
      this._pointerDown = null;
      if (moved <= 6) {
        this._handleCanvasClick(e.clientX, e.clientY);
      }
    });

    this._resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, this.canvasHost.clientWidth);
      const h = Math.max(1, this.canvasHost.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });
    this._resizeObserver.observe(this.canvasHost);
  }

  _handleCanvasClick(clientX, clientY) {
    if (!this.assembly) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    const hits = this._raycaster.intersectObjects(this.assembly.getPickableMeshes(), false);
    if (!hits.length) return;

    const atomIndex = hits[0].object.userData.atomIndex;
    if (typeof atomIndex !== 'number') return;
    this.selectAtomIndex(atomIndex);
  }

  selectAtomIndex(atomIndex) {
    if (!this.currentMolecule) return;
    if (atomIndex < 0 || atomIndex >= this.currentMolecule.atoms.length) return;

    if (this.selectedIndices.length >= 3) {
      this.selectedIndices = [atomIndex];
    } else if (!this.selectedIndices.includes(atomIndex)) {
      this.selectedIndices.push(atomIndex);
    }

    this._recomputeMeasurement();
    this._rebuildMeasurementOverlay();
    if (this.onSelectChange) this.onSelectChange(this.getSelectionPayload());
  }

  clearMeasurement() {
    this.selectedIndices = [];
    this.measurement = { distanceAngstrom: null, angleDeg: null };
    this._clearMeasurementGroup();
    if (this.onSelectChange) this.onSelectChange(this.getSelectionPayload());
  }

  _recomputeMeasurement() {
    const atoms = this.currentMolecule.atoms;
    if (this.selectedIndices.length < 2) {
      this.measurement = { distanceAngstrom: null, angleDeg: null };
      return;
    }
    const a = atoms[this.selectedIndices[0]];
    const b = atoms[this.selectedIndices[1]];
    const dist = computeDistanceAngstrom(a, b);
    let angle = null;
    if (this.selectedIndices.length === 3) {
      const c = atoms[this.selectedIndices[2]];
      angle = computeAngleDeg(a, b, c);
    }
    this.measurement = {
      distanceAngstrom: Number(dist.toFixed(4)),
      angleDeg: angle !== null ? Number(angle.toFixed(2)) : null,
    };
  }

  _clearMeasurementGroup() {
    while (this.measureGroup.children.length > 0) {
      const obj = this.measureGroup.children[0];
      this.measureGroup.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    }
    this._calloutItems = [];
    this.overlayHost.innerHTML = '';
  }

  _addDashedMeasureLine(pA, pB, colorHex) {
    const geom = new THREE.BufferGeometry().setFromPoints([pA, pB]);
    const mat = new THREE.LineDashedMaterial({
      color: colorHex,
      dashSize: 0.16,
      gapSize: 0.09,
    });
    const line = new THREE.Line(geom, mat);
    line.computeLineDistances();
    this.measureGroup.add(line);
  }

  _addAngleArc(pA, pB, pC) {
    const u = new THREE.Vector3().subVectors(pA, pB).normalize();
    const v = new THREE.Vector3().subVectors(pC, pB).normalize();
    const theta = Math.acos(Math.max(-1, Math.min(1, u.dot(v))));
    if (theta < 0.03 || theta > Math.PI - 0.01) return;

    const normal = new THREE.Vector3().crossVectors(u, v);
    if (normal.lengthSq() < 1e-6) return;
    normal.normalize();

    const radius = Math.min(0.85, pA.distanceTo(pB) * 0.48, pC.distanceTo(pB) * 0.48);
    const pts = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const ang = (theta * i) / steps;
      const dir = u.clone().applyAxisAngle(normal, ang);
      pts.push(pB.clone().addScaledVector(dir, radius));
    }
    const geom = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: '#34d399' });
    this.measureGroup.add(new THREE.Line(geom, mat));
  }

  _rebuildMeasurementOverlay() {
    this._clearMeasurementGroup();
    if (!this.assembly || !this.selectedIndices.length) return;

    const positions = this.selectedIndices.map((idx) => this.assembly.getWorldPosition(idx));

    // Glowing spherical wireframe selection halos around selected atoms
    this.selectedIndices.forEach((idx, order) => {
      const atom = this.currentMolecule.atoms[idx];
      const baseR = getAtomRadiusForMode(atom.element, this.assembly.mode);
      const haloGeom = new THREE.SphereGeometry(baseR + 0.14, 18, 14);
      const haloMat = new THREE.MeshBasicMaterial({
        color: order === 1 ? '#34d399' : '#22d3ee',
        wireframe: true,
        transparent: true,
        opacity: 0.85,
      });
      const halo = new THREE.Mesh(haloGeom, haloMat);
      halo.position.copy(positions[order]);
      halo.userData.trackAtomIndex = idx;
      this.measureGroup.add(halo);
    });

    if (positions.length >= 2) {
      this._addDashedMeasureLine(positions[0], positions[1], '#22d3ee');
      const midAB = new THREE.Vector3().addVectors(positions[0], positions[1]).multiplyScalar(0.5);
      const radial = midAB.clone();
      if (radial.lengthSq() > 0.04) {
        radial.normalize().multiplyScalar(0.62);
        midAB.add(radial);
      } else {
        midAB.y += 0.45;
      }
      const badge = document.createElement('div');
      badge.className = 'measure-pill measure-pill--dist';
      badge.textContent = `${this.measurement.distanceAngstrom.toFixed(3)} Å`;
      this.overlayHost.appendChild(badge);
      this._calloutItems.push({ el: badge, worldPos: midAB });
    }

    if (positions.length === 3) {
      this._addDashedMeasureLine(positions[1], positions[2], '#34d399');
      this._addAngleArc(positions[0], positions[1], positions[2]);
      const u = new THREE.Vector3().subVectors(positions[0], positions[1]).normalize();
      const v = new THREE.Vector3().subVectors(positions[2], positions[1]).normalize();
      const bisector = u.add(v);
      if (bisector.lengthSq() < 1e-4) bisector.set(0, 1, 0);
      bisector.normalize();
      const labelPos = positions[1].clone().addScaledVector(bisector, 0.92);
      const badge = document.createElement('div');
      badge.className = 'measure-pill measure-pill--angle';
      badge.textContent = `∠ ${this.measurement.angleDeg.toFixed(2)}°`;
      this.overlayHost.appendChild(badge);
      this._calloutItems.push({ el: badge, worldPos: labelPos });
    }

    this._updateCalloutPositions();
  }

  _updateCalloutPositions() {
    if (!this._calloutItems.length) return;
    const width = this.canvasHost.clientWidth;
    const height = this.canvasHost.clientHeight;
    for (const item of this._calloutItems) {
      const p = item.worldPos.clone().project(this.camera);
      const x = (p.x * 0.5 + 0.5) * width;
      const y = (-p.y * 0.5 + 0.5) * height;
      item.el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      item.el.style.opacity = p.z <= 1 ? '1' : '0';
    }
  }

  loadMolecule(molecule, options = {}) {
    if (this.assembly) {
      this.scene.remove(this.assembly.root);
      this.assembly.dispose();
    }
    this.clearMeasurement();
    this.currentMolecule = molecule;
    this.assembly = new MoleculeAssembly(molecule);
    this.scene.add(this.assembly.root);

    if (options.mode) this.assembly.applyDisplayMode(options.mode);
    if (options.cloudEnabled !== undefined) this.assembly.setCloudEnabled(options.cloudEnabled);
    if (options.vibrationEnabled !== undefined) {
      this.assembly.setVibrationEnabled(options.vibrationEnabled);
    }
    if (options.elementFilter) this.assembly.applyElementFilter(options.elementFilter);

    this.resetCamera();
    this.renderer.render(this.scene, this.camera);
  }

  resetCamera() {
    if (!this.currentMolecule) return;
    const prevDamping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    // Flush any pending OrbitControls damping velocity before setting target camera pose
    this.controls.update();
    const cam = this.currentMolecule.defaultCamera;
    if (Array.isArray(cam) && cam.length === 3) {
      this.camera.position.set(cam[0], cam[1], cam[2]);
    } else {
      const r = computeBoundingRadius(this.currentMolecule.atoms);
      this.camera.position.set(r * 0.4, r * 0.6, r * 2.4);
    }
    this.controls.target.set(0, 0, 0);
    this.controls.saveState();
    this.controls.reset();
    this.controls.enableDamping = prevDamping;
  }

  setMode(mode) {
    if (!this.assembly) return;
    this.assembly.applyDisplayMode(mode);
    this._rebuildMeasurementOverlay();
  }

  setCloudEnabled(enabled) {
    if (!this.assembly) return;
    this.assembly.setCloudEnabled(enabled);
  }

  setVibrationEnabled(enabled) {
    if (!this.assembly) return;
    this.assembly.setVibrationEnabled(enabled);
  }

  setElementFilter(element) {
    if (!this.assembly) return;
    this.assembly.applyElementFilter(element);
  }

  getSelectionPayload() {
    const atoms = this.currentMolecule ? this.currentMolecule.atoms : [];
    return {
      selectedAtoms: this.selectedIndices.map((idx) => {
        const a = atoms[idx];
        return { index: a.index, label: a.label, element: a.element, x: a.x, y: a.y, z: a.z };
      }),
      measurement: { ...this.measurement },
    };
  }

  getAtomScreenCoords() {
    if (!this.assembly || !this.currentMolecule) return [];
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.camera.updateMatrixWorld();
    return this.currentMolecule.atoms.map((atom, index) => {
      const wp = this.assembly.getWorldPosition(index);
      const proj = wp.project(this.camera);
      const clientX = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
      const clientY = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
      return {
        index,
        label: atom.label,
        element: atom.element,
        x: Number(clientX.toFixed(1)),
        y: Number(clientY.toFixed(1)),
        visible: proj.z >= -1 && proj.z <= 1,
      };
    });
  }

  getCameraPosition() {
    return [
      Number(this.camera.position.x.toFixed(3)),
      Number(this.camera.position.y.toFixed(3)),
      Number(this.camera.position.z.toFixed(3)),
    ];
  }

  getVibrationPhase() {
    return Number(this._vibrationTime.toFixed(3));
  }

  _animate() {
    this._rafId = requestAnimationFrame(() => this._animate());
    const now = performance.now();
    const dt = Math.min(0.05, (now - this._lastFrameTime) / 1000);
    this._lastFrameTime = now;

    if (this.assembly && this.assembly.vibrationEnabled) {
      this._vibrationTime += dt;
      this.assembly.updateVibration(this._vibrationTime);
    }

    this.controls.update();
    this._updateCalloutPositions();
    this.renderer.render(this.scene, this.camera);
  }
}

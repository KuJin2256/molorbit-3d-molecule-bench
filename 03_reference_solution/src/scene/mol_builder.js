import * as THREE from 'three';
import {
  computeBondPlaneOffsetDirection,
  computeThermalDisplacement,
  getAtomRadiusForMode,
  getElementSpec,
} from '../core/chem_math.js';

const UP = new THREE.Vector3(0, 1, 0);

function orientCylinder(mesh, startVec, endVec, radius) {
  const diff = new THREE.Vector3().subVectors(endVec, startVec);
  const len = diff.length();
  if (len < 1e-5) {
    mesh.visible = false;
    return;
  }
  mesh.position.copy(startVec).addScaledVector(diff, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, diff.clone().divideScalar(len));
  mesh.scale.set(radius, len, radius);
}

/**
 * Procedural 3D molecular assembly supporting:
 * - Single, parallel double, aromatic conjugated (solid + inner dashed), and dashed H-bonds
 * - Ball & Stick, Space-Filling (CPK van der Waals), and Wireframe modes
 * - Translucent electronegativity-colored electron density cloud envelope
 * - Continuous normal-mode thermal vibration with live bond tracking
 * - Element highlight filter
 */
export class MoleculeAssembly {
  constructor(molecule) {
    this.molecule = molecule;
    this.root = new THREE.Group();
    this.root.name = `molecule_${molecule.id}`;

    this.atomGroup = new THREE.Group();
    this.bondGroup = new THREE.Group();
    this.cloudGroup = new THREE.Group();
    this.root.add(this.bondGroup, this.atomGroup, this.cloudGroup);

    this.mode = 'ball_stick';
    this.cloudEnabled = false;
    this.vibrationEnabled = false;
    this.elementFilter = 'ALL';

    this.atomEntries = [];
    this.bondEntries = [];
    this.cloudEntries = [];
    this.currentPositions = molecule.atoms.map((a) => new THREE.Vector3(a.x, a.y, a.z));

    this._unitSphere = new THREE.SphereGeometry(1, 32, 24);
    this._wireSphere = new THREE.IcosahedronGeometry(1, 1);
    this._cloudSphere = new THREE.SphereGeometry(1, 24, 18);
    this._unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 16, 1, false);

    this._buildAtoms();
    this._buildBonds();
    this._buildElectronCloud();
    this.applyDisplayMode('ball_stick');
    this.setCloudEnabled(false);
    this.applyElementFilter('ALL');
  }

  _buildAtoms() {
    this.molecule.atoms.forEach((atom, index) => {
      const spec = getElementSpec(atom.element);
      const solidMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(spec.color),
        roughness: 0.24,
        metalness: 0.06,
        clearcoat: 0.55,
        clearcoatRoughness: 0.18,
        emissive: new THREE.Color('#000000'),
        emissiveIntensity: 0.0,
        transparent: false,
        opacity: 1.0,
      });

      const solidMesh = new THREE.Mesh(this._unitSphere, solidMat);
      solidMesh.position.copy(this.currentPositions[index]);
      solidMesh.userData = { atomIndex: index, element: atom.element, label: atom.label };
      solidMesh.castShadow = false;
      solidMesh.receiveShadow = false;

      const wireMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(spec.color).lerp(new THREE.Color('#7dd3fc'), 0.32),
        wireframe: true,
        transparent: true,
        opacity: 0.9,
      });
      const wireMesh = new THREE.Mesh(this._wireSphere, wireMat);
      wireMesh.position.copy(this.currentPositions[index]);
      wireMesh.visible = false;
      wireMesh.userData = { atomIndex: index, element: atom.element, label: atom.label };

      this.atomGroup.add(solidMesh, wireMesh);
      this.atomEntries.push({
        atom,
        index,
        spec,
        solidMesh,
        solidMat,
        wireMesh,
        wireMat,
      });
    });
  }

  _makeBondMaterial(hexColor, options = {}) {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hexColor),
      roughness: options.roughness ?? 0.3,
      metalness: options.metalness ?? 0.08,
      clearcoat: 0.35,
      emissive: new THREE.Color(options.emissive ?? '#000000'),
      emissiveIntensity: options.emissiveIntensity ?? 0,
      transparent: options.transparent ?? false,
      opacity: options.opacity ?? 1.0,
    });
  }

  _buildBonds() {
    const atoms = this.molecule.atoms;
    const bonds = this.molecule.bonds;

    bonds.forEach((bond, bondIndex) => {
      const fromAtom = atoms[bond.from];
      const toAtom = atoms[bond.to];
      const fromSpec = getElementSpec(fromAtom.element);
      const toSpec = getElementSpec(toAtom.element);

      const offsetRaw = computeBondPlaneOffsetDirection(atoms, bonds, bondIndex);
      const offsetDir = new THREE.Vector3(offsetRaw.x, offsetRaw.y, offsetRaw.z);

      const entry = {
        bond,
        bondIndex,
        offsetDir,
        segments: [],
      };

      const addHalfPair = (offsetAmount, radiusScale, kind) => {
        const matA = this._makeBondMaterial(fromSpec.color);
        const matB = this._makeBondMaterial(toSpec.color);
        const meshA = new THREE.Mesh(this._unitCylinder, matA);
        const meshB = new THREE.Mesh(this._unitCylinder, matB);
        this.bondGroup.add(meshA, meshB);
        entry.segments.push(
          { mesh: meshA, mat: matA, half: 'from', offsetAmount, radiusScale, kind },
          { mesh: meshB, mat: matB, half: 'to', offsetAmount, radiusScale, kind }
        );
      };

      if (bond.type === 'hbond') {
        const dashCount = 6;
        for (let i = 0; i < dashCount; i++) {
          const mat = this._makeBondMaterial('#fbbf24', {
            emissive: '#f59e0b',
            emissiveIntensity: 0.55,
            roughness: 0.2,
          });
          const mesh = new THREE.Mesh(this._unitCylinder, mat);
          this.bondGroup.add(mesh);
          entry.segments.push({
            mesh,
            mat,
            dashIndex: i,
            dashCount,
            offsetAmount: 0,
            radiusScale: 0.52,
            kind: 'hbond_dash',
          });
        }
      } else if (bond.type === 'double' || bond.order === 2) {
        addHalfPair(0.115, 0.72, 'double');
        addHalfPair(-0.115, 0.72, 'double');
      } else if (bond.type === 'aromatic' || bond.order === 1.5) {
        // Outer solid cylinder (away from ring center: -offsetDir)
        addHalfPair(-0.055, 0.84, 'aromatic_solid');
        // Inner dashed resonance cylinder (inward toward ring center: +offsetDir)
        const dashCount = 4;
        for (let i = 0; i < dashCount; i++) {
          const mat = this._makeBondMaterial('#38bdf8', {
            emissive: '#0284c7',
            emissiveIntensity: 0.45,
            roughness: 0.25,
          });
          const mesh = new THREE.Mesh(this._unitCylinder, mat);
          this.bondGroup.add(mesh);
          entry.segments.push({
            mesh,
            mat,
            dashIndex: i,
            dashCount,
            offsetAmount: 0.115,
            radiusScale: 0.48,
            kind: 'aromatic_dash',
          });
        }
      } else {
        addHalfPair(0, 1.0, 'single');
      }

      this.bondEntries.push(entry);
    });

    this._syncAllBonds();
  }

  _buildElectronCloud() {
    this.molecule.atoms.forEach((atom, index) => {
      const spec = getElementSpec(atom.element);
      const innerMat = new THREE.MeshLambertMaterial({
        color: new THREE.Color(spec.cloudColor),
        emissive: new THREE.Color(spec.cloudColor),
        emissiveIntensity: 0.28,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      const innerMesh = new THREE.Mesh(this._cloudSphere, innerMat);
      innerMesh.position.copy(this.currentPositions[index]);
      innerMesh.scale.setScalar(spec.vdwRadius * 0.94);

      const outerMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(spec.cloudColor),
        transparent: true,
        opacity: 0.045,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      const outerMesh = new THREE.Mesh(this._cloudSphere, outerMat);
      outerMesh.position.copy(this.currentPositions[index]);
      outerMesh.scale.setScalar(spec.vdwRadius * 1.12);

      this.cloudGroup.add(innerMesh, outerMesh);
      this.cloudEntries.push({ index, spec, innerMesh, outerMesh, innerMat, outerMat });
    });
    this.cloudGroup.visible = false;
  }

  _syncAllBonds() {
    const baseRadius = this.mode === 'wireframe' ? 0.044 : 0.086;
    const hideCovalent = this.mode === 'space_filling';

    for (const entry of this.bondEntries) {
      const { bond, offsetDir, segments } = entry;
      const pFrom = this.currentPositions[bond.from];
      const pTo = this.currentPositions[bond.to];

      if (bond.type === 'hbond') {
        const startPos =
          bond.hydrogen !== undefined ? this.currentPositions[bond.hydrogen] : pFrom;
        const endPos = pTo;
        const dir = new THREE.Vector3().subVectors(endPos, startPos);
        const totalLen = dir.length();
        // Leave clean gap near atoms
        const margin = Math.min(0.22, totalLen * 0.12);
        const usable = Math.max(0.1, totalLen - margin * 2);
        const unitDir = dir.clone().divideScalar(totalLen || 1);

        for (const seg of segments) {
          seg.mesh.visible = true;
          const step = usable / seg.dashCount;
          const t0 = margin + seg.dashIndex * step + step * 0.15;
          const t1 = margin + (seg.dashIndex + 1) * step - step * 0.25;
          const a = startPos.clone().addScaledVector(unitDir, t0);
          const b = startPos.clone().addScaledVector(unitDir, t1);
          orientCylinder(seg.mesh, a, b, baseRadius * seg.radiusScale);
        }
        continue;
      }

      const mid = new THREE.Vector3().addVectors(pFrom, pTo).multiplyScalar(0.5);
      const bondVec = new THREE.Vector3().subVectors(pTo, pFrom);
      const bondLen = bondVec.length() || 1;
      const unitBond = bondVec.clone().divideScalar(bondLen);

      for (const seg of segments) {
        if (hideCovalent) {
          seg.mesh.visible = false;
          continue;
        }
        seg.mesh.visible = true;
        const offScale = this.mode === 'wireframe' ? seg.offsetAmount * 0.72 : seg.offsetAmount;
        const shift = offsetDir.clone().multiplyScalar(offScale);

        if (seg.kind === 'aromatic_dash') {
          const margin = 0.2;
          const usable = Math.max(0.1, bondLen - margin * 2);
          const step = usable / seg.dashCount;
          const t0 = margin + seg.dashIndex * step + step * 0.12;
          const t1 = margin + (seg.dashIndex + 1) * step - step * 0.24;
          const a = pFrom.clone().addScaledVector(unitBond, t0).add(shift);
          const b = pFrom.clone().addScaledVector(unitBond, t1).add(shift);
          orientCylinder(seg.mesh, a, b, baseRadius * seg.radiusScale);
        } else if (seg.half === 'from') {
          const a = pFrom.clone().add(shift);
          const b = mid.clone().add(shift);
          orientCylinder(seg.mesh, a, b, baseRadius * seg.radiusScale);
        } else {
          const a = mid.clone().add(shift);
          const b = pTo.clone().add(shift);
          orientCylinder(seg.mesh, a, b, baseRadius * seg.radiusScale);
        }
      }
    }
  }

  applyDisplayMode(mode) {
    this.mode = mode;
    const isWire = mode === 'wireframe';

    for (const item of this.atomEntries) {
      const r = getAtomRadiusForMode(item.atom.element, mode);
      item.solidMesh.scale.setScalar(r);
      item.wireMesh.scale.setScalar(r * 1.35);
      item.solidMesh.visible = !isWire;
      item.wireMesh.visible = isWire;
    }

    this._syncAllBonds();
    this.applyElementFilter(this.elementFilter);
  }

  setCloudEnabled(enabled) {
    this.cloudEnabled = Boolean(enabled);
    this.cloudGroup.visible = this.cloudEnabled;
  }

  setVibrationEnabled(enabled) {
    this.vibrationEnabled = Boolean(enabled);
    if (!this.vibrationEnabled) {
      this.resetEquilibriumPositions();
    }
  }

  resetEquilibriumPositions() {
    this.molecule.atoms.forEach((atom, i) => {
      this.currentPositions[i].set(atom.x, atom.y, atom.z);
      this.atomEntries[i].solidMesh.position.copy(this.currentPositions[i]);
      this.atomEntries[i].wireMesh.position.copy(this.currentPositions[i]);
      this.cloudEntries[i].innerMesh.position.copy(this.currentPositions[i]);
      this.cloudEntries[i].outerMesh.position.copy(this.currentPositions[i]);
    });
    this._syncAllBonds();
  }

  updateVibration(timeSec) {
    if (!this.vibrationEnabled) return;
    this.molecule.atoms.forEach((atom, i) => {
      const d = computeThermalDisplacement(atom, i, timeSec);
      this.currentPositions[i].set(atom.x + d.x, atom.y + d.y, atom.z + d.z);
      this.atomEntries[i].solidMesh.position.copy(this.currentPositions[i]);
      this.atomEntries[i].wireMesh.position.copy(this.currentPositions[i]);
      this.cloudEntries[i].innerMesh.position.copy(this.currentPositions[i]);
      this.cloudEntries[i].outerMesh.position.copy(this.currentPositions[i]);
    });
    this._syncAllBonds();
  }

  applyElementFilter(element) {
    this.elementFilter = element || 'ALL';
    const isAll = this.elementFilter === 'ALL';

    for (const item of this.atomEntries) {
      const matched = isAll || item.atom.element === this.elementFilter;
      item.solidMat.transparent = !matched;
      item.solidMat.opacity = matched ? 1.0 : 0.16;
      item.solidMat.depthWrite = matched;
      item.solidMat.emissive.set(matched && !isAll ? item.spec.color : '#000000');
      item.solidMat.emissiveIntensity = matched && !isAll ? 0.35 : 0.0;
      item.solidMat.needsUpdate = true;

      item.wireMat.opacity = matched ? 0.92 : 0.16;
      item.wireMat.needsUpdate = true;
    }

    for (const entry of this.bondEntries) {
      const elA = this.molecule.atoms[entry.bond.from].element;
      const elB = this.molecule.atoms[entry.bond.to].element;
      const matched = isAll || elA === this.elementFilter || elB === this.elementFilter;
      for (const seg of entry.segments) {
        seg.mat.transparent = !matched;
        seg.mat.opacity = matched ? 1.0 : 0.14;
        seg.mat.depthWrite = matched;
        seg.mat.needsUpdate = true;
      }
    }

    for (const c of this.cloudEntries) {
      const matched = isAll || this.molecule.atoms[c.index].element === this.elementFilter;
      c.innerMat.opacity = matched ? 0.14 : 0.025;
      c.outerMat.opacity = matched ? 0.045 : 0.01;
    }
  }

  getPickableMeshes() {
    return this.atomEntries.map((e) => (this.mode === 'wireframe' ? e.wireMesh : e.solidMesh));
  }

  getWorldPosition(atomIndex) {
    return this.currentPositions[atomIndex]?.clone() || new THREE.Vector3();
  }

  dispose() {
    this._unitSphere.dispose();
    this._wireSphere.dispose();
    this._cloudSphere.dispose();
    this._unitCylinder.dispose();
    for (const e of this.atomEntries) {
      e.solidMat.dispose();
      e.wireMat.dispose();
    }
    for (const b of this.bondEntries) {
      for (const s of b.segments) s.mat.dispose();
    }
    for (const c of this.cloudEntries) {
      c.innerMat.dispose();
      c.outerMat.dispose();
    }
  }
}

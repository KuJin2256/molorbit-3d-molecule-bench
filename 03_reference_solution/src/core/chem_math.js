/**
 * Pure, zero-DOM computational chemistry geometry & validation kernel.
 * Shared identically by the 3D reference app and automated rubric unit tests.
 */

export const CPK_ELEMENTS = Object.freeze({
  H: Object.freeze({
    symbol: 'H',
    name: '氢',
    englishName: 'Hydrogen',
    atomicNumber: 1,
    atomicMass: 1.008,
    color: '#e2e8f0',
    covalentRadius: 0.31,
    vdwRadius: 1.20,
    ballStickRadius: 0.23,
    spaceFillingRadius: 0.864, // 0.72 * vdwRadius (1.20)
    wireframeRadius: 0.14,
    electronegativity: 2.20,
    cloudColor: '#60a5fa',
  }),
  C: Object.freeze({
    symbol: 'C',
    name: '碳',
    englishName: 'Carbon',
    atomicNumber: 6,
    atomicMass: 12.011,
    color: '#475569',
    covalentRadius: 0.76,
    vdwRadius: 1.70,
    ballStickRadius: 0.42,
    spaceFillingRadius: 1.224, // 0.72 * vdwRadius (1.70)
    wireframeRadius: 0.18,
    electronegativity: 2.55,
    cloudColor: '#06b6d4',
  }),
  N: Object.freeze({
    symbol: 'N',
    name: '氮',
    englishName: 'Nitrogen',
    atomicNumber: 7,
    atomicMass: 14.007,
    color: '#2563eb',
    covalentRadius: 0.71,
    vdwRadius: 1.55,
    ballStickRadius: 0.40,
    spaceFillingRadius: 1.116, // 0.72 * vdwRadius (1.55)
    wireframeRadius: 0.17,
    electronegativity: 3.04,
    cloudColor: '#f59e0b',
  }),
  O: Object.freeze({
    symbol: 'O',
    name: '氧',
    englishName: 'Oxygen',
    atomicNumber: 8,
    atomicMass: 15.999,
    color: '#dc2626',
    covalentRadius: 0.66,
    vdwRadius: 1.52,
    ballStickRadius: 0.38,
    spaceFillingRadius: 1.0944, // 0.72 * vdwRadius (1.52)
    wireframeRadius: 0.17,
    electronegativity: 3.44,
    cloudColor: '#f43f5e',
  }),
});

export const DISPLAY_MODES = Object.freeze(['ball_stick', 'space_filling', 'wireframe']);

export function getElementSpec(symbol) {
  return CPK_ELEMENTS[symbol] || CPK_ELEMENTS.C;
}

export function getAtomRadiusForMode(symbol, mode) {
  const spec = getElementSpec(symbol);
  if (mode === 'space_filling') return spec.spaceFillingRadius;
  if (mode === 'wireframe') return spec.wireframeRadius;
  return spec.ballStickRadius;
}

/**
 * Euclidean distance between two atoms or {x,y,z} points in Angstroms (Å).
 */
export function computeDistanceAngstrom(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.hypot(dx, dy, dz);
}

/**
 * Bond angle ∠A-B-C in degrees (0..180), with vertex at B.
 */
export function computeAngleDeg(a, b, c) {
  const ux = a.x - b.x;
  const uy = a.y - b.y;
  const uz = a.z - b.z;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const vz = c.z - b.z;
  const lu = Math.hypot(ux, uy, uz);
  const lv = Math.hypot(vx, vy, vz);
  if (lu < 1e-12 || lv < 1e-12) return 0;
  const cosTheta = Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (lu * lv)));
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

/**
 * Hill system chemical formula (C first, then H, then alphabetical).
 */
export function computeFormula(atoms) {
  const counts = {};
  for (const atom of atoms) {
    counts[atom.element] = (counts[atom.element] || 0) + 1;
  }
  const elements = Object.keys(counts).sort((a, b) => {
    if (a === 'C') return -1;
    if (b === 'C') return 1;
    if (a === 'H') return -1;
    if (b === 'H') return 1;
    return a.localeCompare(b);
  });
  return elements.map((el) => `${el}${counts[el] > 1 ? counts[el] : ''}`).join('');
}

/**
 * Geometric centroid {x, y, z} of an atom list.
 */
export function computeCentroid(atoms) {
  if (!atoms.length) return { x: 0, y: 0, z: 0 };
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const atom of atoms) {
    sx += atom.x;
    sy += atom.y;
    sz += atom.z;
  }
  const n = atoms.length;
  return { x: sx / n, y: sy / n, z: sz / n };
}

/**
 * Compute bounding radius from centroid for framing cameras.
 */
export function computeBoundingRadius(atoms) {
  const center = computeCentroid(atoms);
  let maxR = 1.0;
  for (const atom of atoms) {
    const r = computeDistanceAngstrom(atom, center);
    if (r > maxR) maxR = r;
  }
  return maxR;
}

/**
 * Compute average atom radius for a given molecule and display mode.
 */
export function computeAverageRadius(atoms, mode) {
  if (!atoms.length) return 0;
  let total = 0;
  for (const atom of atoms) {
    total += getAtomRadiusForMode(atom.element, mode);
  }
  return total / atoms.length;
}

/**
 * Compute orthonormal offset direction perpendicular to bond axis and local molecular plane normal.
 * Ensures parallel double bonds and aromatic inner resonance bonds lie cleanly in the molecular plane.
 */
export function computeBondPlaneOffsetDirection(atoms, bonds, bondIndex) {
  const bond = bonds[bondIndex];
  const a = atoms[bond.from];
  const b = atoms[bond.to];
  const bx = b.x - a.x;
  const by = b.y - a.y;
  const bz = b.z - a.z;
  const bl = Math.hypot(bx, by, bz) || 1;
  const dx = bx / bl;
  const dy = by / bl;
  const dz = bz / bl;

  // Gather neighbor directions around endpoints to find the local molecular plane
  const neighborDirs = [];
  for (let i = 0; i < bonds.length; i++) {
    if (i === bondIndex || bonds[i].type === 'hbond') continue;
    const nb = bonds[i];
    let other = null;
    let pivot = null;
    if (nb.from === bond.from) {
      pivot = a;
      other = atoms[nb.to];
    } else if (nb.to === bond.from) {
      pivot = a;
      other = atoms[nb.from];
    } else if (nb.from === bond.to) {
      pivot = b;
      other = atoms[nb.to];
    } else if (nb.to === bond.to) {
      pivot = b;
      other = atoms[nb.from];
    }
    if (other && pivot) {
      const vx = other.x - pivot.x;
      const vy = other.y - pivot.y;
      const vz = other.z - pivot.z;
      const vl = Math.hypot(vx, vy, vz);
      if (vl > 1e-6) neighborDirs.push([vx / vl, vy / vl, vz / vl]);
    }
  }

  // Find a plane normal from cross(bondDir, neighborDir)
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (const [vx, vy, vz] of neighborDirs) {
    const cx = dy * vz - dz * vy;
    const cy = dz * vx - dx * vz;
    const cz = dx * vy - dy * vx;
    const cl = Math.hypot(cx, cy, cz);
    if (cl > 0.15) {
      nx = cx / cl;
      ny = cy / cl;
      nz = cz / cl;
      break;
    }
  }

  if (Math.hypot(nx, ny, nz) < 0.1) {
    // Fallback normal
    const rx = Math.abs(dz) < 0.9 ? 0 : 1;
    const ry = 0;
    const rz = Math.abs(dz) < 0.9 ? 1 : 0;
    nx = dy * rz - dz * ry;
    ny = dz * rx - dx * rz;
    nz = dx * ry - dy * rx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
  }

  // In-plane perpendicular direction = cross(normal, bondDir)
  let px = ny * dz - nz * dy;
  let py = nz * dx - nx * dz;
  let pz = nx * dy - ny * dx;
  const pl = Math.hypot(px, py, pz) || 1;
  px /= pl;
  py /= pl;
  pz /= pl;

  // For aromatic rings, orient offset inward toward molecular/ring centroid
  if (bond.type === 'aromatic') {
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    const midZ = (a.z + b.z) * 0.5;
    // Compute ring centroid from aromatic atoms
    const ringAtomIds = new Set();
    for (const rb of bonds) {
      if (rb.type === 'aromatic') {
        ringAtomIds.add(rb.from);
        ringAtomIds.add(rb.to);
      }
    }
    let rx = 0;
    let ry = 0;
    let rz = 0;
    for (const id of ringAtomIds) {
      rx += atoms[id].x;
      ry += atoms[id].y;
      rz += atoms[id].z;
    }
    const rn = ringAtomIds.size || 1;
    const toCenterX = rx / rn - midX;
    const toCenterY = ry / rn - midY;
    const toCenterZ = rz / rn - midZ;
    if (px * toCenterX + py * toCenterY + pz * toCenterZ < 0) {
      px = -px;
      py = -py;
      pz = -pz;
    }
  }

  return { x: px, y: py, z: pz };
}

/**
 * Deterministic harmonic normal-mode thermal vibration displacement (Å).
 * Lighter atoms (H) oscillate slightly more than heavier atoms; returns {x,y,z} offset.
 */
export function computeThermalDisplacement(atom, atomIndex, timeSec) {
  const spec = getElementSpec(atom.element);
  const massFactor = Math.sqrt(12.011 / spec.atomicMass);
  const baseAmp = 0.048 * Math.min(1.65, massFactor);
  const radialLen = Math.hypot(atom.x, atom.y, atom.z) || 1;
  const rx = atom.x / radialLen;
  const ry = atom.y / radialLen;
  const rz = atom.z / radialLen;

  // Breathing symmetric stretch + gentle out-of-plane bending mode
  const breath = Math.sin(timeSec * 3.8 + atomIndex * 0.45) * baseAmp;
  const bend = Math.cos(timeSec * 2.5 + atomIndex * 0.9) * baseAmp * 0.65;
  return {
    x: rx * breath,
    y: ry * breath,
    z: rz * breath + bend,
  };
}

/**
 * Validate complete molecule dataset structure & chemical sanity.
 */
export function validateMoleculeDataset(dataset) {
  const errors = [];
  if (!dataset || !Array.isArray(dataset.molecules) || dataset.molecules.length < 4) {
    return { valid: false, errors: ['Dataset must contain at least 4 molecules.'] };
  }

  for (const mol of dataset.molecules) {
    const computed = computeFormula(mol.atoms);
    if (computed !== mol.formula) {
      errors.push(`${mol.id}: formula mismatch (${computed} !== ${mol.formula})`);
    }
    const centroid = computeCentroid(mol.atoms);
    const shift = Math.hypot(centroid.x, centroid.y, centroid.z);
    if (shift > 0.05) {
      errors.push(`${mol.id}: centroid off-origin by ${shift.toFixed(4)} Å`);
    }
    for (const b of mol.bonds) {
      const a = mol.atoms[b.from];
      const c = mol.atoms[b.to];
      if (!a || !c) {
        errors.push(`${mol.id}: bond endpoint out of range`);
        continue;
      }
      const d = computeDistanceAngstrom(a, c);
      if (b.type === 'hbond') {
        if (d < 2.7 || d > 3.1) {
          errors.push(`${mol.id}: hbond ${b.label || ''} length ${d.toFixed(3)} Å outside [2.7, 3.1]`);
        }
      } else if (d < 0.85 || d > 1.75) {
        errors.push(`${mol.id}: covalent bond ${a.label}-${c.label} length ${d.toFixed(3)} Å suspicious`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

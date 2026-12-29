import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CPK_ELEMENTS,
  computeAngleDeg,
  computeAverageRadius,
  computeBondPlaneOffsetDirection,
  computeDistanceAngstrom,
  computeThermalDisplacement,
  getAtomRadiusForMode,
  validateMoleculeDataset,
} from '../03_reference_solution/src/core/chem_math.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const inputJsonPath = path.join(rootDir, '02_inputs', 'molecules.json');
const appJsonPath = path.join(rootDir, '03_reference_solution', 'src', 'data', 'molecules.json');
const evidencePath = path.join(__dirname, 'evidence', 'chem_math_report.json');

const checks = [];
function record(id, name, passed, detail) {
  checks.push({ id, name, passed: Boolean(passed), detail });
}

const rawInput = fs.readFileSync(inputJsonPath);
const rawApp = fs.readFileSync(appJsonPath);
const byteIdentical = Buffer.compare(rawInput, rawApp) === 0;
record(
  'MATH-01',
  'Input & reference molecules.json byte-for-byte identical',
  byteIdentical,
  { inputBytes: rawInput.length, appBytes: rawApp.length }
);

const dataset = JSON.parse(rawInput.toString('utf8'));
const validation = validateMoleculeDataset(dataset);
record(
  'MATH-02',
  '4-molecule dataset topology, formulas, centroids & bond bounds valid',
  validation.valid && dataset.molecules.length === 4,
  { moleculeIds: dataset.molecules.map((m) => m.id), errors: validation.errors }
);

// QUANT-01: Benzene exact geometry
const benzene = dataset.molecules.find((m) => m.id === 'benzene');
const benzCCLengths = [];
const benzAngles = [];
for (let i = 0; i < 6; i++) {
  const a = benzene.atoms[i];
  const b = benzene.atoms[(i + 1) % 6];
  const c = benzene.atoms[(i + 2) % 6];
  benzCCLengths.push(Number(computeDistanceAngstrom(a, b).toFixed(5)));
  benzAngles.push(Number(computeAngleDeg(a, b, c).toFixed(4)));
}
const maxBenzDistErr = Math.max(...benzCCLengths.map((d) => Math.abs(d - 1.397)));
const maxBenzAngErr = Math.max(...benzAngles.map((a) => Math.abs(a - 120.0)));
record(
  'QUANT-01',
  'Benzene C-C bond error < 0.01 Å and all 6 interior angles 120.0° ± 0.1°',
  maxBenzDistErr < 0.01 && maxBenzAngErr <= 0.1,
  { benzCCLengths, benzAngles, maxBenzDistErr, maxBenzAngErr }
);

// QUANT-02: A-T Base Pair H-bonds strictly in [2.7, 3.1] Å
const atPair = dataset.molecules.find((m) => m.id === 'at_base_pair');
const hbonds = atPair.bonds.filter((b) => b.type === 'hbond');
const hbondMeasurements = hbonds.map((b) => {
  const donor = atPair.atoms[b.from];
  const acceptor = atPair.atoms[b.to];
  const h = atPair.atoms[b.hydrogen];
  return {
    label: b.label,
    donorAcceptorAngstrom: Number(computeDistanceAngstrom(donor, acceptor).toFixed(4)),
    hydrogenAcceptorAngstrom: Number(computeDistanceAngstrom(h, acceptor).toFixed(4)),
    dhaAngleDeg: Number(computeAngleDeg(donor, h, acceptor).toFixed(2)),
  };
});
const hbondsValid =
  hbonds.length === 2 &&
  hbondMeasurements.every(
    (m) => m.donorAcceptorAngstrom >= 2.7 && m.donorAcceptorAngstrom <= 3.1 && m.dhaAngleDeg > 165
  );
record(
  'QUANT-02',
  'A-T Base Pair has 2 Watson-Crick H-bonds strictly in [2.7, 3.1] Å',
  hbondsValid,
  { count: hbonds.length, hbondMeasurements }
);

// QUANT-03: CPK Space-Filling radii strictly enlarged & obey van der Waals ordering
const vdwOrderOk =
  getAtomRadiusForMode('C', 'space_filling') > getAtomRadiusForMode('N', 'space_filling') &&
  getAtomRadiusForMode('N', 'space_filling') > getAtomRadiusForMode('O', 'space_filling') &&
  getAtomRadiusForMode('O', 'space_filling') > getAtomRadiusForMode('H', 'space_filling');

const radiusRatios = {};
let allRatiosValid = true;
for (const mol of dataset.molecules) {
  const rBS = computeAverageRadius(mol.atoms, 'ball_stick');
  const rSF = computeAverageRadius(mol.atoms, 'space_filling');
  const rWF = computeAverageRadius(mol.atoms, 'wireframe');
  const ratio = rSF / rBS;
  radiusRatios[mol.id] = {
    ballStick: Number(rBS.toFixed(4)),
    spaceFilling: Number(rSF.toFixed(4)),
    wireframe: Number(rWF.toFixed(4)),
    sfToBsRatio: Number(ratio.toFixed(3)),
  };
  if (!(ratio > 2.2 && rWF < rBS)) allRatiosValid = false;
}
record(
  'QUANT-03',
  'Space-Filling CPK radii > 2.2x Ball-and-Stick and preserve r(C)>r(N)>r(O)>r(H)',
  vdwOrderOk && allRatiosValid,
  { vdwOrderOk, radiusRatios, elements: Object.keys(CPK_ELEMENTS) }
);

// QUANT-05a: Multi-bond orthonormal plane offset perpendicularity
let maxDotErr = 0;
let checkedMultiBonds = 0;
for (const mol of dataset.molecules) {
  mol.bonds.forEach((b, idx) => {
    if (b.type === 'double' || b.type === 'aromatic') {
      const a = mol.atoms[b.from];
      const c = mol.atoms[b.to];
      const bx = c.x - a.x;
      const by = c.y - a.y;
      const bz = c.z - a.z;
      const bl = Math.hypot(bx, by, bz) || 1;
      const off = computeBondPlaneOffsetDirection(mol.atoms, mol.bonds, idx);
      const dot = Math.abs((bx / bl) * off.x + (by / bl) * off.y + (bz / bl) * off.z);
      const offNorm = Math.hypot(off.x, off.y, off.z);
      maxDotErr = Math.max(maxDotErr, dot, Math.abs(offNorm - 1));
      checkedMultiBonds += 1;
    }
  });
}
record(
  'QUANT-05A',
  'Double & aromatic bond orthonormal offset vectors are unit & perpendicular (< 1e-6)',
  checkedMultiBonds >= 18 && maxDotErr < 1e-6,
  { checkedMultiBonds, maxDotErr }
);

// MATH-06: Normal-mode thermal vibration produces bounded non-zero harmonic motion
const caf = dataset.molecules.find((m) => m.id === 'caffeine');
const dispH = computeThermalDisplacement(caf.atoms[15], 15, 0.75);
const dispC = computeThermalDisplacement(caf.atoms[1], 1, 0.75);
const magH = Math.hypot(dispH.x, dispH.y, dispH.z);
const magC = Math.hypot(dispC.x, dispC.y, dispC.z);
record(
  'MATH-06',
  'Thermal normal-mode displacement is finite, non-zero & physically bounded (< 0.15 Å)',
  magH > 0.005 && magH < 0.15 && magC > 0.001 && magC < 0.15,
  { magH: Number(magH.toFixed(5)), magC: Number(magC.toFixed(5)) }
);

// MATH-07: Aspirin non-planar 3D conformation check (ester dihedral depth)
const aspirin = dataset.molecules.find((m) => m.id === 'aspirin');
const zSpanAspirin =
  Math.max(...aspirin.atoms.map((a) => a.z)) - Math.min(...aspirin.atoms.map((a) => a.z));
record(
  'MATH-07',
  'Aspirin exhibits authentic 3D non-planar ester conformation (Z-span > 2.0 Å)',
  zSpanAspirin > 2.0,
  { zSpanAspirin: Number(zSpanAspirin.toFixed(4)) }
);

const passed = checks.filter((c) => c.passed).length;
const failed = checks.length - passed;
const report = {
  benchmark: 'molorbit-3d-13032',
  generatedAt: new Date().toISOString(),
  total: checks.length,
  passed,
  failed,
  checks,
};

fs.mkdirSync(path.dirname(evidencePath), { recursive: true });
fs.writeFileSync(evidencePath, JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log(`verify_rubric: ${passed}/${checks.length} PASSED (failed=${failed})`);
for (const c of checks) {
  console.log(`  [${c.passed ? 'PASS' : 'FAIL'}] ${c.id}: ${c.name}`);
}
if (failed > 0) process.exit(1);

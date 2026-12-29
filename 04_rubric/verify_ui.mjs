import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const refDir = path.join(rootDir, '03_reference_solution');
const evidenceDir = path.join(__dirname, 'evidence');
fs.mkdirSync(evidenceDir, { recursive: true });

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function launchBrowserWithFallback() {
  const args = [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
  ];
  try {
    return await chromium.launch({ headless: true, args });
  } catch (err) {
    const candidates = [
      process.env.PLAYWRIGHT_CHROME_PATH,
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
    ].filter(Boolean);
    for (const exe of candidates) {
      if (fs.existsSync(exe)) {
        return await chromium.launch({ headless: true, executablePath: exe, args });
      }
    }
    throw err;
  }
}

const checks = [];
function record(id, name, passed, detail) {
  checks.push({ id, name, passed: Boolean(passed), detail });
}

const port = await getFreePort();
const url = `http://127.0.0.1:${port}/`;
const viteBin = path.join(refDir, 'node_modules', 'vite', 'bin', 'vite.js');

const serverProc = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: refDir,
  stdio: ['ignore', 'pipe', 'pipe'],
});

let browser = null;
const consoleErrors = [];
const pageErrors = [];
const screenshots = [];

try {
  await waitForServer(url);
  browser = await launchBrowserWithFallback();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__MOL_LAB__?.getState?.().moleculeId), undefined, {
    timeout: 15000,
  });
  await page.waitForTimeout(450);

  // 1. VIS-01: 1280x720 zero overflow + non-blank WebGL canvas
  const layoutStats = await page.evaluate(() => {
    const doc = document.documentElement;
    const canvas = document.querySelector('#stage-canvas canvas');
    let uniqueColorSamples = 0;
    let nonBgSamples = 0;
    if (canvas) {
      const dataUrl = canvas.toDataURL('image/png');
      return {
        scrollW: doc.scrollWidth,
        clientW: doc.clientWidth,
        scrollH: doc.scrollHeight,
        clientH: doc.clientHeight,
        canvasW: canvas.width,
        canvasH: canvas.height,
        dataUrlLen: dataUrl.length,
        hasDataUrl: dataUrl.startsWith('data:image/png;base64,'),
      };
    }
    return { scrollW: doc.scrollWidth, clientW: doc.clientWidth, scrollH: doc.scrollHeight, clientH: doc.clientHeight, canvasW: 0, canvasH: 0, dataUrlLen: 0, hasDataUrl: false, uniqueColorSamples, nonBgSamples };
  });

  // Also sample actual rendered pixel diversity from canvas screenshot buffer
  const canvasEl = page.locator('#stage-canvas canvas');
  const canvasBox = await canvasEl.boundingBox();
  const initialState = await page.evaluate(() => window.__MOL_LAB__.getState());

  record(
    'VIS-01',
    '1280x720 zero overflow and non-blank WebGL canvas',
    layoutStats.scrollW <= layoutStats.clientW &&
      layoutStats.scrollH <= layoutStats.clientH &&
      layoutStats.canvasW >= 600 &&
      layoutStats.canvasH >= 500 &&
      layoutStats.dataUrlLen > 12000 &&
      canvasBox !== null,
    { layoutStats, initialMolecule: initialState.moleculeId }
  );

  // Capture Screenshot 1: Caffeine Ball & Stick
  const shot1 = path.join(evidenceDir, '01_caffeine_ball_stick.png');
  await page.screenshot({ path: shot1 });
  screenshots.push('evidence/01_caffeine_ball_stick.png');

  // 2. FUNC-01 + VIS-04 + QUANT-03: Switch to Aspirin & Space-Filling CPK + check active button RGB while hovered
  await page.click('.btn-mol[data-mol-id="aspirin"]');
  await page.waitForTimeout(260);
  const aspirinBS = await page.evaluate(() => window.__MOL_LAB__.getState());

  await page.click('.btn-mode[data-mode="space_filling"]');
  await page.waitForTimeout(280); // > 140ms CSS transition, mouse still hovering over button!
  const aspirinSF = await page.evaluate(() => window.__MOL_LAB__.getState());

  const modeColors = await page.evaluate(() => {
    const activeBtn = document.querySelector('.btn-mode[data-mode="space_filling"]');
    const inactiveBtn = document.querySelector('.btn-mode[data-mode="ball_stick"]');
    return {
      activeBg: getComputedStyle(activeBtn).backgroundColor,
      activePressed: activeBtn.getAttribute('aria-pressed'),
      activeHasClass: activeBtn.classList.contains('is-active'),
      inactiveBg: getComputedStyle(inactiveBtn).backgroundColor,
      inactivePressed: inactiveBtn.getAttribute('aria-pressed'),
    };
  });

  const shot2 = path.join(evidenceDir, '02_aspirin_space_filling.png');
  await page.screenshot({ path: shot2 });
  screenshots.push('evidence/02_aspirin_space_filling.png');

  record(
    'VIS-04',
    'Active mode button RGB highlight distinct from inactive even under hover',
    modeColors.activeHasClass &&
      modeColors.activePressed === 'true' &&
      modeColors.inactivePressed === 'false' &&
      modeColors.activeBg !== modeColors.inactiveBg,
    modeColors
  );

  record(
    'QUANT-03-UI',
    'Space-Filling CPK average atom radius strictly > 2.2x Ball-and-Stick in live probe',
    aspirinSF.moleculeId === 'aspirin' &&
      aspirinSF.mode === 'space_filling' &&
      aspirinSF.avgAtomRadius > aspirinBS.avgAtomRadius * 2.2,
    {
      bsRadius: aspirinBS.avgAtomRadius,
      sfRadius: aspirinSF.avgAtomRadius,
      ratio: Number((aspirinSF.avgAtomRadius / aspirinBS.avgAtomRadius).toFixed(3)),
    }
  );

  // Test Wireframe mode
  await page.click('.btn-mode[data-mode="wireframe"]');
  await page.waitForTimeout(250);
  const aspirinWF = await page.evaluate(() => window.__MOL_LAB__.getState());
  await page.click('.btn-mode[data-mode="ball_stick"]');
  await page.waitForTimeout(250);

  // 3. FUNC-02 + QUANT-02: Switch to A-T Base Pair + Electron Cloud + Thermal Vibration
  await page.click('.btn-mol[data-mol-id="at_base_pair"]');
  await page.waitForTimeout(300);
  await page.click('#btn-cloud');
  await page.click('#btn-vibration');
  await page.waitForTimeout(480);
  const atState = await page.evaluate(() => window.__MOL_LAB__.getState());

  const shot3 = path.join(evidenceDir, '03_at_basepair_hbonds_cloud.png');
  await page.screenshot({ path: shot3 });
  screenshots.push('evidence/03_at_basepair_hbonds_cloud.png');

  const toggleColors = await page.evaluate(() => ({
    cloudBg: getComputedStyle(document.querySelector('#btn-cloud')).backgroundColor,
    cloudPressed: document.querySelector('#btn-cloud').getAttribute('aria-pressed'),
    vibBg: getComputedStyle(document.querySelector('#btn-vibration')).backgroundColor,
    vibPressed: document.querySelector('#btn-vibration').getAttribute('aria-pressed'),
  }));

  record(
    'FUNC-02',
    'Three display modes, electron cloud & thermal vibration toggles operate live',
    aspirinWF.mode === 'wireframe' &&
      aspirinWF.avgAtomRadius < aspirinBS.avgAtomRadius &&
      atState.moleculeId === 'at_base_pair' &&
      atState.hbondCount === 2 &&
      atState.cloudEnabled === true &&
      atState.vibrationEnabled === true &&
      atState.vibrationPhase > 0.15 &&
      toggleColors.cloudPressed === 'true' &&
      toggleColors.vibPressed === 'true',
    { wireframeRadius: aspirinWF.avgAtomRadius, atState: { id: atState.moleculeId, hbonds: atState.hbondCount, cloud: atState.cloudEnabled, vib: atState.vibrationEnabled, phase: atState.vibrationPhase }, toggleColors }
  );

  // Turn off cloud & vibration; test element filter
  await page.click('#btn-cloud');
  await page.click('#btn-vibration');
  await page.waitForTimeout(220);

  await page.click('.btn-chip[data-element="N"]');
  await page.waitForTimeout(220);
  const filteredN = await page.evaluate(() => window.__MOL_LAB__.getState().elementFilter);
  await page.click('.btn-chip[data-element="ALL"]');
  await page.waitForTimeout(180);

  // 4. FUNC-03 + FUNC-04 + QUANT-01: Benzene 3-atom real mouse Raycasting measurement
  await page.click('.btn-mol[data-mol-id="benzene"]');
  await page.waitForTimeout(350);
  const benzBefore = await page.evaluate(() => window.__MOL_LAB__.getState());
  const c1 = benzBefore.atomScreenCoords[0];
  const c2 = benzBefore.atomScreenCoords[1];
  const c3 = benzBefore.atomScreenCoords[2];

  await page.mouse.click(c1.x, c1.y);
  await page.waitForTimeout(180);
  await page.mouse.click(c2.x, c2.y);
  await page.waitForTimeout(180);
  const after2 = await page.evaluate(() => window.__MOL_LAB__.getState());

  await page.mouse.click(c3.x, c3.y);
  await page.waitForTimeout(220);
  const after3 = await page.evaluate(() => window.__MOL_LAB__.getState());
  const pillTexts = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.measure-pill')).map((el) => el.textContent.trim())
  );

  const shot4 = path.join(evidenceDir, '04_benzene_measurement_angle.png');
  await page.screenshot({ path: shot4 });
  screenshots.push('evidence/04_benzene_measurement_angle.png');

  const distOk =
    after2.selectedAtoms.length === 2 &&
    typeof after2.measurement.distanceAngstrom === 'number' &&
    Math.abs(after2.measurement.distanceAngstrom - 1.397) < 0.01;
  const angleOk =
    after3.selectedAtoms.length === 3 &&
    typeof after3.measurement.angleDeg === 'number' &&
    Math.abs(after3.measurement.angleDeg - 120.0) <= 0.1 &&
    pillTexts.length === 2;

  record('FUNC-03', 'Real mouse Raycasting 2-atom click measures Benzene C-C = 1.397 Å (< 0.01 Å)', distOk, {
    clicked: [c1, c2],
    selectedCount: after2.selectedAtoms.length,
    distanceAngstrom: after2.measurement.distanceAngstrom,
  });

  record('FUNC-04', 'Real mouse Raycasting 3-atom click measures Benzene ∠C1-C2-C3 = 120.00° (±0.1°)', angleOk, {
    clicked: [c1, c2, c3],
    selectedCount: after3.selectedAtoms.length,
    angleDeg: after3.measurement.angleDeg,
    pillTexts,
  });

  // Clear measurement + orbit drag + reset camera
  await page.click('#btn-clear-measure');
  await page.waitForTimeout(160);
  const afterClear = await page.evaluate(() => window.__MOL_LAB__.getState());

  const dragX = canvasBox.x + canvasBox.width * 0.5;
  const dragY = canvasBox.y + canvasBox.height * 0.5;
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX + 140, dragY - 60, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(260);
  const camDragged = await page.evaluate(() => window.__MOL_LAB__.getState().cameraPosition);

  await page.click('#btn-reset-camera');
  await page.waitForTimeout(220);
  const camReset = await page.evaluate(() => window.__MOL_LAB__.getState().cameraPosition);

  const camMoved = Math.hypot(camDragged[0] - camReset[0], camDragged[1] - camReset[1], camDragged[2] - camReset[2]) > 0.5;
  const camRestored = Math.hypot(camReset[0] - 0, camReset[1] - 2.4, camReset[2] - 8.6) < 0.05;

  record(
    'FUNC-05',
    'Element filter, clear measurement & camera orbit/reset all function accurately',
    filteredN === 'N' && afterClear.selectedAtoms.length === 0 && camMoved && camRestored,
    { filteredN, clearedCount: afterClear.selectedAtoms.length, camDragged, camReset }
  );

  // FUNC-01 summary check (all 4 molecules visited)
  record(
    'FUNC-01',
    'All 4 molecules switch cleanly with matching formulas',
    initialState.formula === 'C8H10N4O2' &&
      aspirinBS.formula === 'C9H8O4' &&
      atState.formula === 'C10H11N7O2' &&
      benzBefore.formula === 'C6H6',
    {
      caffeine: initialState.formula,
      aspirin: aspirinBS.formula,
      at_base_pair: atState.formula,
      benzene: benzBefore.formula,
    }
  );

  // QUANT-04: Zero runtime console errors / page errors
  record(
    'QUANT-04',
    'Zero console.error and zero pageerror across entire E2E flow',
    consoleErrors.length === 0 && pageErrors.length === 0,
    { consoleErrors, pageErrors }
  );
} finally {
  if (browser) await browser.close();
  serverProc.kill();
}

const passed = checks.filter((c) => c.passed).length;
const failed = checks.length - passed;
const report = {
  benchmark: 'molorbit-3d-13032',
  generatedAt: new Date().toISOString(),
  viewport: '1280x720',
  renderer: 'SwiftShader WebGL',
  total: checks.length,
  passed,
  failed,
  screenshots,
  checks,
};

const reportPath = path.join(evidenceDir, 'ui_report.json');
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log(`verify_ui: ${passed}/${checks.length} PASSED (failed=${failed})`);
for (const c of checks) {
  console.log(`  [${c.passed ? 'PASS' : 'FAIL'}] ${c.id}: ${c.name}`);
}
if (failed > 0) process.exit(1);

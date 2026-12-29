import { CPK_ELEMENTS } from '../core/chem_math.js';

const MODE_OPTIONS = [
  { id: 'ball_stick', label: '球棍模型', sub: 'Ball & Stick' },
  { id: 'space_filling', label: '空间填充', sub: 'CPK vdW' },
  { id: 'wireframe', label: '骨架线框', sub: 'Wireframe' },
];

export function createLabUI(rootEl, dataset, callbacks) {
  rootEl.innerHTML = `
    <div class="lab-shell">
      <header class="lab-header">
        <div class="brand">
          <div class="brand-orb" aria-hidden="true"></div>
          <div class="brand-text">
            <h1>MolOrbit 3D</h1>
            <p>多构象有机与生物分子三维空间解析实验室</p>
          </div>
        </div>
        <div class="header-badges">
          <span class="badge badge--cyan">Three.js WebGL PBR</span>
          <span class="badge badge--emerald">Å / ° 实时几何测量</span>
        </div>
      </header>

      <main class="lab-workspace">
        <aside class="panel panel--left">
          <section class="panel-section">
            <h2 class="section-title">分子样本库 · 4 构象</h2>
            <div class="mol-list" id="mol-list" role="group" aria-label="分子切换"></div>
          </section>

          <section class="panel-section">
            <h2 class="section-title">渲染模态 · 3 模式</h2>
            <div class="mode-grid" id="mode-grid" role="group" aria-label="渲染模态"></div>
          </section>

          <section class="panel-section">
            <h2 class="section-title">电子场与热动力学</h2>
            <div class="toggle-grid">
              <button type="button" class="btn btn-toggle" id="btn-cloud" data-action="cloud" aria-pressed="false">
                <span class="dot dot--cyan"></span>
                <span>电子云包络</span>
              </button>
              <button type="button" class="btn btn-toggle" id="btn-vibration" data-action="vibration" aria-pressed="false">
                <span class="dot dot--amber"></span>
                <span>简正热振动</span>
              </button>
            </div>
          </section>

          <section class="panel-section">
            <h2 class="section-title">CPK 元素高亮过滤</h2>
            <div class="element-chips" id="element-chips" role="group" aria-label="元素过滤"></div>
          </section>

          <div class="panel-footer">
            <button type="button" class="btn btn-secondary btn-full" id="btn-reset-camera">
              复位标准观察机位
            </button>
          </div>
        </aside>

        <section class="stage-wrap">
          <div class="stage-canvas" id="stage-canvas" aria-label="3D 分子交互视图"></div>
          <div class="stage-overlay" id="stage-overlay"></div>
          <div class="stage-topbar" id="stage-topbar">
            <span class="stage-mol-title" id="stage-mol-title"></span>
            <span class="stage-mol-formula" id="stage-mol-formula"></span>
          </div>
          <div class="stage-legend">
            <span><i class="swatch swatch--single"></i>单键</span>
            <span><i class="swatch swatch--double"></i>平行双键</span>
            <span><i class="swatch swatch--aromatic"></i>芳香共轭</span>
            <span><i class="swatch swatch--hbond"></i>氢键虚线</span>
            <span class="legend-tip">左键拖转 · 滚轮缩放 · 点击原子测 Å / °</span>
          </div>
        </section>

        <aside class="panel panel--right">
          <section class="panel-section">
            <h2 class="section-title">分子化学参数</h2>
            <div class="stat-grid">
              <div class="stat-card">
                <span class="stat-label">化学式</span>
                <strong class="stat-value mono" id="stat-formula">--</strong>
              </div>
              <div class="stat-card">
                <span class="stat-label">摩尔质量</span>
                <strong class="stat-value mono" id="stat-mass">--</strong>
              </div>
              <div class="stat-card">
                <span class="stat-label">原子 / 化学键</span>
                <strong class="stat-value mono" id="stat-counts">--</strong>
              </div>
              <div class="stat-card">
                <span class="stat-label">分类</span>
                <strong class="stat-value" id="stat-category">--</strong>
              </div>
            </div>
            <p class="mol-summary" id="mol-summary"></p>
          </section>

          <section class="panel-section measure-section">
            <div class="section-head-row">
              <h2 class="section-title">空间几何测量仪</h2>
              <button type="button" class="btn btn-mini" id="btn-clear-measure">清除测量</button>
            </div>
            <p class="measure-hint">依次点击 3D 画布中的 2 个或 3 个原子，实时计算键长（Å）与键角（°）。</p>

            <div class="measure-readouts">
              <div class="readout-box">
                <span class="readout-label">欧氏键长 d(A, B)</span>
                <strong class="readout-val readout-val--dist mono" id="val-distance">-- Å</strong>
              </div>
              <div class="readout-box">
                <span class="readout-label">三维键角 ∠A-B-C</span>
                <strong class="readout-val readout-val--angle mono" id="val-angle">-- °</strong>
              </div>
            </div>

            <div class="selected-list" id="selected-list">
              <div class="selected-empty">尚未点选原子（点击任意原子球开始测量）</div>
            </div>
          </section>

          <section class="panel-section">
            <h2 class="section-title">当前键型分布</h2>
            <div class="bond-stats mono" id="bond-stats"></div>
          </section>
        </aside>
      </main>
    </div>
  `;

  const molListEl = rootEl.querySelector('#mol-list');
  const modeGridEl = rootEl.querySelector('#mode-grid');
  const elementChipsEl = rootEl.querySelector('#element-chips');
  const btnCloud = rootEl.querySelector('#btn-cloud');
  const btnVibration = rootEl.querySelector('#btn-vibration');
  const btnResetCamera = rootEl.querySelector('#btn-reset-camera');
  const btnClearMeasure = rootEl.querySelector('#btn-clear-measure');

  // Build molecule cards
  dataset.molecules.forEach((mol) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-mol';
    btn.dataset.molId = mol.id;
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = `
      <span class="btn-mol-name">${mol.name} <em>${mol.englishName}</em></span>
      <span class="btn-mol-meta mono">${mol.formula} · ${mol.atoms.length}A / ${mol.bonds.length}B</span>
    `;
    btn.addEventListener('click', () => callbacks.onSelectMolecule(mol.id));
    molListEl.appendChild(btn);
  });

  // Build display mode buttons
  MODE_OPTIONS.forEach((m) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-mode';
    btn.dataset.mode = m.id;
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = `<span>${m.label}</span><small>${m.sub}</small>`;
    btn.addEventListener('click', () => callbacks.onSelectMode(m.id));
    modeGridEl.appendChild(btn);
  });

  btnCloud.addEventListener('click', () => callbacks.onToggleCloud());
  btnVibration.addEventListener('click', () => callbacks.onToggleVibration());
  btnResetCamera.addEventListener('click', () => callbacks.onResetCamera());
  btnClearMeasure.addEventListener('click', () => callbacks.onClearMeasure());

  function renderElementChips(molecule, activeElement) {
    const counts = {};
    for (const a of molecule.atoms) counts[a.element] = (counts[a.element] || 0) + 1;
    const order = ['C', 'H', 'N', 'O'].filter((el) => counts[el]);

    elementChipsEl.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `btn btn-chip ${activeElement === 'ALL' ? 'is-active' : ''}`;
    allBtn.dataset.element = 'ALL';
    allBtn.setAttribute('aria-pressed', String(activeElement === 'ALL'));
    allBtn.textContent = `全部 (${molecule.atoms.length})`;
    allBtn.addEventListener('click', () => callbacks.onSelectElement('ALL'));
    elementChipsEl.appendChild(allBtn);

    order.forEach((el) => {
      const spec = CPK_ELEMENTS[el];
      const active = activeElement === el;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `btn btn-chip ${active ? 'is-active' : ''}`;
      chip.dataset.element = el;
      chip.setAttribute('aria-pressed', String(active));
      chip.innerHTML = `<i class="cpk-dot" style="background:${spec.color}"></i>${el} ${spec.name} (${counts[el]})`;
      chip.addEventListener('click', () => callbacks.onSelectElement(el));
      elementChipsEl.appendChild(chip);
    });
  }

  function updateState(state) {
    const { molecule, mode, cloudEnabled, vibrationEnabled, elementFilter, selection } = state;

    molListEl.querySelectorAll('.btn-mol').forEach((btn) => {
      const active = btn.dataset.molId === molecule.id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    modeGridEl.querySelectorAll('.btn-mode').forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    btnCloud.classList.toggle('is-active', cloudEnabled);
    btnCloud.setAttribute('aria-pressed', String(cloudEnabled));

    btnVibration.classList.toggle('is-active', vibrationEnabled);
    btnVibration.setAttribute('aria-pressed', String(vibrationEnabled));

    renderElementChips(molecule, elementFilter);

    rootEl.querySelector('#stage-mol-title').textContent = `${molecule.name} (${molecule.englishName})`;
    rootEl.querySelector('#stage-mol-formula').textContent = molecule.formula;

    rootEl.querySelector('#stat-formula').textContent = molecule.formula;
    rootEl.querySelector('#stat-mass').textContent = `${molecule.molarMass.toFixed(2)} g/mol`;
    rootEl.querySelector('#stat-counts').textContent = `${molecule.atoms.length} / ${molecule.bonds.length}`;
    rootEl.querySelector('#stat-category').textContent = molecule.category;
    rootEl.querySelector('#mol-summary').textContent = molecule.summary;

    // Bond type distribution
    const bondCounts = { single: 0, double: 0, aromatic: 0, hbond: 0 };
    for (const b of molecule.bonds) {
      if (bondCounts[b.type] !== undefined) bondCounts[b.type] += 1;
    }
    rootEl.querySelector('#bond-stats').innerHTML = `
      <span>单键: <b>${bondCounts.single}</b></span>
      <span>双键: <b>${bondCounts.double}</b></span>
      <span>芳香: <b>${bondCounts.aromatic}</b></span>
      <span>氢键: <b>${bondCounts.hbond}</b></span>
    `;

    // Selection & measurement readouts
    const distEl = rootEl.querySelector('#val-distance');
    const angleEl = rootEl.querySelector('#val-angle');
    const listEl = rootEl.querySelector('#selected-list');

    distEl.textContent =
      selection.measurement.distanceAngstrom !== null
        ? `${selection.measurement.distanceAngstrom.toFixed(3)} Å`
        : '-- Å';
    angleEl.textContent =
      selection.measurement.angleDeg !== null
        ? `${selection.measurement.angleDeg.toFixed(2)}°`
        : '-- °';

    if (!selection.selectedAtoms.length) {
      listEl.innerHTML = `<div class="selected-empty">尚未点选原子（点击任意原子球开始测量）</div>`;
    } else {
      const roles = ['A', 'B (顶点)', 'C'];
      listEl.innerHTML = selection.selectedAtoms
        .map(
          (a, i) => `
          <div class="selected-row">
            <span class="selected-tag">${roles[i]}</span>
            <strong class="mono">${a.label} (${a.element})</strong>
            <span class="selected-coord mono">(${a.x.toFixed(2)}, ${a.y.toFixed(2)}, ${a.z.toFixed(2)})</span>
          </div>`
        )
        .join('');
    }
  }

  return {
    canvasHost: rootEl.querySelector('#stage-canvas'),
    overlayHost: rootEl.querySelector('#stage-overlay'),
    updateState,
  };
}

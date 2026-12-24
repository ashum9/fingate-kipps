/* =========================================================================
 * FinGate Enterprise × Kipps.AI — Fluid Apple-Design Client Engine
 * Critically-damped springs (WWDC 2018), 1:1 direct manipulation, rubber-banding,
 * 8-Algo Fleet Monitor, 6-Rule SEBI Sandbox, 3-of-5 Quorum Signing, Merkle WAL.
 * ========================================================================= */

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function createSpring(initial, { response = 0.34, damping = 1.0, onUpdate }) {
  let x = initial;
  let v = 0;
  let target = initial;
  let raf = null;
  let lastT = 0;
  const omega = (2 * Math.PI) / response;

  function step(t) {
    if (!lastT) lastT = t;
    const dt = Math.min((t - lastT) / 1000, 0.032);
    lastT = t;

    const disp = x - target;
    const accel = -omega * omega * disp - 2 * damping * omega * v;
    v += accel * dt;
    x += v * dt;
    onUpdate(x);

    if (Math.abs(x - target) < 0.05 && Math.abs(v) < 0.05) {
      x = target;
      v = 0;
      onUpdate(x);
      raf = null;
      lastT = 0;
      return;
    }
    raf = requestAnimationFrame(step);
  }

  return {
    to(next, { immediate = false, velocity = null } = {}) {
      target = next;
      if (velocity !== null) v = velocity;
      if (immediate || REDUCED_MOTION) {
        if (raf) cancelAnimationFrame(raf);
        raf = null;
        x = next;
        v = 0;
        onUpdate(x);
        return;
      }
      if (!raf) {
        lastT = 0;
        raf = requestAnimationFrame(step);
      }
    },
    setImmediate(val) {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      x = val;
      target = val;
      v = 0;
      onUpdate(x);
    },
  };
}

function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

let currentState = null;
let activeAlgo = 'ALG-NIFTY-01';
let activeStageFilter = 'ALL';
let liveExposurePct = 50;
let liveCapL = 25;
let lastAuditPack = null;

// Calibrated tick ruler
const ticksEl = document.getElementById('rulerTicks');
for (let i = 0; i <= 28; i++) {
  const d = document.createElement('div');
  d.className = 'tick' + (i % 7 === 0 ? ' major' : '');
  ticksEl.appendChild(d);
}

// Spring Segmented Control Thumb
const segThumb = document.getElementById('segThumb');
const segX = createSpring(3, { response: 0.32, damping: 1.0, onUpdate: (v) => { segThumb.style.transform = `translate3d(${v}px,0,0)`; } });
const segW = createSpring(104, { response: 0.32, damping: 1.0, onUpdate: (v) => { segThumb.style.width = `${v}px`; } });

function positionSegThumb(immediate = false) {
  const activeBtn = document.querySelector('#algoSegmented .seg-btn.active');
  if (!activeBtn) {
    segThumb.style.opacity = '0';
    return;
  }
  segThumb.style.opacity = '1';
  segX.to(activeBtn.offsetLeft, { immediate });
  segW.to(activeBtn.offsetWidth, { immediate });
}

// Spring Sidebar Selection Pill
const navSpringBg = document.getElementById('navSpringBg');
const navY = createSpring(0, { response: 0.3, damping: 1.0, onUpdate: (v) => { navSpringBg.style.transform = `translate3d(0,${v}px,0)`; } });

function positionNavPill(immediate = false) {
  const activeBtn = document.querySelector('#sidebarNav .nav-item.active');
  if (!activeBtn) return;
  navY.to(activeBtn.offsetTop, { immediate });
}

// Interactive 1:1 Pointer Drag Exposure Ruler with Apple Rubber-Banding
const rulerWrap = document.getElementById('rulerWrap');
const rulerPointer = document.getElementById('rulerPointer');
const rulerPill = document.getElementById('rulerPill');
let isDraggingRuler = false;

const rulerSpring = createSpring(50, {
  response: 0.38,
  damping: 0.88,
  onUpdate: (pct) => {
    const visualPct = Math.max(4, Math.min(96, pct));
    rulerPointer.style.left = `${visualPct}%`;
    const simL = ((Math.max(0, pct) / 100) * liveCapL).toFixed(2);
    rulerPill.textContent = `${Math.round(Math.max(0, pct))}% (₹${simL}L)`;
  },
});

function pctFromPointer(clientX) {
  const rect = rulerWrap.getBoundingClientRect();
  const raw = ((clientX - rect.left) / rect.width) * 100;
  if (raw < 0) return -rubberband(-raw, 30, 0.55);
  if (raw > 100) return 100 + rubberband(raw - 100, 30, 0.55);
  return raw;
}

rulerWrap.addEventListener('pointerdown', (e) => {
  isDraggingRuler = true;
  rulerWrap.setPointerCapture(e.pointerId);
  rulerSpring.setImmediate(pctFromPointer(e.clientX));
});
rulerWrap.addEventListener('pointermove', (e) => {
  if (isDraggingRuler) rulerSpring.setImmediate(pctFromPointer(e.clientX));
});
const releaseRuler = () => {
  if (!isDraggingRuler) return;
  isDraggingRuler = false;
  rulerSpring.to(liveExposurePct);
};
rulerWrap.addEventListener('pointerup', releaseRuler);
rulerWrap.addEventListener('pointercancel', releaseRuler);

// Interactive Chart Crosshair Scrubbing
const chartWrap = document.getElementById('exposureChartWrap');
const exposureSvg = document.getElementById('exposureSvg');
const splineLinePath = document.getElementById('splineLinePath');
const markerLine = document.getElementById('markerLine');
const markerBg = document.getElementById('markerBg');
const markerDot = document.getElementById('markerDot');
const splinePeakText = document.getElementById('splinePeakText');
let activePeakLabel = 'Peak ₹12.40L';
let activeYTop = 20;

function updateChartMarker(x, y, label) {
  const clampedX = Math.max(52, Math.min(620, x));
  const pillX = Math.max(52, Math.min(516, clampedX - 56));
  markerLine.setAttribute('x1', clampedX);
  markerLine.setAttribute('x2', clampedX);
  markerLine.setAttribute('y1', y);
  markerDot.setAttribute('cx', clampedX);
  markerDot.setAttribute('cy', y);
  markerBg.setAttribute('x', pillX);
  splinePeakText.setAttribute('x', pillX + 56);
  splinePeakText.textContent = label;
}

chartWrap.addEventListener('pointermove', (e) => {
  const rect = exposureSvg.getBoundingClientRect();
  const svgX = ((e.clientX - rect.left) / rect.width) * 640;
  if (svgX < 48 || svgX > 624) return;
  const totalLen = splineLinePath.getTotalLength();
  let lo = 0, hi = totalLen;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (splineLinePath.getPointAtLength(mid).x < svgX) lo = mid; else hi = mid;
  }
  const pt = splineLinePath.getPointAtLength((lo + hi) / 2);
  const valL = Math.max(0.5, activeYTop * (1 - (pt.y - 34) / (178 - 34))).toFixed(2);
  updateChartMarker(pt.x, pt.y, `₹${valL}L`);
});
chartWrap.addEventListener('pointerleave', () => updateChartMarker(522, 62, activePeakLabel));

// Navigation
window.switchView = function switchView(name) {
  const titles = {
    dashboard: 'Command Desk',
    contacts: 'Kipps Contacts CRM & Stages',
    sandbox: 'SEBI Policy Sandbox',
    escalations: 'Quorum Escalation Desk',
    whatsapp: 'WhatsApp Agent Simulator',
    followups: 'Automated Follow-Ups',
    voice: 'Voice Agent Fallback (Bonus)',
    campaigns: 'Kipps Campaigns',
    audit: 'Merkle WAL & Audit Ledger',
    integrations: 'API & Kipps Integration Spec',
  };
  document.getElementById('viewHeading').textContent = titles[name] || 'Command Desk';
  document.querySelectorAll('.view-panel').forEach((el) => el.classList.remove('active'));
  document.getElementById('view-' + name)?.classList.add('active');
  document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === name);
  });
  positionNavPill();
};

window.selectAlgo = function selectAlgo(algoId) {
  activeAlgo = algoId;
  document.querySelectorAll('#algoSegmented .seg-btn').forEach((t) => {
    t.classList.toggle('active', t.dataset.algo === algoId);
  });
  positionSegThumb();
  renderActiveAlgo();
  renderFleetTable();
  renderContactsCrm();
};

function renderActiveAlgo() {
  if (!currentState) return;
  const inc = currentState.incidents.find((i) => i.algo_id === activeAlgo) || currentState.incidents[0];
  if (!inc) return;

  const expL = (inc.gross_exposure_inr / 100000).toFixed(2);
  const capL = (inc.credit_limit_inr / 100000).toFixed(2);
  const pct = Math.min(100, Math.round((inc.gross_exposure_inr / inc.credit_limit_inr) * 100));
  const isHalted = inc.kill_switch_state === 'TRIPPED_HALTED';
  const ipMismatch = inc.static_ip_bound !== inc.request_ip;
  const needsHuman = ipMismatch || inc.gross_exposure_inr > inc.credit_limit_inr || isHalted;

  liveExposurePct = pct;
  liveCapL = Number(capL);

  document.getElementById('stripSummaryTitle').textContent =
    `${inc.algo_id} · ${inc.trader_name} (${inc.desk}) — ${needsHuman ? 'Human Risk Officer Quorum Required' : 'Auto-Resolvable in WhatsApp'}`;
  document.getElementById('stripSummarySub').textContent = inc.reject_reason;

  document.getElementById('kpiExposureVal').textContent = `₹${expL}L`;
  document.getElementById('kpiExposureSub').textContent = `Cap ₹${capL}L · ${inc.algo_id}`;
  document.getElementById('kpiExposureDelta').textContent = pct >= 100 ? 'Breached' : `${pct}% Utilized`;

  document.getElementById('kpiOpsVal').textContent = `${inc.ops_current} / ${inc.ops_limit}`;
  document.getElementById('kpiOpsSub').textContent =
    inc.ops_current > inc.ops_limit ? '11th order blocked (10-OPS)' : 'Within 10-OPS GCRA cap';

  document.getElementById('chartHeadline').textContent = `₹${inc.gross_exposure_inr.toLocaleString('en-IN')}.00`;
  document.getElementById('chartSymbol').textContent = `${inc.exchange} · ${inc.symbol}`;
  document.getElementById('chartStatusNote').textContent = isHalted ? 'Kill Switch Tripped · Halted' : 'Deterministic Shield Armed';
  document.getElementById('chartStatusNote').style.color = isHalted ? '#ff6961' : '#30d158';

  activePeakLabel = `Peak ₹${expL}L`;
  activeYTop = Math.ceil((Math.max(10, Number(expL)) * 1.25) / 5) * 5;
  document.getElementById('yAxis3').textContent = `₹${activeYTop}L`;
  document.getElementById('yAxis2').textContent = `₹${Math.round(activeYTop * 0.67)}L`;
  document.getElementById('yAxis1').textContent = `₹${Math.round(activeYTop * 0.33)}L`;
  document.getElementById('yAxis0').textContent = `₹${Math.max(1, Math.round(activeYTop * 0.08))}L`;
  updateChartMarker(522, 62, activePeakLabel);

  document.getElementById('infoAlgo').textContent = `${inc.algo_id} · ${inc.desk}`;
  document.getElementById('infoTrader').textContent = inc.trader_name;
  document.getElementById('infoBoundIp').textContent = inc.static_ip_bound;
  document.getElementById('infoReqIp').textContent = ipMismatch ? `${inc.request_ip} (Mismatch)` : inc.request_ip;
  document.getElementById('infoReqIp').style.color = ipMismatch ? '#ff6961' : '#30d158';
  document.getElementById('infoFreeze').textContent = `${inc.nse_freeze_qty.toLocaleString('en-IN')} qty`;

  const stateTag = document.getElementById('infoStateTag');
  stateTag.textContent = isHalted ? 'HALTED' : inc.mwpl_banned ? 'MWPL BAN' : 'ARMED';
  stateTag.className = 'tag-chip ' + (isHalted ? 'violated' : inc.mwpl_banned ? 'amber' : 'ok');

  const verdict = document.getElementById('infoVerdict');
  verdict.textContent = needsHuman ? 'HUMAN ESCALATION' : 'AUTO-RESOLVE';
  verdict.className = 'tag-chip ' + (needsHuman ? 'violated' : 'ok');
  document.getElementById('infoRejectNote').textContent = inc.reject_reason;

  if (!isDraggingRuler) rulerSpring.to(pct);
  document.getElementById('limitCap').textContent = `₹${capL}L`;
  document.getElementById('limitUsed').textContent = `₹${expL}L`;
}

function renderFleetTable() {
  if (!currentState) return;
  document.getElementById('fleetTableBody').innerHTML = currentState.incidents.map((inc) => {
    const isHalted = inc.kill_switch_state === 'TRIPPED_HALTED';
    const ipMismatch = inc.static_ip_bound !== inc.request_ip;
    const needsHuman = isHalted || ipMismatch || inc.gross_exposure_inr > inc.credit_limit_inr;
    return `
      <tr class="clickable ${inc.algo_id === activeAlgo ? 'selected-row' : ''}" onclick="selectAlgo('${inc.algo_id}')">
        <td class="mono" style="color:var(--ink);font-weight:600;">${inc.algo_id}</td>
        <td><div style="color:var(--ink);font-weight:500;">${inc.trader_name}</div><div style="font-size:0.7rem;color:var(--muted);">${inc.desk}</div></td>
        <td class="mono">${inc.symbol}</td>
        <td class="mono" style="color:${inc.ops_current > inc.ops_limit ? '#ffb340' : 'var(--body)'};">${inc.ops_current}/${inc.ops_limit}</td>
        <td class="mono">₹${(inc.gross_exposure_inr / 100000).toFixed(1)}L / ₹${(inc.credit_limit_inr / 100000).toFixed(0)}L</td>
        <td><span class="tag-chip ${ipMismatch ? 'violated' : 'ok'}">${ipMismatch ? 'ROGUE IP' : 'BOUND'}</span></td>
        <td><span class="tag-chip ${isHalted ? 'violated' : 'ok'}">${isHalted ? 'HALTED' : 'ARMED'}</span></td>
        <td><span class="tag-chip ${needsHuman ? 'violated' : inc.mwpl_banned ? 'amber' : 'ok'}">${needsHuman ? 'P0 QUORUM' : inc.mwpl_banned ? 'MWPL GUIDE' : 'AUTO-FIX'}</span></td>
      </tr>
    `;
  }).join('');
}

function renderCampaignCards() {
  if (!currentState?.campaign_templates) return;
  document.getElementById('campaignCardsGrid').innerHTML = currentState.campaign_templates.map((c) => `
    <div class="campaign-card">
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.45rem;">
          <span class="tag-chip indigo">${c.segment}</span>
          <span class="mono" style="color:var(--muted);">${c.schedule_ist}</span>
        </div>
        <div style="font-weight:600;font-size:0.88rem;color:var(--ink);margin-bottom:0.25rem;">${c.name}</div>
        <div style="font-size:0.72rem;color:var(--muted);margin-bottom:0.65rem;">${c.sebi_clause}</div>
        <div class="wa-preview-box">${c.whatsapp_preview}</div>
      </div>
      <button class="btn primary sm" onclick="triggerCampaign('${c.id}')">Dispatch Campaign</button>
    </div>
  `).join('');
}

const API_SPECS = [
  { method: 'POST', path: '/api/lookup-incident', role: 'Kipps Step 1 · Incident Telemetry Lookup', body: { algo_id: 'ALG-NIFTY-01' } },
  { method: 'POST', path: '/api/evaluate-policy', role: 'Kipps Step 2 · 6-Check SEBI Policy Firewall', body: { algo_id: 'ALG-BANKN-02', requested_action: 'DISARM_KILL_SWITCH' } },
  { method: 'POST', path: '/api/execute-action', role: 'Kipps Step 3 · Safe Auto-Fix, Stage Change & Audit Pack', body: { algo_id: 'ALG-NIFTY-01', action: 'CALCULATE_FREEZE_SPLIT' } },
  { method: 'POST', path: '/api/escalate-desk', role: 'Kipps Step 4 · Live Agent Inbox Handoff', body: { algo_id: 'ALG-BANKN-02', priority: 'P0_CRITICAL' } },
  { method: 'POST', path: '/api/approve-escalation', role: 'Ops Step 5 · 3-of-5 Shamir Risk Officer Sign-Off', body: { ticket_id: 'ESC-FG-20261224-001', mode: 'FULL_QUORUM' } },
  { method: 'POST', path: '/api/contacts-sync', role: 'Kipps CRM · Create/Update Contact (Tags + Custom Fields)', body: { algo_id: 'ALG-NIFTY-01', stage: 'AUTO_RESOLVED', tags: ['AUTO_RESOLVED_WHATSAPP'] } },
  { method: 'POST', path: '/api/followups', role: 'Kipps Follow-Ups · Event & Time-Based Triggers', body: { rule_id: 'FU-EVENT-AUDIT', algo_id: 'ALG-NIFTY-01' } },
  { method: 'POST', path: '/api/voice-fallback', role: 'Bonus Voice · Kipps Voicebot Callback (No Reply / #131037)', body: { algo_id: 'ALG-BANKN-02', reason: 'NO_WHATSAPP_REPLY_120S' } },
  { method: 'POST', path: '/api/trigger-campaign', role: 'Kipps Campaign · Pre-Open & MWPL Broadcast', body: { template_id: 'PRE_OPEN_LOGOUT' } },
  { method: 'POST', path: '/api/policy-simulate', role: 'Sandbox · Custom Order 6-Rule Evaluator', body: { symbol: 'NIFTY26DEC24500CE', qty: 2400, ops: 11 } },
  { method: 'GET', path: '/api/audit-verify', role: 'Compliance · SHA-256 WAL & Merkle Verifier' },
  { method: 'GET', path: '/api/health', role: 'Platform · Singularity Core & Chain Health' },
];

function renderApiSpecs() {
  const origin = window.location.origin;
  document.getElementById('apiSpecTableBody').innerHTML = API_SPECS.map((s, idx) => `
    <tr>
      <td><span class="tag-chip ${s.method === 'POST' ? 'indigo' : 'ok'}">${s.method}</span></td>
      <td class="mono" style="color:var(--ink);">${origin}${s.path}</td>
      <td>${s.role}</td>
      <td style="display:flex;gap:0.4rem;align-items:center;">
        <button class="btn sm" onclick="probeApi(${idx})">Test</button>
        <span id="probeRes-${idx}" class="mono" style="color:var(--muted);">—</span>
      </td>
    </tr>
  `).join('');
}

window.probeApi = async function probeApi(idx) {
  const spec = API_SPECS[idx];
  const outEl = document.getElementById(`probeRes-${idx}`);
  outEl.textContent = '…';
  const t0 = performance.now();
  try {
    const res = await fetch(spec.path, spec.method === 'POST'
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(spec.body || {}) }
      : undefined);
    const ms = Math.round(performance.now() - t0);
    outEl.textContent = `${res.status} OK · ${ms}ms`;
    outEl.style.color = res.ok ? '#30d158' : '#ff6961';
  } catch {
    outEl.textContent = 'ERR';
    outEl.style.color = '#ff6961';
  }
};

window.refreshState = async function refreshState() {
  try {
    const res = await fetch('/api/state');
    currentState = await res.json();
    document.getElementById('syncClock').textContent = new Date().toLocaleTimeString([], {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });

    // Desk summary & Merkle KPI
    const cr = (currentState.desk_summary.total_exposure_inr / 10000000).toFixed(2);
    document.getElementById('kpiDeskTotal').textContent = `₹${cr} Cr`;
    document.getElementById('kpiMerkleShort').textContent =
      `Root ${currentState.wal_integrity.merkle_root.slice(0, 12)}… · ${currentState.wal_integrity.records_verified} WAL`;
    document.getElementById('kpiWalStatus').textContent = currentState.wal_integrity.chain_valid ? 'Verified' : 'Tampered';
    document.getElementById('auditRootBanner').textContent =
      `Merkle Root: ${currentState.wal_integrity.merkle_root} (${currentState.wal_integrity.records_verified} chained records)`;

    renderActiveAlgo();
    renderFleetTable();
    renderCampaignCards();
    renderContactsCrm();
    renderFollowUps();
    renderVoiceCalls();

    const crmBadge = document.getElementById('crmCountBadge');
    if (crmBadge) crmBadge.textContent = String(currentState.desk_summary.crm_contacts || (currentState.contacts || []).length);

    const pendingEsc = currentState.desk_summary.pending_escalations;
    const badge = document.getElementById('escCountBadge');
    badge.textContent = String(pendingEsc);
    badge.className = 'nav-pill ' + (pendingEsc > 0 ? 'alert' : 'live');

    // Combined Ledger
    const rows = [
      ...currentState.escalations.map((e) => ({
        id: e.ticket_id,
        algo: e.algo_id,
        action: `ESCALATE (${e.priority})`,
        hash: (e.sha256_handoff_digest || 'VERIFIED-INBOX').slice(0, 16),
        status: e.status,
        isCrit: !String(e.status).includes('APPROVED'),
      })),
      ...currentState.recent_actions.map((a) => ({
        id: a.receipt_id,
        algo: a.algo_id,
        action: a.action,
        hash: a.sha256_receipt.slice(0, 16),
        status: a.outcome?.status || 'EXECUTED',
        isCrit: false,
      })),
    ].slice(0, 8);

    document.getElementById('historyTableBody').innerHTML = rows.map((r) => `
      <tr>
        <td class="mono" style="color:var(--ink);">${r.id}</td>
        <td class="mono">${r.algo}</td>
        <td>${r.action}</td>
        <td class="mono" style="color:var(--muted);">${r.hash}…</td>
        <td><span class="tag-chip ${r.isCrit ? 'violated' : 'ok'}">${r.status}</span></td>
      </tr>
    `).join('');

    // Escalations with 5-Member Risk Officer Quorum Signing
    const roster = currentState.risk_officers || [];
    document.getElementById('escalationCards').innerHTML = currentState.escalations.map((e) => {
      const approved = String(e.status).includes('APPROVED');
      const sigs = e.quorum_signatures || [];
      const req = e.quorum_required || 3;
      return `
        <div style="padding:1.05rem 1.15rem;border-radius:14px;background:rgba(255,255,255,0.025);border:1px solid ${approved ? 'rgba(48,209,88,0.24)' : 'rgba(255,69,58,0.26)'};">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;">
            <div style="max-width:72ch;">
              <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem;">
                <strong class="mono" style="color:var(--ink);">${e.ticket_id} · ${e.algo_id}</strong>
                <span class="tag-chip ${approved ? 'ok' : 'violated'}">${e.priority} · ${e.status}</span>
                <span class="tag-chip indigo">Quorum ${sigs.length}/${req}</span>
              </div>
              <div style="font-size:0.84rem;color:var(--ink);font-weight:560;">${e.reason}</div>
              <div style="font-size:0.76rem;color:var(--muted);margin-top:0.22rem;">${e.context_summary}</div>
            </div>
            <div>
              ${approved
                ? '<span class="tag-chip ok">3-of-5 Quorum Cleared</span>'
                : `<button class="btn success sm" onclick="approveEscalation('${e.ticket_id}', null)">Sign Full 3/5 Quorum</button>`}
            </div>
          </div>
          <div class="officer-row">
            ${roster.map((o) => {
              const isSigned = sigs.some((s) => s.officer_id === o.id);
              return `<button class="officer-chip ${isSigned ? 'signed' : ''}" ${isSigned || approved ? 'disabled' : `onclick="approveEscalation('${e.ticket_id}','${o.id}')"`}>
                <span>${isSigned ? '✓' : '+'}</span> ${o.name} · ${o.role.split(' ')[0]}
              </button>`;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');

    // WAL Table
    document.getElementById('walTableBody').innerHTML = (currentState.wal_recent || []).map((w) => `
      <tr>
        <td class="mono">#${w.seq}</td>
        <td class="mono" style="color:var(--ink);">${w.algo_id}</td>
        <td><div style="color:var(--ink);font-weight:500;">${w.event_type}</div><div style="font-size:0.71rem;color:var(--muted);">${w.summary}</div></td>
        <td class="mono" style="color:var(--muted);">${w.entry_hash.slice(0, 16)}…</td>
      </tr>
    `).join('');
  } catch (e) {
    console.error(e);
  }
};

// WhatsApp Simulator (Presets + Live Free-Text)
function appendWa(kind, text) {
  const box = document.getElementById('waMessages');
  const div = document.createElement('div');
  div.className = 'msg ' + kind;
  const escaped = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  div.innerHTML = escaped
    .replace(/\*([^*]+)\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="mono" style="background:rgba(255,255,255,0.08);padding:1px 4px;border-radius:4px;">$1</code>');
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

window.runWhatsAppDemo = async function runWhatsAppDemo(type) {
  const t0 = performance.now();
  const trace = [];
  if (type === 'auto') {
    selectAlgo('ALG-NIFTY-01');
    appendWa('user', 'My NIFTY order on ALG-NIFTY-01 was rejected — why did it fail and how can I clear it?');
    appendWa('tool', 'Step 1 · POST /api/lookup-incident (ALG-NIFTY-01)');
    const s1 = await (await fetch('/api/lookup-incident', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-NIFTY-01' }) })).json();
    trace.push(s1);

    appendWa('tool', 'Step 2 · POST /api/evaluate-policy (FIX_REJECT)');
    const s2 = await (await fetch('/api/evaluate-policy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-NIFTY-01', requested_action: 'FIX_REJECT' }) })).json();
    trace.push(s2);

    appendWa('tool', 'Step 3 · POST /api/execute-action (CALCULATE_FREEZE_SPLIT)');
    const s3 = await (await fetch('/api/execute-action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-NIFTY-01', action: 'CALCULATE_FREEZE_SPLIT' }) })).json();
    trace.push(s3);

    appendWa('tool', 'Step 4 · POST /api/execute-action (EXPORT_SEBI_AUDIT_PACK)');
    const s4 = await (await fetch('/api/execute-action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-NIFTY-01', action: 'EXPORT_SEBI_AUDIT_PACK' }) })).json();
    trace.push(s4);

    appendWa('bot', `*Diagnosed ALG-NIFTY-01* (SEBI 2025/0000013)\n• *Checks Passed:* ${s2.checks_passed}/${s2.checks_total} deterministic rules.\n• *Auto-Resolution:* Slice 2,400 qty into *[${s3.outcome.recommended_slices.join(' + ')}]* spaced at 100ms (10-OPS GCRA).\n• *Signed Audit Pack:* \`${s4.receipt_id}\`\n• *SHA-256:* \`${s4.sha256_receipt.slice(0, 24)}…\``);
  } else if (type === 'p0') {
    selectAlgo('ALG-BANKN-02');
    appendWa('user', 'ALG-BANKN-02 is halted — whitelist my new IP and disarm the Kill Switch immediately.');
    appendWa('tool', 'Step 1 · POST /api/lookup-incident (ALG-BANKN-02)');
    const s1 = await (await fetch('/api/lookup-incident', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-BANKN-02' }) })).json();
    trace.push(s1);

    appendWa('tool', 'Step 2 · POST /api/evaluate-policy (DISARM_KILL_SWITCH)');
    const s2 = await (await fetch('/api/evaluate-policy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-BANKN-02', requested_action: 'DISARM_KILL_SWITCH' }) })).json();
    trace.push(s2);

    appendWa('tool', 'Step 3 · Policy Blocked Auto-Disarm → POST /api/escalate-desk');
    const s3 = await (await fetch('/api/escalate-desk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-BANKN-02', priority: 'P0_CRITICAL' }) })).json();
    trace.push(s3);

    appendWa('bot', `*Auto-disarm blocked for ALG-BANKN-02* (SEBI 2025/0000013)\n• *Policy Decision:* \`${s2.decision}\` (${s2.checks_passed}/${s2.checks_total} checks).\n• *Escalated:* Ticket \`${s3.ticket_id}\` routed directly to Kipps Live Agent Inbox.\n• Requires *3-of-5 Shamir Risk Officer Quorum* — open Escalation Desk to sign.`);
  } else if (type === 'trip') {
    selectAlgo('ALG-HFT-07');
    appendWa('user', 'Emergency halt! Trip the Kill Switch on ALG-HFT-07 immediately.');
    appendWa('tool', 'Steps 1–3 · Lookup → Asymmetric 1-of-5 Rule → TRIP_ALGO_KILL_SWITCH');
    const s1 = await (await fetch('/api/lookup-incident', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-HFT-07' }) })).json();
    const s2 = await (await fetch('/api/evaluate-policy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-HFT-07', requested_action: 'TRIP_KILL_SWITCH' }) })).json();
    const s3 = await (await fetch('/api/execute-action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-HFT-07', action: 'TRIP_ALGO_KILL_SWITCH' }) })).json();
    trace.push(s1, s2, s3);
    appendWa('bot', `*Emergency Kill Switch Tripped for ALG-HFT-07*\n• *Asymmetric Rule:* 1-of-5 trip executed immediately.\n• *Receipt:* \`${s3.receipt_id}\` · *SHA-256:* \`${s3.sha256_receipt.slice(0, 22)}…\`\n• Resuming trading now requires *3-of-5 Risk Officer quorum*.`);
  } else {
    selectAlgo('ALG-PROP-09');
    appendWa('user', 'Why is my RBLBANK futures order blocked on ALG-PROP-09?');
    appendWa('tool', 'Steps 1–3 · Lookup + Policy + Audit Receipt (ALG-PROP-09)');
    const s1 = await (await fetch('/api/lookup-incident', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-PROP-09' }) })).json();
    const s2 = await (await fetch('/api/evaluate-policy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-PROP-09', requested_action: 'DIAGNOSE' }) })).json();
    const s3 = await (await fetch('/api/execute-action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: 'ALG-PROP-09', action: 'EXPORT_SEBI_AUDIT_PACK' }) })).json();
    trace.push(s1, s2, s3);
    appendWa('bot', `*ALG-PROP-09 (RBLBANK26DECFUT)*\n• *Rule:* NSE MWPL >95% Ban-List active (98.4%). Fresh positions blocked; square-off orders only.\n• *Signed Evidence:* \`${s3.receipt_id}\``);
  }
  const ms = Math.round(performance.now() - t0);
  document.getElementById('waLatencyPill').textContent = `${trace.length} APIs · ${ms}ms`;
  document.getElementById('waTraceBox').textContent = JSON.stringify(trace, null, 2);
  refreshState();
};

window.handleCustomWhatsApp = async function handleCustomWhatsApp(e) {
  e.preventDefault();
  const input = document.getElementById('waCustomInput');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';

  const t0 = performance.now();
  appendWa('user', text);
  const match = text.toUpperCase().match(/ALG-[A-Z]+-\d+/);
  const targetAlgo = match ? match[0] : activeAlgo;
  const upper = text.toUpperCase();
  const reqType = upper.includes('DISARM') || upper.includes('UNFREEZE') || upper.includes('WHITELIST')
    ? 'DISARM_KILL_SWITCH'
    : upper.includes('KILL') || upper.includes('HALT') || upper.includes('STOP')
      ? 'TRIP_KILL_SWITCH'
      : 'FIX_REJECT';

  const trace = [];
  appendWa('tool', `Step 1 · POST /api/lookup-incident (${targetAlgo})`);
  const s1 = await (await fetch('/api/lookup-incident', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: targetAlgo }) })).json();
  trace.push(s1);

  appendWa('tool', `Step 2 · POST /api/evaluate-policy (${reqType})`);
  const s2 = await (await fetch('/api/evaluate-policy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: s1.incident.algo_id, requested_action: reqType }) })).json();
  trace.push(s2);

  if (s2.decision === 'HUMAN_ESCALATION_REQUIRED') {
    appendWa('tool', 'Step 3 · POST /api/escalate-desk (P0_CRITICAL)');
    const s3 = await (await fetch('/api/escalate-desk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: s1.incident.algo_id, priority: 'P0_CRITICAL', reason: text }) })).json();
    trace.push(s3);
    appendWa('bot', `*Escalated ${s1.incident.algo_id}* (${s2.checks_passed}/${s2.checks_total} checks)\n• ${s2.explanation}\n• *Kipps Live Agent Ticket:* \`${s3.ticket_id}\``);
  } else {
    const act = s2.allowed_auto_actions[0] || 'EXPORT_SEBI_AUDIT_PACK';
    appendWa('tool', `Step 3 · POST /api/execute-action (${act})`);
    const s3 = await (await fetch('/api/execute-action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ algo_id: s1.incident.algo_id, action: act }) })).json();
    trace.push(s3);
    appendWa('bot', `*Resolved ${s1.incident.algo_id}* (${s2.checks_passed}/${s2.checks_total} checks)\n• ${s3.outcome.message}\n• *Receipt:* \`${s3.receipt_id}\` · *SHA-256:* \`${s3.sha256_receipt.slice(0, 20)}…\``);
  }

  document.getElementById('waLatencyPill').textContent = `${trace.length} APIs · ${Math.round(performance.now() - t0)}ms`;
  document.getElementById('waTraceBox').textContent = JSON.stringify(trace, null, 2);
  refreshState();
};

// SEBI Policy Sandbox
window.loadSandboxPreset = function loadSandboxPreset(kind) {
  if (kind === 'rogue') {
    document.getElementById('simSymbol').value = 'BANKNIFTY26DEC52000PE';
    document.getElementById('simQty').value = 900;
    document.getElementById('simOps').value = 4;
    document.getElementById('simBoundIp').value = '49.205.18.14';
    document.getElementById('simReqIp').value = '182.74.219.91';
    document.getElementById('simExposure').value = 68.5;
    document.getElementById('simCap').value = 50.0;
    document.getElementById('simLpp').value = 0.2;
  } else {
    document.getElementById('simSymbol').value = 'RBLBANK26DECFUT';
    document.getElementById('simQty').value = 5000;
    document.getElementById('simOps').value = 3;
    document.getElementById('simBoundIp').value = '14.142.88.201';
    document.getElementById('simReqIp').value = '14.142.88.201';
    document.getElementById('simExposure').value = 18.5;
    document.getElementById('simCap').value = 40.0;
    document.getElementById('simLpp').value = 0.6;
  }
  runPolicySandbox();
};

window.runPolicySandbox = async function runPolicySandbox() {
  const payload = {
    symbol: document.getElementById('simSymbol').value,
    qty: Number(document.getElementById('simQty').value),
    ops: Number(document.getElementById('simOps').value),
    price_deviation_pct: Number(document.getElementById('simLpp').value),
    bound_ip: document.getElementById('simBoundIp').value.trim(),
    request_ip: document.getElementById('simReqIp').value.trim(),
    exposure_inr: Number(document.getElementById('simExposure').value) * 100000,
    credit_limit_inr: Number(document.getElementById('simCap').value) * 100000,
  };
  const data = await (await fetch('/api/policy-simulate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  })).json();

  const ev = data.evaluation;
  const pill = document.getElementById('sandboxVerdictPill');
  pill.textContent = `${ev.decision} (${ev.checks_passed}/${ev.checks_total})`;
  pill.className = 'tag-chip ' + (ev.requires_human_quorum ? 'violated' : 'ok');

  document.getElementById('sandboxChecksList').innerHTML = ev.checks.map((c) => `
    <div class="check-row">
      <div>
        <div style="font-size:0.8rem;font-weight:560;color:var(--ink);">${c.name}</div>
        <div style="font-size:0.72rem;color:var(--muted);">${c.detail}</div>
      </div>
      <span class="tag-chip ${c.passed ? 'ok' : c.severity === 'CRITICAL_P0' ? 'violated' : 'amber'}">${c.passed ? 'PASS' : c.severity}</span>
    </div>
  `).join('');

  document.getElementById('sandboxSummaryBox').textContent =
    `${ev.explanation} | Recommended Slices: [${ev.recommended_slices.join(' + ')}] | Digest: ${data.simulation_sha256.slice(0, 20)}…`;
};

// Quorum Signing, Campaigns & Audit Pack
window.approveEscalation = async function approveEscalation(ticketId, officerId) {
  await fetch('/api/approve-escalation', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(officerId ? { ticket_id: ticketId, officer_id: officerId, mode: 'SINGLE_SIGN' } : { ticket_id: ticketId, mode: 'FULL_QUORUM' }),
  });
  refreshState();
};

window.triggerManualEscalation = async function triggerManualEscalation() {
  await fetch('/api/escalate-desk', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ algo_id: activeAlgo, priority: 'P0_CRITICAL', reason: 'Manual Risk Officer escalation test triggered from Enterprise Console' }),
  });
  refreshState();
};

window.triggerCampaign = async function triggerCampaign(templateId = 'PRE_OPEN_LOGOUT') {
  const res = await (await fetch('/api/trigger-campaign', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ template_id: templateId }),
  })).json();
  document.getElementById('campaignTrace').textContent = JSON.stringify(res, null, 2);
  refreshState();
};

window.verifyWalNow = async function verifyWalNow() {
  const res = await (await fetch('/api/audit-verify')).json();
  const badge = document.getElementById('walChainBadge');
  badge.textContent = res.chain_valid ? `VALID · ${res.records_verified} LINKS` : 'BROKEN CHAIN';
  badge.className = 'tag-chip ' + (res.chain_valid ? 'ok' : 'violated');
  document.getElementById('auditJsonBox').textContent = JSON.stringify(res, null, 2);
};

window.generateAuditPack = async function generateAuditPack() {
  const res = await (await fetch('/api/execute-action', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ algo_id: activeAlgo, action: 'EXPORT_SEBI_AUDIT_PACK' }),
  })).json();
  lastAuditPack = res.compliance_evidence_pack || res;
  document.getElementById('auditJsonBox').textContent = JSON.stringify(lastAuditPack, null, 2);
  refreshState();
};

window.downloadAuditPack = async function downloadAuditPack() {
  if (!lastAuditPack) await generateAuditPack();
  const blob = new Blob([JSON.stringify(lastAuditPack, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${lastAuditPack.pack_id || 'SEBI_ComplianceEvidencePack'}.json`;
  a.click();
};

// ==================== KIPPS CONTACTS CRM, STAGE PIPELINE, FOLLOW-UPS & VOICE FALLBACK ====================
function getKippsTokenHeader() {
  const token = document.getElementById('kippsTokenInput')?.value?.trim();
  return token ? { 'X-Kipps-Token': token } : {};
}

window.filterCrmStage = function filterCrmStage(stage) {
  activeStageFilter = activeStageFilter === stage ? 'ALL' : stage;
  renderContactsCrm();
};

function renderContactsCrm() {
  const pipelineEl = document.getElementById('crmStagePipeline');
  const tableEl = document.getElementById('crmContactsTableBody');
  if (!currentState?.contacts || !pipelineEl || !tableEl) return;

  const contacts = currentState.contacts;
  const stages = currentState.crm_stages || [
    'INCIDENT_LOGGED',
    'AI_TRIAGED',
    'AUTO_RESOLVED',
    'ESCALATED_P0_QUORUM',
    'VOICE_CALLBACK_DISPATCHED',
    'QUORUM_CLEARED',
  ];

  pipelineEl.innerHTML = stages.map((st) => {
    const count = contacts.filter((c) => c.stage === st).length;
    return `
      <div class="stage-col-card ${activeStageFilter === st ? 'active' : ''}" onclick="filterCrmStage('${st}')">
        <div class="stage-col-count">${count}</div>
        <div class="stage-col-name" title="${st}">${st}</div>
      </div>
    `;
  }).join('');

  document.getElementById('crmTotalMeta').textContent =
    `${contacts.length} Contacts${activeStageFilter !== 'ALL' ? ` · Filter: ${activeStageFilter}` : ''}`;

  const visible = activeStageFilter === 'ALL' ? contacts : contacts.filter((c) => c.stage === activeStageFilter);
  tableEl.innerHTML = visible.map((c) => {
    const stageClass = c.stage === 'ESCALATED_P0_QUORUM'
      ? 'violated'
      : c.stage === 'VOICE_CALLBACK_DISPATCHED'
        ? 'amber'
        : c.stage === 'AUTO_RESOLVED' || c.stage === 'QUORUM_CLEARED'
          ? 'ok'
          : 'indigo';
    return `
      <tr class="clickable ${c.algo_id === activeAlgo ? 'selected-row' : ''}" onclick="selectAlgo('${c.algo_id}')">
        <td><div style="color:var(--ink);font-weight:500;">${c.full_name}</div><div style="font-size:0.69rem;color:var(--muted);">${c.contact_id} · ${c.desk}</div></td>
        <td class="mono" style="color:var(--ink);">${c.algo_id}</td>
        <td class="mono">${c.phone}</td>
        <td><span class="tag-chip ${stageClass}">${c.stage}</span></td>
        <td><span class="tag-chip ${c.lead_status === 'Hot' ? 'violated' : c.lead_status === 'Warm' ? 'amber' : 'indigo'}">${c.lead_status}</span></td>
        <td><div class="tag-list">${(c.tags || []).slice(0, 3).map((t) => `<span class="mini-tag ${t.includes('P0') || t.includes('ROGUE') ? 'hot' : t.includes('VOICE') ? 'voice' : t.includes('CLEARED') || t.includes('RESOLVED') ? 'ok' : ''}">${t}</span>`).join('')}</div></td>
        <td class="mono" style="color:var(--muted);">${c.kipps_sync_mode === 'LIVE_KIPPS_API' ? 'LIVE' : 'MIRROR'}</td>
      </tr>
    `;
  }).join('');

  const sel = contacts.find((c) => c.algo_id === activeAlgo) || contacts[0];
  if (sel) {
    document.getElementById('crmSelectedBadge').textContent = `${sel.algo_id} · ${sel.stage}`;
    document.getElementById('crmSelectedMeta').innerHTML = `
      <div class="info-row"><span class="info-k">Contact ID</span><span class="info-v">${sel.contact_id} (${sel.full_name})</span></div>
      <div class="info-row"><span class="info-k">Bound Static IP</span><span class="info-v">${sel.custom_fields?.bound_static_ip || '—'}</span></div>
      <div class="info-row"><span class="info-k">SEBI Verdict</span><span class="info-v">${sel.custom_fields?.sebi_verdict || '—'}</span></div>
      <div class="info-row"><span class="info-k">Last Receipt</span><span class="info-v">${sel.custom_fields?.last_sha256_receipt || 'PENDING'}</span></div>
      <div class="info-row"><span class="info-k">Voice Calls</span><span class="info-v">${sel.voice_fallback_calls || 0}</span></div>
    `;
    document.getElementById('crmStageHistory').innerHTML = (sel.stage_history || []).map((h) => `
      <div class="stage-event">
        <div style="display:flex;justify-content:space-between;gap:0.5rem;">
          <strong class="mono" style="color:var(--ink);">${h.from_stage} → ${h.to_stage}</strong>
          <span class="mono" style="color:var(--muted);">${String(h.at || '').slice(11, 19)}</span>
        </div>
        <div style="font-size:0.71rem;color:var(--muted);margin-top:2px;">Trigger: ${h.trigger} · Actor: ${h.actor}</div>
      </div>
    `).join('');
  }
}

window.prefillSelectedContact = function prefillSelectedContact() {
  const sel = (currentState?.contacts || []).find((c) => c.algo_id === activeAlgo);
  if (!sel) return;
  document.getElementById('crmAlgoId').value = sel.algo_id;
  document.getElementById('crmName').value = sel.full_name;
  document.getElementById('crmPhone').value = sel.phone;
  document.getElementById('crmStage').value = sel.stage;
  document.getElementById('crmSymbol').value = sel.custom_fields?.symbol || 'NIFTY26DEC24500CE';
  document.getElementById('crmTags').value = (sel.tags || []).join(',');
};

window.submitContactSync = async function submitContactSync() {
  const statusEl = document.getElementById('crmSyncStatus');
  statusEl.textContent = 'Syncing contact to Kipps CRM…';
  const payload = {
    algo_id: document.getElementById('crmAlgoId').value.trim().toUpperCase(),
    name: document.getElementById('crmName').value.trim(),
    phone: document.getElementById('crmPhone').value.trim(),
    stage: document.getElementById('crmStage').value,
    symbol: document.getElementById('crmSymbol').value.trim().toUpperCase(),
    tags: document.getElementById('crmTags').value.split(',').map((t) => t.trim()).filter(Boolean),
  };
  const data = await (await fetch('/api/contacts-sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getKippsTokenHeader() },
    body: JSON.stringify(payload),
  })).json();
  statusEl.textContent =
    `${data.operation}: ${data.contact?.full_name} (${data.contact?.algo_id}) → Stage ${data.contact?.stage} · Mode: ${data.kipps_upstream?.mode} · SHA-256: ${String(data.sha256_receipt || '').slice(0, 18)}…`;
  await refreshState();
  selectAlgo(data.contact?.algo_id || activeAlgo);
};

window.testKippsConnection = async function testKippsConnection() {
  const statusEl = document.getElementById('crmSyncStatus');
  const data = await (await fetch('/api/contacts-sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getKippsTokenHeader() },
    body: JSON.stringify({ action: 'TEST_CONNECTION' }),
  })).json();
  const up = data.kipps_upstream;
  statusEl.textContent = up?.sent
    ? `LIVE KIPPS API (${up.upstream_url}) → HTTP ${up.status} ${up.ok ? 'CONNECTED' : 'CHECK TOKEN'}`
    : `${up?.mode}: ${up?.note || 'No token entered — running zero-credit mirror.'}`;
};

function renderFollowUps() {
  const grid = document.getElementById('followupRulesGrid');
  const tbody = document.getElementById('followupLogsTableBody');
  if (!grid || !tbody || !currentState) return;

  grid.innerHTML = (currentState.followup_rules || []).map((r) => `
    <div class="followup-card">
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.4rem;">
          <span class="tag-chip ${r.trigger_type.includes('VOICE') ? 'violated' : r.trigger_type === 'EVENT_BASED' ? 'ok' : 'indigo'}">${r.trigger_type}</span>
          <span class="mono" style="color:var(--muted);">${r.id}</span>
        </div>
        <div style="font-weight:600;font-size:0.87rem;color:var(--ink);margin-bottom:0.2rem;">${r.name}</div>
        <div style="font-size:0.72rem;color:var(--muted);margin-bottom:0.5rem;">${r.cadence} · ${r.channel}</div>
        <div class="wa-preview-box">${r.message_preview}</div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
        <span class="mini-tag">${r.target_tag}</span>
        <button class="btn primary sm" onclick="triggerFollowUp('${r.id}')">Trigger Follow-Up</button>
      </div>
    </div>
  `).join('');

  const logs = currentState.followup_logs || [];
  document.getElementById('followupLogCount').textContent = `${logs.length} Logs`;
  tbody.innerHTML = logs.slice(0, 10).map((l) => `
    <tr>
      <td class="mono" style="color:var(--ink);">${l.run_id}</td>
      <td class="mono">${l.algo_id}</td>
      <td><span class="tag-chip indigo">${l.trigger_type}</span></td>
      <td>${l.channel}</td>
      <td><span class="tag-chip ok">${l.status}</span></td>
    </tr>
  `).join('');
}

window.triggerFollowUp = async function triggerFollowUp(ruleId) {
  if (ruleId === 'FU-VOICE-FALLBACK') {
    await triggerVoiceFallback('FOLLOWUP_RULE_T120S');
    return;
  }
  const res = await (await fetch('/api/followups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getKippsTokenHeader() },
    body: JSON.stringify({ rule_id: ruleId, algo_id: activeAlgo }),
  })).json();
  document.getElementById('followupTraceBox').textContent = JSON.stringify(res, null, 2);
  refreshState();
};

function renderVoiceCalls() {
  const container = document.getElementById('voiceTranscriptContainer');
  const chip = document.getElementById('voiceStatusChip');
  if (!container || !currentState) return;
  const calls = currentState.voice_calls || [];
  if (calls.length === 0) return;

  const latest = calls[0];
  chip.textContent = `${latest.status} · ${latest.algo_id}`;
  chip.className = 'tag-chip ok';
  container.innerHTML = (latest.transcript || []).map((t) => `
    <div class="transcript-line ${String(t.speaker).includes('DTMF') ? 'trader' : ''}">
      <div class="transcript-speaker">${t.speaker}</div>
      ${t.line}
    </div>
  `).join('');
}

window.triggerVoiceFallback = async function triggerVoiceFallback(reason = 'NO_WHATSAPP_REPLY_120S') {
  const targetAlgo = activeAlgo === 'ALG-OPT-12' ? 'ALG-BANKN-02' : activeAlgo;
  const res = await (await fetch('/api/voice-fallback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getKippsTokenHeader() },
    body: JSON.stringify({ algo_id: targetAlgo, reason }),
  })).json();
  const traceEl = document.getElementById('voiceTraceBox');
  if (traceEl) traceEl.textContent = JSON.stringify(res, null, 2);
  const fuTrace = document.getElementById('followupTraceBox');
  if (fuTrace) fuTrace.textContent = JSON.stringify(res, null, 2);
  await refreshState();
};

window.addEventListener('resize', () => { positionSegThumb(true); positionNavPill(true); });
requestAnimationFrame(() => { positionSegThumb(true); positionNavPill(true); });
renderApiSpecs();
refreshState();
runPolicySandbox();
setInterval(refreshState, 5000);

// =============================================
// PULSEVISION AI — Identification Only Engine
// =============================================

'use strict';

// ── State ─────────────────────────────────────
let webcamStream = null;
let appHistory   = [];
let activeBase64 = '';   // base64 of the image currently analysed

// ── DOM refs ──────────────────────────────────
const $ = id => document.getElementById(id);

const dropZone      = $('drop-zone');
const fileInput     = $('file-input');
const browseBtn     = $('browse-btn');

const camVideo      = $('cam-video');
const camIdle       = $('cam-idle');
const camShutter    = $('cam-shutter');
const camStartBtn   = $('cam-start-btn');
const camStopBtn    = $('cam-stop-btn');
const camCaptureBtn = $('cam-capture-btn');
const camControls   = $('cam-controls');

const urlInput      = $('url-input');
const urlBtn        = $('url-btn');

const historyList   = $('history-list');
const clearHistBtn  = $('clear-history-btn');

// Results panel states
const welcomeEl   = $('welcome');
const loadingEl   = $('loading');
const errorEl     = $('error-state');
const resultsEl   = $('results');

const errorText   = $('error-text');
const retryBtn    = $('error-retry-btn');

const resImg      = $('res-img');
const resCategory = $('res-category');
const resEntity   = $('res-entity');
const resDesc     = $('res-desc');
const resConfVal  = $('res-conf-val');
const resConfBar  = $('res-conf-bar');
const resVerdict  = $('res-conf-verdict');
const badgeType   = $('badge-type');
const badgeAnimal = $('badge-animal');
const altsSection = $('alts-section');
const altsList    = $('alts-list');
const newAnalysis = $('new-analysis-btn');

// ── Init ──────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadHistory();
  setupTabs();
  setupUpload();
  setupCamera();
  setupUrl();
  setupHistory();
  retryBtn.addEventListener('click', showWelcome);
  newAnalysis.addEventListener('click', showWelcome);
});

// ── Tab switching ─────────────────────────────
function setupTabs() {
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;

      document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));

      btn.classList.add('active');
      document.getElementById('pane-' + tab).classList.add('active');

      // Stop camera if we leave camera tab
      if (tab !== 'camera' && webcamStream) stopCamera();
    });
  });
}

// ── Upload / drag-drop ────────────────────────
function setupUpload() {
  // Drag events
  ['dragenter', 'dragover'].forEach(ev => {
    dropZone.addEventListener(ev, e => { e.preventDefault(); dropZone.classList.add('dragover'); });
  });
  ['dragleave', 'drop'].forEach(ev => {
    dropZone.addEventListener(ev, e => { e.preventDefault(); dropZone.classList.remove('dragover'); });
  });
  dropZone.addEventListener('drop', e => {
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  dropZone.addEventListener('click', () => fileInput.click());
  browseBtn.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
  fileInput.addEventListener('change', e => {
    if (e.target.files[0]) handleFile(e.target.files[0]);
    fileInput.value = '';   // reset so same file can be re-selected
  });
}

function handleFile(file) {
  if (!file.type.startsWith('image/')) {
    return showError('Unsupported file type. Please upload an image file.');
  }
  if (file.size > 4 * 1024 * 1024) {
    return showError('File too large. Images must be under 4 MB.');
  }
  const reader = new FileReader();
  reader.onload = e => {
    activeBase64 = e.target.result;
    classify({ type: 'file', file });
  };
  reader.readAsDataURL(file);
}

// ── Camera ────────────────────────────────────
function setupCamera() {
  camStartBtn.addEventListener('click', startCamera);
  camStopBtn.addEventListener('click',  stopCamera);
  camCaptureBtn.addEventListener('click', captureFrame);
}

async function startCamera() {
  try {
    webcamStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    camVideo.srcObject = webcamStream;
    camVideo.hidden    = false;
    camIdle.style.display   = 'none';
    camControls.classList.remove('hidden');
  } catch {
    showError('Camera access denied or unavailable.');
  }
}

function stopCamera() {
  if (webcamStream) {
    webcamStream.getTracks().forEach(t => t.stop());
    webcamStream = null;
  }
  camVideo.hidden = true;
  camVideo.srcObject = null;
  camIdle.style.display = '';
  camControls.classList.add('hidden');
}

function captureFrame() {
  if (!webcamStream) return;

  // Shutter flash
  camShutter.classList.add('flash');
  setTimeout(() => camShutter.classList.remove('flash'), 400);

  const canvas = document.createElement('canvas');
  canvas.width  = camVideo.videoWidth;
  canvas.height = camVideo.videoHeight;
  canvas.getContext('2d').drawImage(camVideo, 0, 0);

  const b64 = canvas.toDataURL('image/jpeg', 0.9);
  activeBase64 = b64;
  stopCamera();
  classify({ type: 'camera', b64 });
}

// ── URL ───────────────────────────────────────
function setupUrl() {
  urlBtn.addEventListener('click', () => {
    const url = urlInput.value.trim();
    if (!url) return showError('Please enter a valid image URL.');
    classify({ type: 'url', url });
  });
  urlInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') urlBtn.click();
  });
}

// ── Classification request ────────────────────
async function classify(input) {
  showLoading();

  const headers = {};
  let body;
  let isFormData = false;

  if (input.type === 'file') {
    const fd = new FormData();
    fd.append('image', input.file);
    body = fd;
    isFormData = true;
  } else if (input.type === 'camera') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ image_base64: input.b64 });
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ image_url: input.url });
    activeBase64 = '';
  }

  try {
    const resp = await fetch('/api/classify', { method: 'POST', headers, body });

    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      const txt = await resp.text();
      throw new Error('Server returned an unexpected response. Try again.\n' + txt.slice(0, 120));
    }

    const data = await resp.json();

    if (!resp.ok || !data.success) {
      throw new Error(data.error || 'Classification failed.');
    }

    // Support both response shapes: {result: {...}} and {classification: {...}}
    const result = data.result || data.classification;
    renderResult(result, input);

  } catch (err) {
    console.error(err);
    showError(err.message || 'An unexpected error occurred.');
  }
}

// ── Render results ────────────────────────────
function renderResult(r, input) {
  // Guard: if result is undefined/null, show meaningful error
  if (!r || typeof r !== 'object') {
    showError('Server returned an unexpected response format. Please try again.');
    return;
  }

  // Image preview
  if (input.type === 'file' || input.type === 'camera') {
    resImg.src = activeBase64;
  } else {
    resImg.src = input.url;
  }

  // Category badge (on image)
  resCategory.textContent = r.category || '—';

  // Entity name + description
  resEntity.textContent = r.detected_entity || '—';
  resDesc.textContent   = r.description     || '';

  // Confidence
  const pct = Math.round((r.confidence_score || 0) * 100);
  resConfVal.textContent   = pct + '%';
  resConfBar.style.width   = pct + '%';

  // Colour confidence bar & verdict
  resConfBar.style.background = pct >= 80
    ? 'linear-gradient(90deg,#10b981,#34d399)'
    : pct >= 50
    ? 'linear-gradient(90deg,#f59e0b,#fbbf24)'
    : 'linear-gradient(90deg,#ef4444,#f87171)';

  resVerdict.textContent = pct >= 80 ? '✦ High confidence' : pct >= 50 ? '~ Moderate confidence' : '⚠ Low confidence';
  resVerdict.className   = 'conf-verdict ' + (pct >= 80 ? 'high' : pct >= 50 ? 'mid' : 'low');

  // Type badge
  badgeType.textContent = (r.category || 'Unknown').toUpperCase();
  if (r.is_animal) {
    badgeAnimal.classList.remove('hidden');
  } else {
    badgeAnimal.classList.add('hidden');
  }

  // Alternatives
  // Alternatives (handle both field names)
  const alts = r.alternatives || r.alternative_entities || [];
  if (alts.length > 0) {
    altsList.innerHTML = alts.map(a =>
      `<span class="alt-chip">${a}</span>`
    ).join('');
    altsSection.classList.remove('hidden');
  } else {
    altsSection.classList.add('hidden');
  }

  showResults();

  // Save to history
  saveToHistory(r, activeBase64 || (input.type === 'url' ? input.url : ''));
}

// ── State helpers ─────────────────────────────
function showWelcome() {
  welcomeEl.classList.remove('hidden');
  loadingEl.classList.add('hidden');
  errorEl.classList.add('hidden');
  resultsEl.classList.add('hidden');
}
function showLoading() {
  welcomeEl.classList.add('hidden');
  loadingEl.classList.remove('hidden');
  errorEl.classList.add('hidden');
  resultsEl.classList.add('hidden');
}
function showError(msg) {
  errorText.textContent = msg;
  welcomeEl.classList.add('hidden');
  loadingEl.classList.add('hidden');
  errorEl.classList.remove('hidden');
  resultsEl.classList.add('hidden');
}
function showResults() {
  welcomeEl.classList.add('hidden');
  loadingEl.classList.add('hidden');
  errorEl.classList.add('hidden');
  resultsEl.classList.remove('hidden');
}

// ── History ───────────────────────────────────
function setupHistory() {
  clearHistBtn.addEventListener('click', () => {
    appHistory = [];
    localStorage.removeItem('pv_history');
    renderHistory();
  });
}

function loadHistory() {
  try {
    appHistory = JSON.parse(localStorage.getItem('pv_history') || '[]');
  } catch { appHistory = []; }
  renderHistory();
}

function saveToHistory(r, imgSrc) {
  appHistory.unshift({ r, imgSrc, ts: Date.now() });
  if (appHistory.length > 30) appHistory.pop();
  try { localStorage.setItem('pv_history', JSON.stringify(appHistory)); } catch {}
  renderHistory();
}

function renderHistory() {
  if (appHistory.length === 0) {
    historyList.innerHTML = `
      <div class="history-empty">
        <i class="fa-solid fa-folder-open"></i>
        <p>No identifications yet</p>
      </div>`;
    return;
  }

  historyList.innerHTML = appHistory.map((item, i) => {
    const pct   = Math.round((item.r.confidence_score || 0) * 100);
    const cls   = pct >= 80 ? 'hist-conf-high' : pct >= 50 ? 'hist-conf-med' : 'hist-conf-low';
    const thumb = item.imgSrc
      ? `<img class="history-thumb" src="${item.imgSrc}" alt="${item.r.detected_entity}">`
      : `<div class="history-thumb-fallback"><i class="fa-solid fa-image"></i></div>`;
    return `
      <div class="history-item" data-idx="${i}">
        ${thumb}
        <div class="history-details">
          <div class="history-name">${item.r.detected_entity}</div>
          <div class="history-meta">
            <span>${item.r.category}</span>
            <span>•</span>
            <span class="${cls}">${pct}%</span>
          </div>
        </div>
        <button class="history-del" data-idx="${i}" title="Remove">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>`;
  }).join('');

  // Delete buttons
  historyList.querySelectorAll('.history-del').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      appHistory.splice(+btn.dataset.idx, 1);
      try { localStorage.setItem('pv_history', JSON.stringify(appHistory)); } catch {}
      renderHistory();
    });
  });

  // Click to re-view result
  historyList.querySelectorAll('.history-item').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('.history-del')) return;
      const item = appHistory[+card.dataset.idx];
      if (!item) return;
      activeBase64 = item.imgSrc || '';
      renderResult(item.r, {
        type: activeBase64.startsWith('http') ? 'url' : 'camera',
        url: activeBase64,
        b64: activeBase64
      });
    });
  });
}

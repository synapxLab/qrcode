import { QRCode } from '../qrcode';

const modal     = document.getElementById('modal')!;
const openBtn   = document.getElementById('openBtn')!;
const closeBtn  = document.getElementById('closeBtn')!;
const cancelBtn = document.getElementById('cancelBtn')!;
const insertBtn = document.getElementById('insertBtn')!;
const preview   = document.getElementById('preview')!;
const result    = document.getElementById('result')!;

const textEl   = document.getElementById('text')   as HTMLInputElement;
const sizeEl   = document.getElementById('size')   as HTMLInputElement;
const marginEl = document.getElementById('margin') as HTMLInputElement;
const ecEl     = document.getElementById('ec')     as HTMLSelectElement;
const colorPick = document.getElementById('colorPick') as HTMLInputElement;
const colorText = document.getElementById('colorText') as HTMLInputElement;
const bgPick   = document.getElementById('bgPick') as HTMLInputElement;
const bgText   = document.getElementById('bgText') as HTMLInputElement;

// ── Sync color pickers ────────────────────────────────────────────────────────

colorPick.addEventListener('input', () => { colorText.value = colorPick.value; renderPreview(); });
colorText.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(colorText.value)) { colorPick.value = colorText.value; renderPreview(); } });
bgPick.addEventListener('input',   () => { bgText.value = bgPick.value; renderPreview(); });
bgText.addEventListener('input',   () => { if (/^#[0-9a-f]{6}$/i.test(bgText.value)) { bgPick.value = bgText.value; renderPreview(); } });

// ── Preview ───────────────────────────────────────────────────────────────────

function renderPreview() {
  const text = textEl.value.trim();
  if (!text) { preview.innerHTML = ''; return; }
  try {
    preview.innerHTML = QRCode.toSVG(text, {
      size: 160,
      margin: parseInt(marginEl.value) || 4,
      errorCorrection: ecEl.value as 'L' | 'M' | 'Q' | 'H',
      color: colorPick.value,
      background: bgPick.value,
    });
  } catch (e) {
    preview.innerHTML = `<span class="be-qr-preview__error">${String(e)}</span>`;
  }
}

[textEl, sizeEl, marginEl, ecEl].forEach(el => el.addEventListener('input', renderPreview));

// ── Modal open / close ────────────────────────────────────────────────────────

function open() {
  modal.classList.add('open');
  renderPreview();
  textEl.focus();
}

function close() {
  modal.classList.remove('open');
}

openBtn.addEventListener('click', open);
closeBtn.addEventListener('click', close);
cancelBtn.addEventListener('click', close);
modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal.classList.contains('open')) close(); });

// ── Insert ────────────────────────────────────────────────────────────────────

insertBtn.addEventListener('click', () => {
  const text = textEl.value.trim();
  if (!text) return;
  try {
    const svg = QRCode.toSVG(text, {
      size: parseInt(sizeEl.value) || 200,
      margin: parseInt(marginEl.value) || 4,
      errorCorrection: ecEl.value as 'L' | 'M' | 'Q' | 'H',
      color: colorPick.value,
      background: bgPick.value,
    });
    result.innerHTML = `<div style="display:inline-block">${svg}</div>`;
    close();
  } catch (e) {
    preview.innerHTML = `<span class="be-qr-preview__error">${String(e)}</span>`;
  }
});

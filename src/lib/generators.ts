export function createCheckerboardCanvas(): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = 1024;
  cvs.height = 1024;
  const ctx = cvs.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.fillStyle = '#0f172a';
  for (let y = 0; y < 1024; y += 128) {
    for (let x = 0; x < 1024; x += 128) {
      if ((x / 128 + y / 128) % 2 === 1) {
        ctx.fillRect(x, y, 128, 128);
      }
    }
  }
  ctx.strokeStyle = '#06B6D4';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 1010, 1010);

  // Subtle diagonal alignment guide
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(1024, 1024);
  ctx.moveTo(1024, 0);
  ctx.lineTo(0, 1024);
  ctx.stroke();

  ctx.fillStyle = '#06B6D4';
  ctx.font = 'bold 34px monospace';
  ctx.fillText('TL', 32, 60);
  ctx.fillText('TR', 950, 60);
  ctx.fillText('BL', 32, 990);
  ctx.fillText('BR', 950, 990);
  return cvs;
}

export function createSMPTEBarsCanvas(): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = 1920;
  cvs.height = 1080;
  const ctx = cvs.getContext('2d')!;

  const colors = [
    '#c0c0c0', '#c0c000', '#00c0c0', '#00c000',
    '#c000c0', '#c00000', '#0000c0',
  ];
  const barWidth = 1920 / 7;
  colors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(i * barWidth, 0, barWidth + 1, 720);
  });

  // Lower section
  const lowerColors = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'];
  lowerColors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(i * barWidth, 720, barWidth + 1, 140);
  });

  ctx.fillStyle = '#060709';
  ctx.fillRect(0, 860, 1920, 220);
  ctx.fillStyle = '#06B6D4';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SMPTE ALIGNMENT BARS · 1920 × 1080', 960, 970);

  return cvs;
}

export function createTargetAlignmentCanvas(): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = 1024;
  cvs.height = 1024;
  const ctx = cvs.getContext('2d')!;

  ctx.fillStyle = '#060709';
  ctx.fillRect(0, 0, 1024, 1024);

  // Outer border
  ctx.strokeStyle = '#06B6D4';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 1016, 1016);

  // Concentric circles
  ctx.lineWidth = 4;
  for (let r = 100; r <= 480; r += 95) {
    ctx.beginPath();
    ctx.arc(512, 512, r, 0, Math.PI * 2);
    ctx.strokeStyle = r === 480 ? '#F43F5E' : '#06B6D4';
    ctx.stroke();
  }

  // Crosshair
  ctx.strokeStyle = '#06B6D4';
  ctx.beginPath();
  ctx.moveTo(512, 0);
  ctx.lineTo(512, 1024);
  ctx.moveTo(0, 512);
  ctx.lineTo(1024, 512);
  ctx.stroke();

  // Diagonal lines
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.35)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(1024, 1024);
  ctx.moveTo(1024, 0);
  ctx.lineTo(0, 1024);
  ctx.stroke();

  ctx.fillStyle = '#F1F5F9';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PROJECTION TARGET', 512, 480);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 28px monospace';
  ctx.fillText('1024 × 1024', 512, 540);

  return cvs;
}

export function drawCyberPulseCanvas(cvs: HTMLCanvasElement, time: number): HTMLCanvasElement {
  const w = cvs.width;
  const h = cvs.height;
  const ctx = cvs.getContext('2d')!;

  ctx.fillStyle = '#05070B';
  ctx.fillRect(0, 0, w, h);

  const gridStep = 64;
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.28)';
  ctx.lineWidth = 2;

  ctx.beginPath();
  for (let x = 0; x <= w; x += gridStep) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = 0; y <= h; y += gridStep) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();

  // Animated vertical sweep wave
  const waveY = (time * 260) % (h + 180) - 90;
  const grad = ctx.createLinearGradient(0, waveY - 90, 0, waveY + 90);
  grad.addColorStop(0, 'rgba(6, 182, 212, 0)');
  grad.addColorStop(0.5, 'rgba(6, 182, 212, 0.85)');
  grad.addColorStop(1, 'rgba(6, 182, 212, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, waveY - 90, w, 180);

  // Subtle horizontal pulse bar
  const waveX = ((time * 170) % (w + 140)) - 70;
  const hGrad = ctx.createLinearGradient(waveX - 70, 0, waveX + 70, 0);
  hGrad.addColorStop(0, 'rgba(244, 63, 94, 0)');
  hGrad.addColorStop(0.5, 'rgba(244, 63, 94, 0.45)');
  hGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(waveX - 70, 0, 140, h);

  // Border frame
  ctx.strokeStyle = '#06B6D4';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  return cvs;
}

export function createCyberPulseCanvas(time: number): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = 512;
  cvs.height = 512;
  return drawCyberPulseCanvas(cvs, time);
}

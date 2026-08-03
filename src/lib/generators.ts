import * as THREE from 'three';

export function createCheckerboardCanvas(): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = 1024;
  cvs.height = 1024;
  const ctx = cvs.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.fillStyle = 'black';
  for (let y = 0; y < 1024; y += 128) {
    for (let x = 0; x < 1024; x += 128) {
      if ((x / 128 + y / 128) % 2 === 1) {
        ctx.fillRect(x, y, 128, 128);
      }
    }
  }
  ctx.strokeStyle = '#00ffaa';
  ctx.lineWidth = 12;
  ctx.strokeRect(0, 0, 1024, 1024);

  ctx.fillStyle = '#00ffaa';
  ctx.font = 'bold 36px monospace';
  ctx.fillText('TOP-LEFT', 30, 60);
  ctx.fillText('TOP-RIGHT', 800, 60);
  ctx.fillText('BOTTOM-LEFT', 30, 990);
  ctx.fillText('BOTTOM-RIGHT', 760, 990);
  return cvs;
}

export function createSMPTEBarsCanvas(): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = 1920;
  cvs.height = 1080;
  const ctx = cvs.getContext('2d')!;

  const colors = [
    '#c0c0c0', '#c0c000', '#00c0c0', '#00c000',
    '#c000c0', '#c00000', '#0000c0'
  ];
  const barWidth = 1920 / 7;
  colors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(i * barWidth, 0, barWidth, 720);
  });

  // Lower section
  ctx.fillStyle = '#0000c0';
  ctx.fillRect(0, 720, barWidth, 180);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(barWidth, 720, barWidth, 180);
  ctx.fillStyle = '#c000c0';
  ctx.fillRect(barWidth * 2, 720, barWidth, 180);
  ctx.fillStyle = '#131313';
  ctx.fillRect(barWidth * 3, 720, barWidth, 180);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 900, 1920, 180);
  ctx.fillStyle = '#00ffaa';
  ctx.font = 'bold 42px monospace';
  ctx.fillText('SMPTE COLOR BARS - RESOLUME MAPPING TEST', 400, 980);

  return cvs;
}

export function createTargetAlignmentCanvas(): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = 1024;
  cvs.height = 1024;
  const ctx = cvs.getContext('2d')!;

  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, 1024, 1024);

  ctx.strokeStyle = '#00ffaa';
  ctx.lineWidth = 4;

  // Concentric circles
  for (let r = 100; r <= 500; r += 100) {
    ctx.beginPath();
    ctx.arc(512, 512, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crosshair
  ctx.beginPath();
  ctx.moveTo(512, 0); ctx.lineTo(512, 1024);
  ctx.moveTo(0, 512); ctx.lineTo(1024, 512);
  ctx.stroke();

  // Diagonal lines
  ctx.strokeStyle = 'rgba(0, 255, 170, 0.4)';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(1024, 1024);
  ctx.moveTo(1024, 0); ctx.lineTo(0, 1024);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PROJECTION ALIGNMENT', 512, 480);
  ctx.fillText('1024 x 1024', 512, 550);

  return cvs;
}

export function createCyberPulseCanvas(time: number): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = 1024;
  cvs.height = 1024;
  const ctx = cvs.getContext('2d')!;

  ctx.fillStyle = '#020208';
  ctx.fillRect(0, 0, 1024, 1024);

  const gridStep = 64;
  ctx.strokeStyle = 'rgba(0, 170, 255, 0.3)';
  ctx.lineWidth = 2;

  for (let x = 0; x <= 1024; x += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x, 1024);
    ctx.stroke();
  }
  for (let y = 0; y <= 1024; y += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, y); ctx.lineTo(1024, y);
    ctx.stroke();
  }

  // Animated sweep wave
  const waveY = (time * 300) % 1024;
  const grad = ctx.createLinearGradient(0, waveY - 80, 0, waveY + 80);
  grad.addColorStop(0, 'rgba(0, 255, 170, 0)');
  grad.addColorStop(0.5, 'rgba(0, 255, 170, 0.8)');
  grad.addColorStop(1, 'rgba(0, 255, 170, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, waveY - 80, 1024, 160);

  return cvs;
}

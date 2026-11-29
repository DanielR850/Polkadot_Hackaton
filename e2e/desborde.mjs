// ¿Hay botones cuyo texto se sale de su cuadro? Recorre la pantalla de juego (viva y muerta) y los
// diálogos principales en varios anchos de teléfono y lista cada botón con scrollWidth > clientWidth.
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5186;
const server = spawn(`node node_modules/vite/bin/vite.js --host 127.0.0.1 --port ${PORT} --strictPort`, { cwd: ROOT, shell: true });
await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('Vite')), 60000); server.stdout.on('data', (d) => { if (/ready in/.test(d.toString())) { clearTimeout(t); res(); } }); });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const PET = 'tamagotchi-polkadot-pet-v2';

// Devuelve los botones/etiquetas visibles cuyo contenido es más ancho o alto que su caja.
const overflowing = (page) => page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('button, [role="tab"], .mode-badge, .coin-pill, a.ghost, label.mint-card, .mint-card')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const wide = el.scrollWidth - el.clientWidth > 1 && !el.querySelector('.gift-badge');
    const tall = el.scrollHeight - el.clientHeight > 2 && !el.querySelector('.gift-badge');
    // Texto interno más ancho que el botón (aunque el botón no tenga overflow visible).
    let inner = false;
    for (const c of el.querySelectorAll('b, small')) {
      const cr = c.getBoundingClientRect();
      if (cr.width > 0 && (cr.right > r.right + 1 || cr.left < r.left - 1)) inner = true;
    }
    if (wide || tall || inner) out.push(`${(el.innerText || el.getAttribute('aria-label') || el.className).replace(/\s+/g, ' ').trim().slice(0, 40)} [${Math.round(r.width)}x${Math.round(r.height)} scroll ${el.scrollWidth}x${el.scrollHeight}]`);
  }
  return [...new Set(out)];
});

const WIDTHS = [320, 360, 390, 430, 768, 1100];
let total = 0;
for (const width of WIDTHS) {
  const page = await browser.newPage({ viewport: { width, height: 860 } });
  const now = Date.now();
  const alive = { version: 2, petId: 0, name: 'Ajolotito', bornAt: now - 3600_000, updatedAt: now, needs: { hunger: 80, thirst: 80, energy: 80, happiness: 80, cleanliness: 80 }, sleeping: false, diedAt: null, lifeHours: 7, peaceful: false, variant: null };
  const dead = { ...alive, diedAt: now - 1000 };
  const visit = async (label, prep) => {
    const bad = await overflowing(page);
    if (bad.length) { total += bad.length; console.log(`✗ ${width}px · ${label}:\n   ${bad.join('\n   ')}`); }
    else console.log(`✓ ${width}px · ${label}`);
  };
  for (const [name, pet] of [['viva', alive], ['muerta', dead]]) {
    await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [PET, JSON.stringify(pet)]);
    await page.goto(`http://127.0.0.1:${PORT}`);
    await page.waitForSelector('.game-screen:not([hidden])');
    await page.waitForTimeout(1500);
    await visit(`juego (${name})`);
    if (name === 'viva') {
      for (const text of ['Tienda', 'Accesorios', 'Mi espacio', 'Despensa', 'Trofeos', 'Billetera', 'Ranking', 'Menú']) {
        const b = page.locator('.game-screen button', { hasText: text }).first();
        if (await b.count() === 0) continue;
        await b.click({ force: true }).catch(() => {});
        await page.waitForTimeout(500);
        await visit(`diálogo ${text}`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
      }
    }
    await page.evaluate(() => localStorage.clear());
  }
  // Pantallas de inicio y selección.
  await page.addInitScript(() => localStorage.clear());
  await page.goto(`http://127.0.0.1:${PORT}`);
  await page.waitForTimeout(800);
  await visit('inicio');
  // Elegir mascota (cada especie, con sus colores y dificultades) y la pantalla de adopción.
  await page.fill('.start-screen input', 'Ajolotito');
  await page.locator('.start-screen form').evaluate((f) => f.requestSubmit());
  await page.waitForSelector('.select-form');
  for (const pet of [0, 1, 2, 3, 4]) {
    await page.locator(`input[name="pet"][value="${pet}"]`).check({ force: true }).catch(() => {});
    await page.waitForTimeout(250);
    await visit(`selección (mascota ${pet})`);
  }
  await page.click('.select-form button[type=submit]');
  await page.waitForSelector('.mint-screen:not([hidden])');
  await page.waitForTimeout(500);
  await visit('adopción');
  await page.close();
}
await browser.close();
spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
console.log(total === 0 ? '\nSin botones desbordados.' : `\n${total} botones con texto que se sale.`);
process.exit(total === 0 ? 0 : 1);

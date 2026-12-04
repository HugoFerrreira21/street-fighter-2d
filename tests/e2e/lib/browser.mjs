import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright';

// E2E_GPU=1 -> vrai GPU via D3D11 (Intel UHD, etc.) au lieu de SwiftShader (CPU).
// 5-20x plus rapide en rendu 3D ; utile quand la machine a un GPU integre/disponible.
const WEBGL2_ON_ARGS =
  process.env.E2E_GPU === '1'
    ? ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio']
    : [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--mute-audio',
      ];

const WEBGL2_OFF_ARGS = ['--disable-webgl', '--disable-webgl2', '--mute-audio'];

function findCachedChromiumExecutable() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const msPlaywright = path.join(localAppData, 'ms-playwright');
  if (!fs.existsSync(msPlaywright)) return null;

  const entries = fs.readdirSync(msPlaywright, { withFileTypes: true }).filter((d) => d.isDirectory());
  const fullBrowsers = entries
    .filter((d) => d.name.startsWith('chromium-'))
    .sort((a, b) => b.name.localeCompare(a.name));
  for (const dir of fullBrowsers) {
    const candidate = path.join(msPlaywright, dir.name, 'chrome-win64', 'chrome.exe');
    if (fs.existsSync(candidate)) return candidate;
  }

  const shells = entries
    .filter((d) => d.name.startsWith('chromium_headless_shell-'))
    .sort((a, b) => b.name.localeCompare(a.name));
  for (const dir of shells) {
    const candidate = path.join(msPlaywright, dir.name, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(candidate)) return candidate;
  }

  return null;
}

export async function launchChromium({ webgl2 = true } = {}) {
  const args = webgl2 ? WEBGL2_ON_ARGS : WEBGL2_OFF_ARGS;

  const defaultExec = chromium.executablePath();
  if (defaultExec && fs.existsSync(defaultExec)) {
    return chromium.launch({ headless: true, executablePath: defaultExec, args });
  }

  try {
    return await chromium.launch({ headless: true, channel: 'chrome', args });
  } catch {
    const cached = findCachedChromiumExecutable();
    if (cached) {
      return chromium.launch({ headless: true, executablePath: cached, args });
    }
    throw new Error(
      'Unable to locate Chromium or Google Chrome for Playwright. Run "npx playwright install chromium" or install Chrome.'
    );
  }
}

export async function openTrackedPage(
  browser,
  { viewport = { width: 1280, height: 720 }, deviceScaleFactor = 1, initScript = null, ignore404Urls = [] } = {}
) {
  const context = await browser.newContext({ viewport, deviceScaleFactor });
  if (typeof initScript === 'function' || typeof initScript === 'string') {
    await context.addInitScript(initScript);
  }
  const page = await context.newPage();

  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];
  const httpErrors = [];
  const webglContextLostEvents = [];

  await page.addInitScript(() => {
    window.__e2eWebglContextLost = 0;
    window.addEventListener(
      'webglcontextlost',
      () => {
        window.__e2eWebglContextLost += 1;
      },
      true
    );
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err?.stack || err?.message || String(err));
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('requestfailed', (req) => {
    const errText = req.failure()?.errorText || 'failed';
    // Un reload (ex: bouton retry WebGL) annule la navigation en cours : ERR_ABORTED
    // sur le document n'est pas une erreur applicative.
    if (errText.includes('ERR_ABORTED') && req.resourceType() === 'document') return;
    failedRequests.push(`${req.method()} ${req.url()} -> ${errText}`);
  });

  page.on('response', (res) => {
    if (res.status() >= 400) {
      const url = res.url();
      const ignored = ignore404Urls.some((pattern) => url.includes(pattern));
      if (!ignored) {
        httpErrors.push(`${res.status()} ${url}`);
      }
    }
  });

  return {
    context,
    page,
    pageErrors,
    consoleErrors,
    failedRequests,
    httpErrors,
    async assertNoRuntimeErrors({ allowConsoleSubstrings = [] } = {}) {
      const lostCount = await page.evaluate(() => Number(window.__e2eWebglContextLost || 0)).catch(() => 0);
      if (lostCount > 0) {
        webglContextLostEvents.push(`webglcontextlost fired ${lostCount} time(s)`);
      }

      const filteredConsole = consoleErrors.filter(
        (txt) => !allowConsoleSubstrings.some((sub) => txt.includes(sub))
      );

      const problems = [];
      if (pageErrors.length) problems.push(`pageerror: ${pageErrors.join(' | ')}`);
      if (filteredConsole.length) problems.push(`console.error: ${filteredConsole.join(' | ')}`);
      if (failedRequests.length) problems.push(`requestfailed: ${failedRequests.join(' | ')}`);
      if (httpErrors.length) problems.push(`HTTP >=400: ${httpErrors.join(' | ')}`);
      if (webglContextLostEvents.length) problems.push(`WebGL: ${webglContextLostEvents.join(' | ')}`);

      if (problems.length > 0) {
        throw new Error(`Runtime errors detected:\n  - ${problems.join('\n  - ')}`);
      }
    },
    async close() {
      await context.close();
    },
  };
}

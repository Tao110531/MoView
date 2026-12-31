// Shared, path-independent setup for the browser regression scripts.
// Set CHROME_PATH if Chrome is installed in a non-standard location.
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
export const SITE_URL = pathToFileURL(path.join(ROOT, 'mol3d', 'index.html')).href;
export const ARTIFACTS = path.join(HERE, 'artifacts');
export const artifact = name => path.join(ARTIFACTS, name);
mkdirSync(ARTIFACTS, { recursive: true });

export function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Google/Chrome/Application/chrome.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  const found = candidates.find(p => existsSync(p));
  if (!found) throw new Error('找不到 Chrome。请先安装 Chrome，或把环境变量 CHROME_PATH 设置为 Chrome 可执行文件的完整路径。');
  return found;
}

// Software WebGL makes the 3D checks usable on headless machines without a GPU.
export async function launchBrowser() {
  return chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist']
  });
}

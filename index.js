#!/usr/bin/env node

import { chromium } from 'playwright';
import { join } from 'path';
import { homedir } from 'os';
import { execSync, spawn } from 'child_process';
import { unlinkSync, existsSync } from 'fs';

const REMOTE_DEBUGGING_PORT = 9222;

function killExistingChromeProcesses(userDataDir) {
  try {
    const result = execSync(
      `ps aux | grep -i chrome | grep "${userDataDir}" | grep -v grep | awk '{print $2}'`,
      { encoding: 'utf-8' }
    );
    const pids = result.trim().split('\n').filter(Boolean);

    for (const pid of pids) {
      try {
        process.kill(parseInt(pid), 'SIGTERM');
        console.log(`Killed existing Chrome process: ${pid}`);
      } catch (e) {
        // Process may have already exited
      }
    }

    if (pids.length > 0) {
      execSync('sleep 1');
    }
  } catch (e) {
    // No matching processes found
  }

  const lockFile = join(userDataDir, 'SingletonLock');
  if (existsSync(lockFile)) {
    try {
      unlinkSync(lockFile);
      console.log('Removed stale SingletonLock file');
    } catch (e) {
      // May fail if actually in use
    }
  }
}

async function main() {
  const userDataDir = join(homedir(), '.writingmode-profile');

  killExistingChromeProcesses(userDataDir);

  // Launch Chrome in app mode (chromeless) with remote debugging
  const chromeProcess = spawn(
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    [
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${REMOTE_DEBUGGING_PORT}`,
      '--app=https://docs.new',
      '--start-fullscreen',
      '--no-first-run',
      '--no-default-browser-check',
    ],
    { detached: true, stdio: 'ignore' }
  );
  chromeProcess.unref();

  // Wait for Chrome to start
  await new Promise(resolve => setTimeout(resolve, 3000));

  // Connect to Chrome via CDP
  const browser = await chromium.connectOverCDP(`http://localhost:${REMOTE_DEBUGGING_PORT}`);
  const context = browser.contexts()[0];
  const page = context.pages()[0];

  // Wait for page to fully load
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  // Click "Hide tabs and outlines" button to dismiss the sidebar
  try {
    await page.click('[aria-label="Hide tabs and outlines"]', { timeout: 5000 });
    console.log('Hid tabs and outlines');
  } catch (e) {
    console.log('Could not find hide button:', e.message);
  }

  console.log('Writing mode active. Press Ctrl+C to exit.');
}

main().catch(console.error);

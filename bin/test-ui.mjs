#!/usr/bin/env node
/**
 * Test script for DSH UI using Playwright
 */

import { chromium } from 'playwright';

async function testContextRing() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  // Collect console errors
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  console.log('Navigating to TEST server...');
  await page.goto('http://localhost:3081', { waitUntil: 'networkidle', timeout: 30000 });

  console.log('Page loaded. Waiting for React...');
  await page.waitForTimeout(3000);

  // Take initial screenshot
  await page.screenshot({ path: '/mnt/WorkDisk/Workplace/dsh-orchestration/state/test-initial.png', fullPage: false });
  console.log('✅ Initial screenshot saved');

  // Look for context ring
  const contextRing = await page.$('button[aria-label*="Context"]');
  if (contextRing) {
    console.log('✅ Context ring found');

    // Test hover
    await contextRing.hover();
    await page.waitForTimeout(500);
    await page.screenshot({ path: '/mnt/WorkDisk/Workplace/dsh-orchestration/state/test-hover.png', fullPage: false });
    console.log('✅ Hover panel captured');

    // Move mouse away to close panel
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);

    // Test click
    await contextRing.click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: '/mnt/WorkDisk/Workplace/dsh-orchestration/state/test-click.png', fullPage: false });
    console.log('✅ Click captured');

    // Check if view changed
    const trajectoryVisible = await page.$('[data-trajectory-context-summary]');
    if (trajectoryVisible) {
      console.log('✅ Trajectory view is visible');
    } else {
      console.log('ℹ️ Trajectory view not detected (may need different selector)');
    }
  } else {
    console.log('❌ Context ring not found');
    // Take screenshot to debug
    await page.screenshot({ path: '/mnt/WorkDisk/Workplace/dsh-orchestration/state/test-no-ring.png', fullPage: false });
  }

  if (errors.length > 0) {
    console.log('\nConsole errors:');
    errors.forEach(e => console.log(`  - ${e}`));
  } else {
    console.log('✅ No console errors');
  }

  await browser.close();
  console.log('\nTest complete');
}

testContextRing().catch(console.error);

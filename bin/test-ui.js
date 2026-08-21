#!/usr/bin/env node
/**
 * Test script for DSH UI using Playwright MCP
 */

const { chromium } = require('playwright');

async function testContextRing() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  console.log('Navigating to TEST server...');
  await page.goto('http://localhost:3081', { waitUntil: 'networkidle', timeout: 30000 });

  console.log('Page loaded. Taking screenshot...');
  await page.screenshot({ path: '/mnt/WorkDisk/Workplace/dsh-orchestration/state/test-initial.png' });

  // Check for console errors
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  // Wait a bit for any errors
  await page.waitForTimeout(2000);

  // Look for context ring
  const contextRing = await page.$('button[aria-label*="Context"]');
  if (contextRing) {
    console.log('✅ Context ring found');

    // Test hover
    await contextRing.hover();
    await page.waitForTimeout(500);
    await page.screenshot({ path: '/mnt/WorkDisk/Workplace/dsh-orchestration/state/test-hover.png' });
    console.log('✅ Hover panel captured');

    // Test click
    await contextRing.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: '/mnt/WorkDisk/Workplace/dsh-orchestration/state/test-click.png' });
    console.log('✅ Click captured');

    // Check URL or view state
    const currentUrl = page.url();
    console.log(`Current URL: ${currentUrl}`);
  } else {
    console.log('❌ Context ring not found');
  }

  if (errors.length > 0) {
    console.log('Console errors:', errors);
  }

  await browser.close();
  console.log('Test complete');
}

testContextRing().catch(console.error);

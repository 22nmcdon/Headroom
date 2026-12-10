// A face on a phone, one half at a time.
//
// Under 600px the face is its displays or its knobs, switched by a row the
// shell puts under the title strip, with the face's own reading beside the
// switch so the half you are not looking at still says what a change did.
// The four busiest faces show their knob groups one tab at a time.
//
// What this holds:
//   * every face is sorted into the two halves - a part with a picture and
//     no knob is display, anything else is knobs - and the switch shows one
//     and hides the other, with nothing wider than the screen either way;
//   * the reading beside the switch is the face's own, never empty;
//   * the half chosen is remembered per tool;
//   * the tabbed faces show one group at a time, and a gold dot marks a
//     group holding a knob that has been moved;
//   * above 600px none of it is there: no switch, no tabs, every group.

import { open } from './harness.mjs';

export const name = 'halves';

const TABBED = ['reverb', 'delay', 'saturation', 'panning'];

export async function check({ browser, at, say }) {
  const problems = [];
  const { page, noise } = await open(browser, at, { width: 390, height: 844, view: 'tools' });

  const ids = await page.evaluate(async () => (await import('./src/learn/bench/registry.js')).TOOL_IDS);

  const look = () => page.evaluate(() => {
    // Laid out at all: a button inside a hidden strip still has a display of its own.
    const shown = (el) => !!el && el.getClientRects().length > 0;
    const plugin = document.querySelector('#surface .plugin');
    const parts = [...(plugin?.children ?? [])]
      .filter((el) => !el.matches('.plugin-head, #faceView'))
      .map((el) => ({ name: el.className.split(' ')[0], part: el.dataset.part ?? null, shown: shown(el) }));
    return {
      view: document.querySelector('#surface').dataset.view,
      row: shown(document.querySelector('#surface .plugin > #faceView')),
      parts,
      reading: document.querySelector('#faceView .face-view-read')?.textContent.trim() ?? '',
      tabs: [...document.querySelectorAll('#surface .knob-tabs [data-tab]')]
        .filter(shown).map((tab) => tab.dataset.tab),
      groupsShown: [...document.querySelectorAll('#surface .is-tabbed > .knob-group')].filter(shown).length,
      wider: document.documentElement.scrollWidth > innerWidth,
    };
  });

  for (const id of ids) {
    await page.goto(`${at}#/tools/${id}/work/easy`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));

    for (const view of ['knobs', 'display']) {
      await page.click(`#faceView [data-face-view="${view}"]`);
      await page.waitForTimeout(120);
      const seen = await look();
      const where = `${id}, ${view}`;

      if (!seen.row) problems.push(`${where}: no Display | Knobs row under the title strip`);
      if (seen.view !== view) problems.push(`${where}: pressed, and the face is on ${seen.view}`);
      if (seen.wider) problems.push(`${where}: the page is wider than the phone`);
      if (!seen.reading) problems.push(`${where}: nothing beside the switch to read`);

      const untagged = seen.parts.filter((p) => !p.part).map((p) => p.name);
      if (untagged.length) problems.push(`${where}: not sorted into either half: ${untagged.join(', ')}`);
      if (!seen.parts.some((p) => p.part === 'display')) problems.push(`${id}: has no display half`);
      if (!seen.parts.some((p) => p.part === 'knobs')) problems.push(`${id}: has no knobs half`);
      for (const p of seen.parts) {
        if (p.part && p.shown !== (p.part === view)) {
          problems.push(`${where}: ${p.name} (${p.part}) is ${p.shown ? 'showing' : 'hidden'}`);
        }
      }

      if (view === 'knobs' && TABBED.includes(id)) {
        if (seen.tabs.length < 2) problems.push(`${id}: no group tabs on a phone`);
        if (seen.groupsShown !== 1) problems.push(`${id}: ${seen.groupsShown} groups showing at once, not one`);
      }
      if (view === 'knobs' && !TABBED.includes(id) && seen.tabs.length) {
        problems.push(`${id}: has tabs, and only the four busiest faces should`);
      }
      if (view === 'knobs') say(`${id.padEnd(12)} ${seen.tabs.join(' · ') || '(flat)'}  ·  "${seen.reading.slice(0, 40)}"`);
    }
  }

  /* --- remembered per tool ------------------------------------------------- */

  await page.goto(`${at}#/tools/reverb/work/easy`, { waitUntil: 'networkidle' });
  await page.click('#faceView [data-face-view="knobs"]');
  await page.goto(`${at}#/tools/panning/work/easy`, { waitUntil: 'networkidle' });
  await page.click('#faceView [data-face-view="display"]');
  await page.goto(`${at}#/tools/reverb/work/easy`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  if ((await look()).view !== 'knobs') problems.push('the reverb took the stereo plugin\'s half, not its own');
  await page.goto(`${at}#/tools/panning/work/easy`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  if ((await look()).view !== 'display') problems.push('the stereo plugin forgot it was on its display');

  /* --- a moved knob marks its tab ------------------------------------------ */

  await page.click('#faceView [data-face-view="knobs"]');
  await page.click('#surface .knob-tabs [data-tab="Bottom"]');
  await page.focus('#image-monoBelow');
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowRight');
  await page.click('#surface .knob-tabs [data-tab="Width"]');
  await page.waitForTimeout(150);
  const dots = await page.evaluate(() => [...document.querySelectorAll('#surface .knob-tabs .is-moved')]
    .map((tab) => tab.dataset.tab));
  if (dots.join() !== 'Bottom') problems.push(`moved the bottom's knob, and the dots are on "${dots.join(', ') || 'nothing'}"`);

  /* --- and none of it on a wide screen ------------------------------------- */

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(300);
  const wide = await look();
  if (wide.row) problems.push('above 600px the Display | Knobs row is still there');
  if (wide.tabs.length) problems.push('above 600px the group tabs are still there');
  if (wide.parts.some((p) => !p.shown)) problems.push('above 600px part of the face is hidden');
  const all = await page.evaluate(() => [...document.querySelectorAll('#surface .knob-group')]
    .every((group) => getComputedStyle(group).display !== 'none'));
  if (!all) problems.push('above 600px a knob group is hidden');

  problems.push(...noise);
  await page.close();
  return problems;
}

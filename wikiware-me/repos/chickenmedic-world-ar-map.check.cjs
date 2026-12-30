// What the globe must still do after a change: draw, open its menu, and tell something about a country that is pressed.
const assert = require('node:assert');
module.exports = async (page) => {
  const app = page.frameLocator('#app'), popup = app.locator('#country-popup');
  assert(!(await app.getByText('WAITING FOR SURFACE').isVisible()), 'it waits for a camera that is not here');
  await app.getByText('☰ Options').click();
  for (const words of [/Countries: ON/, /Solar System: /, /Explorer: /]) await app.getByRole('button', { name: words }).waitFor();
  await app.getByText('☰ Options').click();
  const stage = await page.locator('#stage').boundingBox();
  // Brazil at the start; elsewhere after a change of the view.
  for (const y of [0.65, 0.5, 0.58, 0.42, 0.72]) for (const x of [25, 0, -25, 60, -60]) {
    const at = [stage.x + stage.width / 2 + x, stage.y + stage.height * y];
    if (page.viewportSize().width < 600) await page.touchscreen.tap(...at); else await page.mouse.click(...at);
    await page.waitForTimeout(250);
    if (await popup.isVisible() && /Capital/.test(await popup.innerText())) return;
  }
  assert.fail('no country answers a press');
};

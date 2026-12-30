// What the tree editor must still do after a change: add a file with the keyboard, take it back, and write the tree out.
const assert = require('node:assert');
module.exports = async (page) => {
  const app = page.frameLocator('#app'), panel = app.frameLocator('#views iframe');
  await panel.locator('.node').nth(1).click();
  await panel.locator('#tree').press('Tab');
  await panel.locator('.node input').fill('check.txt');
  await panel.locator('.node input').press('Enter');
  await panel.getByText('check.txt', { exact: true }).waitFor();
  await panel.locator('#tree').press('Control+z');
  await panel.locator('#exportMdBtn').click();
  const text = await app.locator('#views textarea').inputValue();
  assert(text.startsWith('.bakery-site\n') && text.includes('└── '), text);
};

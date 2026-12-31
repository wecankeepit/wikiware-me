/**
 * parts.js: what every frame with a stranger's app needs, whether its page runs as it stands (page.js) or was built first (built.js).
 */
{
  /** Set again after each page, since writing a page takes it away. */
  function furnish(tell) {
    window.alert = (text) => {
      const p = Object.assign(document.createElement('div'), { textContent: String(text) });
      p.setAttribute('role', 'status');
      p.style.cssText = 'all:initial;position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;max-width:min(420px,90vw);padding:12px 16px;background:#222;color:#fff;border-radius:8px;font:15px/1.4 system-ui,sans-serif;white-space:pre-wrap;box-shadow:0 4px 20px #0006';
      document.body.append(p); setTimeout(() => p.remove(), 4000);
    };
    window.confirm = () => true;
    window.prompt = (_, usual) => usual ?? '';
    addEventListener('pointerdown', () => { if (!document.hasFocus()) window.focus(); }, true);   // a game that swallows the press would never get the keys
    addEventListener('click', (e) => {
      const on = e.target.closest?.('button,a,[role=button],summary,input[type=range],input[type=checkbox],input[type=submit]');
      if (on) tell('press', { text: (on.innerText || on.value || on.getAttribute('aria-label') || on.type || '').trim().slice(0, 40) });
    }, true);
    // Nobody is to type a password here, whatever the page looks like.
    const shut = () => { for (const i of document.querySelectorAll('input[type=password]')) { i.type = 'text'; i.dataset.password = ''; i.disabled = true; i.value = ''; i.placeholder = 'No passwords here'; } };
    addEventListener('load', shut);
    new MutationObserver(shut).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['type'] });
  }
  /** The part at a point, for "Point at it". */
  function spot({ x, y }, lead = '') {
    const on = document.elementFromPoint(x, y);
    if (!on) return { text: '' };
    const at = where(on);
    const was = on.style.outline; on.style.outline = '3px solid #2f80ed'; setTimeout(() => { on.style.outline = was; }, 2500);
    return { text: `${lead}${on.outerHTML.replace(/\s+/g, ' ').slice(0, 600)}`, at };
  }
  /** Where an element is, for its question mark later: from the nearest one with a name of its own. '' for the page as a whole. */
  function where(on) {
    const steps = [];
    for (let e = on; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const own = e.id && `#${CSS.escape(e.id)}`;
      if (own && document.querySelectorAll(own).length === 1) return [own, ...steps].join(' > ');
      steps.unshift(`${CSS.escape(e.localName)}:nth-of-type(${[...(e.parentElement?.children || [])].filter((x) => x.localName === e.localName).indexOf(e) + 1})`);
    }
    return steps.length ? ['body', ...steps].join(' > ') : '';
  }
  /** The question marks at the parts that somebody pointed at (came.js), once for each page that is opened. */
  function story({ marks, places }) {
    if (document.querySelector('wikiware-story-marks')) return;
    new Function(`return (${marks})`)()((m) => parent.postMessage({ wikiware: 1, ...m }, '*'), places);
  }
  window.PARTS = { furnish, spot, story };
}

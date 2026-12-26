import '../transport/wifi/pair.css';
import { escape } from '../games/naval/fleet/ui/visuals';

/** A question in the look of the other Wi-Fi windows instead of the grey box of the browser. */
export function sure(title: string, text: string, yes: string) {
  const d = document.createElement('dialog');
  d.className = 'll-pair';
  d.setAttribute('aria-labelledby', 'll-sure-title');
  d.innerHTML = `<h2 id="ll-sure-title">${escape(title)}</h2><p>${escape(text)}</p>
    <div class="ll-pair-actions"><button data-no>Cancel</button><button data-yes class="grave">${escape(yes)}</button></div>`;
  document.body.append(d);
  d.showModal();
  return new Promise<boolean>((resolve) => {
    d.onclose = () => {
      d.remove();
      resolve(d.returnValue === 'yes');
    };
    d.onclick = (e) => {
      const b = (e.target as Element).closest('button');
      const r = d.getBoundingClientRect();
      const beside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (b) d.close(b.hasAttribute('data-yes') ? 'yes' : '');
      else if (beside) d.close();
    };
  });
}

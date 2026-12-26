import '../transport/wifi/pair.css';
import { escape } from '../games/naval/fleet/ui/visuals';

/** A question in the look of the other Wi-Fi windows instead of the grey box of the browser.
 * Resolves to the dialog when the player agrees. */
function question(title: string, body: string, yes: string, grave = false) {
  const d = document.createElement('dialog');
  d.className = 'll-pair';
  d.setAttribute('aria-labelledby', 'll-sure-title');
  d.innerHTML = `<h2 id="ll-sure-title">${escape(title)}</h2>${body}
    <div class="ll-pair-actions"><button data-no>Cancel</button><button data-yes${grave ? ' class="grave"' : ''}>${escape(yes)}</button></div>`;
  document.body.append(d);
  d.showModal();
  return new Promise<HTMLDialogElement | undefined>((resolve) => {
    d.onclose = () => {
      d.remove();
      resolve(d.returnValue === 'yes' ? d : undefined);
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
export const sure = async (title: string, text: string, yes: string) =>
  !!(await question(title, `<p>${escape(text)}</p>`, yes, true));
/** Asks for a name. Undefined if the player changed their mind. */
export async function askName(title: string, value: string, max: number) {
  const answer = question(
    title,
    `<input aria-label="${escape(title)}" maxlength="${max}" autocomplete="off" enterkeyhint="done" value="${escape(value)}">`,
    'Save',
  );
  const d = document.body.lastElementChild as HTMLDialogElement;
  const input = d.querySelector('input')!;
  input.focus();
  input.select();
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) d.close('yes');
  };
  return (await answer) && input.value.trim();
}

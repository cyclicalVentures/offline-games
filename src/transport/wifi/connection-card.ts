const phone = (x: number, tilt: number, fill: string) =>
  `<g transform="translate(${x} 52) rotate(${tilt})"><rect x="-19" y="-34" width="38" height="68" rx="7" fill="#0a1824" stroke="#b6cce7" stroke-width="2.5"/><rect x="-14" y="-27" width="28" height="52" rx="2" fill="${fill}"/><path d="M-5 29.5h10" stroke="#b6cce7" stroke-width="2.5" stroke-linecap="round"/></g>`;
const together = `<svg class="mend-art" viewBox="0 0 132 104" aria-hidden="true">${phone(29, -7, '#2c6f8e')}${phone(103, 7, '#2f8f74')}
  <g fill="none" stroke="#ffcd51" stroke-width="3.5" stroke-linecap="round"><path class="wave" d="M57 41q5 11 0 22"/><path class="wave" d="M66 36q8 16 0 32"/><path class="wave" d="M75 41q5 11 0 22"/></g></svg>`;
const check = `<svg class="mend-art" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" fill="#66f4c0"/><path d="m13 23 6 6 12-14" fill="none" stroke="#08241c" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const microphone = `<svg viewBox="0 0 15 18" aria-hidden="true"><rect x="4.5" y="1" width="6" height="10" rx="3" fill="currentColor"/><path d="M1.5 8.5a6 6 0 0 0 12 0M7.5 14.5V17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

export const micNotice = (on: boolean) =>
  `<div class="mic${on ? ' on' : ''}">${microphone}${on ? 'Microphone on. Nothing is recorded.' : 'Microphone off'}</div>`;

/** One frame for finding a new phone, pairing again and recovering a lost link.
 * The caller supplies trusted markup and escapes any player-provided names. */
export function connectionCard({
  title,
  body,
  cancel,
  actions,
  done,
}: {
  title: string;
  body: string;
  cancel?: string;
  actions?: string;
  done?: boolean;
}) {
  return `<div class="mend-card" data-connection-card>
    ${done ? check : together}
    <div class="connection-copy">
      <div class="dialog-heading"><h2${cancel ? ' id="ll-pair-title"' : ''}>${title}</h2>${cancel ?? ''}</div>
      ${body}
    </div>
    ${actions ? `<div class="choices">${actions}</div>` : ''}
  </div>`;
}

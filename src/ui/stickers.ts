import { CanvasTextMetrics } from 'pixi.js';
import { STAMPS } from '../model/types';
import { closePopover, html, openDialog } from './dom';
import { icon } from './icons';

function catalogEmojis(): Set<string> {
  const emojis = new Set(STAMPS);
  // Show faces first, followed by the other symbols recognized by the browser.
  for (const [start, end] of [[0x1f600, 0x1f64f], [0xa9, 0x1faff]]) {
    for (let cp = start; cp <= end; cp++) {
      const char = String.fromCodePoint(cp);
      if (/\p{Emoji}/u.test(char) && !/\p{Regional_Indicator}/u.test(char)) {
        emojis.add(/\p{Emoji_Presentation}/u.test(char) ? char : char + '\ufe0f');
      }
    }
  }
  return emojis;
}

export function pickSticker(root: HTMLElement, current: string, choose: (emoji: string) => void): void {
  closePopover();
  const dialog = html(`<div class="dialog stickers" role="dialog" aria-label="Sticker"><header><h2>Sticker</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header>
    <form class="body form"><label for="sticker-emoji">Weitere Emojis</label>
    <input id="sticker-emoji" class="field" placeholder="Emoji eingeben" required maxlength="64">
    <div class="actions"><button class="btn-primary">Übernehmen</button></div><div class="emoji-grid"></div></form></div>`);
  const close = openDialog(root, dialog);
  dialog.querySelector('button')!.onclick = close;
  const apply = (emoji: string) => { close(); choose(emoji); };
  const grid = dialog.querySelector<HTMLElement>('.emoji-grid')!;
  grid.innerHTML = [...catalogEmojis()].map(emoji =>
    `<button type="button" class="emoji-btn" aria-pressed="${current === emoji}">${emoji}</button>`
  ).join('');
  grid.onclick = event => {
    const button = (event.target as Element).closest('button');
    if (button) apply(button.textContent!);
  };
  const input = dialog.querySelector('input')!;
  input.oninput = () => input.setCustomValidity('');
  dialog.querySelector('form')!.onsubmit = event => {
    event.preventDefault();
    const emoji = input.value.trim();
    if (CanvasTextMetrics.graphemeSegmenter(emoji).length === 1 && /[\p{Extended_Pictographic}\p{Emoji_Presentation}\u20e3]/u.test(emoji)) apply(emoji);
    else {
      input.setCustomValidity('Bitte ein einzelnes Emoji eingeben.');
      input.reportValidity();
    }
  };
}

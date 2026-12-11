import { loadSignaling, saveSignaling, DEFAULT_SIGNALING } from '../collab/collab';
import { formatHash, parseRoomCode, PEER_COLORS, roomCode, saveUser } from '../collab/session';
import { anchorOf, esc, html, openDialog, openPopover, toast } from './dom';
import type { Ctx } from './ctx';
import { icon } from './icons';

/** Kopiert Text; Rückgabe, ob es geklappt hat (die Aufrufer verlassen sich darauf). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    if (!ok) {
      toast('Kopieren nicht möglich');
      return false;
    }
  }
  toast('Kopiert');
  return true;
}

/** Dialog beim ersten Öffnen eines fremden Links: erst fragen, dann verbinden. */
export function openSharedBoard(ctx: Ctx): void {
  const el = html(`<div class="dialog privacy" role="dialog" aria-label="Geteiltes Board"><header><h2>Geteiltes Board</h2>
    <button type="button" class="btn-icon" aria-label="Schließen">${icon('x')}</button></header><div class="body">
    <p>Dieses Board wurde mit dir geteilt. Zum gemeinsamen Arbeiten verbindet sich dein Browser mit einem Vermittlungsdienst; dabei sehen dieser, die STUN-Server von Google und Twilio und die anderen Teilnehmer deine IP-Adresse.</p>
    <div class="actions"><button type="button" class="btn-secondary" data-local>Nur lokal</button><button type="button" class="btn-primary" data-go>Live verbinden</button></div>
    </div></div>`);
  const close = openDialog(ctx.root, el);
  el.querySelector<HTMLButtonElement>('header button')!.onclick = close;
  el.querySelector<HTMLButtonElement>('[data-local]')!.onclick = close;
  el.querySelector<HTMLButtonElement>('[data-go]')!.onclick = () => {
    ctx.collab.setLive(true);
    close();
  };
}

// ---------- Teilen ----------

export function openShare(ctx: Ctx, anchor?: HTMLElement): void {
  const { collab, session, user } = ctx;
  const local = location.protocol === 'file:';
  const link = location.href.split('#')[0] + formatHash(session);
  const el = html(`<div class="popover panel share" role="dialog" aria-label="Teilen">
    <h3>Board teilen</h3>
    <p>${local
      ? 'Diese Datei ist lokal geöffnet. Schicke die Datei und den Raum-Code: Wer beides hat, arbeitet live mit.'
      : 'Wer den Link hat, kann live mitarbeiten. Die Verbindung läuft direkt zwischen den Browsern und ist Ende-zu-Ende verschlüsselt.'}</p>
    <p class="small" data-privacy>Beim Live-Teilen sehen der Vermittlungsdienst, die STUN-Server von Google und Twilio und die anderen Teilnehmer deine IP-Adresse. Inhalte bleiben Ende-zu-Ende verschlüsselt.</p>
    <div class="row"><input class="field" readonly value="${esc(local ? roomCode(session) : link)}" aria-label="${local ? 'Raum-Code' : 'Link'}">
      <button type="button" class="btn-primary" data-copy>${icon('link', 'sm')}Kopieren</button></div>
    <div class="peers-line hint">${icon('wifi', 'sm')}<span></span><button type="button" class="btn-secondary" data-live>Live schalten</button></div>
    <div class="sep"></div>
    <label class="label-sm">Dein Name</label>
    <div class="row"><input class="field" data-name maxlength="32" value="${esc(user.name)}" aria-label="Dein Name"></div>
    <div class="color-row" role="radiogroup" aria-label="Deine Farbe"></div>
    <details><summary>Erweitert</summary>
      <div class="adv">
        <label class="label-sm">Anderem Raum beitreten</label>
        <div class="row"><input class="field" data-join placeholder="Link oder Raum-Code"><button type="button" class="btn-secondary" data-join-go>Beitreten</button></div>
        <label class="label-sm">Ohne Vermittlungsdienst verbinden</label>
        <p class="small">Einladung erzeugen, per Chat schicken, Antwort zurück einfügen.</p>
        <div class="row"><button type="button" class="btn-secondary" data-offer>Einladung erstellen</button><button type="button" class="btn-secondary" data-accept>Einladung annehmen</button></div>
        <div class="manual"></div>
        <label class="label-sm">Vermittlungsdienste (Signaling)</label>
        <textarea class="field" data-sig rows="2" spellcheck="false"></textarea>
        <div class="row"><button type="button" class="btn-secondary" data-sig-save>Übernehmen</button><button type="button" class="btn-ghost" data-sig-reset>Standard</button></div>
      </div>
    </details>
  </div>`);
  const peersLine = el.querySelector<HTMLElement>('.peers-line span')!;
  const liveBtn = el.querySelector<HTMLButtonElement>('[data-live]')!;
  const updatePeers = () => {
    const n = collab.peers().length;
    const st = collab.status();
    peersLine.textContent = n > 0 ? `${n} ${n === 1 ? 'Person' : 'Personen'} verbunden` : !collab.live && !collab.manual.size ? 'Live aus – nur in diesem Browser' : st === 'unreachable' ? 'Vermittlung nicht erreichbar' : st === 'connecting' ? 'Warte auf andere …' : 'Offline – Änderungen werden gespeichert und später abgeglichen';
    liveBtn.textContent = collab.live ? 'Live beenden' : 'Live schalten';
    liveBtn.className = collab.live ? 'btn-ghost' : 'btn-secondary';
  };
  updatePeers();
  const off = collab.onChange(updatePeers);
  liveBtn.onclick = () => {
    collab.setLive(!collab.live);
    updatePeers();
  };
  el.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = async () => {
    if (!(await copyText(local ? roomCode(session) : link))) return;
    if (!collab.live) {
      collab.setLive(true);
      toast('Live-Zusammenarbeit ist an');
      updatePeers();
    }
  };

  const name = el.querySelector<HTMLInputElement>('[data-name]')!;
  name.addEventListener('input', () => {
    user.name = name.value.trim() || user.name;
    saveUser(user);
    collab.setUser(user);
    ctx.app.me.name = user.name;
  });
  const colors = el.querySelector<HTMLElement>('.color-row')!;
  for (const c of PEER_COLORS) {
    const b = html<HTMLButtonElement>(`<button type="button" class="swatch" role="radio" aria-pressed="${c === user.color}" aria-label="Farbe ${c}"><i style="--c:${c}"></i></button>`);
    b.onclick = () => {
      user.color = c;
      saveUser(user);
      collab.setUser(user);
      ctx.app.me.color = c;
      colors.querySelectorAll('.swatch').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    };
    colors.append(b);
  }

  const join = el.querySelector<HTMLInputElement>('[data-join]')!;
  el.querySelector<HTMLButtonElement>('[data-join-go]')!.onclick = () => {
    const s = parseRoomCode(join.value);
    if (!s) return toast('Link oder Code nicht erkannt');
    location.hash = formatHash(s);
  };

  const manual = el.querySelector<HTMLElement>('.manual')!;
  const codeBox = (label: string, value: string) => {
    const box = html(`<div class="code-box"><label class="label-sm">${esc(label)}</label><textarea class="field" readonly rows="3"></textarea>
      <button type="button" class="btn-secondary">${icon('copy', 'sm')}Kopieren</button></div>`);
    box.querySelector('textarea')!.value = value;
    box.querySelector('button')!.onclick = () => copyText(value);
    return box;
  };
  const inputBox = (label: string, btn: string, go: (v: string) => Promise<void>) => {
    const box = html(`<div class="code-box"><label class="label-sm">${esc(label)}</label><textarea class="field" rows="3" spellcheck="false"></textarea>
      <button type="button" class="btn-primary">${esc(btn)}</button></div>`);
    const ta = box.querySelector('textarea')!;
    box.querySelector('button')!.onclick = async () => {
      try {
        await go(ta.value.trim());
      } catch (e) {
        toast(`Das hat nicht geklappt: ${(e as Error).message}`);
      }
    };
    return box;
  };
  el.querySelector<HTMLButtonElement>('[data-offer]')!.onclick = async () => {
    manual.innerHTML = '<p class="small">Erzeuge Einladung …</p>';
    const peer = collab.createManual();
    peer.onOpen = () => toast('Direkt verbunden');
    const offer = await peer.createOffer();
    manual.innerHTML = '';
    manual.append(codeBox('1. Einladung schicken', offer), inputBox('2. Antwort einfügen', 'Verbinden', async v => {
      await peer.acceptAnswer(v);
      manual.innerHTML = '<p class="small">Verbinde …</p>';
    }));
  };
  el.querySelector<HTMLButtonElement>('[data-accept]')!.onclick = () => {
    manual.innerHTML = '';
    const peer = collab.createManual();
    peer.onOpen = () => toast('Direkt verbunden');
    manual.append(inputBox('1. Einladung einfügen', 'Antwort erzeugen', async v => {
      const answer = await peer.acceptOffer(v);
      manual.innerHTML = '';
      manual.append(codeBox('2. Antwort zurückschicken', answer));
    }));
  };

  const sig = el.querySelector<HTMLTextAreaElement>('[data-sig]')!;
  sig.value = loadSignaling().join('\n');
  el.querySelector<HTMLButtonElement>('[data-sig-save]')!.onclick = () => {
    const list = sig.value.split(/\s+/).filter(s => /^wss?:\/\//.test(s));
    saveSignaling(list);
    collab.reconnect(list);
    toast(list.length ? 'Vermittlungsdienste übernommen' : 'Ohne Vermittlungsdienst – nur direkte Verbindungen');
  };
  el.querySelector<HTMLButtonElement>('[data-sig-reset]')!.onclick = () => {
    sig.value = DEFAULT_SIGNALING.join('\n');
  };

  openPopover(ctx.root, el, anchor ?? anchorOf(ctx, '[data-share]'), { side: 'bottom', align: 'end', onClose: () => void off() });
  name.blur();
}

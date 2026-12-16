import '@fontsource-variable/inter/wght.css';
import './hud.css';
import manifest, { type TextureInfo } from '@manifest';
import type { MoodName, Reading } from './mood';
import { accepts, PLACEHOLDER, ROOMS, SLOT_NAMES, type RoomKey, type Slot } from './room';
import type { AnyTexture } from './uploads/types';

export const CATEGORIES = { wood: 'Wood', stone: 'Stone and tiles', fabric: 'Fabric and leather', wall: 'Wall finishes', ground: 'Ground' };
type Category = TextureInfo['category'];
// Furniture comes before Uploads, which comes last (PRD 16.6, 17.4).
const TABS = { ...CATEGORIES, furniture: 'Furniture', uploads: 'Uploads' };
export type Tab = keyof typeof TABS;
// Tabs that keep showing when a surface is selected, and are never dimmed.
const STAY = new Set<Tab>(['furniture', 'uploads']);

// The texture to drag onto a surface travels in the drag data under this type.
export const DRAG_TYPE = 'text/x-asset-showroom-texture';

const thumbUrl = (texture: AnyTexture) => ('uploaded' in texture ? texture.thumb : `/textures/${texture.slug}/thumb.webp`);

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

// Room switcher, slot panel, texture card and tray (PRD 6.3, 6.4, 9 and 15.6). All text is set with textContent.
export function createHud({
  onSelect,
  onApply,
  onSize,
  onRoom,
  onModel,
  onPiece,
  onTab,
  onRecipe,
}: {
  onSelect: (slot: Slot | null) => void;
  onApply: (texture: AnyTexture) => void;
  onSize: (id: string, sizeCm: [number, number]) => void;
  onRoom: (room: RoomKey) => void;
  onModel: (index: number) => void;
  onPiece: (id: string) => void;
  onTab: (tab: Tab) => void; // after a tab button is pressed
  onRecipe: (key: string) => void; // after a Looks card is pressed
}) {
  let applied: Partial<Record<Slot, AnyTexture>> = {};
  let selected: Slot | null = null;
  let tab: Tab = 'wood';

  const roomButtons = (Object.keys(ROOMS) as RoomKey[]).map((key) => {
    const button = element('button', '', ROOMS[key].name);
    button.type = 'button';
    button.addEventListener('click', () => onRoom(key));
    document.getElementById('rooms')!.append(button);
    return { key, button };
  });

  // Filled in by setRoom with the room's own surfaces, then by setModels with its placed models and setPieces with
  // its furniture.
  let slotButtons: Partial<Record<Slot, HTMLButtonElement>> = {};
  let modelButtons: HTMLButtonElement[] = [];
  let pieceButtons: HTMLButtonElement[] = [];

  const tabButtons = {} as Record<Tab, HTMLButtonElement>;
  for (const category of Object.keys(TABS) as Tab[]) {
    const button = element('button', '', TABS[category]);
    button.type = 'button';
    button.addEventListener('click', () => {
      tab = category;
      render();
      onTab(category);
    });
    document.getElementById('tabs')!.append(button);
    tabButtons[category] = button;
  }

  const swatches = document.getElementById('swatches')!;
  const uploadSwatches = document.getElementById('upload-swatches')!;
  const furnitureSwatches = document.getElementById('furniture-swatches')!;
  const empty = element('div', 'empty', 'No textures in this category yet.');
  swatches.append(empty);
  const swatchButtons = manifest.textures.map((texture) => {
    const button = element('button', 'swatch');
    button.type = 'button';
    button.draggable = true;
    button.title = texture.name;
    const image = element('img');
    image.src = thumbUrl(texture);
    image.alt = '';
    image.draggable = false;
    const dot = element('span', 'dot');
    const ring = element('span', 'ring');
    ring.hidden = true;
    button.append(image, ring, element('span', 'label', texture.name), dot);
    button.addEventListener('click', () => onApply(texture));
    button.addEventListener('dragstart', (event) => {
      event.dataTransfer!.setData(DRAG_TYPE, texture.slug);
      event.dataTransfer!.effectAllowed = 'copy';
    });
    swatches.append(button);
    return { texture, button, image, dot, ring };
  });

  const chip = document.getElementById('chip')!;
  const chipText = chip.firstElementChild!;
  const chipClear = chip.querySelector('button')!;
  chipClear.addEventListener('click', () => onSelect(null));

  const card = document.getElementById('card')!;
  const cardImage = card.querySelector('img')!;
  const cardLink = card.querySelector('a')!;
  const cardSize = card.querySelector<HTMLElement>('.size')!;
  const dims = card.querySelector<HTMLElement>('.dims')!;
  const sizeInputs = [...dims.querySelectorAll('input')];
  // An uploaded texture's size. Not an undo step (PRD 16.7). Out-of-range values are clamped.
  for (const input of sizeInputs) {
    input.addEventListener('change', () => {
      const shown = selected && applied[selected];
      if (!shown || !('uploaded' in shown)) return;
      const size = sizeInputs.map((field, i) => Math.min(1000, Math.max(10, Math.round(field.valueAsNumber || shown.sizeCm[i])))) as [number, number];
      sizeInputs.forEach((field, i) => (field.value = String(size[i])));
      onSize(shown.slug, size);
      render();
    });
  }

  function render() {
    for (const [slot, button] of Object.entries(slotButtons) as [Slot, HTMLButtonElement][]) {
      button.setAttribute('aria-pressed', String(slot === selected));
      const texture = applied[slot];
      const thumb = button.firstElementChild as HTMLElement;
      thumb.style.background = texture ? `center / cover url("${thumbUrl(texture)}")` : PLACEHOLDER[slot];
    }

    const shown = selected && applied[selected];
    card.hidden = !shown;
    if (shown) {
      cardImage.src = thumbUrl(shown);
      card.querySelector('.name')!.textContent = shown.name;
      const uploaded = 'uploaded' in shown;
      card.querySelector('.category')!.textContent = uploaded ? 'Uploaded texture' : CATEGORIES[shown.category];
      cardSize.textContent = `${shown.sizeCm[0]} × ${shown.sizeCm[1]} cm`;
      cardSize.hidden = cardLink.hidden = uploaded;
      dims.hidden = !uploaded;
      // Not the field being typed in, so a texture that finishes loading doesn't reset it.
      sizeInputs.forEach((input, i) => input !== document.activeElement && (input.value = String(shown.sizeCm[i])));
      if (!uploaded) cardLink.href = shown.poliigonUrl;
    }

    chipText.textContent = selected ? `Textures for the ${SLOT_NAMES[selected].toLowerCase()}` : 'Select a surface to apply a texture';
    chipClear.hidden = !selected;

    // Uploaded textures fit every surface, and furniture isn't a texture, so those two tabs are never dimmed.
    for (const [category, button] of Object.entries(tabButtons) as [Tab, HTMLButtonElement][]) {
      button.disabled = !STAY.has(category) && !!selected && !accepts(selected, category as Category);
      button.setAttribute('aria-pressed', String(category === tab));
    }

    const inUse = new Set(Object.values(applied).map((texture) => texture.slug));
    for (const { texture, button, dot } of swatchButtons) {
      button.hidden = texture.category !== tab;
      dot.hidden = !inUse.has(texture.slug);
    }
    empty.hidden = swatchButtons.some(({ button }) => !button.hidden);
    swatches.hidden = STAY.has(tab);
    uploadSwatches.hidden = tab !== 'uploads';
    furnitureSwatches.hidden = tab !== 'furniture';
  }

  render();

  // The mood meter (PRD 17.6): three tiles and a sentence. The sentence is set with textContent, since it holds
  // texture names from uploads.
  const MOODS: MoodName[] = ['cozy', 'bright', 'moody'];
  const tiles = MOODS.map((mood) => {
    const tile = document.getElementById(`mood-${mood}`)!;
    return { mood, tile, value: tile.querySelector<HTMLElement>('.value')!, bar: tile.querySelector<HTMLElement>('.bar span')! };
  });
  const sentence = document.getElementById('mood-sentence')!;

  // The Looks row (PRD 17.5): a card per recipe with a 5-stripe bar of its textures, its name and its time. On narrow
  // screens the row moves into the tray, where the cards are plain buttons (hud.css).
  const looks = document.getElementById('looks')!;
  const cards = looks.querySelector('.cards')!;
  const cardButtons = new Map<string, { button: HTMLButtonElement; stripes: HTMLElement; name: HTMLElement; subtitle: HTMLElement; slugs: string[] }>();
  // Each texture's colour for the stripes: the mean colour of its thumbnail, worked out once it has loaded.
  const colours = new Map<string, string>();
  const paint = () => {
    for (const { stripes, slugs } of cardButtons.values()) {
      [...stripes.children].forEach((stripe, i) => ((stripe as HTMLElement).style.background = colours.get(slugs[i]) ?? ''));
    }
  };
  const SAMPLE = 8;
  const sampler = Object.assign(document.createElement('canvas'), { width: SAMPLE, height: SAMPLE }).getContext('2d', { willReadFrequently: true });
  swatchButtons.forEach(({ texture, image }) =>
    image.decode().then(
      () => {
        if (!sampler) return;
        sampler.clearRect(0, 0, SAMPLE, SAMPLE);
        sampler.drawImage(image, 0, 0, SAMPLE, SAMPLE);
        const { data } = sampler.getImageData(0, 0, SAMPLE, SAMPLE);
        const mean = [0, 1, 2].map((c) => {
          let sum = 0;
          for (let i = c; i < data.length; i += 4) sum += data[i];
          return Math.round(sum / (SAMPLE * SAMPLE));
        });
        colours.set(texture.slug, `rgb(${mean.join(' ')})`);
        paint();
      },
      () => {},
    ),
  );
  const narrowScreen = matchMedia('(max-width: 900px)');
  const placeLooks = () => {
    if (narrowScreen.matches) document.getElementById('tray')!.insertBefore(looks, document.getElementById('chip'));
    else document.querySelector('#daylight .presets')!.after(looks);
  };
  narrowScreen.addEventListener('change', placeLooks);
  placeLooks();

  return {
    // Shows the room's recipes as cards. `stripes` are the slugs of the textures the card's bar shows, up to 5.
    // A card is marked with aria-pressed while the room matches its recipe. No cards hides the row.
    setRecipes(list: { key: string; name: string; subtitle: string; stripes: string[]; selected: boolean }[]) {
      looks.hidden = !list.length;
      for (const [key, { button }] of cardButtons) if (!list.some((card) => card.key === key)) (button.remove(), cardButtons.delete(key));
      for (const card of list) {
        let entry = cardButtons.get(card.key);
        if (!entry) {
          const button = element('button', 'look');
          button.type = 'button';
          const stripes = element('span', 'stripes');
          stripes.setAttribute('aria-hidden', 'true');
          const name = element('span', 'name');
          const subtitle = element('span', 'subtitle');
          button.append(stripes, name, subtitle);
          button.addEventListener('click', () => onRecipe(card.key));
          cards.append(button);
          entry = { button, stripes, name, subtitle, slugs: [] };
          cardButtons.set(card.key, entry);
        }
        entry.name.textContent = card.name;
        entry.subtitle.textContent = card.subtitle;
        entry.button.setAttribute('aria-pressed', String(card.selected));
        entry.slugs = card.stripes.slice(0, 5);
        while (entry.stripes.children.length < entry.slugs.length) entry.stripes.append(element('span'));
        while (entry.stripes.children.length > entry.slugs.length) entry.stripes.lastElementChild!.remove();
      }
      paint();
    },
    // Settles when each thumbnail has loaded or failed.
    thumbnails: swatchButtons.map(({ image }) => image.decode()),
    // A ring on the swatch while its texture loads. null hides it.
    setProgress(slug: string, fraction: number | null) {
      const swatch = swatchButtons.find(({ texture }) => texture.slug === slug);
      if (!swatch) return;
      swatch.ring.hidden = fraction === null;
      swatch.button.setAttribute('aria-busy', String(fraction !== null));
      if (fraction !== null) swatch.ring.style.setProperty('--progress', String(fraction));
    },
    // Shows a mood reading, or empties the meter for null. The winner's tile is marked with aria-current.
    setMood(reading: Reading | null) {
      for (const { mood, tile, value, bar } of tiles) {
        const points = reading ? reading[mood] : 0;
        value.textContent = reading ? `${points}%` : '–';
        bar.style.width = `${points}%`;
        tile.setAttribute('aria-valuenow', String(points));
        tile.setAttribute('aria-valuetext', `${points}%`);
        if (reading?.winner === mood) tile.setAttribute('aria-current', 'true');
        else tile.removeAttribute('aria-current');
      }
      // Only a new sentence is set, so the polite announcement isn't repeated for the same words.
      const words = reading?.sentence ?? '';
      if (sentence.textContent !== words) sentence.textContent = words;
    },
    setSelected(slot: Slot | null) {
      selected = slot;
      // Jump to the first tab the slot accepts, unless the Furniture or Uploads tab shows, and scroll it into view
      // where the tabs scroll (narrow screens).
      if (slot && !STAY.has(tab)) tab = (Object.keys(CATEGORIES) as Category[]).find((category) => accepts(slot, category))!;
      render();
      const tabs = tabButtons[tab].parentElement!;
      const { offsetLeft, offsetWidth } = tabButtons[tab];
      if (offsetLeft < tabs.scrollLeft || offsetLeft + offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = offsetLeft - 8;
    },
    // No texture means the slot has none again.
    setTexture(slot: Slot, texture?: AnyTexture) {
      if (texture) applied[slot] = texture;
      else delete applied[slot];
      render();
    },
    // Shows the room's surfaces and marks its button. `roomApplied` is the room's own record, kept by the caller.
    setRoom(room: RoomKey, roomApplied: Partial<Record<Slot, AnyTexture>>) {
      applied = roomApplied;
      // The tray starts on the first category any of the room's surfaces accepts.
      tab = (Object.keys(CATEGORIES) as Category[]).find((category) => (ROOMS[room].slots as Slot[]).some((slot) => accepts(slot, category)))!;
      for (const { key, button } of roomButtons) button.setAttribute('aria-pressed', String(key === room));
      slotButtons = {};
      modelButtons = [];
      pieceButtons = [];
      const list = document.getElementById('slot-list')!;
      list.replaceChildren();
      for (const slot of ROOMS[room].slots as Slot[]) {
        const button = element('button', 'slot');
        button.type = 'button';
        button.append(element('span', 'thumb'), element('span', '', SLOT_NAMES[slot]));
        button.addEventListener('click', () => onSelect(selected === slot ? null : slot));
        list.append(button);
        slotButtons[slot] = button;
      }
      render();
    },
    // The room's placed models, under its surfaces. The buttons are kept and only renamed, so focus stays put.
    setModels(names: string[], chosen: number | null) {
      for (const button of modelButtons.splice(names.length)) button.remove();
      names.forEach((name, i) => {
        if (!modelButtons[i]) {
          const button = element('button', 'slot model');
          button.type = 'button';
          button.append(element('span', 'thumb'), element('span'));
          button.addEventListener('click', () => onModel(i));
          // Above the pieces.
          document.getElementById('slot-list')!.insertBefore(button, pieceButtons[0] ?? null);
          modelButtons[i] = button;
        }
        modelButtons[i].lastChild!.textContent = name;
        modelButtons[i].setAttribute('aria-pressed', String(i === chosen));
      });
    },
    // The room's pieces, under its models, named with a count where a name repeats: "Dining chair 2" (PRD 17.3).
    // The buttons are kept and only renamed, so focus stays put.
    setPieces(pieces: { id: string; name: string }[], chosen: string | null) {
      for (const button of pieceButtons.splice(pieces.length)) button.remove();
      const totals = new Map<string, number>();
      for (const { name } of pieces) totals.set(name, (totals.get(name) ?? 0) + 1);
      const counts = new Map<string, number>();
      pieces.forEach(({ id, name }, i) => {
        if (!pieceButtons[i]) {
          const button = element('button', 'slot piece');
          button.type = 'button';
          button.append(element('span', 'thumb'), element('span'));
          button.addEventListener('click', () => onPiece(button.dataset.id!));
          document.getElementById('slot-list')!.append(button);
          pieceButtons[i] = button;
        }
        counts.set(name, (counts.get(name) ?? 0) + 1);
        pieceButtons[i].dataset.id = id;
        pieceButtons[i].lastChild!.textContent = totals.get(name)! > 1 ? `${name} ${counts.get(name)}` : name;
        pieceButtons[i].setAttribute('aria-pressed', String(id === chosen));
      });
    },
  };
}

import { FURNITURE_DRAG_TYPE } from './state';

// The Furniture tab (PRD 17.4): a "Put furniture back" button, then one swatch per piece type of the room that
// shows. Loaded with import() the first time the tab opens. Names are set with textContent.

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function createFurnitureTab({ onAdd, onReset }: { onAdd: (type: string) => void; onReset: () => void }) {
  const root = document.getElementById('furniture-swatches')!;
  const reset = element('button', 'reset', 'Put furniture back');
  reset.type = 'button';
  reset.addEventListener('click', onReset);
  const images = new Map<string, HTMLImageElement>();

  return {
    element: root,
    // One swatch per type. Clicking it, or Enter, adds one at the middle of the view. Dragging it onto the room
    // adds one at the drop point.
    setTypes(types: { type: string; name: string; lamp: boolean }[]) {
      images.clear();
      root.replaceChildren(
        reset,
        ...types.map(({ type, name }) => {
          const button = element('button', 'swatch');
          button.type = 'button';
          button.draggable = true;
          button.title = name;
          button.dataset.type = type;
          const image = element('img');
          image.alt = '';
          image.draggable = false;
          image.hidden = true; // until its thumbnail is made
          const blank = element('span', 'blank');
          button.append(image, blank, element('span', 'label', name));
          button.addEventListener('click', () => onAdd(type));
          button.addEventListener('dragstart', (event) => {
            event.dataTransfer!.setData(FURNITURE_DRAG_TYPE, type);
            event.dataTransfer!.effectAllowed = 'copy';
          });
          images.set(type, image);
          return button;
        }),
      );
    },
    setThumb(type: string, url: string) {
      const image = images.get(type);
      if (!image) return;
      image.src = url;
      image.hidden = false;
      (image.nextElementSibling as HTMLElement).hidden = true;
    },
  };
}

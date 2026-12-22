import assert from 'node:assert/strict';
import test from 'node:test';
import { esAvisoMaps, quitarAvisoMaps } from './maps-auth.mjs';

function el(tag, text, kids = [], className = '') {
  const node = {
    tagName: tag,
    className,
    textContent: text,
    children: kids,
    querySelector(sel) {
      const wants = String(sel).split(',').map((part) => part.trim().toLowerCase());
      const walk = (n) => {
        const tag = String(n.tagName).toLowerCase();
        const classes = String(n.className || '').toLowerCase().split(/\s+/);
        if (wants.some((want) => (want.startsWith('.') ? classes.includes(want.slice(1)) : tag === want))) return n;
        for (const c of n.children || []) {
          const hit = walk(c);
          if (hit) return hit;
        }
        return null;
      };
      return walk(this);
    },
    querySelectorAll() {
      const out = [];
      const walk = (n) => {
        out.push(n);
        for (const c of n.children || []) walk(c);
      };
      for (const c of this.children || []) walk(c);
      return out;
    },
    remove() {
      this.removed = true;
      const i = this.parent?.children.indexOf(this);
      if (i >= 0) this.parent.children.splice(i, 1);
    },
  };
  for (const c of kids) c.parent = node;
  return node;
}

test('esAvisoMaps reconoce el diálogo de auth', () => {
  const box = el('div', 'Esta página no puede cargar Google Maps correctamente.', [el('button', 'Aceptar')]);
  assert.equal(esAvisoMaps(box), true);
  assert.equal(esAvisoMaps(el('div', 'Esta página no cargó bien Google Maps.', [el('button', 'Aceptar')])), true);
  assert.equal(esAvisoMaps(el('div', 'mapa', [], 'gm-err-container')), true);
  assert.equal(esAvisoMaps(el('div', 'Dirección de entrega')), false);
});

test('esAvisoMaps reconoce el letrero de no ubicar aunque el cierre no sea button', () => {
  const cierre = el('div', 'Aceptar', [], 'dismissButton');
  const box = el('div', 'No fue posible ubicar la ubicación.', [cierre]);
  assert.equal(esAvisoMaps(box), true);
  assert.equal(esAvisoMaps(el('div', 'Agrega el código postal para ubicar la casa.', [el('button', 'Guardar')])), false);
});

test('quitarAvisoMaps borra el diálogo y deja el formulario', () => {
  const form = el('form', 'Dirección');
  const aviso = el('div', "This page can't load Google Maps correctly.", [el('button', 'OK')]);
  const root = el('body', '', [form, aviso]);
  assert.equal(quitarAvisoMaps(root), 1);
  assert.equal(aviso.removed, true);
  assert.equal(root.children.includes(form), true);
});

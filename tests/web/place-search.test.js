import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geocodeUrl, parsePlaces, placeSettings } from '../../web/editor/place-search.js';

test('geocodeUrl: open-meteo search, encoded, nothing under 2 letters', () => {
  assert.equal(geocodeUrl('a'), null);
  assert.equal(geocodeUrl('  '), null);
  const u = geocodeUrl(' São Paulo ');
  assert.ok(u.startsWith('https://geocoding-api.open-meteo.com/v1/search?name=S%C3%A3o%20Paulo&'));
  assert.ok(u.includes('count=6'));
});

test('parsePlaces: name, region and country, rounded coordinates, bad rows left out', () => {
  const out = parsePlaces({ results: [
    { name: 'Lyon', admin1: 'Auvergne-Rhône-Alpes', country: 'France', latitude: 45.74846123, longitude: 4.84671987 },
    { name: 'Paris', admin1: 'Île-de-France', country: 'France', latitude: 48.85341, longitude: 2.3488 },
    { name: 'Nowhere', latitude: 'x', longitude: 1 },
    null,
  ] });
  assert.deepEqual(out, [
    { name: 'Lyon', detail: 'Auvergne-Rhône-Alpes, France', latitude: 45.7485, longitude: 4.8467 },
    { name: 'Paris', detail: 'Île-de-France, France', latitude: 48.8534, longitude: 2.3488 },
  ]);
  assert.deepEqual(parsePlaces({}), []);
  assert.deepEqual(parsePlaces(null), []);
});

test('placeSettings writes only the fields the setting names', () => {
  const p = { name: 'Lyon', latitude: 45.7485, longitude: 4.8467 };
  assert.deepEqual(placeSettings({ label: 'label', latitude: 'latitude', longitude: 'longitude' }, p), { label: 'Lyon', latitude: 45.7485, longitude: 4.8467 });
  assert.deepEqual(placeSettings({ latitude: 'latitude', longitude: 'longitude' }, p), { latitude: 45.7485, longitude: 4.8467 });
});

// Bundled photos: CC0 (Wikimedia Commons) or NASA, which does not claim copyright.
// `color` is the photo's average colour.
const commons = (id) => ({ name: 'Wikimedia Commons', link: `https://commons.wikimedia.org/w/index.php?curid=${id}` });
const nasa = (id, name = 'NASA') => ({
  author: { name, link: 'https://www.nasa.gov/' },
  source: { name: 'images.nasa.gov', link: `https://images.nasa.gov/details/${id}` },
});

export const photos = [
  { id: 'lake', color: '#5d716b', author: { name: 'Volker Schnäbele', link: 'https://unsplash.com/@volker' }, source: commons(61645387) },
  { id: 'boathouse', color: '#6f7572', author: { name: 'Luca Bravo', link: 'https://unsplash.com/@lucabravo' }, source: commons(61911519) },
  { id: 'peaks', color: '#7690aa', ...nasa('GSFC_20171208_Archive_e000911') },
  { id: 'greenland', color: '#aeb6c2', ...nasa('chutes-and-fissures-in-greenland_17572779961_o') },
  { id: 'aurora', color: '#252b25', ...nasa('iss072e159172') },
  { id: 'sunrise', color: '#12171c', ...nasa('iss061e123466') },
  { id: 'dunes', color: '#7e6b69', ...nasa('iss069e010869') },
  { id: 'sand', color: '#e5baa6', ...nasa('iss043e182398', 'Scott Kelly, NASA') },
].map((photo) => ({ ...photo, src: `photos/${photo.id}.webp` }));

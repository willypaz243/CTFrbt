// The pictures of each loader, in the order they are chosen below.
const PICTURES = [
  ["/imagen-invertida.png"],
  ["/image1.png", "/image.png"],
  ["/loading-gif.gif"],
  ["/loading-gif-2.gif"],
];

let next: number | null = null;

// Chooses the next loader now and fetches only its pictures, so they are
// ready when it shows instead of arriving after a short load is over.
function chooseNext() {
  next = Math.floor(Math.random() * PICTURES.length);
  for (const src of PICTURES[next]) new Image().src = src;
}

export function prepareLoader() {
  if (next === null) chooseNext();
}

// The loader to show now; the one after it starts loading right away.
export function takeLoader(): number {
  const chosen = next ?? Math.floor(Math.random() * PICTURES.length);
  chooseNext();
  return chosen;
}

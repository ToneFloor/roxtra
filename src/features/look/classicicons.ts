// Nine pictures of our own for games without an icon. Roblox's stand-in has /GameIcon1/ to /GameIcon11/ in its address; a real icon never has.

/** The background, and what is drawn on it. Single quotes only: the address stands in double ones. */
const PICTURES: readonly (readonly [back: string, shapes: string])[] = [
  // Hills
  ["#bcdde8", `<circle cx='46' cy='17' r='7' fill='#f7d070'/><path d='M0 48 20 20l28 34v10H0z' fill='#7fae93'/><path d='m18 64 26-30 20 22v8z' fill='#4d7f6c'/>`],
  // Sailing boat
  ["#f3dfc1", `<path d='M0 46h64v18H0z' fill='#4f8fa6'/><path d='M30 10v28H13z' fill='#fff'/><path d='M34 16v22h15z' fill='#d9695a'/><path d='M12 42h40l-7 10H19z' fill='#7a4f3a'/>`],
  // Mushroom
  ["#a9c79a", `<path d='M0 54h64v10H0z' fill='#6d9468'/><path d='M25 34h14l3 22H22z' fill='#f5ead6'/><path d='M10 36a22 24 0 0 1 44 0z' fill='#c4504a'/><circle cx='24' cy='26' r='4' fill='#f5ead6'/><circle cx='39' cy='22' r='5' fill='#f5ead6'/>`],
  // Moon over a dark wood
  ["#2f3d5e", `<path d='M38 9a14 14 0 1 0 13 20A12 12 0 0 1 38 9z' fill='#f3e3ae'/><circle cx='14' cy='14' r='1.8' fill='#f3e3ae'/><circle cx='54' cy='12' r='1.8' fill='#f3e3ae'/><path d='m12 34 12 30H0zM32 42l9 22H23zM52 34l12 30H40z' fill='#1c2742'/>`],
  // Balloon
  ["#f4b998", `<path d='M32 8a17 17 0 0 0-17 17c0 9 8 15 12 21h10c4-6 12-12 12-21A17 17 0 0 0 32 8z' fill='#8a4f7d'/><path d='M32 8c-6 4-8 10-8 17s3 15 5 21h6c2-6 5-14 5-21s-2-13-8-17z' fill='#f8e3cf'/><path d='M27 49h10v8H27z' fill='#6b4638'/>`],
  // Plant in a pot
  ["#f1e8d8", `<path d='M32 42C16 42 10 30 11 18c13 0 21 9 21 24z' fill='#5b9a6f'/><path d='M32 42c0-18 8-28 21-30 2 15-6 29-21 30z' fill='#3f7a58'/><path d='M18 40h28l-4 18H22z' fill='#cf7a4f'/>`],
  // House
  ["#d8909a", `<path d='M0 54h64v10H0z' fill='#a45f70'/><path d='M14 30h36v26H14z' fill='#fbeedd'/><path d='M32 10 56 32H8z' fill='#5d3a55'/><path d='M27 40h10v16H27z' fill='#d08a4c'/>`],
  // Fish
  ["#4aa3a2", `<path d='M8 32c8-18 28-18 38 0-10 18-30 18-38 0z' fill='#f6b84e'/><path d='m42 32 15-12v24z' fill='#e58a3c'/><circle cx='20' cy='29' r='3' fill='#23484d'/>`],
  // Planet
  ["#7565a8", `<circle cx='32' cy='32' r='15' fill='#f0a9a0'/><path d='M18 27h28a15 15 0 0 1 1 7H17a15 15 0 0 1 1-7z' fill='#d97f86'/><path d='M4 42c10 4 46-10 56-22-2 14-44 32-56 22z' fill='#f6e2b8'/>`],
];

const address = ([back, shapes]: (typeof PICTURES)[number]) =>
  `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='150' height='150' viewBox='0 0 64 64'><path d='M0 0h64v64H0z' fill='${back}'/>${shapes}</svg>`.replaceAll("#", "%23");

/** Picture i serves the numbers i + 1 and i + 10: both slashes, so 1 is not 10 or 11. */
export const ICONS = PICTURES.map((p, i) => `${[i + 1, i + 10].filter((n) => n <= 11).map((n) => `img[src*="/GameIcon${n}/"]`).join()}{content:url("${address(p)}")!important;object-fit:cover!important}`).join("\n");

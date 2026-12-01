// Branding for this booth. To reuse the page for another event/committee:
//   1) drop your logo files in this folder   2) change the names/colour below   3) refresh.
// (Logos can also be swapped live from the ⚙️ settings panel in the page.)
// The IT Team logo at the top-left of the page is fixed in index.html on purpose (it credits the team that built it).
export default {
  title: "Photo Booth",
  brandColor: "#0b4a8a",            // 6-digit hex: buttons, headings, page tint (the whole page is coloured from this)
  phoneBase: "https://maximusashraf.github.io/photo-booth/",   // where phone.html is hosted (the phone opens this page when pairing without a server)
  releaseUrl: "https://github.com/MaximusAshraf/photo-booth/releases/latest",   // where people download the optional local server
  frame: "frame-default.png",       // ready-made frame (PNG, 2:3, transparent window in the middle). "" = use the logos instead
  logos: {
    left:   "logo-jomaa.png",       // top-left of every photo
    right:  "logo-shabab.webp",     // top-right of every photo
    center: "logo-jomaa.png",       // middle of the collage ("" = reuse the left logo)
  },
};

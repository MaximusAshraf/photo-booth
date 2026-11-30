// Branding for this booth. To reuse the page for another event/committee:
//   1) drop your logo files in this folder   2) change the names/colour below   3) refresh.
// (Logos can also be swapped live from the ⚙️ settings panel in the page.)
// The IT Team logo at the top-left of the page is fixed in index.html on purpose (it credits the team that built it).
export default {
  title: "Gesture Booth",
  brandColor: "#5a180d",            // 6-digit hex: frame, date ribbon, buttons, collage tiles
  logos: {
    left:   "logo-jomaa.png",       // top-left of every photo
    right:  "logo-shabab.webp",     // top-right of every photo
    center: "logo-jomaa.png",       // middle of the collage ("" = reuse the left logo)
  },
};

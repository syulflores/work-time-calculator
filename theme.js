// Apply the cached appearance before the stylesheet paints the popup.
try {
  document.documentElement.dataset.theme = localStorage.getItem("darkMode") === "true" ? "dark" : "light";
  document.documentElement.dataset.palette = localStorage.getItem("themePalette") || "blue";
} catch {
  // The popup restores the saved preference even if the paint cache is unavailable.
}

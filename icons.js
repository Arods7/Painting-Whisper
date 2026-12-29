// Locally bundled Lucide interface icons; brand glyph credited in THIRD_PARTY_NOTICES.md.
(function () {
  "use strict";
  var allowed = ["menu", "x", "search", "send", "play", "pause", "skip-forward", "arrow-left", "share-2", "sun", "moon", "columns-2", "rows-2", "image", "images", "info", "palette", "telegram"];
  window.pwIcon = function (name) {
    if (allowed.indexOf(name) === -1) return "";
    return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="icons.svg?v=cinema-20261228-1#' + name + '"></use></svg>';
  };
})();

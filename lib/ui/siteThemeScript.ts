export const THEME_STORAGE_KEY = "site-theme";

/**
 * Runs before the first paint, so the page never flashes the wrong theme.
 * Until the reader picks one, it is the theme their device asks for.
 */
export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem("${THEME_STORAGE_KEY}")}catch(e){}if(t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.dataset.theme="dark"})()`;

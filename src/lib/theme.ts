/**
 * Kept out of the ThemeToggle component on purpose. That file is a client
 * module: a string imported from it into the root layout reaches the browser
 * as a reference to a script chunk, and when that chunk loaded late React
 * failed to hydrate the whole page.
 */
export const THEME_KEY = 'shortliz:theme';

/**
 * Runs in <head> before the page paints, so a dark-mode user never sees a
 * white flash. Light unless the user has chosen dark here.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_KEY}');document.documentElement.dataset.theme=t==='dark'?'dark':'light'}catch(e){}})();`;

const S = (body: string, box = '0 0 24 24'): string =>
  `<svg viewBox="${box}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** Static markup only: nothing here ever contains user input. */
export const icons = {
  pause: S('<path d="M8 5v14M16 5v14"/>'),
  hint: S('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.700 1-2.500A6 6 0 0 0 12 3z"/>'),
  reset: S('<path d="M4 12a8 8 0 1 0 2.500-5.800M4 4v4.500h4.500"/>'),
  skip: S('<path d="M5 5l8 7-8 7zM18 5v14"/>'),
  star: S('<path fill="currentColor" stroke="none" d="M12 1.500l2.300 8.200 8.200 2.300-8.200 2.300L12 22.500l-2.300-8.200L1.500 12l8.200-2.300z"/>'),
  lock: S('<path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z"/>'),
  mirror: S('<circle cx="12" cy="12" r="10" stroke="#d9bc8c"/><path d="M5 15.500l14-7" stroke="#dfeaf2" stroke-width="3"/>'),
  splitter: S('<circle cx="12" cy="12" r="10" stroke="#d9bc8c"/><path d="M5 15.500l14-7" stroke="#59d8cd" stroke-width="3" stroke-dasharray="3 4"/>'),
  filter: S('<circle cx="12" cy="12" r="8.500" fill="#e9b91e" stroke="#d9bc8c"/>'),
  prism: S('<path d="M12 4l9 15H3z" fill="#8fa7d8" fill-opacity=".45" stroke="#eaf2ff"/>'),
  crystal: S('<path d="M12 6l5 3v6l-5 3-5-3V9z" fill="#e04fc0" stroke="#ffc8f2" stroke-width="1"/><path d="M8.500 2.300a10.500 10.500 0 0 1 7 0" stroke="#ff5a4a" stroke-width="2.600"/><path d="M5.300 20.100A10.500 10.500 0 0 1 1.800 14" stroke="#5a8cff" stroke-width="2.600"/>'),
  sleeper: S('<circle cx="12" cy="12" r="10" fill="#161b29" stroke="#6b7690"/><path d="M6 11c2.500 3.500 9.500 3.500 12 0" stroke="#d9d8e6"/>'),
  lamp: S('<circle cx="12" cy="12" r="10" stroke="#d9bc8c"/><circle cx="12" cy="12" r="5" fill="#fff0d2" stroke="#d9bc8c"/><path d="M17 12h5" stroke="#fff0d2" stroke-width="3"/>'),
  link: S('<path d="M4 20L20 4" stroke="#43f0da" stroke-dasharray="1 4"/><circle cx="5" cy="19" r="3.500" stroke="#43f0da"/><circle cx="19" cy="5" r="3.500" stroke="#43f0da"/>'),
} as const;

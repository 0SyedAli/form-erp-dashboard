/**
 * Application Global Keyboard Shortcuts Registry
 * Architected for high performance, zero-latency matching, and seamless extensibility.
 */

export interface NavigationShortcut {
  id: string;
  name: string;
  key: string; // Normalized lowercase key e.g. 'p', 'c', 's'
  code?: string; // Standard KeyboardEvent.code e.g. 'KeyP', 'KeyC', 'KeyS'
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  path: string; // Destination URL
  description: string;
}

export const GLOBAL_NAVIGATION_SHORTCUTS: NavigationShortcut[] = [
  // Alt + Shift + P: Add New Product
  {
    id: 'nav-add-new-product',
    name: 'Add New Product',
    key: 'p',
    code: 'KeyP',
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    path: '/products/new',
    description: 'Redirect to Add New Product page (Alt + Shift + P)',
  },
  // Alt + P: Products Catalogue
  {
    id: 'nav-products',
    name: 'Products Catalogue',
    key: 'p',
    code: 'KeyP',
    altKey: true,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    path: '/products',
    description: 'Redirect to Products page (Alt + P)',
  },
  // Alt + C: Customers
  {
    id: 'nav-customers',
    name: 'Customers Management',
    key: 'c',
    code: 'KeyC',
    altKey: true,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    path: '/customers',
    description: 'Redirect to Customers page (Alt + C)',
  },
  // Alt + S: Sales History
  {
    id: 'nav-sales-history',
    name: 'Sales History',
    key: 's',
    code: 'KeyS',
    altKey: true,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    path: '/pos/history',
    description: 'Redirect to Sales History page (Alt + S)',
  },
];

/**
 * Matches an active KeyboardEvent against registered global navigation shortcuts.
 * O(1)-like fast evaluation with strict modifier isolation.
 */
export function matchShortcut(
  e: KeyboardEvent,
  shortcuts: NavigationShortcut[] = GLOBAL_NAVIGATION_SHORTCUTS
): NavigationShortcut | undefined {
  // Ignore purely standalone modifier key events (e.g. just pressing Alt or Shift)
  if (e.key === 'Alt' || e.key === 'Shift' || e.key === 'Control' || e.key === 'Meta') {
    return undefined;
  }

  const pressedKey = e.key.toLowerCase();
  const pressedCode = e.code;

  return shortcuts.find((s) => {
    // Exact modifier matching
    if (Boolean(s.altKey) !== e.altKey) return false;
    if (Boolean(s.shiftKey) !== e.shiftKey) return false;
    if (Boolean(s.ctrlKey) !== (e.ctrlKey || false)) return false;
    if (Boolean(s.metaKey) !== (e.metaKey || false)) return false;

    // Character key / physical code matching
    const keyMatches = pressedKey === s.key.toLowerCase();
    const codeMatches = s.code ? pressedCode === s.code : false;

    return keyMatches || codeMatches;
  });
}

// =============================================================
// FILE: frontend/src/hooks/usePageTitle.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Sets the browser tab title (and the page description that search
//   engines show) for the current page, for example
//   "Toyota cars for sale in Kenya | Rotavo Motors". The previous title
//   and description come back when the page is left. An empty title does
//   nothing, so a page can call this before its data has loaded.
// =============================================================

import { useEffect } from 'react';

const SUFFIX = 'Rotavo Motors';

function descriptionTag() {
  let tag = document.querySelector('meta[name="description"]');
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute('name', 'description');
    document.head.appendChild(tag);
  }
  return tag;
}

export default function usePageTitle(title, description) {
  useEffect(() => {
    if (!title) return undefined;
    const previousTitle = document.title;
    document.title = `${title} | ${SUFFIX}`;

    let previousDescription = null;
    let tag = null;
    if (description) {
      tag = descriptionTag();
      previousDescription = tag.getAttribute('content');
      tag.setAttribute('content', description);
    }
    return () => {
      document.title = previousTitle;
      if (tag && previousDescription !== null) tag.setAttribute('content', previousDescription);
    };
  }, [title, description]);
}

// =============================================================
// END OF FILE: frontend/src/hooks/usePageTitle.js
// PROJECT: Rotavo Motors
// =============================================================
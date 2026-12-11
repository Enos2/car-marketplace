// =============================================================
// FILE: frontend/src/components/ErrorBoundary.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Catches a crash inside one page so the header, footer and menus
//   keep working and the visitor sees a calm message with a way out,
//   instead of a blank white screen. It also covers the case where a
//   page file could not be downloaded (for example right after a new
//   version of the site was published): "Reload page" fixes that.
//   Layout.jsx gives it a new key on every route change, so moving to
//   another page always clears the error.
//   The message itself lives in PageError.jsx (translated).
//   Only the error NAME is logged to the console, never page data.
// =============================================================

import { Component } from 'react';
import PageError from './PageError';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error('Page failed to render:', error && error.name);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <PageError />;
  }
}

// =============================================================
// END OF FILE: frontend/src/components/ErrorBoundary.jsx
// PROJECT: Rotavo Motors
// =============================================================
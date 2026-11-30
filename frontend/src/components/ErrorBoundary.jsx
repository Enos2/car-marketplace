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
//   Only the error NAME is logged to the console, never page data.
// =============================================================

import { Component } from 'react';
import { Link } from 'react-router-dom';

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
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 text-center" role="alert">
        <p className="eyebrow eyebrow-dark">Something went wrong</p>
        <h1 className="mt-4 text-3xl font-extrabold text-graphite-900">This page could not be shown</h1>
        <p className="mt-3 text-sm text-slate">
          Try reloading the page. If it keeps happening, go back to the home page and try again in a few minutes.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload page
          </button>
          <Link to="/" className="btn btn-outline">Back to home</Link>
        </div>
      </div>
    );
  }
}

// =============================================================
// END OF FILE: frontend/src/components/ErrorBoundary.jsx
// PROJECT: Rotavo Motors
// =============================================================

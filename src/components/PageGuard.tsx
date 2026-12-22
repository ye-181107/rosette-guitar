import { Component, type ReactNode } from 'react';

/** If a page breaks, the menu keeps working and you can open the page again, instead of getting a blank screen. */
export class PageGuard extends Component<{ title: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="page page-broken">
        <h1>{this.props.title} stopped working</h1>
        <p>Something on this page went wrong. Your songs, riffs and recordings are still saved.</p>
        <div className="row-btns"><button className="btn primary" onClick={() => this.setState({ broken: false })}>Open it again</button><button className="btn" onClick={() => location.reload()}>Reload the site</button></div>
      </div>
    );
  }
}

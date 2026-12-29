'use client';
// QUIZ-3 — A FAULT IN ONE PART OF A PAGE STAYS IN THAT PART. Wrap the part: if drawing it throws, its place
// shows <Unavailable kind="ours" compact> and the rest of the page stands. Try again mounts it afresh.
// React reports the caught error to the console itself. It catches what drawing throws, not a rejected
// promise or an event handler (React's own limit): those must say so themselves.
import { Component, Fragment } from 'react';
import Unavailable from './Unavailable';

export default class FaultBoundary extends Component {
  state = { broken: false, mount: 0 };

  static getDerivedStateFromError() { return { broken: true }; }

  again = () => this.setState((s) => ({ broken: false, mount: s.mount + 1 }));

  render() {
    const { children, ground, tone = 'ink' } = this.props;
    if (this.state.broken) return <div data-part-broken style={{ background: ground }}><Unavailable kind="ours" compact tone={tone} onRetry={this.again} /></div>;
    return <Fragment key={this.state.mount}>{children}</Fragment>;
  }
}

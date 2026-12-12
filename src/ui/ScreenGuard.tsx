// A screen that throws shows what went wrong (and a way back) instead of leaving the whole app blank.
import { Component, type ReactNode } from 'react';
import { reportError } from './stats';

export class ScreenGuard extends Component<{ children: ReactNode; onBack?: () => void }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('Screen error:', error); reportError(error, 'screen'); }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const text = `${error.message}\n${(error.stack ?? '').split('\n').slice(0, 6).join('\n')}`;
    return (
      <div className="panel" style={{ margin: '1rem 0' }}>
        <h3 className="cap bad">This screen hit an error</h3>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 'max(.78rem, var(--fs-min))', maxHeight: '14rem', overflow: 'auto' }}>{text}</pre>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => { void navigator.clipboard?.writeText(text); }}>Copy the error</button>
          {this.props.onBack && <button className="btn primary" onClick={() => { this.setState({ error: null }); this.props.onBack!(); }}>Back to Home</button>}
        </div>
      </div>
    );
  }
}

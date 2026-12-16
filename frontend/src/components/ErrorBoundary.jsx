import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';
import { reportError } from '../lib/report';
import { useI18n } from '../lib/i18n';
import { Button } from './ui';

const RELOADED = 'mp_reloaded_for_update';

/** A crash in one page shows a message there instead of a blank screen. resetKey: leaving the page clears it. */
export default class ErrorBoundary extends Component {
  state = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps(props, state) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error) {
    // After an update the old page's files are gone from the server: load the new version once.
    if (/dynamically imported module|module script failed/i.test(error?.message) && !sessionStorage.getItem(RELOADED)) {
      sessionStorage.setItem(RELOADED, '1');
      window.location.reload();
      return;
    }
    reportError(error);
  }

  render() {
    return this.state.error ? <Crash /> : this.props.children;
  }
}

function Crash() {
  const { t } = useI18n();
  return (
    <div role="alert" className="mx-auto mt-16 flex max-w-md flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <div className="rounded-full bg-rose-50 p-3 text-rose-500"><AlertTriangle className="h-6 w-6" /></div>
      <p className="font-semibold text-slate-900">{t('err_crash')}</p>
      <p className="text-sm text-slate-500">{t('err_crash_hint')}</p>
      <Button onClick={() => window.location.reload()}>{t('err_reload')}</Button>
    </div>
  );
}

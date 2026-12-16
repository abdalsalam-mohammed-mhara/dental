import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Building2, Check, ChevronDown, HeartPulse, Languages, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import ErrorBoundary from './ErrorBoundary';
import { LoadingBlock, PageIconContext, cx } from './ui';

/**
 * Shared layout for the platform panel and the organization app.
 * nav: [{ group, items: [{ to, end?, icon, label }] }] — already filtered by the caller.
 */
export default function AppShell({ nav, title, subtitle, roleLabel, banner, headerExtra, accountPath }) {
  const { user, logout, branch } = useAuth();
  const { t, toggle } = useI18n();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  // Folded menu groups (a UI preference of this browser).
  const [folded, setFolded] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('mp_nav_folded')) || [];
    } catch {
      return [];
    }
  });
  const fold = (group) => setFolded((list) => {
    const next = list.includes(group) ? list.filter((g) => g !== group) : [...list, group];
    localStorage.setItem('mp_nav_folded', JSON.stringify(next));
    return next;
  });

  // Close the mobile drawer on navigation.
  const [lastPath, setLastPath] = useState(location.pathname);
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname);
    if (open) setOpen(false);
  }

  // The icon of the nav item the current page belongs to (longest matching path wins).
  const pageIcon = nav
    .flatMap((s) => s.items)
    .filter((i) => location.pathname === i.to || (!i.end && location.pathname.startsWith(i.to + '/')))
    .sort((a, b) => b.to.length - a.to.length)[0]?.icon;

  const sidebar = (
    <nav className="scroll-thin flex h-full flex-col overflow-y-auto">
      <div className="flex h-16 shrink-0 items-center gap-2.5 bg-brand-gradient px-5 text-white">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-md animate-glow">
          <HeartPulse className="h-5 w-5" />
        </div>
        <div className="min-w-0 leading-tight">
          <p className="truncate font-bold">{title}</p>
          <p className="truncate text-xs text-white/80">{subtitle}</p>
        </div>
      </div>
      <div className="flex-1 space-y-5 px-3 py-3">
        {nav.filter((s) => s.items.length).map((section) => (
          <div key={section.group}>
            <button type="button" onClick={() => fold(section.group)} aria-expanded={!folded.includes(section.group)} className="mb-1.5 flex w-full items-center justify-between rounded px-3 text-[11px] font-bold uppercase tracking-wider text-brand-700 hover:text-brand-900">
              {t(section.group)}<ChevronDown className={cx('h-3.5 w-3.5 transition-transform', folded.includes(section.group) && 'rotate-90 rtl:-rotate-90')} />
            </button>
            <ul className={cx('space-y-0.5', folded.includes(section.group) && 'hidden')}>
              {section.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cx(
                        'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200',
                        isActive
                          ? 'bg-brand-gradient text-white shadow-md shadow-brand-500/30'
                          : 'text-slate-600 hover:bg-brand-50 hover:text-brand-700',
                      )
                    }
                  >
                    <item.icon className="h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6" />
                    {t(item.label)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-full">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 border-e border-brand-100 bg-gradient-to-b from-white via-white to-brand-50/70 lg:block print:hidden">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40 animate-fade" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-72 max-w-[85vw] bg-white shadow-xl animate-fade">
            <button className="absolute end-3 top-4 z-10 rounded-lg p-1.5 text-white hover:bg-white/15" onClick={() => setOpen(false)} aria-label={t('close')}>
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:ps-64 print:ps-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 bg-brand-gradient px-4 text-white shadow-md shadow-brand-600/20 sm:px-6 print:hidden">
          <button className="rounded-lg p-2 text-white hover:bg-white/15 lg:hidden" onClick={() => setOpen(true)} aria-label={t('menu')}>
            <Menu className="h-5 w-5" />
          </button>
          <BranchSwitcher />
          <div className="flex-1" />
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
            {headerExtra}
            <button onClick={toggle} className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-white/90 hover:bg-white/15 hover:text-white">
              <Languages className="h-4 w-4" />
              <span className="hidden sm:inline">{t('language')}</span>
            </button>
            <div className="hidden h-8 w-px bg-white/30 sm:block" />
            <Link to={accountPath} title={t('acc_security')} aria-label={t('acc_security')} className="flex items-center gap-2.5 rounded-lg p-1 hover:bg-white/15">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-bold text-brand-700 shadow-sm ring-2 ring-white/40">{user?.name?.[0]?.toUpperCase()}</div>
              <div className="hidden min-w-0 leading-tight md:block">
                <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
                <p className="truncate text-xs text-white/75">{user?.roles?.map(roleLabel).join('، ')}</p>
              </div>
            </Link>
            <button onClick={logout} className="rounded-lg p-2 text-white/90 hover:bg-white/15 hover:text-white" title={t('logout')} aria-label={t('logout')}>
              <LogOut className="h-[18px] w-[18px] rtl:-scale-x-100" />
            </button>
          </div>
        </header>
        {banner}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-7 print:max-w-none print:p-0">
          <PageIconContext.Provider value={pageIcon}>
            <Suspense fallback={<LoadingBlock />}>
              <div key={`${location.pathname}|${branch}`} className="animate-page">
                <ErrorBoundary resetKey={location.pathname}><Outlet /></ErrorBoundary>
              </div>
            </Suspense>
          </PageIconContext.Provider>
        </main>
      </div>
    </div>
  );
}

/**
 * Working-branch picker: the app always shows ONE branch. Org owners can open every branch;
 * others only their assigned branches. The server re-checks the choice on every request.
 */
function BranchSwitcher() {
  const { branches, branch, currentBranch, setBranch } = useAuth();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (!branches.length) return null;
  const label = currentBranch?.name || branches[0].name;

  // One branch only: nothing to switch, just show where the user works.
  if (branches.length === 1) {
    return (
      <span className="flex min-w-0 items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-brand-700 shadow-sm">
        <Building2 className="h-4 w-4 shrink-0" /><span className="truncate">{label}</span>
      </span>
    );
  }

  const choose = (id) => {
    setBranch(id);
    setOpen(false);
  };
  const Item = ({ id, icon: Icon, name, sub }) => {
    const active = String(id || '') === branch;
    return (
      <button type="button" role="menuitemradio" aria-checked={active} onClick={() => choose(id)}
        className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm transition', active ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-50')}>
        <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', active ? 'bg-brand-gradient text-white' : 'bg-slate-100 text-slate-500')}><Icon className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{name}</span>{sub && <span className="block truncate text-xs text-slate-400">{sub}</span>}</span>
        {active && <Check className="h-4 w-4 shrink-0" />}
      </button>
    );
  };

  return (
    <div className="relative min-w-0" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} title={t('branch_switch')}
        className="flex w-full min-w-0 max-w-[13rem] items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-brand-700 shadow-sm ring-1 ring-white/60 transition hover:bg-brand-50 sm:max-w-xs">
        <Building2 className="h-4 w-4 shrink-0" />
        <span className="truncate">{label}</span>
        <ChevronDown className={cx('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div role="menu" className="absolute start-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl animate-pop">
          <p className="px-3 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t('branch_switch')}</p>
          <div className="scroll-thin max-h-72 overflow-y-auto">
            {branches.map((b) => <Item key={b.id} id={b.id} icon={Building2} name={b.name} sub={[b.is_main && t('branch_main'), !b.is_active && t('inactive')].filter(Boolean).join(' · ')} />)}
          </div>
        </div>
      )}
    </div>
  );
}

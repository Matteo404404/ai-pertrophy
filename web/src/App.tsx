import { useEffect, useState } from 'react';
import { useData, useReady } from './store';
import { BodyTab } from './ui/Body';
import { FoodTab } from './ui/Food';
import { GymsPage } from './ui/Gyms';
import { MeasurementsPage } from './ui/Measurements';
import { SleepPage } from './ui/Sleep';
import { WeightPage } from './ui/Weight';
import { HomeTab } from './ui/Home';
import { HistoryTab, SessionDetail } from './ui/History';
import { Icon, leaveGuard, NavContext, type Screen } from './ui/kit';
import { LibraryPage, ProgressTab } from './ui/Progress';
import { ExercisePage } from './ui/Exercise';
import { ProgramEditor } from './ui/Programs';
import { LimitsPage } from './ui/Limits';
import { CalculatorsPage } from './ui/Calculators';
import { PhasesPage } from './ui/Phases';
import { TemplateBreakdown } from './ui/Breakdown';
import { MusclePage } from './ui/Muscles';
import { RecoveryTab } from './ui/Recovery';
import { DayPage } from './ui/Day';
import { HealthConnect, hasHealthConnect } from './health/bridge';
import { writeHealth } from './health/writer';
import { RestBar, RestProvider } from './ui/rest';
import { SettingsPage } from './ui/Settings';
import { TemplateEditor, TrainTab } from './ui/Train';

const TABS = [
  ['home', 'Home'], ['train', 'Train'], ['progress', 'Progress'], ['food', 'Food'], ['recovery', 'Recovery'], ['body', 'Body'],
] as const;
type Tab = (typeof TABS)[number][0];

function useTheme() {
  const { settings } = useData();
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const theme = settings.theme === 'system' ? (mq.matches ? 'light' : 'dark') : settings.theme;
      document.documentElement.dataset.theme = theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f6f5f2' : '#0e0f11');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme]);
}

/** On Android, write what changed to Health Connect a few seconds after the last change. */
function useHealthWrites() {
  const data = useData();
  useEffect(() => {
    if (!hasHealthConnect()) return;
    const t = setTimeout(async () => {
      try {
        const { granted } = await HealthConnect.grantedPermissions();
        if (granted.some((g) => g.startsWith('write:'))) await writeHealth(HealthConnect, granted);
      } catch { /* not installed or no permission: nothing to write */ }
    }, 8000);
    return () => clearTimeout(t);
  }, [data]);
}

function ScreenView({ screen }: { screen: Screen }) {
  switch (screen.kind) {
    case 'exercise': return <ExercisePage id={screen.id} />;
    case 'session': return <SessionDetail id={screen.id} />;
    case 'template': return <TemplateEditor id={screen.id} />;
    case 'library': return <LibraryPage />;
    case 'settings': return <SettingsPage />;
    case 'history': return <HistoryTab />;
    case 'program': return <ProgramEditor id={screen.id} />;
    case 'limits': return <LimitsPage />;
    case 'calculators': return <CalculatorsPage />;
    case 'phases': return <PhasesPage />;
    case 'breakdown': return <TemplateBreakdown id={screen.id} />;
    case 'muscle': return <MusclePage id={screen.id} />;
    case 'day': return <DayPage date={screen.date} />;
    case 'food': return <FoodTab initialDate={screen.date} back />;
    case 'gyms': return <GymsPage />;
    case 'weight': return <WeightPage />;
    case 'sleep': return <SleepPage />;
    case 'measurements': return <MeasurementsPage />;
  }
}

export default function App() {
  const ready = useReady();
  const [tab, setTab] = useState<Tab>('home');
  const [stack, setStack] = useState<Screen[]>([]);
  useTheme();
  useHealthWrites();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, stack.length]);
  const top = stack[stack.length - 1];
  const leave = () => !leaveGuard.current || leaveGuard.current();
  const nav = {
    push: (s: Screen) => setStack((st) => [...st, s]),
    pop: () => { if (leave()) setStack((st) => st.slice(0, -1)); },
    tab: (t: Tab) => { if (leave()) { setTab(t); setStack([]); } },
  };
  if (!ready) return null;
  return (
    <NavContext.Provider value={nav}>
      <RestProvider>
        <main className="app">
          {top ? <ScreenView key={stack.length} screen={top} /> : (
            <>
              {tab === 'home' && <HomeTab />}
              {tab === 'train' && <TrainTab />}
              {tab === 'food' && <FoodTab />}
              {tab === 'progress' && <ProgressTab />}
              {tab === 'body' && <BodyTab />}
              {tab === 'recovery' && <RecoveryTab />}
            </>
          )}
        </main>
        <div className="dock">
          <RestBar />
          <nav className="tabs" aria-label="Sections">
            {TABS.map(([id, label]) => (
              <button key={id} className={tab === id && !top ? 'tab on' : 'tab'} aria-current={tab === id && !top ? 'page' : undefined}
                onClick={() => nav.tab(id)}>
                <Icon name={id} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>
      </RestProvider>
    </NavContext.Provider>
  );
}

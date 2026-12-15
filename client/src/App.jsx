import { useSession } from './lib/session.jsx';
import Login from './pages/Login.jsx';
import PatientDash from './pages/PatientDash.jsx';
import DoctorDash from './pages/DoctorDash.jsx';
import PharmacyDash from './pages/PharmacyDash.jsx';
import AdminDash from './pages/AdminDash.jsx';
import TopBar from './components/TopBar.jsx';
import GuideDrawer from './components/GuideDrawer.jsx';
import { Toasts, Spinner } from './components/kit.jsx';

const DASH = { patient: PatientDash, doctor: DoctorDash, pharmacy: PharmacyDash, admin: AdminDash };

export default function App() {
  const { user, ready } = useSession();
  if (!ready) return <div className="grid min-h-screen place-items-center"><Spinner label="Loading…" /></div>;
  if (!user) return (<><Login /><Toasts /></>);
  const Dash = DASH[user.role];
  return (
    <>
      <TopBar />
      <Dash key={user.id} />
      <GuideDrawer />
      <Toasts />
    </>
  );
}

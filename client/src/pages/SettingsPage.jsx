import { ChangePasswordSection } from '../components/ChangePasswordSection.jsx';
import { DeleteAccountSection } from '../components/DeleteAccountSection.jsx';
import { ProfileSettingsSection } from '../components/ProfileSettingsSection.jsx';
import '../pages/UploadPage.css';

// Налаштування (ТЗ розділ 10): профіль, пароль, видалення акаунта
export default function SettingsPage() {
  return (
    <section className="settings">
      <h1>Налаштування</h1>
      <ProfileSettingsSection />
      <ChangePasswordSection />
      <DeleteAccountSection />
    </section>
  );
}

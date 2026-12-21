import { useState } from 'react';
import { logout } from '@mixtape/api/clients/auth/api';
import { useAuthStore } from '../../stores/authStore';
import { makerError } from '../../services/commons/commonsApi';
import { Action, Copy, Failure, Heading, Screen } from './ui';

export default function AccountScreen() {
  const user = useAuthStore(state => state.user);
  const endSession = useAuthStore(state => state.logout);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Screen><Heading>Account</Heading><Copy>{user?.username}</Copy>
    {error ? <Failure message={error} /> : null}
    <Action title="Sign out" disabled={busy} onPress={() => {
      setBusy(true); setError('');
      void logout().then(endSession).catch(error => { setError(makerError(error)); setBusy(false); });
    }} />
  </Screen>;
}

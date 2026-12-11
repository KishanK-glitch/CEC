
import {
  ShieldCheck,
} from 'lucide-react';

import LoginForm from '../components/LoginForm';

export default function AdminLogin({
  onBack,
  onSuccess,
}) {
  return (
    <LoginForm
      portal="admin"
      title="Administrator sign in"
      description="Access the institutional administration and system management workspace."
      identifierLabel="Administrator ID"
      identifierPlaceholder="Enter your administrator ID"
      icon={ShieldCheck}
      onBack={onBack}
      onSuccess={onSuccess}
    />
  );
}

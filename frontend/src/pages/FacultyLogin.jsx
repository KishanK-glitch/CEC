
import {
  Users,
} from 'lucide-react';

import LoginForm from '../components/LoginForm';

export default function FacultyLogin({
  onBack,
  onSuccess,
}) {
  return (
    <LoginForm
      portal="faculty"
      title="Faculty sign in"
      description="Access your faculty workspace using your assigned institutional designation."
      identifierLabel="Faculty ID"
      identifierPlaceholder="Enter your faculty ID"
      icon={Users}
      onBack={onBack}
      onSuccess={onSuccess}
    />
  );
}


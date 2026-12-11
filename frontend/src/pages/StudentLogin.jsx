
import {
  GraduationCap,
} from 'lucide-react';

import LoginForm from '../components/LoginForm';

export default function StudentLogin({
  onBack,
  onSuccess,
}) {
  return (
    <LoginForm
      portal="student"
      title="Student sign in"
      description="Access your student workspace and manage institutional requests."
      identifierLabel="USN or college email"
      identifierPlaceholder="Enter USN or college email"
      icon={GraduationCap}
      onBack={onBack}
      onSuccess={onSuccess}
    />
  );
}


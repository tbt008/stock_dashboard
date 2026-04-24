import type React from 'react';
import { cn } from '../../utils/cn';

interface AppPageProps {
  children: React.ReactNode;
  className?: string;
}

export const AppPage: React.FC<AppPageProps> = ({ children, className = '' }) => {
  return (
    <main className={cn('relative mx-auto min-h-full w-full max-w-[1440px] px-4 pb-10 pt-4 md:px-6 lg:px-8', className)}>
      {children}
    </main>
  );
};

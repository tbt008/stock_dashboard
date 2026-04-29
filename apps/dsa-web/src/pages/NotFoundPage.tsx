import type React from 'react';
import { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '../components/common';

const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'Not Found - DSA';
  }, []);

  return (
    <div className="flex min-h-[calc(100vh-6rem)] items-center justify-center px-4 py-8">
      <Card className="w-full max-w-2xl overflow-hidden text-center" padding="lg">
        <p className="text-xs uppercase tracking-[0.28em] text-secondary-text">Route Missing</p>
        <div className="mt-4 text-7xl font-semibold tracking-[-0.08em] text-foreground md:text-8xl">404</div>
        <h1 className="mt-4 text-2xl font-semibold text-foreground">Page not found</h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-secondary-text">
          The destination you requested does not exist, or the route has moved into a different part of the control surface.
        </p>
        <div className="mt-8 flex justify-center">
          <Button type="button" variant="primary" onClick={() => navigate('/')}>
            <ArrowLeft className="h-4 w-4" />
            Return to dashboard
          </Button>
        </div>
      </Card>
    </div>
  );
};

export default NotFoundPage;

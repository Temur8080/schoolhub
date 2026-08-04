'use client';
import { Spinner } from '@/components/ui/Spinner';

export default function AdminLoading() {
  return (
    <div className="loading-shell" aria-busy="true">
      <Spinner size={32} label="Sahifa yuklanmoqda..." />
    </div>
  );
}

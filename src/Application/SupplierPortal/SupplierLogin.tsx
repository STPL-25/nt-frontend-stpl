import React, { useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AuthLayout from '@/LayoutComponent/AuthLayout';
import { CustomInputField } from '@/CustomComponent/InputComponents/CustomInputField';
import { supplierAxios, supplierLogin, type SupplierProfile } from '@/Services/SupplierService';
import { getErrorMessage } from '@/lib/errors';
import { SUPPLIER_BRAND } from './supplierBrand';

interface Props {
  onLoggedIn: (token: string, supplier: SupplierProfile, mustResetPassword: boolean) => void;
}

const SupplierLogin: React.FC<Props> = ({ onLoggedIn }) => {
  const [suppCode, setSuppCode] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      // A pasted code often carries a leading/trailing space; the password is sent exactly as typed.
      const res = await supplierAxios.post(supplierLogin, { supp_code: suppCode.trim(), password });
      const { token, must_reset_password, supplier } = res.data?.data ?? {};
      if (!token) {
        toast.error('Login failed: the server did not return a session. Please try again.');
        return;
      }
      onLoggedIn(token, supplier, Boolean(must_reset_password));
    } catch (err: any) {
      // Say what really happened: the server's own message when it sent one ("Invalid supplier code or password.", a 500 notice),
      // "cannot reach the server" when there was no response at all (network / CORS / gateway down), otherwise the HTTP status.
      // Never show "Invalid supplier code or password" for a failure that is not a rejected login.
      toast.error(
        err?.response
          ? getErrorMessage(err, 'Login failed. Please try again.')
          : 'Cannot reach the server. Check your internet connection and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in with your supplier code to open the Supplier Portal" brand={SUPPLIER_BRAND}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <CustomInputField
          field="supp_code"
          id="supp_code"
          label="Supplier Code"
          type="text"
          placeholder="Enter your supplier code"
          require
          autoComplete="username"
          value={suppCode}
          onChange={(v: string) => setSuppCode(v)}
        />
        <CustomInputField
          field="supplier_password"
          label="Password"
          type="password"
          placeholder="Enter password (or temporary password)"
          require
          id="supplier_password"
          autoComplete="current-password"
          value={password}
          onChange={(v: string) => setPassword(v)}
        />
        <Button type="submit" className="w-full" size="lg" disabled={submitting}>
          {submitting ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" />Signing in…</>) : 'Sign in'}
        </Button>
      </form>
    </AuthLayout>
  );
};

export default SupplierLogin;

import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

const AuthConfirm = () => {
  const [params] = useSearchParams();
  const email = useMemo(() => params.get("email") ?? "your email", [params]);
  const [sending, setSending] = useState(false);

  const resend = async () => {
    setSending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    if (error) {
      toast({ title: "Could not resend", description: error.message });
    } else {
      toast({ title: "Email sent", description: "Please check your inbox for the confirmation link." });
    }
    setSending(false);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-lg border border-divider rounded-lg p-8 space-y-4 text-center">
        <h1 className="text-2xl font-medium text-title">Check your inbox</h1>
        <p className="text-sm text-text-muted">
          We sent a confirmation link to <span className="text-body">{email}</span>. Once confirmed, come back and sign in.
        </p>
        <Button onClick={resend} disabled={sending}>
          {sending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Resend confirmation
        </Button>
      </div>
    </div>
  );
};

export default AuthConfirm;

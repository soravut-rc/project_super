import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign in — Atelier PM" }] }),
  component: LoginPage,
});

type Mode = "signin" | "signup" | "forgot";

const schemaFor = (mode: Mode) => {
  const base = {
    email: z.string().trim().email("Enter a valid email").max(255),
  };
  if (mode === "forgot") return z.object(base);
  const withPw = {
    ...base,
    password: z
      .string()
      .min(6, "Password must be at least 6 characters")
      .max(72, "Password is too long"),
  };
  if (mode === "signin") return z.object(withPw);
  return z.object({
    ...withPw,
    fullName: z.string().trim().min(1, "Full name is required").max(120),
  });
};

type FormValues = {
  email: string;
  password?: string;
  fullName?: string;
};

function LoginPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [busy, setBusy] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(schemaFor(mode)) as any,
    defaultValues: { email: "", password: "", fullName: "" },
  });

  useEffect(() => {
    if (user) navigate({ to: "/dashboard", replace: true });
  }, [user, navigate]);

  const switchMode = (next: Mode) => {
    setMode(next);
    form.clearErrors();
  };

  const onSubmit = async (v: FormValues) => {
    setBusy(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email: v.email,
          password: v.password!,
          options: {
            emailRedirectTo: `${window.location.origin}/dashboard`,
            data: { full_name: v.fullName },
          },
        });
        if (error) throw error;
        toast.success("Account created. Check your email to verify.");
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(v.email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("If an account exists, a reset link has been sent.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: v.email,
          password: v.password!,
        });
        if (error) throw error;
      }
    } catch (e: any) {
      toast.error(e.message ?? "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      <div className="hidden lg:flex flex-col justify-between p-10 bg-surface-muted border-r">
        <Link to="/" className="flex items-center gap-2">
          <div className="size-7 rounded-md bg-primary/10 text-primary grid place-items-center">
            <Sparkles className="size-4" />
          </div>
          <span className="font-serif text-lg">Atelier PM</span>
        </Link>
        <motion.blockquote
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="max-w-md"
        >
          <p className="font-serif text-2xl leading-snug text-foreground">
            "The clearest project workspace we've used —
            it just gets out of the way."
          </p>
          <footer className="mt-3 text-sm text-muted-foreground">— Head of PMO</footer>
        </motion.blockquote>
        <div className="text-xs text-muted-foreground">© Atelier PM</div>
      </div>

      <div className="flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-sm"
        >
          <h1 className="font-serif text-3xl">
            {mode === "signin"
              ? "Welcome back"
              : mode === "signup"
                ? "Create your account"
                : "Reset your password"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "signin"
              ? "Sign in to continue to your workspace."
              : mode === "signup"
                ? "Start managing projects in minutes."
                : "Enter your email and we'll send you a reset link."}
          </p>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="mt-8 space-y-4"
            >
              {mode === "signup" && (
                <FormField
                  control={form.control}
                  name="fullName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Full name</FormLabel>
                      <FormControl>
                        <Input placeholder="Jane Doe" autoComplete="name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="you@company.com"
                        autoComplete="email"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {mode !== "forgot" && (
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-center justify-between">
                        <FormLabel>Password</FormLabel>
                        {mode === "signin" && (
                          <button
                            type="button"
                            onClick={() => switchMode("forgot")}
                            className="text-xs text-muted-foreground hover:text-foreground"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <FormControl>
                        <Input
                          type="password"
                          autoComplete={
                            mode === "signup" ? "new-password" : "current-password"
                          }
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              <Button type="submit" disabled={busy} className="w-full">
                {busy
                  ? "Please wait…"
                  : mode === "signin"
                    ? "Sign in"
                    : mode === "signup"
                      ? "Create account"
                      : "Send reset link"}
              </Button>
            </form>
          </Form>

          <button
            onClick={() =>
              switchMode(mode === "signin" ? "signup" : "signin")
            }
            className="mt-5 text-xs text-muted-foreground hover:text-foreground"
          >
            {mode === "signin"
              ? "Don't have an account? Sign up"
              : mode === "signup"
                ? "Already have an account? Sign in"
                : "Back to sign in"}
          </button>
        </motion.div>
      </div>
    </div>
  );
}

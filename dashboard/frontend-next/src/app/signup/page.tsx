"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { 
  Eye, 
  EyeOff, 
  Mail, 
  Lock, 
  User,
  Building2,
  ArrowRight,
  Github,
  AlertCircle,
  CheckCircle2
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PoirotLogo } from "@/components/poirot-logo";

export default function SignUpPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    company: "",
    password: "",
    confirmPassword: "",
    agreeTerms: false,
    newsletter: true,
  });

  const passwordStrength = () => {
    const pwd = formData.password;
    let strength = 0;
    if (pwd.length >= 8) strength++;
    if (/[A-Z]/.test(pwd)) strength++;
    if (/[0-9]/.test(pwd)) strength++;
    if (/[^A-Za-z0-9]/.test(pwd)) strength++;
    return strength;
  };

  const strengthLabels = ["Weak", "Fair", "Good", "Strong"];
  const strengthColors = ["bg-red-500", "bg-orange-500", "bg-yellow-500", "bg-green-500"];

  const handleNext = () => {
    if (step === 1) {
      if (!formData.firstName || !formData.lastName || !formData.email) {
        setError("Please fill in all required fields");
        return;
      }
      setError("");
      setStep(2);
    } else if (step === 2) {
      if (!formData.password || formData.password !== formData.confirmPassword) {
        setError("Passwords do not match");
        return;
      }
      if (passwordStrength() < 2) {
        setError("Password is too weak");
        return;
      }
      setError("");
      setStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.agreeTerms) {
      setError("You must agree to the terms and conditions");
      return;
    }
    setIsLoading(true);
    setError("");
    
    // Simulate API call
    setTimeout(() => {
      setIsLoading(false);
      // Success - would redirect to dashboard
    }, 2000);
  };

  return (
    <div className="min-h-screen bg-cyber-black flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background Effects */}
      <div className="absolute inset-0 bg-cyber-grid opacity-30" />
      
      {/* Animated Gradient Orbs */}
      <motion.div 
        className="absolute top-10 right-10 w-96 h-96 bg-purple-500/10 rounded-full blur-[120px]"
        animate={{ 
          scale: [1, 1.2, 1],
          opacity: [0.1, 0.15, 0.1]
        }}
        transition={{ duration: 8, repeat: Infinity }}
      />
      <motion.div 
        className="absolute bottom-10 left-10 w-80 h-80 bg-cyber-cyan/10 rounded-full blur-[100px]"
        animate={{ 
          scale: [1.2, 1, 1.2],
          opacity: [0.1, 0.15, 0.1]
        }}
        transition={{ duration: 10, repeat: Infinity }}
      />

      {/* Main Card */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative w-full max-w-lg"
      >
        {/* Glow Border Effect */}
        <div className="absolute -inset-0.5 bg-gradient-to-r from-purple-500 via-cyber-cyan to-purple-500 rounded-2xl opacity-30 blur" />
        
        <div className="relative bg-cyber-panel border border-cyber-border rounded-2xl p-8 overflow-hidden">
          {/* Cyber Grid Pattern */}
          <div className="absolute inset-0 bg-[linear-gradient(rgba(0,240,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(0,240,255,0.02)_1px,transparent_1px)] bg-[size:20px_20px]" />
          
          {/* Content */}
          <div className="relative z-10">
            {/* Logo */}
            <motion.div 
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring" }}
              className="flex flex-col items-center mb-6"
            >
              <div className="relative mb-6">
                <motion.div 
                  className="absolute -top-2 -right-2 w-7 h-7 bg-gradient-to-r from-cyber-cyan to-purple-500 rounded-full flex items-center justify-center z-10"
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.5, type: "spring" }}
                >
                  <CheckCircle2 className="h-4 w-4 text-white" />
                </motion.div>
                <PoirotLogo size="lg" showText={false} />
              </div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Create Account</h1>
              <p className="text-muted-foreground text-sm mt-1">Start securing your data with Poirot DSPM</p>
            </motion.div>

            {/* Progress Steps */}
            <div className="flex items-center justify-center gap-4 mb-8">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center">
                  <motion.div 
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-colors ${
                      step >= i 
                        ? "bg-gradient-to-r from-cyber-cyan to-purple-500 text-white" 
                        : "bg-cyber-dark border border-cyber-border text-muted-foreground"
                    }`}
                    animate={{ scale: step === i ? 1.1 : 1 }}
                  >
                    {step > i ? <CheckCircle2 className="h-4 w-4" /> : i}
                  </motion.div>
                  {i < 3 && (
                    <div className={`w-12 h-0.5 mx-2 transition-colors ${
                      step > i ? "bg-gradient-to-r from-cyber-cyan to-purple-500" : "bg-cyber-border"
                    }`} />
                  )}
                </div>
              ))}
            </div>

            {/* Error Alert */}
            {error && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                className="mb-6 p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex items-start gap-3"
              >
                <AlertCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                <p className="text-sm text-red-400">{error}</p>
              </motion.div>
            )}

            {/* Form Steps */}
            <form onSubmit={handleSubmit} className="space-y-5">
              {step === 1 && (
                <motion.div
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-5"
                >
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-muted-foreground mb-2">
                        First Name
                      </label>
                      <div className="relative group">
                        <User className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-cyber-cyan transition-colors" />
                        <input
                          type="text"
                          value={formData.firstName}
                          onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                          className="w-full pl-12 pr-4 py-3 rounded-xl bg-cyber-dark border border-cyber-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-cyber-cyan/50 focus:ring-1 focus:ring-cyber-cyan/50 transition-all"
                          placeholder="John"
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-muted-foreground mb-2">
                        Last Name
                      </label>
                      <div className="relative group">
                        <User className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-cyber-cyan transition-colors" />
                        <input
                          type="text"
                          value={formData.lastName}
                          onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                          className="w-full pl-12 pr-4 py-3 rounded-xl bg-cyber-dark border border-cyber-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-cyber-cyan/50 focus:ring-1 focus:ring-cyber-cyan/50 transition-all"
                          placeholder="Doe"
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-2">
                      Email Address
                    </label>
                    <div className="relative group">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-cyber-cyan transition-colors" />
                      <input
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        className="w-full pl-12 pr-4 py-3 rounded-xl bg-cyber-dark border border-cyber-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-cyber-cyan/50 focus:ring-1 focus:ring-cyber-cyan/50 transition-all"
                        placeholder="john@company.com"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-2">
                      Company <span className="text-muted-foreground/50">(Optional)</span>
                    </label>
                    <div className="relative group">
                      <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-cyber-cyan transition-colors" />
                      <input
                        type="text"
                        value={formData.company}
                        onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                        className="w-full pl-12 pr-4 py-3 rounded-xl bg-cyber-dark border border-cyber-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-cyber-cyan/50 focus:ring-1 focus:ring-cyber-cyan/50 transition-all"
                        placeholder="Acme Corp"
                      />
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="default"
                    className="w-full py-3 text-base"
                    onClick={handleNext}
                    leftIcon={<ArrowRight className="h-5 w-5" />}
                  >
                    Continue
                  </Button>
                </motion.div>
              )}

              {step === 2 && (
                <motion.div
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-5"
                >
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-2">
                      Password
                    </label>
                    <div className="relative group">
                      <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-cyber-cyan transition-colors" />
                      <input
                        type={showPassword ? "text" : "password"}
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        className="w-full pl-12 pr-12 py-3 rounded-xl bg-cyber-dark border border-cyber-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-cyber-cyan/50 focus:ring-1 focus:ring-cyber-cyan/50 transition-all"
                        placeholder="••••••••"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-cyber-cyan transition-colors"
                      >
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                    
                    {/* Password Strength */}
                    {formData.password && (
                      <div className="mt-3">
                        <div className="flex gap-1 h-1 mb-2">
                          {[1, 2, 3, 4].map((i) => (
                            <div 
                              key={i}
                              className={`flex-1 rounded-full transition-colors ${
                                i <= passwordStrength() ? strengthColors[passwordStrength() - 1] : "bg-cyber-border"
                              }`}
                            />
                          ))}
                        </div>
                        <p className={`text-xs ${
                          passwordStrength() >= 3 ? "text-green-400" : passwordStrength() >= 2 ? "text-yellow-400" : "text-red-400"
                        }`}>
                          Password strength: {strengthLabels[passwordStrength() - 1] || "Too weak"}
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-2">
                      Confirm Password
                    </label>
                    <div className="relative group">
                      <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-cyber-cyan transition-colors" />
                      <input
                        type={showConfirmPassword ? "text" : "password"}
                        value={formData.confirmPassword}
                        onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                        className="w-full pl-12 pr-12 py-3 rounded-xl bg-cyber-dark border border-cyber-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-cyber-cyan/50 focus:ring-1 focus:ring-cyber-cyan/50 transition-all"
                        placeholder="••••••••"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-cyber-cyan transition-colors"
                      >
                        {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                    {formData.confirmPassword && formData.password !== formData.confirmPassword && (
                      <p className="text-xs text-red-400 mt-2">Passwords do not match</p>
                    )}
                  </div>

                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      className="flex-1 py-3"
                      onClick={() => setStep(1)}
                    >
                      Back
                    </Button>
                    <Button
                      type="button"
                      variant="default"
                      className="flex-1 py-3"
                      onClick={handleNext}
                      leftIcon={<ArrowRight className="h-5 w-5" />}
                    >
                      Continue
                    </Button>
                  </div>
                </motion.div>
              )}

              {step === 3 && (
                <motion.div
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-5"
                >
                  {/* Summary Card */}
                  <div className="p-4 rounded-xl bg-cyber-dark/50 border border-cyber-border">
                    <h3 className="text-sm font-medium text-muted-foreground mb-3">Account Summary</h3>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Name</span>
                        <span className="text-foreground">{formData.firstName} {formData.lastName}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Email</span>
                        <span className="text-foreground">{formData.email}</span>
                      </div>
                      {formData.company && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Company</span>
                          <span className="text-foreground">{formData.company}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Terms Checkbox */}
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={formData.agreeTerms}
                      onChange={(e) => setFormData({ ...formData, agreeTerms: e.target.checked })}
                      className="w-5 h-5 mt-0.5 rounded border-cyber-border bg-cyber-dark text-cyber-cyan focus:ring-cyber-cyan/20"
                      required
                    />
                    <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">
                      I agree to the{" "}
                      <Link href="/terms" className="text-cyber-cyan hover:underline">Terms of Service</Link>
                      {" "}and{" "}
                      <Link href="/privacy" className="text-cyber-cyan hover:underline">Privacy Policy</Link>
                    </span>
                  </label>

                  {/* Newsletter Checkbox */}
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={formData.newsletter}
                      onChange={(e) => setFormData({ ...formData, newsletter: e.target.checked })}
                      className="w-5 h-5 mt-0.5 rounded border-cyber-border bg-cyber-dark text-cyber-cyan focus:ring-cyber-cyan/20"
                    />
                    <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">
                      Send me security insights and product updates
                    </span>
                  </label>

                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      className="flex-1 py-3"
                      onClick={() => setStep(2)}
                    >
                      Back
                    </Button>
                    <Button
                      type="submit"
                      variant="default"
                      className="flex-1 py-3"
                      disabled={isLoading}
                    >
                      Create Account
                    </Button>
                  </div>
                </motion.div>
              )}
            </form>

            {/* Divider - Only on step 1 */}
            {step === 1 && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex items-center gap-4 my-6"
              >
                <div className="flex-1 h-px bg-cyber-border" />
                <span className="text-xs text-muted-foreground uppercase tracking-wider">or sign up with</span>
                <div className="flex-1 h-px bg-cyber-border" />
              </motion.div>
            )}

            {/* Social Login - Only on step 1 */}
            {step === 1 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="grid grid-cols-2 gap-3"
              >
                <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyber-dark border border-cyber-border hover:border-cyber-cyan/30 hover:bg-cyber-cyan/5 transition-all group">
                  <Github className="h-5 w-5 text-muted-foreground group-hover:text-foreground transition-colors" />
                  <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">GitHub</span>
                </button>
                <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyber-dark border border-cyber-border hover:border-cyber-cyan/30 hover:bg-cyber-cyan/5 transition-all group">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">Google</span>
                </button>
              </motion.div>
            )}

            {/* Sign In Link */}
            <motion.p 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
              className="text-center text-sm text-muted-foreground mt-6"
            >
              Already have an account?{" "}
              <Link href="/signin" className="text-cyber-cyan hover:text-cyber-cyan/80 font-medium transition-colors">
                Sign in
              </Link>
            </motion.p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

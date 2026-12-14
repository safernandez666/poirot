"use client";

import { motion } from "framer-motion";
import { Settings, Bell, Shield, Database, RefreshCw } from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function SettingsPage() {
  return (
    <>
      <Sidebar />
      <main className="flex-1 overflow-y-auto bg-cyber-grid">
        <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Configure your dashboard preferences
            </p>
          </motion.div>

          {/* Settings Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* General Settings */}
            <Card>
              <CardHeader icon={<Settings className="h-4 w-4 text-cyber-cyan" />}>
                <CardTitle>General</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between py-3 border-b border-cyber-border">
                  <div>
                    <div className="font-medium">Auto-refresh</div>
                    <div className="text-sm text-muted-foreground">
                      Refresh data every 30 seconds
                    </div>
                  </div>
                  <div className="w-12 h-6 bg-cyber-cyan rounded-full relative cursor-pointer">
                    <div className="absolute right-1 top-1 w-4 h-4 bg-white rounded-full" />
                  </div>
                </div>
                <div className="flex items-center justify-between py-3">
                  <div>
                    <div className="font-medium">Dark Mode</div>
                    <div className="text-sm text-muted-foreground">
                      Always use dark theme
                    </div>
                  </div>
                  <div className="w-12 h-6 bg-cyber-cyan rounded-full relative cursor-pointer">
                    <div className="absolute right-1 top-1 w-4 h-4 bg-white rounded-full" />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Notifications */}
            <Card>
              <CardHeader icon={<Bell className="h-4 w-4 text-cyber-cyan" />}>
                <CardTitle>Notifications</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Slack</span>
                    <Badge variant="outline" className="text-green-400 border-green-500/30">
                      Enabled
                    </Badge>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Email</span>
                    <Badge variant="outline">Disabled</Badge>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">TheHive</span>
                    <Badge variant="outline" className="text-green-400 border-green-500/30">
                      Enabled
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Security */}
            <Card>
              <CardHeader icon={<Shield className="h-4 w-4 text-cyber-cyan" />}>
                <CardTitle>Security</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                    <div className="text-sm text-muted-foreground mb-1">
                      Severity Threshold
                    </div>
                    <div className="font-medium">HIGH and above</div>
                  </div>
                  <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                    <div className="text-sm text-muted-foreground mb-1">
                      Auto-escalation
                    </div>
                    <div className="font-medium">Enabled for Critical</div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* System */}
            <Card>
              <CardHeader icon={<Database className="h-4 w-4 text-cyber-cyan" />}>
                <CardTitle>System</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-center justify-between py-2">
                    <span className="text-sm text-muted-foreground">Version</span>
                    <span className="font-mono text-sm">2.0.0-alt</span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-sm text-muted-foreground">API Status</span>
                    <Badge
                      variant="outline"
                      className="text-green-400 border-green-500/30"
                    >
                      Online
                    </Badge>
                  </div>
                  <Button
                    variant="secondary"
                    className="w-full mt-4"
                    leftIcon={<RefreshCw className="h-4 w-4" />}
                  >
                    Check for Updates
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Info */}
          <div className="text-center text-sm text-muted-foreground">
            <p>Alternative Dashboard for Poirot DSPM</p>
            <p className="mt-1">For testing purposes only</p>
          </div>
        </div>
      </main>
    </>
  );
}
